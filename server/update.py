"""Manual refresh. Persist observations to compare against the same day last week."""

import logging
import sys
import time

from fastapi import HTTPException

from .github import refresh
from .store import db, init


def run(count=40):
    init()
    with db() as c:
        ids = [
            r[0]
            for r in c.execute(
                """select id from apps order by
     coalesce(json_extract(doc,'$.observed'),0) < ? desc,
     json_extract(doc,'$.editor') is null, coalesce(json_extract(doc,'$.observed'),0),
     json_extract(doc,'$.editor'), id limit ?""",
                (time.time() - 86400, count),
            )
        ]
    for i in ids:
        try:
            refresh(i)
        except HTTPException as e:
            logging.warning("%s: %s", i, e.detail)
            if e.status_code == 429:
                break
        time.sleep(0.25)


if __name__ == "__main__":
    run(int(sys.argv[1]) if len(sys.argv) > 1 else 40)
