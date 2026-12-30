"""Download only the five GitHub metadata inputs for scripts.expand into a staging directory."""

import datetime
import sys
from pathlib import Path

import httpx

SOURCES = {
    "obs": "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugins.json",
    "self": "https://codeload.github.com/awesome-selfhosted/awesome-selfhosted-data/zip/refs/heads/master",
    "mac": "https://raw.githubusercontent.com/serhii-londar/open-source-mac-os-apps/master/README.md",
    "ios": "https://raw.githubusercontent.com/dkhamsing/open-source-ios-apps/master/contents.json",
}


def download(dest):
    dest.mkdir(parents=True, exist_ok=True)
    with httpx.Client(timeout=120, follow_redirects=True) as client:
        for name, url in SOURCES.items():
            (dest / name).write_bytes(client.get(url).raise_for_status().content)
        for n in range(8):
            day = datetime.datetime.now(datetime.UTC).date() - datetime.timedelta(days=n)
            response = client.get(
                f"https://raw.githubusercontent.com/EvanLi/Github-Ranking/master/Data/github-ranking-{day}.csv"
            )
            if response.status_code == 404:
                continue
            (dest / "top.csv").write_bytes(response.raise_for_status().content)
            print("GitHub Ranking", day)
            return
        raise RuntimeError("No recent ranking snapshot")


if __name__ == "__main__":
    download(Path(sys.argv[1]))
