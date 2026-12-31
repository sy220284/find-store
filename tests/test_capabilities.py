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
