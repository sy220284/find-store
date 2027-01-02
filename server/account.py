"""OAuth identity only. No repo scopes and no persisted provider token."""

import base64
import hashlib
import os
import re
import secrets
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse

from .github import gh, metadata
from .search import index
from .store import cached, canonical, db, put, save, valid

router = APIRouter(prefix="/api")
CLIENT = os.getenv("GH_CLIENT_ID")
SECRET = os.getenv("GH_CLIENT_SECRET")
BASE = os.getenv("PUBLIC_URL", "").rstrip("/")


def identity(req):
    return cached("auth:" + req.cookies.get("sid", "")) or {}


def require(req):
    who = identity(req)
    if not who:
        raise HTTPException(401, "请先登录 GitHub")
    return who["id"]


def cookie(res, key, value, ttl):
    res.set_cookie(
        key,
        value,
        max_age=ttl,
        httponly=True,
        secure=BASE.startswith("https:"),
        samesite="lax",
    )
    return res


@router.get("/me")
def me(request: Request):
    who = identity(request)
    with db() as c:
        return dict(
            enabled=bool(CLIENT and SECRET and BASE),
            name=who.get("login"),
            shelf=[r[0] for r in c.execute("select id from shelf where user=?", (who.get("id"),))],
        )


@router.get("/login")
def login():
    if not (CLIENT and SECRET and BASE):
        raise HTTPException(503, "未配置 GitHub OAuth")
    state = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    put("state:" + state, verifier, 600)
    params = urlencode(
        dict(
            client_id=CLIENT,
            redirect_uri=BASE + "/api/callback",
            state=state,
            code_challenge_method="S256",
            code_challenge=base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .decode()
            .rstrip("="),
        )
    )
    return cookie(
        RedirectResponse("https://github.com/login/oauth/authorize?" + params),
        "oauth",
        state,
        600,
    )


@router.get("/callback")
def callback(request: Request, code: str = "", state: str = ""):
    if not state or state != request.cookies.get("oauth") or not (v := cached("state:" + state)):
        raise HTTPException(400, "授权已失效，请重新登录")
    put("state:" + state, None, 0)
    try:
        token = (
            httpx.post(
                "https://github.com/login/oauth/access_token",
                data=dict(
                    client_id=CLIENT,
                    client_secret=SECRET,
                    code=code,
                    redirect_uri=BASE + "/api/callback",
                    code_verifier=v,
                ),
                headers={"Accept": "application/json"},
                timeout=12,
            )
            .raise_for_status()
            .json()["access_token"]
        )
        who = gh("/user", token=token)
        sid = secrets.token_urlsafe(36)
        put("auth:" + sid, dict(id=str(who["id"]), login=who["login"]), 604800)
    except (ValueError, httpx.HTTPError, KeyError, TypeError):
        raise HTTPException(400, "授权失败，请重试")
    return cookie(RedirectResponse("/#mine"), "sid", sid, 604800)


@router.post("/logout")
def logout(request: Request):
    put("auth:" + request.cookies.get("sid", ""), None, 0)
    return {"ok": True}


@router.post("/shelf")
def shelf(request: Request, data: dict):
    user = require(request)
    ids = data.get("ids", [])
    if (
        not isinstance(ids, list)
        or len(ids) > 5000
        or not all(isinstance(i, str) and valid(i) for i in ids)
    ):
        raise HTTPException(422, "收藏列表无效")
    ids = [canonical(i) for i in ids]
    with db() as c:
        c.executemany(
            "delete from shelf where user=? and id=?"
            if data.get("remove")
            else "insert or ignore into shelf values(?,?)",
            [(user, i) for i in ids],
        )
    return {"ok": True}


@router.get("/stars/{login}")
def stars(login: str, page: int = 1):
    if not re.fullmatch("[a-zA-Z0-9-]{1,39}", login) or page < 1:
        raise HTTPException(422, "请输入 GitHub 用户名")
    raw = gh(f"/users/{login}/starred?per_page=100&page={page}")
    if raw is None:
        raise HTTPException(404, "未找到用户")
    items = [metadata(i) for i in raw if not i.get("private")]
    save(items, "github")
    return {"ids": [i["id"] for i in items], "more": len(raw) == 100}


@router.post("/reviews")
def review(request: Request, data: dict):
    user = require(request)
    repo = data.get("id", "")
    if isinstance(repo, str):
        repo = canonical(repo)
    s = data.get("score")
    comment = data.get("comment")
    if (
        not isinstance(repo, str)
        or repo.lower() not in index.snapshot()[0]
        or type(s) is not int
        or not 1 <= s <= 5
        or not isinstance(comment, str)
        or not 1 <= len(comment.strip()) <= 400
    ):
        raise HTTPException(422, "需要评分和 1–400 字评价")
    repo = index.snapshot()[0][repo.lower()]["id"]
    with db() as c:
        c.execute(
            "insert or replace into reviews values(?,?,?,?,unixepoch())",
            (user, repo, s, comment),
        )
        c.execute("update review_versions set revision=revision+1")
    return {"ok": True}
