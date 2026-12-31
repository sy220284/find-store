"""Reproducible expanded task benchmark. Authored examples, not human blind labels."""
from pathlib import Path
import argparse
import tempfile
import json
import time
import math
from server import store
from server.search import index

ROOT=Path(__file__).resolve().parents[1]/"tests"


def samples():
    def read(name):
        for line in (ROOT/f"{name}.tsv").read_text(encoding="utf8").splitlines():
            names,*queries=line.split("|")
            for query in queries:
                yield names.split(","),query
    old={q for name in ("queries","holdout") for _,q in read(name)}
    rows=list(read("discovery"))
    keys={q for _,q in rows}
    if len(rows)!=len(keys) or len(keys)<500 or keys.intersection(old):
        raise ValueError("测试集不足或与回归样本重复")
    return rows


def bench():
    rows=samples()
    output=[]
    with tempfile.TemporaryDirectory() as folder:
        store.DB=str(Path(folder)/"catalog.sqlite")
        store.init()
        index.snapshot()
        for names,q in rows:
            start=time.perf_counter()
            results=index.find(q=q,limit=3)
            elapsed=(time.perf_counter()-start)*1000
            names_found=[d["name"] for d in results["items"]]
            output.append(dict(query=q,expected=names,found=names_found,
                               hit=bool(set(names).intersection(names_found)),ms=round(elapsed,2)))
    return output


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--details",type=Path)
    args=parser.parse_args()
    output=bench()
    if args.details:
        args.details.write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding="utf8")
    hits=sum(row["hit"] for row in output)
    p95=sorted(row["ms"] for row in output)[math.ceil(.95*len(output))-1]
    print(f"服务端 Top3 {hits}/{len(output)}，P95 {p95} ms")
