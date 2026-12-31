import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { cachedPublic, github } from "./connection";
import { repoPath } from "./local/github";
import type { AppInfo } from "./core";

// Treat repository Markdown as untrusted text, never as HTML or executable examples.
function excerpts(value: { content?: string; encoding?: string } | null) {
  if (!value?.content || value.encoding !== "base64") return [];
  const text = new TextDecoder().decode(
    Uint8Array.from(
      atob(value.content.replace(/\s/g, "").slice(0, 160000)),
      (c) => c.charCodeAt(0),
    ),
  );
  let score = 0,
    fence = "";
  const lines = new Map<string, number>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const marker = line.match(/^`{3,}|^~{3,}/)?.[0];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = "";
      continue;
    }
    if (fence || !line || /^    |^\t/.test(raw)) continue;
    if (/^#/.test(line)) {
      score =
        /功能|特性|用途|入门|使用方法|上手|features?|usage|quick start|getting started|what is/i.test(
          line,
        )
          ? 3
          : /赞助|贡献|许可|license|sponsor|contribut|credit|changelog|更新日志/i.test(
                line,
              )
            ? -1
            : 0;
      continue;
    }
    if (
      score < 0 ||
      /[<>|`]|!\[|^\$|^\[.+?\]:|^(?:sudo|curl|npm|pip|git|docker|wget|brew)\s/i.test(
        line,
      )
    )
      continue;
    const clean = line
      .replace(/^([-+*]|\d+\.)\s+/, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\*\*/g, "")
      .trim();
    if (
      clean.length < 8 ||
      clean.length > 260 ||
      /https?:|www\.|badge|copyright|shields\.io/i.test(clean)
    )
      continue;
    const points = score + (/[一-龥]/.test(clean) ? 5 : 0);
    if (!lines.has(clean)) lines.set(clean, points);
  }
  return [...lines]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([line]) => line);
}
export function Readme({ d }: { d: AppInfo }) {
  const path = repoPath(d.canonical || d.id) + "/readme";
  const [rows, set] = useState<string[]>([]),
    [busy, load] = useState(false),
    [hint, note] = useState("");
  useEffect(() => {
    let active = true;
    void cachedPublic(path)
      .then((item) => {
        if (active && item?.value) {
          const lines = excerpts(item.value);
          set((old) => (old.length ? old : lines));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [path]);
  async function read() {
    load(true);
    try {
      const lines = excerpts(await github(path, !!rows.length));
      if (lines.length) set(lines);
      note(lines.length ? "" : "未找到可摘录的说明，请查看上方项目原文。");
    } catch (e) {
      note(e instanceof Error ? e.message : "暂时无法读取说明。");
    } finally {
      load(false);
    }
  }
  return (
    <section className="projectIntro readmeExcerpts">
      <div className="timelineTitle">
        <h3>项目文档摘录</h3>
        <button disabled={busy} onClick={read}>
          <BookOpen size={16} />
          {busy ? "读取中" : rows.length ? "更新摘录" : "读取 GitHub 说明"}
        </button>
      </div>
      {rows.length ? (
        <ul className="useCases">
          {rows.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        !hint && <small>按需读取作者的 README，保留原文语言。</small>
      )}
      {hint && <small role="status">{hint}</small>}
    </section>
  );
}
