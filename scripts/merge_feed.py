"""Merge public observations without importing executable data or rolling back fresher fields."""
import gzip
import json
from pathlib import Path

from server.store import valid


def merge(seed, previous):
    rows = json.loads(gzip.decompress(seed.read_bytes()))
    for key, row in json.loads(gzip.decompress(previous.read_bytes())).items():
        if not valid(key) or not valid(row["canonical"]) or not isinstance(row["fetched"], int):
            raise ValueError("Invalid observation")
        if row["fetched"] > rows.get(key, {}).get("fetched",0):
            rows[key] = row
    seed.write_bytes(gzip.compress(json.dumps(rows,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode(),mtime=0))


if __name__ == "__main__":
    merge(Path("data/observations.json.gz"),Path("previous.gz"))
