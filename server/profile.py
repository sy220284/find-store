"""Evidence shared by the server and the packaged search index."""
import re

# User phrasing, then evidence required in the project's own description.
TASKS = [
    ("记账", "记[账帐]|收支|记开销|记录.*花销", "记账|记帐|收支|expense tracker|budget manager|bookkeeping|personal finance"),
    ("照片查重", "重复.*(照|图)|(照|图).*查重|相似照片", "(重复|相似|查重|duplicate|similar).{0,30}(照片|图片|图像|image|photo)|(图像|照片|图片|photo|image).{0,30}(查重|重复|去重|duplicate|similar)"),
    ("寻找大文件", "大文件.*(找|搜索|占用)|找.*大文件|空间.*哪|分析.*磁盘", "磁盘使用|磁盘占用|空间占用|磁盘空间分析|大文件搜索|disk usage|disk space analy|largest files|treemap"),
    ("拼图长图", "拼.*长图|拼接.*图|图.*拼接", "拼接长图|照片缝合|拼接图片|图片拼接|图像拼接|stitch.{0,20}(image|photo)|(image|photo).{0,20}stitch"),
    ("手机摄像头", "手机.*(当|变成|作为).*摄像头", "droidcam|手机.*摄像头|phone.{0,30}webcam"),
    ("跳过广告", "跳过.*广告|开屏广告", "跳过.*广告|开屏广告|skip.{0,15}ad|android-touch-helper"),
    ("证件照制作", "做.*证件照|变成证件照|生成证件照", "证件照|passport photo|id photo"),
    ("聊天记录", "微信.*(导出|聊天记录|备份)", "(微信|wechat).{0,40}(导出|记录|备份|export|history|backup)|(导出|备份|export).{0,30}(微信|wechat)"),
    ("扫描文档", "扫描.*(pdf|文件|文档)", "文档扫描|扫描文档|文件扫描|扫描仪|document scan|pdf scan|scan to pdf"),
    ("视频去水印", "视频.*去.*水印", "去水印|移除水印|watermark remov|remove watermark"),
    ("电视投屏", "投屏.*电视|电视.*投屏", "chromecast|dlna|投屏.*电视|电视.*投屏|cast to tv"),
    ("录音转写", "录音.*(字|文本)|语音转文字", "语音识别|语音转文字|录音转|whisper|transcrib|speech.to.text"),
    ("图片压缩", "压缩图片|图片.*压缩", "压缩图片|图片压缩|图像压缩|image compres|压缩.*图"),
    ("文件传输", "互传|传文件", "传输|传文件|file transfer|file sharing"),
    ("小说写作", "写小说|小说创作", "小说|novel writ|creative writing"),
]
TOPICS = {"expense-tracker":"智能生活","photo-editor":"图片设计","file-sharing":"文件存储",
          "password-manager":"隐私安全","screen-recorder":"影音娱乐","music-player":"影音娱乐",
          "writing":"写作阅读","ebook-reader":"写作阅读","project-management":"团队协作",
          "video-editor":"影音娱乐","text-to-image":"人工智能","game":"游戏娱乐"}
PATTERNS = [(name,re.compile(pattern,re.I)) for name,_,pattern in TASKS]

def enrich(d, record):
    d.setdefault("listed", "2026-12-29" if 0 < d.get("editor", 0) <= 54 else "2026-12-30")
    if d["id"].lower()=="iamandelib/tally-android":
        d.update(title="本地记账与开销记录",desc="在安卓手机上记录日常开销，不需要注册账号或联网。",tags=d["tags"]+" 记账 无账号 离线",cat="智能生活")
    text = " ".join(d.get(k) or "" for k in ("name","title","desc","original","tags"))
    if record and record.get("fetched"):
        for key in ("topics","nodeId","stars","updated","created","archived","license","canonical","fetched","fork"):
            if record.get(key) is not None and record[key]!="NOASSERTION":
                d[key]=record[key]
        old=record["history"].get(str(record["fetched"]//86400-7))
        if old is not None: d["growth"]=d["stars"]-old
        rel=record.get("release")
        if rel:
            d["version"]=rel["tag_name"]
            d["released"]=rel["published_at"]
            names=" ".join(a["name"].lower() for a in rel["assets"] if not re.search("debug|unsigned|nightly|test-build",a["name"],re.I))
            for platform,pattern in [("A",r"\.apk\b"),("W",r"\.(msi|exe)\b"),("M",r"\.(pkg|dmg)\b"),("L",r"\.(appimage|deb|rpm)\b")]:
                if platform not in d["platforms"] and re.search(pattern,names): d["platforms"]+=platform
        if record.get("screens"): d["screens"]=record["screens"]
        text+=" "+record["topics"]
        if not d.get("editor") and d.get("origin")!="Obsidian":
            cats={TOPICS[t] for t in record["topics"].split() if t in TOPICS}
            if len(cats)==1:d["cat"]=cats.pop()
            if re.search("[一-龥]{5}",record.get("summary","")):
                d["desc"]=record["summary"]
                d.pop("machine",None)
    if d["cat"]=="手机工具" and re.search("策略游戏|角色扮演游戏|休闲游戏",text):
        d["cat"]="游戏娱乐"
    facets=[k for k,pattern in PATTERNS if pattern.search(text)]
    if facets:d["facets"]=facets
    origin=d.get("origin")
    d["kind"]=("插件扩展" if origin in ("Obsidian","笔记主题") else
               "命令行" if origin in ("命令行工具","终端界面工具") else
               "自行部署" if d["level"]==3 or origin=="自托管" else
               "网页即用" if d["level"]==0 else "安装应用" if d["level"]==1 else
               "开发组件" if re.search(r"\b(library|sdk|framework)\b",text,re.I) else
               "学习资料" if re.search(r"\b(tutorial|awesome list)\b",text,re.I) else "待核实")
