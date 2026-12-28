"""Optional CPU-only batch translation of short index descriptions with an Argos model."""

import hashlib
import json
import re
import sys
from pathlib import Path

import ctranslate2
import sentencepiece

from server.store import db

root = Path(sys.argv[1])
model = ctranslate2.Translator(str(root / "model"), compute_type="int8", intra_threads=4)
sp = sentencepiece.SentencePieceProcessor(model_file=str(root / "sentencepiece.model"))
with db() as c:
    rows = [json.loads(row[0]) for row in c.execute("select doc from apps")]
todo = sorted(
    {x["desc"][:175] for x in rows if "editor" not in x and not re.search("[一-鿿]", x["desc"])},
    key=len,
)
print(len(todo), flush=True)
with open("data/zh.tsv", "w", encoding="utf8") as out:
    for pos in range(0, len(todo), 64):
        batch = todo[pos : pos + 64]
        tokens = sp.encode(batch, out_type=str)
        results = model.translate_batch(
            tokens,
            beam_size=2,
            max_decoding_length=min(108, 2 * max(map(len, tokens)) + 12),
            no_repeat_ngram_size=4,
        )
        for src, res in zip(batch, results):
            result = (
                sp.decode(res.hypotheses[0])
                .replace("\t", " ")
                .replace("\n", " ")
                .replace("▁", "")
                .strip()
                .rstrip("。")
                .strip()
            )
            if re.search("[一-鿿]", result):
                print(
                    hashlib.sha256(src.encode()).hexdigest()[:16],
                    result,
                    file=out,
                    sep="\t",
                )
        if pos % 640 == 0:
            print(pos, result, flush=True)
            out.flush()
