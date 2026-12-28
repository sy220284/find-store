"""Import discovery metadata only. Installation links are resolved separately."""

import datetime
import hashlib
import io
import json
import re
import sys
import time
import zipfile
from pathlib import Path

import httpx

from .store import CATS, ROOT, init, save, valid

SOURCES = {
    "fdroid": "https://f-droid.org/repo/index-v1.jar",
    "cask": "https://formulae.brew.sh/api/cask.json",
    "formula": "https://formulae.brew.sh/api/formula.json",
}
GROUPS = [
    "ai chat|artificial intelligence|llm|ollama|machine learning|gpt|generative ai",
    "audio|music|video|player|multimedia|recorder|subtitle|podcast",
    "camera|graphic|photo|image|design|paint|drawing",
    "read|writing|note|book|markdown|rss|news",
    "office|calendar|pdf|translation|task|document|time tracker|schedule",
    "launcher|keyboard|phone|wallpaper|app manager|sms|notification",
    "system|desktop|window|terminal|clipboard|menu bar|monitor",
    "sync|cloud storage|file |backup|storage|archive",
    "browser|internet|messaging|network|download|connectivity|vpn|remote|http|chat|social",
    "game|puzzle|gaming|emulator",
    "educat|science|math|study|language learning|dictionary",
    "sport|health|alarm|timer|clock|wallet|finance|market|calculator|weather|transport|habit|workout|navigation|home|map|travel|location|recipe|religion",
    "secur|privacy|password|encrypt|vault|2fa|authentication",
    "extension|plugin|add-on",
    "develop|debug|compiler|database|server|api|code editor|library|framework",
    "font|icon|resource|dataset",
]


def classify(s, fallback=14):
    return next((CATS[i] for i, g in enumerate(GROUPS) if re.search(g, s, re.I)), CATS[fallback])


def repo(url):
    m = re.match(r"https?://(?:www\.)?github\.com/([^/#?]+/[^/#?]+)", url or "", re.I)
    if m:
        r = m[1].removesuffix(".git")
        if valid(r) and not r.startswith(("orgs/", "topics/", "sponsors/")):
            return r


def iso(ms):
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.UTC).date().isoformat()


def fdroid(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        if z.getinfo("index-v1.json").file_size > 300_000_000:
            raise ValueError("index too large")
        idx = json.loads(z.read("index-v1.json"))
    for a in idx["apps"]:
        id = repo(a.get("sourceCode"))
        if not id:
            continue
        loc = a.get("localized", {})
        en = loc.get("en-US", {})
        zh = next(
            (loc[k] for k in ["zh-CN", "zh-Hans", "zh", "zh-TW", "zh-HK"] if k in loc),
            {},
        )
        pkg = a["packageName"]
        name = zh.get("name") or en.get("name") or a.get("name") or id.split("/")[1]
        tags = " ".join(a.get("categories", []))
        cat = classify(tags, 5)
        title = (zh.get("summary") or "").strip()[:36] or cat + " · " + name
        desc = zh.get("summary") or en.get("summary") or a.get("summary") or title
        pk = idx["packages"].get(pkg, [{}])[0]
        shots = []
        for k in ("zh-CN", "en-US"):
            for f in loc.get(k, {}).get("phoneScreenshots", [])[:5]:
                if re.fullmatch("[a-zA-Z0-9_. -]+", f):
                    shots.append(f"https://f-droid.org/repo/{pkg}/{k}/phoneScreenshots/{f}")
            if shots:
                break
        url = "https://f-droid.org/packages/" + pkg + "/"
        yield dict(
            id=id,
            name=name,
            title=title,
            cat=cat,
            desc=desc,
            original=en.get("summary", ""),
            tags=tags,
            level=1,
            platforms="A",
            url=url,
            sourceURL=url,
            package=pkg,
            shots=shots,
            icon="https://f-droid.org/repo/icons/" + a["icon"] if a.get("icon") else "",
            version=a.get("suggestedVersionName"),
            minSdk=pk.get("minSdkVersion"),
            updated=iso(a["lastUpdated"]),
            created=iso(a["added"]),
            license=a.get("license"),
            checked=int(time.time()),
        )


def brew(raw, cli):
    for a in json.loads(raw):
        if a.get("disabled") or a.get("deprecated"):
            continue
        url = a["urls"].get("stable", {}).get("url") if cli else a["url"]
        id = repo(url) or repo(a.get("homepage"))
        if (
            not id
            or id.lower() in ("google/fonts", "homebrew/homebrew-core", "homebrew/homebrew-cask")
            or "/homebrew-" in id.lower()
        ):
            continue
        token = a["name"] if cli else a["token"]
        if token.startswith("font-") or "@" in token:
            continue
        name = token if cli else (a["name"] or [token])[0]
        desc = a.get("desc") or name
        cat = classify(desc, 14 if cli else 6)
        source = "https://formulae.brew.sh/" + ("formula/" if cli else "cask/") + token
        yield dict(
            id=id,
            name=name,
            title=cat + " · " + name,
            desc=desc,
            original=desc,
            tags=token,
            cat=cat,
            platforms="M",
            level=4 if cli else 2,
            version=a["versions"]["stable"] if cli else a["version"],
            license=a.get("license"),
            url=source,
            sourceURL=source,
            checked=int(time.time()),
        )


def import_index(key, raw):
    items = {
        d["id"].lower(): d
        for d in (fdroid(raw) if key == "fdroid" else brew(raw, key == "formula"))
    }
    if not items:
        raise ValueError("目录为空，请检查上游格式")
    translations = dict(
        line.split("\t", 1)
        for line in (ROOT / "data/zh.tsv").read_text(encoding="utf8").splitlines()
        if "\t" in line
    )
    for d in items.values():
        src = d["desc"][:175]
        zh = translations.get(hashlib.sha256(src.encode()).hexdigest()[:16])
        if zh and not re.search("[一-鿿]", src):
            d.update(
                machine=True,
                title=zh.replace("▁", "").strip()[:34],
                desc=zh.replace("▁", "").strip(),
            )
    save(list(items.values()), key)
    return len(items)


def sync():
    init()
    for key in ("formula", "cask", "fdroid"):
        raw = (
            Path(sys.argv[1], key).read_bytes()
            if len(sys.argv) > 1
            else httpx.get(SOURCES[key], follow_redirects=True, timeout=120)
            .raise_for_status()
            .content
        )
        print(key, import_index(key, raw), flush=True)


if __name__ == "__main__":
    sync()
