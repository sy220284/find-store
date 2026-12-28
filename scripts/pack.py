"""Build a deterministic initial catalogue, excluding caches and all user data."""

import gzip
import json

from server.store import ROOT, db

with db() as c:
    docs = [json.loads(r[0]) for r in c.execute("select doc from apps order by id")]
assert len(docs) > 1000
print(len(docs), sum("stars" in d for d in docs), sum(bool(d.get("shots")) for d in docs))
(ROOT / "data/catalog.json.gz").write_bytes(
    gzip.compress(json.dumps(docs, ensure_ascii=False, separators=(",", ":")).encode(), mtime=0)
)
