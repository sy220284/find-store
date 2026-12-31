export type AppInfo = {
  id: string;
  origin?: string;
  listed?: string;
  kind?: string;
  descriptionZh?: string;
  kindEvidence?: { field: "original" | "topics" | "desc"; term: string };
  facets?: string[];
  capabilities?: Record<string, string>;
  sourceChecked?: string;
  forks?: number;
  docsFetched?: number;
  fetched?: number;
  missingSince?: number;
  aliases?: string[];
  platformHints?: string[];
  canonical?: string;
  packages?: {
    name: string;
    size: number;
    browser_download_url: string;
    digest?: string;
    state: string;
  }[];
  screens?: string[];
  released?: string;
  unreviewed?: boolean;
  name: string;
  title: string;
  cat: string;
  desc: string;
  tags: string;
  level: number;
  platforms: string;
  url: string;
  stars?: number;
  rating?: number;
  votes?: number;
  version?: string;
  icon?: string;
  machine?: boolean;
  editor?: number;
  sourceURL?: string;
  shots?: string[];
  updated?: string;
  created?: string;
  repoUpdated?: string;
  nodeId?: string;
  summary?: string;
  license?: string;
  archived?: boolean;
  reason?: string[];
  limit?: string;
  debugOnly?: boolean;
  guide?: string;
  original?: string;
  minSdk?: number;
  growth?: number;
  monthly?: number;
  observed?: number;
  checked?: number;
};
export type Asset = {
  name: string;
  url: string;
  arch: string;
  bytes: number;
  compatible: boolean;
  digest: string;
};
export type Release = {
  tag?: string;
  date?: string;
  notes?: string;
  assets: Asset[];
};
export type Results = { items: AppInfo[]; total: number; intents?: string[] };
export type Review = { score: number; comment: string; stamp: number };
export const platforms: Record<string, string> = {
  A: "Android",
  W: "Windows",
  M: "macOS",
  L: "Linux",
  I: "iOS",
  B: "网页",
};
export const systems = (d: AppInfo) =>
  d.origin === "Obsidian"
    ? "需要 Obsidian"
    : [...d.platforms].map((x) => platforms[x]).join(" · ") || "平台待核实";
export const levels = [
  "网页即用",
  "简单安装",
  "需要配置",
  "需要部署",
  "专业使用",
];
export const host = "https://github.com/";
export const device = /Android/.test(navigator.userAgent)
  ? "A"
  : /iPhone|iPad/.test(navigator.userAgent)
    ? "I"
    : /Win/.test(navigator.platform)
      ? "W"
      : /Mac/.test(navigator.platform)
        ? "M"
        : "L";
export const fmt = (n: number) =>
  n >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n);
export const topics = [
  {
    name: "新电脑装机必备",
    sub: "从文件传输到桌面整理",
    ids: [
      "localsend/localsend",
      "microsoft/PowerToys",
      "videolan/vlc",
      "ShareX/ShareX",
      "keepassxreboot/keepassxc",
      "rustdesk/rustdesk",
    ],
  },
  {
    name: "把创作灵感写成小说",
    sub: "人物、大纲、章节和电子书",
    ids: [
      "olivierkes/manuskript",
      "laurent22/joplin",
      "logseq/logseq",
      "kovidgoyal/calibre",
      "koodo-reader/koodo-reader",
    ],
  },
  {
    name: "剪出你的第一支视频",
    sub: "录制、剪辑、配字幕再压缩",
    ids: [
      "obsproject/obs-studio",
      "mifi/lossless-cut",
      "KDE/kdenlive",
      "SubtitleEdit/subtitleedit",
      "HandBrake/HandBrake",
    ],
  },
  {
    name: "打开网页就能用",
    sub: "免安装，随手打开的工具箱",
    ids: [
      "schlagmichdoch/PairDrop",
      "GoogleChromeLabs/squoosh",
      "excalidraw/excalidraw",
      "jgraph/drawio",
      "lichess-org/lila",
    ],
  },
  {
    name: "让 AI 跑在电脑上",
    sub: "模型、绘画与图像增强",
    ids: [
      "ollama/ollama",
      "CherryHQ/cherry-studio",
      "Comfy-Org/ComfyUI",
      "Upscayl/upscayl",
    ],
  },
  {
    name: "安卓手机实用精选",
    sub: "相册、学习、密码与互传",
    ids: [
      "FossifyOrg/Gallery",
      "ankidroid/Anki-Android",
      "bitwarden/clients",
      "localsend/localsend",
      "TeamNewPipe/NewPipe",
    ],
  },
];
export const ranks: Record<string, string> = {
  popular: "人气榜",
  fresh: "最近更新",
  new: "新上架",
  hidden: "小众宝藏",
  easy: "容易上手",
  rated: __LOCAL__ ? "我的评分" : "用户好评",
  growing: "周增长",
  monthly: "月增长",
  released: "最近发布",
};
export async function api<T = any>(route: string, body?: unknown): Promise<T> {
  if (__LOCAL__) return (await import("./local/api")).localApi(route, body);
  const { direct } = await import("./publicApi");
  return direct(route, body, () => server(route, body));
}
async function server(route: string, body?: unknown) {
  const res = await fetch(
    "/api/" + route,
    body === undefined
      ? {}
      : body instanceof FormData
        ? { method: "POST", body }
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          },
  );
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw Error(
      typeof d.detail === "string" ? d.detail : "请求失败，请检查网络后重试",
    );
  }
  return res.json();
}
export function read<T>(key: string, initial: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? initial;
  } catch {
    return initial;
  }
}
export const write = (key: string, v: unknown) =>
  localStorage.setItem(key, JSON.stringify(v));
export function download(a: Asset) {
  const w = window as any;
  if (
    a.digest &&
    a.compatible &&
    /FindAndroid/.test(navigator.userAgent) &&
    a.name.toLowerCase().endsWith(".apk")
  )
    location.href =
      "findstore://download?url=" +
      encodeURIComponent(a.url) +
      "&digest=" +
      encodeURIComponent(a.digest);
  else if (
    a.digest &&
    a.compatible &&
    w.chrome?.webview &&
    /\.(msi|exe)$/i.test(a.name)
  )
    w.chrome.webview.postMessage({ url: a.url, digest: a.digest });
  else window.open(a.url, "_blank", "noopener,noreferrer");
}
export function cpu() {
  const n = navigator.userAgent;
  if (/FindWindows\/\S+ Arm64/i.test(n)) return "arm64";
  if (/FindAndroid\/\S+ armeabi-v7a/i.test(n)) return "arm";
  if (/FindAndroid\/\S+ x86$/i.test(n)) return "x86";
  return /arm64|aarch64/i.test(n)
    ? "arm64"
    : /x86_64|Win64|x64|amd64/i.test(n)
      ? "x64"
      : "";
}
