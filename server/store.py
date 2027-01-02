"""Durable catalogue, HTTP cache, popularity observations and private shelves."""

import gzip
import json
import os
import re
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DB = os.getenv("STORE_DB", str(ROOT / "find.sqlite"))
CATS = "人工智能 影音娱乐 图片设计 写作阅读 办公效率 手机工具 电脑工具 文件存储 网络工具 游戏娱乐 学习教育 智能生活 隐私安全 插件扩展 开发工具 资源素材 数据分析 地图出行 运维部署 硬件物联 科学计算 团队协作".split()
PLAT = dict(A="Android", W="Windows", M="macOS", L="Linux", I="iOS", B="网页")
REPO = r"[a-zA-Z0-9][\w.-]{0,99}/[\w.-]{1,100}"


def valid(repo):
    return bool(re.fullmatch(REPO, repo, re.ASCII)) and repo.split("/")[-1] not in {
        ".",
        "..",
    }


@contextmanager
def db():
    c = sqlite3.connect(DB, timeout=12)
    c.row_factory = sqlite3.Row
    try:
        with c:
            yield c
    finally:
        c.close()


def init():
    with db() as c:
        c.executescript("""
  pragma journal_mode=WAL;
  create table if not exists apps(id text collate nocase primary key, doc text not null);
  create table if not exists cache(key text primary key, expires int, value text);
  create table if not exists stars(id text collate nocase, day int, count int, primary key(id, day));
  create table if not exists shelf(user text, id text collate nocase, primary key(user,id));
  create table if not exists reviews(user text,id text collate nocase, score int, comment text, stamp int, primary key(user,id));
  create table if not exists versions(id integer primary key, revision integer);
  insert or ignore into versions values(1,0);
  create table if not exists review_versions(id integer primary key, revision integer);
  insert or ignore into review_versions values(1,0);
  """)
    sync_catalog()


def extra_docs():
    supplement = json.loads((ROOT / "data/supplement.json").read_text(encoding="utf8"))
    reserved = {d["id"].lower() for d in supplement}
    if len(reserved) != len(supplement):
        raise ValueError("补充项目重复")
    yield from supplement
    for i in range(32):
        with gzip.open(ROOT / f"data/extra/{i:02}.json.gz", "rt", encoding="utf8") as fp:
            yield from (d for d in json.load(fp) if d["id"].lower() not in reserved)


def sync_catalog():
    # Replace the distributed snapshot atomically. Retain only GitHub observations
    # and user imports. Shelves, notes and reviews have independent storage.
    with db() as c:
        c.execute("begin immediate")
        observed = {}
        for key, raw in c.execute(
            "select id,doc from apps where json_extract(doc,'$.observed') is not null"
        ):
            item = json.loads(raw)
            if not valid(key):
                continue
            fields = {
                k: item[k]
                for k in (
                    "stars",
                    "growth",
                    "observed",
                    "archived",
                    "created",
                    "repoUpdated",
                    "nodeId",
                    "updated",
                    "ghdesc",
                    "topics",
                )
                if k in item
            }
            observed[key.lower()] = (key, fields)
        c.execute("delete from apps")
        from itertools import chain

        from .ingest import classify

        with gzip.open(ROOT / "data/popularity.json.gz", "rt") as stream:
            stats = json.load(stream)

        from .profile import enrich
        from .capabilities import attach
        snapshot = ROOT / "data/observations.json.gz"
        records = json.loads(gzip.decompress(snapshot.read_bytes())) if snapshot.exists() else {}

        from .evidence import identities
        timeline = ROOT / "data/timeline.json.gz"
        dates = json.loads(gzip.decompress(timeline.read_bytes())) if timeline.exists() else {}
        screen_path = ROOT / "data/screens.json.gz"
        media = json.loads(gzip.decompress(screen_path.read_bytes())) if screen_path.exists() else {}
        identity_conflicts = {k for k,row in records.items() if dates.get(k,{}).get("nodeId") and row.get("nodeId") and dates[k]["nodeId"] != row["nodeId"]}
        records = {k:v for k,v in records.items() if k not in identity_conflicts}
        sources = {**dates, **{k:{**dates.get(k,{}),**v} for k,v in records.items()}}
        snapshot_docs = list(chain(featured(), extra_docs()))
        redirects = identities(snapshot_docs, sources)
        for old, new in redirects.items():
            for table in ("shelf","stars","reviews"):
                c.execute(f"update or ignore {table} set id=? where id=?",(new,old))
            c.execute("delete from shelf where id=?",(old,))
            if old in observed:
                old_fields=observed.pop(old)[1]
                if old_fields["observed"]>observed.get(new.lower(),("",{}))[1].get("observed",0):
                    observed[new.lower()]=(new,old_fields)
        def rows():
            for d in snapshot_docs:
                if d["id"].lower() in redirects:
                    continue
                key = d["id"]
                if (
                    not valid(key)
                    or d["url"] != "https://github.com/" + key
                    or d["cat"] not in CATS
                ):
                    raise ValueError(key)
                if key.lower() in stats:
                    d["stars"], d["updated"] = stats[key.lower()]
                enrich(d, records.get(key.lower()))
                stamp=dates.get(key.lower(),{})
                if stamp.get("checked",0)>d.get("fetched",0):
                    if stamp.get("missing"):
                        d["missingSince"]=stamp["checked"]
                    elif stamp.get("nodeId") and d.get("nodeId",stamp["nodeId"])==stamp["nodeId"]:
                        for field in ("created","updated","repoUpdated","nodeId","canonical","archived"):
                            d[field]=stamp[field]
                        d["checked"]=stamp["checked"]
                        d.pop("missingSince",None)
                local=observed.pop(key.lower(), (key, {}))[1]
                if local.get("observed",0)>max(d.get("fetched",0),stamp.get("checked",0)):
                    d.update(local)
                images = media.get(d.get("nodeId"), {})
                if images.get("screens") and not d.get("screens"):
                    d["screens"] = images["screens"]
                    d["screensChecked"] = images["checked"]
                if key.lower() in identity_conflicts:
                    d["identityConflict"] = True
                    d["missingSince"] = max(stamp.get("checked",0),1)
                    for field in ("packages","version","released"):
                        d.pop(field,None)
                attach(d)
                yield key, json.dumps(d, ensure_ascii=False)
            for key, fields in observed.values():
                title = key.split("/")[1]
                desc = fields.get("ghdesc") or "仓库没有提供简介"
                cat = classify(desc)
                doc = dict(
                    id=key,
                    name=title,
                    title=cat + " · " + title,
                    desc=desc,
                    cat=cat,
                    level=4,
                    platforms="",
                    tags=fields.get("topics") or "",
                    url="https://github.com/" + key,
                    **fields,
                )
                yield key, json.dumps(doc, ensure_ascii=False)

        c.executemany("insert into apps values(?,?)", rows())
        c.execute("update versions set revision=revision+1")
    ALIASES.clear()
    ALIASES.update({**STATIC_ALIASES,**redirects})
    from .semantic import space
    space.cache_clear()


