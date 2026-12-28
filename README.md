# Find Store · 开源应用商店

用中文描述需求，从公开项目中选软件。首页提供精选、16 类用途和专题，搜索支持常用口语、别名、平台和使用难度，也可以直接粘贴 GitHub 仓库地址。无需登录即可使用本机收藏、横向对比、项目助手和下载记录。

## 启动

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

## 运行配置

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

## 原生客户端

两个客户端都加载部署好的同源网页，第一步填写可信的 HTTPS 服务根地址。界面共用 React，安装交给原生层和操作系统。第三方外链交给浏览器。OAuth 登录建议在普通浏览器完成，嵌入式窗口未提供跨浏览器会话回传。

- Android 9 及以上。安装 JDK 21、Android SDK 35 和 Gradle 8.11.1，运行 `gradle -p android :app:assembleDebug`。产物在 android/app/build/outputs/apk/debug。使用系统 PackageInstaller，下载前确认来源、校验摘要并核对可见的旧包签名。正式分发需要自行签名。可在账户页换服务器。
- Windows x64。安装 .NET 8 SDK，运行 `dotnet publish windows/FindStore.csproj -c Release -r win-x64 --self-contained false`。复制整个 publish 目录到有 .NET 8 Desktop Runtime 和 WebView2 Runtime 的 Windows 机器。启动时按住 Shift 可换服务器。校验后保留网络区域标识并请求确认，最终以 Windows 发布者验证为准。
- 未匹配或未提供校验值时交由用户在浏览器手动处理。不要仅因开源、星数高或摘要相同就跳过系统提示。

## 验证

```sh
python -m unittest discover -s tests -v
python -m pip install playwright
python -m playwright install chromium
npm --prefix web run build
python tests/browser.py
```

浏览器测试会启动临时数据库和本机服务，可设置 CHROME_BIN 指向现有 Chromium。搜索回归用例检查指定软件能否进入前三；它衡量已知场景回归，不能替代盲测、安装成功率或真人可用性研究。

代码沿用 [MIT](LICENSE)。目录数据、名称、图标和软件包分别遵循各自来源的许可。
