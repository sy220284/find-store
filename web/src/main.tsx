import { Discovery } from "./Discovery";
import { applyShelf, chunks, taskIndex, type ShelfEdit, type TaskInfo } from "./libraryState";
import { useTransfers, Transfer } from "./Transfers";
import { Personal, Organize, entries } from "./Library";
import { Connection } from "./GithubSettings";
import { useLayoutEffect, useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  Compass,
  LayoutGrid,
  ChartNoAxesColumn,
  Bookmark,
  Search,
  ScanLine,
  MonitorSmartphone,
  ArrowLeftRight,
  Download,
  ChevronDown,
  ChevronRight,
  LibraryBig,
  Settings2,
  ChevronLeft,
  Trash2,
  Star,
  Shuffle,
  ArrowUpRight,
  X,
  CloudDownload,
  History,
  RefreshCw,
  Upload,
} from "lucide-react";
import {
  api,
  AppInfo,
  platforms,
  topics,
  ranks,
  read,
  write,
  Results,
  device,
} from "./core";
import { Card, Modal, Hero, icons, colors, Actions } from "./ui";
import { Compare, Detail } from "./detail";
import Settings from "./local/Settings";
import { Updates, StoreDownload, hasUpdate, saved as savedUpdate } from "./Updates";
import "./style.css";
import "./settings.css";
import "./mobile.css";
const links = [
  ["home", "发现", Compass],
  ["cats", "分类", LayoutGrid],
  ["ranks", "排行榜", ChartNoAxesColumn],
  ["topics", "精选专题", LibraryBig],
  ["mine", "我的收藏", Bookmark],
  ["downloads", "下载与更新", Download],
  ["history", "浏览历史", History],
] as const;
const tags = [
  "AI 绘画",
  "图片压缩",
  "手机投屏",
  "视频剪辑",
  "小说写作",
  "电脑垃圾清理",
];
const sorts = { quality: "新手推荐", ...ranks, random: "随便逛逛" };
const err = (e: unknown) => (e instanceof Error ? e.message : "网络异常");
const unique = (a: string[]) => Array.from(new Set(a));
const strictOptions: Record<string, string> = {
  web: "免安装",
  offline: "离线可用",
  free: "标注免费",
  guide: "有上手教程",
};
function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "home");
  const [page, raw = ""] = route.split("?"),
    params = new URLSearchParams(raw),
    q = params.get("q") || "",
    scoped = params.get("device") || "",
    cat = params.get("cat") || "",
    kind = params.get("kind") || "",
    facet = params.get("facet") || "",
    origin = params.get("origin") || "",
    strict = params.get("strict") || "",
    exclude = params.get("exclude") || "",
    order = params.get("order") || (page === "ranks" ? "popular" : ""),
    topic = topics[Number(params.get("n") || 0)];
  const [folder, setFolder] = useState("");
  const [revision, reorganize] = useState(0);
  const notes = entries();
  const [input, type] = useState(q),
    [open, setOpen] = useState<{ item: AppInfo; get: boolean }>(),
    [config, setConfig] = useState<{
      categories: Record<string, number>;
      facets?: string[];
      ai: boolean;
      count: number;
    }>({ categories: {}, ai: false, count: 0 }),
    [res, setRes] = useState<Results>({ items: [], total: 0 }),
    [wait, busy] = useState(false),
    [error, problem] = useState(""),
    [message, setMessage] = useState(""),
    [windowName, show] = useState(""),
    [login, setLogin] = useState(""),
    [me, who] = useState({ enabled: false, name: "" }),
    [shelf, save] = useState(read<string[]>("saved", [])),
    [vs, setVs] = useState(read<string[]>("vs", [])),
    [recent, seen] = useState(read<string[]>("recent", [])),
    [platform, select] = useState(read("platform", "")),
    [simple, easy] = useState(read("simple", false)),
    [compare, update] = useState<AppInfo[]>([]),
    [downloads, record] = useState(
      read<Record<string, string>>("downloads", {}),
    ),
    [versions, setVersions] = useState<Record<string, string>>({}),
    [ignored, ignore] = useState(
      read<Record<string, string>>("ignoredVersions", {}),
    ),
    [selection, mark] = useState<string[]>([]),
    [updates, newer] = useState<Record<string, string>>({}),
    [offset, more] = useState(0),
    [queryList, recentQ] = useState(read<string[]>("queries", [])),
    [reload, refresh] = useState(0);
  useEffect(() => mark([]), [route, folder]);
  const previousPage = useRef("home");
  const accountRef=useRef("");
  const flushing=useRef<Promise<void>|null>(null);
  const importRun=useRef(0);
  const [confirmClear, confirm] = useState(false);
  const [historyOn, setHistory] = useState(read("keepHistory", true));
  const field = useRef<HTMLInputElement>(null),
    photo = useRef<HTMLInputElement>(null),
    timer = useRef<number>(0);
  const notice = (m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(""), 3400);
  };
  function nav(dest: string) {
    if (dest.startsWith("settings") && page !== "settings")
      previousPage.current = route;
    show("");
    setOpen(undefined);
    more(0);
    if (location.hash === "#" + dest) {
      refresh((x) => x + 1);
      window.scrollTo(0, 0);
    } else location.hash = dest;
  }
  function change(k: string, v: string) {
    const p = new URLSearchParams(raw);
    v ? p.set(k, v) : p.delete(k);
    nav((page === "home" ? "search" : page) + "?" + p);
  }
  const doSearch = (s: string) => {
    const val = s.trim();
    if (!val) {
      nav("search");
      return;
    }
    if (historyOn) {
      const list = unique([val, ...queryList]).slice(0, 8);
      recentQ(list);
      write("queries", list);
    }
    nav("search?q=" + encodeURIComponent(val));
  };
  const remember = (d: AppInfo, get = false) => {
    if (historyOn) {
      const list = unique([d.id, ...read<string[]>("recent", [])]).slice(
        0,
        100,
      );
      seen(list);
      write("recent", list);
      const prefs = unique([d.cat, ...read<string[]>("prefs", [])]).slice(0, 3);
      write("prefs", prefs);
    }
    show("");
    setOpen({ item: d, get });
  };
  function pendingEdits(name:string) { return read<ShelfEdit[]>("shelfPending:"+name,[]); }
  function flushShelf(name:string) {
    if(!name || flushing.current) return;
    flushing.current=(async()=>{
      while(accountRef.current===name) {
        const edit=pendingEdits(name)[0];
        if(!edit)break;
        for(const ids of chunks(edit.ids)) await api("shelf",{ids,remove:edit.remove});
        write("shelfPending:"+name,pendingEdits(name).filter(x=>x.key!==edit.key));
      }
    })().catch(()=>notice("本地已保存，云端同步待重试")).finally(()=>{flushing.current=null;});
  }
  function saveIds(ids: string[], remove = false) {
    const name=accountRef.current;
    const key=name ? "saved:"+name : "saved";
    const edit={key:crypto.randomUUID?.() || Date.now()+":"+Math.random(),ids:unique(ids),remove};
    const next=applyShelf(read<string[]>(key,[]),[edit]);
    save(next);write(key,next);more(0);
    if(name) {
      write("shelfPending:"+name,[...pendingEdits(name),edit]);
      flushShelf(name);
    }
  }
  const act: Actions = {
    open: remember,
    stars: shelf,
    vs,
    star(id) {
      const del = shelf.includes(id);
      saveIds([id], del);
      notice(del ? "已取消收藏" : "已加入我的收藏");
    },
    compare(id) {
      const list = vs.includes(id) ? vs.filter((x) => x !== id) : [...vs, id];
      if (list.length > 4) return notice("最多对比四款应用");
      setVs(list);
      write("vs", list);
      notice("对比清单已有 " + list.length + " 款应用");
    },
  };
  const seeCompare = async () => {
    try {
      update(await api("batch", vs));
      show("vs");
    } catch (e) {
      notice(err(e));
    }
  };
  const jobs = useTransfers(
    page === "settings" || page === "downloads" || page === "home",
  );
  const track = (d: AppInfo, t: string, native = false) => {
    write("handoffs", {
      ...read("handoffs", {}),
      [d.id]: native ? "已提交原生任务" : "已请求浏览器下载 · 结果待确认",
    });
    const h = { ...read<Record<string, string>>("downloads", {}), [d.id]: t };
    record(h);
    write("downloads", h);
  };
  useEffect(() => {
    const started = (event: Event) => {
      const key = (event as CustomEvent).detail;
      const job = read<{ id: string; tag: string } | null>(
        "pending:" + key,
        null,
      );
      if (!job) return;
      localStorage.removeItem("pending:" + key);
      write("nativeTasks", taskIndex(read("jobKeys",{}),read("nativeTasks",{}),{key,...job}));
      write("jobKeys", { ...read("jobKeys", {}), [job.id]: key });
      track({ id: job.id } as AppInfo, job.tag, true);
      notice("任务已加入下载记录");
    };
    window.addEventListener("downloadAccepted", started);
    return () => window.removeEventListener("downloadAccepted", started);
  }, []);
  useEffect(() => {
    const go = () => {
      confirm(false);
      setRoute(location.hash.slice(1) || "home");
      setOpen(undefined);
      show("");
      more(0);
      window.scrollTo(0, 0);
    };
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener("hashchange", go);
    window.addEventListener("keydown", shortcut);
    const updated = () => notice("应用目录已更新，重新打开后生效");
    window.addEventListener("catalogReady", updated);
    const configuration = api("config");
    configuration
      .then((c) => {
        setConfig(c);
        const aliases: Record<string, string> = c.aliases || {};
        const resolve = (id: string) => aliases[id.toLowerCase()] || id;
        for (const key of ["saved", "recent", "vs"]) {
          const old = read<string[]>(key, []);
          const list = unique(old.map(resolve));
          if (JSON.stringify(old) === JSON.stringify(list)) continue;
          write(key, list);
          if (key === "saved") save(list);
          else if (key === "recent") seen(list);
          else setVs(list);
        }
        for (const key of [
          "organizer",
          "downloads",
          "jobKeys",
          "handoffs",
          "ignoredVersions",
        ]) {
          const rows = read<Record<string, any>>(key, {});
          let changed = false;
          for (const id of Object.keys(rows)) {
            const dest = resolve(id);
            if (dest === id) continue;
            if (key === "organizer" && rows[dest]) {
              const a = rows[dest],
                b = rows[id];
              rows[dest] = {
                folder: a.folder || b.folder,
                note: unique([a.note, b.note].filter(Boolean)).join(" · "),
                follow: a.follow || b.follow,
              };
            } else rows[dest] ??= rows[id];
            delete rows[id];
            changed = true;
          }
          if (!changed) continue;
          write(key, rows);
          if (key === "downloads") record(rows);
          if (key === "ignoredVersions") ignore(rows);
        }
      })
      .catch((e) => notice(err(e)));
    api("me").then(async r=>{
      who(r);accountRef.current=r.name || "";
      if(!r.name)return;
      setLogin(r.name);
      const c=await configuration.catch(()=>({aliases:{}}));
      if(accountRef.current!==r.name)return;
      const ids=applyShelf(unique((r.shelf || []).map((id:string)=>c.aliases?.[id.toLowerCase()]||id)),pendingEdits(r.name));
      save(ids);write("saved:"+r.name,ids);flushShelf(r.name);
    }).catch(e=>notice("账户状态读取失败："+err(e)));
    const retry=()=>flushShelf(accountRef.current);
    window.addEventListener("online",retry);
    return () => {
      window.removeEventListener("online",retry);
      window.removeEventListener("catalogReady", updated);
      window.removeEventListener("hashchange", go);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    type(q);
    if (page === "search" && !q && !cat) field.current?.focus();
  }, [route]);
  useLayoutEffect(() => {
    write("platform", platform);
    write("simple", simple);
    if (page === "settings") return;
    let live = true;
    const start = async () => {
      busy(true);
      problem("");
      try {
        let result: Results;
        const slug = (q || page.slice(4)).match(
          /^(?:https?:\/\/github\.com\/)?([\w.-]+\/[\w.-]+)(?:\/.*)?$/i,
        );
        if ((q || page.startsWith("app/")) && slug) {
          const id = slug[1].replace(/\.git$/, "");
          const known = await api<AppInfo[]>("batch", [id]);
          const d =
            known[0] ||
            (await api<AppInfo>("import?id=" + encodeURIComponent(id), {}));
          result = { items: [d], total: 1 };
          if (live) remember(d);
        } else if (page === "remote") {
          const items = await api<AppInfo[]>(
            "remote?q=" + encodeURIComponent(q),
          );
          result = { items, total: items.length };
        } else if (["mine", "downloads", "history", "topic"].includes(page)) {
          const ids =
            page === "mine"
              ? shelf
              : page === "downloads"
                ? Object.keys(downloads)
                : page === "topic"
                  ? topic?.ids || []
                  : recent;
          let items = ids.length ? (await Promise.all(chunks(ids).map(part=>api<AppInfo[]>("batch",part)))).flat() : [];
          items = items.filter(
            (d) =>
              (page !== "mine" ||
                !folder ||
                (folder === "*"
                  ? notes[d.id]?.follow
                  : notes[d.id]?.folder === folder)) &&
              (!cat || cat === d.cat) &&
              (!(scoped||platform) || d.platforms.includes(scoped||platform) || d.level === 0) &&
              (!simple || d.level <= 1) &&
              (!q ||
                [d.title, d.name, d.tags, d.desc, notes[d.id]?.note]
                  .join(" ")
                  .toLowerCase()
                  .includes(q.toLowerCase())),
          );
          result = {
            total: items.length,
            items: items.slice(0, offset + 24),
          };
        } else {
          const prefs =
            order === "random"
              ? String(reload)
              : read("personalize", true)
                ? read<string[]>("prefs", []).join(",")
                : "";
          const p = new URLSearchParams({
            q,
            strict,
            kind,
            facet,
            origin,
            exclude,
            cat,
            order,
            platform: scoped || platform,
            simple: String(simple),
            prefs,
            offset: String(offset),
            limit: page === "home" ? "9" : "24",
          });
          result = await api<Results>("search?" + p);
        }
        if (live)
          setRes((old) =>
            offset && !["mine","downloads","history","topic"].includes(page)
              ? { ...result, items: [...old.items, ...result.items.filter(d=>!old.items.some(a=>a.id===d.id))] }
              : result,
          );
      } catch (e) {
        if (live) problem(err(e));
      } finally {
        if (live) busy(false);
      }
    };
    start();
    return () => {
      live = false;
    };
  }, [
    route,
    folder,
    revision,
    offset,
    platform,
    simple,
    reload,
    page === "mine" ? shelf.join(",") : "",
    page === "history" ? recent.length : 0,
    page === "downloads" ? Object.keys(downloads).length : 0,
  ]);
  const images = async (f?: File) => {
    if (!f) return;
    if (f.size > 4000000) return notice("请使用 4 MB 以内的图片");
    const body = new FormData();
    body.set("file", f);
    notice("正在识别图片…");
    try {
      const r = await api("image", body);
      doSearch(r.q);
      notice("已识别：" + r.q);
    } catch (e) {
      notice(err(e));
    }
  };
  const importStars = async () => {
    const target=login.trim(), owner=accountRef.current;
    if(!target)return;
    const run=++importRun.current;
    let total=0, issue="";
    show("loading");
    try {
      const cursor="star-page:"+target.toLowerCase(), first=read<number>(cursor,1);
      for(let p=first;p<first+50;p++) {
        if(run!==importRun.current || owner!==accountRef.current)break;
        const r=await api("stars/"+encodeURIComponent(target)+"?page="+p);
        if(run!==importRun.current || owner!==accountRef.current)break;
        saveIds(r.ids);total+=r.ids.length;
        write(cursor,r.more?p+1:1);
        if(!r.more)break;
        if(p===first+49)issue="再次导入将自动从下一页继续";
      }
    } catch(e){issue=err(e);}
    finally{
      if(run===importRun.current && owner===accountRef.current){
        show("");notice((issue?issue+"。":"")+"本次读取 "+total+" 个公开收藏");
      }
    }
  };
  const check = async () => {
    const ids = (
      page === "mine"
        ? shelf.filter((k) => notes[k]?.follow)
        : Object.keys(downloads)
    ).filter(
      (id) =>
        !["已取消", "下载失败", "校验失败", "已暂停"].includes(
          jobs[read<Record<string, string>>("jobKeys", {})[id]],
        ),
    );
    const snapshot: Record<string, [string, number]> = {};
    try {
      for (let start = 0; start < ids.length; start += 500)
        Object.assign(
          snapshot,
          await api("versions", ids.slice(start, start + 500)),
        );
    } catch {
      notice("暂时无法读取版本索引，已保留上次结果");
      return;
    }
    const result: Record<string, string> = {},
      seen: Record<string, string> = {};
    let missing = 0;
    for (const id of ids) {
      const entry = snapshot[id.toLowerCase()];
      if (!entry) {
        missing++;
        result[id] = "目录暂无版本 · 可进入详情联网查询";
        continue;
      }
      const [tag, stamp] = entry;
      seen[id] = tag;
      const date = stamp
        ? new Date(stamp * 1000).toLocaleDateString()
        : "日期待核实";
      result[id] =
        (tag === downloads[id]
          ? "与下载记录一致"
          : downloads[id]
            ? "版本变化 " + tag
            : "目录版本 " + tag) +
        " · " +
        date;
    }
    setVersions(seen);
    newer(result);
    notice("本地比对 " + ids.length + " 项，缺少版本信息 " + missing + " 项");
  };
  function versionStatus(id: string) {
    const tag = versions[id],
      muted = tag && ignored[id] === tag;
    return (
      <div className="versionStatus">
        <span>{muted ? "已忽略 " + tag : updates[id] || "尚未检查"}</span>
        {tag && tag !== downloads[id] && (
          <button
            onClick={() => {
              const next = { ...ignored };
              if (muted) delete next[id];
              else next[id] = tag;
              write("ignoredVersions", next);
              ignore(next);
            }}
          >
            {muted ? "恢复提醒" : "忽略此版"}
          </button>
        )}
      </div>
    );
  }
  const categories = Object.keys(config.categories);
  const cats = (short = false) => (
    <div className={short ? "shortcats" : "allcats"}>
      {(short ? [0, 1, 2, 4, 3, 7, 5, 6] : categories.map((_, i) => i)).map(
        (i) => {
          const Icon = icons[i];
          return (
            <button
              key={i}
              onClick={() =>
                nav("search?cat=" + encodeURIComponent(categories[i]))
              }
            >
              <span style={{ color: colors[i], background: colors[i] + "14" }}>
                <Icon />
              </span>
              {categories[i]}
              {!short && <small>{config.categories[categories[i]]} 款</small>}
            </button>
          );
        },
      )}
    </div>
  );
  const linkButtons = (mobile = false) =>
    (mobile
      ? [
          links[0],
          links[1],
          ["search", "搜索", Search] as const,
          links[2],
          links[4],
        ]
      : links
    ).map(([key, label, Icon], i) => (
      <button
        aria-current={page === key ? "page" : undefined}
        className={page === key ? "current" : ""}
        key={key}
        onClick={() => nav(key)}
      >
        <Icon />
        {mobile && key === "mine" ? "我的" : label}
        {!mobile && key === "mine" && !!shelf.length && (
          <small>{shelf.length}</small>
        )}
      </button>
    ));
  const title =
    page === "search"
      ? q
        ? "搜索结果"
        : cat || "探索应用"
      : page === "topic"
        ? topic?.name
        : page === "remote"
          ? "GitHub 实时结果"
          : links.find(([p]) => p === page)?.[1] || "分享应用";
  const back = () => {
    setOpen(undefined);
    if (page.startsWith("app/")) nav("home");
  };
  const selectPlatform = (
    <select
      aria-label="设备筛选"
      value={scoped || platform}
      onChange={(e) => {
        if (scoped) {
          change("device", e.target.value);
          return;
        }
        more(0);
        select(e.target.value);
      }}
    >
      <option value="">全部平台</option>
      {Object.entries(platforms).map(([k, v]) => (
        <option value={k} key={k}>
          {v}
          {device === k ? " · 本机" : ""}
        </option>
      ))}
    </select>
  );
  const filters = (
    <div className="filters">
      {selectPlatform}
      <select
        aria-label="分类筛选"
        value={cat}
        onChange={(e) => change("cat", e.target.value)}
      >
        <option value="">全部分类</option>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      {page === "search" && (
        <select
          aria-label="目录来源"
          value={origin}
          onChange={(e) => change("origin", e.target.value)}
        >
          <option value="">全部来源</option>
          {[
            "安卓开源应用",
            "Linux 开源应用",
            "HelloGitHub",
            "科技周刊",
            "GitHub 专题清单",
            "命令行工具",
            "终端界面工具",
            "ARL 开源榜单",
            "开源游戏",
            "笔记主题",
            "RSS 工具",
            "macOS 开源应用",
            "iOS 开源应用",
            "自托管",
            "Obsidian",
            "GitHub 榜单",
          ].map((x) => (
            <option key={x} value={x}>
              {x === "Obsidian" ? "Obsidian 插件" : x}
            </option>
          ))}
        </select>
      )}
      {page === "search" && (
        <select
          value={order}
          aria-label="排序"
          onChange={(e) => change("order", e.target.value)}
        >
          <option value="">综合排序</option>
          {Object.entries(sorts).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      )}
      <label>
        <input
          type="checkbox"
          checked={simple}
          onChange={(e) => {
            easy(e.target.checked);
            more(0);
          }}
        />
        只看容易上手
      </label>
    </div>
  );
  return (
    <>
      <aside>
        <button className="brand" onClick={() => nav("home")}>
          <img src="/brand.svg" alt="" />
          <span>Find Store</span>
        </button>
        <nav>{linkButtons()}</nav>
        <div className="sidefoot">
          <button onClick={seeCompare}>
            <ArrowLeftRight />
            应用对比<small>{vs.length}</small>
          </button>
          <button onClick={() => nav("settings")}>
            <Settings2 />
            设置
            <ChevronRight />
          </button>
        </div>
      </aside>
      <nav className="bottom">{linkButtons(true)}</nav>
      <main>
        {page === "settings" ? (
          <div className="settingsPage">
            <div className="settingsTop">
              <button
                aria-label="返回"
                onClick={() => nav(previousPage.current)}
              >
                <ChevronLeft />
              </button>
              <h1>设置</h1>
            </div>
            <div className="settingsLayout">
              <div>
                <div className="identity">
                  <img src="/brand.svg" alt="" />
                  <div>
                    <h2>{me.name || (__LOCAL__ ? "本机账户" : "访客模式")}</h2>
                    <small>
                      {me.name ? "已连接 GitHub" : "收藏和偏好保存在这台设备上"}
                    </small>
                  </div>
                </div>
                <section className="settingGroup">
                  <div className="shelfLinks">
                    <button onClick={() => nav("mine")}>
                      <Bookmark />
                      我的收藏<small>{shelf.length}</small>
                    </button>
                    <button onClick={() => nav("history")}>
                      <History />
                      浏览历史<small>{recent.length}</small>
                    </button>
                    <button onClick={() => nav("downloads")}>
                      <Download />
                      下载记录<small>{Object.keys(downloads).length}</small>
                    </button>
                  </div>
                  {!__LOCAL__ && (
                    <div className="connect">
                      {me.name ? (
                        <div className="inline">
                          <button
                            className="get"
                            onClick={async () => {
                              try {await api("logout", {});accountRef.current="";location.reload();} catch(e){notice(err(e));}
                            }}
                          >
                            退出登录
                          </button>
                          <button
                            className="get"
                            onClick={() =>
                              saveIds(
                                unique([
                                  ...shelf,
                                  ...read<string[]>("saved", []),
                                ]),
                              )
                            }
                          >
                            同步本机收藏
                          </button>
                        </div>
                      ) : me.enabled ? (
                        <a className="primary" href="/api/login">
                          登录 GitHub
                        </a>
                      ) : (
                        <small>
                          此服务未配置 GitHub 登录，仍可导入公开 Star。
                        </small>
                      )}
                    </div>
                  )}
                  <details open={params.has("import")}>
                    <summary>
                      <Star />
                      导入 GitHub 公开收藏
                    </summary>{" "}
                    <form
                      className="inline"
                      onSubmit={(e) => {
                        e.preventDefault();
                        importStars();
                      }}
                    >
                      <input
                        required
                        value={login}
                        onChange={(e) => setLogin(e.target.value)}
                        placeholder="GitHub 用户名"
                      />
                      <button className="primary">导入</button>
                    </form>
                    <p>仅导入公开项目，不会修改你的 GitHub 账号。</p>
                  </details>
                </section>
                <Personal ids={shelf} restore={saveIds} />
                <Connection />
                <h2>版本与更新</h2>
                <Updates jobs={jobs} count={config.count} />
              </div>
              <div>
                <h2>浏览偏好</h2>
                <section className="settingGroup">
                  <label className="settingRow">
                    <span>默认设备</span>
                    {selectPlatform}
                  </label>
                  <label className="settingRow">
                    <span>
                      只看容易上手<small>优先浏览网页应用和安装版软件</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={simple}
                      onChange={(e) => easy(e.target.checked)}
                    />
                  </label>
                  <label className="settingRow">
                    <span>
                      个性化推荐<small>使用本机浏览偏好和收藏分类推荐</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      defaultChecked={read("personalize", true)}
                      onChange={(e) => write("personalize", e.target.checked)}
                    />
                  </label>
                  {__LOCAL__ && (
                    <Settings
                      onChange={(ai) => setConfig((c) => ({ ...c, ai }))}
                    />
                  )}
                </section>
                <h2>隐私与数据</h2>
                <section className="settingGroup">
                  <label className="settingRow">
                    <span>
                      记录浏览和搜索历史
                      <small>关闭后停止记录新的浏览偏好</small>
                    </span>
                    <input
                      type="checkbox"
                      role="switch"
                      checked={historyOn}
                      onChange={(e) => {
                        setHistory(e.target.checked);
                        write("keepHistory", e.target.checked);
                      }}
                    />
                  </label>
                  {confirmClear ? (
                    <div className="confirmClear">
                      <p>清空浏览、搜索和偏好记录？收藏和下载记录会保留。</p>
                      <button onClick={() => confirm(false)}>取消</button>
                      <button
                        className="danger"
                        onClick={() => {
                          seen([]);
                          recentQ([]);
                          for (const k of ["recent", "queries", "prefs"])
                            write(k, []);
                          confirm(false);
                          notice("已清空历史记录");
                        }}
                      >
                        确认清空
                      </button>
                    </div>
                  ) : (
                    <button
                      className="settingRow"
                      onClick={() => confirm(true)}
                    >
                      <Trash2 />
                      清空历史记录
                      <ChevronRight />
                    </button>
                  )}
                </section>
                <h2>关于</h2>
                <section className="settingGroup">
                  <a
                    className="settingRow"
                    href="https://github.com/sy220284/find-store"
                    target="_blank"
                    rel="noreferrer"
                  >
                    项目源码
                    <ArrowUpRight />
                  </a>
                  <a
                    className="settingRow"
                    href="https://github.com/sy220284/find-store/issues"
                    target="_blank"
                    rel="noreferrer"
                  >
                    反馈问题
                    <ArrowUpRight />
                  </a>
                </section>
              </div>
            </div>
          </div>
        ) : (
          <>
            <header className={page === "home" ? "discoverHeader" : undefined}>
              <button
                className="mobBrand"
                aria-label="首页"
                onClick={() => nav("home")}
              >
                <img src="/brand.svg" alt="" />
                {page === "home" && <span>Find Store</span>}
              </button>
              <form
                className="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  doSearch(input);
                }}
              >
                <button aria-label="搜索">
                  <Search />
                </button>
                <input
                  ref={field}
                  value={input}
                  maxLength={180}
                  aria-label="搜索应用"
                  list="suggestions"
                  placeholder={
                    page === "home"
                      ? "想找什么应用？试试描述用途"
                      : "描述需求或贴 GitHub 链接"
                  }
                  onChange={(e) => type(e.target.value)}
                />
                <datalist id="suggestions">
                  {unique([
                    ...queryList,
                    ...(config.facets || []),
                    ...tags,
                  ]).map((x) => (
                    <option key={x} value={x} />
                  ))}
                </datalist>
                {input ? (
                  <button
                    type="button"
                    aria-label="清空"
                    onClick={() => {
                      type("");
                      field.current?.focus();
                    }}
                  >
                    <X />
                  </button>
                ) : (
                  <kbd>Ctrl K</kbd>
                )}
                <button
                  aria-label="识图搜索"
                  type="button"
                  title="识图搜索"
                  onClick={() => show("image")}
                >
                  <ScanLine />
                </button>
              </form>
              <div className="control">
                <MonitorSmartphone />
                {selectPlatform}
              </div>
              {page === "home" && (
                <button
                  className="downloadShortcut"
                  aria-label="下载与更新"
                  onClick={() => nav("downloads")}
                >
                  <Download size={21} />
                  {Object.values(jobs).some((x) =>
                    /排队|下载中|待安装|正在校验/.test(x),
                  ) && <i />}
                </button>
              )}
              <button
                className="user"
                aria-label="设置"
                onClick={() => nav("settings")}
              >
                <Settings2 />
              </button>
            </header>
            {page === "home" ? (
              <>
                <Hero open={remember} platform={platform} saved={shelf} />
                <h2 className="taskTitle">常用需求</h2>
                <div className="tasks" aria-label="按需求找应用">
                  {[
                    ["传照片", "手机照片传电脑"],
                    ["清理磁盘", "C盘快满了"],
                    ["写小说", "规划小说大纲"],
                    ["视频转字幕", "视频生成字幕"],
                    ["免费修图", "免费替代Photoshop"],
                    ["解压文件", "打开压缩包"],
                  ].map(([name, term], i) => {
                    const Icon = icons[[7, 6, 3, 1, 2, 4][i]];
                    return (
                      <button key={name} onClick={() => doSearch(term)}>
                        <Icon
                          style={{ color: colors[[7, 6, 3, 1, 2, 4][i]] }}
                        />
                        {name}
                      </button>
                    );
                  })}
                </div>
                <Discovery nav={nav} search={doSearch} platform={platform} />
                <div className="sectionTitle">
                  <h2>探索分类</h2>
                  <button onClick={() => nav("cats")}>
                    全部分类 <ChevronRight />
                  </button>
                </div>
                {cats(true)}
                <div className="sectionTitle">
                  <h2>{order === "random" ? "随便逛逛" : "为你推荐"}</h2>
                  <button
                    onClick={() => {
                      if (order !== "random") nav("home?order=random");
                      else refresh((r) => r + 1);
                    }}
                  >
                    <Shuffle /> 换一批
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="sectionTitle">
                  <h1>{title}</h1>
                  {page === "mine" && (
                    <button onClick={() => nav("settings?import=1")}>
                      <CloudDownload />
                      导入 Star
                    </button>
                  )}
                  {page === "downloads" && (
                    <button onClick={check}>
                      <RefreshCw />
                      检查更新
                    </button>
                  )}
                </div>
                {page === "mine" && (
                  <div className="chips">
                    <button onClick={() => nav("downloads")}>
                      下载与更新 · {Object.keys(downloads).length}
                    </button>
                    <select
                      aria-label="收藏夹筛选"
                      value={folder}
                      onChange={(e) => {
                        setFolder(e.target.value);
                        more(0);
                      }}
                    >
                      <option value="">全部收藏夹</option>
                      <option value="*">已关注</option>
                      {unique(
                        shelf.map((k) => notes[k]?.folder).filter(Boolean),
                      ).map((f) => (
                        <option key={f}>{f}</option>
                      ))}
                    </select>
                    <button
                      onClick={() =>
                        mark(selection.length ? [] : res.items.map((x) => x.id))
                      }
                    >
                      {selection.length ? "取消选择" : "全选已加载"}
                    </button>
                    <button onClick={() => nav("history")}>浏览历史</button>
                    <button onClick={seeCompare}>应用对比</button>
                    {shelf.some((k) => notes[k]?.follow) && (
                      <button
                        onClick={() => {
                          setFolder("*");
                          more(0);
                          check();
                        }}
                      >
                        检查关注版本
                      </button>
                    )}
                    <button onClick={() => nav("topics")}>精选专题</button>
                  </div>
                )}
                {page === "mine" && selection.length > 0 && (
                  <form
                    className="batchTools"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      const op = data.get("op"),
                        group = String(data.get("group") || "").trim();
                      const rows = entries();
                      for (const id of selection.filter((id) =>
                        shelf.includes(id),
                      )) {
                        const old = rows[id] || {
                          folder: "",
                          note: "",
                          follow: false,
                        };
                        rows[id] =
                          op === "folder"
                            ? { ...old, folder: group }
                            : { ...old, follow: op === "follow" };
                      }
                      write("organizer", rows);
                      mark([]);
                      more(0);
                      reorganize((x) => x + 1);
                      notice("已更新收藏");
                    }}
                  >
                    <strong>已选 {selection.length} 项</strong>
                    <select name="op" aria-label="批量操作">
                      <option value="folder">移入收藏夹</option>
                      <option value="follow">关注版本</option>
                      <option value="unfollow">取消关注</option>
                    </select>
                    <input
                      name="group"
                      aria-label="目标收藏夹"
                      maxLength={32}
                      placeholder="收藏夹名称，留空移出"
                    />
                    <button className="get">应用</button>
                  </form>
                )}
                {page === "mine" && (
                  <form
                    key={route}
                    className="inline"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change(
                        "q",
                        String(new FormData(e.currentTarget).get("word") || ""),
                      );
                    }}
                  >
                    <input
                      name="word"
                      placeholder="在我的收藏里搜索"
                      defaultValue={q}
                    />
                    <button className="get">筛选</button>
                  </form>
                )}
                {page === "ranks" && order === "new" && (
                  <small>按目录收录日期排序，同日收录的项目不区分先后。</small>
                )}
                {page === "ranks" && (
                  <div className="chips">
                    {Object.entries(ranks).map(([k, v]) => (
                      <button
                        key={k}
                        className={order === k ? "on" : ""}
                        onClick={() => change("order", k)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
                {page === "search" && !q && !cat && (
                  <div className="chips">
                    {unique([...queryList, ...tags]).map((s) => (
                      <button key={s} onClick={() => doSearch(s)}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {page === "cats" ? (
                  cats()
                ) : page === "topics" ? (
                  <div className="topics">
                    {topics.map((t, i) => (
                      <button key={i} onClick={() => nav("topic?n=" + i)}>
                        <span>{t.name}</span>
                        <small>{t.sub}</small>
                        <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                ) : (
                  page !== "remote" && filters
                )}
                {page === "search" && (
                  <div className="chips presets">
                    {Object.entries(strictOptions).map(([key, label]) => (
                      <button
                        key={key}
                        aria-pressed={strict.split(",").includes(key)}
                        className={strict.split(",").includes(key) ? "on" : ""}
                        onClick={() =>
                          change(
                            "strict",
                            (strict.split(",").includes(key)
                              ? strict.split(",").filter((k) => k !== key)
                              : [...strict.split(","), key]
                            )
                              .filter(Boolean)
                              .join(","),
                          )
                        }
                      >
                        {label}
                      </button>
                    ))}
                    {exclude && (
                      <button onClick={() => change("exclude", "")}>
                        已排除 {exclude} ×
                      </button>
                    )}
                    {(cat ||
                      platform ||
                      scoped ||
                      simple ||
                      strict ||
                      kind ||
                      facet ||
                      origin ||
                      exclude) && (
                      <button
                        onClick={() => {
                          easy(false);
                          select("");
                          nav("search?q=" + encodeURIComponent(q));
                        }}
                      >
                        清除筛选
                      </button>
                    )}
                  </div>
                )}
                {page === "search" && (
                  <details className="moreFilters" open={!!(kind || facet)}>
                    <summary>
                      项目类型与具体用途
                      {kind || facet
                        ? " · " + [kind, facet].filter(Boolean).join(" / ")
                        : ""}
                    </summary>
                    <div className="inline">
                      <select
                        aria-label="项目类型"
                        value={kind}
                        onChange={(e) => change("kind", e.target.value)}
                      >
                        <option value="">全部类型</option>
                        {[
                          "安装应用",
                          "网页即用",
                          "自行部署",
                          "插件扩展",
                          "命令行",
                          "开发组件",
                          "学习资料",
                          "便携软件",
                          "资源素材",
                          "待核实",
                        ].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                      <select
                        aria-label="具体用途"
                        value={facet}
                        onChange={(e) => change("facet", e.target.value)}
                      >
                        <option value="">全部用途</option>
                        {(config.facets || []).map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </div>
                  </details>
                )}
                {page === "search" && order === "quality" && (
                  <p className="note">
                    综合需求匹配、上手难度、维护记录、评价、社区关注和中文教程排序。未核实的稳定性与安全性请查看项目说明。
                  </p>
                )}
                {page === "search" && q && (
                  <div className="refine">
                    {!wait && !res.total && res.intents?.includes("无账号") && (
                      <button
                        onClick={() =>
                          doSearch(
                            q
                              .replace(
                                /不想注册|免注册|无需注册|不用注册|无需登录|不想登录|免登录/g,
                                "",
                              )
                              .trim(),
                          )
                        }
                      >
                        暂不限制注册条件
                      </button>
                    )}
                    {[
                      [
                        "离线",
                        /不用联网|不联网|无需联网|断网|离线|没网络|没有网络|断开网络|无网络/g,
                      ],
                      ["免费", /免费|不要钱|不花钱/g],
                      ["中文", /支持中文|有中文|中文/g],
                      [
                        "免注册",
                        /不想注册|免注册|无需注册|不用注册|无需登录|不想登录|免登录/g,
                      ],
                      ["安卓", /安卓|android/gi],
                    ].map(
                      ([label, rule]) =>
                        typeof label === "string" &&
                        rule instanceof RegExp &&
                        q.match(rule) && (
                          <button
                            key={label}
                            onClick={() =>
                              change("q", q.replace(rule, "").trim())
                            }
                          >
                            {label} ×
                          </button>
                        ),
                    )}
                    <span>
                      找到 {res.total} 个结果 {res.intents?.join(" · ")}
                    </span>
                    <button
                      onClick={() => {
                        type(q + " ");
                        field.current?.focus();
                      }}
                    >
                      补充条件
                    </button>
                    {res.items.length > 0 && !exclude && (
                      <button
                        onClick={() => change("exclude", res.items[0].name)}
                      >
                        排除 {res.items[0].name}
                      </button>
                    )}
                    {config.ai && (
                      <button
                        onClick={async () => {
                          try {
                            doSearch(
                              (
                                await api(
                                  "expand?q=" + encodeURIComponent(q),
                                  {},
                                )
                              ).q,
                            );
                          } catch (e) {
                            notice(err(e));
                          }
                        }}
                      >
                        智能改写
                      </button>
                    )}
                    <button
                      onClick={() => nav("remote?q=" + encodeURIComponent(q))}
                    >
                      搜 GitHub <ArrowUpRight />
                    </button>
                  </div>
                )}
                {page === "downloads" && (
                  <>
                    <StoreDownload jobs={jobs} />
                    {Object.keys(jobs).some(key=>key!==savedUpdate()?.key) && <section className="settingGroup">
                      <h3>全部原生下载任务</h3>
                      {Object.keys(jobs).filter(key=>key!==savedUpdate()?.key).map(key=>{
                        const info=taskIndex(read("jobKeys",{}),read<Record<string,TaskInfo>>("nativeTasks",{}))[key];
                        return <div className="settingRow" key={key}><span>{info?.id || "未关联任务"} {info?.tag || ""}<small>{key.slice(0,12)}</small>
                        <Transfer id={info?.id || ""} taskKey={key} jobs={jobs} updateJob={info?.selfUpdate}/></span></div>;
                      })}
                    </section>}
                    <p>
                      按本机目录批量比对，下载记录不代表已安装。点击项目可联网核对最新版本。
                    </p>
                  </>
                )}
              </>
            )}
            {!["cats", "topics"].includes(page) && (
              <>
                {error ? (
                  <div className="empty">
                    {error}
                    <button
                      className="get"
                      onClick={() => refresh((r) => r + 1)}
                    >
                      重试
                    </button>
                  </div>
                ) : (
                  <>
                    {wait && !offset ? (
                      <div className="grid">
                        {[1, 2, 3].map((n) => (
                          <div key={n} className="skeleton" />
                        ))}
                      </div>
                    ) : res.items.length ? (
                      <div
                        className={
                          "grid " + (page === "ranks" ? "rankList" : "")
                        }
                      >
                        {res.items.map((d, i) => (
                          <div key={d.id}>
                            <Card
                              d={d}
                              actions={act}
                              rank={page === "ranks" ? i + 1 : undefined}
                            />
                            {page === "mine" &&
                              updates[d.id] &&
                              versionStatus(d.id)}
                            {page === "mine" && (
                              <>
                                <label className="pickItem">
                                  <input
                                    type="checkbox"
                                    checked={selection.includes(d.id)}
                                    onChange={(e) =>
                                      mark(
                                        e.target.checked
                                          ? [...selection, d.id]
                                          : selection.filter((x) => x !== d.id),
                                      )
                                    }
                                  />
                                  选择
                                </label>
                                <Organize
                                  id={d.id}
                                  onChange={() => reorganize((x) => x + 1)}
                                />
                              </>
                            )}
                            {page === "downloads" &&
                              (jobs[
                                read<Record<string, string>>("jobKeys", {})[
                                  d.id
                                ]
                              ] ? (
                                <small>任务状态：{jobs[read<Record<string,string>>("jobKeys",{})[d.id]]} · 请在上方任务列表管理</small>
                              ) : (
                                <small>
                                  {read<Record<string, string>>("handoffs", {})[
                                    d.id
                                  ] || "历史记录 · 结果待确认"}
                                </small>
                              ))}
                            {page === "downloads" && (
                              <div>
                                <small>记录版本 {downloads[d.id]}</small>
                                {versionStatus(d.id)}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : page === "downloads" && hasUpdate(jobs) ? null : (
                      <div className="empty">
                        {page === "mine"
                          ? "还没有符合条件的收藏"
                          : order === "monthly"
                            ? "积累满 30 天的同项目数据后可查看月增长"
                            : order === "growing"
                              ? "积累满一周的同项目快照后可查看涨幅"
                              : order === "rated"
                                ? __LOCAL__
                                  ? "还没有本机评分"
                                  : "还没有用户评价"
                                : "没有找到相符的项目，可以更换描述或放宽筛选"}
                        {page === "search" && (
                          <div className="chips">
                            {strict
                              .split(",")
                              .filter(
                                (key) =>
                                  key &&
                                  Object.keys(strictOptions).includes(key),
                              )
                              .map((key) => (
                                <button
                                  key={key}
                                  onClick={() =>
                                    change(
                                      "strict",
                                      strict
                                        .split(",")
                                        .filter((x) => x !== key)
                                        .join(","),
                                    )
                                  }
                                >
                                  取消「{strictOptions[key]}」
                                </button>
                              ))}
                            {[
                              ["cat", cat],
                              ["facet", facet],
                              ["kind", kind],
                              ["origin", origin],
                            ].map(
                              ([key, value]) =>
                                value && (
                                  <button
                                    key={key}
                                    onClick={() => change(key, "")}
                                  >
                                    取消「{value}」
                                  </button>
                                ),
                            )}
                            {exclude && (
                              <button onClick={() => change("exclude", "")}>
                                取消排除项
                              </button>
                            )}
                            {simple && (
                              <button onClick={() => easy(false)}>
                                包含进阶项目
                              </button>
                            )}
                            {platform && (
                              <button onClick={() => select("")}>
                                不限设备
                              </button>
                            )}
                          </div>
                        )}
                        <button
                          className="get"
                          onClick={() => {
                            select("");
                            easy(false);
                            nav("search");
                          }}
                        >
                          探索全部应用
                        </button>
                      </div>
                    )}
                    {res.total > res.items.length && (
                      <button
                        className="load"
                        disabled={wait}
                        onClick={() =>
                          page === "home"
                            ? nav("search")
                            : more(res.items.length)
                        }
                      >
                        {wait
                          ? "加载中…"
                          : page === "home"
                            ? "浏览更多应用"
                            : "加载更多"}
                        <ChevronDown />
                      </button>
                    )}
                  </>
                )}
              </>
            )}
            {page === "home" && (
              <button className="extra" onClick={() => nav("topics")}>
                浏览精选专题 <ChevronRight />
              </button>
            )}
            <footer>
              Find Store　·　已收录 {config.count.toLocaleString()} 个项目　·　
              <a
                href="https://github.com/sy220284/find-store"
                target="_blank"
                rel="noreferrer"
              >
                项目源码
              </a>
            </footer>
          </>
        )}
      </main>
      {page !== "settings" && !!vs.length && !open && (
        <button className="float" onClick={seeCompare}>
          <ArrowLeftRight />
          对比 {vs.length}
        </button>
      )}
      {open && (
        <Detail
          key={open.item.id}
          {...open}
          close={back}
          act={act}
          notice={notice}
          logged={!!me.name}
          platform={scoped || platform}
          track={track}
          ai={config.ai}
        />
      )}
      {windowName === "image" && (
        <Modal title="识图搜索" close={() => show("")}>
          <p>
            选择一张软件截图，优先保留应用名称。
            {__LOCAL__ ? (
              "截图仅在本机识别。"
            ) : (
              <>
                图片会交给本服务识别
                {config.ai ? "，开启视觉模型时会发送给配置的模型" : ""}
                ，请先遮住私人信息。
              </>
            )}
          </p>
          <input
            type="file"
            accept="image/*"
            ref={photo}
            hidden
            onChange={(e) => {
              images(e.target.files?.[0]);
              show("");
            }}
          />
          <button className="primary" onClick={() => photo.current?.click()}>
            <Upload />
            选择图片
          </button>
        </Modal>
      )}
      {windowName === "loading" && (
        <Modal title="导入进行中" close={() => {importRun.current++;show("");}}>
          <p>正在读取公开 Star 列表…</p>
        </Modal>
      )}
      {windowName === "vs" &&
        (compare.length ? (
          <Compare docs={compare} close={() => show("")} open={remember} />
        ) : (
          <Modal title="应用对比" close={() => show("")}>
            <p>在应用卡片上点左右箭头，选择最多 4 款应用进行横向对比。</p>
          </Modal>
        ))}
      {message &&
        createPortal(
          <div className="toast" role="status">
            {message}
          </div>,
          document.querySelector("dialog[open]") || document.body,
        )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
