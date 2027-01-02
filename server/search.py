"""Candidate retrieval by words, CJK n-grams, typed constraints and intent clusters."""

import datetime
import difflib
import json
import math
import re
import threading
from collections import defaultdict

from .profile import TASKS
from .capabilities import PATTERN, LABELS
from .semantic import space
from .store import PLAT, db

GROUPS = [
    ("视频剪辑", "(截取|裁掉|分割|修剪|剪切).{0,8}(视频|录屏|电影|录像)|(视频|电影|录屏).{0,8}(截取|分段|无损|剪切)|视频编辑器"),
    ("压缩视频", "(压小|缩小|压缩).{0,5}(录屏|录像)|视频转码|转码视频"),
    ("播放", "本地(电影|影片|视频)|观看.{0,6}(影片|电影)"),
    ("启动器", "(快捷|快速|一键)启动(软件|应用|工具|程序)|应用启动器"),
    ("下载器", "(断线|中断|断网).{0,8}(续传|下载)|继续下载|(批量|多条|多个|很多).{0,6}下载链接"),
    ("ai聊天", "(模型|密钥|接口).{0,10}(聊天|对话|回答)|模型接口|大模型客户端"),
    ("背单词", "记忆闪卡|闪卡(复习|学习)|间隔重复"),
    ("智能家居", "智能设备.{0,10}(连接|连到|控制)"),
    ("截图", "截.{0,4}(窗口|桌面|屏幕)|录.{0,8}动图"),
    ("清理垃圾", "(删除|清除).{0,6}(残留|缓存)"),
    ("取色", "(屏幕|桌面).{0,4}(选色|选颜色|吸色)"),
    ("手绘", "绘制.{0,5}插画|绘画工具"),
    ("修图", "(合成|裁剪).{0,4}图片|照片.{0,6}(亮度|颜色)"),
    ("压缩图片", "(大图|照片|图片).{0,4}压小"),
    ("移除背景", "背景.{0,4}(去掉|去除|删除|移除)"),
    ("解压缩", "压缩包管理"),
    ("投屏", "(操作|控制|演示)安卓|安卓.{0,4}镜像"),

    ("代码编辑器", "代码编辑|编辑.{0,6}代码|写.{0,6}(代码|python|javascript|程序)|语法高亮|开发.*编辑器|编辑器.*调试|编程工具|源码编辑|集成开发环境"),
    ("投屏", "(键鼠|电脑|鼠标|键盘).*(操作|操控|控制).*(手机|安卓)|(安卓|手机).*(镜像|投给|投到|屏幕.*显示|映射到)"),
    ("传输", "(互发|分享|发个|传大|传送|互换|发送).{0,4}(文件|资料|照片|图片)|传图|发给.{0,6}(笔记本|手机|电脑)"),
    ("同步", "目录.*一致|保持.*文件.*同步"),
    ("剪辑", "(录像|视频|录屏).*(裁剪|截取|片段|转场|开头|结尾|音轨)|(切开|剪短|分割|裁掉).*(录像|视频|录屏)|剪辑vlog"),
    ("直播", "推流|直播.{0,6}(场景|画面|录制)|游戏直播|直播软件"),
    ("压缩视频", "(视频|电影|录像).*(压小|占空间|太大|降码率|减小|压低码率)"),
    ("播放", "看.{0,5}(影片|视频)|打开(mkv|mp4|avi|电影)|看本地电影"),
    ("录音", "底噪|音频编辑|录旁白|剪音频|录.*旁白"),
    ("字幕生成", "(录音|音频|视频).*(srt|vtt)"),
    ("手绘", "手绘|上色|画画|数位板|压感|笔刷|画插画|数字绘画"),
    ("修图", "编辑照片|照片.*(调色|裁剪)|多图层|图像编辑|图片编辑"),
    ("压缩图片", "压缩.*照片|图片.*文件大小|照片.*压缩|压缩质量.*(照片|图片)"),
    ("批量图片", "批处理.*(照片|图片)|脚本.*图片|[十百千]张.*(照片|图片).*缩放"),
    ("移除背景", "(去掉|移除|去除|删除).{0,10}背景|背景移除"),
    ("ai聊天", "多.{0,2}(大模型|模型|ai).*(聊天|客户端|管理|切换)|管理多个大模型|切换ai|api.*聊天|聊天.*api|ai客户端"),
    ("本地ai", "电脑.*搭.*ai|本地推理"),
    ("生图", "扩散模型.*画"),
    ("笔记", "知识管理|管理.*知识|读书摘录|记录灵感"),
    ("写小说", "人物设定|世界观.*(资料|管理)|管理世界观"),
    ("远控", "异地.*桌面|远程访问|远程操作"),
    ("分屏", "窗口.*(布局|排好|排列|分区)|划分.*窗口"),
    ("取色", "取色|采集.*颜色|屏幕.*吸色"),
    ("密码管理", "密码.*(忘记|太多|生成)|管理.*密码|生成.*密码"),
    ("相册", "照片管理|整理.*相片|管理.*照片"),
    ("智能家居", "智能设备.*联动|家庭自动化|控制.*插座"),
    ("夜间模式", "网页.*(黑底|变暗|暗色|深色)"),
    ("流程图", "关系图|关系示意图"),
    ("下载器", "(命令行|脚本|批量).*下载|下载管理器"),
    ("十六进制", "十六进制|原始字节"),
    ("电子书", "mobi书|管理书库|书名.*封面"),
    (
        "清理垃圾",
        "[cＣ]盘|磁盘.*满|空间.*不够|硬盘.*满|腾出|电脑.*瘦身|清(掉|空|除).*缓存|临时文件.*删除|没地方存",
    ),
    ("写小说", "小说.*(大纲|人物|设定|章节)|长篇|写.*小说|故事.*大纲"),
    (
        "传输",
        "手机.*(发|拷|搬).*电脑|电脑.*(发|拷|搬).*手机|文件.*(互发|传送)|(两台|设备|手机|电脑).*互发|互发.*(视频|文件|照片|图片)",
    ),
    ("字幕生成", "视频.*(字幕|转写|文本)|录音.*(稿|文字)|语音.*文字"),
    ("压缩图片", "证件照.*(体积|压|小|大)|照片.*(缩小|压小|压到)|图片.*(缩小|压到)"),
    ("密码", "密码.*(记不住|保存|忘了)|存密码"),
    ("截图", "长截图|网页.*长图"),
    ("分屏", "排列窗口|窗口.*并排"),
    ("远控", "异地.*电脑|远程.*电脑|操作.*电脑|控制.*(家里|公司|另一台).*电脑"),
    ("录屏", "录.*教程|屏幕录像"),
    ("解压缩", "打开.*(rar|7z|zip)"),
    ("离线", "没网络|没有网络|断开网络|无网络"),
    ("无账号", "不想.*注册|不想.*登录|免注册"),
    ("解压缩", "解压|打开.*压缩包|rar文件"),
    ("移除背景", "抠图|去背景|去除背景|去掉背景|透明背景|移除背景"),
    ("下载器", "下载器|迅雷|断点续传|多线程下载"),
    ("ai聊天", "ai聊天|对话助手|ai对话"),
    ("视频剪辑", "剪辑视频|剪视频|剪映|视频剪辑"),
    ("修图", r"(?<![a-z])ps(?![a-z])|照片编辑"),
    (
        "传输",
        "文件传输|文件分享|传电脑|手机传|传到|互传|发文件|(?<!上)传文件|传给|(?<!上)传照片|手机.*电脑.*传|电脑.*手机.*传|隔空|airdrop|快传|(?<!上)传视频|文件传送",
    ),
    ("同步", "同步|自动备份|保持一致|文件夹.*(一样|一致)|多台.*(保持|共享).*文件"),
    ("剪辑", "剪掉视频|去掉片头|去掉片尾|无损剪|剪视频|剪掉|剪切|剪映|视频剪|切视频|裁剪视频"),
    ("字幕生成", "字幕|视频.*文字|人声.*文字|说话.*文字|语音转文字|配字幕"),
    ("放大", "超分|高清|清晰|修复照片|模糊|放大图片|放大照片"),
    ("批量图片", "批量.*(图|照片|尺寸)|图片.*批量|几千张|缩放图片|改.*图片.*尺寸"),
    ("投屏", "投屏|控制.*安卓|电脑.*控制.*手机|手机.*投到|手机.*电脑上显示|镜像手机"),
    ("本地ai", "本地.*模型|本地.*ai|离线.*ai|不用联网.*ai|离线.*模型|电脑.*跑.*模型"),
    ("生图", "生图|生成图片|文生图|ai画|ai绘图|ai绘画|文字.*图片生成"),
    ("写小说", "网文|写书|写小说|写作软件|小说写作|小说大纲"),
    ("清理垃圾", "垃圾|清理.*缓存|清理.*盘|腾.*空间|磁盘清理"),
    ("文字识别", "ocr|识别.*文字|图.*提取.*字|图.*转文字|抄.*字"),
    ("压缩图片", "(图|照片).*太大|照片.*变小|压缩.*图|图片.*压缩|缩小图片|图片变小"),
    ("压缩视频", "压缩.*视频|视频.*压缩|视频变小"),
    ("播放", "播放|看电影|看视频"),
    ("录屏", "录屏|录制.*屏|录.*桌面"),
    ("密码", "记住密码|密码管理|密码箱|保管密码"),
    ("无账号", "免登录|不用注册|不要登录|无需注册|不想注册|无需登录|不用登录"),
    ("笔记", "笔记|知识库|notion|印象笔记"),
    ("录音", "录声音|录音|音频剪辑|人声降噪"),
    ("免费", "免费|不要钱|不花钱"),
    ("离线", "离线|不用联网|不联网|无需联网|断网"),
    ("远控", "远程控制|远程桌面|远控|远程协助"),
    ("修图", "photoshop|修图|美化照片|抠图"),
    ("读书", "看书|阅读器|看小说|看电子书"),
    ("相册", "图库|相册"),
    ("流程图", "画流程|思维导图|结构图|流程图"),
    ("背单词", "背单词|复习卡|记单词"),
    ("截图", "截屏|截图|截取屏幕|屏幕截图|屏幕快照"),
    ("网盘", "网盘替代|云盘|私有云"),
    ("截图", "屏幕捕获"),
    ("画图", "网页画图|网页绘图|画草图|在线白板"),
    ("批量改名", "批量.*(改名|命名)"),
    ("pdf", "pdf"),
    ("压缩视频", "视频.*变小|缩小视频"),
    ("翻译", "字幕翻译|视频翻译"),
    ("配音", "视频配音"),
    ("电子书", "电子书|epub"),
    ("字幕生成", "自动加字幕|生成字幕"),
    ("投屏", "投到电脑|显示手机|操控手机"),
    ("私人", "私人相册|私人图库"),
    ("自动化", "智能家居|控制家电"),
    ("无账号", "不注册|不用账号|无需账号"),
    ("对话", "聊天助手|ai聊天|对话式ai"),
    ("本地ai", "本地运行.*ai|本地大模型"),
    ("分屏", "分屏|窗口分区"),
    ("取色", "屏幕取色"),
    ("日记", "写日记|双向链接"),
    ("降噪", "背景噪声|噪音|降噪"),
    ("密码管理", "密码管理器"),
    ("白板", "白板"),
    ("流程图", "visio"),
    ("思维导图", "思维导图"),
    ("暗色", "暗色|网页.*深色|夜间模式"),
]
MODES = {
    "W": "windows|win(?:10|11)|微软系统",
    "M": "macos|macbook|苹果电脑",
    "A": "安卓|android",
    "I": "iphone|ios|苹果手机",
    "L": "linux",
    "B": "(用|在)浏览器.{0,12}(?:pdf|看视频|看电影|播放|观看)|网页版|浏览器直接|免安装|不想安装|不装软件|不用安装|不想装|无需安装|不下载|不要安装|在线使用",
}

