"""Work out every number in the answers about the whole country again, and print them for the Worker.

Usage: python3 -I -B scripts/national.py <build folder>. An answer that hasn't changed since the last time, against the
same database, comes from <build folder>/replayed.
"""
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[2])]
from engine.answers import NATIONAL_VIEW, PLACEHOLDER
from snapshot import document

# The view the answers read, with every value it hands out written down.
READ = "o.value,"
VIEW = NATIONAL_VIEW.replace(READ, "record_input('us/' || m.name, t.period_type, t.period, o.value) AS value,")


def replay(build, path):
    page = json.loads(path.read_text(encoding="utf-8"))
    database = (build / "us.db").resolve()
    seen = [path.read_bytes(), VIEW.encode(), str((database.stat().st_size, database.stat().st_mtime_ns)).encode(),
            *(Path(__file__).with_name(name).read_bytes() for name in ("national.py", "snapshot.py"))]
    kept = build / "replayed" / (hashlib.sha256(b"\0".join(seen)).hexdigest() + ".json")
    if kept.is_file():
        return json.loads(kept.read_text(encoding="utf-8"))
    db = sqlite3.connect(f"file:{database}?mode=ro", uri=True)
    inputs = set()

    def record(measure, kind, period, value):
        inputs.add((measure, kind, period))
        return value

    db.create_function("record_input", 4, record)
    db.executescript(VIEW)
    sources = {r[0]: dict(title=r[1], url=r[2], retrieved_at=r[3]) for r in db.execute("SELECT id,title,url,retrieved FROM sources")}
    made = document(db, page, sources, inputs, set())
    figures = page["figures"]
    made["not_found"] = [PLACEHOLDER.sub(lambda m: figures[m[1]]["display"], text) for text in page.get("not_found", ())]
    # Where the line about one place is. The site keeps a few hundred places in each file, in the order of their addresses.
    made["here"] = [dict(id=b["id"], question=b.get("question") or page["question"], kinds=b["kinds"], held=b["held"], states={k: v["say"] for k, v in b["states"].items()})
                    for b in page["places"].values()] if page.get("places") else []
    kept.parent.mkdir(exist_ok=True)
    kept.write_text(json.dumps(made, ensure_ascii=False), encoding="utf-8")
    return made


def main(build):
    if READ not in NATIONAL_VIEW:
        raise ValueError("The view of the national answers changed. Check VIEW in scripts/national.py")
    paths = sorted((build / "answers/us").glob("*.json"))
    with ProcessPoolExecutor(4) as pool:
        json.dump(list(pool.map(replay, [build] * len(paths), paths)), sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
