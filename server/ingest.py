import re

from .store import CATS, valid

# Patterns are also shipped to the offline JavaScript client. Keep them portable.
GROUPS = [
    r"人工智能|机器学习|深度学习|语言模型|大模型|神经网络|自然语言处理|语音识别|图像识别|ai 绘|chatgpt|\bai\b|artificial intelligence|llm\b|ollama|machine learning|gpt|generative ai|deep learning|neural network|pytorch",
    r"音频|音效|视频|音视频|电影|播放器|音乐|录屏|录音|直播|字幕|电台|影视|播客|audio|music|video|multimedia|recorder|subtitle|podcast|streaming|media player|synthesizer|ffmpeg|midi\b",
    r"相机|图片|图像|照片|绘图|画图|设计工具|绘画|截图|矢量|camera|graphic|photo|image|design tool|paint|drawing|screenshot|animation",
    r"电子刊|富文本|静态站点|电子书|日记本|知识库|文章|书籍|阅读|文集|阅读器|写博客|个人博客|日记|写作|\bcms\b|manga|novels?\b|text editor|journaling|publishing|static site|rich text|text editing|knowledge base|feed aggregator|feed reader|notebook|personal wiki|writing|epub|bookmarks|阅读|书籍|小说|写作|笔记|电子书|漫画|博客|排版|订阅|reader|writing|notes?\b|book\b|markdown|rss\b|news\b|comic|blog",
    r"办公|表格|表单|电子表格|项目计划|OCR|发票|工作流|演示文稿|幻灯片|白板|会议|文档|思维导图|翻译|日历|待办|清单|时间管理|office|calendar|pdf|translation|task|document|time tracker|schedule|spreadsheet|todo",
    r"手机|安卓|输入法|键盘|壁纸|短信|来电|通讯录|通知栏|启动器|launcher|keyboard|phone\b|wallpaper|app manager|sms\b|notification|mobile app|android app",
    r"电脑|桌面|终端|剪贴板|窗口|命令行|系统工具|快捷键|菜单栏|系统监控|文件搜索|鼠标|任务栏|录制宏|效率工具|desktop|windows\b|terminal|clipboard|menu bar|monitor|hotkey|macos|mac os|system util|command.line tool|shell script|window manager|dotfiles",
    r"同步|云盘|网盘|文件|备份|存储|解压|sync\b|cloud storage|files?\b|backup|storage|archive|disk space",
    r"浏览器|网络|代理|下载|聊天|互联网|通讯|路由|在线聊天|即时通信|邮件|远程|内网|爬虫|社交|客户端|网页抓取|browser|internet|messaging|network|download|connectivity|vpn|remote|http\b|chat\b|social|proxy|email|dns\b",
    r"游戏|棋牌|模拟器|game|puzzle|gaming|emulator",
    r"教程|入门|学习|课程|教材|教学|面试|词典|单词|英语|背诵|考试|练习|教育|编程语言入门|educat|tutorial|study|learning|dictionary|course\b|lessons?|flashcard",
    r"运动|健身|生活|家居|天气|日记|习惯|时钟|饮食|食谱|健康|财务|记账|股票|金融|账单|日常|购物|计算器|sport\b|health|alarm|timer|clock|wallet|financ|market|calculator|weather|habit|workout|smart home|recipe|religion|home automation|fitness|stock trading|personal budget|medical",
    r"安全|隐私|密码|加密|身份认证|验证器|secur|privacy|password|encrypt|vault|2fa|authentication|authenticator|firewall",
    r"扩展程序|插件|extension|plugin|add-on",
    r"开发|调试|编译|数据库|编程|代码|框架|develop|debug|compiler|database|server|api\b|code editor|library|framework",
    r"字体|图标|素材|资源合集|数据集|资源列表|font\b|icons?\b|resources?\b|dataset|awesome list",
    r"统计分析|可视化|数据分析|数据挖掘|商业智能|数据清洗|data analysis|data science|data visua|analytics|data mining|visualization|business intelligence",
    r"地理信息|地图|导航软件|路径规划|出行|公交|地铁|geospatial|\bgis\b|openstreetmap|cartography|public transport|trip planner",
    r"运维|容器编排|持续集成|部署工具|服务器管理|docker|kubernetes|devops|deployment|sysadmin|container orchestration",
    r"树莓派|单片机|物联网|嵌入式|机器人控制|硬件开发|raspberry pi|arduino|\biot\b|embedded system|microcontroller|fpga|firmware",
    r"科学计算|数学|物理模拟|数值计算|生物信息|科学研究|天文|scientific computing|numerical|mathematics|astronomy|scientific simulation|bioinformatics|linear algebra|physics",
    r"协作|项目管理|团队沟通|工单系统|看板|collaborat|project management|team chat|kanban|issue track|team communication",
]

PRIORITY = [16, 17, 18, 19, 20, 21, 0, 9, 12, 10, 1, 7, 2, 3, 4, 11, 15, 13, 5, 8, 6, 14]
PATTERNS = [re.compile(g, re.I) for g in GROUPS]


def classify(s, fallback=14):
    return next((CATS[i] for i in PRIORITY if PATTERNS[i].search(s)), CATS[fallback])


def repo(url):
    m = re.match(r"https?://(?:www\.)?github\.com/([^/#?]+/[^/#?]+)", url or "", re.I)
    if m:
        r = m[1].removesuffix(".git")
        if valid(r) and not r.startswith(("orgs/", "topics/", "sponsors/")):
            return r
