"""Merge public observations without importing executable data or rolling back fresher fields."""
import gzip
import json
import re
from copy import deepcopy
from pathlib import Path

from server.store import valid


def merge(seed, previous):
    rows = json.loads(gzip.decompress(seed.read_bytes()))
    for key, row in json.loads(gzip.decompress(previous.read_bytes())).items():
        if not valid(key) or not valid(row["canonical"]) or not isinstance(row["fetched"], int):
            raise ValueError("Invalid observation")
        local = rows.get(key, {})
        if not local:
            rows[key] = row
            continue
        if local.get("nodeId") and row.get("nodeId") and local["nodeId"] != row["nodeId"]:
            raise ValueError("Observation identity conflict: " + key)
        newer, older = (row, local) if row["fetched"] > local["fetched"] else (local, row)
        combined = deepcopy(newer)
        if not combined.get("nodeId") and older.get("nodeId"):
            combined["nodeId"] = older["nodeId"]
        # Docs have their own observation clock. Equal times prefer the seed.
        freshest_docs = row if row.get("docsFetched",0) > local.get("docsFetched",0) else local
        for field in ("summary","screens","docsFetched"):
            combined.pop(field,None)
            if field in freshest_docs:
                combined[field] = freshest_docs[field]
        history = {**older.get("history",{}), **newer.get("history",{})}
        if history:
            combined["history"] = history
        missed = max(local.get("missed",0), row.get("missed",0))
        if missed > combined["fetched"]:
            combined["missed"] = missed
        else:
            combined.pop("missed",None)
        a,b = combined.get("release"), older.get("release")
        if a and b and a.get("tag_name") == b.get("tag_name"):
            digests = {(x.get("name"),x.get("size"),x.get("browser_download_url")):x.get("digest") for x in b.get("assets",[])}
            for asset in a.get("assets",[]):
                digest = digests.get((asset.get("name"),asset.get("size"),asset.get("browser_download_url")))
                if not asset.get("digest") and re.fullmatch(r"sha256:[a-f0-9]{64}",digest or ""):
                    asset["digest"] = digest
        rows[key] = combined
    seed.write_bytes(gzip.compress(json.dumps(rows,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode(),mtime=0))


if __name__ == "__main__":
    merge(Path("data/observations.json.gz"),Path("previous.gz"))
