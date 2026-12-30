"""Allocate tenths using published Find Store releases, never CI run numbers."""
import json
import os
import re
import sys
from pathlib import Path


def plan(releases, sha):
    latest = 10
    current = None
    for row in releases:
        match = re.fullmatch(r"v([1-9]\d*)\.(\d)", row["tag_name"])
        if not match or row["draft"] or row["prerelease"]:
            continue
        number = int(match[1]) * 10 + int(match[2])
        latest = max(latest, number)
        if row["target_commitish"] == sha:
            current = number
    number = current or latest + 1
    return f"{number // 10}.{number % 10}", number - 5, current is None


def stamp(version, code):
    Path("web/version.json").write_text(json.dumps({"version": version}) + "\n")
    for path, pattern, replacement in [
        ("android/app/build.gradle", r'versionName "[^"]+"', f'versionName "{version}"'),
        ("android/app/build.gradle", r"versionCode \d+", f"versionCode {code}"),
        ("windows/FindStore.csproj", r"<Version>[^<]+</Version>", f"<Version>{version}</Version>"),
    ]:
        file = Path(path)
        data, count = re.subn(pattern, replacement, file.read_text())
        if count != 1:
            raise ValueError(path)
        file.write_text(data)


if __name__ == "__main__":
    if len(sys.argv) == 3:
        stamp(sys.argv[1], int(sys.argv[2]))
    else:
        rows = [item for page in json.load(sys.stdin) for item in page]
        version, code, publish = plan(rows, os.environ["GITHUB_SHA"])
        print(f"version={version}\ncode={code}\npublish={str(publish).lower()}")
