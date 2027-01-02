"""Build portable, deterministic catalog shards and package OCR without a runtime service."""

import gzip
import hashlib
import json
import shutil
import struct
import tempfile
from pathlib import Path

import numpy as np

from server import store
from server.ingest import GROUPS as categories
from server.ingest import PRIORITY
from server.profile import TASKS
from server.capabilities import VOCAB
from server.search import GROUPS, MODES, NEGATED, FREE_EVIDENCE, FREE_REJECT, OFFLINE_EVIDENCE, OFFLINE_REJECT
from server.semantic import for_documents

WEB = store.ROOT / "web"
DEST = WEB / "standalone"
MODULES = WEB / "node_modules"


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def documents():
    old = store.DB
    try:
        with tempfile.TemporaryDirectory() as td:
            store.DB = str(Path(td) / "local.db")
            store.init()
            with store.db() as c:
                return [json.loads(row[0]) for row in c.execute("select doc from apps order by id")]
    finally:
        store.DB = old


def vectors(docs=None):
    vectors = for_documents(documents() if docs is None else docs)
    assert vectors and vectors.words.shape[1] == vectors.docs.shape[1] == 96
    meta = encode([vectors.ids, list(vectors.vocab)])
    meta += b" " * (-len(meta) % 4)
    blob = b"".join(
        [
            struct.pack("<I", len(meta)),
            meta,
            np.rint(vectors.docs * 127).astype("i1").tobytes(),
            vectors.words.astype("<f4").tobytes(),
        ]
    )
    if len(blob) > 10_000_000:
        raise ValueError("Index exceeds v1 client limit")
    return blob


def build():
    out = DEST / "catalog"
    out.mkdir(parents=True, exist_ok=True)
    shards = [[] for _ in range(32)]
    # v1 clients index their icon arrays by category. Keep a compatible fallback
    # in the wire format while current clients read the more specific category.
    fallback = dict(
        zip(
            store.CATS[16:],
            ["办公效率", "智能生活", "开发工具", "开发工具", "学习教育", "办公效率"],
            strict=True,
        )
    )
    from server.evidence import version_rows
    docs = documents()
    if not docs or len({d["id"].lower() for d in docs}) != len(docs):
        raise ValueError("目录规模异常或项目路径重复，停止发布")
    versions = version_rows(docs)
    (out / "versions.json").write_bytes(encode(versions))
    for doc in docs:
        if doc["cat"] in fallback:
            doc["categoryV2"] = doc["cat"]
            doc["cat"] = fallback[doc["cat"]]
        part = hashlib.sha256(doc["id"].lower().encode()).digest()[0] % len(shards)
        shards[part].append(doc)
    hashes = {}

    def emit(name, payload):
        blob = gzip.compress(payload, compresslevel=6, mtime=0)
        hashes[name] = hashlib.sha256(blob).hexdigest()
        (out / name).write_bytes(blob)

    for i, shard in enumerate(shards):
        emit(f"{i}.bin", encode(shard))
    emit("vectors.bin", vectors(docs))
    (out / "manifest.json").write_bytes(encode({"schema": 1, "hashes": hashes, "count":len(docs), "versionHash":hashlib.sha256(encode(versions)).hexdigest()}))
    # Executable rules only come from the application package, never from a remote update.
    (DEST / "rules.json").write_bytes(
        encode(
            dict(
                cats=store.CATS,
                categories=categories,
                priority=PRIORITY,
                groups=GROUPS,
                tasks=TASKS,
                vocabulary=VOCAB,
                modes=MODES,
                queryEvidence=dict(negated=NEGATED, free=FREE_EVIDENCE, freeReject=FREE_REJECT, offline=OFFLINE_EVIDENCE, offlineReject=OFFLINE_REJECT),
                aliases=store.ALIASES,
            )
        )
    )
    ocr = DEST / "ocr"
    ocr.mkdir(exist_ok=True)
    for lang in ["eng", "chi_sim"]:
        # Android asset packaging transparently renames .gz files. Ship the exact
        # training bytes and let APK/ZIP handle compression on both platforms.
        source = MODULES / f"@tesseract.js-data/{lang}/4.0.0_best_int/{lang}.traineddata.gz"
        (ocr / f"{lang}.traineddata").write_bytes(gzip.decompress(source.read_bytes()))
    for path in [
        "tesseract.js/dist/worker.min.js",
        "tesseract.js/dist/worker.min.js.LICENSE.txt",
        "tesseract.js-core/tesseract-core-lstm.wasm.js",
        "tesseract.js-core/LICENSE",
        "tesseract.js/LICENSE.md",
    ]:
        shutil.copy(MODULES / path, ocr)
    print("Packed", sum(map(len, shards)), "apps and local OCR")


if __name__ == "__main__":
    build()
