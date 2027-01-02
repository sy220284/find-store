import { protect, stored, unlock } from "./sessionVault";
import { storage } from "./local/catalog";

const android =
  /FindAndroid\//.test(navigator.userAgent) &&
  location.origin === "https://appassets.androidplatform.net";
const bridge =
  location.origin === "https://app.findstore.invalid"
    ? (window as any).chrome?.webview
    : null;
export const persistent = !!(android || bridge);
async function vault(value?: string): Promise<string> {
  if (android) {
    const result = prompt("FindStore:github", JSON.stringify({ value }));
    if (result == null) throw Error("无法访问设备密钥库");
    return result;
  }
  if (!bridge) return "";
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      bridge.removeEventListener("message", receive);
    };
    const receive = (e: MessageEvent) => {
      if (e.data?.id !== id) return;
      stop();
      if (typeof e.data.value === "string") resolve(e.data.value);
      else reject(Error("无法访问系统凭据"));
    };
    const timer = setTimeout(() => {
      stop();
      reject(Error("系统凭据响应超时"));
    }, 5000);
    bridge.addEventListener("message", receive);
    bridge.postMessage({ vault: true, id, value });
  });
}
type Quota = { limit: number; remaining: number; reset: number };
export const state = {
  login: "",
  avatar: "",
  locked: false,
  status: "未配置",
  quota: {} as Record<string, Quota>,
  mode: localStorage.getItem("gh.mode") || "auto",
  hint: "",
};
const notify = () => window.dispatchEvent(new Event("connection"));
let token = "",
  epoch = 0;
const blocked = new Map<string, number>();
export const ready = vault()
  .then(async (v) => {
    if (!persistent && (await stored().catch(() => false))) {
      state.status = "已锁定";
      state.locked = true;
    }
    token = v;
    if (v) state.status = "已保存 · 待验证";
  })
  .catch(() => {
    state.status = "读取失败";
  })
  .finally(notify);
