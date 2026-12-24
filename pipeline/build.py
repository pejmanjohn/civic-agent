"""Check every source against the contract and write build/public-money.db."""

from __future__ import annotations

import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from contract import BASES, FIGURE_FIELDS, ROOT, SOURCES, problems, read_source  # noqa: E402
from privacy import LABEL, organization  # noqa: E402
from public_payments import PAYMENTS, PUBLIC, payment_rows  # noqa: E402

BUILD = ROOT / "build"
DB = BUILD / "public-money.db"

SCHEMA = """
CREATE TABLE sources (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, publisher TEXT NOT NULL, url TEXT NOT NULL,
  retrieved_at TEXT NOT NULL, data_through TEXT NOT NULL, covers TEXT NOT NULL,
  leaves_out TEXT NOT NULL, update_cadence TEXT NOT NULL
);
CREATE TABLE governments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, county TEXT NOT NULL, detail TEXT NOT NULL
);
CREATE TABLE measures (
  id TEXT PRIMARY KEY, label TEXT NOT NULL, basis TEXT NOT NULL, unit TEXT NOT NULL,
  definition TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES sources(id)
);
CREATE TABLE figures (
  government_id TEXT NOT NULL REFERENCES governments(id),
  measure_id TEXT NOT NULL REFERENCES measures(id),
  category TEXT NOT NULL, period_type TEXT NOT NULL, period TEXT NOT NULL,
  value REAL NOT NULL, status TEXT NOT NULL, data_through TEXT NOT NULL,
  PRIMARY KEY (government_id, measure_id, category, period_type, period)
) WITHOUT ROWID;
CREATE INDEX figures_by_measure ON figures (measure_id, period, category, government_id, value);
CREATE TABLE notes (
  government_id TEXT NOT NULL, measure_id TEXT NOT NULL, category TEXT NOT NULL, period TEXT NOT NULL,
  kind TEXT NOT NULL, note TEXT NOT NULL,
  PRIMARY KEY (government_id, measure_id, category, period, kind)
) WITHOUT ROWID;
CREATE TABLE agencies (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL);
CREATE TABLE vendors (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, total REAL NOT NULL);
CREATE TABLE payment_kinds (id INTEGER PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL, UNIQUE (category, subcategory));
CREATE TABLE payment_rows (
  fiscal_year INTEGER NOT NULL, agency_id INTEGER NOT NULL, kind_id INTEGER NOT NULL, vendor_id INTEGER NOT NULL,
  amount REAL NOT NULL, payments INTEGER NOT NULL
);
CREATE VIEW payments AS
  SELECT p.fiscal_year, a.code AS agency_code, a.name AS agency, k.category, k.subcategory,
         v.name AS vendor, p.amount, p.payments
  FROM payment_rows p JOIN agencies a ON a.id = p.agency_id
  JOIN payment_kinds k ON k.id = p.kind_id JOIN vendors v ON v.id = p.vendor_id;
"""


def main() -> None:
    parsed = [read_source(p.parent) for p in sorted(SOURCES.glob("*/source.json"))]
    if not parsed:
        sys.exit("No sources found in pipeline/sources")
    found = problems(parsed)
    if found:
        sys.exit("\n".join(found[:60]) + f"\n{len(found)} problems. Nothing was written.")
    for item in parsed:
        if item["source"]["id"] == "state_payments":
            for row in (*item["figures"], *item["notes"]):
                if row["measure_id"] == "state_payments_vendor" and row["category"] != LABEL and not organization(row["category"]):
                    sys.exit(f"Unreviewed {row['period']} payment label. Rebuild the source with the privacy rule.")

    BUILD.mkdir(exist_ok=True)
    temp = DB.with_suffix(".tmp")
    temp.unlink(missing_ok=True)
    conn = sqlite3.connect(temp)
    conn.executescript("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;" + SCHEMA)
    governments: dict[str, dict] = {}
    for item in parsed:
        source = item["source"]
        conn.execute(
            "INSERT INTO sources VALUES (:id,:title,:publisher,:url,:retrieved_at,:data_through,:covers,:leaves_out,:update_cadence)",
            source,
        )
        for gov in item["governments"]:
            merged = governments.setdefault(gov["id"], {"detail": "", **gov})
            for name in ("detail", "county"):  # a blank from one source never hides another's value
                merged[name] = merged[name] or gov.get(name, "")
    conn.executemany("INSERT INTO governments VALUES (:id,:name,:kind,:county,:detail)", governments.values())
    for item in parsed:
        conn.executemany("INSERT INTO measures VALUES (:id,:label,:basis,:unit,:definition,:source_id)", item["measures"])
        conn.executemany(
            f"INSERT INTO figures VALUES ({','.join('?' * len(FIGURE_FIELDS))})",
            ([float(row[f]) if f == "value" else row[f] for f in FIGURE_FIELDS] for row in item["figures"]),
        )
    conn.executemany(
        "INSERT INTO notes VALUES (:government_id,:measure_id,:category,:period,:kind,:note)",
        [note for item in parsed for note in (*item["notes"], *series_breaks(item))],
    )
    load_payments(conn)
    conn.commit()
    conn.execute("ANALYZE")
    conn.commit()
    for table in ("sources", "governments", "measures", "figures", "notes", "vendors", "payment_rows"):
        print(f"{table:14} {conn.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0]:>10,}")
    conn.close()
    temp.replace(DB)
    print(f"Wrote {DB.relative_to(ROOT)} ({DB.stat().st_size / 1e6:.0f} MB). Bases: {', '.join(BASES)}")


