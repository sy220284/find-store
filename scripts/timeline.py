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
    for start in range(0, len(keys), batch):
        ids = keys[start:start + batch]
        query = ["query {rateLimit{remaining cost}"]
        for i, key in enumerate(ids):
            owner, repo = key.split("/")
            query.append(f'r{i}:repository(owner:"{owner}",name:"{repo}"){{... Dates}}')
        query.append('} fragment Dates on Repository {id nameWithOwner isPrivate createdAt pushedAt updatedAt isArchived}')
        data = query_github(" ".join(query), partial=True)
        if not data: break
        good = 0
        for i,key in enumerate(ids):
            if f"r{i}" in data.get("unavailable", set()): continue
            r = data.get(f"r{i}")
            prior = rows.get(key,{})
            stable = prior.get("nodeId") or seed.get(key,{}).get("nodeId")
            if not r or r["isPrivate"] or not valid(r["nameWithOwner"]) or (stable and stable != r["id"]):
                rows[key] = {**prior,"checked":now,"missing":True}
                continue
            good += 1
            rows[key] = dict(nodeId=r["id"], canonical=r["nameWithOwner"], checked=now,
                             created=r["createdAt"][:10], updated=(r["pushedAt"] or "")[:10],
                             repoUpdated=r["updatedAt"][:10], archived=r["isArchived"])
        if not good: raise RuntimeError("整批仓库不可用，停止写入")
        tmp=target.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(json.dumps(rows,sort_keys=True,separators=(",",":")).encode(),compresslevel=2,mtime=0))
        tmp.replace(target)
        print(start+len(ids),good,data["rateLimit"],flush=True)
        if data["rateLimit"]["remaining"]<250:break
        time.sleep(1)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--limit",type=int,default=2000)
    parser.add_argument("--batch",type=int,default=150)
    args=parser.parse_args()
    sync(args.limit,args.batch)
