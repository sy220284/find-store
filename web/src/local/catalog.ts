import type { AppInfo } from "../core";

type Hashes = Record<string, string>;
type Pack = {
  base: string;
  hashes: Hashes;
  files: Record<string, ArrayBuffer>;
  count?: number;
};
export type Rules = {
  cats: string[];
  vocabulary?: string[];
  categories: string[];
  priority: number[];
  tasks: [string, string, string][];
  groups: [string, string][];
  modes: Record<string, string>;
  queryEvidence?: Record<string,string>;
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
  const { schema, hashes, count } = await r.json();
  if (schema !== 1 || !names.every((k) => /^[a-f0-9]{64}$/.test(hashes[k])))
    throw Error("目录格式不兼容");
  if (!Number.isSafeInteger(count) || count <= 0) throw Error("目录条数缺失或无效");
  return {hashes:hashes as Hashes,count:count as number};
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
  if (projection.length !== words.length * 96 || !ids.every(valid) ||
      new Set(ids).size !== ids.length || new Set(words).size !== words.length || !projection.every(Number.isFinite))
    throw Error("索引文件有误");
  return { ids, words, docs, projection };
}
const local = "/catalog/";
let current: Pack, base: Hashes, baseCount: number;
async function verify(raw: ArrayBuffer, expected: string) {
  const sum = await crypto.subtle.digest("SHA-256", raw);
  if (Array.from(new Uint8Array(sum), x => x.toString(16).padStart(2,"0")).join("") !== expected)
    throw Error("目录校验失败");
}
async function readPack(pack: Pack) {
  const parts = await Promise.all(names.map(async name => {
    const raw = pack.files[name] ?? (await (await timed(local+name)).arrayBuffer());
    await verify(raw, pack.hashes[name]);
    return decode(name, await inflate(raw));
  }));
  const vectors=parts.pop() as Vectors, apps=(parts as AppInfo[][]).flat();
  const ids=new Set(apps.map(d=>d.id.toLowerCase()));
  const nodes=apps.map(d=>d.nodeId).filter(Boolean);
  if (apps.length !== pack.count || ids.size !== apps.length || new Set(nodes).size!==nodes.length ||
      vectors.ids.some(id=>!ids.has(id.toLowerCase())))
    throw Error("目录条数、项目身份或索引不一致");
  return {vectors, apps};
}
export async function readCatalog() {
  const shippedManifest=await manifest(local);
  base=shippedManifest.hashes; baseCount=shippedManifest.count;
  const key=JSON.stringify(base);
  const cached=await storage<Pack>("pack").catch(()=>undefined);
  const shipped={base:key,files:{},hashes:base,count:baseCount};
  if(cached?.base===key) {
    try {
      const result=await readPack(cached);
      current=cached;
      return result;
    } catch { /* discard invalid cached bytes */ }
  }
  if(cached) await storage("pack",null).catch(()=>{});
  const result=await readPack(shipped);
  current=shipped;
  return result;
}
let pending: Promise<number> | undefined;
export function updateCatalog() {
  return (pending ??= update().finally(() => (pending = undefined)));
}
async function update() {
  const {hashes,count}=await manifest(source);
  const next: Pack={base:current.base,files:{},hashes,count};
  let changed=0, repaired=false;
  for(const name of names) {
    const hash=hashes[name];
    if(hash!==current.hashes[name]) changed++;
    if(hash===base[name]) continue;
    if(hash===current.hashes[name] && current.files[name]) {
      try {
        await verify(current.files[name],hash);
        next.files[name]=current.files[name]; continue;
      } catch { repaired=true; }
    }
    const data=await (await timed(source+name+"?v="+hash)).arrayBuffer();
    await verify(data,hash);
    next.files[name]=data;
  }
  // Validate the whole candidate, including cross-shard vector identities, before committing.
  if(changed || repaired || count!==current.count) {
    await readPack(next);
    await storage("pack",next);
    current=next;
  } else await readPack(current);
  localStorage.setItem("catalogCheck",String(Date.now()));
  if(changed) window.dispatchEvent(new Event("catalogReady"));
  return changed;
}
