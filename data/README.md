# 项目目录的来源与边界

初始目录取自 2026 年 12 月 28 日的公开数据。按 GitHub 仓库路径合并，不能把合并结果视为逐款实测。第三方元数据、译文及外部图片不纳入本仓库代码的 MIT 授权。

| 文件 | 内容 |
|---|---|
| featured.tsv | 编辑整理的中文功能名、任务标签、支持平台、上手步骤及限制。平台字母见 server/store.py，0 到 4 依次为网页、安装、配置、部署、专业使用 |
| catalog.json.gz | 初始项目档案。数据源链接在每条记录的 sourceURL、url 或 id 中。保存上游图片地址，不包含安装文件和图片本体 |
| zh.tsv | 短简介译文缓存，按原文前 175 个字符的 SHA-256 摘要前 16 位查找。只用于翻译匹配，不能用于校验安装包 |

数据来自 [F-Droid 主目录](https://f-droid.org/repo/index-v1.jar)、[Homebrew Formulae](https://formulae.brew.sh/api/formula.json)、[Homebrew Casks](https://formulae.brew.sh/api/cask.json) 和项目自己的 GitHub 页面。F-Droid 短简介和截图由各软件作者和 [F-Droid 贡献者](https://gitlab.com/fdroid/fdroiddata) 提供，目录只用于发现。Homebrew 元数据由 [homebrew-core](https://github.com/Homebrew/homebrew-core) 和 [homebrew-cask](https://github.com/Homebrew/homebrew-cask) 贡献者维护，参见各自的 [BSD 2-Clause](https://github.com/Homebrew/homebrew-core/blob/main/LICENSE.txt) 与 [BSD 2-Clause](https://github.com/Homebrew/homebrew-cask/blob/main/LICENSE.txt) 许可。使用、再发布或更新时请保留各自来源和许可。

初始英文摘要用 Argos Translate 的 translate-en_zh 1.9 模型在本机翻译。原模型为 Jörg Tiedemann 和 Santhosh Thottingal 的 OPUS-MT（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。机器翻译会误解短语及专名，请参照原文。没有把模型权重打包进应用。

## 重建

在空的独立数据库中执行以下命令。省略可选的模型处理可复用已有翻译，新条目在缺少对应译文时保留原文。实际条目数取决于当天上游数据。

```sh
export STORE_DB="$PWD/catalog-build.sqlite"
python -m server.ingest
python -m server.update 48
python -m scripts.pack
```

若要重译，在第一次导入后安装 ctranslate2 和 sentencepiece，用 `python -m scripts.translate /path/to/translate-en_zh-1_9` 处理含 model 目录及 sentencepiece.model 的本地模型包，再次导入目录。运行前保留现有译文缓存。应用仅按需加载压缩目录，无需部署翻译引擎。

## 本地语义索引

`semantic.npz` 由当前公开目录和精选说明在本机生成。TF-IDF 使用英文词及中文两至三字组合，截断 SVD 得到 96 维表示。项目向量按行归一化后量化成 int8，查询投影使用 float16。在线查询在本机按余弦相似度召回，再应用平台、易用性等条件。使用同一表示和功能词重合度选择详情页的相似应用。

更新压缩目录后，可用 `python -m pip install scikit-learn==1.8.0` 和 `python -m scripts.semantic` 重建。重启服务加载新索引。未重建时新增项目仍能参与关键词、分类和意图检索。小语料、罕见功能及多重否定可能导致不相关结果。
