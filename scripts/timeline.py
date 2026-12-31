"""Small resumable GitHub pass for public project history, separate from releases."""
import argparse
import gzip
import json
import time
from pathlib import Path
from scripts.collect import query_github
from server.store import extra_docs, featured, valid

ROOT = Path(__file__).resolve().parents[1] / "data"


def sync(limit, batch):
    target = ROOT / "timeline.json.gz"
    rows = json.loads(gzip.decompress(target.read_bytes())) if target.exists() else {}
    seed = json.loads(gzip.decompress((ROOT / "observations.json.gz").read_bytes()))
    now = int(time.time())
    candidates = []
    for d in [*featured(), *extra_docs()]:
        key = d["id"].lower()
        if not valid(key):
            raise ValueError(key)
        checked = max(rows.get(key, {}).get("checked", 0), seed.get(key, {}).get("fetched", 0))
        if now - checked > 30 * 86400:
            candidates.append((checked, d.get("editor", 999), d["level"], key))
    keys = [x[-1] for x in sorted(candidates)[:limit]]
    if limit < 1 or not 1 <= batch <= 300:
        raise ValueError("采集数量应为正数，每批 1 到 300 个项目")
    start = 0
    width = batch
    while start < len(keys):
        ids = keys[start:start + width]
        query = ["query {rateLimit{remaining cost}"]
        for i, key in enumerate(ids):
            owner, repo = key.split("/")
            query.append(f'r{i}:repository(owner:"{owner}",name:"{repo}"){{... Dates}}')
        query.append('} fragment Dates on Repository {id nameWithOwner isPrivate createdAt pushedAt updatedAt isArchived}')
        data = query_github(" ".join(query), partial=True)
        if not data: break
        good = 0
        changes = {}
        for i,key in enumerate(ids):
            if f"r{i}" in data.get("unavailable", set()): continue
            r = data.get(f"r{i}")
            prior = rows.get(key,{})
            stable = prior.get("nodeId") or seed.get(key,{}).get("nodeId")
            if not r or r["isPrivate"] or not valid(r["nameWithOwner"]) or (stable and stable != r["id"]):
                changes[key] = {**prior,"checked":now,"missing":True}
                continue
            good += 1
            changes[key] = dict(nodeId=r["id"], canonical=r["nameWithOwner"], checked=now,
                             created=r["createdAt"][:10], updated=(r["pushedAt"] or "")[:10],
                             repoUpdated=r["updatedAt"][:10], archived=r["isArchived"])
        if not good:
            if data["rateLimit"]["remaining"] < 250:
                break
            if width <= 10:
                raise RuntimeError("连续整批仓库不可用，已保留上一次成功的结果")
            width = max(10, width // 2)
            print("整批无有效记录，缩小批次重试", width, flush=True)
            time.sleep(3)
            continue
        rows.update(changes)
        tmp=target.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(json.dumps(rows,sort_keys=True,separators=(",",":")).encode(),compresslevel=2,mtime=0))
        tmp.replace(target)
        print(start+len(ids),good,data["rateLimit"],flush=True)
        start += len(ids)
        width = min(batch, width + 20)
        if data["rateLimit"]["remaining"]<250:break
        time.sleep(1)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--limit",type=int,default=2000)
    parser.add_argument("--batch",type=int,default=150)
    args=parser.parse_args()
    sync(args.limit,args.batch)
