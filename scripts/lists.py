"""GitHub-only metadata readers. Never follow embedded links."""

import re
from zipfile import ZipFile

LINK = r"https://github\.com/([\w.-]+/[\w.-]+)/?\)"
SKIP = re.compile(
    r"(?i)malware|exploit|phishing|payload|ransomware|brute.force|pentest|keylogger|backdoor|hacking|cracking|破解|渗透|攻击|黑客|木马|漏洞|绕过|已停止|已废弃|unmaintained|deprecated|no longer maintained|archived|nsfw"
)


def tidy(desc):
    desc = re.split(r"https?://|\[!|\s+\(@|<img|（\[@", desc)[0]
    return re.sub(r"\s+", " ", re.sub(r"\[[^]]*\]\([^)]*\)|:[a-z_]+:|[*`<>]", "", desc)).strip(
        " -|()（[。"
    )[:150]


def pages(path, pattern):
    with ZipFile(path) as z:
        for n in sorted(z.namelist(), reverse=True):
            if re.fullmatch(pattern, n):
                yield z.read(n).decode().splitlines()


def read(root):
    for lines in pages(root / "hello.zip", r"[^/]+/content/HelloGitHub\d+.md"):
        for line in lines:
            m = re.search(r"^\d+、\[([^\]]+)\]\([^)]*?" + LINK + r"[：:]\s*(.+)", line)
            if m:
                name, rid, desc = m.groups()
                yield rid, name, desc.split("。")[0], "HelloGitHub", "", 4, "", ""
    for lines in pages(root / "weekly.zip", r"[^/]+/docs/issue-\d+.md"):
        for i, line in enumerate(lines):
            m = re.fullmatch(r"\d+、\[([^\]]+)\]\(" + LINK + r"\s*", line)
            if m:
                name, rid = m.groups()
                desc = next(
                    (s for s in lines[i + 1 : i + 6] if s.strip() and not s.startswith("!")), ""
                )
                if re.match(r"[一-鿿A-Za-z]", desc):
                    yield rid, name, desc.split("。")[0], "科技周刊", "", 4, "", ""
    for key, source, plat, cat in [
        ("linux", "Linux 开源应用", "L", ""),
        ("games", "开源游戏", "", "游戏娱乐"),
    ]:
        for line in (root / key).read_text().splitlines():
            m = re.search(LINK, line)
            if m and " - " in line and line.startswith(("- ", "* ")):
                rid = m[1]
                name = re.findall(r"\[([^\[\]]+)\]\(", line.split(" - ")[0])
                yield (
                    rid,
                    name[-1] if name else rid.split("/")[1],
                    line.split(" - ", 1)[1],
                    source,
                    plat,
                    2 if plat else 4,
                    cat,
                    "",
                )
    for lines in pages(root / "arl.zip", r"[^/]+/README-[^/]+.md"):
        for line in lines:
            m = re.match(
                r"^\|\s*(\d+)\s*\|[^|]+\|[^|]+\|([^|]+)\|\s*\[([^\]]+)\]\("
                + LINK
                + r"/\d+\s*\|\s*(.+)\|",
                line,
            )
            if m:
                stars, age, name, rid, desc = m.groups()
                if int(stars) >= 200 and "year" not in age and len(desc.strip()) > 10:
                    yield rid, name, desc, "ARL 开源榜单", "", 4, "", ""


def lists(root):
    from itertools import chain

    for rid, name, desc, *rest in chain(phones(root), curated(root), special(root), read(root)):
        desc = tidy(desc)
        if len(desc) >= 5 and not SKIP.search(rid + " " + desc):
            yield rid, name, desc, *rest


def curated(root):
    import csv
    import json

    from server.ingest import repo

    for a in json.loads((root / "obsidian2").read_bytes()):
        if a.get("legacy") or not a.get("repo"):
            continue
        modes = "、".join(
            {"dark": "深色", "light": "浅色"}[m]
            for m in a.get("modes", [])
            if m in ("dark", "light")
        )
        yield (
            a["repo"],
            a["name"],
            "Obsidian 笔记外观主题 " + modes,
            "笔记主题",
            "",
            2,
            "资源素材",
            "",
        )
    for item in csv.DictReader((root / "term").open()):
        rid = repo(item["git"]) or repo(item["homepage"])
        if rid:
            group = item["category"].split("-")[0]
            cat = (
                ""
                if group
                in "ai audio games financial music networking password learning note office organizers backup file science graphics".split()
                else "电脑工具"
            )
            yield rid, item["name"], item["description"], "命令行工具", "", 4, cat, ""
    for key, cat, platform in [
        ("winps", "电脑工具", "W"),
        ("autohotkey", "电脑工具", "W"),
        ("dotfiles", "电脑工具", ""),
        ("markdown", "写作阅读", ""),
        ("fin", "智能生活", ""),
        ("sports", "智能生活", ""),
        ("linuxzh", "", "L"),
        ("mac2", "", "M"),
        ("gtk", "", "L"),
        ("electron", "", ""),
        ("shell", "电脑工具", ""),
        ("term2", "电脑工具", ""),
        ("geo", "地图出行", ""),
        ("life", "智能生活", ""),
        ("health3", "智能生活", ""),
        ("games2", "游戏娱乐", ""),
        ("audio2", "影音娱乐", ""),
        ("dsp", "影音娱乐", ""),
        ("music3", "影音娱乐", ""),
        ("rpi", "硬件物联", ""),
        ("docker", "运维部署", ""),
        ("editor", "运维部署", ""),
    ]:
        for line in (root / key).read_text().splitlines():
            line = line.strip()
            if key == "audio2":
                m = re.search(r"\[([^]]+)\]\(" + LINK + r"\s*\|\s*([^|]+)", line)
                if not m:
                    continue
                name, rid, desc = m.groups()
            else:
                if not line.startswith(("- ", "* ")) or " - " not in line:
                    continue
                left, desc = line.split(" - ", 1)
                m = re.search(LINK, left)
                if key == "games2":
                    m = re.search(r"\[source\]\]\(" + LINK, line)
                if key == "mac2":
                    m = re.search(r"\[OSS\]\]\(" + LINK, line) or m
                if not m:
                    continue
                rid = m[1]
                names = re.findall(r"\[([^\[\]]+)\]\(", left)
                name = names[-1] if names else rid.split("/")[1]
                if key == "fin":
                    desc = desc.split(" - ")[-1]
                desc = re.split(r" !\[| \[!| \[\[| `#", desc)[0]
            origin = {"L": "Linux 开源应用", "M": "macOS 开源应用"}.get(platform, "GitHub 专题清单")
            yield rid, name, desc, origin, platform, 2 if platform else 4, cat, ""


