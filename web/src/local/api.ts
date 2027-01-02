import type { AppInfo, Review } from "../core";
import { readCatalog, timed, storage, updateCatalog } from "./catalog";
import { Search } from "./search";
import {
  ask,
  complete,
  configure,
  getModel,
  recognize,
  Model,
} from "./assistant";
import { github, metadata, releases, repoPath } from "./github";

const extras = new Map<string, AppInfo>();
const reviews = new Map<string, Review>();
async function open() {
  const [{ vectors, apps }, rules, imported, notes] = await Promise.all([
    readCatalog(),
    timed("/rules.json").then((r) => r.json()),
    storage<AppInfo[]>("imports").catch(() => []),
    storage<[string, Review][]>("reviews").catch(() => []),
  ]);
  for (const d of apps)
    for (const old of d.aliases || []) rules.aliases[old.toLowerCase()] = d.id;
  const db = new Search(rules, vectors);
  for (const d of apps) db.put(d);
  for (const d of imported || []) {
    const k = db.key(d.id),
      prev = db.docs.get(k);
    if (
      d.url !== "https://github.com/" + d.id ||
      d.sourceURL ||
      d.icon ||
      d.shots
    )
      continue;
    extras.set(k, d);
    if (!prev) db.put(d);
    else if (
      (!prev.nodeId || d.nodeId === prev.nodeId) &&
      (d.observed || 0) >
        Math.max(prev.observed || 0, prev.checked || 0, prev.fetched || 0)
    )
      db.put({
        ...prev,
        stars: d.stars,
        updated: d.updated,
        created: d.created || prev.created,
        repoUpdated: d.repoUpdated || prev.repoUpdated,
        observed: d.observed,
        archived: d.archived,
      });
  }
  if (imported && imported.length !== extras.size)
    await storage("imports", [...extras.values()]);
  for (const [k, r] of notes || []) {
    reviews.set(db.key(k), r);
    const d = db.docs.get(db.key(k));
    if (d) {
      d.rating = r.score;
      d.votes = 1;
    }
  }
  // No background service. A foreground launch can check once a day, without blocking search.
  if (
    localStorage.getItem("autoCatalog") !== "false" &&
    navigator.onLine &&
    Date.now() - Number(localStorage.getItem("catalogCheck")) > 86400000
  )
    setTimeout(() => {
      if (localStorage.getItem("autoCatalog") !== "false")
        updateCatalog().catch(() => {});
    }, 2500);
  return db;
}
let ready: Promise<Search> | undefined;
export async function localApi(route: string, body?: unknown): Promise<any> {
  const [path, query] = route.split("?"),
    p = new URLSearchParams(query),
    get = (k: string) => p.get(k) || "";
  const db = await (ready ??= open());
  const id = get("id"),
    q = get("q"),
    k = db.key(id),
    d = db.docs.get(k);
  async function add(items: AppInfo[]) {
    for (const a of items) {
      db.put(a);
      extras.set(db.key(a.id), a);
    }
    await storage("imports", [...extras.values()]);
    return items;
  }
  switch (path) {
    case "config": {
      const categories: Record<string, number> = Object.fromEntries(
        db.rules.cats.map((c) => [c, 0]),
      );
      for (const a of db.docs.values()) categories[a.cat]++;
      return {
        categories,
        aliases: db.rules.aliases,
        facets: db.rules.tasks.map(([name]) => name),
        count: db.docs.size,
        ai: !!getModel(),
      };
    }
    case "me":
      return { enabled: false, name: "" };
    case "catalog":
      return { changed: await updateCatalog() };
    case "model":
      if (body !== undefined)
        configure((body || undefined) as Model | undefined);
      return getModel();
    case "versions": {
      const result: Record<string, [string, number | undefined]> = {};
      for (const id of body as string[]) {
        const row = db.docs.get(db.key(id));
        if (row?.version && !row.missingSince)
          result[id.toLowerCase()] = [row.version, row.fetched];
      }
      return result;
    }
    case "batch":
      return (body as string[])
        .map((id) => db.docs.get(db.key(id)))
        .filter(Boolean);
    case "search":
      return db.find(p);
    case "detail":
      if (!d) throw Error("本机尚未收录");
      return {
        app: d,
        related: db.related(d),
        reviews: reviews.has(k) ? [reviews.get(k)] : [],
      };
    case "ask":
      if (!d) throw Error("本机尚未收录");
      return { text: await ask(d, q) };
    case "expand":
      return {
        q: (
          await complete(
            "把需求改写为适合搜索软件的一个中文短语，只返回短语。" + q,
          )
        ).slice(0, 60),
      };
    case "image":
      return recognize(
        (body as FormData).get("file") as File,
        db.docs.values(),
      );
    case "reviews": {
      const { id, score, comment } = body as {
        id: string;
        score: number;
        comment: string;
      };
      const key = db.key(id),
        a = db.docs.get(key);
      if (!a || score < 1 || score > 5) throw Error("请检查评分");
      const next = new Map(reviews).set(key, {
        score,
        comment,
        stamp: Date.now(),
      });
      await storage("reviews", [...next]);
      reviews.set(key, next.get(key)!);
      a.rating = score;
      a.votes = 1;
      return {};
    }
    case "releases":
      if(d?.missingSince) return {assets:[]};
      if(d?.nodeId) {const meta=await github(repoPath(d.canonical||d.id),true);if(!meta || meta.node_id!==d.nodeId) throw Error("仓库身份变化，请核实来源");}
      return releases(d?.canonical || d?.id || id, get("platform"), get("cpu"));
    case "remote": {
      const data = await github(
        "/search/repositories?per_page=15&q=" +
          encodeURIComponent(q + " archived:false fork:false is:public"),
      );
      return add(
        (data?.items || [])
          .filter((r: any) => !r.private)
          .map((r: any) => metadata(db, r)),
      );
    }
    case "import": {
      const r = await github(repoPath(id));
      if (!r) throw Error("没有找到该公开仓库");
      const a = metadata(db, r);
      if (getModel() && !a.editor) {
        const summary = await complete(
          "给出中文功能标题和一句话用途，分两行输出。",
          a.name + "\n" + a.desc + "\n" + a.tags,
        ).catch(() => "");
        const [title, desc] = summary.split("\n").filter(Boolean);
        if (title && desc) {
          a.title = title.slice(0, 45);
          a.original = a.desc;
          a.desc = desc.slice(0, 260);
          a.machine = true;
        }
      }
      await add([a]);
      return a;
    }
  }
  if (path.startsWith("stars/")) {
    const user = decodeURIComponent(path.slice(6));
    if (!/^[a-z0-9-]{1,39}$/i.test(user)) throw Error("请核对 GitHub 用户名");
    const data = await github(
      "/users/" + user + "/starred?per_page=100&page=" + Number(get("page")),
    );
    if (!data) throw Error("找不到该用户");
    const items = await add(
      data.filter((r: any) => !r.private).map((r: any) => metadata(db, r)),
    );
    return { ids: items.map((a) => a.id), more: data.length === 100 };
  }
  throw Error("本机模式不支持此操作");
}