# Explicit negative scopes are removed before positive intent extraction.
# Unknown evidence is not converted into the opposite affirmative fact.
NEGATED = r"(?:不要|不需要|排除|不想要|不是|不想用|非|不)(?:使用|支持|要)?[ \t]*(安卓|android|windows|win(?:10|11)|macos|linux|ios|免费|离线)"
FREE_EVIDENCE = r"免费|无偿|\bfree software\b|\bfree (?:and open.source|to use|of charge|app|application|tool)\b|\bfree\b(?![- ](?:content|books|download|trial|version|tier))"
FREE_REJECT = r"\b(?:ad|hands|royalty|duty|risk|sugar)[- ]free\b|免费(?:内容|书籍|儿童书|试用|下载)"
OFFLINE_EVIDENCE = r"离线(?:使用|运行|可用|工作)?|(?:无需|不用|不需要)联网|\boffline(?:[ -](?:first|mode|use|access|capable|app|support))?\b"
OFFLINE_REJECT = r"offline (?:download|sync)|离线下载|依赖.{0,8}服务器|requires? .{0,25}server|navidrome|subsonic"

def query_scope(q):
    negatives = []
    def remove(match):
        negatives.append(match.group(1))
        return " "
    return re.sub(NEGATED, remove, q), negatives

def evidence(text, condition):
    if condition == "free":
        return bool(re.search(FREE_EVIDENCE, re.sub(FREE_REJECT, "", text))) and not re.search("非免费|付费才能|not free",text)
    if condition == "offline":
        return bool(re.search(OFFLINE_EVIDENCE, text)) and not re.search(OFFLINE_REJECT, text)
    return False


