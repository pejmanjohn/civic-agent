"""A state's total and a town's own record competing for the same line on its card."""
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine import build, registry, source


def merged(place, record, gap, shape):
    db = sqlite3.connect(":memory:")
    db.executescript(build.US_SCHEMA)
    state = place.state
    ids, heads = {place.id: 1, state: 2}, {}
    meta = dict(title="Report", publisher="Clerk", url="https://example.gov/", retrieved="2026-12-01",
                covers="One year", leaves_out="Other years", records=[record])
    measure = dict(record=record, basis="actual", unit="usd", definition="A charge", label="Charge")
    sid = f"{place.id}/{record}-{gap}"
    for owner, kind in ((state, "total"), (place.id, shape)):
        folder = source.PLACES / kind / owner / record
        folder.mkdir(parents=True, exist_ok=True)
        item = source.Source(f"{state}/{record}" if owner == state else sid, owner, record, folder, meta, {})
        if kind == "entry":
            item.entries.append(dict.fromkeys(source.ENTRY_FIELDS, "") | dict(id="one", place=place.id, record=record,
                                date="2026-11-01", title="One item", text="Something happened.", status="done"))
        else:
            item.measures = {"cost": measure}
            category = "Cart" if kind == "categories" else ""
            (folder / "figures.csv").write_text(",".join(source.FIGURE_FIELDS) + "\n" +
                                               f"{place.id},cost,{category},calendar_year,2026,10,final,,\n")
        build.catalog(db, item, ids, heads)
    assert db.execute("SELECT own FROM coverage WHERE place=1 AND source=2").fetchone() == ("loaded",)
    card = json.loads(next(build.cards(db, [place], heads))[1])
    db.close()
    return dict(card=card, source=sid, gap=gap, record=record, shape=shape)


gaps = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as tmp:
    source.PLACES = Path(tmp).resolve()
    places = [registry.places(state)[name] for state, name in [("wa", "wa/mercer-island"), ("tx", "tx/marfa")]]
    json.dump([merged(p, record, gap, shape) for p in places for gap, record in gaps
               for shape in ("categories", "entry", "total")], sys.stdout)
