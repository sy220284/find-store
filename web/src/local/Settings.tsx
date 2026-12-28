import { useEffect, useState } from "react";
import { api } from "../core";
import type { Model } from "./assistant";

const blank = { url: "", name: "", key: "" };
export default function Settings({
  onChange,
}: {
  onChange: (enabled: boolean) => void;
}) {
  const [cfg, set] = useState<Model>(blank),
    [enabled, enable] = useState(false),
    [message, note] = useState(""),
    [status, report] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    api("model").then((m) => {
      if (m) {
        set(m);
        enable(true);
      }
    });
  }, []);
  async function save(m: Model | null) {
    try {
      await api("model", m);
      enable(!!m);
      onChange(!!m);
      if (!m) set(blank);
      note(m ? "已启用，本次使用有效" : "已关闭并清除密钥");
    } catch (e: any) {
      note(e.message);
    }
  }
  return (
    <>
      <button
        className="row"
        disabled={busy}
        onClick={async () => {
          wait(true);
          report("");
          try {
            const r = await api("catalog");
            report(
              r.changed ? "已下载新目录，重新打开后生效" : "当前目录已是最新",
            );
          } catch {
            report("暂时无法更新，已保留本机目录");
          } finally {
            wait(false);
          }
        }}
      >
        {busy ? "正在检查…" : "检查目录更新"}
        <small>GitHub</small>
      </button>
      {status && <p role="status">{status}</p>}
      <details className="modelSettings">
        <summary>AI 增强 · {enabled ? "已启用" : "可选"}</summary>
        <p>
          默认使用本地搜索。启用后，智能改写、项目问答和新项目摘要会把相应内容发送到你选择的模型。配置仅在本次打开期间保留。
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(cfg);
          }}
          autoComplete="off"
        >
          <label>
            兼容 OpenAI 的接口地址
            <input
              type="url"
              placeholder="https://…/v1"
              value={cfg.url}
              required
              onChange={(e) => set({ ...cfg, url: e.target.value })}
            />
          </label>
          <label>
            模型名称
            <input
              value={cfg.name}
              required
              onChange={(e) => set({ ...cfg, name: e.target.value })}
            />
          </label>
          <label>
            API 密钥（如需）
            <input
              type="password"
              autoComplete="new-password"
              value={cfg.key}
              onChange={(e) => set({ ...cfg, key: e.target.value })}
            />
          </label>
          <div className="inline">
            <button className="primary">启用</button>
            {enabled && (
              <button type="button" className="get" onClick={() => save(null)}>
                关闭并清除
              </button>
            )}
          </div>
        </form>
        {message && <p role="status">{message}</p>}
      </details>
    </>
  );
}
