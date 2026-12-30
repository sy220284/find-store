import unittest
from unittest.mock import patch
import httpx
from fastapi import HTTPException
from server.github import gh
from server import store
from tempfile import TemporaryDirectory

class RequestTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        before=store.DB
        self.addCleanup(setattr,store,"DB",before)
        store.DB=temp.name+"/cache.sqlite"
        with store.db() as c:
            c.execute("create table cache(key text primary key, expires int, value text)")

    @patch.dict("os.environ", {"GITHUB_TOKEN":"test"})
    @patch("server.github.httpx.get")
    def test_validator(self, get):
        req=httpx.Request("GET","https://api.github.com/repos/a/b")
        get.side_effect=[httpx.Response(200, request=req, headers={"etag":'"etag"'}, json={"name":"demo","private":False}),
                         httpx.Response(304,request=req)]
        self.assertEqual(gh("/repos/a/b",-1),gh("/repos/a/b"))
        self.assertEqual(get.call_args.kwargs["headers"]["If-None-Match"],'"etag"')

    @patch("server.github.httpx.get")
    def test_denied_is_not_quota(self,get):
        get.return_value=httpx.Response(403,text="denied")
        with self.assertRaises(HTTPException) as e:gh("/repos/x/y")
        self.assertEqual(e.exception.status_code,403)
        get.return_value=httpx.Response(429,headers={"retry-after":"10"})
        for path in ["/repos/a/b","/repos/c/d"]:
            with self.assertRaises(HTTPException) as e:gh(path)
            self.assertEqual(e.exception.status_code,429)
        self.assertEqual(get.call_count,2)


class FeedTests(unittest.TestCase):
    def test_missing_and_release_only_entries(self):
        import gzip
        import json
        from pathlib import Path
        from scripts.collect import collect

        entries = [dict(id=name, level=1) for name in ["a/aa", "a/bb"]]
        with TemporaryDirectory() as folder, patch("scripts.collect.featured", return_value=entries), \
                patch("scripts.collect.extra_docs", return_value=[]), \
                patch("scripts.collect.subprocess.run") as run:
            target = Path(folder) / "sample.gz"
            target.write_bytes(gzip.compress(json.dumps({
                "a/bb": {"canonical":"a/bb", "fetched": 42}
            }).encode()))
            run.return_value.stdout = json.dumps({
                "data": {"r0": None, "rateLimit": {"remaining": 100}},
                "errors": [{"type": "NOT_FOUND"}]
            })
            collect(target, 1, 1, True)
            collect(target, 1, 1, True)
            self.assertIn('name:"aa"', run.call_args_list[0].args[0][-1])
            self.assertIn('name:"bb"', run.call_args_list[1].args[0][-1])
            self.assertEqual(json.loads(gzip.decompress(target.read_bytes()))["a/bb"]["fetched"], 42)
