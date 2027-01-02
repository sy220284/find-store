import { PackageGuide } from "./PackageGuide";
import { Readme } from "./Readme";
import { Overview, Gallery } from "./Overview";
import { matchAssets, github, repoPath } from "./local/github";
import { useState, useEffect } from "react";
import {
  Bookmark,
  ExternalLink,
  ArrowLeftRight,
  Send,
  Share2,
  Download,
  ShieldCheck,
} from "lucide-react";
import {
  AppInfo,
  api,
  device,
  platforms,
  levels,
  systems,
  host,
  Release,
  Review,
  cpu,
  download,
} from "./core";
import { Actions, Logo, Modal } from "./ui";
export function Compare({
  docs,
  close,
  open,
}: {
  docs: AppInfo[];
  close: () => void;
  open: Actions["open"];
}) {
  const [different, filter] = useState(false);
  const fields: [string, (a: AppInfo) => string][] = [
    ["适合做什么", (d) => d.desc],
    ["使用方式", (d) => d.kind || levels[d.level]],
    [
      "用途标签",
      (d) =>
        [
          ...new Set([
            ...(d.facets || []),
            ...Object.keys(d.capabilities || {}),
          ]),
        ].join("、") || "待核实",
    ],
    [
      "中文界面",
      (d) => (d.tags.split(" ").includes("中文") ? "已标注中文" : "待核实"),
    ],
    ["注册要求", (d) => (d.tags.includes("无账号") ? "无需注册" : "待核实")],
    ["离线使用", (d) => (d.tags.includes("离线") ? "支持" : "待核实")],
    ["目录版本", (d) => d.version || "待核实"],
    ["支持设备", systems],
    ["上手难度", (d) => levels[d.level]],
    [
      "费用与联网",
      (d) =>
        d.tags
          .split(" ")
          .filter((s) => ["免费", "离线", "无账号"].includes(s))
          .join(" · ") || "待核实",
    ],
    ["使用限制", (d) => d.limit || "待核实"],
    ["项目创建", (d) => d.created || "待核实"],
    ["最近代码推送", (d) => d.updated || "待核实"],
    ["正式版发布", (d) => d.released?.slice(0, 10) || "待核实"],
    [
      "评价",
      (d) => (d.rating ? d.rating + " 分 · " + d.votes + " 人" : "暂无评价"),
    ],
  ];
  return (
    <Modal title="应用对比" wide close={close}>
      <label className="diffSwitch">
        <input
          type="checkbox"
          checked={different}
          onChange={(e) => filter(e.target.checked)}
        />
        只看不同项
      </label>
      <div className="horizontal">
        <table>
          <thead>
            <tr>
              <th>功能</th>
              {docs.map((d) => (
                <td key={d.id}>
                  <button onClick={() => open(d)}>
                    <Logo d={d} />
                    {d.name}
                  </button>
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            {fields
              .filter(
                ([, get]) => !different || new Set(docs.map(get)).size > 1,
              )
              .map(([name, get]) => (
                <tr key={name}>
                  <th>{name}</th>
                  {docs.map((d) => (
                    <td key={d.id}>{get(d)}</td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {(() => {
        const eligible = docs
          .filter(
            (d) =>
              !d.archived &&
              !d.missingSince &&
              ((d.platforms.includes(device) &&
                !d.platformHints?.includes(device)) ||
                d.level === 0),
          )
          .sort((a, b) => a.level - b.level);
        const best = eligible[0];
        return best ? (
          <p>
            在当前设备上建议先试 <strong>{best.name}</strong>，
            {levels[best.level]}。{best.limit || best.desc}
          </p>
        ) : (
          <p>尚未确认这些应用支持本机，建议先在项目文档中核实。</p>
        );
      })()}
    </Modal>
  );
}
export function Detail({
  item: d,
  get,
  close,
  act,
  notice,
  logged,
  platform,
  track,
  ai,
}: {
  item: AppInfo;
  get: boolean;
  close: () => void;
  act: Actions;
  notice: (s: string) => void;
  logged: boolean;
  platform: string;
  track: (d: AppInfo, t: string) => void;
  ai: boolean;
}) {
  const [os, setOs] = useState(platform || device),
    [arch, setArch] = useState(cpu()),
    [rel, setRel] = useState<Release>(),
    [attempt, retry] = useState(0),
    [err, fail] = useState(""),
    [text, ask] = useState(""),
    [answer, say] = useState(""),
    [others, setOthers] = useState<AppInfo[]>([]),
    [reviews, setReviews] = useState<Review[]>([]),
    [score, rate] = useState(5),
    [comment, edit] = useState("");
  const [requested, request] = useState(
    get || localStorage.getItem("gh.mode") === "live",
  );
  const pictures = (d.screens || []).filter(
    (x) =>
      typeof x === "string" &&
      x
        .toLowerCase()
        .startsWith(
          "https://raw.githubusercontent.com/" +
            (d.canonical || d.id).toLowerCase() +
            "/",
        ) &&
      !x.includes(".."),
  );
  const id = encodeURIComponent(d.id),
    source = host + (d.canonical || d.id);
  const shortcuts: Record<string, [string, string]> = {
    插件扩展: [
      "查看插件",
      "确认对应主程序和版本 → 阅读扩展说明，核对权限 → 先在测试环境启用",
    ],
    学习资料: [
      "开始阅读",
      "打开仓库说明 → 浏览目录，选一个感兴趣的主题 → 对照示例阅读",
    ],
    资源素材: [
      "查看素材",
      "打开仓库目录 → 预览所需的资源 → 复用前确认授权范围",
    ],
    开发组件: [
      "接入文档",
      "先看文档中的依赖和版本 → 在测试项目运行最小示例 → 核对输出后再接入",
    ],
    自行部署: [
      "部署说明",
      "先检查运行环境和资源要求 → 阅读部署文档 → 使用测试数据验证配置和访问权限",
    ],
    命令行: [
      "使用说明",
      "确认终端环境和依赖 → 阅读命令参数说明 → 用测试数据尝试示例",
    ],
    便携软件: [
      "下载解压",
      "选择带有 Portable 标记的正式版压缩包 → 完整解压到单独文件夹 → 按说明启动",
    ],
  };
  const shortcut =
    d.origin === "笔记主题"
      ? [
          "查看主题",
          "打开 Obsidian 设置 → 在外观中管理主题 → 搜索 " + d.name + " 并预览",
        ]
      : shortcuts[d.kind || ""];
  const docsOnly =
    !!shortcut &&
    !d.packages?.length &&
    !["命令行", "便携软件"].includes(d.kind || "");
  const load = () =>
    api("detail?id=" + id)
      .then((r) => {
        setReviews(r.reviews);
        setOthers(r.related);
      })
      .catch((e) => notice(e.message));
  useEffect(() => {
    load();
    if (get)
      setTimeout(
        () =>
          document.querySelector("#get")?.scrollIntoView({ block: "start" }),
        100,
      );
  }, [id]);
  useEffect(() => {
    let live = true;
    setRel(undefined);
    fail("");
    if (
      !requested ||
      docsOnly ||
      d.origin === "Obsidian" ||
      d.level === 0 ||
      d.archived ||
      d.missingSince ||
      os === "B" ||
      os === "I"
    )
      return;
    if (
      !attempt &&
      d.packages?.length &&
      localStorage.getItem("gh.mode") !== "live"
    ) {
      setRel(
        matchAssets(
          { assets: d.packages, tag_name: d.version, published_at: d.released },
          d.canonical || d.id,
          os,
          arch,
        ),
      );
      return;
    }
    api<Release>("releases?id=" + id + "&platform=" + os + "&cpu=" + arch + (d.nodeId ? "&nodeId="+encodeURIComponent(d.nodeId) : "") + (d.canonical ? "&canonical="+encodeURIComponent(d.canonical) : ""))
      .then((v) => {
        if (live) setRel(v);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, [id, os, arch, attempt, requested]);
  const submit = async (q: string) => {
    if (!q.trim()) return;
    say("正在查阅项目资料…");
    try {
      say((await api("ask?id=" + id + "&q=" + encodeURIComponent(q), {})).text);
    } catch (e: any) {
      say(e.message);
    }
  };
  const link = (url: string, name: string, cl = "link") => (
    <a className={cl} href={url} target="_blank" rel="noreferrer">
      {name}
      <ExternalLink size={15} />
    </a>
  );
  const [checking, checkFile] = useState(false);
  const [unverified, allowManual] = useState("");
  async function verifyFile(a: Release["assets"][number]) {
    checkFile(true);
    try {
      const repo = d.canonical || d.id;
      const raw = await github(repoPath(repo) + "/releases/latest", true);
      const latest = matchAssets(raw, repo, os, arch);
      if (!latest.tag) throw Error("未能确认正式版本");
      const current = latest.assets.find(
        (b) => b.url === a.url && b.name === a.name && b.bytes === a.bytes,
      );
      if (latest.tag !== rel?.tag || !current) {
        setRel(latest);
        notice("上游版本或文件已变化，请重新选择");
        return;
      }
      if (current.digest) {
        setRel(latest);
        notice("已获取 GitHub 校验值，请确认下载");
      } else {
        allowManual(a.url);
        notice("上游未提供校验值，仅可手动下载");
      }
    } catch {
      allowManual(a.url);
      notice("未能联网核对，请先确认来源再手动下载");
    } finally {
      checkFile(false);
    }
  }
  const entries = rel?.assets || [];
  const recommended = entries.filter((a) => a.compatible);
  const renderFile = (a: (typeof entries)[number]) => (
    <div className="file" key={a.name}>
      <div>
        <strong>{a.name}</strong>
        <small>
          {a.arch} · {(a.bytes / 1048576).toFixed(1)} MB ·{" "}
          {a.digest ? "已提供 SHA-256" : "未提供校验值"}
        </small>
        {a.digest && (
          <details>
            <summary>查看校验值</summary>
            <code>{a.digest}</code>
          </details>
        )}
      </div>
      <button
        className="get"
        disabled={checking}
        onClick={() => {
          if (!a.digest && unverified !== a.url) {
            void verifyFile(a);
            return;
          }
          if (
            !a.digest &&
            !confirm(
              "没有可用的 SHA-256，无法自动核对文件。确定前往 GitHub 手动下载吗？",
            )
          )
            return;
          if (
            !a.compatible &&
            !confirm("此文件未匹配当前设备或处理器。仍要前往浏览器下载吗？")
          )
            return;
          const native =
            a.compatible &&
            a.digest &&
            ((/FindAndroid/.test(navigator.userAgent) &&
              /\.apk$/i.test(a.name)) ||
              ((window as any).chrome?.webview &&
                /\.(msi|exe)$/i.test(a.name)));
          if (native)
            localStorage.setItem(
              "pending:" + a.digest.slice(7),
              JSON.stringify({ id: d.id, tag: rel?.tag || "" }),
            );
          download(a);
          if (!native) {
            track(d, rel?.tag || "");
            notice("已请求浏览器下载，请在系统中查看结果");
          }
        }}
      >
        {checking
          ? "核对中"
          : !a.digest && unverified !== a.url
            ? "核对下载"
            : a.compatible && a.digest
              ? "下载"
              : "手动下载"}
      </button>
    </div>
  );
  return (
    <Modal detail title="应用详情" close={close}>
      <div className="identity">
        <Logo d={d} />
        <div>
          <h2>{d.title}</h2>
          <small>
            {d.name} · {d.id.split("/")[0]}
          </small>
        </div>
      </div>
      <div className="projectColumns">
        <Overview d={d} release={rel} />
        <div className="projectMeta">
          {d.capabilities && (
            <details className="evidence">
              <summary>
                功能线索 · {Object.keys(d.capabilities).length} 项
              </summary>
              <small>
                以下词语出现在项目资料中，实际支持范围请以原文为准。
              </small>
              {Object.entries(d.capabilities).map(([label, key]) => (
                <div key={label}>
                  <b>{label}</b>
                  <small>
                    {
                      (
                        {
                          desc: "项目简介",
                          original: "GitHub 原文",
                          topics: "GitHub 主题",
                          tags: "目录标签",
                          title: "项目标题",
                          summary: "文档摘要",
                        } as Record<string, string>
                      )[key]
                    }{" "}
                    ·{" "}
                    {key === "summary" && d.docsFetched
                      ? new Date(d.docsFetched * 1000)
                          .toISOString()
                          .slice(0, 10)
                      : d.sourceChecked ||
                        (d.listed ? "收录于 " + d.listed : "日期待核实")}
                  </small>
                </div>
              ))}
            </details>
          )}
          {d.facets?.length ? (
            <div className="chips">
              {d.facets.map((t) => (
                <button
                  key={t}
                  onClick={() => {
                    close();
                    location.hash = "search?facet=" + encodeURIComponent(t);
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          ) : null}
          {d.reason?.length ? (
            <p className="why">匹配说明 · {d.reason.join("、")}</p>
          ) : null}
          <div className="tags">
            {[
              d.cat,
              ...(d.origin
                ? [d.origin === "Obsidian" ? "Obsidian 插件" : d.origin]
                : []),
              levels[d.level],
              ...d.tags
                .split(" ")
                .filter((t) => ["离线", "中文", "免费", "无账号"].includes(t)),
            ].map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          {d.missingSince && (
            <p className="note">
              最近未能访问此仓库，版本及安装信息需要重新核实。
            </p>
          )}
          {rel &&
          d.packages?.length &&
          !attempt &&
          localStorage.getItem("gh.mode") !== "live" ? (
            <button className="get" onClick={() => retry((x) => x + 1)}>
              目录快照 · 联网核对正式版
            </button>
          ) : null}

          <div className="facts">
            <div>
              <small>已收录平台</small>
              {systems(d)}
              {d.platformHints?.length ? (
                <small>
                  简介提及 {d.platformHints.map((k) => platforms[k]).join("、")}
                  ，兼容性待核实
                </small>
              ) : null}
            </div>
            <div>
              <small>使用方式</small>
              {d.kind || levels[d.level]}
              {d.kindEvidence && (
                <small>
                  根据
                  {
                    {
                      topics: "主题标签",
                      original: "项目原文",
                      desc: "中文简介",
                    }[d.kindEvidence.field]
                  }
                  中的「{d.kindEvidence.term}」推断
                </small>
              )}
            </div>
            <div>
              <small>许可证</small>
              {d.license || "待核实"}
            </div>
          </div>
          {(d.forks != null || d.stars != null) && (
            <small className="community">
              GitHub · {d.stars != null && d.stars.toLocaleString() + " Star"}{" "}
              {d.forks != null && " · " + d.forks.toLocaleString() + " Fork"}
            </small>
          )}
          {d.limit && <p className="note">{d.limit}</p>}
        </div>
      </div>
      <Gallery images={pictures} name={d.name} />
      <h3 id="get">{d.level === 0 ? "直接使用" : "选择获取方式"}</h3>
      {d.archived ? (
        <p className="note">原仓库已归档，建议使用下方同类应用。</p>
      ) : d.origin === "Obsidian" ? (
        <>
          <p>这是 Obsidian 的扩展，需要先安装 Obsidian。</p>
          {link(source, "在 GitHub 查看插件介绍", "primary")}
        </>
      ) : docsOnly ? (
        <div className="inline">
          {link(source + "#readme", shortcut[0], "primary")}
          {link(source + "/releases", "全部版本")}
        </div>
      ) : (
        <>
          {d.level !== 0 && (
            <div className="inline">
              <select
                disabled={checking}
                aria-label="目标系统"
                value={os}
                onChange={(e) => setOs(e.target.value)}
              >
                {Object.entries(platforms).map(([p, x]) => (
                  <option value={p} key={p}>
                    {x}
                  </option>
                ))}
              </select>
              <select
                disabled={checking}
                aria-label="处理器"
                value={arch}
                onChange={(e) => setArch(e.target.value)}
              >
                <option value="">处理器未知</option>
                {["arm64", "x64", "arm", "x86"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </div>
          )}
          {d.minSdk && os === "A" && (
            <p>目录版本最低要求 Android API {d.minSdk}</p>
          )}
          {d.level !== 0 && !d.platforms.includes(os) && (
            <p className="note">
              尚未核实 {platforms[os]} 兼容性。请核对项目文档或选择其他系统。
            </p>
          )}
          <div className="inline">
            {link(
              source,
              d.level === 0 ? "从 GitHub 前往网页版" : "查看 GitHub 项目",
              "primary",
            )}
            {d.level !== 0 && link(source + "/releases", "全部版本")}
          </div>
          {d.level !== 0 &&
            os !== "I" &&
            os !== "B" &&
            (!requested ? (
              <button className="get" onClick={() => request(true)}>
                查询正式版与安装包
              </button>
            ) : (
              <>
                <p>
                  {err ||
                    (!rel
                      ? "正在检查 GitHub 正式版…"
                      : !rel.tag
                        ? "此项目没有可用的正式版，请查看项目说明"
                        : (rel.tag || "") +
                          " " +
                          (rel.date || "") +
                          (recommended.length === 1
                            ? " · 已匹配当前选择"
                            : " · 未找到唯一匹配的安装包，请核对平台与文件"))}
                </p>
                {err && (
                  <button className="get" onClick={() => retry((x) => x + 1)}>
                    重新检查版本
                  </button>
                )}
                {recommended.length === 1 && (
                  <>
                    {renderFile(recommended[0])}
                    <PackageGuide
                      name={d.name}
                      file={recommended[0].name}
                      target={os}
                      version={rel?.tag}
                      digest={recommended[0].digest}
                    />
                  </>
                )}
                {entries.length > (recommended.length === 1 ? 1 : 0) && (
                  <details>
                    <summary>查看其他文件，自行核对架构</summary>
                    {entries
                      .filter(
                        (a) => recommended.length !== 1 || a !== recommended[0],
                      )
                      .map(renderFile)}
                  </details>
                )}
                {rel?.notes && (
                  <details>
                    <summary>版本更新说明</summary>
                    <p className="pre">{rel.notes}</p>
                  </details>
                )}
              </>
            ))}
          {d.level !== 0 && (
            <small className="disclose">
              <ShieldCheck size={16} />
              请核对发布者。安装包来自上游，网页不代替系统签名检查。
            </small>
          )}
        </>
      )}
      <h3>第一次使用</h3>
      <ol>
        {(
          (d.origin === "Obsidian"
            ? "打开 Obsidian 的第三方插件设置 → 搜索 " +
              d.name +
              "，确认作者和权限 → 用空白笔记库试用"
            : "") ||
          d.guide ||
          shortcut?.[1] ||
          [
            "打开项目文档，确认浏览器支持情况",
            "从上方入口选择适合设备的正式版 → 核对发布者后安装 → 首次使用只授予必要权限",
            "查看项目的安装说明 → 确认运行要求与账户条件 → 按对应平台完成设置",
            "先阅读部署说明 → 核对服务器与维护要求 → 在测试环境验证",
            "打开项目文档 → 核对开发环境与依赖 → 参照官方示例使用",
          ][d.level]
        )
          .split(" → ")
          .map((x) => (
            <li key={x}>{x}</li>
          ))}
      </ol>
      <Readme d={d} />
      <h3>项目助手</h3>
      <small>
        {ai
          ? "可结合 README 和已关闭的问题回答，提问会发送至配置的模型。"
          : "依据本地档案回答平台、费用和上手问题。"}
      </small>
      <div className="chips">
        {["支持哪些设备？", "能离线吗？", "怎么用？"].map((s) => (
          <button
            key={s}
            onClick={() => {
              ask(s);
              submit(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
      >
        <input
          value={text}
          onChange={(e) => ask(e.target.value)}
          maxLength={300}
          placeholder="问问这个项目"
        />
        <button className="primary" aria-label="发送">
          <Send size={16} />
        </button>
      </form>
      {answer && <p className="note">{answer}</p>}
      <div className="inline">
        {link(source, "GitHub 文档")}
        {link(source + "/issues?q=is%3Aissue+is%3Aclosed", "已解决的问题")}
        {d.sourceURL && link(d.sourceURL, "目录来源")}
      </div>
      {d.machine && <p>简介由机器翻译或提炼，请以原文为准。{d.original}</p>}
      <h3>{__LOCAL__ ? "我的评价 · 仅本机可见" : "用户评价"}</h3>
      {!reviews.length && <p>暂无评价</p>}
      {reviews.map((r, i) => (
        <p key={i}>
          {"★".repeat(r.score)}　{r.comment}
        </p>
      ))}
      {logged || __LOCAL__ ? (
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api("reviews", { id: d.id, score, comment });
              edit("");
              load();
            } catch (e: any) {
              notice(e.message);
            }
          }}
        >
          <select value={score} onChange={(e) => rate(+e.target.value)}>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {s} 分
              </option>
            ))}
          </select>
          <input
            placeholder={__LOCAL__ ? "记下使用感受" : "分享实际使用体验"}
            maxLength={400}
            required
            value={comment}
            onChange={(e) => edit(e.target.value)}
          />
          <button className="get">{__LOCAL__ ? "保存" : "发布"}</button>
        </form>
      ) : (
        <small>登录 GitHub 后可以评价。</small>
      )}
      {others.length > 0 && <h3>同类应用 · 也可以试试</h3>}
      {others.map((o) => (
        <button className="row" key={o.id} onClick={() => act.open(o)}>
          <Logo d={o} />
          {o.title}
          <small>{o.name}</small>
        </button>
      ))}
      <div className="actions detailBar">
        <button
          className="primary"
          onClick={() => {
            request(true);
            document
              .querySelector("#get")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <Download size={16} />{" "}
          {d.archived
            ? "查看状态"
            : shortcut
              ? shortcut[0]
              : d.level === 0
                ? "使用入口"
                : d.origin === "Obsidian"
                  ? "查看插件"
                  : d.level > 1
                    ? "使用方式"
                    : "获取应用"}
        </button>
        <button
          aria-pressed={act.stars.includes(d.id)}
          onClick={() => act.star(d.id)}
        >
          <Bookmark />
          {act.stars.includes(d.id) ? "已收藏" : "收藏"}
        </button>
        <button
          aria-pressed={act.vs.includes(d.id)}
          onClick={() => act.compare(d.id)}
        >
          <ArrowLeftRight />
          {act.vs.includes(d.id) ? "已对比" : "对比"}
        </button>
        <button
          aria-label="分享"
          onClick={async () => {
            const url = __LOCAL__ ? source : location.origin + "/#app/" + d.id;
            try {
              if (navigator.share)
                await navigator.share({ title: d.title, url });
              else {
                await navigator.clipboard.writeText(url);
                notice("分享链接已复制");
              }
            } catch {
              notice(url);
            }
          }}
        >
          <Share2 />
        </button>
      </div>
    </Modal>
  );
}
