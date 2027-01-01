import type { AppInfo } from "../core";

type Hashes = Record<string, string>;
type Pack = {
  base: string;
  hashes: Hashes;
  files: Record<string, ArrayBuffer>;
};
export type Rules = {
  cats: string[];
  vocabulary?: string[];
  categories: string[];
  priority: number[];
  tasks: [string, string, string][];
  groups: [string, string][];
  modes: Record<string, string>;
  aliases: Record<string, string>;
};
const source =
  "https://raw.githubusercontent.com/sy220284/find-store/catalog-v1/";
const names = [
  ...Array.from({ length: 32 }, (_, i) => i + ".bin"),
  "vectors.bin",
];
const decoder = new TextDecoder();
let store: Promise<IDBDatabase> | undefined;

export async function storage<T>(
  key: string,
  value?: T,
): Promise<T | undefined> {
  const db = await (store ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("find-store", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("data");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
        "data",
        value === undefined ? "readonly" : "readwrite",
      ),
      data = tx.objectStore("data");
    const op = value === undefined ? data.get(key) : data.put(value, key);
    tx.oncomplete = () => resolve(value === undefined ? op.result : value);
    tx.onabort = () => reject(tx.error);
  });
}
export const valid = (id: string) =>
  /^[a-z0-9][\w.-]{0,99}\/(?!\.{1,2}$)[\w.-]{1,100}$/i.test(id);
