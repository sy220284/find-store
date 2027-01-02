import { useState } from "react";
import { ArrowUpRight, RefreshCw, PackageOpen, BookOpen } from "lucide-react";
import { api, read, write, device, cpu } from "./core";
import { persistent, github as request } from "./connection";

import { Transfer } from "./Transfers";
const owner = "sy220284/find-store";
const github = "https://github.com/" + owner;
type RecordInfo = { version: string; key: string };
type Jobs = Record<string, string>;
const canUpdate =
  persistent && (device === "A" || (device === "W" && cpu() === "x64"));
const versionPattern = /^\d{1,6}\.\d{1,6}(?:\.\d{1,6})?$/;
function newer(version: string) {
  const current = __VERSION__.split(".").map(Number);
  const next = version.split(".").map(Number);
  return (
    ([0, 1, 2]
      .map((i) => (next[i] ?? 0) - (current[i] ?? 0))
      .find((n) => n !== 0) ?? 0) > 0
  );
}
export function saved() {
  const entry = read<RecordInfo | null>("storeUpdate", null);
  return entry &&
    versionPattern.test(entry.version) &&
    newer(entry.version) &&
    /^[a-f0-9]{64}$/.test(entry.key)
    ? entry
    : null;
}
export function hasUpdate(jobs: Jobs) {
  const item = saved();
  return !!item && !!jobs[item.key];
}
function UpdateTask({ item, jobs }: { item: RecordInfo; jobs: Jobs }) {
  const label = jobs[item.key];
  if (!label) return null;
  return (
    <div className="settingRow">
      <PackageOpen />
      <span>
        Find Store {item.version}
        {label === "待安装" && (
          <small>
            {device === "W"
              ? "已校验，请退出应用后解压新版到新目录"
              : "已校验，安装需系统确认"}
          </small>
        )}
        <Transfer id={owner} taskKey={item.key} jobs={jobs} updateJob />
      </span>
    </div>
  );
}
export function StoreDownload({ jobs }: { jobs: Jobs }) {
  const item = saved();
  return item && jobs[item.key] ? (
    <section className="settingGroup">
      <UpdateTask item={item} jobs={jobs} />
    </section>
  ) : null;
}
async function latest() {
  const release = await request("/repos/" + owner + "/releases/latest", true);
  const version = release.tag_name?.slice(1);
  if (
    release.draft ||
    release.prerelease ||
    !release.tag_name?.startsWith("v") ||
    !versionPattern.test(version) ||
    !Array.isArray(release.assets)
  )
    throw Error();
  const name =
    "FindStore-" +
    version +
    (device === "A" ? "-Android.apk" : "-Windows-x64.zip");
  const asset = release.assets.find((a: { name: string }) => a.name === name);
  const url = github + "/releases/download/v" + version + "/" + name;
  return { version, link: github + "/releases/tag/v" + version, url, asset };
}
export function Updates({ count, jobs }: { count: number; jobs: Jobs }) {
  const [busy, setBusy] = useState(false),
    [status, note] = useState(""),
    [item, show] = useState(saved),
    [manual, setManual] = useState(""),
    [link, setLink] = useState(""),
    [checking, wait] = useState(false),
    [catalog, report] = useState(""),
    [auto, toggle] = useState(read("autoCatalog", true));
  async function check() {
    setBusy(true);
    note("");
    setLink("");
    setManual("");
    try {
      const { version, link, url, asset } = await latest();
      if (!newer(version)) {
        note("当前已是最新版本");
        return;
      }
      setLink(link);
      const found = "发现新版 " + version + "。";
      if (!canUpdate || !/^[1-9]\d{0,5}\.\d$/.test(version)) {
        if (
          !persistent &&
          (device === "A" || device === "W") &&
          asset?.browser_download_url === url &&
          asset.state === "uploaded"
        )
          setManual(url);
        note(found + "请前往发布页选择适用的安装包。");
        return;
      }
      if (
        asset?.state !== "uploaded" ||
        asset.browser_download_url !== url ||
        !Number.isSafeInteger(asset.size) ||
        asset.size <= 0 ||
        asset.size > 1500000000 ||
        !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
      ) {
        note(found + "无法核实安装包或校验值，已停止自动下载。");
        return;
      }
      const key = asset.digest.slice(7);
      if (!jobs[key]) {
        const payload = {
          selfUpdate: true,
          url,
          digest: asset.digest,
          size: asset.size,
        };
        try {
          if (device === "A") {
            if (prompt("FindStore:update", JSON.stringify(payload)) !== "ok")
              throw Error();
          } else if (device === "W")
            (window as any).chrome.webview.postMessage(payload);
          else throw Error();
        } catch {
          note(found + "无法启动下载，请重试或查看安装包。");
          return;
        }
      }
      const entry = { version, key };
      write("storeUpdate", entry);
      write("nativeTasks",{...read("nativeTasks",{}),[entry.key]:{id:owner,tag:version,selfUpdate:true}});
      show(entry);
      note(found);
    } catch {
      note("未能获取正式版信息，请检查网络后重试。");
      setLink(github + "/releases");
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
          Find Store
          <small>
            当前版本 {__VERSION__}
            {canUpdate && " · 检查到新版将自动下载"}
          </small>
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
              {link.includes("/tag/") ? "查看安装包" : "查看发布记录"}
              <ArrowUpRight />
            </a>
          )}
        </p>
      )}
      {manual && (
        <div className="settingRow">
          <a href={manual} target="_blank" rel="noreferrer">
            下载{device === "A" ? " Android" : " Windows"} 安装包
          </a>
        </div>
      )}
      {item && <UpdateTask item={item} jobs={jobs} />}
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