def tokens(s):
    out = set(re.findall("[a-z0-9+#.]+", s.lower()))
    for word in re.findall("[一-鿿]+", s):
        if len(word) == 1:
            out.add(word)
        out.update(word[i : i + 2] for i in range(len(word) - 1))
    return out


def public(d):
    return {k: v for k, v in d.items() if k not in ("readme", "text", "tokens", "ghdesc")}


def quality(d, match):
    """Evidence-based ordering only. Missing dimensions are neutral, not claims of safety."""
    if d.get("archived"):
        return -1
    stars = d.get("stars")
    community = 5 if stars is None else min(10, 2 * math.log10(1 + stars))
    maintenance = 7.5
    if (d.get("observed") or d.get("checked") or d.get("fetched")) and d.get("updated"):
        try:
            age = (datetime.date.today() - datetime.date.fromisoformat(d["updated"][:10])).days
            maintenance = 15 * max(0, min(1, 1 - age / 1095))
        except ValueError:
            pass
    feedback = (
        7.5 if not d.get("votes") else 7.5 + (d["rating"] - 3) * 3.75 * min(d["votes"] / 10, 1)
    )
    docs = 6 * bool(d.get("guide")) + 4 * ("中文" in d["tags"])
    return 30 * match + 5 * (4 - d["level"]) + maintenance + feedback + community + docs


