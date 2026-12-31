"""Incremental, public-only catalog observations. No timer and no user credentials in the feed."""
import argparse
import gzip
import json
import re
import subprocess
import time
from pathlib import Path
from urllib.parse import quote

from server.store import extra_docs, featured, valid

FIELDS = """
id databaseId forkCount parent{nameWithOwner isPrivate} nameWithOwner isPrivate isArchived isFork createdAt updatedAt pushedAt stargazerCount
licenseInfo { spdxId }
repositoryTopics(first:12){nodes{topic{name}}}
latestRelease{tagName publishedAt isDraft isPrerelease
 releaseAssets(first:40){nodes{name size downloadUrl digest}}}
"""
README = """
object(expression:"HEAD:README.md"){... on Blob{byteSize text}}
"""
def capture(r, previous):
    if not r or r["isPrivate"] or not valid(r["nameWithOwner"]):
        return
    repo = r["nameWithOwner"]
    now = int(time.time())
    marks = previous.get("history", {})
    marks[str(now // 86400)] = r["stargazerCount"]
    if previous.get("nodeId") and previous["nodeId"]!=r["id"]:
        return  # A different project now owns this path.
    parent=r.get("parent")
    item = dict(repoId=r.get("databaseId"), forks=r.get("forkCount"),
                parent=parent["nameWithOwner"] if parent and not parent["isPrivate"] else None, nodeId=r["id"], canonical=repo, archived=r["isArchived"], fork=r["isFork"],
                repoUpdated=(r.get("updatedAt") or "")[:10],stars=r["stargazerCount"], created=r["createdAt"][:10], updated=(r["pushedAt"] or "")[:10],
                license=(r["licenseInfo"] or {}).get("spdxId"), fetched=now,
                topics=" ".join(x["topic"]["name"] for x in r["repositoryTopics"]["nodes"]),
                history={k:v for k,v in marks.items() if int(k)>=now//86400-30})
    release = r["latestRelease"]
    if release and not release["isDraft"] and not release["isPrerelease"]:
        assets = [dict(name=a["name"], digest=a.get("digest"), size=a["size"], browser_download_url=a["downloadUrl"])
                  for a in release["releaseAssets"]["nodes"]
                  if a["size"]>0 and re.search(r"\.(apk|msi|exe|dmg|appimage|deb|rpm|pkg|zip)$",a["name"],re.I)
                  and a["downloadUrl"].startswith("https://github.com/"+repo+"/releases/download/")]
        item["release"] = dict(tag_name=release["tagName"],published_at=release["publishedAt"],assets=assets)
    if "object" in r:
        body = ((r.get("object") or {}).get("text") or "")[:100000]
        media = []
        for src in re.findall(r'(?:!\[[^\]]*\]\(|src=["\x27])([^"\x27)\s]+)',body):
            if not re.search(r'\.(?:png|jpe?g|webp)$',src,re.I) or not re.search(r'screenshot|preview|demo|screen|showcase|截图',src,re.I): continue
            if re.fullmatch(r'[\w./-]+',src) and '..' not in src:
                src = "https://raw.githubusercontent.com/"+repo+"/HEAD/"+quote(src.lstrip("./"))
            if src.lower().startswith("https://raw.githubusercontent.com/"+repo.lower()+"/"):
                media.append(src)
        item["docsFetched"] = now
        item["screens"] = list(dict.fromkeys(media))[:5]
        lines = [s.strip() for s in body.splitlines() if re.match(r'^[一-龥A-Za-z]',s) and not re.search(r'https?://|[<>]|badge|copyright',s,re.I) and 30<len(s)<300]
        item["summary"] = next((s for s in lines if re.search('[一-龥]',s)),next(iter(lines),""))
    else:
        item.update({k:previous[k] for k in ("screens","summary","docsFetched") if k in previous})
    return item

def tier(r, now):
    if r.get("archived"):
        return "E", 180
    try:
        from datetime import date
        age=(date.fromtimestamp(now)-date.fromisoformat(r.get("updated",""))).days
    except (ValueError,TypeError):
        age=10000
    if age<=30 and r.get("stars",0)>=5000: return "S",0.5
    if age<=90 and (r.get("release") or {}).get("assets"): return "A",2
    if age<=180: return "B",7
    if age<=730: return "C",30
    return "D",90


def query_github(query, *, partial=False):
    for retry in range(4):
        try:
            result=json.loads(subprocess.run(["gh","api","graphql","-f","query="+query],capture_output=True,text=True,timeout=90).stdout)
            errors=result.get("errors",[])
            if any(e.get("type")=="RATE_LIMITED" for e in errors):
                return None
            if partial and (result.get("data") or {}).get("rateLimit") and all(e.get("path") for e in errors):
                data=result["data"]
                data["unavailable"]={e["path"][0] for e in errors if e.get("type")!="NOT_FOUND"}
                return data
            if any(e.get("type")=="FORBIDDEN" for e in errors):
                return None
            if any(e.get("type")!="NOT_FOUND" for e in errors):
                raise RuntimeError("GraphQL 请求未完成，保留上一批结果")
            return result["data"]
        except (subprocess.TimeoutExpired,ValueError,KeyError,RuntimeError):
            if retry==3: raise
            time.sleep(2**(retry+1))


def collect(out, limit, batch, docs):
    records = json.loads(gzip.decompress(out.read_bytes())) if out.exists() else {}
    entries = list(featured())+list(extra_docs())
    now=int(time.time())
    def priority(d):
        r=records.get(d["id"].lower(),{})
        stamp = r.get("docsFetched", r.get("fetched",0) if "screens" in r else 0) if docs else r.get("fetched",0)
        grade, days=tier(r,now)
        due=max(stamp+int(86400*(7 if docs else days)) if stamp else 0, r.get("missed",0)+86400 if r.get("missed") else 0)
        text=" ".join(str(d.get(k,"")) for k in ("original","tags","title","desc"))
        likely=bool(re.search(r"windows|桌面|desktop|跨平台|软件|客户端|electron|tauri|win32|macos", text,re.I))
        rank=0 if d.get("editor") else 1 if likely else 2 if d.get("platforms") else 4 if d.get("origin") in ("Obsidian","笔记主题") else 3
        return (due>now,0 if stamp and grade in "SA" else 1, rank, due, d["level"], d["id"])
    queue=[]
    for entry in sorted(entries,key=priority):
        if len(queue)>=limit or priority(entry)[0]:break
        queue.append(entry)
    for i in range(0,len(queue),batch):
        keys=[d["id"] for d in queue[i:i+batch]]
        queries=[]
        for j,repo in enumerate(keys):
            if not valid(repo): raise ValueError(repo)
            owner,name=repo.split("/")
            queries.append(f'r{j}:repository(owner:"{owner}", name:"{name}"){{... Repo}}')
        query="query {rateLimit{remaining cost} "+" ".join(queries)+"} fragment Repo on Repository {"+FIELDS+(README if docs else "")+"}"
        data=query_github(query)
        if data is None:
            print("GitHub 暂停授权查询，保留断点")
            break
        for j,repo in enumerate(keys):
            k=repo.lower()
            item=capture(data.get("r"+str(j)), records.get(k,{}))
            if item:
                records[k]=item
            else:
                records.setdefault(k, {"canonical": repo, "fetched": 0})["missed"] = int(time.time())
        tmp=out.with_suffix(".tmp")
        tmp.write_bytes(gzip.compress(json.dumps(records,ensure_ascii=False,separators=(",",":"),sort_keys=True).encode(),mtime=0))
        tmp.replace(out)
        print(i+len(keys),len(records),data["rateLimit"],flush=True)
        if data["rateLimit"]["remaining"]<200:break
        time.sleep(1)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--limit",type=int,default=100)
    p.add_argument("--batch",type=int,default=20)
    p.add_argument("--docs",action="store_true")
    p.add_argument("--output",type=Path,default=Path("data/observations.json.gz"))
    a=p.parse_args()
    collect(a.output,a.limit,a.batch,a.docs)
