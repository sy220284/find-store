import { useEffect, useState } from "react";
import { read } from "./core";

const bridge =
  location.origin === "https://app.findstore.invalid"
    ? (window as any).chrome?.webview
    : null;
export function useTransfers(active: boolean) {
  const [jobs, update] = useState<Record<string, string>>({});
  useEffect(() => {
    if (active && bridge) {
      const receive = (e: MessageEvent) => {
        if (e.data?.transfers) update(e.data.transfers);
      };
      bridge.addEventListener("message", receive);
      bridge.postMessage({ transfer: "list" });
      return () => bridge.removeEventListener("message", receive);
    }
    if (
      !active ||
      location.origin !== "https://appassets.androidplatform.net" ||
      !/FindAndroid/.test(navigator.userAgent)
    )
      return;
    function sync() {
      if (document.hidden) return;
      try {
        update(JSON.parse(prompt("FindStore:tasks", "") || "{}"));
      } catch {
        /* old shell */
      }
    }
    sync();
    const timer = setInterval(sync, 1500);
    return () => clearInterval(timer);
  }, [active]);
  return jobs;
}
export function Transfer({
  id,
  taskKey,
  jobs,
  updateJob=false,
}: {
  id: string;
  taskKey?: string;
  jobs: Record<string, string>;
  updateJob?: boolean;
}) {
  const key = taskKey ?? read<Record<string, string>>("jobKeys", {})[id];
  if (!/^[a-f0-9]{64}$/.test(key) || !jobs[key]) return null;
  const label = jobs[key];
  const button = (action: string, text: string) => (
    <button
      className="get"
      onClick={() => {
        if (bridge) bridge.postMessage({ transfer: action, key });
        else
          location.href = "findstore://task?key=" + key + "&action=" + action;
      }}
    >
      {text}
    </button>
  );
  const installable = /^(待安装|安装已取消|安装失败)$/.test(label);
  return (
    <div className="transfer">
      <small>{updateJob && bridge && installable ? "更新包已就绪" : label}</small>
      {installable
        ? button("install", updateJob && bridge ? "显示更新包" : "安装")
        : /正在安装|安装验证失败/.test(label)
          ? null
          : /下载中|排队|等待/.test(label)
          ? button("pause", "暂停")
          : /已暂停|失败|已取消/.test(label)
            ? button("resume", label === "已暂停" ? "继续" : "重新下载")
            : null}
      {!/正在校验|正在安装|已取消|安装完成/.test(label) &&
        button(
          "cancel",
          installable || label.includes("结果待确认") || label.includes("可清理") ? "清理" : "取消",
        )}
    </div>
  );
}
