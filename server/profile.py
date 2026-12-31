"""Evidence shared by the server and the packaged search index."""
import re
from .purpose import classify
from .evidence import PREVIEW, describe, platform_hints

# User phrasing, then evidence required in the project's own description.
TASKS = [
    ("日记记录", "日[记記]本|写日记|记日记|安卓日记|心情日记|日记软件", "日记|diary|mood tracker|private journal"),
    ("漫画阅读", "(看|读|阅读|浏览).*漫画|漫画(阅读|查看|软件|浏览)|漫画书", "漫画阅读|看漫画|阅读漫画|漫画与电子书|漫画.*阅读器|comic.{0,12}reader|manga reader"),
    ("PDF合并", "合并.{0,8}pdf|pdf.{0,8}合并", "合并.{0,12}pdf|pdf.{0,20}合并|merge pdf|pdf merge"),
    ("PDF拆分", "拆分.{0,8}pdf|pdf.{0,8}(拆分|分割)", "拆分.{0,12}pdf|pdf.{0,20}(分割|拆分)|split pdf|pdf split"),
    ("PDF压缩", "压缩.{0,8}pdf|pdf.{0,14}(缩小|变小|压小|压缩|瘦身)", "压缩.{0,6}pdf|pdf.{0,18}压缩|compress pdf|pdf compress"),
    ("静音删除", "(去掉|去除|剪掉|删掉|删除|跳过|剪去).{0,16}(无声|没说话|静音|沉默|停顿)|(无声|没说话|静音|沉默|停顿).{0,14}(删|去掉|剪掉|剪去|去除)", "删除静音|去除静音|静音.{0,12}剪掉|remove silence|silence removal|cut silent"),
    ("批量缩放", "批量.*(图片|照片|图像).*(尺寸|大小|缩放|分辨率)|(图片|照片|图像).*批量.*(尺寸|大小|缩放|分辨率)|几千张图片缩放", "批量.{0,8}(图片|照片|图像).{0,5}(大小|尺寸|缩放)|batch (image )?resiz"),
    ("图片文字识别", "复制.{0,5}(图片|照片|截图).{0,5}(话|字)|(图片|照片|截图).{0,6}有字.{0,8}(转|提取|复制)|(图片|照片|图像|截图).{0,6}(转文字|文字提取|文字识别)|提取.{0,5}(照片|截图|图片).{0,4}字", "文字识别|图片转文字|ocr|提取.{0,5}文字"),
    ("屏幕录制", "录屏(?!文件|里|片段)|录制屏幕|屏幕录像|录下屏幕|录窗口视频", "录屏|屏幕录制|录制屏幕|screen record|screen capture"),
    ("密码管理", "管理密码|密码管理|密码保险箱|密码箱|密码库|记住.{0,8}密码|上传密码", "密码管理|密码箱|保存登录信息|password manager|password vault"),

    ("记账", "记[账帐]|收入.*支出|记录.*消费|收支|记开销|记录.*花销", "记账|记帐|收支|expense tracker|budget manager|bookkeeping|personal finance"),
    ("照片查重", "重复.*(照|图|相片)|(照|图|相片).*(查重|去重|重复|一样的)|相似照片", "(重复|相似|查重|duplicate|similar).{0,30}(照片|图片|图像|image|photo)|(图像|照片|图片|photo|image).{0,30}(查重|重复|去重|duplicate|similar)"),
    ("寻找大文件", "大文件.*(找|搜索|占用)|找.*大文件|空间.*哪|分析.*磁盘|占.{0,6}空间.{0,6}(最大|最多)|哪些.*占空间|磁盘占用", "磁盘使用|磁盘占用|空间占用|磁盘空间分析|大文件搜索|disk usage|disk space analy|largest files|treemap"),
    ("拼图长图", "拼.*长图|拼接.*图|图.*拼接", "拼接长图|照片缝合|拼接图片|图片拼接|图像拼接|stitch.{0,20}(image|photo)|(image|photo).{0,20}stitch"),
    ("手机摄像头", "手机.*(当|变成|作为).*摄像头", "droidcam|手机.*摄像头|phone.{0,30}webcam"),
    ("跳过广告", "跳过.*广告|开屏广告", "跳过.*广告|开屏广告|skip.{0,15}ad|android-touch-helper"),
    ("证件照制作", "做.*证件照|变成证件照|生成证件照", "证件照|passport photo|id photo"),
    ("聊天记录", "微信.*(导出|聊天记录|备份)", "(微信|wechat).{0,40}(导出|记录|备份|export|history|backup)|(导出|备份|export).{0,30}(微信|wechat)"),
    ("扫描文档", "扫描(?!版|件).*(pdf|文件|文档)", "文档扫描|扫描文档|文件扫描|扫描仪|document scan|pdf scan|scan to pdf"),
    ("视频去水印", "视频.*去.*水印", "去水印|移除水印|watermark remov|remove watermark"),
    ("电视投屏", "投屏.*电视|电视.*投屏", "chromecast|dlna|投屏.*电视|电视.*投屏|cast to tv"),
    ("录音转写", "录音.*(字|文本)|语音转文字", "语音识别|语音转文字|录音转|whisper|transcrib|speech.to.text"),
    ("图片压缩", "压缩图片|图片.*压缩", "压缩图片|图片压缩|图像压缩|image compres|压缩.*图"),
    ("本机处理PDF", "pdf.*(?:不想|不需要|不用|无需|不要|不)上传|(?:不想|不需要|不用|无需|不要|不)上传.*pdf", "pdf.{0,80}(?:本机处理|本地处理|无需上传|不上传|entirely in your browser)|(?:本机处理|本地处理|无需上传|不上传).{0,45}pdf"),
    ("国际象棋", "国际象棋|西洋棋", "国际象棋|西洋棋|chess game|play chess"),
    ("文件传输", "互传|(?<!上)传文件", "传输|传文件|file transfer|file sharing"),
    ("小说阅读", "(看|读|阅读)(网络|电子|轻)?小说|小说阅读器", "小说阅读器|看小说|读小说|电子书阅读器|novel reader|ebook reader"),
    ("小说写作", "写小说|小说创作|小说写作|小说大纲|小说.*(人物|伏笔|设定|章节)", "写小说|小说.{0,8}(写作|创作|大纲|写手|编辑器)|网文写作|写作.{0,8}小说|novel writ|writing novels|novelist|creative writing"),
]
TOPICS = {"expense-tracker":"智能生活","photo-editor":"图片设计","file-sharing":"文件存储",
          "password-manager":"隐私安全","screen-recorder":"影音娱乐","music-player":"影音娱乐",
          "writing":"写作阅读","ebook-reader":"写作阅读","project-management":"团队协作",
          "video-editor":"影音娱乐","text-to-image":"人工智能","game":"游戏娱乐"}
