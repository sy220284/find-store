"""Derive install hints only from public, non-preview release files."""
import re
from urllib.parse import unquote

PREVIEW = re.compile(r"(?:^|[._-])(?:preview|alpha|beta|nightly|dev|rc)[0-9]*(?:$|[._-])", re.I)
PACKAGES = {"apk":"A","exe":"W","msi":"W","dmg":"M","pkg":"M","deb":"L","rpm":"L","appimage":"L"}
SKIP = re.compile(r"debug|unsigned|nightly|test-build|beta|alpha|uninstall|symbols|source-code|checksums|delta|experimental|(?:-r\d+|\.pkg)\.apk$|(?:^|[-_.])(sdk|cli|server|daemon|updater|driver|tools?)(?:[-_.]|$)",re.I)


def describe(d, record):
    if record.get("missed",0)>record.get("fetched",0):
        d["missingSince"]=record["missed"]
    if record.get("canonical","").lower()!=d["id"].lower():
        d["formerName"]=d["id"]
    rel=record.get("release")
    if not rel or PREVIEW.search(rel.get("tag_name") or "") or record.get("archived") or d.get("missingSince"): return
    prefix="https://github.com/"+record["canonical"]+"/releases/download/"
    packages=[]
    for asset in rel["assets"]:
        name=asset["name"]
        os=PACKAGES.get(name.rsplit(".",1)[-1].lower())
        if not os and re.search(r"portable.*\.zip$|\.portable\.zip$",name,re.I) and re.search(r"windows|win32|win64|(?:^|[-_.])win(?:[-_.]|$)",name,re.I):
            os="W"
        url=asset["browser_download_url"]
        if not os or PREVIEW.search(name) or SKIP.search(name) or not url.startswith(prefix) or not re.fullmatch(r"[\w%+.-]+/[\w%+.-]+",url[len(prefix):]) or asset["size"]<=0: continue
        if unquote(url.rsplit("/",1)[1])!=name or re.search(r"[/\\]",name):continue
        if os not in d["platforms"]: d["platforms"]+=os
        packages.append({**asset,"state":"uploaded"})
    if not packages:
        if rel["assets"] and all(re.search("debug",a["name"],re.I) for a in rel["assets"]):
            d["debugOnly"]=True
        return
    d["packages"]=packages[:16]
    if d.get("editor") or d.get("unreviewed") or d.get("origin") in ("Obsidian","笔记主题","命令行工具","终端界面工具","自托管"):return
    if re.search(r"\b(sdk|library|framework|cli|driver|firmware|plugin|command.line|server)\b|命令行|驱动程序|固件|插件",d.get("original","")+" "+d["desc"],re.I):return
    if any(re.search(r"\.(apk|dmg|msi|appimage)$|(?:setup|install).*\.exe$",p["name"],re.I) for p in packages):
        d["level"]=1
        d["installEvidence"]="GitHub 正式版安装文件"


def version_rows(docs):
    return {d["id"].lower():[d.get("version"),d.get("fetched")] for d in docs if d.get("version") and not d.get("missingSince")}


def identities(docs, records):
    """Match only GitHub stable node IDs, never a similar name or a fork."""
    groups = {}
    for d in docs:
        row = records.get(d["id"].lower(), {})
        if row.get("nodeId"):
            groups.setdefault(row["nodeId"], []).append(d)
    aliases = {}
    for group in groups.values():
        if len(group)==1: continue
        best=min(group,key=lambda d:(
            not d.get("editor"),
            records[d["id"].lower()]["canonical"].lower()!=d["id"].lower(),
            d["id"].lower()))
        best["aliases"]=[d["id"] for d in group if d is not best]
        for old in best["aliases"]: aliases[old.lower()]=best["id"]
    return aliases


def platform_hints(d):
    if d.get("editor") or d.get("origin") in ("Obsidian","笔记主题"): return
    source = (d.get("original") or "")+" "+(d.get("topics") or "")
    if re.search(r"not (?:for |available on )?|unsupported|不支持|非官方|without|except |alternative to",source,re.I):return
    for key,os in [("A","android"),("I","ios|iphone|ipad"),("W","windows|win32"),("M","macos|mac os x"),("L","linux")]:
        if key in d["platforms"]:continue
        if re.search(rf"\b(?:{os})[- ](?:desktop[- ])?(?:application|app|client|utility|tool|launcher|player|editor|manager)\b|\b(?:app|application|client|utility|tool|editor|available|runs|works|built) (?:for|on) (?:{os})\b",source,re.I):
            d["platforms"]+=key
            d.setdefault("platformHints",[]).append(key)
