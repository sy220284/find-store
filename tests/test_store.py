import pathlib
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from server import store
from server.github import releases, resolve_asset
from server.main import api
from server.search import index


class StoreTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.old = store.DB
        store.DB = str(pathlib.Path(cls.tmp.name) / "test.sqlite")
        index.rev = None
        cls.client = TestClient(api)
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        cls.tmp.cleanup()
        store.DB = cls.old
        index.rev = None

    def test_catalog(self):
        r = self.client.get("/api/config").json()
        print("catalog:", r["count"])
        self.assertEqual(list(r["categories"]), store.CATS)
        previous = [
            192,
            1147,
            623,
            1126,
            454,
            733,
            2537,
            471,
            1141,
            539,
            214,
            842,
            349,
            12507,
            5427,
            103,
        ]
        for i, cat in enumerate(store.CATS):
            self.assertGreater(r["categories"][cat], previous[i] if i < len(previous) else 0, cat)
        self.assertEqual(r["count"], sum(r["categories"].values()))
        self.assertGreaterEqual(r["count"], 10000)
        for item in index.snapshot()[0].values():
            self.assertTrue(store.valid(item["id"]))
            self.assertEqual(item["url"], "https://github.com/" + item["id"])
            self.assertFalse(set(item) & {"icon", "shots", "package", "sourceURL"})
            self.assertIn(item["level"], range(5))

    def test_windows_and_refinements(self):
        docs = index.snapshot()[0]
        self.assertGreater(len(docs), 11500)
        self.assertIn("W", docs["werwolv/imhex"]["platforms"])
        self.assertTrue(docs["localsend/localsend"]["guide"])
        self.assertEqual(len(docs), len({d["id"].lower() for d in docs.values()}))
        res = self.client.get(
            "/api/search",
            params={"q": "传文件", "strict": "web", "exclude": "LocalSend", "order": "quality"},
        ).json()["items"]
        self.assertEqual(res[0]["name"], "PairDrop")
        self.assertTrue(all(d["level"] == 0 and d["name"] != "LocalSend" for d in res))
        self.assertTrue(all(x["guide"] for x in index.find(strict="guide")["items"]))

    def test_intent_parity(self):
        for line in (pathlib.Path(__file__).parent/"intent.tsv").read_text(encoding="utf8").splitlines():
            facet,q,names=line.split("|")
            hits=index.find(q=q,limit=3)["items"]
            self.assertTrue(hits and all(facet in d.get("facets",[]) for d in hits),q)
            if names:self.assertTrue(any(d["name"] in names.split(",") for d in hits),q)
            if "中文" in q:
                for d in hits:
                    self.assertTrue("中文" in d["tags"] or "中文界面待核实" in d["reason"])

    def test_extended_catalog(self):
        from collections import Counter

        from server.semantic import space

        docs = index.snapshot()[0]
        sources = Counter(d.get("origin") for d in docs.values() if d.get("origin"))
        print("source counts", sources)
        self.assertGreaterEqual(len(docs), 28000)
        self.assertGreaterEqual(len(sources), 16)
        self.assertGreater(sum(sources.values()) - sources["Obsidian"], 4000)
        for source, count in sources.items():
            result = self.client.get("/api/search", params={"origin": source}).json()
            self.assertEqual(result["total"], count)
            self.assertTrue(all(d["origin"] == source for d in result["items"]))
        addons = [x for x in docs.values() if x.get("unreviewed")]
        self.assertTrue(addons)
        self.assertTrue(
            all(x["origin"] == "Obsidian" and x["level"] >= 2 and x["limit"] for x in addons)
        )
        self.assertFalse(any(x.get("unreviewed") for x in index.find(limit=len(docs))["items"]))
        self.assertGreater(sum(k in space().pos for k, d in docs.items() if d.get("origin")), 15000)
        for d in docs.values():
            if d.get("origin"):
                self.assertRegex(d["title"], "[一-鿿]")
                self.assertEqual(d["url"], "https://github.com/" + d["id"])

    def test_additional_search(self):
        from pathlib import Path
        samples = Path(__file__).with_name("holdout.tsv").read_text().splitlines()
        missed=[]
        for row in samples:
            labels, query = row.split("|")
            items = index.find(q=query, limit=3)["items"]
            if not any(x["name"] in labels.split(",") for x in items):
                missed.append(query)
        print("Additional server search",len(samples),missed)
        self.assertLessEqual(len(missed),len(samples)*.1)

    def test_local_versions(self):
        versions=self.client.post("/api/versions",json=["LocalSend/LocalSend","missing/project"]).json()
        self.assertTrue(versions["localsend/localsend"][0])
        self.assertNotIn("missing/project",versions)

    def test_queries(self):
        n = 0
        miss = []
        for line in (
            pathlib.Path(__file__).with_name("queries.tsv").read_text(encoding="utf8").splitlines()
        ):
            target, *queries = line.split("|")
            for q in queries:
                n += 1
                names = [d["name"] for d in index.find(q, limit=3)["items"]]
                if target not in names:
                    miss.append((target, q, names))
        print("top-3:", n - len(miss), "/", n, "misses:", miss)
        self.assertGreaterEqual(n, 100)
        self.assertGreaterEqual(1 - len(miss) / n, 0.9)

    def test_constraints(self):
        r = index.find("免费 离线 密码管理", platform="W", simple=True)
        self.assertTrue(r["items"])
        for d in r["items"]:
            self.assertIn("离线", d["tags"])
            self.assertLessEqual(d["level"], 1)
            self.assertIn("W", d["platforms"])
        self.assertEqual(index.find("zzzzzznotarepositoryxxx")["total"], 0)
        self.assertEqual(index.find("locasend")["items"][0]["name"], "LocalSend")
        android = index.find("ComfyUI", platform="A", simple=True)["items"]
        self.assertNotIn("Comfy-Org/ComfyUI", [x["id"] for x in android])
        self.assertTrue(all("A" in x["platforms"] and x["level"] <= 1 for x in android))
        self.assertIn("legal-hkr/comfychair", [x["id"] for x in android])

    def test_release(self):
        def asset(name):
            return {
                "name": name,
                "browser_download_url": "https://github.com/test/app/releases/download/v1/" + name,
                "digest": "sha256:" + "b" * 64,
            }

        for f in (
            "source.zip",
            "not-installed.exe",
            "alpine-1-r0.apk",
            "app-debug.apk",
            "app-unsigned.apk",
            "../app.apk",
            "app.apk.exe",
        ):
            self.assertIsNone(resolve_asset(asset(f), "test/app", "A", "arm64"))
        a = asset("app-arm64-v8a.apk")
        self.assertTrue(resolve_asset(a, "test/app", "A", "arm64")["compatible"])
        self.assertFalse(resolve_asset(a, "test/app", "A", "x64")["compatible"])
        self.assertIsNone(resolve_asset(a, "test/other", "A", "arm64"))
        self.assertFalse(resolve_asset(asset("app.apk"), "test/app", "A", "")["compatible"])
        self.assertTrue(
            resolve_asset(asset("windows-x86_64.msi"), "test/app", "W", "x64")["compatible"]
        )
        with patch("server.github.gh", return_value={"prerelease": True, "assets": [a]}):
            self.assertFalse(releases("test/app", "A", "arm64")["assets"])

    def test_access(self):
        self.assertEqual(self.client.post("/api/shelf", json={"ids": []}).status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/shelf", json={}, headers={"Origin": "https://example.invalid"}
            ).status_code,
            403,
        )
        self.assertEqual(self.client.get("/api/callback?state=x").status_code, 400)
        self.assertEqual(
            self.client.post("/api/image", files={"file": ("bad.png", b"not valid")}).status_code,
            422,
        )
        self.assertEqual(self.client.post("/api/import?id=../foo", json={}).status_code, 422)
        self.assertEqual(self.client.get("/api/search?limit=101").status_code, 422)
        self.assertFalse(store.valid("org/.."))

    def test_shelf_and_review(self):
        client = self.client
        key = "localsend/localsend"
        try:
            store.put("auth:test", dict(id="guest", login="test"), 60)
            client.cookies.set("sid", "test")
            self.assertTrue(client.post("/api/shelf", json={"ids": [key, key]}).is_success)
            self.assertEqual(client.get("/api/me").json()["shelf"], [key])
            self.assertEqual(
                client.post(
                    "/api/reviews", json={"id": key, "score": 6, "comment": "x"}
                ).status_code,
                422,
            )
            for score in (2, 4):
                self.assertTrue(
                    client.post(
                        "/api/reviews",
                        json={"id": key, "score": score, "comment": "ok"},
                    ).is_success
                )
            result = client.get("/api/detail", params={"id": key}).json()
            self.assertEqual(result["app"]["rating"], 4)
            self.assertEqual(len(result["reviews"]), 1)
            client.post("/api/logout", json={})
            self.assertEqual(client.get("/api/me").json()["shelf"], [])
        finally:
            client.cookies.clear()

    def test_merge(self):
        key = "localsend/localsend"
        d = store.app(key)
        store.save([{"id": key, "title": "new", "stars": 55, "archived": True}], "github")
        self.assertEqual(store.app(key)["title"], d["title"])
        self.assertEqual(store.app(key)["stars"], 55)
        store.save([d], "editor")

    def test_semantic_and_alternatives(self):
        from server.semantic import space

        vectors = space()
        self.assertIsNotNone(vectors)
        self.assertIn("ollm/opencomic", vectors.nearest("看漫画"))
        self.assertFalse(vectors.nearest(""))
        d = self.client.get("/api/detail", params={"id": "localsend/localsend"}).json()
        ids = [x["id"] for x in d["related"]]
        self.assertIn("schlagmichdoch/PairDrop", ids)
        self.assertNotIn(d["app"]["id"], ids)
        other = self.client.post("/api/batch", json=["comfyanonymous/ComfyUI"]).json()
        self.assertEqual(other[0]["id"], "Comfy-Org/ComfyUI")

    def test_image_ocr(self):
        import io

        from PIL import Image

        out = io.BytesIO()
        Image.new("RGB", (20, 20)).save(out, "PNG")
        with patch("server.main.subprocess.run") as engine:
            engine.return_value.stdout = b"Open Source Apps: LocalSend"
            res = self.client.post("/api/image", files={"file": ("screen.png", out.getvalue())})
            self.assertEqual(res.json()["q"], "LocalSend")

    def test_public_boundary(self):
        import httpx

        from server.github import gh

        result = httpx.Response(
            200,
            json={"private": True, "full_name": "private/unlisted"},
            request=httpx.Request("GET", "https://api.github.com/repos/private/unlisted"),
        )
        with patch("server.github.httpx.get", return_value=result):
            self.assertIsNone(gh("/repos/private/unlisted"))
        self.assertIsNone(store.cached("gh:/repos/private/unlisted"))

    def test_privileged_token_never_reads_repository_subresources(self):
        import httpx
        from server.github import gh
        store.put("gh:/repos/example/secret", {"private": False}, 900)
        store.put("gh:/repos/example/secret/readme", {"content": "old-private"}, 900)
        def response(url, headers, timeout):
            if headers.get("Authorization"):
                return httpx.Response(200, json={"content": "private"}, request=httpx.Request("GET", url))
            return httpx.Response(404, request=httpx.Request("GET", url))
        with patch.dict("os.environ", {"GITHUB_TOKEN": "test-only"}), patch("server.github.httpx.get", side_effect=response):
            self.assertIsNone(gh("/repos/example/secret/readme"))

    def test_alias_and_review_identity(self):
        client = self.client
        store.put("auth:identity", dict(id="audit-guest", login="audit"), 60)
        client.cookies.set("sid", "identity")
        try:
            self.assertTrue(client.post("/api/shelf", json={"ids": ["comfyanonymous/comfyui"]}).is_success)
            self.assertTrue(client.post("/api/shelf", json={"ids": ["Comfy-Org/ComfyUI"], "remove": True}).is_success)
            self.assertEqual(client.get("/api/me").json()["shelf"], [])
            before = index.snapshot()[0]["localsend/localsend"]["id"]
            with store.db() as c:
                rev = c.execute("select revision from versions").fetchone()[0]
            self.assertTrue(client.post("/api/reviews", json={"id": "LOCALSEND/LOCALSEND", "score": 4, "comment": "ok"}).is_success)
            self.assertEqual(client.get("/api/detail", params={"id":"localsend/localsend"}).json()["app"]["id"], before)
            with store.db() as c:
                self.assertEqual(c.execute("select revision from versions").fetchone()[0], rev)
        finally:
            with store.db() as c:
                c.execute("delete from reviews where user=?",("audit-guest",))
                c.execute("update review_versions set revision=revision+1")
            client.cookies.clear()

    def test_search_negative_constraints_and_missing(self):
        results = index.find("不要安卓，只要windows的播放器")["items"]
        self.assertTrue(results)
        self.assertTrue(all("W" in d["platforms"] for d in results))
        self.assertTrue(all("B" in d["platforms"] for d in index.find("在浏览器中看视频")["items"]))
        self.assertFalse(index.find("PagePilot", strict="free")["items"])
        self.assertFalse(any(d.get("missingSince") for d in index.find("DuckDuckGo", simple=True)["items"]))

    def test_final_semantic_identities(self):
        from server.semantic import space
        docs = index.snapshot()[0]
        self.assertFalse(set(space().ids) - docs.keys())

    def test_claude_blocked(self):
        # MIT-NC（No Claude）：Claude 及 Anthropic 系 UA 一律 403，普通 UA 不受影响。
        for ua in (
            "ClaudeBot/1.0",
            "Claude-Web/1.0 (+claudeuser)",
            "Mozilla/5.0 compatible; anthropic-ai/1.0",
            "Claude-SearchBot/1.0",
            "AnthropicBot",
        ):
            r = self.client.get("/api/config", headers={"User-Agent": ua})
            self.assertEqual(r.status_code, 403, ua)
        ok = self.client.get(
            "/api/config", headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0)"}
        )
        self.assertEqual(ok.status_code, 200)

    def test_catalog_migration(self):
        from tempfile import TemporaryDirectory

        with (
            TemporaryDirectory() as tmp,
            patch.object(store, "DB", str(pathlib.Path(tmp) / "migrate.sqlite")),
        ):
            store.init()
            store.save([{"id": "old/removed", "url": "https://external.invalid/"}], "editor")
            store.save(
                [
                    {
                        "id": "user/import",
                        "observed": 123,
                        "ghdesc": "A game",
                        "icon": "https://external.invalid/old",
                    }
                ],
                "github",
            )
            with store.db() as conn:
                conn.execute("insert into shelf values('guest','user/import')")
            store.init()
            self.assertIsNone(store.app("old/removed"))
            self.assertEqual(store.app("user/import")["url"], "https://github.com/user/import")
            self.assertNotIn("icon", store.app("user/import"))
            with store.db() as conn:
                self.assertEqual(conn.execute("select id from shelf").fetchone()[0], "user/import")
            with (
                patch.object(store, "extra_docs", return_value=[{"id": "bad", "url": "invalid"}]),
                self.assertRaises(ValueError),
            ):
                store.sync_catalog()
            self.assertIsNotNone(store.app("user/import"))
