"""Checksums of a build, and whether two builds are the same. For anyone who changes how the build works.

    python3 -I scripts/sums.py make build before.json     every file's SHA-256, and every table's, with its rows as they are stored
    python3 -I scripts/sums.py same before.json after.json     stops with 1 when a file or a table differs

A database counts as the same when every table is. build/kept is left out: it is the build's memory, not a result."""
import hashlib, json, sqlite3, sys
from pathlib import Path


def tables(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    found = {"(schema)": hashlib.sha256(repr(db.execute("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY name").fetchall()).encode()).hexdigest()}
    for name, sql in db.execute("SELECT name,sql FROM sqlite_master WHERE type='table'").fetchall():
        digest, n = hashlib.sha256(), 0
        for row in db.execute(f'SELECT {"" if "WITHOUT ROWID" in (sql or "") else "rowid,"}* FROM "{name}"'):
            digest.update(repr(row).encode())
            n += 1
        found[name] = f"{n} rows {digest.hexdigest()}"
    db.close()
    return found


def make(root, out):
    root, found = Path(root), {}
    for p in sorted(root.rglob("*")):
        name = p.relative_to(root).as_posix()
        if p.is_file() and name.split("/")[0] != "kept":
            found[name] = {"sha256": hashlib.sha256(p.read_bytes()).hexdigest(), **({"tables": tables(p)} if name.endswith(".db") else {})}
    Path(out).write_text(json.dumps(found, indent=0, sort_keys=True))
    print(f"{len(found):,} files, {sum('tables' in f for f in found.values())} databases with {sum(len(f['tables']) - 1 for f in found.values() if 'tables' in f)} tables -> {out}")


def same(a, b):
    a, b = (json.loads(Path(p).read_text()) for p in (a, b))
    bad, bytes_only = [], []
    for name in sorted(set(a) | set(b)):
        if name not in a or name not in b:
            bad.append(f"only in {'A' if name in a else 'B'}: {name}")
        elif "tables" in a[name]:
            ta, tb = a[name]["tables"], b[name]["tables"]
            bad += [f"{name}, table {t}: {ta.get(t)} | {tb.get(t)}" for t in sorted(set(ta) | set(tb)) if ta.get(t) != tb.get(t)]
            if a[name]["sha256"] != b[name]["sha256"]:
                bytes_only.append(name)
        elif a[name]["sha256"] != b[name]["sha256"]:
            bad.append(f"different: {name}")
    dbs = [n for n in a if "tables" in a[n]]
    print(f"{len(a):,} and {len(b):,} files. {len(dbs)} databases, {sum(len(a[n]['tables']) - 1 for n in dbs)} tables. "
          f"Databases with every table the same and other bytes in the file: {', '.join(bytes_only) or 'none'}")
    print("\n".join(bad[:40]))
    print("SAME" if not bad else f"{len(bad)} DIFFERENCES")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(make(*sys.argv[2:4]) if sys.argv[1] == "make" else same(*sys.argv[2:4]))
