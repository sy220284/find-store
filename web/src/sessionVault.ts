// Only encrypted bytes and the per-save salt/IV are persisted. The passphrase
// is supplied by the user on every unlock, never placed in application state.
import { storage } from "./local/catalog";
const slot = "github-vault-v1";
type Box = {
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
};
async function derive(password: string, salt: Box["salt"]) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function stored() {
  return Boolean(await storage(slot));
}
export async function protect(token: string, password: string) {
  if (!password || !token) {
    await storage(slot, null);
    return;
  }
  if (password.length < 12) throw Error("本机解锁密码至少需要 12 个字符");
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await derive(password, salt),
    new TextEncoder().encode(token),
  );
  await storage(slot, { salt, iv, data });
}
export async function unlock(password: string) {
  const row = await storage<Box>(slot);
  if (!row) throw Error("本机没有保存的授权");
  try {
    return new TextDecoder().decode(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: row.iv },
        await derive(password, row.salt),
        row.data,
      ),
    );
  } catch {
    throw Error("无法解锁，请检查本机密码或重新配置");
  }
}
