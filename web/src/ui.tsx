import { useEffect, useRef, useState, ReactNode } from "react";
import {
  Sparkles,
  Clapperboard,
  Palette,
  BookOpen,
  BriefcaseBusiness,
  Smartphone,
  Monitor,
  FolderOpen,
  Globe,
  Gamepad2,
  GraduationCap,
  House,
  ShieldCheck,
  Puzzle,
  Code2,
  Boxes,
  Star,
  Bookmark,
  Check,
  ArrowLeftRight,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Compass,
  FolderSync,
  Radio,
  Expand,
  Cloud,
  NotebookText,
  Triangle,
  WandSparkles,
  PenTool,
  Scissors,
  PanelTop,
  ImagePlay,
  Send,
  FileStack,
  Mic,
  ChartNoAxesCombined,
  MapPinned,
  Server,
  Cpu,
  FlaskConical,
  Users,
} from "lucide-react";
import {
  AppInfo,
  api,
  device,
  read,
  fmt,
  levels,
  platforms,
  systems,
} from "./core";
export const icons = [
  Sparkles,
  Clapperboard,
  Palette,
  BookOpen,
  BriefcaseBusiness,
  Smartphone,
  Monitor,
  FolderOpen,
  Globe,
  Gamepad2,
  GraduationCap,
  House,
  ShieldCheck,
  Puzzle,
  Code2,
  Boxes,
  ChartNoAxesCombined,
  MapPinned,
  Server,
  Cpu,
  FlaskConical,
  Users,
];
export const colors = [
  "#7350eb",
  "#f15876",
  "#ee7637",
  "#1caa86",
  "#4271ef",
  "#8853e1",
  "#416def",
  "#e09a23",
  "#129bc3",
  "#8053e9",
  "#09a884",
  "#ef7a49",
  "#20849d",
  "#7057db",
  "#3b78ee",
  "#c260ae",
  "#4271ef",
  "#0a927f",
  "#6160dc",
  "#d47719",
  "#1387ac",
  "#ab56b9",
];
const marks: Record<string, [string, typeof Cloud]> = {
  LocalSend: ["#11ab9a", Radio],
  PairDrop: ["#1687f3", Radio],
  LosslessCut: ["#3b46cd", Scissors],
  scrcpy: ["#38be70", Smartphone],
  AppFlowy: ["#4092fd", FileStack],
  Upscayl: ["#8249e5", Expand],
  Joplin: ["#1470d7", NotebookText],
  Syncthing: ["#1c98da", FolderSync],
  VideoLingo: ["#121a26", Mic],
  "Subtitle Edit": ["#2596d2", PanelTop],
  Ollama: ["#25242b", Sparkles],
  "Cherry Studio": ["#ee4063", WandSparkles],
  ComfyUI: ["#202631", Boxes],
  Krita: ["#ec66ab", PenTool],
  GIMP: ["#715b48", Palette],
  Squoosh: ["#fc497c", ImagePlay],
  Excalidraw: ["#7357e1", PenTool],
  "OBS Studio": ["#191b21", Clapperboard],
  VLC: ["#ee8b2c", Triangle],
  RustDesk: ["#2166e9", Send],
};
export function Logo({ d }: { d: AppInfo }) {
  const [err, set] = useState(false);
  const mark = Object.prototype.hasOwnProperty.call(marks, d.name)
    ? marks[d.name]
    : undefined;
  const [color, Icon] = mark || [colors[d.name.charCodeAt(0) % 16], Compass];
  const url = mark
    ? ""
    : d.icon || "https://github.com/" + d.id.split("/")[0] + ".png?size=112";
  return (
    <div
      className="logo"
      style={{
        background: "linear-gradient(145deg," + color + "cc," + color + " 68%)",
      }}
    >
      {url && !err ? (
        <img alt="" loading="lazy" src={url} onError={() => set(true)} />
      ) : (
        <Icon size="58%" strokeWidth={2.3} />
      )}
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  detail = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  detail?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const n = ref.current!;
    n.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      n.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className={detail ? "modalTop detailTop" : "modalTop"}>
          <strong>{title}</strong>
          <button aria-label="关闭" className="icon" onClick={close}>
            {detail ? <ChevronLeft /> : <X />}
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export type Actions = {
  open: (d: AppInfo, get?: boolean) => void;
  star: (id: string) => void;
  compare: (id: string) => void;
  stars: string[];
  vs: string[];
};
export function Card({
  d,
  actions,
  rank,
}: {
  d: AppInfo;
  actions: Actions;
  rank?: number;
}) {
  const saved = actions.stars.includes(d.id),
    compared = actions.vs.includes(d.id);
  return (
    <article className="card">
      <button className="cardmain" onClick={() => actions.open(d)}>
        <Logo d={d} />
        <span className="meta">
          <strong>
            {rank && <b className="number">{rank} </b>}
            {d.title}
          </strong>
          <small>
            {d.name} · {d.cat}
          </small>
        </span>
      </button>
      <button
        className={"icon save " + (saved ? "active" : "")}
        title={saved ? "取消收藏" : "收藏"}
        aria-label={saved ? "取消收藏" : "收藏"}
        onClick={() => actions.star(d.id)}
      >
        <Bookmark fill={saved ? "currentColor" : "none"} />
      </button>
      <button className="desc" onClick={() => actions.open(d)}>
        {d.desc === d.title
          ? [d.cat, levels[d.level], systems(d)].join(" · ")
          : d.desc}
      </button>
      {d.missingSince && <div className="why">上次核查无法访问 · 可手动核实来源</div>}
      {!!d.reason?.length && (
        <div className="why">匹配 · {d.reason.slice(0, 3).join(" / ")}</div>
      )}
      <div className="foot">
        {d.stars != null && (
          <span>
            <Star size={14} />
            {fmt(d.stars)}
          </span>
        )}
        <span title={systems(d)}>
          {d.debugOnly
            ? "仅调试包"
            : d.archived
              ? "已归档"
              : d.unreviewed
                ? "插件 · 未人工审核"
                : d.origin === "Obsidian"
                  ? "Obsidian 插件"
                  : d.level === 0
                    ? "网页即用"
                    : d.level > 1
                      ? levels[d.level]
                      : [...d.platforms]
                          .slice(0, 2)
                          .map((p) => platforms[p])
                          .join(" / ")}
        </span>
        <button
          className={"icon compare " + (compared ? "active" : "")}
          aria-label={compared ? "取消对比" : "加入对比"}
          title={compared ? "取消对比" : "加入对比"}
          onClick={() => actions.compare(d.id)}
        >
          {compared ? <Check /> : <ArrowLeftRight />}
        </button>
        {d.level === 0 && !d.archived ? (
          <a className="get" href={d.url} target="_blank" rel="noreferrer">
            项目页
          </a>
        ) : (
          <button
            className="get"
            onClick={() => actions.open(d, d.level === 1 && !d.archived)}
          >
            {d.archived
              ? "详情"
              : d.level <= 1
                ? "获取"
                : (
                    {
                      插件扩展: "插件说明",
                      自行部署: "部署说明",
                      命令行: "用法",
                      开发组件: "文档",
                      学习资料: "阅读",
                      资源素材: "资源",
                      待核实: "查看项目",
                    } as Record<string, string>
                  )[d.kind || ""] || "详情"}
          </button>
        )}
      </div>
    </article>
  );
}
export function Hero({
  open,
  platform,
  saved,
}: {
  open: Actions["open"];
  platform: string;
  saved: string[];
}) {
  const [i, go] = useState(0),
    [docs, set] = useState<AppInfo[]>([]);
  useEffect(() => {
    let active = true;
    async function choose() {
      const day = Math.floor(Date.now() / 86400000);
      const personalized = read("personalize", true);
      const favorites: AppInfo[] =
        personalized && saved.length
          ? await api("batch", saved.slice(0, 60))
          : [];
      const interests = new Set([
        ...(personalized ? read<string[]>("prefs", []) : []),
        ...favorites.map((d) => d.cat),
      ]);
      const query = new URLSearchParams({
        simple: "true",
        platform: platform || device,
        limit: "90",
        prefs: [...interests].join(","),
      });
      let pool: AppInfo[] = (await api("search?" + query)).items;
      if (pool.length < 3)
        pool.push(...(await api("search?simple=true&limit=60")).items);
      const unique = [
        ...new Map(
          pool
            .filter((x) => !x.archived && !x.missingSince)
            .map((x) => [x.id, x]),
        ).values(),
      ];
      const choices: AppInfo[] = [];
      for (let j = 0; j < 3; j++) {
        const available = unique.filter(
          (x) => !choices.some((y) => y.id === x.id),
        );
        const diverse = available.filter(
          (x) => !choices.some((y) => y.cat === x.cat) && !saved.includes(x.id),
        );
        const best = diverse.filter((x) =>
          j === 0 ? interests.has(x.cat) : j === 1 ? x.guide : x.version,
        );
        const group = best.length ? best : diverse.length ? diverse : available;
        // Keep each recommendation tier, preferring a legible two-line headline.
        const concise = group.filter(
          ({ title }) =>
            /[\u4e00-\u9fff]/.test(title) &&
            !/[，,。…]/.test(title) &&
            title.replace(/[^\x00-\x7f]/g, "xx").length <= 28,
        );
        const slides = concise.length ? concise : group;
        if (slides.length) choices.push(slides[(day + j * 7) % slides.length]);
      }
      if (active) {
        set(choices);
        go(0);
      }
    }
    choose().catch(() => {});
    return () => {
      active = false;
    };
  }, [platform, saved]);
  const pick = docs[i];
  const headline = pick?.title.replace(/[。.!！]+$/, "") || "今日精选";
  // The product name is already visible in the featured label.
  const suffix = " · " + pick?.name;
  const title = headline.endsWith(suffix)
    ? headline.slice(0, -suffix.length).trim() || headline
    : headline;
  const desc = !pick
    ? "正在读取应用资料"
    : pick.desc.startsWith(title)
      ? [pick.cat, levels[pick.level], systems(pick)]
          .filter(Boolean)
          .join(" · ")
      : pick.desc.slice(0, 40);
  const slide = (x: number) => go((x + docs.length) % (docs.length || 1));
  const [touch, start] = useState(0);
  return (
    <section
      className={"hero h" + i}
      onTouchStart={(e) => start(e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touch;
        if (Math.abs(dx) > 60) slide(i + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="heroArt" />
      {i > 0 && (
        <div className="featureArt" aria-hidden="true">
          {i === 1 ? (
            <>
              <span />
              <span />
              <span />
              <span />
            </>
          ) : (
            <>
              <Sparkles />
              <i />
              <i />
            </>
          )}
        </div>
      )}
      <div className="heroCopy" key={i}>
        <span className="pick">
          <Sparkles size={16} fill="currentColor" />
          今日精选 <i /> <span>{docs[i]?.name}</span>
        </span>
        <h1>{title}</h1>
        <p>{desc}</p>
        <button className="primary" onClick={() => docs[i] && open(docs[i])}>
          查看应用 <ArrowRight size={17} />
        </button>
      </div>
      <div className="dots">
        {docs.map(({ id: k }, j) => (
          <button
            key={k}
            aria-label={"精选 " + (j + 1)}
            className={i === j ? "selected" : ""}
            onClick={() => go(j)}
          />
        ))}
      </div>
      <div className="arrows">
        <button aria-label="上一个" onClick={() => slide(i - 1)}>
          <ChevronLeft />
        </button>
        <button aria-label="下一个" onClick={() => slide(i + 1)}>
          <ChevronRight />
        </button>
      </div>
    </section>
  );
}
