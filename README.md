<div align="center">

# Find Store

**用一句中文描述需求，从四万多个开源项目里找到能用的软件**

内置目录、搜索和识图全部打包在应用里，下载即用——无需注册、无需填服务器地址。

[![构建](https://github.com/sy220284/find-store/actions/workflows/check.yml/badge.svg)](https://github.com/sy220284/find-store/actions/workflows/check.yml) [![下载独立版](https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD-Android%20%C2%B7%20Windows-4F6EF7?logo=github)](https://github.com/sy220284/find-store/actions/workflows/check.yml) [![目录](https://img.shields.io/badge/%E7%9B%AE%E5%BD%95-41%2C786%20%E4%B8%AA%E9%A1%B9%E7%9B%AE-4F6EF7)](#数据从哪来) [![分类](https://img.shields.io/badge/%E5%88%86%E7%B1%BB-22%20%E7%B1%BB-4F6EF7)](#数据从哪来) [![许可](https://img.shields.io/badge/%E4%BB%A3%E7%A0%81-MIT--NC%20%C2%B7%20No%20Claude-d94f4f)](LICENSE)

[下载安装](#三种打开方式) · [能做什么](#能做什么) · [五分钟试用](#五分钟试用路线) · [数据来源](#数据从哪来) · [隐私边界](#隐私与安全边界)

<img src="docs/screenshots/discover.jpg" alt="发现页：精选专题" width="260"> <img src="docs/screenshots/categories.jpg" alt="分类页：22 类用途" width="260"> <img src="docs/screenshots/rankings.jpg" alt="排行榜：人气榜与筛选" width="260"> <img src="docs/screenshots/search.jpg" alt="搜索页：按需求找应用" width="260">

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
| 按用途发现 | 首页精选专题 + 22 类用途 + 排行榜（人气榜/最近更新/新上架/小众宝藏/容易上手） |
| 按来源筛选 | 可按安卓、Linux、macOS、iOS、技术周刊、插件和其他 GitHub 清单筛选 |
| 新手筛选 | 「只看容易上手」「免安装」「离线可用」「标注免费」「有上手教程」一键过滤 |
| 横向对比 | 最多四个项目放在一起，比较功能、平台和难度后再决定 |
| 详情与获取 | 查看项目来源、上手步骤和限制；仅在确认平台匹配时显示推荐安装包，网页应用从 GitHub 项目页进入 |
| 本机收藏 | 收藏、评分、对比记录、下载历史——无需登录，保存在本机 |
| 导入 Star | 输入 GitHub 用户名读取公开 Star（只写入本商店，不会动你的账号） |
| 截图识图 | 内置中英文 OCR，贴一张截图也能识别其中的软件（独立版全在本机进行） |
| AI 增强 | 可选开启：配置兼容 Chat Completions 的服务后，查询改写、简介生成、文档问答更强 |
| 目录更新 | 直连 GitHub 按需下载变化分片，校验通过后生效；失败自动回退内置版本 |

---

## 三种打开方式

### 1. 下载独立版（推荐普通人）

从 [GitHub Releases](https://github.com/sy220284/find-store/releases/latest) 下载正式版。Android 和 Windows 版内置应用目录、语义搜索和截图识别。

- **Android 9 及以上** 下载正式签名的 APK。调试版与正式版签名不同，切换前请先记录本机收藏和设置，卸载将清除本机数据。
- **Windows x64** 完整解压 Windows-x64.zip，启动 FindStore.exe。包含 .NET 运行时，需要 WebView2，未做 Authenticode 签名。
- SHA256SUMS.txt 提供下载校验值。构建记录中的调试包、未签名包用于测试。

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

- **本次快照归并后共约 41,786 个 GitHub 项目，按 22 类用途组织**。含 12,354 个 Obsidian 插件和 1,209 个笔记主题。目录也包含框架、学习材料、部署工具等；公开仓库不等于开源许可证已验证，软件可用性及安装兼容性也需独立核对。项目入口统一使用 GitHub 仓库地址。
- 新增数据分析、地图出行、运维部署、硬件物联、科学计算和团队协作。项目来自 GitHub 公开仓库与社区清单，平台和中文译文尚未逐项验证。详见[数据说明](data/README.md)。
- **设置 → 版本与更新 → 检查更新** 会查询 Find Store 的 GitHub 正式版。发现新版时，Android 和 Windows x64 客户端会自动下载对应的完整包，可能使用移动数据。可在设置或「下载与更新」中查看进度、暂停、继续、取消或重试。重复检查会沿用已有任务。
  - Android 核对 SHA-256、包名、版本和签名。下载完成后点「安装」，按系统提示确认升级。
  - Windows x64 校验 ZIP 后点「显示更新包」，退出当前程序，将新版解压到新目录后运行。
  - 网页版保留手动下载。安装包来源或摘要无法核实时，客户端会停止自动下载并提供官方发布页链接。
  - 应用版本由用户手动检查。独立版的目录更新另有开关，关闭目录检查不影响应用版本检查。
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

- 按[目录重建步骤](data/README.md)从 GitHub 清单生成元数据、译文、排名快照和语义索引。
- `python -m server.update 40` 刷新最多 40 个项目的元数据与 Star 观测。需要同一项目七天前的观测才能计算周增长。容器内可用 `docker compose exec find-store python -m server.update 40`。项目不创建定时任务。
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

代码沿用 [MIT-NC（No Claude）](LICENSE)：MIT 条款之外禁止 Claude 及 Anthropic 运营的模型、代理与服务使用本软件。目录数据、名称、图标和软件包分别遵循各自来源的许可。

## 可选 GitHub 连接和离线更新

在「我的 → GitHub 连接」创建仅访问公开仓库的只读个人令牌，粘贴后点击「测试并连接」。无需提供仓库写入或工作流权限。连接仅用于该设备上的个人查询，与服务端账号登录分开。Android 和 Windows 通过系统密钥保护本地凭据，浏览器仅保留当前页面会话。点击「移除授权」清除本机凭据，在 GitHub 设置中可撤销令牌。

普通详情使用目录信息，按「查询正式版与安装包」后才请求 GitHub。智能模式复用缓存，节省模式延长缓存，实时模式在进入详情时主动查询。额度按 GitHub 返回值展示，匿名访问也可使用本地目录。收藏支持备注、分组、关注与备份，备份不包含访问令牌。

Android 原生下载仅处理匹配且提供 SHA-256 的 APK。确认后在「我的 → 下载记录」查看后台任务，支持暂停、续传、重试、清理和校验后安装。浏览器接管的下载只记录跳转，不能推断安装成功。应用自身升级请使用正式签名包。

目录维护者可在「目录校验与增量发布」手动选择重新打包现有目录、更新版本与热度或补全介绍与截图。工作流复用上一次观测，更新通过验证的目录分片，不创建定时任务。仅目录与文档变更不递增应用版本。
