"""Measure the shipped shards, independently of the database and collection logs."""
import gzip
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "web/standalone/catalog"


def measure(root=ROOT):
    manifest = json.loads((root / "manifest.json").read_bytes())
    docs = []
    for name in [f"{i}.bin" for i in range(32)] + ["vectors.bin"]:
        raw = (root / name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != manifest["hashes"][name]:
            raise ValueError(name)
        if name != "vectors.bin":
            docs.extend(json.loads(gzip.decompress(raw)))
    ids = {d["id"].lower() for d in docs}
    nodes = [d["nodeId"] for d in docs if d.get("nodeId")]
    if len(ids) != len(docs) or len(nodes) != len(set(nodes)):
        raise ValueError("重复仓库")
    if len(ids) != manifest["count"]:
        raise ValueError("清单项目数与实际分片不一致")
    payload = (root / "versions.json").read_bytes()
    if hashlib.sha256(payload).hexdigest() != manifest["versionHash"]:
        raise ValueError("版本索引校验失败")
    versions = json.loads(payload)
    if versions != {d["id"].lower(): [d["version"], d.get("fetched")] for d in docs
                    if d.get("version") and not d.get("missingSince")}:
        raise ValueError("版本索引与分片不一致")
    easy = [d for d in docs if d["level"] <= 1 and not d.get("archived")
            and not d.get("unreviewed") and not d.get("missingSince")]
    known = sum(bool(set(d["platforms"]) - set(d.get("platformHints", []))) for d in docs)
    return {
        "独立项目": len(ids), "归并旧路径": sum(len(d.get("aliases", [])) for d in docs),
        "新手候选": len(easy), "Windows 新手候选": sum("W" in d["platforms"] and "W" not in d.get("platformHints", []) for d in easy),
        "平台已标注（排除纯推断）": known, "平台覆盖率": round(known * 100 / len(ids), 2),
        "专门教程": sum(bool(d.get("guide")) for d in docs),
        "有截图候选": sum(bool(d.get("screens")) for d in docs),
        "版本索引条目": len(versions),
        "项目创建日期": sum(bool(d.get("created")) for d in docs),
        "最近推送日期": sum(bool(d.get("updated")) for d in docs),
        "创建与推送日期均有": sum(bool(d.get("created") and d.get("updated")) for d in docs),
    }


if __name__ == "__main__":
    print(json.dumps(measure(), ensure_ascii=False, indent=2))
