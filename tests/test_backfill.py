import copy
import unittest

from scripts.backfill import accept, candidates
from server.profile import project_kind


class CatalogEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.doc = dict(id="a/tool", nodeId="R1", kind="待核实", platforms="", level=2)
        self.node = dict(id="R1", nameWithOwner="new/tool", isPrivate=False,
                         createdAt="2025-01-01", updatedAt="2026-04-15", pushedAt="2026-04-12",
                         isArchived=False, isFork=False, stargazerCount=12, licenseInfo=None,
                         repositoryTopics=dict(nodes=[]), latestRelease=None,
                         description="适用于长篇小说作者的章节管理与写作工具")

    def test_resumable(self):
        rows = [dict(self.doc, origin="自托管"), dict(self.doc, archived=True),
                dict(self.doc, missingSince=123),dict(self.doc, unreviewed=True), self.doc,
                dict(self.doc, id="z/alias")]
        self.assertEqual(list(candidates(rows,{})),[self.doc])
        records={}
        self.assertEqual(accept(records,[self.doc],[None,dict(self.node,isPrivate=True),
            dict(self.node,id="other"),dict(id="R1",isPrivate=False)]),0)
        self.assertEqual(accept(records,[self.doc],[self.node]),1)
        self.assertEqual(records["a/tool"]["canonical"],"new/tool")
        self.assertEqual(records["a/tool"]["descriptionZh"],self.node["description"])
        self.assertFalse(list(candidates(rows,records)))
        before=copy.deepcopy(records)
        self.assertEqual(accept(records,[self.doc],[dict(self.node,stargazerCount=0)]),0)
        self.assertEqual(records,before)

    def test_source_filters(self):
        for desc in ("加群获取本项目全部源码和使用方式，请访问主页", "请参阅 https://example.com 获取更多信息"):
            records={}
            accept(records,[self.doc],[dict(self.node,description=desc)])
            self.assertNotIn("descriptionZh",records["a/tool"])

    def test_explicit_types(self):
        for original, kind in [("A browser extension","插件扩展"),("算法题解合集","学习资料"),
                               ("A terminal-based viewer","命令行"),("Python 库","开发组件"),
                               ("Music library for your phone","待核实"),("not a browser extension","待核实")]:
            item=dict(self.doc,original=original)
            self.assertEqual(project_kind(item),kind,original)
            if kind!="待核实":
                self.assertIn(item["kindEvidence"]["term"],original)
        self.assertEqual(project_kind(dict(self.doc,level=1,original="React component")),"安装应用")

    def test_mislabeled_previews(self):
        from server.evidence import PREVIEW
        from server.profile import enrich
        from server.github import releases
        from unittest.mock import patch
        for tag in ("Nightly", "v3.2-rc1","v2.0.BETA-2","build-dev3","v2.0-preview"):
            release=dict(tag_name=tag,published_at="2026-12-01",assets=[])
            sample=dict(self.doc,cat="电脑工具",desc="demo")
            enrich(sample,dict(canonical="a/tool",fetched=123,topics="",history={},release=release))
            self.assertNotIn("version",sample)
            with patch("server.github.gh",return_value=release):
                self.assertEqual(releases("a/tool","W","x64"),{"assets":[]})
        for tag in ("device-2","arc1","archive","v1.2.3","src.zip"):
            self.assertIsNone(PREVIEW.search(tag))
