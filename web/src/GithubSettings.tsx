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
              : "默认仅当前页面有效，可选用本机密码加密保存。"}
            凭据只发往 GitHub。
          </p>
          {state.login && (
            <div className="ghAccount">
              {state.avatar && (
                <img
                  src={state.avatar}
                  alt=""
                  width={36}
                  height={36}
                  referrerPolicy="no-referrer"
                />
              )}
              <strong>@{state.login}</strong>
            </div>
          )}
          <a
            href="https://github.com/settings/personal-access-tokens/new"
            target="_blank"
            rel="noreferrer"
          >
            创建个人 Token ↗
          </a>
          <ol className="ghSteps">
            <li>填写令牌名称和到期日。</li>
            <li>选择 Public repositories（公开仓库），保留只读权限。</li>
            <li>点击 Generate token，复制到下方并测试连接。</li>
          </ol>
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem(
                "pat",
              ) as HTMLInputElement;
              const v = input.value;
              input.value = "";
              const password = e.currentTarget.elements.namedItem(
                "unlock",
              ) as HTMLInputElement | null;
              const secret = password?.value || "";
              if (password) password.value = "";
              run(() => verify(v, secret));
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
            {!persistent && (
              <label>
                本机解锁密码{state.locked ? " · 已保存加密授权" : "（选填）"}
                <input
                  type="password"
                  name="unlock"
                  autoComplete="new-password"
                  placeholder={
                    state.locked
                      ? "留空令牌并输入密码解锁"
                      : "至少 12 个字符，留空仅本次使用"
                  }
                />
                {state.locked && (
                  <small>输入新令牌时若不填密码，会移除之前的加密副本。</small>
                )}
              </label>
            )}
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
              <progress
                aria-label={k + " 已用额度"}
                value={Math.max(0, v.limit - v.remaining)}
                max={v.limit}
              />
              已用 {((1 - v.remaining / v.limit) * 100).toFixed(1)}%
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
