import { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { device, platforms } from "./core";

const paths = [
  ["管理照片", "相册管理"],
  ["剪辑视频", "视频剪辑"],
  ["管理账单", "记账"],
  ["学习英语", "背单词"],
  ["保护账号", "密码管理"],
  ["办公文档", "PDF"],
  ["本地 AI", "本地运行大模型"],
  ["家庭影音", "媒体服务器"],
  ["美化桌面", "桌面美化"],
  ["记录心情", "日记本"],
  ["录制教程", "屏幕录制"],
  ["批量改图", "批量修改图片尺寸"],
];
const replacements = [
  [
    "Photoshop",
    "免费替代Photoshop",
    "修图和绘画",
    "专有插件与图层效果需另行核对",
  ],
  ["剪映", "剪映免费替代", "剪辑与字幕", "模板和云端素材不能直接迁移"],
  ["Notion", "notion", "笔记、文档与知识库", "先核对数据库和协作功能"],
  ["Office", "办公套件", "文档、表格与演示", "复杂排版和宏建议先用副本测试"],
];
export function Discovery({
  nav,
  search,
  platform,
}: {
  nav: (dest: string) => void;
  search: (value: string) => void;
  platform: string;
}) {
  const [expanded, toggle] = useState(false);
  const target = platform || device;
  return (
    <div className="discovery">
      <div className="fastLanes">
        {target && (
          <button
            onClick={() => nav("search?device=" + target + "&order=quality")}
          >
            适合 {platforms[target]}
          </button>
        )}
        <button onClick={() => nav("search?order=released")}>最近发布</button>
        <button onClick={() => nav("search?strict=free")}>免费工具</button>
        <button onClick={() => nav("search?strict=offline")}>离线可用</button>
        <button onClick={() => search("无需注册")}>无需注册</button>
        <button onClick={() => nav("search?order=hidden")}>小众宝藏</button>
      </div>
      <button
        className="moreNeeds"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        {expanded ? "收起" : "更多筛选、场景与软件替代"}
        <ChevronDown size={17} />
      </button>
      {expanded && (
        <>
          <div className="chips">
            {paths.map(([label, q]) => (
              <button key={q} onClick={() => search(q)}>
                {label}
              </button>
            ))}
          </div>
          <div className="alternatives">
            {replacements.map(([label, q, uses, hint]) => (
              <button key={label} onClick={() => search(q)}>
                <strong>
                  {label} 替代 <ArrowRight size={15} />
                </strong>
                <span>{uses}</span>
                <small>{hint}</small>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
