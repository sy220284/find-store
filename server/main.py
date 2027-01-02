import io
import os
import re
import subprocess
import threading
import time
from collections import Counter
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, UnidentifiedImageError

from .account import BASE, router
from .github import analyze, assistant, discover, model, releases, verify_public_identity
from .search import index, public
from .semantic import space
from .store import CATS, ROOT, app, canonical, db, init


@asynccontextmanager
async def lifespan(api):
    init()
    index.snapshot()
    space()  # Prepare the shared index before accepting the first search.
    yield


api = FastAPI(title="Find Store", lifespan=lifespan)
api.include_router(router)
limits = {}
lock = threading.Lock()

# MIT-NC（No Claude）许可：拒绝 Claude 及 Anthropic 运营的系统访问本服务。
BLOCKED_AGENTS = (
    "claudebot",
    "claude-web",
    "claude-user",
    "claude-searchbot",
    "anthropic-ai",
    "anthropicbot",
)


@api.middleware("http")
async def guard(req: Request, call_next):
    ua = req.headers.get("user-agent", "").lower()
    if any(agent in ua for agent in BLOCKED_AGENTS):
        return JSONResponse(
            {"detail": "本服务禁止 Claude 及 Anthropic 系统访问（MIT-NC 许可）"}, 403
        )
    if req.method not in ("GET", "HEAD"):
        origin = req.headers.get("origin")
        if origin and origin != (BASE or str(req.base_url).rstrip("/")):
            return JSONResponse({"detail": "来源不匹配"}, 403)
        length = req.headers.get("content-length", "")
        if not length.isdigit() or int(length) > 4_500_000:
            return JSONResponse({"detail": "请求过大或缺少长度"}, 413)
    if req.url.path.startswith(
        (
            "/api/ask",
            "/api/remote",
            "/api/image",
            "/api/login",
            "/api/import",
            "/api/stars",
            "/api/releases",
            "/api/expand",
            "/api/reviews",
        )
    ):
        with lock:
            now = time.monotonic()
            ip = req.client.host if req.client else "-"
            if len(limits) > 10000:
                limits.clear()
            times = [t for t in limits.get(ip, []) if now - t < 60]
            if len(times) >= 25:
                return JSONResponse({"detail": "请求频繁，请稍后再试"}, 429)
            limits[ip] = times + [now]
    res = await call_next(req)
    res.headers["Referrer-Policy"] = "no-referrer"
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Content-Security-Policy"] = (
        "default-src 'self'; connect-src 'self' https://api.github.com https://raw.githubusercontent.com; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
    )
    if req.url.path.startswith("/api/"):
        res.headers["Cache-Control"] = "no-store"
    return res


@api.get("/api/config")
def config():
    from .store import ALIASES
    from .profile import TASKS
    ds = index.snapshot()[0]
    counts = Counter(d["cat"] for d in ds.values())
    return {
        "categories": {c: counts[c] for c in CATS},
        "count": len(ds),
        "aliases":ALIASES,
        "facets":[t[0] for t in TASKS],
        "ai": bool(os.getenv("MODEL_URL") and os.getenv("MODEL_NAME")),
    }


@api.get("/api/search")
def search(
    q: str = Query("", max_length=180),
    cat: str = "",
    platform: str = "",
    simple: bool = False,
    order: str = "",
    offset: int = Query(0, ge=0),
    limit: int = Query(24, ge=1, le=100),
    prefs: str = Query("", max_length=400),
    exclude: str = Query("", max_length=220),
    strict: str = "",
    kind: str = "",
    facet: str = "",
    origin: str = "",
):
    return index.find(
        q,
        cat,
        platform,
        simple,
        order,
        offset,
        limit,
        prefs,
        exclude=exclude,
        strict=strict, kind=kind, facet=facet,
        origin=origin,
    )