def featured():
    for i, line in enumerate((ROOT / "data/featured.tsv").read_text(encoding="utf8").splitlines()):
        if not line or line.startswith("#"):
            continue
        id, name, title, cat, platforms, level, desc, tags, url, guide, limit = line.split("|")
        assert valid(id) and cat in CATS
        yield dict(
            id=id,
            name=name,
            title=title,
            cat=cat,
            platforms=platforms,
            level=int(level),
            desc=desc,
            tags=tags,
            url=url,
            guide=guide,
            limit=limit,
            editor=i,
        )


STATIC_ALIASES = {
    "comfyanonymous/comfyui": "Comfy-Org/ComfyUI",
    "koodoreader/koodo-reader": "koodo-reader/koodo-reader",
}

ALIASES = STATIC_ALIASES.copy()

def canonical(repo):
    return ALIASES.get(repo.lower(), repo)


def app(id):
    id = canonical(id)
    with db() as c:
        row = c.execute("select doc from apps where id=?", (id,)).fetchone()
        return json.loads(row[0]) if row else None


def save(items, source):
    with db() as c:
        changed = False
        for d in items:
            if not valid(d["id"]):
                continue
            d = {**d, "id": canonical(d["id"])}
            row = c.execute("select doc from apps where id=?", (d["id"],)).fetchone()
            prev = json.loads(row[0]) if row else {}
            if prev.get("nodeId") and d.get("nodeId") and prev["nodeId"] != d["nodeId"]:
                prev["missingSince"] = int(time.time())
                prev["identityConflict"] = True
                for field in ("packages","version","released"):
                    prev.pop(field,None)
                c.execute("update apps set doc=? where id=?", (json.dumps(prev,ensure_ascii=False),prev["id"]))
                changed = True
                continue
            merged = {**prev, **d}
            if prev and source == "github":
                merged = {**d, **prev}
                for key in (
                    "stars",
                    "growth",
                    "observed",
                    "archived",
                    "created",
                    "repoUpdated",
                    "nodeId",
                    "updated",
                    "ghdesc",
                    "topics",
                    "license",
                ):
                    if key in d:
                        merged[key] = d[key]
            if merged == prev:
                continue
            changed = True
            c.execute(
                "insert or replace into apps values(?,?)",
                (merged["id"], json.dumps(merged, ensure_ascii=False)),
            )
        if changed:
            c.execute("update versions set revision=revision+1")


def cached(key):
    with db() as c:
        row = c.execute(
            "select value from cache where key=? and expires>?", (key, time.time())
        ).fetchone()
        if row:
            return json.loads(row[0])


def put(key, value, seconds):
    with db() as c:
        c.execute("delete from cache where expires<?", (time.time(),))
        c.execute(
            "insert or replace into cache values(?,?,?)",
            (key, time.time() + seconds, json.dumps(value)),
        )


def observation(repo, stars):
    day = int(time.time() // 86400)
    with db() as c:
        c.execute("insert or replace into stars values(?,?,?)", (repo, day, stars))
        c.execute("delete from stars where day<?", (day - 32,))
        row = c.execute("select count from stars where id=? and day=?", (repo, day - 7)).fetchone()
    return stars - row[0] if row else None
