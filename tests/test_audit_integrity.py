import gzip
import json
import tempfile
import unittest
from pathlib import Path
from scripts.collect import capture, collect
from unittest.mock import patch
from scripts.merge_feed import merge
from server.evidence import describe
from server.profile import project_kind

class AuditIntegrity(unittest.TestCase):
    def test_reused_path_does_not_mutate_history(self):
        old = {"nodeId":"old", "history":{"1": 7}}
        self.assertIsNone(capture({"isPrivate":False,"nameWithOwner":"demo/tool","id":"new","stargazerCount":9}, old))
        self.assertEqual(old["history"], {"1":7})

    def test_merge_preserves_digest_and_independent_documents(self):
        with tempfile.TemporaryDirectory() as td:
            a,b = Path(td)/"seed.gz",Path(td)/"prev.gz"
            asset = {"name":"app-x64.exe","size":10,"browser_download_url":"https://github.com/demo/tool/releases/download/v1/app-x64.exe"}
            old = {"canonical":"demo/tool","nodeId":"stable","fetched":10,"docsFetched":30,"summary":"new docs","history":{"1":9},"release":{"tag_name":"v1","assets":[{**asset,"digest":"sha256:"+"a"*64}]}}
            new = {"canonical":"demo/tool","nodeId":"stable","fetched":20,"history":{"2":11},"release":{"tag_name":"v1","assets":[{**asset,"digest":None}]}}
            for path,row in ((a,old),(b,new)):
                path.write_bytes(gzip.compress(json.dumps({"demo/tool":row}).encode()))
            merge(a,b)
            row=json.loads(gzip.decompress(a.read_bytes()))["demo/tool"]
            self.assertEqual(row["fetched"],20)
            self.assertEqual(row["release"]["assets"][0]["digest"],old["release"]["assets"][0]["digest"])
            self.assertEqual(row["summary"],"new docs")
            self.assertEqual(row["history"],{"1":9,"2":11})

    def test_portable_release_evidence(self):
        d={"id":"demo/tool","platforms":"","level":4,"desc":"Desktop app"}
        describe(d, {"canonical":"demo/tool","release":{"tag_name":"v1","assets":[{"name":"demo-windows-portable-x64.zip","size":10,"browser_download_url":"https://github.com/demo/tool/releases/download/v1/demo-windows-portable-x64.zip"}]}})
        self.assertIn("W",d["platforms"])
        self.assertEqual(project_kind(d),"便携软件")

    def test_timeline_only_identity_reuse_is_quarantined(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td); out=root/"observations.json.gz"
            (root/"timeline.json.gz").write_bytes(gzip.compress(json.dumps({"demo/tool":{"nodeId":"old","canonical":"demo/tool"}}).encode()))
            entry=dict(id="demo/tool",level=1,platforms="W")
            response={"rateLimit":{"remaining":100},"r0":{"isPrivate":False,"nameWithOwner":"demo/tool","id":"new","stargazerCount":9}}
            with patch("scripts.collect.featured",return_value=[entry]),patch("scripts.collect.extra_docs",return_value=[]),patch("scripts.collect.query_github",return_value=response):
                collect(out,1,1,False)
            row=json.loads(gzip.decompress(out.read_bytes()))["demo/tool"]
            self.assertEqual(row["nodeId"],"old")
            self.assertIn("missed",row)
            self.assertNotIn("release",row)

    def test_release_identity_uses_public_metadata(self):
        import httpx
        from server.github import verify_public_identity
        response=httpx.Response(200,json={"private":False,"node_id":"new"},request=httpx.Request("GET","https://api.github.com/repos/demo/tool"))
        with patch("server.github.httpx.get",return_value=response) as get:
            self.assertFalse(verify_public_identity("demo/tool","old"))
            self.assertTrue(verify_public_identity("demo/tool","new"))
            self.assertNotIn("Authorization",get.call_args.kwargs["headers"])
