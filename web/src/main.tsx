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
  UserRound,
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
  Release,
} from "./core";
import { Card, Modal, Hero, icons, colors, Actions } from "./ui";
import { Compare, Detail } from "./detail";
import Settings from "./local/Settings";
import "./style.css";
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
function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "home");
  const [page, raw = ""] = route.split("?"),
    params = new URLSearchParams(raw),
    q = params.get("q") || "",
    cat = params.get("cat") || "",
    origin = params.get("origin") || "",
    strict = params.get("strict") || "",
    exclude = params.get("exclude") || "",
    order = params.get("order") || (page === "ranks" ? "popular" : ""),
    topic = topics[Number(params.get("n") || 0)];
  const [input, type] = useState(q),
    [open, setOpen] = useState<{ item: AppInfo; get: boolean }>(),
    [config, setConfig] = useState<{
      categories: Record<string, number>;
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
    [updates, newer] = useState<Record<string, string>>({}),
    [offset, more] = useState(0),
    [queryList, recentQ] = useState(read<string[]>("queries", [])),
    [reload, refresh] = useState(0);
  const field = useRef<HTMLInputElement>(null),
    photo = useRef<HTMLInputElement>(null),
    timer = useRef<number>(0);
  const notice = (m: string) => {
    setMessage(m);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(""), 3400);
  };
  function nav(dest: string) {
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
    const list = unique([val, ...queryList]).slice(0, 8);
    recentQ(list);
    write("queries", list);
    nav("search?q=" + encodeURIComponent(val));
  };
  const remember = (d: AppInfo, get = false) => {
    const list = unique([d.id, ...read<string[]>("recent", [])]).slice(0, 100);
    seen(list);
    write("recent", list);
    const prefs = unique([d.cat, ...read<string[]>("prefs", [])]).slice(0, 3);
    write("prefs", prefs);
    show("");
    setOpen({ item: d, get });
  };
  function saveIds(ids: string[], remove = false) {
    const next = remove
      ? shelf.filter((x) => !ids.includes(x))
      : unique([...ids, ...shelf]);
    save(next);
    write(me.name ? "saved:" + me.name : "saved", next);
    if (me.name)
      api("shelf", { ids, remove }).catch(() =>
        notice("本地已保存，云端同步失败"),
      );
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
  const track = (d: AppInfo, t: string) => {
    const h = { ...downloads, [d.id]: t };
    record(h);
    write("downloads", h);
  };
  useEffect(() => {
    const go = () => {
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
    api("config")
      .then(setConfig)
      .catch((e) => notice(err(e)));
    api("me")
      .then((r) => {
        who(r);
        if (r.name) {
          setLogin(r.name);
          const ids = unique([
            ...r.shelf,
            ...read<string[]>("saved:" + r.name, []),
          ]);
          save(ids);
          write("saved:" + r.name, ids);
        }
      })
      .catch(() => {});
    return () => {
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
          let items = ids.length ? await api<AppInfo[]>("batch", ids) : [];
          items = items.filter(
            (d) =>
              (!cat || cat === d.cat) &&
              (!platform || d.platforms.includes(platform) || d.level === 0) &&
              (!simple || d.level <= 1) &&
              (!q ||
                [d.title, d.name, d.tags, d.desc]
                  .join(" ")
                  .toLowerCase()
                  .includes(q.toLowerCase())),
          );
          result = {
            total: items.length,
            items: items.slice(offset, offset + 24),
          };
        } else {
          const prefs =
            order === "random"
              ? String(reload)
              : read<string[]>("prefs", []).join(",");
          const p = new URLSearchParams({
            q,
            strict,
            origin,
            exclude,
            cat,
            order,
            platform: page === "home" ? "" : platform,
            simple: String(page !== "home" && simple),
            prefs,
            offset: String(offset),
            limit: page === "home" ? "9" : "24",
          });
          result = await api<Results>("search?" + p);
        }
        if (live)
          setRes((old) =>
            offset
              ? { ...result, items: [...old.items, ...result.items] }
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
    if (!login.trim()) return;
    let ids: string[] = [];
    let issue = "";
    show("loading");
    try {
      for (let p = 1; p <= 50; p++) {
        const r = await api(
          "stars/" + encodeURIComponent(login.trim()) + "?page=" + p,
        );
        ids.push(...r.ids);
        if (!r.more) break;
        if (p === 50) issue = "已达到单次导入上限";
      }
    } catch (e) {
      issue = err(e);
    } finally {
      show("");
      if (ids.length) {
        saveIds(ids);
        nav("mine");
      }
      notice(
        (issue ? issue + "。" : "") + "本次读取 " + ids.length + " 个公开收藏",
      );
    }
  };
  const check = async () => {
    for (const id of Object.keys(downloads)) {
      try {
        const r = await api<Release>(
          "releases?id=" +
            encodeURIComponent(id) +
            "&platform=" +
            (platform || device),
        );
        newer((prev) => ({
          ...prev,
          [id]: !r.tag
            ? "未找到正式版本"
            : r.tag === downloads[id]
              ? "与下载记录一致"
              : "版本变化：" + r.tag,
        }));
      } catch {
        newer((prev) => ({ ...prev, [id]: "检查失败" }));
      }
    }
  };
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
      value={platform}
      onChange={(e) => {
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
          <button onClick={() => show("account")}>
            <UserRound />
            {__LOCAL__ ? "本机设置" : me.name || "登录 GitHub"}
            <ChevronRight />
          </button>
        </div>
      </aside>
      <nav className="bottom">{linkButtons(true)}</nav>
      <main>
        <header>
          <button
            className="mobBrand"
            aria-label="首页"
            onClick={() => nav("home")}
          >
            <img src="/brand.svg" />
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
              placeholder="说说需求，或贴 GitHub 链接"
              onChange={(e) => type(e.target.value)}
            />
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
          <button
            className="user"
            aria-label="账户与收藏"
            onClick={() => show("account")}
          >
            <UserRound />
          </button>
        </header>
        {page === "home" ? (
          <>
            <Hero open={remember} />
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
                    <Icon style={{ color: colors[[7, 6, 3, 1, 2, 4][i]] }} />
                    {name}
                  </button>
                );
              })}
            </div>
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
                <button onClick={() => show("account")}>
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
                <button onClick={() => nav("history")}>浏览历史</button>
                <button onClick={seeCompare}>应用对比</button>
                <button onClick={() => nav("topics")}>精选专题</button>
              </div>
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
                {Object.entries({
                  web: "免安装",
                  offline: "离线可用",
                  free: "标注免费",
                  guide: "有上手教程",
                }).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={key === strict}
                    className={key === strict ? "on" : ""}
                    onClick={() => change("strict", strict === key ? "" : key)}
                  >
                    {label}
                  </button>
                ))}
                {exclude && (
                  <button onClick={() => change("exclude", "")}>
                    已排除 {exclude} ×
                  </button>
                )}
                {(cat || platform || simple || strict || origin || exclude) && (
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
            {page === "search" && order === "quality" && (
              <p className="note">
                综合需求匹配、上手难度、维护记录、评价、社区关注和中文教程排序。未核实的稳定性与安全性请查看项目说明。
              </p>
            )}
            {page === "search" && q && (
              <div className="refine">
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
                  <button onClick={() => change("exclude", res.items[0].name)}>
                    排除 {res.items[0].name}
                  </button>
                )}
                {config.ai && (
                  <button
                    onClick={async () => {
                      try {
                        doSearch(
                          (await api("expand?q=" + encodeURIComponent(q), {}))
                            .q,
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
              <p>
                记录发起过的下载，版本变化请在详情页核对。此处不代表安装成功。
              </p>
            )}
          </>
        )}
        {!["cats", "topics"].includes(page) && (
          <>
            {error ? (
              <div className="empty">
                {error}
                <button className="get" onClick={() => refresh((r) => r + 1)}>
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
                    className={"grid " + (page === "ranks" ? "rankList" : "")}
                  >
                    {res.items.map((d, i) => (
                      <div key={d.id}>
                        <Card
                          d={d}
                          actions={act}
                          rank={page === "ranks" ? i + 1 : undefined}
                        />
                        {page === "downloads" && (
                          <p>
                            {downloads[d.id]} · {updates[d.id] || "尚未检查"}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    {page === "mine"
                      ? "还没有符合条件的收藏"
                      : order === "growing"
                        ? "积累满一周的同项目快照后可查看涨幅"
                        : order === "rated"
                          ? __LOCAL__
                            ? "还没有本机评分"
                            : "还没有用户评价"
                          : "没有找到相符的项目，可以更换描述或放宽筛选"}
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
                      page === "home" ? nav("search") : more(res.items.length)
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
      </main>
      {!!vs.length && !open && (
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
          platform={platform}
          track={track}
          ai={config.ai}
        />
      )}
      {windowName === "account" && (
        <Modal title="账户与收藏" close={() => show("")}>
          <h2>{__LOCAL__ ? "本机设置" : me.name || "访客模式"}</h2>
          <p>
            {__LOCAL__
              ? "内置应用目录，离线也能搜索。收藏与浏览历史仅保存在这台设备上。"
              : "无需登录即可使用商店。收藏与浏览历史保存在这台设备上。"}
          </p>
          {__LOCAL__ ? (
            <Settings onChange={(ai) => setConfig((c) => ({ ...c, ai }))} />
          ) : me.name ? (
            <div className="inline">
              <button
                className="get"
                onClick={async () => {
                  await api("logout", {});
                  location.reload();
                }}
              >
                退出登录
              </button>
              <button
                className="get"
                onClick={() =>
                  saveIds(unique([...shelf, ...read<string[]>("saved", [])]))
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
            <small>此服务未配置 GitHub 登录，仍可导入公开 Star。</small>
          )}
          <h3>导入 GitHub 公开收藏</h3>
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
          <button className="row" onClick={() => nav("mine")}>
            我的收藏 <ChevronRight />
          </button>
          <button
            className="row"
            onClick={() => {
              seen([]);
              recentQ([]);
              write("recent", []);
              write("queries", []);
              write("prefs", []);
              notice("已清空浏览、搜索和偏好记录");
            }}
          >
            清空浏览和搜索历史
          </button>
        </Modal>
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
        <Modal title="导入进行中" close={() => show("")}>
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
