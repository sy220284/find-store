"""Download only the GitHub metadata inputs for scripts.expand into a staging directory."""

import datetime
import sys
from pathlib import Path

import httpx

SOURCES = {
    "android": "https://raw.githubusercontent.com/offa/android-foss/master/README.md",
    "mobile": "https://raw.githubusercontent.com/nyas1/Material-You-app-list/main/README.md",
    "linux": "https://raw.githubusercontent.com/luong-komorebi/Awesome-Linux-Software/master/README.md",
    "linuxzh": "https://raw.githubusercontent.com/luong-komorebi/Awesome-Linux-Software/master/README_zh-CN.md",
    "games": "https://raw.githubusercontent.com/leereilly/games/master/README.md",
    "obsidian2": "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-css-themes.json",
    "term": "https://raw.githubusercontent.com/toolleeo/awesome-cli-apps-in-a-csv/master/data/apps.csv",
    "winps": "https://raw.githubusercontent.com/janikvonrotz/awesome-powershell/master/README.md",
    "autohotkey": "https://raw.githubusercontent.com/ahkscript/awesome-AutoHotkey/master/README.md",
    "dotfiles": "https://raw.githubusercontent.com/webpro/awesome-dotfiles/master/README.md",
    "markdown": "https://raw.githubusercontent.com/BubuAnabelas/awesome-markdown/master/README.md",
    "fin": "https://raw.githubusercontent.com/wilsonfreitas/awesome-quant/master/README.md",
    "sports": "https://raw.githubusercontent.com/openfootball/awesome-football/master/README.md",
    "mac2": "https://raw.githubusercontent.com/jaywcjlove/awesome-mac/master/README-zh.md",
    "gtk": "https://raw.githubusercontent.com/valpackett/awesome-gtk/master/README.md",
    "electron": "https://raw.githubusercontent.com/sindresorhus/awesome-electron/main/readme.md",
    "shell": "https://raw.githubusercontent.com/alebcay/awesome-shell/master/README.md",
    "term2": "https://raw.githubusercontent.com/ibraheemdev/modern-unix/master/README.md",
    "geo": "https://raw.githubusercontent.com/sacridini/Awesome-Geospatial/master/README.md",
    "life": "https://raw.githubusercontent.com/frenck/awesome-home-assistant/master/README.md",
    "health3": "https://raw.githubusercontent.com/kakoni/awesome-healthcare/master/README.md",
    "games2": "https://raw.githubusercontent.com/bobeff/open-source-games/master/README.md",
    "audio2": "https://raw.githubusercontent.com/webprofusion/OpenAudio/master/README.md",
    "dsp": "https://raw.githubusercontent.com/olilarkin/awesome-musicdsp/master/README.md",
    "music3": "https://raw.githubusercontent.com/ciconia/awesome-music/master/README.md",
    "rpi": "https://raw.githubusercontent.com/thibmaek/awesome-raspberry-pi/master/README.md",
    "docker": "https://raw.githubusercontent.com/veggiemonk/awesome-docker/master/README.md",
    "editor": "https://raw.githubusercontent.com/n1trux/awesome-sysadmin/master/README.md",
    "rss": "https://raw.githubusercontent.com/AboutRSS/ALL-about-RSS/master/README.md",
    "tui": "https://raw.githubusercontent.com/rothgar/awesome-tuis/master/README.md",
    "arl.zip": "https://codeload.github.com/kaxap/arl/zip/refs/heads/master",
    "android4.zip": "https://codeload.github.com/pcqpcq/open-source-android-apps/zip/refs/heads/master",
    "hello.zip": "https://codeload.github.com/521xueweihan/HelloGitHub/zip/refs/heads/master",
    "weekly.zip": "https://codeload.github.com/ruanyf/weekly/zip/refs/heads/master",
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