def phones(root):
    for lines in pages(root / "android4.zip", r"[^/]+/categories/[^/]+\.md"):
        for line in lines:
            m = re.search(r"^\| \[\*\*([^]]+)\*\*\]\(" + LINK + r"\s*\|([^|]+)", line)
            if m:
                name, rid, desc = m.groups()
                yield rid, name, desc, "安卓开源应用", "A", 1, "", ""
    labels = {
        "android": "广告拦截|动漫与漫画|设备自动化|备份|条形码与二维码扫描|电池管理|浏览器|计算器|日历|来电拦截与防骚扰|相机|时钟|社区客户端|通讯录|开发工具|日记|拨号|词典|文档与 PDF 阅读|文档扫描与编辑|下载管理|邮件别名|邮件客户端|文件加密|文件管理|文件分享|财务记账|防火墙|记忆卡片学习|手电筒|图形设计|习惯追踪|图标包|图片编辑|相册与图片查看|输入法|桌面启动器|地图与导航|影音播放|即时通信|其他工具|电影|音乐|音乐播放|网络音乐与电台|笔记|办公|密码与身份验证|播客与有声书|隐私安全|效率工具|公共交通|宗教|RSS 订阅阅读|应用隔离|科学与教育|短信|运动健康|数据同步|系统管理|终端|文本编辑|语音朗读|待办清单|翻译|网址处理|实用工具|视频编辑|视频播放|VPN|壁纸|天气|桌游|卡牌游戏|教育游戏|游戏模拟器|其他游戏|音乐游戏|益智游戏|赛车游戏|复古游戏|策略游戏|文字游戏",
        "mobile": "社交媒体|即时通信|邮件客户端|翻译|无障碍辅助|桌面启动器|主题美化|键盘输入|图标与壁纸小组件|手势控制|音乐播放|视频播放|流媒体播放|影视追踪|播客|有声书|媒体服务器|音频均衡器|相册与图片工具|相机|录音|笔记与待办|阅读|日历|时钟与计时|计数器|计算器与单位换算|教育学习|文件浏览|应用商店|应用管理|备份|系统清理|ADB 调试|设备信息与监控|Root 权限管理|扫描|手电筒|浏览器|VPN 与代理|下载管理|地图与导航|遥控与智能家居|代码编辑器|文档阅读|界面设计示例|设备自动化|人工智能|运动健康|生活购物|财务记账|天气|旅行出行|游戏|模拟器|实用工具|双重身份验证|密码管理|防火墙与广告拦截|应用与文件加密|链接清理|其他工具|其他工具",
    }
    for key, translation in labels.items():
        lines = (root / key).read_text().splitlines()
        headers = [
            line
            for line in lines
            if line.startswith("### ") and not any(t in line for t in ["Disclaimer", "Tags"])
        ]
        translations = iter(translation.split("|"))
        assert len(headers) == len(translation.split("|")), key
        topic = ""
        for line in lines:
            if line.startswith("## "):
                topic = ""
            if line in headers:
                topic = next(translations)
            if not topic or key == "mobile" and "`FOSS`" not in line:
                continue
            m = re.search(r"\[([^]]+)\]\(" + LINK, line)
            if m:
                name, rid = m.groups()
                yield (
                    rid,
                    name.strip("*"),
                    f"安卓{topic} · {name.strip('*')}",
                    "安卓开源应用",
                    "A",
                    1,
                    "手机工具",
                    "",
                )


def special(root):
    for line in (root / "rss").read_text().splitlines():
        if not line.startswith("- ["):
            continue
        m = re.search(LINK, line)
        if not m:
            continue
        rid = m[1]
        name = line.split("]")[0][3:80]
        yield rid, name, "RSS 订阅与阅读工具 · " + name, "RSS 工具", "", 4, "写作阅读", ""
    for line in (root / "tui").read_text().splitlines():
        m = re.match(r"- \[([^]]+)\]\(" + LINK + r"\s+(.+)", line)
        if m:
            name, rid, desc = m.groups()
            yield rid, name, desc, "终端界面工具", "", 4, "电脑工具", ""
