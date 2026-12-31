import type { AppInfo, Asset, Release } from "../core";
import { valid } from "./catalog";
import type { Search } from "./search";

export function repoPath(id: string) {
  if (!valid(id)) throw Error("请输入有效的公开 GitHub 项目地址");
  return "/repos/" + id;
}
import { github } from "../connection";
export { github };
export function metadata(db: Search, r: any): AppInfo {
  const id = r.full_name;
  if (!valid(id) || r.private) throw Error("找不到此公开项目");
  const desc = (r.description || "").slice(0, 500),
    tags = (r.topics || []).join(" ");
  const i = db.rules.priority.find((index) =>
    new RegExp(db.rules.categories[index], "i").test(tags + " " + desc),
  );
  const cat = db.rules.cats[i ?? 14];
  return {
    id,
    name: r.name,
    title: cat + " · " + r.name,
    cat,
    desc: desc || "项目暂无简介",
    tags,
    level: 4,
    platforms: "",
    url: "https://github.com/" + id,
    ...db.docs.get(db.key(id)),
    stars: r.stargazers_count,
    observed: Math.floor(Date.now() / 1000),
    repoUpdated: r.updated_at?.slice(0, 10),
    nodeId: r.node_id,
    updated: r.pushed_at?.slice(0, 10),
    created: r.created_at?.slice(0, 10),
    archived: r.archived,
    license: r.license?.spdx_id,
  };
}
const preview = /(?:^|[._-])(?:preview|alpha|beta|nightly|dev|rc)[0-9]*(?:$|[._-])/i;
const formats: Record<string, RegExp> = {
  A: /\.apk$/,
  W: /\.(exe|msi)$/,
  M: /\.(dmg|pkg)$/,
  L: /\.(appimage|rpm|deb)$/,
};
function asset(a: any, repo: string, os: string, cpu: string): Asset | null {
  const name: string = a.name,
    low = name.toLowerCase(),
    url: string = a.browser_download_url;
  if (
    !formats[os]?.test(low) ||
    a.state !== "uploaded" ||
    preview.test(low) ||
    /debug|unsigned|nightly|test-build|alpine|uninstall|symbols|source-code|checksums|portable|delta|experimental|(?:-r\d+|\.pkg)\.apk$/.test(
      low,
    )
  )
    return null;
  if (
    !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/[\w%+.-]+\/[\w%+.-]+$/i.test(
      url,
    ) ||
    !url
      .toLowerCase()
      .startsWith(
        "https://github.com/" + repo.toLowerCase() + "/releases/download/",
      )
  )
    return null;
  try {
    const parts = decodeURIComponent(url).split("/");
    if (
      parts.length !== 9 ||
      parts[8] !== name ||
      parts.some((p) => p === "." || p === ".." || /[\\\x00-\x1f]/.test(p))
    )
      return null;
  } catch {
    return null;
  }
  const arch = /universal|all-arch|noarch|fat\.apk/.test(low)
    ? "通用"
    : /arm64|aarch64|armv8/.test(low)
      ? "arm64"
      : /x86[_-]64|amd64|x64|win64/.test(low)
        ? "x64"
        : /armeabi|armv7|armhf|arm32/.test(low)
          ? "arm"
          : /i[3-6]86|x86|win32/.test(low)
            ? "x86"
            : "未知";
  return {
    name,
    url,
    arch,
    bytes: a.size,
    compatible: arch === "通用" || (arch !== "未知" && arch === cpu),
    digest: /^sha256:[a-f0-9]{64}$/.test(a.digest) ? a.digest : "",
  };
}
export async function releases(
  repo: string,
  os: string,
  cpu: string,
): Promise<Release> {
  const r = await github(repoPath(repo) + "/releases/latest");
  return matchAssets(r, repo, os, cpu);
}
export function matchAssets(
  r: any,
  repo: string,
  os: string,
  cpu: string,
): Release {
  if (!r || r.draft || r.prerelease || preview.test(r.tag_name || '')) return { assets: [] };
  const assets: Asset[] = [];
  for (const file of r.assets || []) {
    const item = asset(file, repo, os, cpu);
    if (item) assets.push(item);
  }
  if (assets.some((a) => a.compatible && !/[-_.]cli[-_.]/i.test(a.name)))
    for (const a of assets)
      if (/[-_.]cli[-_.]/i.test(a.name)) a.compatible = false;
  assets.sort(
    (a, b) =>
      Number(b.compatible) - Number(a.compatible) ||
      Number(!!b.digest) - Number(!!a.digest),
  );
  return {
    assets,
    tag: r.tag_name,
    date: r.published_at?.slice(0, 10),
    notes: r.body?.slice(0, 3500),
  };
}
