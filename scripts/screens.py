"""Index actual screenshot blobs in Android repositories without a third-party catalogue."""
import gzip
import json
import re
import time
from urllib.parse import quote

from server.store import ROOT, valid

DIRS = ("fastlane/metadata/android/en-US/images/phoneScreenshots",
        "metadata/en-US/images/phoneScreenshots",
        "fastlane/metadata/android/zh-CN/images/phoneScreenshots")
FILE = ROOT/"data/screens.json.gz"


def pictures(repo):
    if not repo or repo["isPrivate"] or not valid(repo["nameWithOwner"]):
        return []
    commit = (((repo.get("defaultBranchRef") or {}).get("target") or {}).get("oid") or "")
    if not re.fullmatch("[0-9a-f]{40}",commit):
        return []
    urls=[]
    seen=set()
    for i in (2,0,1):
        for entry in (repo.get(f"s{i}") or {}).get("entries") or []:
            name = entry["name"]
            if entry["type"]!="blob" or entry["oid"] in seen or not re.fullmatch(r"[\w .()-]{1,120}\.(png|jpe?g|webp)",name,re.I) or ".." in name:
                continue
            urls.append("https://raw.githubusercontent.com/"+repo["nameWithOwner"]+"/"+commit+"/"+DIRS[i]+"/"+quote(name))
            seen.add(entry["oid"])
            if len(urls)==5:
                return urls
    return urls


TREE_FIELDS = "defaultBranchRef{target{oid}} " + " ".join(
    f's{i}:object(expression:"HEAD:{path}"){{... on Tree{{entries{{name type oid}}}}}}'
    for i,path in enumerate(DIRS)
)


def sync(batch=40):
    from scripts.collect import query_github
    from scripts.bundle import documents
    rows=json.loads(gzip.decompress(FILE.read_bytes())) if FILE.exists() else {}
    docs=documents()
    todo=[d for d in docs if "A" in d["platforms"] and (not d.get("screens") or d.get("screensChecked")) and d.get("nodeId") and d["level"]<=2 and not d.get("archived") and not d.get("missingSince") and time.time()-rows.get(d["nodeId"],{}).get("checked",0)>7*86400]
    for start in range(0,len(todo),batch):
        part=todo[start:start+batch]
        q=["query {rateLimit{remaining cost}"]
        for i,d in enumerate(part):
            repo=d.get("canonical") or d["id"]
            if not valid(repo): raise ValueError(repo)
            owner,name=repo.split("/")
            q.append(f'r{i}:repository(owner:"{owner}",name:"{name}"){{... Pics}}')
        q.append("} fragment Pics on Repository {id isPrivate nameWithOwner "+TREE_FIELDS)
        data=query_github(" ".join(q)+"}",partial=True)
        if not data: break
        for i,d in enumerate(part):
            r=data.get(f"r{i}")
            if not r or r["id"]!=d["nodeId"] or r["isPrivate"] or f"r{i}" in data.get("unavailable",()):continue
            rows[r["id"]]=dict(checked=int(time.time()),screens=pictures(r))
        tmp=FILE.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(json.dumps(rows,sort_keys=True,separators=(",",":")).encode(),mtime=0))
        tmp.replace(FILE)
        print(start+len(part),len(todo),sum(bool(x["screens"]) for x in rows.values()),data["rateLimit"],flush=True)
        if data["rateLimit"]["remaining"]<250:break
        time.sleep(1)


if __name__=="__main__":
    sync()
