"""Derive install hints only from public, non-preview release files."""
import re
from urllib.parse import unquote

PACKAGES = {"apk":"A","exe":"W","msi":"W","dmg":"M","pkg":"M","deb":"L","rpm":"L","appimage":"L"}
SKIP = re.compile(r"debug|unsigned|nightly|test-build|beta|alpha|uninstall|symbols|source-code|checksums|delta|experimental|(?:-r\d+|\.pkg)\.apk$|(?:^|[-_.])(sdk|cli|server|daemon|updater|driver|tools?)(?:[-_.]|$)",re.I)


def describe(d, record):
    if record.get("missed",0)>record.get("fetched",0):
        d["missingSince"]=record["missed"]
    if record.get("canonical","").lower()!=d["id"].lower():
        d["formerName"]=d["id"]
    rel=record.get("release")
    if not rel or record.get("archived") or d.get("missingSince"): return
    prefix="https://github.com/"+record["canonical"]+"/releases/download/"
    packages=[]
    for asset in rel["assets"]:
        name=asset["name"]
        os=PACKAGES.get(name.rsplit(".",1)[-1].lower())
        url=asset["browser_download_url"]
        if not os or SKIP.search(name) or not url.startswith(prefix) or not re.fullmatch(r"[\w%+.-]+/[\w%+.-]+",url[len(prefix):]) or asset["size"]<=0: continue
        if unquote(url.rsplit("/",1)[1])!=name or re.search(r"[/\\]",name):continue
        if os not in d["platforms"]: d["platforms"]+=os
        packages.append({**asset,"state":"uploaded"})
    if not packages:return
    d["packages"]=packages[:16]
    if d.get("editor") or d.get("unreviewed") or d.get("origin") in ("Obsidian","笔记主题","命令行工具","终端界面工具","自托管"):return
    if re.search(r"\b(sdk|library|framework|cli|driver|firmware|plugin|command.line|server)\b|命令行|驱动程序|固件|插件",d.get("original","")+" "+d["desc"],re.I):return
    if any(re.search(r"\.(apk|dmg|msi|appimage)$|(?:setup|install).*\.exe$",p["name"],re.I) for p in packages):
        d["level"]=1
        d["installEvidence"]="GitHub 正式版安装文件"


def version_rows(docs):
    return {d["id"].lower():[d.get("version"),d.get("fetched")] for d in docs if d.get("version") and not d.get("missingSince")}