export async function connected() {
  await ready;
  return !!token;
}
export function policy(mode: string) {
  state.mode = mode;
  localStorage.setItem("gh.mode", mode);
  notify();
}
function nativeRequest(
  path: string,
  headers: Record<string, string>,
): Promise<Response> {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const source = android ? window : bridge,
      name = android ? "nativeApi" : "message";
    function stop() {
      clearTimeout(timer);
      source.removeEventListener(name, receive);
    }
    function fail() {
      stop();
      reject(Error("无法连接 GitHub，请检查网络或授权"));
    }
    function receive(e: any) {
      const data = android ? e.detail : e.data;
      if (data?.id !== id) return;
      stop();
      try {
        if (
          !data.status ||
          (data.status >= 300 && data.status < 400 && data.status !== 304)
        )
          return fail();
        resolve(
          new Response(data.body || null, {
            status: data.status,
            headers: data.headers,
          }),
        );
      } catch {
        fail();
      }
    }
    const timer = setTimeout(fail, 30000);
    source.addEventListener(name, receive);
    const msg = { id, api: true, path, headers };
    if (android) {
      if (prompt("FindStore:request", JSON.stringify(msg)) !== "ok") fail();
    } else bridge.postMessage(msg);
  });
}
const root = "https://api.github.com";
async function send(
  path: string,
  key: string,
  etag?: string,
  modified?: string,
) {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
  };

  if (etag && key) headers["If-None-Match"] = etag;
  else if (modified && key) headers["If-Modified-Since"] = modified;
  if (key === "@device" && persistent) return nativeRequest(path, headers);
  if (key) headers.Authorization = "Bearer " + key;
  try {
    return await fetch(root + path, {
      headers,
      redirect: "error",
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw Error("无法连接 GitHub，请检查网络");
  }
}
function inspect(r: Response, bucket: string) {
  const h = r.headers,
    limit = Number(h.get("x-ratelimit-limit")),
    remaining = Number(h.get("x-ratelimit-remaining")),
    reset = Number(h.get("x-ratelimit-reset")) * 1000;
  if (limit && reset) {
    state.quota[bucket] = { limit, remaining, reset };
    if (!remaining) blocked.set(bucket, reset);
    else blocked.delete(bucket);
    notify();
  }
  if (r.status === 401) throw Error("Token 无效或已过期，请重新配置");
  if (r.status === 429 || r.status === 403) {
    if (
      r.status === 403 &&
      (!limit || remaining !== 0) &&
      !h.has("retry-after")
    ) {
      state.status = "权限异常";
      notify();
      throw Error("GitHub 拒绝访问，请检查权限");
    }
    const until = Number(h.get("retry-after")) * 1000;
    blocked.set(
      bucket,
      until
        ? Date.now() + until
        : remaining === 0 && reset > Date.now()
          ? reset
          : Date.now() + 60000,
    );
    state.status = "请求受限";
    state.hint = waitMessage(bucket);
    notify();
    throw Error(state.hint);
  }
  if (r.ok && ["请求受限", "权限异常"].includes(state.status)) {
    state.status = token ? "已连接" : "未配置";
    state.hint = "";
    notify();
  }
  if (!r.ok && ![304, 404].includes(r.status))
    throw Error("GitHub 请求失败（" + r.status + "）");
}
function waitMessage(bucket: string) {
  return (
    "GitHub 请求受限，请于 " +
    new Date(blocked.get(bucket)!).toLocaleTimeString() +
    " 后重试"
  );
}
async function replace(key: string, password = "") {
  if (persistent) await vault(key);
  else if (password || state.locked || !key) await protect(key, password);
  state.locked = !!(key && password);
  token = key && persistent ? "@device" : key;
  epoch++;
  cache.clear();
  state.quota = {};
  blocked.clear();
  state.login = "";
  state.avatar = "";
  state.status = "未配置";
  state.hint = "";
  notify();
}
export async function disconnect() {
  await ready;
  await replace("");
}
function expire() {
  token = "";
  epoch++;
  cache.clear();
  blocked.clear();
  state.login = "";
  state.avatar = "";
  state.quota = {};
  state.status = "已过期";
  state.hint = "请重新配置或移除授权";
  notify();
}
export async function verify(candidate = "", password = "") {
  if (!window.isSecureContext)
    throw Error("请在 HTTPS 页面或本机应用中配置 Token");
  await ready;
  if (candidate.trim() === "@device") throw Error("请输入完整的个人 Token");
  const key =
    candidate.trim() || token || (state.locked ? await unlock(password) : "");
  if (key !== "@device" && (!key || !/^([A-Za-z0-9_]{16,256})$/.test(key)))
    throw Error("请输入完整的个人 Token");
  const r = await send("/user", key);
  if (!r.ok) {
    if (r.status === 401) {
      if (key === token) expire();
      throw Error("Token 无效或已过期，请重新配置");
    }
    inspect(r, "core");
    throw Error("验证失败");
  }
  const user = await r.json();
  if (!/^[\w-]{1,39}$/.test(user.login || ""))
    throw Error("无法确认 GitHub 账户");
  if (
    key !== "@device" &&
    (key !== token || password || (candidate.trim() && state.locked))
  )
    await replace(key, password);
  state.avatar =
    /^https:\/\/avatars\.githubusercontent\.com\/u\/\d+(?:\?.*)?$/.test(
      user.avatar_url,
    )
      ? user.avatar_url
      : "";
  state.login = user.login;
  state.status = "已连接";
  inspect(r, "core");
  notify();
  const generation = epoch;
  try {
    const q = await send("/rate_limit", key);
    if (!q.ok) return;
    const { resources } = await q.json();
    if (epoch !== generation) return;
    for (const name of ["core", "search", "graphql"]) {
      const v = resources?.[name];
      if (v) state.quota[name] = { ...v, reset: v.reset * 1000 };
    }
    notify();
  } catch {
    /* /user already verified */
  }
}
type Entry = { at: number; value: any; etag?: string; modified?: string };
const cache = new Map<string, Entry>(),
  pending = new Map<string, Promise<any>>();
const queue: { priority: number; run: () => Promise<void> }[] = [];
let running = false;
async function drain() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      queue.sort((a, b) => b.priority - a.priority);
      await queue.shift()!.run();
    }
  } finally {
    running = false;
  }
}
function schedule<T>(priority: number, task: () => Promise<T>) {
  return new Promise<T>((resolve, reject) => {
    queue.push({
      priority,
      run: async () => {
        try {
          resolve(await task());
        } catch (e) {
          reject(e);
        }
      },
    });
    void drain();
  });
}
function ttl(path: string, negative: boolean) {
  if (negative) return 1800000;
  if (state.mode === "live") return 60000;
  const minutes = path.includes("/readme")
    ? 10080
    : path.includes("/releases/")
      ? 120
      : path.includes("/search/") || path.includes("/starred?")
        ? 15
        : 360;
  return minutes * 60000 * (state.mode === "save" ? 3 : 1);
}
export async function cachedPublic(path: string) {
  if (!path.startsWith("/repos/")) return;
  return (
    cache.get(path) ??
    (await storage<Entry>("public-v2:" + path).catch(() => undefined))
  );
}
export async function github(path: string, force = false): Promise<any> {
  await ready;
  if (
    !/^\/(?:repos\/[\w.-]+\/[\w.-]+(?:\/(?:readme|releases\/latest|issues))?|search\/repositories|users\/[\w-]+\/starred)(?:\?[^#]*)?$/.test(
      path,
    ) ||
    path.split("/").some((x) => x === "." || x === "..")
  )
    throw Error("无效的 GitHub 路径");
  const child = /^\/repos\/[^/]+\/[^/]+\//.test(path);
  const bucket = path.startsWith("/search/") ? "search" : "core";
  const priority = force
    ? 3
    : path.includes("/starred?")
      ? 0
      : path.endsWith("/readme")
        ? 1
        : 2;
  const key = epoch + ":" + path;
  if (pending.has(key)) return pending.get(key);
  const generation = epoch;
  const work = async () => {
    if (generation !== epoch) throw Error("账户已变更");
    const disk = "public-v2:" + path;
    const persist = path.startsWith("/repos/") && !path.includes("/issues");
    const old =
      cache.get(path) ??
      (persist ? await storage<Entry>(disk).catch(() => undefined) : undefined);
    if (!force && old && Date.now() - old.at < ttl(path, old.value === null))
      return old.value;
    const q = child ? undefined : state.quota[bucket];
    try {
      if (!child && (blocked.get(bucket) || 0) > Date.now())
        throw Error(waitMessage(bucket));
      if (
        !force &&
        old &&
        q &&
        q.reset > Date.now() &&
        q.remaining < q.limit * 0.2
      )
        return old.value;
      if (q && q.reset > Date.now() && !force) {
        const fraction = q.remaining / q.limit;
        if (fraction < 0.5 && priority <= 1 && old) return old.value;
        if (
          (fraction < 0.2 && priority === 0) ||
          (fraction < 0.05 && priority <= 1)
        )
          throw Error(
            "剩余额度较少，批量任务已暂停，请在 " +
              new Date(q.reset).toLocaleTimeString() +
              " 后继续",
          );
      }
      if (generation !== epoch) throw Error("账户已变更");
      const r = await send(path, child ? "" : token, old?.etag, old?.modified);
      if (generation !== epoch) throw Error("账户已变更");
      if (r.status === 401 && token && !child) {
        expire();
        throw Error("Token 无效或已过期，请重新配置");
      }
      if(child && !r.ok && r.status !== 404 && r.status !== 304) throw Error("公开资料暂时不可用");
      if(!child) inspect(r, bucket);
      let value =
        r.status === 304
          ? old?.value
          : r.status === 404
            ? null
            : await r.json();
      if (value?.private || value?.draft) return null;
      if (Array.isArray(value)) value = value.filter((a) => !a.private);
      if (value?.items)
        value.items = value.items.filter((a: any) => !a.private);
      const item = {
        at: Date.now(),
        value,
        etag:
          r.headers.get("etag") || (r.status === 304 ? old?.etag : undefined),
        modified:
          r.headers.get("last-modified") ||
          (r.status === 304 ? old?.modified : undefined),
      };
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(path, item);
      if (persist && JSON.stringify(value).length < 300000)
        await storage(disk, item).catch(() => {});
      return value;
    } catch (e) {
      if (
        old?.value &&
        !force &&
        Date.now() - old.at < 7 * 86400000 &&
        generation === epoch
      ) {
        state.hint = "当前使用缓存 · " + new Date(old.at).toLocaleString();
        notify();
        return old.value;
      }
      throw e;
    }
  };
  const task = schedule(priority, work).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
