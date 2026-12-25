"""Where places stand among places like them, by engine/facts.py and engine/opening.py, for test/peers.mjs to compare with the
Worker's own. MANY=700 takes ten times as many of each kind."""
import json
import os
import random
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine.opening import Openings

openings = Openings(sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True))
made = openings.made
random.seed(int(os.environ.get("SEED", 5)))
many = int(os.environ.get("MANY", 70))


def spent(p):
    """What the page's own line about all spending stands on."""
    q = made.places[p["pk"]]
    year = made.edition(q)
    mine = made.column("", year)[0].get(p["pk"]) if year else None
    found, of = made.peers(q, *made.column("", year)) if mine else (None, None)
    return found and dict(mine=mine, middle=sorted(found)[len(found) // 2], among=len(found), of=of, below=sum(v < mine for v in found) / len(found))


said = []
for key, kinds in (("spending", ("city", "town", "county")), ("police", ("city", "town")), ("debt", ("city", "county")),
                   ("people", ("city", "town", "county")), ("students", ("school",)), ("per_student", ("school",))):
    schools = kinds == ("school",)
    pool = [p for p in openings.places.values() if p["kind"] in kinds and made.size(p) and (schools or made.size(p) >= 2500)]
    for p in random.sample(pool, many) + sorted(pool, key=lambda p: -made.size(p))[:25]:
        s = spent(p) if key == "spending" else openings.standing(p, key)
        said.append(dict(id=p["id"], key=key, **(dict(mine=s["mine"], middle=s["middle"], among=s["among"], of=s["of"], below=round(s["below"] * s["among"])) if s else {})))
json.dump(said, sys.stdout)
