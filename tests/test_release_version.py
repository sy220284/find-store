import unittest
from scripts.release_version import plan


class ReleaseVersionTests(unittest.TestCase):
    def test_sequence(self):
        rows = []
        for i in range(11, 32):
            sha = str(i)
            version = f"{i // 10}.{i % 10}"
            self.assertEqual(plan(rows, sha), (version, i - 5, True))
            rows.insert(0, dict(tag_name="v" + version, draft=False,
                                prerelease=False, target_commitish=sha))
            self.assertEqual(plan(rows, sha), (version, i - 5, False))

    def test_unpublished_and_legacy(self):
        rows = [dict(tag_name=tag, draft=draft, prerelease=pre, target_commitish="old")
                for tag, draft, pre in [("v1.6.1", False, False), ("v1.1", True, False),
                                        ("v2.0", False, True)]]
        self.assertEqual(plan(rows, "new"), ("1.1", 6, True))
