"""Where 475 places stand among places like them, by engine/opening.py, for test/peers.mjs to compare with the Worker's own."""
import json
import random
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine.opening import Openings

openings = Openings(sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True))
random.seed(5)
said = []
for key, kinds in (("police", ("city", "town")), ("debt", ("city", "county")), ("people", ("city", "town", "county")),
                   ("students", ("school",)), ("per_student", ("school",))):
    schools = kinds == ("school",)
    pool = [p for p in openings.places.values() if p["kind"] in kinds and openings.size(p) and (schools or openings.size(p) >= 2500)]
    for p in random.sample(pool, 70) + sorted(pool, key=lambda p: -openings.size(p))[:25]:
        s = openings.standing(p, key)
        said.append(dict(id=p["id"], key=key, **(dict(mine=s["mine"], middle=s["middle"], among=s["among"], of=s["of"], below=round(s["below"] * s["among"])) if s else {})))
json.dump(said, sys.stdout)
