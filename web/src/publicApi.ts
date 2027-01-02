// A browser token never goes to the Find Store service.
import type { AppInfo } from "./core";
import { github, repoPath, releases } from "./local/github";
import { connected } from "./connection";
import { storage } from "./local/catalog";
const extras = new Map<string, AppInfo>();
let loaded: Promise<void> | undefined;
function convert(r: any): AppInfo {
  const d = {
    id: r.full_name,
    name: r.name,
    title: r.name,
    cat: "开发工具",
    desc: r.description || "暂无简介",
    level: 4,
    platforms: "",
    tags: (r.topics || []).join(" "),
    url: "https://github.com/" + r.full_name,
    stars: r.stargazers_count,
    created: r.created_at?.slice(0, 10),
    repoUpdated: r.updated_at?.slice(0, 10),
    nodeId: r.node_id,
    updated: r.pushed_at?.slice(0, 10),
    archived: r.archived,
  };
  repoPath(d.id);
  extras.set(d.id.toLowerCase(), d);
  return d;
}
export async function direct(
  route: string,
  body: unknown,
  server: () => Promise<any>,
) {
  const [path, query] = route.split("?"),
    p = new URLSearchParams(query),
    id = p.get("id") || "";
  if (!/^(batch|detail|remote|import|releases|stars\/)/.test(path))
    return server();
  await (loaded ??= storage<AppInfo[]>("public-imports")
    .then((rows) => {
      for (const d of rows || [])
        if (d.url === "https://github.com/" + d.id)
          extras.set(d.id.toLowerCase(), d);
    })
    .catch(() => {}));
  if (path === "batch" && Array.isArray(body)) {
    const fromServer = await server();
    const items = new Map(
      fromServer.map((d: AppInfo) => [d.id.toLowerCase(), d]),
    );
    return body
      .map((k) => items.get(k.toLowerCase()) || extras.get(k.toLowerCase()))
      .filter(Boolean);
  }
  if (path === "detail" && extras.has(id.toLowerCase()))
    return server().catch(() => ({
      app: extras.get(id.toLowerCase()),
      reviews: [],
      related: [],
    }));
  if (!(await connected())) return server();
  if (path === "releases") {
    const repo=p.get("canonical")||id;const node=p.get("nodeId");
    if(node){const meta=await github(repoPath(repo),true);if(!meta || meta.node_id!==node)throw Error("仓库身份变化，请核实来源");}
    return releases(repo,p.get("platform")||"",p.get("cpu")||"");
  }
  let rows;
  if (path === "remote")
    rows = (
      await github(
        "/search/repositories?per_page=15&q=" +
          encodeURIComponent(
            p.get("q") + " archived:false fork:false is:public",
          ),
      )
    ).items;
  else if (path === "import") {
    const value = await github(repoPath(id));
    if (!value) throw Error("没有找到公开仓库");
    rows = [value];
  } else if (/^stars\/[a-z0-9-]{1,39}$/i.test(path)) {
    rows = await github(
      "/users/" +
        path.slice(6) +
        "/starred?per_page=100&page=" +
        Number(p.get("page")),
    );
    if (!rows) throw Error("未找到用户");
  } else return server();
  const items = rows.filter((r: any) => !r.private).map(convert);
  await storage("public-imports", [...extras.values()]).catch(() => {});
  return path === "remote"
    ? items
    : path === "import"
      ? items[0]
      : { ids: items.map((d: AppInfo) => d.id), more: rows.length === 100 };
}
