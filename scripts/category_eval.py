"""Export unlabelled GitHub facts, then compare classifiers on independent labels."""
import argparse
from collections import Counter, defaultdict
import gzip
import hashlib
import json
from pathlib import Path

from server.ingest import classify
from server.profile import TOPICS
from server.semantic import terms
from server.store import CATS


def facts(d):
    # No generated category, translated title, search aliases or editor ranking.
    return " ".join(d.get(k) or "" for k in ("name", "original", "desc", "topics")).strip()


def sample(docs, count, seed):
    groups = defaultdict(list)
    rank = lambda key: hashlib.sha256(f"{seed}/{key}".encode()).digest()
    for key, d in docs.items():
        if not d.get("missingSince") and not d.get("editor") and d.get("desc"):
            groups[d["cat"]].append(key)
    picked = []
    for cat in CATS:
        if len(groups[cat]) < count:
            raise ValueError(f"{cat} 样本不足")
        picked.extend(sorted(groups[cat], key=rank)[:count])
    return sorted(picked, key=lambda key: rank("shuffle/" + key))


def validate(rows, docs):
    seen = {}
    for row in rows:
        key = row["id"]
        if key in seen or key not in docs or row["facts"] != facts(docs[key]):
            raise ValueError(f"样本重复或目录已变化 {key}")
        if row["label"] not in CATS:
            raise ValueError(f"请独立标注一级分类 {key}")
        seen[key] = row["label"]
    if not seen:
        raise ValueError("空样本")
    return seen


def evaluate(docs, labels):
    import numpy as np
    from sklearn.decomposition import TruncatedSVD
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.preprocessing import normalize
    from sklearn.svm import LinearSVC

    test = [docs[k] for k in labels]
    # Do not train on the test set, aliases or exact duplicate descriptions.
    blocked = {d["desc"].strip().casefold() for d in test}
    train = [d for k,d in docs.items() if k not in labels and not d.get("missingSince")
             and d["desc"].strip().casefold() not in blocked]
    vectorizer = TfidfVectorizer(analyzer=terms, min_df=3, max_features=30000,
                                 dtype=np.float32, sublinear_tf=True)
    x = vectorizer.fit_transform(map(facts, train))
    y = [d["cat"] for d in train]
    query = vectorizer.transform(map(facts, test))
    linear = LinearSVC(random_state=19).fit(x,y).predict(query)
    svd = TruncatedSVD(n_components=96, random_state=19)
    knn = KNeighborsClassifier(n_neighbors=7, weights="distance", algorithm="brute")
    knn.fit(normalize(svd.fit_transform(x)), y)
    neighbors = knn.predict(normalize(svd.transform(query)))
    rules = [classify(facts(d)) for d in test]
    topics = []
    for d, fallback in zip(test, rules):
        matches = {TOPICS[t] for t in d.get("topics","").split() if t in TOPICS}
        topics.append(matches.pop() if len(matches)==1 else fallback)
    expected = list(labels.values())
    for name, predicted in [
        ("当前目录", [d["cat"] for d in test]), ("关键词",rules),
        ("Topics 加关键词",topics), ("TF-IDF 线性分类",linear),
        ("SVD 近邻",neighbors),
        ("三路投票", [Counter(v).most_common(1)[0][0] for v in zip(topics,linear,neighbors)]),
    ]:
        hits = sum(a==b for a,b in zip(expected,predicted))
        print(f"{name}  {hits}/{len(expected)}  {100*hits/len(expected):.2f}%")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["export","score","diagnose"])
    parser.add_argument("--file", type=Path)
    parser.add_argument("--count", type=int, default=20)
    parser.add_argument("--seed", default="find-store-1")
    args = parser.parse_args()
    if args.count < 1 or (args.mode!="diagnose" and not args.file):
        parser.error("请提供正数样本量和标注文件路径")
    root = Path(__file__).resolve().parents[1] / "web/standalone/catalog"
    docs = {d["id"].lower():d for i in range(32)
            for d in json.loads(gzip.decompress((root/f"{i}.bin").read_bytes()))}
    for doc in docs.values():
        doc["cat"] = doc.get("categoryV2",doc["cat"])
    keys = sample(docs,args.count,args.seed)
    if args.mode=="export":
        with args.file.open("x",encoding="utf-8") as out:
            for k in keys:
                print(json.dumps(dict(id=k,facts=facts(docs[k]),label=""),ensure_ascii=False),file=out)
    elif args.mode=="score":
        labels = validate(map(json.loads,args.file.read_text(encoding="utf-8").splitlines()),docs)
        if set(labels)!=set(keys):
            raise ValueError("独立样本不完整，请核对抽样参数和目录版本")
        evaluate(docs,labels)
    else:
        print("仅比较与已有目录标签的一致性，不作为人工盲测准确率")
        evaluate(docs,{k:docs[k]["cat"] for k in keys})
