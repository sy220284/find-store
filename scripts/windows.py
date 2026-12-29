"""Build a reviewable Windows metadata supplement. Never execute Scoop manifests."""

import gzip
import json
import re
import sys
import zipfile
from pathlib import Path

import ctranslate2
import sentencepiece

from server.ingest import classify, repo
from server.store import ROOT, canonical


def collect(path):
    docs = {}
    with zipfile.ZipFile(path) as source:
        revision = source.comment.decode()
        assert re.fullmatch("[a-f0-9]{40}", revision)
        for n in sorted(source.namelist()):
            if not re.fullmatch(r"[^/]+/bucket/[\w.-]+\.json", n):
                continue
            d = json.loads(source.read(n))
            license = d.get("license")
            if isinstance(license, dict):
                license = license.get("identifier")
            if not isinstance(license, str) or not re.fullmatch(
                r"(?:MIT|Apache-2\.0|BSD-[23]-Clause|MPL-2\.0|[AL]?GPL-[23](?:\.[01])?(?:-only|-or-later|\+)?)",
                license,
                re.I,
            ):
                continue
            urls = [d.get("url")] + [a.get("url") for a in d.get("architecture", {}).values()]
            ids = {
                repo(v)
                for url in urls
                for v in (url if isinstance(url, list) else [url])
                if isinstance(v, str)
                and re.match(r"https://github.com/[^/]+/[^/]+/releases/download/", v, re.I)
            }
            ids.discard(None)
            desc = (d.get("description") or "").strip()
            if len(ids) != 1 or not desc:
                continue
            id = canonical(ids.pop())
            if repo(d.get("homepage")) and repo(d.get("homepage")).lower() != id.lower():
                continue
            name = Path(n).stem
            if re.search(r"(-nightly|-beta|-dev|-portable|-preview)$", name):
                continue
            docs.setdefault(
                id.lower(),
                dict(
                    id=id,
                    name=name,
                    original=desc[:240],
                    tags=name,
                    cat=classify(desc, 6),
                    platforms="W",
                    level=2,
                    license=license,
                    url="https://github.com/" + id,
                    sourceURL=f"https://github.com/ScoopInstaller/Extras/blob/{revision}/bucket/{name}.json",
                ),
            )
    return sorted(docs.values(), key=lambda d: len(d["original"]))


def build(path, model):
    docs = collect(path)
    print("candidates", len(docs), flush=True)
    prev = ROOT / "data/windows.json.gz"
    old = (
        {d["original"]: d["desc"] for d in json.loads(gzip.decompress(prev.read_bytes()))}
        if prev.exists()
        else {}
    )
    tr = ctranslate2.Translator(str(Path(model) / "model"), compute_type="int8", intra_threads=4)
    sp = sentencepiece.SentencePieceProcessor(model_file=str(Path(model) / "sentencepiece.model"))
    todo = [d for d in docs if d["original"] not in old]
    for i in range(0, len(todo), 48):
        batch = todo[i : i + 48]
        results = tr.translate_batch(
            sp.encode([d["original"] for d in batch], out_type=str),
            beam_size=2,
            max_decoding_length=98,
            no_repeat_ngram_size=4,
        )
        for d, r in zip(batch, results):
            old[d["original"]] = sp.decode(r.hypotheses[0]).replace("▁", "").strip()
    out = []
    for d in docs:
        zh = old[d["original"]]
        if len(re.findall("[一-鿿]", zh)) < 3:
            continue
        out.append(dict(d, title=zh[:34], desc=zh, machine=True))
    if len(out) < 200:
        raise ValueError("Unexpectedly small source")
    print("translated", len(out))
    prev.write_bytes(
        gzip.compress(json.dumps(out, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
    )


if __name__ == "__main__":
    build(*sys.argv[1:])
