import { useState } from "react";
import { ArrowUpRight, RefreshCw, PackageOpen, BookOpen } from "lucide-react";
import { api, read, write, download, device } from "./core";
import { github as request } from "./connection";

const owner = "sy220284/find-store";
const github = "https://github.com/" + owner;
async function latest() {
  const release = await request("/repos/" + owner + "/releases/latest", true);
  if (
    release.draft ||
    release.prerelease ||
    !/^v\d{1,6}\.\d{1,6}(?:\.\d{1,6})?$/.test(release.tag_name)
  )
    throw Error();
  const version = release.tag_name.slice(1);
  const assets = new Set(
    release.assets
      .filter((a: { size: number }) => a.size > 0)
      .map((a: { name: string }) => a.name),
  );
  if (
    ![
      "FindStore-" + version + "-Android.apk",
      "FindStore-" + version + "-Windows-x64.zip",
      "SHA256SUMS.txt",
    ].every((f) => assets.has(f))
  )
    throw Error();
  const current = __VERSION__.split(".").map(Number);
  const diff =
    version
      .split(".")
      .map((n: string, i: number) => Number(n) - (current[i] ?? 0))
      .find((n: number) => n !== 0) || 0;
  const filename = "FindStore-" + version + "-Android.apk";
  const digest = release.assets.find((a: any) => a.name === filename)?.digest;
  return {
    filename,
    digest,
    version,
    newer: diff > 0,
    link: github + "/releases/tag/v" + version,
  };
}
export function Updates({ count }: { count: number }) {
  const [busy, setBusy] = useState(false),
    [status, note] = useState(""),
    [update, show] = useState<Awaited<ReturnType<typeof latest>>>(),
    [link, setLink] = useState(""),
    [checking, wait] = useState(false),
    [catalog, report] = useState(""),
    [auto, toggle] = useState(read("autoCatalog", true));
  async function check() {
    setBusy(true);
    note("");
    setLink("");
    show(undefined);
    try {
      const r = await latest();
      note(
        r.newer
          ? "发现新版 " + r.version + "，可前往发布页下载安装包。"
          : "当前已是最新版本",
      );
      if (r.newer) {
        setLink(r.link);
        show(r);
      }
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
              {link.includes("/tag/") ? "查看安装包" : "查看发布记录"}
              <ArrowUpRight />
            </a>
          )}
        </p>
      )}
      {update && (device === "A" || device === "W") && (
        <div className="settingRow">
          {device === "A" &&
          /^sha256:[a-f0-9]{64}$/.test(update.digest) &&
          /FindAndroid/.test(navigator.userAgent) ? (
            <button
              className="primary"
              onClick={() => {
                const owner = "sy220284/find-store";
                localStorage.setItem(
                  "pending:" + update.digest.slice(7),
                  JSON.stringify({ id: owner, tag: "v" + update.version }),
                );
                download({
                  name: update.filename,
                  url:
                    github +
                    "/releases/download/v" +
                    update.version +
                    "/" +
                    update.filename,
                  digest: update.digest,
                  arch: "通用",
                  compatible: true,
                  bytes: 0,
                });
              }}
            >
              下载并校验 APK
            </button>
          ) : (
            <a
              href={
                github +
                "/releases/download/v" +
                update.version +
                "/FindStore-" +
                update.version +
                (device === "A" ? "-Android.apk" : "-Windows-x64.zip")
              }
              target="_blank"
              rel="noreferrer"
            >
              下载{device === "A" ? " Android" : " Windows"} 安装包
            </a>
          )}
        </div>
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
