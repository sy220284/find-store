import { useState } from "react";
import { ArrowUpRight, RefreshCw, PackageOpen, BookOpen } from "lucide-react";
import { api, read, write } from "./core";
import { timed } from "./local/catalog";

const owner = "sy220284/find-store";
const github = "https://github.com/" + owner;
async function latest() {
  const result = await (
    await timed(
      "https://api.github.com/repos/" +
        owner +
        "/actions/workflows/check.yml/runs?branch=main&event=push&status=success&per_page=1",
    )
  ).json();
  const run = result.workflow_runs?.[0];
  if (
    !run ||
    !/^[a-f0-9]{40}$/.test(run.head_sha) ||
    !Number.isSafeInteger(run.id) ||
    run.conclusion !== "success" ||
    run.head_branch !== "main"
  )
    throw Error();
  const { version } = await (
    await timed(
      "https://raw.githubusercontent.com/" +
        owner +
        "/" +
        run.head_sha +
        "/web/version.json",
    )
  ).json();
  if (
    typeof version !== "string" ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version)
  )
    throw Error();
  const current = __VERSION__.split(".").map(Number);
  const diff =
    version
      .split(".")
      .map((n: string, i: number) => Number(n) - current[i])
      .find((n: number) => n !== 0) || 0;
  return { version, newer: diff > 0, link: github + "/actions/runs/" + run.id };
}
export function Updates({ count }: { count: number }) {
  const [busy, setBusy] = useState(false),
    [status, note] = useState(""),
    [link, setLink] = useState(""),
    [checking, wait] = useState(false),
    [catalog, report] = useState(""),
    [auto, toggle] = useState(read("autoCatalog", true));
  async function check() {
    setBusy(true);
    note("");
    setLink("");
    try {
      const r = await latest();
      note(
        r.newer
          ? "发现新版 " + r.version + "，登录 GitHub 后可下载对应安装包。"
          : "当前已是最新版本",
      );
      if (r.newer) setLink(r.link);
    } catch {
      note("未能获取已通过验证的版本，请检查网络后重试。");
      setLink(github + "/actions/workflows/check.yml");
    } finally {
      setBusy(false);
    }
  }
  async function sync() {
    wait(true);
    report("");
    try {
      const result = await api("catalog");
      report(
        result.changed
          ? "新目录已保存，重新打开应用后生效"
          : "当前目录已是最新",
      );
    } catch {
      report("暂时无法更新，已保留本机目录");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="settingGroup" aria-label="版本与更新">
      <div className="settingRow">
        <PackageOpen />
        <span>
          Find Store<small>当前版本 {__VERSION__}</small>
        </span>
        <button className="checkUpdate" onClick={check} disabled={busy}>
          {busy ? (
            <>
              <RefreshCw className="spin" />
              检查中
            </>
          ) : (
            "检查更新"
          )}
        </button>
      </div>
      {status && (
        <p role="status">
          {status}{" "}
          {link && (
            <a href={link} target="_blank" rel="noreferrer">
              {link.includes("/runs/") ? "查看安装包" : "查看构建记录"}
              <ArrowUpRight />
            </a>
          )}
        </p>
      )}
      {__LOCAL__ && (
        <>
          <div className="settingRow">
            <BookOpen />
            <span>
              应用目录<small>{count.toLocaleString()} 个项目</small>
            </span>
            <button className="checkUpdate" onClick={sync} disabled={checking}>
              {checking ? "正在检查…" : "检查目录更新"}
            </button>
          </div>
          {catalog && <p role="status">{catalog}</p>}
          <label className="settingRow">
            <span>
              自动检查目录更新
              <small>打开应用时检查，每天最多成功检查一次</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={auto}
              onChange={(e) => {
                toggle(e.target.checked);
                write("autoCatalog", e.target.checked);
              }}
            />
          </label>
        </>
      )}
    </section>
  );
}
