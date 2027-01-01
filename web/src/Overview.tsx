import { UsageContext } from "./UsageContext";
import { cachedPublic } from "./connection";
import { trial } from "./useCases";
import { useEffect, useState, useRef } from "react";
import {
  ArrowUpRight,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import { AppInfo, Release, host } from "./core";
import { github, repoPath } from "./local/github";
import { scenarios } from "./examples";
import "./overview.css";

const formats: Record<string, [string, string]> = {
  插件扩展: [
    "扩展现有软件功能的插件",
    "先核对需要的主程序和版本，再到主程序的扩展管理页查看安装方式。",
  ],
  学习资料: [
    "学习资料",
    "可以直接阅读仓库说明和示例，从目录里选一个主题开始。",
  ],
  开发组件: [
    "供开发者接入的组件",
    "适合把这项能力接入已有项目。先看示例代码和依赖要求。",
  ],
  自行部署: [
    "需要自行部署的服务",
    "需要准备运行环境，自己维护数据和更新。先确认是否有可用的服务器。",
  ],
  命令行: [
    "在终端中运行的工具",
    "需要输入命令操作。先看文档里的参数说明，用测试文件练习。",
  ],
  网页即用: [
    "通过浏览器使用的工具",
    "先从项目说明找到网页入口，确认数据是否需要上传。",
  ],
  安装应用: [
    "可安装的软件",
    "下载前先核对系统与处理器，再选择对应的正式版文件。",
  ],
  便携软件: [
    "提供便携压缩包的软件",
    "先把压缩包完整解压到单独文件夹，再按项目说明启动。",
  ],
  资源素材: ["可供参考或复用的素材集合", "使用素材前先阅读仓库中的授权说明。"],
};
function context(d: AppInfo): [string, string] {
  if (d.origin === "笔记主题")
    return [
      "用于改变 Obsidian 笔记外观的主题",
      "适合想调整阅读和编辑界面的人。在 Obsidian 的外观设置里查找这个主题。",
    ];
  if (d.origin === "Obsidian")
    return [
      "为 Obsidian 笔记软件增加功能的插件",
      "适合已经使用 Obsidian 的人。先在测试笔记库里试用，确认不会影响原有笔记。",
    ];
  if (d.origin === "RSS 工具")
    return [
      "与 RSS 订阅有关的项目",
      "适合希望集中跟踪多个网站更新的人。先查看项目支持的订阅方式。",
    ];
  if (d.origin === "开源游戏")
    return [
      "开源游戏项目",
      "试玩前请先看运行说明，部分项目需要另行准备游戏数据。",
    ];
  return (
    formats[d.kind || ""] || [
      d.cat + "类开源项目",
      "使用方式还没有核实。可先看项目原文中的示例和运行要求，再决定是否适合你。",
    ]
  );
}
function plain(line: string) {
  return line
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
function intro(d: AppInfo) {
  const item = scenarios[d.id.toLowerCase()];
  if (item) return { lead: item[0], examples: item.slice(1), custom: true };
  const [lead, next] = context(d);
  const desc = plain(d.desc);
  const upstream = d.descriptionZh && plain(d.descriptionZh);
  const details = [
    upstream,
    d.summary && plain(d.summary),
    !upstream || !d.machine ? desc : "",
  ].filter((x): x is string => !!x && x !== "暂无简介" && x !== "项目暂无简介");
  const examples = [
    ...new Set(details.flatMap((x) => x.split(/(?<=[。！？])\s*/))),
  ]
    .filter((x) => x.length > 3)
    .slice(0, 3);
  if (!examples.length)
    examples.push("目前没有可靠的功能说明，可查看项目原文中的演示和示例。");
  return { lead, examples, custom: false, next, practice: trial(d) };
}
export function dateOnly(value?: string) {
  const s = value?.slice(0, 10);
  if (!s || !/^\d{4}-\d\d-\d\d$/.test(s)) return "";
  const t = Date.parse(s);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s
    ? s
    : "";
}
function Stamp({ label, value }: { label: string; value?: string }) {
  const date = dateOnly(value);
  return (
    <div>
      <dt>{label}</dt>
      <dd>{date ? <time dateTime={date}>{date}</time> : "待核实"}</dd>
    </div>
  );
}
export function Overview({ d, release }: { d: AppInfo; release?: Release }) {
  const info = intro(d);
  const [dates, setDates] = useState({
    created: d.created,
    updated: d.updated,
    repoUpdated: d.repoUpdated,
  });
  const [msg, note] = useState(""),
    [busy, setBusy] = useState(false);
  const [extra, add] = useState("");
  const path = repoPath(d.canonical || d.id);
  const requested = useRef(false);
  function apply(r: any) {
    if (!r || r.private !== false || (d.nodeId && r.node_id !== d.nodeId))
      throw Error("仓库无法核实，已保留原有资料");
    setDates((prev) => ({
      created: dateOnly(r.created_at) || prev.created,
      updated: dateOnly(r.pushed_at) || prev.updated,
      repoUpdated: dateOnly(r.updated_at) || prev.repoUpdated,
    }));
    if (typeof r.description === "string")
      add(plain(r.description).slice(0, 500));
  }
  async function sync(force: boolean) {
    requested.current = true;
    setBusy(true);
    note("");
    try {
      apply(await github(path, force));
      note(force ? "已核对 GitHub 仓库信息" : "已读取仓库资料");
    } catch (e) {
      note(e instanceof Error ? e.message : "暂时无法连接，已保留本地资料");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (localStorage.getItem("gh.mode") === "live") void sync(false);
    else
      void cachedPublic(path)
        .then((item) => {
          if (
            !requested.current &&
            item?.value &&
            item.at >
              1000 * Math.max(d.fetched || 0, d.checked || 0, d.observed || 0)
          )
            apply(item.value);
        })
        .catch(() => {});
  }, []);
  const source = host + (d.canonical || d.id);
  const description = extra || d.original || "";
  return (
    <div className="projectIntro">
      <h3>这是什么</h3>
      <p className="introLead">
        <b>{d.name}</b> {d.kindEvidence && !info.custom ? "可能是" : "是"}
        {info.lead}。
      </p>
      {info.custom && <p>{d.desc}</p>}
      <h3>能用来做什么</h3>
      <ul className="useCases">
        {info.examples.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
      {d.id.toLowerCase() === "olivierkes/manuskript" && (
        <p className="startHint">
          适合管理多卷长篇和复杂世界观。只写短文、很少整理设定时，普通编辑器会更轻便。
        </p>
      )}
      {!info.custom && !info.practice && <UsageContext doc={d} />}
      {info.practice && (
        <p className="tryIt">
          <strong>第一次可以这样试</strong>
          {info.practice}
        </p>
      )}
      {info.next && <p className="startHint">{info.next}</p>}
      {d.descriptionZh && !info.custom && (
        <small>含 GitHub 项目原生中文简介</small>
      )}
      {d.machine && !d.descriptionZh && !info.custom && (
        <small>根据项目资料机器翻译，部分术语可能有误。</small>
      )}
      <div className="timelineTitle">
        <h3>项目时间</h3>
        <button disabled={busy} onClick={() => sync(true)}>
          <RefreshCw size={15} className={busy ? "spin" : ""} />
          {busy ? "核对中" : "联网核对"}
        </button>
      </div>
      <dl className="projectDates">
        <Stamp label="项目创建" value={dates.created} />
        <Stamp label="最近更新（代码推送）" value={dates.updated} />
        <Stamp label="正式版发布" value={release?.date || d.released} />
      </dl>
      <div className="timelineFoot">
        {dates.repoUpdated && (
          <small>仓库信息更新 {dateOnly(dates.repoUpdated)}</small>
        )}
        {(release?.tag || d.version) && (
          <small>正式版 {release?.tag || d.version}</small>
        )}
        <a href={source + "#readme"} target="_blank" rel="noreferrer">
          项目原文 <ArrowUpRight size={14} />
        </a>
      </div>
      {msg && <small role="status">{msg}</small>}
      {description && description !== d.desc && (
        <details>
          <summary>查看原始简介</summary>
          <p>{description}</p>
        </details>
      )}
    </div>
  );
}
export function Gallery({ images, name }: { images: string[]; name: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, toggle] = useState(false);
  useEffect(() => {
    if (open) ref.current?.showModal();
  }, [open]);
  const [pos, move] = useState(0),
    [failed, hide] = useState<string[]>([]);
  const list = images.filter((x) => !failed.includes(x));
  const index = pos % Math.max(1, list.length);
  const change = (step: number) =>
    move((index + step + list.length) % list.length);
  if (!list.length) return null;
  return (
    <>
      <div className="shots">
        {list.map((src, i) => (
          <button
            key={src}
            aria-label={"放大第" + (i + 1) + "张截图"}
            onClick={() => {
              move(i);
              toggle(true);
            }}
          >
            <img
              loading="lazy"
              referrerPolicy="no-referrer"
              src={src}
              alt={name + " 界面"}
              onError={() => hide((a) => [...a, src])}
            />
          </button>
        ))}
      </div>
      {open && (
        <dialog
          onClose={() => toggle(false)}
          ref={ref}
          className="previewShot"
          aria-label="截图预览"
          onCancel={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") change(-1);
            if (e.key === "ArrowRight") change(1);
          }}
        >
          <div>
            <span>
              {index + 1} / {list.length}
            </span>
            <button aria-label="关闭预览" onClick={() => ref.current?.close()}>
              <X />
            </button>
          </div>
          <img
            referrerPolicy="no-referrer"
            loading="lazy"
            src={list[index]}
            alt={name + " 第" + (index + 1) + "张截图"}
          />
          {list.length > 1 && (
            <div>
              <button onClick={() => change(-1)}>
                <ChevronLeft />
                上一张
              </button>
              <button onClick={() => change(1)}>
                下一张
                <ChevronRight />
              </button>
            </div>
          )}
        </dialog>
      )}
    </>
  );
}
