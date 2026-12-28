"""Train only on distributed public metadata, never on accounts or queries."""

import gzip
import json

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from server.semantic import ARTIFACT, field_text, terms
from server.store import ROOT, featured


def build():
    with gzip.open(ROOT / "data/catalog.json.gz", "rt", encoding="utf8") as f:
        docs = {d["id"].lower(): d for d in json.load(f)}
    for d in featured():
        key = d["id"].lower()
        docs[key] = {**docs.get(key, {}), **d}
    docs.pop("comfyanonymous/comfyui", None)
    keys = sorted(docs)
    tf = TfidfVectorizer(
        analyzer=terms,
        min_df=4,
        max_df=0.18,
        max_features=9500,
        sublinear_tf=True,
        dtype=np.float32,
    )
    x = tf.fit_transform(field_text(docs[i]) for i in keys)
    svd = TruncatedSVD(n_components=96, n_iter=7, random_state=13)
    vectors = normalize(svd.fit_transform(x))
    # One scale per word preserves its direction. Keep weights for query projection.
    projection = svd.components_.T * tf.idf_[:, None]
    np.savez_compressed(
        ARTIFACT,
        ids=np.asarray(keys),
        words=np.asarray(tf.get_feature_names_out().tolist()),
        projection=projection.astype("float16"),
        vectors=np.rint(vectors * 127).astype("int8"),
    )
    print(x.shape, ARTIFACT.stat().st_size)


if __name__ == "__main__":
    build()
