import { useState } from "react";
import { read, write } from "./core";
import { valid } from "./local/catalog";

type Entry = { folder: string; note: string; follow: boolean };
type Notes = Record<string, Entry>;
export function entries() {
  return read<Notes>("organizer", {});
}
export function Organize({
  id,
  onChange,
}: {
  id: string;
  onChange: () => void;
}) {
  const original = entries()[id];
  const [saved, note] = useState("");
  return (
    <details className="organize">
      <summary>
        {original?.folder || "整理收藏"}
        {original?.follow ? " · 已关注" : ""}
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          write("organizer", {
            ...entries(),
            [id]: {
              folder: String(f.get("folder")).trim(),
              note: String(f.get("note")).trim(),
              follow: f.has("follow"),
            },
          });
          note("已保存");
          onChange();
        }}
      >
        <input
          name="folder"
          aria-label="收藏夹"
          maxLength={32}
          defaultValue={original?.folder}
          placeholder="收藏夹，例如写作工具"
        />
        <input
          name="note"
          aria-label="收藏备注"
          maxLength={200}
          defaultValue={original?.note}
          placeholder="添加备注"
        />
        <label>
          <input
            type="checkbox"
            name="follow"
            defaultChecked={original?.follow}
          />
          关注版本
        </label>
        <button className="get">保存</button>
        <small role="status">{saved}</small>
      </form>
    </details>
  );
}
const dark = matchMedia("(prefers-color-scheme: dark)");
function appearance() {
  const theme = read("theme", "auto");
  document.documentElement.dataset.theme =
    theme === "auto" ? (dark.matches ? "dark" : "light") : theme;
  if (
    location.origin === "https://appassets.androidplatform.net" &&
    /FindAndroid\/2\b/.test(navigator.userAgent)
  ) {
    prompt("FindStore:theme", document.documentElement.dataset.theme);
  }
  document.documentElement.dataset.motion = read("motion", "auto");
  document.documentElement.style.fontSize = read<number>("font", 15) + "px";
}
dark.addEventListener("change", appearance);
appearance();
export function Personal({
  ids,
  restore,
}: {
  ids: string[];
  restore: (ids: string[]) => void;
}) {
  const [msg, note] = useState(""),
    [value, set] = useState("");
  function backup() {
    const notes = entries();
    const json = JSON.stringify({
      format: "find-store/1",
      items: ids.map((id) => ({ id, ...notes[id] })),
      platform: read("platform", ""),
      simple: read("simple", false),
      theme: read("theme", "auto"),
      font: read("font", 15),
      motion: read("motion", "auto"),
      personalize: read("personalize", true),
    });
    set(json);
    if (!/FindAndroid/.test(navigator.userAgent)) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([json], { type: "application/json" }),
      );
      a.download = "FindStore.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    }
    note("备份已生成。可复制下方内容并保存在安全位置。");
  }
  function load() {
    try {
      const data = JSON.parse(value);
      if (
        data.format !== "find-store/1" ||
        !Array.isArray(data.items) ||
        data.items.length > 5000
      )
        throw Error();
      const notes = entries(),
        next: string[] = [];
      for (const item of data.items) {
        if (typeof item.id !== "string" || !valid(item.id)) throw Error();
        notes[item.id] = {
          folder: String(item.folder || "").slice(0, 32),
          note: String(item.note || "").slice(0, 200),
          follow: item.follow === true,
        };
        next.push(item.id);
      }
      if (
        !window.confirm(
          "合并 " +
            next.length +
            " 条收藏，恢复显示和筛选偏好？同名备注会更新。",
        )
      )
        return;
      write("organizer", notes);
      if (["auto", "light", "dark"].includes(data.theme))
        write("theme", data.theme);
      if ([15, 17, 19].includes(data.font)) write("font", data.font);
      if (["", "W", "A", "M", "I", "L", "B"].includes(data.platform))
        write("platform", data.platform);
      write("simple", data.simple === true);
      if (["auto", "reduce"].includes(data.motion))
        write("motion", data.motion);
      if (typeof data.personalize === "boolean")
        write("personalize", data.personalize);
      restore(next);
      appearance();
      note("已合并，重新打开后筛选偏好生效。");
    } catch {
      note("未能恢复，请检查备份格式和可用空间。");
    }
  }
  return (
    <>
      <h2>外观与数据</h2>
      <section className="settingGroup">
        <label className="settingRow">
          <span>主题</span>
          <select
            defaultValue={read("theme", "auto")}
            onChange={(e) => {
              write("theme", e.target.value);
              appearance();
            }}
          >
            <option value="auto">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </label>
        <label className="settingRow">
          <span>正文字号</span>
          <select
            defaultValue={read("font", 15)}
            onChange={(e) => {
              write("font", Number(e.target.value));
              appearance();
            }}
          >
            <option value="15">标准</option>
            <option value="17">大</option>
            <option value="19">特大</option>
          </select>
        </label>
        <label className="settingRow">
          <span>界面动效</span>
          <select
            defaultValue={read("motion", "auto")}
            onChange={(e) => {
              write("motion", e.target.value);
              appearance();
            }}
          >
            <option value="auto">跟随系统</option>
            <option value="reduce">减少动态效果</option>
          </select>
        </label>
        <details className="modelSettings">
          <summary>备份与恢复</summary>
          <p>包含收藏、分组、备注和显示偏好，不含令牌和密钥。</p>
          <div className="inline">
            <button className="get" onClick={backup}>
              导出备份
            </button>
            <button className="get" onClick={load} disabled={!value}>
              合并恢复
            </button>
          </div>
          <textarea
            aria-label="备份内容"
            placeholder="粘贴备份内容"
            rows={3}
            value={value}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(e.target.value)}
          />
          <input
            aria-label="选择备份文件"
            type="file"
            accept=".json"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f && f.size < 5000000) set(await f.text());
              else note("请选择小于 5 MB 的备份文件");
            }}
          />
          <p role="status">{msg}</p>
        </details>
      </section>
    </>
  );
}
