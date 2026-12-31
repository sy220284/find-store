"""Fetch missing release evidence by stable GitHub IDs, once per public repository."""
import argparse
import gzip
import json
import re
import time
from scripts.collect import FIELDS, capture, query_github
from server.store import ROOT, valid

SOURCE = ROOT / "data/observations.json.gz"
DESKTOP = re.compile(r"windows|win32|desktop|桌面|electron|tauri|客户端|跨平台|macos|安卓|android|appimage",re.I)


def candidates(docs, records):
    def priority(d):
        text = " ".join(d.get(k) or "" for k in ("original","desc","tags"))
        return (not DESKTOP.search(text), not d["platforms"], -(d.get("stars") or 0), d["id"])
    seen = {r["nodeId"] for r in records.values() if r.get("nodeId")}
    for d in sorted(docs,key=priority):
        node = d.get("nodeId")
        if (not node or node in seen or d.get("archived") or d.get("missingSince")
            or d.get("kind") not in ("待核实","安装应用","便携软件")
            or d.get("unreviewed") or d.get("origin") == "自托管"
            or not valid(d["id"]) or d["id"].lower() in records):
            continue
        seen.add(node)
        yield d


def accept(records, batch, nodes):
    lookup = {d["nodeId"]:d for d in batch}
    count = 0
    for node in nodes:
        if not node or node.get("isPrivate", True) or node.get("id") not in lookup:
            continue
        doc = lookup[node["id"]]
        key = doc["id"].lower()
        if key in records:
            continue
        try:
            item = capture(node, {})
        except (TypeError, KeyError, AttributeError):
            continue
        if not item:
            continue
        records[key] = item
        count += 1
    return count


def sync(limit, width):
    if not 1 <= width <= 100 or limit <= 0:
        raise ValueError("批次大小应为 1 到 100，数量应大于零")
    records = json.loads(gzip.decompress(SOURCE.read_bytes()))
    from scripts.bundle import documents
    queue = list(candidates(documents(),records))[:limit]
    print("本次待补",len(queue),flush=True)
    total = 0
    for i in range(0,len(queue),width):
        part = queue[i:i+width]
        ids = json.dumps([d["nodeId"] for d in part])
        query = "query {rateLimit{remaining cost} nodes(ids:"+ids+"){... on Repository {"+FIELDS+"}}}"
        data = query_github(query,partial=True)
        if not data or data.get("unavailable") or not data.get("nodes"):
            print("本批数据不完整，保留前次进度",flush=True)
            break
        total += accept(records,part,data["nodes"])
        tmp = SOURCE.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(json.dumps(records,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode(),mtime=0))
        tmp.replace(SOURCE)
        print(i+len(part),total,data["rateLimit"],flush=True)
        if data["rateLimit"]["remaining"] < 250:
            break
        time.sleep(1)


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--limit",type=int,default=500)
    parser.add_argument("--batch",type=int,default=75)
    args=parser.parse_args()
    sync(args.limit,args.batch)
