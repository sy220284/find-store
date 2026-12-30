<div align="center">

# Find Store

**用一句中文描述需求，从两万多个开源项目里找到能用的软件**

内置目录、搜索和识图全部打包在应用里，下载即用——无需注册、无需填服务器地址。

[![构建](https://github.com/sy220284/find-store/actions/workflows/check.yml/badge.svg)](https://github.com/sy220284/find-store/actions/workflows/check.yml) [![下载独立版](https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD-Android%20%C2%B7%20Windows-4F6EF7?logo=github)](https://github.com/sy220284/find-store/actions/workflows/check.yml) [![目录](https://img.shields.io/badge/%E7%9B%AE%E5%BD%95-28%2C405%20%E4%B8%AA%E9%A1%B9%E7%9B%AE-4F6EF7)](#数据从哪来) [![分类](https://img.shields.io/badge/%E5%88%86%E7%B1%BB-16%20%E7%B1%BB-4F6EF7)](#数据从哪来) [![许可](https://img.shields.io/badge/%E4%BB%A3%E7%A0%81-MIT-22c55e)](LICENSE)

[下载安装](#三种打开方式) · [能做什么](#能做什么) · [五分钟试用](#五分钟试用路线) · [数据来源](#数据从哪来) · [隐私边界](#隐私与安全边界)

<img src="docs/screenshots/discover.jpg" alt="发现页：精选专题" width="260"> <img src="docs/screenshots/categories.jpg" alt="分类页：16 类用途" width="260"> <img src="docs/screenshots/rankings.jpg" alt="排行榜：人气榜与筛选" width="260"> <img src="docs/screenshots/search.jpg" alt="搜索页：按需求找应用" width="260">

*发现 · 分类 · 排行榜 · 搜索*

</div>

---

## 这是什么

一个中文优先的开源应用商店：内置目录、搜索和识图全部打包在应用里，**下载即用，无需注册、无需填服务器地址**。你想解决什么问题——「手机和电脑互传文件」「免费替代 Photoshop」「把视频里的说话声变成字幕」——直接说出来就能找到对应的公开项目，按平台筛选、横向对比、确认匹配后再下载安装包。

---

## 能做什么

| 功能 | 说明 |
|---|---|
| 口语搜索 | 支持常用说法、别名、平台和使用难度，也可以直接粘贴 GitHub 仓库地址 |
| 按用途发现 | 首页精选专题 + 16 类用途 + 排行榜（人气榜/最近更新/新上架/小众宝藏/容易上手） |
| 按来源筛选 | 主目录之外可按来源发现：macOS/iOS 应用清单、自托管清单、Obsidian 插件、GitHub 榜单 |
| 新手筛选 | 「只看容易上手」「免安装」「离线可用」「标注免费」「有上手教程」一键过滤 |
| 横向对比 | 最多四个项目放在一起，比较功能、平台和难度后再决定 |
| 详情与获取 | 查看项目来源、上手步骤和限制；仅在确认平台匹配时显示推荐安装包，网页应用直接跳转 |
| 本机收藏 | 收藏、评分、对比记录、下载历史——无需登录，保存在本机 |
| 导入 Star | 输入 GitHub 用户名读取公开 Star（只写入本商店，不会动你的账号） |
| 截图识图 | 内置中英文 OCR，贴一张截图也能识别其中的软件（独立版全在本机进行） |
| AI 增强 | 可选开启：配置兼容 Chat Completions 的服务后，查询改写、简介生成、文档问答更强 |
| 目录更新 | 直连 GitHub 按需下载变化分片，校验通过后生效；失败自动回退内置版本 |

---

## 三种打开方式

### 1. 下载独立版（推荐普通人）

从 [构建记录](https://github.com/sy220284/find-store/actions/workflows/check.yml) 进入通过验证的主线构建，登录 GitHub 后下载对应压缩包。Android 和 Windows 版均**内置界面、目录、语义索引和中英文截图文字识别**，首次启动直接进商店。

- **Android 9 及以上**（需较新的系统 WebView）：解压 `FindStore-Android-debug`，安装 APK。此为测试签名，各次构建的签名可能不同。
- **Windows x64**：完整解压 `FindStore-Windows-x64`，启动 `FindStore.exe`。已包含 .NET 运行时，需要系统有 WebView2 Runtime。

### 2. 服务端网页版（可跨设备）

在仓库根目录运行，首次启动自动从内置数据生成 SQLite 数据库，无需模型或 GitHub 密钥，访问 [本机商店](http://127.0.0.1:8000)：

```sh
docker compose up --build
```

也可以用 Python 3.12 和 Node.js 24 启动：

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix web ci
npm --prefix web run build
python -m uvicorn server.main:api --host 127.0.0.1 --port 8000 --no-access-log
```

前端开发时另开终端运行 `npm --prefix web run dev`。使用 Vite 打印的地址作为 PUBLIC_URL，或把开发服务器和 API 放在同源反向代理下。浏览器刷新后从本机存储恢复收藏、历史和对比；公用电脑请清理浏览器站点数据。

### 3. 源码构建独立版

构建机安装 Python 3.12、Node.js 24，在仓库根目录执行（客户端运行时无需 Python、Node.js 或 Docker）：

```sh
python -m pip install -r requirements.txt
npm --prefix web ci
npm --prefix web run standalone
```

前端产物在 `web/standalone`。Android 从 APK 资源读取，Windows 使用 WebView2 虚拟主机映射读取本机文件。不会启动本地监听端口。原生包构建：

- **Android**：JDK 21、Android SDK 35、Gradle 8.11.1，执行 `gradle -p android :app:assembleDebug`，APK 在 `android/app/build/outputs/apk/debug`。正式分发需使用稳定的发布签名。
- **Windows**：.NET 8 SDK，执行 `dotnet publish windows/FindStore.csproj -c Release -r win-x64 --self-contained true -o package`，分发整个 package 目录。

## 五分钟试用路线

1. 搜「手机和电脑互传文件」，分别打开 LocalSend、PairDrop，比较是否要安装。也能搜「把视频里的说话声变成字幕」「给小说做大纲」「免费替代 Photoshop」。
2. 再加「免安装」等条件，或切换平台及「只看容易上手」。点击卡片上的双箭头，将最多四个项目放在一起对比。
3. 进入详情，查看项目来源、上手步骤和限制。选择目标设备和处理器。仅在确认匹配时显示推荐安装包。
4. 我的收藏 → 导入 Star，输入用户名读取公开 Star。支持按功能分类和中文检索。
5. 下载与更新会比较本机发起过的下载版本和当前 GitHub 正式版。应用商店渠道、外部网页和手动下载不会出现在清单里。

## 断网也能用

> **离线可用**：发现、搜索、对比、收藏、评分、识别截图文字（内置中英 OCR）、查看本地上手说明
>
> **需要联网**：图片加载、实时「搜 GitHub」、导入公开 Star、查版本及下载第三方应用

独立版识图只在本机进行；断网时目录、界面和搜索全部可用。

## 数据从哪来

- **主目录合并精选与 Windows 增补后共 11,909 个项目**，快照来自 F-Droid、Homebrew、Scoop 和 GitHub 公开项目，按 16 类用途组织（开发工具 3,814 / 电脑工具 2,031 / 网络工具 898 / 影音娱乐 856 / 写作阅读 767 / 智能生活 695 / 手机工具 592 / 游戏娱乐 499 / 图片设计 401 / 文件存储 350 / 办公效率 306 / 隐私安全 254 / 学习教育 202 / 人工智能 94 / 插件扩展 86 / 资源素材 64）。
- **扩展目录再收录 16,496 个仓库，合计 28,405 个项目**（32 个分片按仓库名分桶，与主目录重复的不计入）：macOS/iOS 应用清单、Awesome Selfhosted、Obsidian 社区插件、GitHub Ranking 公开榜单（≥2000 星且 2024 年以来有更新）。可按来源筛选；未人工审核的 Obsidian 插件保留提示、默认不进常规推荐。中文用途由原文或本地 Argos 翻译生成，未逐条人工复核。详见 [数据说明](data/README.md)。
- 排名按已有观测计算，暂无数据时不生成虚构评价和涨幅。项目时间可能是目录上架或包更新时间。
- **更新机制**：主线构建全部通过后，Actions 将目录数据同步至 `catalog-v1` 分支。客户端打开时若距离上次成功检查超过一天，自动尝试读取清单（也可在本机设置中手动检查更新），按需下载 32 个分片和语义索引中的变化项，校验 SHA-256 和格式后以 IndexedDB 事务保存。失败保留原目录，缓存无法解析则回退内置版本。目录仅含数据，界面和可执行规则随安装包更新。
- 没有模型时，搜索采用中文词组、同义意图、拼写相似度、96 维本地语义向量和条件筛选。问答只使用项目档案。

---

## 隐私与安全边界

- **无需登录**即可使用全部本机功能；跨设备账户和公开评价保留在可选的服务端网页版。
- **AI 增强默认关闭**：开启后需选择支持浏览器跨域请求的兼容服务，密钥仅保存在当前页面内存，重新打开后需再次填写；相关请求的查询、上游文档和问题材料会发送到所配端点，截图不入库。
- **目录与下载地址分离**：不会从第三方索引直接执行安装文件。原生安装只接收匹配的 GitHub 下载地址与 SHA-256，其他文件走浏览器；下载前请核对发布者信息。
- GitHub OAuth（服务端可选）只请求身份，不请求仓库写权限；使用一次性 state 和 PKCE，登录身份保存 7 天。
- 搜索结果与项目介绍不构成安全审计或许可证认定；应用名与许可证来自上游，以原项目最新说明为准。

## 服务端运行配置

复制 `.env.example` 为 `.env` 供 Compose 读取；本机直接运行时将配置导出为环境变量。**不要把密钥放进 Vite、移动包或 Git。**

| 配置 | 用途 |
|---|---|
| STORE_DB | 数据库文件。默认仓库根目录 find.sqlite，容器使用持久卷 /state |
| PUBLIC_URL | 根域名，含协议、不带路径。公网部署使用 HTTPS，在反向代理下正确设置 Host 和转发协议 |
| GITHUB_TOKEN | 可选，仅使用具有公开资源读取权限的令牌。未配置时仍可访问匿名 GitHub API |
| GH_CLIENT_ID、GH_CLIENT_SECRET | 可选 GitHub OAuth App。回调地址为 PUBLIC_URL 加 /api/callback。只请求身份，不请求仓库写权限 |
| MODEL_URL、MODEL_NAME、MODEL_KEY | 可选，兼容 Chat Completions 的 API 根地址（通常以 /v1 结尾）、模型名和服务端密钥。用于改写查询、生成简介、解释版本和文档问答 |
| VISION | 设为 1 时将上传图片重新编码后传给支持图片的已配置模型。默认关闭 |
| OCR_LANG | 本机安装 Tesseract 后可用截图文字识别。容器包含简体中文和英文，默认本机仅使用 eng |

正式对外开放前配置 TLS、反向代理请求大小和速率限制、数据库备份及评价管理。

## 目录维护

- `python -m server.ingest` 重新拉取目录，按仓库合并并复用已有翻译。也可以传入本机目录，文件名分别为 formula、cask、fdroid。此命令保留旧记录，不会根据单次缺失批量删除。
- `python -m server.update 40` 刷新最多 40 个项目的元数据与 Star 观测。需要同一项目七天前的观测才能计算周增长。容器内可用 `docker compose exec find-store python -m server.update 40`。项目不创建定时任务。
- 通过 Actions 的「生成可审核的 Windows 目录更新」手动触发：工作流只读取 ScoopInstaller/Extras 的 JSON 元数据，不运行清单脚本，根据 GitHub Release 来源、开源许可证标识和仓库 ID 筛选去重，复用既有翻译后人工检查 review.json，再将 data/windows.json.gz 纳入主线。
- `python -m scripts.pack` 从专用构建数据库生成种子目录。不要用生产用户库发布快照。程序仅导出 apps 表。
- 搜索先走本地索引，用户选择「搜 GitHub」时才查询 GitHub 实时搜索。远程新项目缺少运行平台依据时按专业项目处理。仅使用公开 GitHub 接口，无需登录，可能遇到限流。

## 验证

```sh
python -m unittest discover -s tests -v
python -m pip install playwright
python -m playwright install chromium
npm --prefix web run build
python tests/browser.py
npm --prefix web run standalone
STANDALONE=1 python tests/browser.py
```

浏览器测试会启动临时数据库和本机服务，可设置 CHROME_BIN 指向现有 Chromium。搜索回归用例检查指定软件能否进入前三；它衡量已知场景回归，不能替代盲测、安装成功率或真人可用性研究。

## 许可

代码沿用 [MIT](LICENSE)。目录数据、名称、图标和软件包分别遵循各自来源的许可。
