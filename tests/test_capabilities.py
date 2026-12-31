import unittest
from scripts.digests import apply
from server.capabilities import attach, VOCAB


class EvidenceTests(unittest.TestCase):
    def test_file_identity(self):
        digest="sha256:"+"a"*64
        asset=dict(browser_download_url="https://github.com/a/b/releases/download/v1/test.apk",
                   name="test.apk",size=256)
        obs=dict(nodeId="R123",release=dict(tag_name="v1",assets=[asset]))
        remote=dict(downloadUrl=asset["browser_download_url"],name="test.apk",size=256,digest=digest)
        release=dict(isDraft=False,isPrerelease=False,tagName="v1",releaseAssets=dict(nodes=[remote]))
        repo=dict(id="R123",isPrivate=False,latestRelease=release)
        for obj, key, bad in [(repo,"id","other"),(repo,"isPrivate",True),
                              (release,"isPrerelease",True),(release,"tagName","v2"),
                              (remote,"digest","sha256:bad"),(remote,"size",512),
                              (remote,"name","wrong.apk"),(remote,"downloadUrl","other")]:
            old=obj[key]
            obj[key]=bad
            self.assertEqual(apply(obs,repo),0)
            self.assertNotIn("digest",asset)
            obj[key]=old
        self.assertEqual(apply(obs,repo),1)
        self.assertEqual(asset["digest"],digest)
        self.assertEqual(apply(obs,repo),0)

    def test_terms(self):
        self.assertGreaterEqual(len(set(VOCAB)),500)
        doc=dict(desc="支持视频剪辑，暂不支持视频合并",tags="pdf压缩")
        attach(doc)
        self.assertEqual(doc["capabilities"],{"视频剪辑":"desc","PDF压缩":"tags"})

    def test_original(self):
        doc=dict(original="A code editor. No video editing. Planned: file sharing.", topics="note-taking")
        attach(doc)
        self.assertEqual(doc["capabilities"],{"代码编辑":"original","笔记管理":"topics"})

    def test_screenshot_identity(self):
        from scripts.screens import pictures
        shot=dict(type="blob",oid="a"*40,name="screen 1.png")
        repo=dict(nameWithOwner="a/b",isPrivate=False,defaultBranchRef=dict(target=dict(oid="f"*40)),
                  s2=dict(entries=[shot,dict(shot,name="../x.png",oid="b"*40)]),s0=dict(entries=[shot]))
        urls=pictures(repo)
        self.assertEqual(len(urls),1)
        self.assertIn("/"+"f"*40+"/",urls[0])
        self.assertTrue(urls[0].endswith("/screen%201.png"))
        self.assertFalse(pictures(dict(repo,isPrivate=True)))

    def test_readme(self):
        from scripts.collect import chinese_summary
        text = """# 开发计划
支持自动把相册备份到其他设备
## 功能
简体中文 | 繁體中文 | English
官方网站&nbsp;· 扩展商店&nbsp;· 下载地址
在 Transifex 上帮助翻译这个程序
- 支持将多张图片合并成一个文件
- 支持将多张图片合并成一个文件
- [ ] 支持自动清理所有无效数据记录
- 即将支持更多文件格式的相互转换
```
演示文本不应该显示在软件介绍里
```
## 致谢
非常感谢大家对这个项目的支持与鼓励"""
        self.assertEqual(chinese_summary(text),"支持将多张图片合并成一个文件。")

    def test_writing_is_distinct_from_reading(self):
        from server.profile import enrich
        base=dict(id="a/b",cat="写作阅读",tags="写小说",level=1,platforms="A")
        reader=dict(base,title="小说阅读器",desc="浏览本地电子书")
        enrich(reader,{})
        self.assertIn("小说阅读",reader["facets"])
        self.assertNotIn("小说写作",reader["facets"])
        author=dict(base,title="长篇小说创作",desc="分章整理大纲")
        enrich(author,{})
        self.assertIn("小说写作",author["facets"])
        self.assertNotIn("小说阅读",author["facets"])

    def test_debug_only(self):
        from server.evidence import describe
        doc=dict(id="a/b",level=2,platforms="A")
        describe(doc,dict(canonical="a/b",release=dict(assets=[dict(
            name="app-debug.apk",size=4096,browser_download_url="https://github.com/a/b/releases/download/v1/app-debug.apk")])))
        self.assertTrue(doc["debugOnly"])
        self.assertNotIn("packages",doc)
        self.assertEqual(doc["level"],2)

    def test_diary_not_database_journal(self):
        from server.profile import enrich
        doc=dict(id="a/b",title="编写日记和快照",desc="写日记",cat="开发工具",
                 original="Writes journal and snapshot entries to a database",platforms="",level=4)
        enrich(doc,{})
        self.assertNotIn("日记记录",doc.get("facets",[]))
