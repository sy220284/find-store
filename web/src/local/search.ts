import type { AppInfo } from "../core";
import type { Rules, Vectors } from "./catalog";

function terms(text: string, semantic = false) {
  const t = new Set<string>(
    text.match(semantic ? /[a-z0-9]{2,}/g : /[a-z0-9+#.]+/g),
  );
  for (const word of text.match(/[一-鿿]+/g) || []) {
    if (word.length === 1 && !semantic) t.add(word);
    for (let i = 1; i < word.length; i++) {
      t.add(word.slice(i - 1, i + 1));
      if (semantic && i > 1) t.add(word.slice(i - 2, i + 1));
    }
  }
  return [...t];
}
function similar(a: string, b: string) {
  if (a.length < 4 || a.length > 50 || Math.abs(a.length - b.length) > 2)
    return false;
  const costs = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    let old = costs[0]++;
    for (let j = 1; j <= b.length; j++) {
      const prev = costs[j];
      costs[j] = Math.min(
        1 + prev,
        1 + costs[j - 1],
        old + Number(a[i] !== b[j - 1]),
      );
      old = prev;
    }
  }
  return costs[b.length] <= Math.min(2, Math.floor(a.length / 4));
}
const compare = (
  a: [number | string, string, string[]],
  b: [number | string, string, string[]],
) => (a[0] === b[0] ? (a[1] > b[1] ? -1 : 1) : a[0] > b[0] ? -1 : 1);

export class Search {
  docs = new Map<string, AppInfo>();
  private texts = new Map<string, string>();
  private pos = new Map<string, number>();
  private vocab = new Map<string, number>();
  private groups: [string, RegExp][];
  constructor(
    public rules: Rules,
    private vectors: Vectors,
  ) {
    vectors.ids.forEach((k, i) => this.pos.set(k, i));
    vectors.words.forEach((k, i) => this.vocab.set(k, i));
    this.groups = rules.groups.map(([k, v]) => [k, new RegExp(v)]);
  }
  key(id: string) {
    return (this.rules.aliases[id.toLowerCase()] || id).toLowerCase();
  }
  put(d: AppInfo & { topics?: string; ghdesc?: string }) {
    const k = this.key(d.id);
    this.docs.set(k, d);
    this.texts.set(
      k,
      [
        d.name,
        d.title,
        d.desc,
        d.original,
        d.tags,
        d.topics,
        d.id,
        d.cat,
        d.ghdesc,
      ]
        .join(" ")
        .toLowerCase(),
    );
  }
  nearest(q: string, repo = "", limit = 70) {
    const { docs, projection, ids } = this.vectors;
    const p = this.pos.get(repo);
    const v = new Float32Array(96);
    if (p !== undefined) v.set(docs.subarray(p * 96, p * 96 + 96));
    else
      for (const term of terms(q, true)) {
        const i = this.vocab.get(term);
        if (i === undefined) continue;
        for (let j = 0; j < 96; j++) v[j] += projection[i * 96 + j];
      }
    const norm = Math.hypot(...v) * 127;
    if (norm < 1e-6) return new Map<string, number>();
    const scores: [string, number][] = [];
    for (let i = 0; i < ids.length; i++) {
      if (ids[i] === repo) continue;
      let sum = 0;
      for (let j = 0; j < 96; j++) sum += docs[i * 96 + j] * v[j];
      if (sum / norm >= 0.52) scores.push([ids[i], sum / norm]);
    }
    return new Map(scores.sort((a, b) => b[1] - a[1]).slice(0, limit + 1));
  }
  related(d: AppInfo) {
    const key = this.key(d.id),
      near = this.nearest(this.texts.get(key)!, key, 150);
    const words = terms(
      [d.title, d.tags, d.desc].join(" ").toLowerCase(),
    ).filter(
      (x) =>
        ![
          "免费",
          "离线",
          "中文",
          "无账",
          "账号",
          "工具",
          "应用",
          "使用",
          "浏览",
          "览器",
          "直接",
          "网页",
          "打开",
          "可以",
          "支持",
          "一个",
          "其他",
          "管理",
          "访问",
          "更多",
        ].includes(x),
    );
    const out: [number, AppInfo][] = [];
    for (const [k, a] of this.docs) {
      if (k === key || a.unreviewed || a.archived || a.name === d.name)
        continue;
      const same = a.cat === d.cat,
        sim = near.get(k) || 0;
      if (!same && !sim) continue;
      const overlap = words.filter((w) =>
        this.texts.get(k)!.includes(w),
      ).length;
      if ((!same && overlap < 2) || (!overlap && sim < 0.8)) continue;
      out.push([
        Math.min(overlap, 6) * 3 +
          sim * 8 +
          Number(same) * 3 +
          (4 - a.level) +
          (a.editor ? 3 : 0),
        a,
      ]);
    }
    return out
      .sort((a, b) => b[0] - a[0])
      .slice(0, 4)
      .map((x) => x[1]);
  }
  find(params: URLSearchParams) {
    const get = (key: string) => params.get(key) || "";
    const negatives: string[] = [];
    const rules=this.rules.queryEvidence;
    const q = get("q").trim().toLowerCase().slice(0, 180).replace(new RegExp(rules?.negated || "(?!)","g"), (_m, term) => {negatives.push(term); return " ";}).trim(),
      cat = get("cat"),
      order = get("order"),
      simple = get("simple") === "true",
      prefs = get("prefs").split(",");
    if(negatives.includes("免费")) return {items:[],total:0,intents:[]};
    const supported = (text:string, which:"free"|"offline") => {
      if (!rules) return which === "free" ? /免费|无偿|\bfree\b/.test(text) : /离线|offline/.test(text);
      const reject=new RegExp(rules[which+"Reject"],"g");
      return which === "free" ? new RegExp(rules.free).test(text.replace(reject,"")) && !/非免费|付费才能|not free/.test(text) : new RegExp(rules.offline).test(text) && !reject.test(text);
    };
    const strict = get("strict").split(","),
      exclude = get("exclude").toLowerCase();
    const source = get("origin"),
      plugins = source || cat === "插件扩展" || /obsidian|插件/.test(q);
    const want = new Set(
      Object.entries(this.rules.modes)
        .filter(([, pattern]) => new RegExp(pattern).test(q))
        .map(([k]) => k),
    );
    if (
      /(电脑|windows).*(控制|操作|演示).*安卓|安卓.*镜像.*电脑|操?控(制)?安卓|安卓.*投(给|到)电脑|数据线.*安卓|安卓.*电脑.*投屏/.test(
        q,
      )
    )
      want.delete("A");
    if (get("platform")) want.add(get("platform"));
    const intents = [
      ...new Set(
        this.groups
          .filter(([, pattern]) => pattern.test(q.replace(/\s+/g, "")))
          .map(([k]) => k),
      ),
    ];
    const tasks = this.rules.tasks
      .filter(([, pat]) => new RegExp(pat).test(q))
      .map(([name]) => name);
    intents.push(...tasks);
    const requested = (this.rules.vocabulary || []).filter((label) =>
      q.includes(label.toLowerCase()),
    );
    const mobile = /手机上|在手机|手机端|手机版|用手机|手机写/.test(q) &&
      !/电脑|投屏|摄像头|互传|传输|桌面/.test(q);
    const desktop =
      /电脑上|电脑里|电脑中|桌面端|电脑版/.test(q) &&
      !/手机|安卓|投屏|传输|互传/.test(q);
    const core = intents.filter((t) => !["离线", "免费", "无账号"].includes(t));
    const tokens = terms(q),
      ascii = /^[\x00-\x7f]+$/.test(q);
    const near = q ? this.nearest(q) : new Map<string, number>();
    const hits: [number | string, string, string[]][] = [];
    for (const [k, d] of this.docs) {
      if (get("kind") && get("kind") !== d.kind) continue;
      if (get("facet") && !d.facets?.includes(get("facet"))) continue;
      if (source && d.origin !== source) continue;
      if (d.unreviewed && !plugins && q !== k && q !== d.name.toLowerCase())
        continue;
      if ((cat && cat !== d.cat) || (simple && (d.level > 1 || d.archived || d.missingSince)))
        continue;
      if (
        !(d.platforms.includes("B") && d.level === 0) &&
        [...want].some((x) => !d.platforms.includes(x))
      )
        continue;
      const text = this.texts.get(k)!;
      if (
        exclude &&
        [k, d.name.toLowerCase(), d.title.toLowerCase()].includes(exclude)
      )
        continue;
      if (
        (strict.includes("web") && d.level !== 0) ||
        (strict.includes("guide") && !d.guide) ||
        (strict.includes("free") && !supported(text,"free")) ||
        (strict.includes("offline") && !supported(text,"offline"))
      )
        continue;
      if (
        (intents.includes("离线") && !supported(text,"offline")) ||
        (intents.includes("无账号") && !text.includes("无账号")) ||
        (intents.includes("免费") && !supported(text,"free")) ||
        (desktop && d.platforms && !/[WMLB]/.test(d.platforms))
      )
        continue;
      const name = d.name.toLowerCase(),
        title = d.title.toLowerCase(),
        contains = !!q && text.includes(q);
      const exact = q && [k, name, title, k.split("/")[1]].includes(q);
      if (!exact && q && d.missingSince) continue;
      if (!exact && tasks.some((t) => !d.facets?.includes(t))) continue;
      if (mobile && d.platforms && !/[AIB]/.test(d.platforms))
        continue;
      const pending: string[] = [];
      if (mobile && !d.platforms) pending.push("手机支持待核实");
      if (tasks.includes("小说写作")) {
        for (const term of [q.includes("人物关系") ? "人物关系" : "人物", "大纲", "伏笔"])
          if (q.includes(term) && !text.includes(term)) pending.push(term+"待核实");
      }
      if (q.includes("中文") && /不支持中文|仅英文/.test(text)) continue;
      if (q.includes("中文") && !text.includes("中文")) {
        if (!tasks.length) continue;
        pending.push("中文界面待核实");
      }
      if (desktop && !d.platforms) pending.push("电脑支持待核实");
      const matches = intents.filter(
        (x) => text.includes(x) || tasks.includes(x),
      );
      const word = tokens.reduce((n, t) => n + Number(text.includes(t)), 0);
      const sim = near.get(k) || 0;
      if (q && !core.length && !exact && tokens.length > 1 && word === 1 && !contains && sim < .80 && !(d.editor != null && tokens.some(t=>(d.title+" "+d.tags+" "+d.name).toLowerCase().includes(t)) && !/[a-z0-9]{8,}/.test(q))) continue;
      if (
        q &&
        !exact &&
        !contains &&
        !word &&
        !matches.length &&
        sim < 0.8 &&
        !(ascii && similar(q, name))
      )
        continue;
      const main = core.some((x) => matches.includes(x));
      if (
        core.length &&
        !main &&
        !exact &&
        (!contains || (ascii && q.length < 3)) &&
        word < Math.max(3, tokens.length * 0.7)
      )
        continue;
      let w = exact
        ? 1000
        : !core.length && tokens.length > 1 && word === 1 && !contains
          ? -12
          : 0;
      if (sim) {
        w += sim * (word ? 12 : 5);
        if (!word && !matches.length) matches.push("语义相近");
      }
      if (contains && (!ascii || q.length > 2)) w += 30;
      if (q.length >= 3 && name.includes(q)) w += 150;
      if (q && title.includes(q)) w += 12;
      if (
        main &&
        d.editor &&
        core.includes("视频剪辑") &&
        !matches.includes("视频剪辑")
      )
        w -= 50;
      if (tokens.length > 1) w += (12 * word) / tokens.length;
      if (!q && d.editor) w += Math.max(0, 16 - d.editor * 0.85);
      if (ascii && q.length > 3 && !contains && !matches.length && !word)
        w += 55;
      w += Math.min(12, word * 2) + matches.length * 23;
      if (core.length && !main) w -= 16;
      if (d.editor != null)
        w +=
          (main ? 41 : 0) +
          (!q || matches.length || contains ? 12 : 1) -
          d.editor / 100;
      w +=
        4 -
        d.level +
        Math.min(4, Math.log10(1 + (d.stars || 0))) +
        (d.rating || 0);
      if (d.origin === "Obsidian" && !plugins && !exact) w -= 30;
      if (d.guide) w += 1;
      if (d.shots?.length) w += 0.5;
      if (d.archived) w -= 45;
      if (!q && prefs.includes(d.cat)) w += 15;
      const capabilities = requested.filter((label) => d.capabilities?.[label]);
      w += capabilities.length * 16;
      if (tasks.length && d.sourceChecked && !d.archived) w += 48;
      if (tasks.some(task => d.title.includes(task.slice(0, 2)))) w += 18;
      if (d.debugOnly) w -= 60;
      if (q.includes("导出") && text.includes("导出")) {
        w += 12;
        matches.push("导出");
      }
      matches.push(...capabilities);
      let score: number | string | undefined | null = w;
      switch (order) {
        case "quality": {
          const match =
            !q || exact
              ? 1
              : Math.min(
                  1,
                  word / Math.max(1, tokens.length) + 0.55 * Number(main),
                );
          const age =
            (d.observed || d.fetched || d.checked) && d.updated
              ? Math.floor(Date.now() / 86400000) -
                Date.parse(d.updated.slice(0, 10)) / 86400000
              : NaN;
          const maintenance = Number.isFinite(age)
            ? 15 * Math.max(0, Math.min(1, 1 - age / 1095))
            : 7.5;
          const community =
            d.stars == null ? 5 : Math.min(10, 2 * Math.log10(1 + d.stars));
          const feedback =
            d.votes && d.rating
              ? 7.5 + (d.rating - 3) * 3.75 * Math.min(d.votes / 10, 1)
              : 7.5;
          const docs = (d.guide ? 6 : 0) + (d.tags.includes("中文") ? 4 : 0);
          score = d.archived
            ? -1
            : 30 * match +
              5 * (4 - d.level) +
              maintenance +
              feedback +
              community +
              docs;
          break;
        }
        case "new":
          score = d.listed || d.created;
          break;
        case "fresh":
          score = d.updated;
          break;
        case "popular":
          score = d.stars;
          break;
        case "released":
          score = d.released || null;
          break;
        case "monthly":
          score = d.monthly;
          break;
        case "growing":
          score = d.growth;
          break;
        case "rated":
          score = d.rating;
          break;
        case "hidden":
          if (!d.stars || d.stars >= 3000) continue;
          break;
        case "easy":
          score = (4 - d.level) * 100 + w;
          break;
        case "random": {
          let h = 0;
          for (const c of prefs.join() + k)
            h = (Math.imul(31, h) + c.charCodeAt(0)) | 0;
          score = h;
          break;
        }
      }
      if (
        score == null ||
        (!score && ["new", "fresh", "popular"].includes(order))
      )
        continue;
      if (d.platformHints?.some((p) => want.has(p)))
        matches.unshift("平台待核实");
      if (strict.includes("guide")) matches.push("有教程");
      if (strict.includes("web")) matches.push("网页即用");
      hits.push([score, k, [...new Set([...pending, ...matches])]]);
    }
    hits.sort(compare);
    if (q && (!order || order === "quality")) {
      const tier = (row: (typeof hits)[number]) =>
        Number(row[2].some((m) => m.endsWith("待核实")));
      hits.sort((a, b) => tier(a) - tier(b));
    }
    const start = Number(get("offset"));
    return {
      total: hits.length,
      intents,
      items: hits
        .slice(start, start + (Number(get("limit")) || 24))
        .map(([, k, reason]) => ({ ...this.docs.get(k)!, reason })),
    };
  }
}
