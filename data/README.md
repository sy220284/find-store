# GitHub 项目目录

项目元数据只读取 GitHub 公开仓库和其中维护的项目清单。完整清单地址见 [scripts/sources.py](../scripts/sources.py)，解析和筛选规则见 [scripts/lists.py](../scripts/lists.py) 与 [scripts/expand.py](../scripts/expand.py)。目录不含外部软件商店的包信息、截图和下载入口。GitHub 上的清单可能过时，仓库链接和平台标签不代表可直接安装。

## 维护方式

- featured.tsv 收录人工整理的用途、适用平台、步骤与限制。平台缩写见 server/store.py。难度从 0 到 4 对应网页、安装、配置、部署与专业使用。
- extra 下的 32 个压缩分片按仓库路径去重，使用 GitHub 的 Android、Linux、macOS、iOS 应用清单、技术周刊、专题清单与项目榜单。Obsidian 插件及主题需要宿主程序。上游标明未经人工审核的插件默认不参与常规推荐与同类推荐。
- popularity.json.gz 保存 GitHub Ranking 的星数与最后提交日期快照。实时 GitHub 观测优先。没有数据的项目不补造评分或增长。
- semantic.npz 从本次发布的仓库简介训练双语词表和精选向量，其他条目启动时投影。机器译文只供发现参考，未逐条人工复核。更新分片时一并重建索引。
- 旧客户端读取兼容分类，1.6 起优先使用 categoryV2。升级后服务端事务替换公共目录，保留 GitHub 观测、用户收藏和评价。未收录的旧条目可能只保留收藏 ID。

## 重建

仅维护者需要本地安装 PyYAML、ctranslate2、sentencepiece 和 scikit-learn，并准备本地英文转中文 Argos 模型。用干净的临时目录保存原始资料和译文缓存，避免混用历史数据。下载清单会取上游当前版本，数量随时间而变。安卓分组发生变化时需核对中文分组。

```sh
python -m scripts.sources /tmp/store-input
python -m scripts.expand /tmp/store-input /path/to/translate-en_zh-1_9 /tmp/github-translations.jsonl
python -m scripts.semantic
python -m unittest discover -s tests -v
npm --prefix web run standalone
STANDALONE=1 python tests/browser.py
```

目录、译文、项目名称与标识遵循各自上游许可。翻译使用基于 OPUS-MT 的 Argos Translate 英中模型，模型作者 Jörg Tiedemann 与 Santhosh Thottingal，许可 CC BY 4.0。模型权重不随应用发布。

### 仓库时间

在已授权访问 GitHub 公开仓库的环境运行 `python -m scripts.timeline --limit 2000 --batch 150`，批次成功后原子保存至 `data/timeline.json.gz`。重复执行会跳过近 30 天已核对的项目。临时错误保留旧记录，额度不足时停止。仓库创建、最后推送、仓库信息更新分别取自 GitHub 的 createdAt、pushedAt、updatedAt，日期以 UTC 为准。正式版时间来自正式发布记录。生成独立版后用 `python -m scripts.coverage` 检查实际分片的日期覆盖和重复仓库。

### 分类独立复核

生成独立版后运行 `python -m scripts.category_eval export --file sample.jsonl`。默认从每个一级分类抽 20 条，打乱次序，不提供预测标签。独立复核者依据项目原文填写每行 label，取值为现有一级分类。保持目录、抽样参数和其余字段不变，在安装 scikit-learn 的开发环境执行 `python -m scripts.category_eval score --file sample.jsonl`。缺项、重复、资料变化都会停止评分。开发自检用 `python -m scripts.category_eval diagnose`，它只比较现有目录标签，不能证明实际准确率。

### 从 GitHub 补全资料与复测

使用登录过的 gh CLI。仅在需要补充资料时运行以下命令，按批保存进度，额度不足时暂停。

- `python -m scripts.digests` 补查 Release 文件。仓库身份、版本、地址、文件名与大小一致才接受上游 SHA-256。
- `python -m scripts.screens` 按仓库 ID 查找 Android 截图，中文优先，引用固定提交，去除相同的 Git 文件。候选路径不代表已人工审核。
- `npm --prefix web run standalone` 重新打包，再用 `python -m scripts.coverage` 检查分片和实际覆盖率。
- `python -m scripts.search_benchmark` 与 `FULL_SEARCH=1 STANDALONE=1 python tests/browser.py` 分别复测服务端、离线端。测试需要先安装 Playwright 及 Chromium。discovery.tsv 是 50 组需求的 500 条开发样本，判断前三项是否包含指定候选，不衡量其他返回项的相关性，不可替代独立人工盲测。

capabilities.txt 中的词条与 capability_aliases.txt 中的英文短语用于识别资料中提到的功能。保留命中的字段，不据此断言收费、平台、兼容性或完整支持。

### 补查既有仓库缺少的正式版本

在已获 GitHub 公开数据读取权限的环境中运行 `python -m scripts.backfill --limit 500 --batch 75`。按稳定 ID 查询尚无观测的项目，优先核对桌面与手机软件。一次仅运行一个会写入 observations.json.gz 的采集命令。完成一批即原子保存，重复执行会跳过已有记录。遇到授权或额度限制时暂停。归档、不可见、未审核插件及自托管项目不在这次补查范围内。

执行 `npm --prefix web run standalone` 后运行 `python -m scripts.coverage`。分别核对独立项目数、有正式版本的安装应用、带安装文件的安装应用及有摘要的文件数。项目类型推断会保留原始命中词与来源。按文件格式生成的安装说明与按功能提供的场景建议均不计入专门教程。