PATTERNS = {name:re.compile(pattern,re.I) for name,_,pattern in TASKS}

def enrich(d, record):
    d.setdefault("listed", "2026-12-29" if 0 < d.get("editor", 0) <= 54 else "2026-12-30")
    if d["id"].lower()=="iamandelib/tally-android":
        d.update(title="本地记账与开销记录",desc="在安卓手机上记录日常开销，不需要注册账号或联网。",tags=d["tags"]+" 记账 无账号 离线",cat="智能生活")
    if d.get("origin") == "Obsidian" and d.get("machine"):
        for old, new in (("金库","笔记库"),("保险库","笔记库"),("前题字段","笔记属性字段"),("丝带","侧边工具栏"),("黑曜石","Obsidian")):
            d["desc"]=d["desc"].replace(old,new)
    text = " ".join(d.get(k) or "" for k in ("name","title","desc","original","tags"))
    if record and record.get("missed",0)>record.get("fetched",0):
        d["missingSince"]=record["missed"]
    if record and record.get("fetched"):
        for key in ("repoUpdated","repoId","parent","forks","topics","nodeId","stars","updated","created","archived","license","canonical","fetched","fork"):
            if record.get(key) is not None and record[key]!="NOASSERTION":
                d[key]=record[key]
        old=record["history"].get(str(record["fetched"]//86400-7))
        if old is not None: d["growth"]=d["stars"]-old
        month=record["history"].get(str(record["fetched"]//86400-30))
        if month is not None:d["monthly"]=d["stars"]-month
        if record.get("docsFetched"):d["docsFetched"]=record["docsFetched"]
        rel=record.get("release")
        if rel and not PREVIEW.search(rel["tag_name"]):
            d["version"]=rel["tag_name"]
            d["released"]=rel["published_at"]
        describe(d, record)
        if record.get("descriptionZh") and not d.get("sourceChecked") and not d.get("editor"):
            d["descriptionZh"]=record["descriptionZh"]
        if record.get("screens"): d["screens"]=record["screens"]
        text+=" "+record["topics"]
        if not d.get("editor") and d.get("origin")!="Obsidian":
            cats={TOPICS[t] for t in record["topics"].split() if t in TOPICS}
            if len(cats)==1:d["cat"]=cats.pop()
            if not d.get("sourceChecked") and re.search("[一-龥]{5}",record.get("summary","")):
                d["summary"]=record["summary"]
    if d.get("sourceChecked") and d.get("platforms","").startswith("B"):
        d["level"]=0
    if not d.get("editor") and d["cat"]=="手机工具" and re.search("策略游戏|角色扮演游戏|休闲游戏",text):
        d["cat"]="游戏娱乐"
    platform_hints(d)
    facets=[k for k,pattern in PATTERNS.items() if pattern.search(text)]
    # A machine translation of journal can refer to database logs or academic journals.
    if "日记记录" in facets and re.search(
        r"药品|药物|经期|饮食日记|medication diary|food diary|contact diary|"
        r"journal(d|ctl)|journal.{0,35}(snapshot|jdbc|database|file system|metadata|api\b)|"
        r"(academic|scientific|medical|research|scholarly|plos) journals?|知乎日报|zhihu.?daily",
        text,re.I,
    ):
        facets.remove("日记记录")
    if "小说写作" in facets and not PATTERNS["小说写作"].search(" ".join(d.get(k) or "" for k in ("title","desc","original"))):
        facets.remove("小说写作")
    if facets:d["facets"]=facets
    d["kind"] = project_kind(d)


def project_kind(d):
    origin = d.get("origin")
    if origin in ("Obsidian", "笔记主题"):
        return "插件扩展"
    if origin in ("命令行工具", "终端界面工具"):
        return "命令行"
    if origin == "自托管" or d["level"] == 3:
        return "自行部署"
    if d["level"] == 0:
        return "网页即用"
    if d["level"] == 1:
        return "安装应用"
    evidence=classify(d)
    if evidence:
        kind,field,match=evidence
        d["kindEvidence"]={"field":field,"term":match}
        return kind
    if any(re.search(r"portable[.\-_].*\.zip$", p["name"], re.I) or
           p["name"].lower().endswith("portable.zip") for p in d.get("packages", [])):
        return "便携软件"
    return "待核实"
