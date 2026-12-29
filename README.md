# Find Store · 开源应用商店

用中文描述需求，从公开项目中选软件。首页提供精选、16 类用途和专题，搜索支持常用口语、别名、平台和使用难度，也可以直接粘贴 GitHub 仓库地址。无需登录即可使用本机收藏、横向对比、项目助手和下载记录。

## 直接使用

从 [构建记录](https://github.com/sy220284/find-store/actions/workflows/check.yml) 进入通过验证的主线构建，登录 GitHub 后下载对应的压缩包。Android 和 Windows 均内置界面、目录、语义索引和中英文截图文字识别，首次启动直接进入商店，无需填写服务地址。

- Android 9 及以上，使用较新的系统 WebView。解压 FindStore-Android-debug，安装 APK。此为测试签名，各次构建的签名可能不同。
- Windows x64，完整解压 FindStore-Windows-x64，启动 FindStore.exe。已包含 .NET 运行时，需要系统有 WebView2 Runtime。
- 断网仍可发现、搜索、对比、收藏、评分、识别截图文字和查看本地上手说明。图片、实时搜索、导入公开 Star、查版本及下载第三方应用需要联网。仅公开 GitHub 接口，无需登录，可能遇到限流。
- 在本机设置里按需开启 AI 增强。选择支持浏览器跨域请求的兼容 Chat Completions 的 HTTPS 服务。密钥仅保存在当前页面内存，重新打开后需再次填写。默认使用本地搜索与问答，独立版识图只在本机进行。
- 本机数据保存在当前客户端。旧版远端站点的收藏与登录状态无法自动迁移。跨设备账户和公开评价功能保留在可选的服务端网页版。

## 可选的服务端网页版

在仓库根目录运行以下命令。首次启动会从内置数据生成 SQLite 数据库，无需模型或 GitHub 密钥。访问 [本机商店](http://127.0.0.1:8000)。

```sh
docker compose up --build
```

也可以用 Python 3.12 和 Node.js 24 启动。

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
npm --prefix web ci
npm --prefix web run build
python -m uvicorn server.main:api --host 127.0.0.1 --port 8000 --no-access-log
```

前端开发时另开终端运行 `npm --prefix web run dev`。使用 Vite 打印的地址作为 PUBLIC_URL，或把开发服务器和 API 放在同源反向代理下。浏览器刷新后从本机存储恢复收藏、历史和对比。公用电脑请清理浏览器站点数据。

## 试用路线

1. 搜「手机和电脑互传文件」，分别打开 LocalSend、PairDrop，比较是否要安装。也能搜「把视频里的说话声变成字幕」「给小说做大纲」「免费替代 Photoshop」。
2. 再加「免安装」等条件，或切换平台及「只看容易上手」。点击卡片上的双箭头，将最多四个项目放在一起对比。
3. 进入详情，查看项目来源、上手步骤和限制。选择目标设备和处理器。仅在确认匹配时显示推荐安装包。网页应用直接跳转，其他情况提供项目入口和正式版本文件供核对。
4. 我的收藏 → 导入 Star，输入用户名读取公开 Star。仅写入本商店，不会给 GitHub 账号加星或取消星标。支持按功能分类和中文检索。
5. 下载与更新会比较本机发起过的下载版本和当前 GitHub 正式版。浏览器无法确认是否完成安装。应用商店渠道、外部网页和手动下载不会出现在清单里。

## 服务端运行配置

复制 `.env.example` 为 `.env` 供 Compose 读取。本机直接运行时将配置导出为环境变量。不要把密钥放进 Vite、移动包或 Git。

| 配置 | 用途 |
|---|---|
| STORE_DB | 数据库文件。默认仓库根目录 find.sqlite，容器使用持久卷 /state |
| PUBLIC_URL | 根域名，含协议、不带路径。公网部署使用 HTTPS，在反向代理下正确设置 Host 和转发协议 |
| GITHUB_TOKEN | 可选，仅使用具有公开资源读取权限的令牌。未配置时仍可访问匿名 GitHub API |
| GH_CLIENT_ID、GH_CLIENT_SECRET | 可选 GitHub OAuth App。回调地址为 PUBLIC_URL 加 /api/callback。只请求身份，不请求仓库写权限 |
| MODEL_URL、MODEL_NAME、MODEL_KEY | 可选，兼容 Chat Completions 的 API 根地址（通常以 /v1 结尾）、模型名和服务端密钥。用于改写查询、生成简介、解释版本和文档问答 |
| VISION | 设为 1 时将上传图片重新编码后传给支持图片的已配置模型。默认关闭 |
| OCR_LANG | 本机安装 Tesseract 后可用截图文字识别。容器包含简体中文和英文，默认本机仅使用 eng |

没有模型时，搜索采用中文词组、同义意图、拼写相似度、96 维本地语义向量和条件筛选。问答只使用项目档案，纯图标识别需要视觉模型。开启模型后，相关请求的查询、上游文档和问题材料会发送到所配端点。截图不入库。项目图标和截图从上游加载。OAuth 使用一次性 state 和 PKCE，登录身份保存 7 天，退出后清除会话。服务端保留账户收藏与评价。正式对外开放前配置 TLS、反向代理请求大小和速率限制、数据库备份及评价管理。

## 数据与刷新

- 内置快照来自 F-Droid、Homebrew 和 GitHub 公开项目，覆盖一万多个仓库。仅部分有完整人工说明、截图或 Star 统计。排名按已有观测计算，暂无数据时不生成虚构评价和涨幅。项目时间可能是目录上架或包更新时间。详见 [数据说明](data/README.md)。
- `python -m server.ingest` 重新拉取目录，按仓库合并并复用已有翻译。也可以传入本机目录，文件名分别为 formula、cask、fdroid。此命令保留旧记录，不会根据单次缺失批量删除。
- `python -m server.update 40` 刷新最多 40 个项目的元数据与 Star 观测。需要同一项目七天前的观测才能计算周增长。容器内可用 `docker compose exec find-store python -m server.update 40`。项目不创建定时任务。
- `python -m scripts.pack` 从专用构建数据库生成种子目录。不要用生产用户库发布快照。程序仅导出 apps 表。
- 搜索先走本地索引，用户选择「搜 GitHub」时才查询 GitHub 实时搜索。远程新项目缺少运行平台依据时按专业项目处理。搜索结果与项目介绍不构成安全审计或许可证认定。
- 目录与 GitHub 下载地址分离。不会从第三方索引直接执行安装文件。GitHub 限流、平台未知或仓库没有安装包时可跳转上游。浏览器展示发布者提供的摘要，原生校验路径只处理带有 SHA-256 的受支持文件。

## 构建独立版

构建机安装 Python 3.12、Node.js 24，在仓库根目录执行以下命令。客户端运行时无需 Python、Node.js 或 Docker。

```sh
python -m pip install -r requirements.txt
npm --prefix web ci
npm --prefix web run standalone
```

前端产物在 web/standalone。Android 从 APK 资源读取，Windows 使用 WebView2 虚拟主机映射读取本机文件。可用静态 HTTP 服务在站点根目录预览该目录，浏览器需要 HTTPS 或 localhost。不会启动本地监听端口。

- Android 使用 JDK 21、Android SDK 35、Gradle 8.11.1，执行 `gradle -p android :app:assembleDebug`。APK 在 android/app/build/outputs/apk/debug。正式分发需使用稳定的发布签名。由系统 PackageInstaller 确认安装，并核对可见旧包的签名与版本。
- Windows 使用 .NET 8 SDK，执行 `dotnet publish windows/FindStore.csproj -c Release -r win-x64 --self-contained true -o package`，分发整个 package 目录。校验通过后保留网络区域标识并请求确认，仍应核对 Windows 发布者信息。
- 连接 GitHub 获取正式版，原生安装只接收匹配的 GitHub 下载地址与 SHA-256，其他文件走浏览器。用户仍须核对发布者。
- 主线构建全部通过后，Actions 将目录数据同步至 catalog-v1 分支。只有目录变化才产生新提交。客户端打开时若距离上次成功检查超过一天，尝试读取清单，也可在本机设置中手动检查。按需下载 32 个分片和语义索引中的变化项，校验 SHA-256 和格式后以 IndexedDB 事务保存，下次启动读取。失败保留原目录，缓存无法解析则回退内置版本。目录仅含数据，界面和可执行规则随安装包更新。维护者仍需将更新后的源快照提交到 main。
- 首次启动使用独立的本机存储。公开 Star 导入仅写入本机，分享链接指向 GitHub。离线 OCR 使用打包的 Tesseract.js 和简体中文、英文语言数据，相关许可见安装包 ocr 目录。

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

代码沿用 [MIT](LICENSE)。目录数据、名称、图标和软件包分别遵循各自来源的许可。

## 1.5 验收与目录维护

- 首页可直接进入传照片、磁盘清理、写作、字幕等任务。搜索结果可继续限定免安装、离线、免费或带指南，排除首个结果，并恢复筛选。新手推荐排序使用匹配度、上手难度、维护记录、评价、社区关注和教程。缺失的维护记录、评价和关注数据按中性处理，评价仅反映使用反馈，不代表稳定性实测或安全认证。
- 通过 Actions 的「生成可审核的 Windows 目录更新」手动触发更新。工作流只读取 ScoopInstaller/Extras 的 JSON 元数据，不运行清单脚本。根据 GitHub Release 来源、开源许可证标识和仓库 ID 筛选去重，复用既有翻译，再用本地 Argos 模型翻译新增简介。人工检查 review.json 后将 data/windows.json.gz 纳入主线，后续构建自动分发变化的分片。未配置定时任务。
- 新增项目使用中文词组、口语规则和原文检索。语义索引独立更新，旧索引未训练的项目可能缺少向量匹配。应用名与许可证来自上游，要以原项目最新说明为准。
- CI 在 Android 模拟器安装调试包并断网打开详情，在 Windows 运行打包程序检查首屏、搜索和详情，保留截图。Android unsigned 是待签名的发行构建，不能直接安装。未附带个人签名证书或密钥。
