"""Measure the shipped shards, independently of the database and collection logs."""
import gzip
import hashlib
import json
import struct
import math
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
    vector=gzip.decompress((root/"vectors.bin").read_bytes())
    size=struct.unpack_from("<I",vector)[0]
    keys,words=json.loads(vector[4:4+size])
    start=4+size+len(keys)*96
    if len(vector)!=start+len(words)*96*4 or len(set(keys))!=len(keys) or set(keys)-ids or len(set(words))!=len(words):
        raise ValueError("语义索引与目录身份不一致")
    if not all(math.isfinite(v[0]) for v in struct.iter_unpack("<f",vector[start:])):
        raise ValueError("语义投影有无效数值")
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
    installable=[d for d in docs if d.get("kind")=="安装应用"]
    return {
        "使用方式待核实":sum(d.get("kind")=="待核实" for d in docs),
        "使用方式含推断依据":sum(bool(d.get("kindEvidence")) for d in docs),
        "含上游中文简介":sum(bool(d.get("descriptionZh")) for d in docs),
        "安装应用":len(installable),
        "安装应用有版本":sum(bool(d.get("version")) for d in installable),
        "安装应用有文件":sum(bool(d.get("packages")) for d in installable),
        "有安装文件的项目":sum(bool(d.get("packages")) for d in docs),
        "含校验值的项目":sum(any(a.get("digest") for a in d.get("packages",[])) for d in docs),
        "功能词条实际命中":len({k for d in docs for k in d.get("capabilities",{})}),
        "有功能线索的项目":sum(bool(d.get("capabilities")) for d in docs),
        "安装文件":sum(len(d.get("packages",[])) for d in docs),
        "具备官方摘要的文件":sum(bool(a.get("digest")) for d in docs for a in d.get("packages",[])),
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
