"""Map explicit upstream terms to a usage type, without inferring device support."""
import re

RULES = [
    ("插件扩展", r"浏览器(插件|扩展)|(?:chrome|firefox|vscode|jetbrains|vim|obsidian|wordpress|浏览器|油猴|谷歌|编辑器)\s*(?:插件|扩展|extension|add-on|plugin)|\b(?:browser[- ]extension|vscode-extension|chrome-extension|firefox-addon|userscript|neovim plugin|vim plugin|wordpress plugin|intellij plugin|figma plugin|eslint plugin|webpack plugin)\b"),
    ("命令行", r"命令行(程序|工具|应用|界面|客户端|实用|下载|交互)|终端(工具|应用|程序)|\b(?:cli[- ](?:tool|app|utility|client)|command[- ]line (?:tool|app|utility|client|interface)|terminal[- ](?:based|app|client)|tui app)\b"),
    ("学习资料", r"入门教程|实战教程|中文文档|学习路线|面试题库|学习笔记|示例代码|教学视频|学习资源|教程合集|速成课|面试题|面试指南|学习指南|开源课程|入门指南|算法题解|技术书籍|源码分析|\b(?:tutorials?|awesome[- ]list|cheat[- ]?sheets?|learning resources|study guide|lecture notes|course materials|interview questions|curated list|collection of examples|programming exercises)\b"),
    ("资源素材", r"图标集|图标包|素材合集|壁纸合集|字体合集|免费字体|开源字体|图标库|\b(?:icon (?:pack|set|collection)|wallpaper collection|font collection|open source font|typeface|pixel font)\b"),
    ("开发组件", r"开发工具包|开发框架|组件库|函数库|类库|控件库|基础库|工具库|依赖库|图表库|动画库|渲染库|网络库|封装库|容器库|模板引擎|前端框架|后端框架|测试框架|爬虫框架|应用框架|中间件|(?:Python|JavaScript|Go|Java|PHP|Rust|C\+\+|React|Vue|Node\.js)\s*(?:语言)?(?:模块|组件|库|框架|包)|\b(?:sdk|middleware|npm package|ui components?|react component|vue component|ruby gem|python package|node module|go package|rust crate|template engine|developer toolkit|client library|javascript library|python library|ui library|web framework|testing framework)\b"),
]
PATTERNS = [(label,re.compile(expr,re.I)) for label,expr in RULES]
# Broad terms are weak evidence. Avoid confusing media collections with libraries.
GENERIC = re.compile(r"\b(?:library|framework|toolkit)\b",re.I)
MEDIA = re.compile(r"\b(?:photo|media|music|book|game|movie|video|audio|digital|steam|personal) librar|(?:manage|organize|browse).{0,30}library",re.I)


def classify(doc):
    for field in ("topics","original","desc"):
        text=doc.get(field) or ""
        for kind,pattern in PATTERNS:
            match=pattern.search(text)
            if not match:
                continue
            if re.search(r"不需要|不支持|并非|without|not (?:an? )?|no ",text[max(0,match.start()-12):match.start()],re.I):
                continue
            return kind, field, match[0]
    text=doc.get("original") or ""
    hit=GENERIC.search(text)
    if hit and not MEDIA.search(text):
        return "开发组件","original",hit[0]
    return None
