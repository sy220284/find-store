import gzip
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import timeline
from server.profile import project_kind


class ProjectHistory(unittest.TestCase):
    def test_resume_and_public_identity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "observations.json.gz").write_bytes(gzip.compress(b'{"a/old":{"nodeId":"old"}}'))
            target = root / "timeline.json.gz"
            docs = [{"id": "a/" + key, "level": 1} for key in ["app","old","private","retry"]]
            row = dict(id="stable", nameWithOwner="a/new", isPrivate=False, isArchived=False,
                       createdAt="2020-01-02T12:34:56Z", pushedAt=None, updatedAt="2026-03-04T00:00:00Z")
            response = dict(r0=row, r1=dict(row,id="new_owner"), r2=dict(row,isPrivate=True),
                            unavailable={"r3"}, rateLimit={"remaining": 220})
            with patch.object(timeline, "ROOT", root), patch.object(timeline,"featured",return_value=docs), \
                    patch.object(timeline,"extra_docs",return_value=[]), \
                    patch.object(timeline,"query_github",side_effect=[response,None]) as query:
                timeline.sync(4,4)
                written = target.read_bytes()
                result = json.loads(gzip.decompress(written))
                self.assertEqual(result["a/app"]["created"], "2020-01-02")
                self.assertEqual(result["a/app"]["repoUpdated"], "2026-03-04")
                self.assertEqual(result["a/app"]["updated"], "")
                self.assertTrue(result["a/old"]["missing"])
                self.assertNotIn("nodeId",result["a/private"])
                self.assertNotIn("a/retry",result)
                timeline.sync(4,4)
                self.assertEqual(target.read_bytes(), written)
                self.assertIn('name:"retry"',query.call_args.args[0])
                self.assertNotIn('name:"app"',query.call_args.args[0])

    def test_failed_batch_retries_before_recording_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "observations.json.gz").write_bytes(gzip.compress(b"{}"))
            docs = [{"id": f"org/project{i:02}", "level": 2} for i in range(20)]
            response = {"rateLimit":{"remaining":200}}
            for i in range(10):
                response[f"r{i}"] = dict(id=f"node{i}",nameWithOwner=docs[i]["id"],
                    isPrivate=False,isArchived=False,createdAt="2021-01-01",
                    updatedAt="2025-05-04",pushedAt="2024-06-19")
            with patch.object(timeline, "ROOT", root), patch.object(timeline, "featured", return_value=docs), \
                    patch.object(timeline, "extra_docs", return_value=[]), patch.object(timeline.time,"sleep"), \
                    patch.object(timeline, "query_github", side_effect=[{"rateLimit":{"remaining":400}},response]) as query:
                timeline.sync(20,20)
                counts = [call.args[0].count(":repository(") for call in query.call_args_list]
                self.assertEqual(counts, [20,10])
                rows=json.loads(gzip.decompress((root / "timeline.json.gz").read_bytes()))
                self.assertEqual(set(rows), {d["id"] for d in docs[:10]})
                self.assertTrue(all(d.get("nodeId") for d in rows.values()))

    def test_doc_types(self):
        for desc, expected in [
            ("命令行工具", "命令行"), ("浏览器扩展", "插件扩展"), ("Icon collection", "资源素材"),
            ("学习路线", "学习资料"), ("工具", "待核实"), ("TypeScript SDK", "开发组件"),
        ]:
            self.assertEqual(project_kind(dict(desc=desc,level=4)), expected)
        self.assertEqual(project_kind(dict(level=2,packages=[{"name":"foo-portable.zip"}])), "便携软件")


class CategoryReview(unittest.TestCase):
    def test_reject_incomplete_or_stale_labels(self):
        from scripts.category_eval import facts, validate
        docs={"example/app":{"name":"app","cat":"人工智能","desc":"画图","tags":"alias"}}
        text=facts(docs["example/app"])
        self.assertNotIn("人工智能",text)
        self.assertNotIn("alias",text)
        row=dict(id="example/app",facts=text,label="图片设计")
        self.assertEqual(validate([row],docs), {"example/app":"图片设计"})
        for bad in ([], [row,row],[dict(row,label="")],[dict(row,facts="changed")]):
            with self.assertRaises(ValueError):
                validate(bad,docs)