def series_breaks(item: dict) -> list[dict]:
    """Flag filed service or revenue lines that jump fourfold in a year. Filers recode often."""
    if item["source"]["id"] != "sao_filings":
        return []
    flagged = {(n["government_id"], n["measure_id"], n["category"], n["period"]) for n in item["notes"]}
    values = {
        (r["government_id"], r["measure_id"], r["category"], int(r["period"])): float(r["value"])
        for r in item["figures"]
        if r["measure_id"] in {"sao_spending", "sao_revenue"} and r["period"].isdigit()
    }
    notes = []
    for (gov, measure, category, year), before in values.items():
        after = values.get((gov, measure, category, year + 1))
        if after is None or not category or (gov, measure, category, str(year + 1)) in flagged:
            continue
        low, high = sorted((abs(before), abs(after)))
        if high > 1_000_000 and high > 4 * max(low, 1):
            notes.append({
                "government_id": gov, "measure_id": measure, "category": category,
                "period": str(year + 1), "kind": "series_break",
                "note": f"This line changed more than fourfold from {year}. Filers sometimes move costs "
                        "between lines, so check before calling it a real change.",
            })
    return notes


def load_payments(conn: sqlite3.Connection) -> None:
    agencies: dict[str, tuple[int, str]] = {}
    vendors: dict[str, int] = {}
    totals: dict[int, int] = {}
    kinds: dict[tuple[str, str], int] = {}
    path = PAYMENTS if PAYMENTS.exists() else PUBLIC
    if not path.is_file():
        sys.exit("Missing payments. Restore pipeline/sources/state_payments/payments_public.csv.gz.")
    print(f"Using {'private' if path == PAYMENTS else 'public'} payments from {path.relative_to(ROOT)}")

    def rows():
        for year, code, label, category, sub, name, cents, count in payment_rows(path, private=path == PAYMENTS):
            agency = agencies.setdefault(code, (len(agencies) + 1, label))[0]
            vendor = vendors.setdefault(name, len(vendors) + 1)
            kind = kinds.setdefault((category, sub), len(kinds) + 1)
            totals[vendor] = totals.get(vendor, 0) + cents
            yield int(year), agency, kind, vendor, cents / 100, count

    conn.executemany("INSERT INTO payment_rows VALUES (?,?,?,?,?,?)", rows())
    conn.executemany("INSERT INTO agencies VALUES (?,?,?)", ((i, code, name) for code, (i, name) in agencies.items()))
    conn.executemany("INSERT INTO vendors VALUES (?,?,?)", ((i, name, totals[i] / 100) for name, i in vendors.items()))
    conn.executemany("INSERT INTO payment_kinds VALUES (?,?,?)", ((i, c, s) for (c, s), i in kinds.items()))
    conn.executescript(
        "CREATE INDEX payment_by_vendor ON payment_rows (vendor_id, fiscal_year);"
        "CREATE INDEX payment_by_agency ON payment_rows (agency_id, fiscal_year);"
        "CREATE INDEX vendors_by_total ON vendors (total DESC);"
    )


if __name__ == "__main__":
    main()