function check(d: AppInfo) {
  if (
    !valid(d.id) ||
    (d.canonical !== undefined && !valid(d.canonical)) ||
    [
      d.created,
      d.updated,
      d.repoUpdated,
      d.released,
      d.summary,
      d.descriptionZh,
      d.nodeId,
      d.original,
      d.version,
    ].some((x) => x != null && typeof x !== "string") ||
    d.url !== "https://github.com/" + d.id ||
    ![d.title, d.name, d.desc, d.platforms, d.cat, d.tags].every(
      (x) => typeof x === "string",
    ) ||
    (d.kindEvidence !== undefined &&
      (!d.kindEvidence ||
        !["original", "topics", "desc"].includes(d.kindEvidence.field) ||
        typeof d.kindEvidence.term !== "string" ||
        d.kindEvidence.term.length > 80)) ||
    (d.capabilities !== undefined &&
      (!d.capabilities ||
        typeof d.capabilities !== "object" ||
        Object.keys(d.capabilities).length > 150 ||
        Object.values(d.capabilities).some(
          (v) =>
            ![
              "summary",
              "tags",
              "title",
              "desc",
              "original",
              "topics",
            ].includes(v),
        ))) ||
    (d.aliases !== undefined &&
      (!Array.isArray(d.aliases) || !d.aliases.every(valid))) ||
    (d.packages !== undefined &&
      (!Array.isArray(d.packages) ||
        d.packages.length > 16 ||
        !d.packages.every(
          (a) =>
            typeof a?.name === "string" &&
            typeof a.browser_download_url === "string" &&
            Number.isSafeInteger(a.size) &&
            a.size > 0,
        ))) ||
    [d.facets, d.screens, d.platformHints].some(
      (values) =>
        values !== undefined &&
        (!Array.isArray(values) ||
          !values.every((value) => typeof value === "string")),
    ) ||
    !Number.isInteger(d.level) ||
    d.level < 0 ||
    d.level > 4 ||
    d.sourceURL ||
    d.icon ||
    d.shots
  )
    throw Error("目录条目有误");
}
async function manifest(root: string) {
  const r = await timed(root + "manifest.json");
  const { schema, hashes } = await r.json();
  if (schema !== 1 || !names.every((k) => /^[a-f0-9]{64}$/.test(hashes[k])))
    throw Error("目录格式不兼容");
  return hashes as Hashes;
}
export async function timed(
  url: string,
  options: RequestInit = {},
  ms = 15000,
) {
  const signal = new AbortController(),
    t = setTimeout(() => signal.abort(), ms);
  try {
    const r = await fetch(url, {
      cache: "no-store",
      credentials: "omit",
      ...options,
      signal: signal.signal,
    });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r;
  } finally {
    clearTimeout(t);
  }
}
async function inflate(data: ArrayBuffer) {
  const stream = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const reader = stream.getReader(),
    parts: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((total += value.length) > 10_000_000) {
      await reader.cancel();
      throw Error("目录文件过大");
    }
    parts.push(value);
  }
  return new Blob(parts).arrayBuffer();
}
export type Vectors = {
  ids: string[];
  words: string[];
  docs: Int8Array;
  projection: Float32Array;
};
function decode(name: string, data: ArrayBuffer) {
  if (name !== "vectors.bin") {
    const list: AppInfo[] = JSON.parse(decoder.decode(data));
    list.forEach((d: AppInfo & { categoryV2?: string }) => {
      if (d.categoryV2) d.cat = d.categoryV2;
      check(d);
    });
    return list;
  }
  const size = new DataView(data).getUint32(0, true);
  const [ids, words]: [string[], string[]] = JSON.parse(
    decoder.decode(new Uint8Array(data, 4, size)),
  );
  const docs = new Int8Array(data, 4 + size, ids.length * 96),
    projection = new Float32Array(data, 4 + size + docs.length);
  if (projection.length !== words.length * 96 || !ids.every(valid))
    throw Error("索引文件有误");
  return { ids, words, docs, projection };
}
const local = "/catalog/";
let current: Pack, base: Hashes;
export async function readCatalog() {
  base = await manifest(local);
  const key = JSON.stringify(base);
  const cached = await storage<Pack>("pack").catch(() => undefined);
  const shipped = { base: key, files: {}, hashes: base };
  async function open(pack: Pack) {
    const parts = await Promise.all(
      names.map(async (name) => {
        const raw =
          pack.files[name] ?? (await (await timed(local + name)).arrayBuffer());
        return decode(name, await inflate(raw));
      }),
    );
    const vectors = parts.pop() as Vectors;
    const apps = (parts as AppInfo[][]).flat();
    if (
      apps.length < 41000 ||
      new Set(apps.map((d) => d.id.toLowerCase())).size !== apps.length
    )
      throw Error("目录规模异常或存在重复项目");
    current = pack;
    return { vectors, apps };
  }
  if (cached?.base === key)
    try {
      return await open(cached);
    } catch {
      /* Fall back to the bundled snapshot. */
    }
  if (cached) await storage("pack", null).catch(() => {});
  return open(shipped);
}
let pending: Promise<number> | undefined;
export function updateCatalog() {
  return (pending ??= update().finally(() => (pending = undefined)));
}
async function update() {
  const hashes = await manifest(source);
  const next: Pack = { base: current.base, files: {}, hashes };
  let changed = 0;
  // An interrupted update never replaces the last working snapshot.
  for (const name of names) {
    const hash = hashes[name];
    if (hash !== current.hashes[name]) changed++;
    if (hash === base[name]) continue;
    if (hash === current.hashes[name]) {
      next.files[name] = current.files[name];
      continue;
    }
    const data = await (
      await timed(source + name + "?v=" + hash)
    ).arrayBuffer();
    const sum = await crypto.subtle.digest("SHA-256", data);
    if (
      Array.from(new Uint8Array(sum), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("") !== hash
    )
      throw Error("目录校验失败");
    decode(name, await inflate(data));
    next.files[name] = data;
  }
  if (changed) {
    const ids = new Set<string>();
    for (const name of names.slice(0, -1)) {
      const raw =
        next.files[name] ?? (await (await timed(local + name)).arrayBuffer());
      for (const d of decode(name, await inflate(raw)) as AppInfo[]) {
        const id = d.id.toLowerCase();
        if (ids.has(id)) throw Error("目录项目重复");
        ids.add(id);
      }
    }
    if (ids.size < 41000) throw Error("目录规模异常，已保留上一次更新");
    await storage("pack", next);
  }
  localStorage.setItem("catalogCheck", String(Date.now()));
  if (changed) window.dispatchEvent(new Event("catalogReady"));
  return changed;
}
