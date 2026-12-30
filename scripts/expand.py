"""Collect public discovery metadata only. No third-party scripts or binaries."""

import csv
import gzip
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path

import yaml

from scripts.lists import lists
from server.ingest import classify, repo
from server.store import ROOT, canonical, valid


def clean(s):
    return " ".join(str(s or "").split())


def collect(root):
    for a in json.loads((root / "obs").read_bytes()):
        if not a.get("deprecated") and re.fullmatch(r"[A-Za-z0-9._-]+", a["id"]):
            yield (
                a["repo"],
                a["name"],
                a["description"],
                "Obsidian",
                "",
                2,
                "插件扩展",
                "",
            )
    with zipfile.ZipFile(root / "self") as z:
        for n in sorted(z.namelist()):
            if not re.fullmatch(r"[^/]+/software/[^/]+\.yml", n):
                continue
            a = yaml.safe_load(z.read(n))
            if a.get("archived") or a.get("unmaintained"):
                continue
            yield (
                repo(a.get("source_code_url")),
                a.get("name"),
                a.get("description"),
                "自托管",
                "",
                3,
                "",
                ", ".join(a.get("licenses") or []),
            )
    for line in (root / "mac").read_text().splitlines():
        match = re.match(r"^- \[([^\]]+)\]\((https://github\.com/[^)]+)\) - (.+)", line)
        if match:
            name, link, description = match.groups()
            yield (
                repo(link),
                name,
                description.split(" ([")[0].split(" — ")[0],
                "macOS 开源应用",
                "M",
                2,
                "",
                "",
            )
    for item in json.loads((root / "ios").read_bytes())["projects"]:
        if "archive" in (item.get("tags") or []):
            continue
        yield (
            repo(item.get("source")),
            item["title"],
            item.get("description"),
            "iOS 开源应用",
            "I",
            2,
            "",
            item.get("license"),
        )
    with (root / "top.csv").open() as f:
        for item in csv.DictReader(f):
            if item["last_commit"][:4] < "2024" or int(item["stars"]) < 2000:
                continue
            desc = item["description"]
            if not desc or re.search(
                r"(?i)malware|exploit|phishing|payload|ransomware|brute.force|pentest|破解|渗透|攻击|黑客|木马|漏洞|绕过",
                desc,
            ):
                continue
            yield repo(item["repo_url"]), item["repo_name"], desc, "GitHub 榜单", "", 4, "", ""

    yield from lists(root)


def candidates(root):
    docs = {}
    for rid, name, desc, source, platform, level, cat, license in collect(root):
        if not rid or not valid(rid) or not desc:
            continue
        rid = canonical(rid)
        key = rid.lower()
        if key in docs and docs[key]["level"] <= level:
            continue
        unreviewed = source == "Obsidian" and "not been manually reviewed" in desc
        original = clean(desc.split(" - This plugin has not been manually reviewed")[0])[:180]
        original = re.sub(r"https?://\S+", "", original).strip()
        if not original:
            continue
        docs[key] = dict(
            origin=source,
            id=rid,
            name=clean(name or rid.split("/")[1])[:80],
            original=original,
            tags=source,
            platforms=platform,
            level=level,
            url="https://github.com/" + rid,
            cat=cat or classify(original, 14),
            license=clean(license)[:80],
        )
        if unreviewed:
            docs[key].update(
                unreviewed=True,
                limit="Obsidian 标记此插件尚未经过人工审核。请先检查源码与访问权限，避免在重要笔记库试用。",
            )
    return docs


def translate(docs, model, cache):
    import ctranslate2
    import sentencepiece

    tr = ctranslate2.Translator(str(model / "model"), compute_type="int8", intra_threads=4)
    sp = sentencepiece.SentencePieceProcessor(model_file=str(model / "sentencepiece.model"))
    known = (
        dict(json.loads(line) for line in cache.read_text().splitlines()) if cache.exists() else {}
    )
    todo = sorted(
        {
            d["original"]
            for d in docs.values()
            if d["original"] not in known and not re.search("[一-鿿]", d["original"])
        },
        key=lambda x: (len(x), x),
    )
    print("todo", len(todo), flush=True)
    with cache.open("a") as f:
        for i in range(0, len(todo), 96):
            batch = todo[i : i + 96]
            out = tr.translate_batch(
                sp.encode(batch, out_type=str),
                beam_size=1,
                max_decoding_length=80,
                no_repeat_ngram_size=4,
            )
            for src, r in zip(batch, out):
                known[src] = clean(sp.decode(r.hypotheses[0]).replace("▁", ""))
                print(json.dumps([src, known[src]], ensure_ascii=False), file=f)
            f.flush()
            if i % 960 == 0:
                print(i, flush=True)
    return known


def pack(docs, known):
    from collections import Counter

    buckets = [[] for _ in range(32)]
    counts = Counter()
    from server.store import featured

    from datetime import date
    previous = {
        row["id"].lower(): row.get("listed", "2026-12-30")
        for path in (ROOT / "data/extra").glob("*.json.gz")
        for row in json.loads(gzip.decompress(path.read_bytes()))
    }
    today = date.today().isoformat()
    old = {d["id"].lower() for d in featured()}
    for k, d in sorted(docs.items()):
        if k in old:
            continue
        src = d["original"]
        zh = known.get(src, src)
        if len(re.findall("[一-鿿]", zh[:30])) < 2:
            continue
        zh = re.sub(r"https?://\S+", "", zh).strip()
        if not zh:
            continue
        if d["cat"] == "开发工具":
            d["cat"] = classify(zh)
        d.update(listed=previous.get(k.lower(), today), desc=zh, title=zh[:36], machine=zh != src)
        if not d["license"]:
            del d["license"]
        if d["origin"] == "Obsidian":
            d["title"] = "Obsidian · " + zh[:30]
        buckets[hashlib.sha256(k.encode()).digest()[0] % len(buckets)].append(d)
        counts[d["origin"]] += 1
    dest = ROOT / "data/extra"
    dest.mkdir(exist_ok=True)
    for i, bucket in enumerate(buckets):
        (dest / f"{i:02}.json.gz").write_bytes(
            gzip.compress(
                json.dumps(bucket, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0
            )
        )
    print(counts, sum(counts.values()))


def popularity(path):
    with path.open(encoding="utf8") as stream:
        stats = {
            canonical(rid).lower(): [int(item["stars"]), item["last_commit"][:10]]
            for item in csv.DictReader(stream)
            if (rid := repo(item["repo_url"]))
        }
    (ROOT / "data/popularity.json.gz").write_bytes(
        gzip.compress(json.dumps(stats, sort_keys=True, separators=(",", ":")).encode(), mtime=0)
    )


if __name__ == "__main__":
    root, model, cache = map(Path, sys.argv[1:])
    popularity(root / "top.csv")
    docs = candidates(root)
    pack(docs, translate(docs, model, cache))
