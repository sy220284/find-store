"""Extract traceable mentions, separate from verified device support."""
import re
from pathlib import Path

VOCAB = (Path(__file__).resolve().parents[1]/"data/capabilities.txt").read_text().split()
LABELS = {k.lower(): k for k in VOCAB}
# Factor shared prefixes so each text position tests only the relevant suffixes.
def pattern():
    groups = {}
    for token in sorted(LABELS, key=len, reverse=True):
        groups.setdefault(token[0], []).append(re.escape(token[1:]))
    return re.compile("|".join(re.escape(k)+"(?:"+"|".join(v)+")" for k,v in groups.items()))


PATTERN = pattern()


def attach(doc):
    evidence = {}
    for key in ("summary","desc","tags","title"):
        for match in PATTERN.finditer((doc.get(key) or "").lower()):
            prefix=match.string[max(0,match.start()-12):match.start()]
            if re.search(r"不支持|尚未|暂不|不具备|计划|将来|即将|拟增加|待实现",prefix):
                continue
            label=LABELS[match[0].lower()]
            evidence.setdefault(label, key)
    if evidence:
        doc["capabilities"]=evidence
