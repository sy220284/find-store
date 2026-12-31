import type { AppInfo } from "./core";

// These are suggested trials, not claims that every application has the same controls.
const trials: [RegExp, string][] = [
  [
    /文字识别|图片转文字|\bocr\b/i,
    "先找一张字迹清楚的截图做识别，核对数字和标点，再处理整份文档。",
  ],
  [
    /屏幕录制|录屏|screen record/i,
    "先录一段十秒钟的操作，回放时检查画面范围和声音是否符合预期。",
  ],
  [
    /视频剪辑|视频编辑|video editor/i,
    "用两段短视频试剪一个片段，导出后看看画质和声音是否符合要求。",
  ],
  [
    /图像压缩|图片压缩|image compres/i,
    "挑一张含小字的图片，对比压缩前后的体积和文字清晰度。",
  ],
  [
    /重复(文件|图片|照片)|duplicate (file|photo|image)/i,
    "先在备份文件夹里放两份相同文件，确认查重结果后再处理自己的资料。",
  ],
  [
    /磁盘空间|磁盘占用|disk usage/i,
    "选一个熟悉的目录扫描，找出占空间最多的文件夹，先核对用途再清理。",
  ],
  [
    /密码管理|password manager/i,
    "可以先用虚构的账号试建一个条目，弄清备份和恢复方式再录入真实信息。",
  ],
  [
    /文件同步|同步文件|file sync/i,
    "先用单独的测试目录修改一个文件，看看另一端如何同步更改和删除。",
  ],
  [
    /文件传输|传输文件|file transfer/i,
    "先传一张不涉及隐私的图片，确认对方能接收并找到保存位置。",
  ],
  [
    /剪贴板|clipboard/i,
    "复制两段普通文字，查看工具如何处理它们。先确认保存范围，再复制敏感信息。",
  ],
  [
    /记账|收支管理|expense tracker/i,
    "试着记录一笔午餐开销，看看能否按自己的习惯查看和整理账目。",
  ],
  [
    /习惯追踪|习惯养成|habit track/i,
    "从一个简单目标开始，比如每天阅读十分钟，试着连续记录一周。",
  ],
  [
    /待办|任务管理|todo list|task manager/i,
    "把今天要做的三件事列出来，试着完成其中一项，看看列表如何变化。",
  ],
  [
    /思维导图|mind ?map/i,
    "把一个写作主题放在中心，向外展开人物、地点和事件三个分支。",
  ],
  [
    /时间线|timeline view/i,
    "用三件有明确日期的事件试排一次顺序，检查能否看清前后关系。",
  ],
  [
    /双向链接|backlink/i,
    "用两篇测试笔记互相引用，看看能否从人物设定找到对应章节。",
  ],
  [
    /日记|daily notes|journaling/i,
    "写一条今天的记录，试着从日期或笔记列表里重新找到它。",
  ],
  [
    /电子书阅读|epub reader|ebook reader/i,
    "先打开一本可自由使用的短篇电子书，检查目录、中文排版和翻页效果。",
  ],
  [
    /markdown (editor|preview)|markdown 编辑/i,
    "用一篇包含标题、列表和链接的短文，看看编辑后的排版效果。",
  ],
  [
    /音乐播放器|music player/i,
    "先选择一首已有的本地音乐或支持的音源，检查能否正常播放。",
  ],
  [
    /音频剪辑|音频编辑|audio editor/i,
    "用一小段自己录制的声音试剪，另存后回听剪切点是否自然。",
  ],
  [
    /视频播放器|video player/i,
    "先试播一段常用格式的视频，检查画面、声音和字幕。",
  ],
  [
    /番茄钟|pomodoro/i,
    "安排一次短时间的专注练习，确认计时结束时的提醒适合自己。",
  ],
  [
    /rss|订阅源/i,
    "可以从一个经常阅读的网站开始，找到它的 RSS 地址，核对订阅或转换后的内容。",
  ],
  [
    /屏幕截图|截屏工具|screenshot tool/i,
    "截取窗口的一小块区域，检查保存路径和图片是否清楚。",
  ],
  [
    /代码编辑器|code editor/i,
    "新建一个测试目录，打开一份熟悉的代码文件，试着查找、修改并保存。",
  ],
  [
    /翻译工具|翻译插件|translator/i,
    "先选一句自己理解的短文试译，对照人名、专业词和上下文。",
  ],
  [
    /天气预报|weather (app|forecast)/i,
    "先查常住城市的天气，核对预报时间和温度单位。",
  ],
  [
    /二维码|qr code/i,
    "用一行普通文字试验二维码功能，避免直接使用含有支付或登录信息的内容。",
  ],
];
export function trial(d: AppInfo) {
  if (
    d.archived ||
    d.kind === "开发组件" ||
    d.kind === "学习资料" ||
    d.origin === "笔记主题"
  )
    return "";
  const text = [d.desc, d.original, d.summary].join(" ");
  return trials.find(([rule]) => rule.test(text))?.[1] || "";
}
