"""Train only on distributed public metadata, never on accounts or queries."""

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from server.semantic import ARTIFACT, field_text, terms
from server.store import extra_docs, featured


def build():
    docs = {d["id"].lower(): d for d in extra_docs() if d["origin"] not in ("Obsidian", "笔记主题")}
    for d in featured():
        docs[d["id"].lower()] = d
    keys = sorted(docs)
    tf = TfidfVectorizer(
        analyzer=terms,
        min_df=4,
        max_df=0.18,
        max_features=8500,
        sublinear_tf=True,
        dtype=np.float32,
    )
    x = tf.fit_transform(field_text(docs[i]) for i in keys)
    svd = TruncatedSVD(n_components=96, n_iter=7, random_state=13)
    vectors = normalize(svd.fit_transform(x))
    # One scale per word preserves its direction. Keep weights for query projection.
    projection = svd.components_.T * tf.idf_[:, None]
    # Store curated rows and the shared vocabulary. Other rows are projected at load.
    lookup = {d["id"].lower() for d in featured()}
    indices = [i for i, k in enumerate(keys) if k in lookup]
    keys = [keys[i] for i in indices]
    vectors = vectors[indices]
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
