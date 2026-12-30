import { useEffect, useState } from "react";
import {
  state,
  verify,
  disconnect,
  policy,
  persistent,
  ready,
} from "./connection";
export function Connection() {
  const [, render] = useState(0),
    [busy, set] = useState(false),
    [msg, note] = useState("");
  useEffect(() => {
    const update = () => render((v) => v + 1);
    ready.then(update);
    window.addEventListener("connection", update);
    return () => window.removeEventListener("connection", update);
  }, []);
  async function run(action: () => Promise<void>) {
    set(true);
    note("");
    try {
      await action();
    } catch (e: any) {
      note(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <>
      <h2>GitHub 连接</h2>
      <section className="settingGroup">
        <details className="modelSettings">
          <summary>个人 Token · {state.login || state.status}</summary>
          <p>
            选填。只需公开仓库读取权限。
            {persistent
              ? "保存在此设备的加密存储中。"
              : "仅当前页面有效，刷新后需重填。"}
            凭据只发往 GitHub。
          </p>
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noreferrer"
          >
            创建个人 Token ↗
          </a>
          <p>
            设置名称和到期日，选择 Public
            repositories，不添加写权限。生成后复制到下方。
          </p>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem(
                "pat",
              ) as HTMLInputElement;
              const v = input.value;
              input.value = "";
              run(() => verify(v));
            }}
          >
            <label>
              个人访问令牌
              <input
                type="password"
                name="pat"
                autoComplete="new-password"
                placeholder="粘贴新令牌或留空复测"
              />
            </label>
            <div className="inline">
              <button disabled={busy} className="primary">
                {busy ? "正在验证…" : "测试并连接"}
              </button>
              <button
                disabled={busy}
                type="button"
                className="get"
                onClick={() => run(disconnect)}
              >
                移除授权
              </button>
            </div>
          </form>
          <p role="status">
            {msg || state.status} {state.hint}
          </p>
          {Object.entries(state.quota).map(([k, v]) => (
            <p key={k}>
              {k === "core"
                ? "常规接口"
                : k === "search"
                  ? "仓库搜索"
                  : "GraphQL"}{" "}
              · 剩余 {v.remaining} / {v.limit} ·{" "}
              {new Date(v.reset).toLocaleTimeString()} 重置
            </p>
          ))}
          <label>
            请求策略{" "}
            <select value={state.mode} onChange={(e) => policy(e.target.value)}>
              <option value="auto">智能缓存</option>
              <option value="save">节省配额</option>
              <option value="live">优先实时</option>
            </select>
          </label>
        </details>
      </section>
    </>
  );
}