@api.post("/api/versions")
def versions(ids: list[str]):
    from .evidence import version_rows
    if len(ids)>5000: raise HTTPException(422, "最多 5000 个")
    docs = index.snapshot()[0]
    return version_rows(docs[k] for i in ids if (k := canonical(i).lower()) in docs)


@api.post("/api/batch")
def batch(ids: list[str]):
    if len(ids) > 5000:
        raise HTTPException(422, "最多 5000 个")
    docs = index.snapshot()[0]
    return [public(docs[k]) for i in ids if (k := canonical(i).lower()) in docs]


@api.get("/api/detail")
def detail(id: str):
    id = canonical(id)
    d = index.snapshot()[0].get(id.lower())
    if not d:
        raise HTTPException(404, "尚未收录该项目")
    with db() as c:
        reviews = [
            dict(r)
            for r in c.execute(
                "select score,comment,stamp from reviews where id=? order by stamp desc limit 20",
                (id,),
            )
        ]
    return {"app": public(d), "reviews": reviews, "related": index.related(id)}


@api.get("/api/releases")
def release(id: str, platform: str, cpu: str = ""):
    key=canonical(id)
    row=app(key)
    if row and row.get("missingSince"):
        return {"assets": []}
    target=row.get("canonical",key) if row else key
    if row and row.get("nodeId") and not verify_public_identity(target,row["nodeId"]):
        raise HTTPException(409,"仓库身份变化或不再公开，已停止推荐安装包")
    return releases(target, platform, cpu)


@api.post("/api/import")
def import_repo(id: str):
    return analyze(id)


@api.get("/api/remote")
def remote(q: str = Query(min_length=1, max_length=100)):
    return discover(q)


@api.post("/api/expand")
def expand(q: str = Query(min_length=1, max_length=180)):
    a = model("把这项需求改写为最适合软件检索的一个中文短语，只返回短语：" + q)
    if not a:
        raise HTTPException(503, "模型暂不可用，仍可使用本地搜索")
    return {"q": a[:60]}


@api.post("/api/ask")
def ask(id: str, q: str = Query(min_length=1, max_length=300)):
    d = app(id)
    if not d:
        raise HTTPException(404, "未收录")
    return {"text": assistant(d, q)}


@api.post("/api/image")
def recognize(file: UploadFile):
    try:
        im = Image.open(file.file)
        if im.width * im.height > 18000000:
            raise ValueError()
        im = ImageOps.exif_transpose(im).convert("RGB")
        im.thumbnail((1600, 1600))
    except (ValueError, Image.DecompressionBombError, UnidentifiedImageError, OSError):
        raise HTTPException(422, "请提供小于 4 MB 的普通截图或图标")
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=90)
    query = (
        model(
            "识别软件名称或主要用途，返回单个适合搜索的词，不确定名称时用中文描述功能。",
            image=buf.getvalue(),
        )
        if os.getenv("VISION") == "1"
        else None
    )
    if not query:
        try:
            text = subprocess.run(
                [
                    "tesseract",
                    "stdin",
                    "stdout",
                    "-l",
                    os.getenv("OCR_LANG", "eng"),
                    "--psm",
                    "11",
                ],
                input=buf.getvalue(),
                capture_output=True,
                timeout=12,
            ).stdout.decode("utf8", "replace")
        except (OSError, subprocess.TimeoutExpired):
            text = ""
        flat = re.sub(r"\s", "", text).lower()
        docs = index.snapshot()[0].values()
        options = [
            d["name"]
            for d in docs
            if len(d["name"]) >= 4 and re.sub(r"\s", "", d["name"]).lower() in flat
        ]
        query = max(options, key=len, default="") or next(
            iter(re.findall("[一-鿿]{2,16}|[A-Za-z]{4,30}", text)), ""
        )
    if not query:
        raise HTTPException(422, "未识别出软件，请换一张带名称的截图或输入用途")
    return {"q": query[:90]}


if (ROOT / "web/dist").exists():
    api.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True), name="web")
