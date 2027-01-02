"""Compact bilingual latent semantic index, no external calls or model files required."""

import re
from functools import lru_cache
from pathlib import Path

import numpy as np

ARTIFACT = Path(__file__).resolve().parents[1] / "data/semantic.npz"


def terms(text):
    for part in re.findall(r"[a-z0-9]{2,}|[一-鿿]+", text.lower()):
        if part.isascii():
            yield part
        else:
            for n in (2, 3):
                for start in range(len(part) - n + 1):
                    yield part[start : start + n]


def field_text(doc):
    return " ".join(
        str(doc.get(k) or "")
        for k in ("name", "title", "desc", "original", "tags", "ghdesc", "topics")
    )


class Space:
    def __init__(self, path):
        # No pickle or downloaded Python objects in the search process.
        with np.load(path, allow_pickle=False) as f:
            self.ids = f["ids"].tolist()
            self.pos = {key: i for i, key in enumerate(self.ids)}
            self.vocab = {key: i for i, key in enumerate(f["words"].tolist())}
            self.words = f["projection"].astype(np.float32)
            self.docs = f["vectors"].astype(np.float32) / 127

    def extend(self, docs):
        # Project supplementary descriptions into the same bilingual vocabulary.
        additions = []
        for doc in docs:
            k = doc["id"].lower()
            if k in self.pos:
                continue
            hits = sorted({self.vocab[t] for t in terms(field_text(doc)) if t in self.vocab})
            if not hits:
                continue
            v = self.words[hits].sum(axis=0)
            norm = np.linalg.norm(v)
            if norm < 1e-6:
                continue
            self.pos[k] = len(self.ids)
            self.ids.append(k)
            additions.append(np.rint(v / norm * 127) / 127)
        if additions:
            self.docs = np.vstack((self.docs, np.asarray(additions, dtype=np.float32)))

    def nearest(self, query="", repo="", limit=40):
        key = repo.lower()
        if key in self.pos:
            v = self.docs[self.pos[key]]
        else:
            hits = [self.vocab[t] for t in set(terms(query)) if t in self.vocab]
            if not hits:
                return {}
            v = self.words[hits].sum(axis=0)
        norm = np.linalg.norm(v)
        if norm < 1e-6:
            return {}
        scores = np.einsum("ij,j->i", self.docs, v / norm)
        return {
            self.ids[i]: float(scores[i])
            for i in np.argsort(-scores)[: limit + 1]
            if self.ids[i] != key and scores[i] >= 0.52
        }


def for_documents(documents):
    if not ARTIFACT.is_file():
        return None
    rows = list(documents)
    result = Space(ARTIFACT)
    allowed = {d["id"].lower() for d in rows}
    indices = [i for i,k in enumerate(result.ids) if k in allowed]
    result.ids = [result.ids[i] for i in indices]
    result.docs = result.docs[indices]
    result.pos = {key: i for i,key in enumerate(result.ids)}
    result.extend(rows)
    return result


@lru_cache(maxsize=1)
def space():
    from .store import db
    import json

    with db() as c:
        rows = [json.loads(r[0]) for r in c.execute("select doc from apps")]
    return for_documents(rows)