class Index:
    def __init__(self):
        self.lock = threading.Lock()
        self.rev = None
        self.review_rev = None

    def snapshot(self):
        with self.lock, db() as c:
            rev = c.execute("select revision from versions").fetchone()[0]
            review_rev = c.execute("select revision from review_versions").fetchone()[0]
            if rev != self.rev:
                docs = {}
                idx = defaultdict(list)
                reviews = {
                    r["id"].lower(): r
                    for r in c.execute(
                        "select id,round(avg(score),1) rating,count(*) votes from reviews group by id"
                    )
                }
                for row in c.execute("select doc from apps"):
                    d = json.loads(row[0])
                    k = d["id"].lower()
                    if k in reviews:
                        d.update(rating=reviews[k]["rating"], votes=reviews[k]["votes"])
                    d["text"] = " ".join(
                        str(d.get(x) or "")
                        for x in (
                            "name",
                            "title",
                            "desc",
                            "original",
                            "tags",
                            "topics",
                            "id",
                            "cat",
                            "ghdesc",
                        )
                    ).lower()
                    for t in tokens(d["text"]):
                        idx[t].append(k)
                    docs[k] = d
                self.docs, self.idx, self.rev = docs, idx, rev
                self.review_rev = review_rev
            elif review_rev != self.review_rev:
                ratings = {r["id"].lower():dict(r) for r in c.execute("select id,round(avg(score),1) rating,count(*) votes from reviews group by id")}
                self.docs = {k: ({**d, "rating": ratings[k]["rating"], "votes": ratings[k]["votes"]} if k in ratings else {x:v for x,v in d.items() if x not in ("rating","votes")} if "rating" in d else d) for k,d in self.docs.items()}
                self.review_rev = review_rev
            return self.docs, self.idx

    def related(self, repo, limit=4):
        docs, idx = self.snapshot()
        target = docs.get(repo.lower())
        if not target:
            return []
        vectors = space()
        family = vectors.nearest(target["text"], repo=repo, limit=150) if vectors else {}
        keywords = tokens(target["title"] + " " + target["tags"] + " " + target["desc"]) - set(
            [
                "免费",
                "离线",
                "中文",
                "无账",
                "账号",
                "工具",
                "应用",
                "使用",
                "浏览",
                "览器",
                "直接",
                "网页",
                "打开",
                "可以",
                "支持",
                "一个",
                "其他",
                "管理",
                "访问",
                "更多",
                "文件夹",
                "同步到",
            ]
        )
        choices = set(family)
        for t in keywords:
            if len(idx.get(t, ())) < 400:
                choices.update(idx.get(t, ()))
        ranked = []
        for k in choices:
            d = docs.get(k)
            if (
                not d
                or d.get("unreviewed")
                or d.get("archived")
                or k == repo.lower()
                or d["name"] == target["name"]
            ):
                continue
            overlap = sum(1 for w in keywords if w in d["text"])
            similarity = family.get(k, 0)
            same = d["cat"] == target["cat"]
            if not same and (overlap < 2 or (similarity < 0.53 and overlap < 4)):
                continue
            if not overlap and similarity < 0.8:
                continue
            score = (
                min(overlap, 6) * 3
                + similarity * 8
                + same * 3
                + (4 - d["level"])
                + ("editor" in d) * 3
            )
            ranked.append((score, k))
        return [public(docs[k]) for _, k in sorted(ranked, reverse=True)[:limit]]

    def find(
        self,
        q="",
        cat="",
        platform="",
        simple=False,
        order="",
        offset=0,
        limit=24,
        prefs="",
        ids=None,
        exclude="",
        strict="",
        origin="",kind="",facet="",
    ):
        docs, idx = self.snapshot()
        q = q.lower().strip()
        q, negatives = query_scope(q)
        q = q.strip()
        if "免费" in negatives:
            # No general paid-price evidence exists; do not claim unknowns are paid.
            return {"items": [], "total": 0, "intents": []}
        want = [k for k, v in MODES.items() if re.search(v, q)]
        # In a screen-mirroring request Android can be the remote device, not the host.
        if "A" in want and re.search(
            "(电脑|windows).*(控制|操作|演示).*安卓|安卓.*镜像.*电脑|操?控(制)?安卓|安卓.*投(给|到)电脑|数据线.*安卓|安卓.*电脑.*投屏", q
        ):
            want.remove("A")
        if platform in PLAT:
            want.append(platform)
        intents = {x for x, pat in GROUPS if re.search(pat, re.sub(r"\s+", "", q))}
        tasks = [name for name, pat, _ in TASKS if re.search(pat, q)]
        requested = {LABELS[m[0].lower()] for m in PATTERN.finditer(q)}
        desktop = bool(re.search("电脑上|电脑里|电脑中|桌面端|电脑版",q)) and not re.search("手机|安卓|投屏|传输|互传",q)
        mobile = bool(re.search("手机上|在手机|手机端|手机版|用手机|手机写",q)) and not re.search("电脑|投屏|摄像头|互传|传输|桌面",q)
        conditions = set(strict.split(","))
        terms = tokens(q)
        concepts = set().union(*(tokens(t) for t in intents))
        vectors = space() if q else None
        neighbors = vectors.nearest(q, limit=70) if vectors else {}
        if ids is not None:
            pool = set(s.lower() for s in ids)
        elif q:
            pool = {k for t in terms | concepts for k in idx.get(t, ())}
            if tasks:
                pool.update(k for k, d in docs.items() if all(t in d.get("facets",[]) for t in tasks))
            pool.update(k for k, score in neighbors.items() if score >= 0.80)
            pool.update(k for k, d in docs.items() if d.get("editor") or q in d["text"])
            if len(q) > 3 and q.isascii() and not any(q in docs[k]["text"] for k in pool):
                pool.update(
                    k
                    for k, d in docs.items()
                    if abs(len(d["name"]) - len(q)) <= 2
                    and difflib.SequenceMatcher(None, d["name"].lower(), q).ratio() > 0.76
                )
        else:
            pool = docs.keys()
        hits = []
        for k in pool:
            d = docs.get(k)
            if not d or cat and d["cat"] != cat:
                continue
            if origin and d.get("origin") != origin:
                continue
            if d.get("unreviewed") and not (
                origin
                or cat == "插件扩展"
                or "obsidian" in q
                or "插件" in q
                or q in (k, d["name"].lower())
            ):
                continue
            if (kind and d.get("kind")!=kind) or (facet and facet not in d.get("facets",[])):
                continue
            if exclude and exclude.lower() in (k, d["name"].lower(), d["title"].lower()):
                continue
            if "web" in conditions and d["level"] != 0:
                continue
            if "offline" in conditions and not evidence(d["text"],"offline"):
                continue
            if "free" in conditions and not evidence(d["text"],"free"):
                continue
            if "guide" in conditions and not d.get("guide"):
                continue
            p = d["platforms"]
            if any(x not in p and not ("B" in p and d["level"] == 0) for x in want):
                continue
            if simple and (d["level"] > 1 or d.get("archived") or d.get("missingSince")):
                continue
            text = d["text"]
            if "离线" in intents and not evidence(text,"offline"):
                continue
            if "无账号" in intents and "无账号" not in text:
                continue
            if "免费" in intents and not evidence(text,"free"):
                continue
            if mobile and p and not set(p).intersection("AIB"):
                continue
            if desktop and p and not set(p).intersection("WMLB"):
                continue
            pending = []
            if mobile and not p:
                pending.append("手机支持待核实")
            if "小说写作" in tasks:
                for term in ("人物关系" if "人物关系" in q else "人物", "大纲", "伏笔"):
                    if term in q and term not in text:
                        pending.append(term+"待核实")
            if "中文" in q and re.search("不支持中文|仅英文",text):
                continue
            if "中文" in q and "中文" not in text:
                if not tasks:
                    continue
                pending.append("中文界面待核实")
            if desktop and not p:
                pending.append("电脑支持待核实")
            exact = q and q in (
                k,
                d["name"].lower(),
                d["title"].lower(),
                k.split("/")[1],
            )
            if not exact and q and ids is None and d.get("missingSince"):
                continue
            if not exact and any(t not in d.get("facets",[]) for t in tasks):
                continue
            matches = tasks + [t for t in intents if t in text]
            core = set(tasks) | intents - {"离线", "免费", "无账号"}
            word = sum(1 for t in terms if t in text)
            if q and not core and not exact and len(terms) > 1 and word == 1 and q not in text:
                confirmed_term=any(t in (d["title"]+" "+d["tags"]+" "+d["name"]).lower() for t in terms)
                if neighbors.get(k,0) < .80 and not (d.get("editor") is not None and confirmed_term and not re.search(r"[a-z0-9]{8,}",q)):
                    continue
                weight_penalty = 12
            else:
                weight_penalty = 0
            if (
                q
                and not exact
                and not matches
                and not word
                and neighbors.get(k, 0) < 0.80
                and q not in text
                and (
                    not q.isascii()
                    or difflib.SequenceMatcher(None, d["name"].lower(), q).ratio() < 0.76
                )
            ):
                continue
            weight = 1000 if exact else -weight_penalty
            if k in neighbors:
                weight += neighbors[k] * 12 if word else neighbors[k] * 5
                if not word and not matches:
                    matches.append("语义相近")
            if q and q in text and (not q.isascii() or len(q) > 2):
                weight += 30
            if q and q in d["name"].lower() and len(q) >= 3:
                weight += 150
            if q and q in d["title"].lower():
                weight += 12
            if (
                core.intersection(matches)
                and d.get("editor")
                and "视频剪辑" in core
                and "视频剪辑" not in matches
            ):
                weight -= 50
            if q and len(terms) > 1:
                weight += 12 * word / len(terms)
            if not q and d.get("editor"):
                weight += max(0, 16 - d["editor"] * 0.85)
            if q.isascii() and len(q) > 3 and q not in text and not matches and not word:
                weight += 55
            weight += min(12, word * 2) + len(matches) * 23
            if (
                core
                and not core.intersection(matches)
                and not exact
                and (q not in text or q.isascii() and len(q) < 3)
                and word < max(3, len(terms) * 0.7)
            ):
                continue
            if core and not core.intersection(matches):
                weight -= 16
            if core.intersection(matches) and "editor" in d:
                weight += 41
            if "editor" in d:
                weight += (12 if not q or matches or q in text else 1) - d["editor"] / 100
            weight += (
                max(0, 4 - d["level"])
                + min(4, math.log10(1 + (d.get("stars") or 0)))
                + (d.get("rating") or 0)
            )
            if d.get("origin") == "Obsidian" and not (
                origin or cat or exact or "obsidian" in q or "插件" in q
            ):
                weight -= 30
            if d.get("guide"):
                weight += 1
            if d.get("shots"):
                weight += 0.5
            if d.get("archived"):
                weight -= 45
            if not q and d["cat"] in prefs.split(","):
                weight += 15
            capabilities = sorted(requested.intersection(d.get("capabilities",{})))
            weight += len(capabilities)*16
            if tasks and d.get("sourceChecked") and not d.get("archived"):
                weight += 48
            if any(task[:2] in d["title"] for task in tasks):
                weight += 18
            if d.get("debugOnly"):
                weight -= 60
            if "导出" in q and "导出" in text:
                weight += 12
                matches.append("导出")
            matches = list(dict.fromkeys(matches + capabilities))
            if order == "quality":
                score = quality(
                    d,
                    1
                    if not q or exact
                    else min(
                        1, word / max(1, len(terms)) + 0.55 * bool(core.intersection(matches))
                    ),
                )
            elif order == "new":
                score = d.get("listed") or d.get("created") or ""
            elif order == "fresh":
                score = d.get("updated") or ""
            elif order == "popular":
                score = d.get("stars") or 0
            elif order == "released":
                score = d.get("released") or None
            elif order == "monthly":
                score = d.get("monthly")
            elif order == "growing":
                score = d.get("growth")
            elif order == "rated":
                score = d.get("rating")
            elif order == "hidden":
                score = weight if 0 < (d.get("stars") or 0) < 3000 else None
            elif order == "easy":
                score = (4 - d["level"]) * 100 + weight
            elif order == "random":
                score = hash((k, prefs))
            else:
                score = weight
            if score is None or order in ("new", "fresh", "popular") and not score:
                continue
            if any(p in want for p in d.get("platformHints", [])):
                pending.insert(0, "平台待核实")
            if "guide" in conditions:
                matches.append("有教程")
            if "web" in conditions:
                matches.append("网页即用")
            hits.append((score, k, pending + matches))
        hits.sort(key=lambda t: (t[0], t[1]), reverse=True)
        if q and order in ("", "quality"):
            hits.sort(key=lambda row:any(m.endswith("待核实") for m in row[2]))
        return dict(
            total=len(hits),
            items=[dict(public(docs[k]), reason=m) for _, k, m in hits[offset : offset + limit]],
            intents=sorted(intents | set(tasks)),
            platforms=list(set(want)),
        )


index = Index()
