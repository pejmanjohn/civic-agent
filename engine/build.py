"""Assemble public records from the checked source folders.

What only national records go into is made once and kept, in build/kept: see kept.py. So a town's new budget
means its folder is checked, us.db is put together again around the national tables, and its state's database is made.
Work that doesn't wait for other work runs side by side, in four processes."""
from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import math
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing, contextmanager
from itertools import groupby
from multiprocessing import get_context
from pathlib import Path

from engine import check, contradict, council, councils, facts, kept, legislature, receipts, records, registry, rise, source, wanted
from engine.older.payments import PUBLIC, payment_rows

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
PROCESSES = 4      # GitHub's free computer has four processors.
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

CREATE TABLE notes (
  government_id TEXT NOT NULL, measure_id TEXT NOT NULL, category TEXT NOT NULL, period TEXT NOT NULL,
  kind TEXT NOT NULL, note TEXT NOT NULL,
  PRIMARY KEY (government_id, measure_id, category, period, kind)
) WITHOUT ROWID;
CREATE TABLE entries (
  source_id TEXT NOT NULL REFERENCES sources(id), id TEXT NOT NULL, government_id TEXT NOT NULL REFERENCES governments(id),
  record TEXT NOT NULL, date TEXT NOT NULL, until TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL,
  url TEXT NOT NULL, doc TEXT NOT NULL, location TEXT NOT NULL, PRIMARY KEY (source_id, id)
) WITHOUT ROWID;
CREATE INDEX entries_by_place ON entries (government_id, record, date DESC);
CREATE TABLE votes (
  source_id TEXT NOT NULL, entry TEXT NOT NULL, government_id TEXT NOT NULL, seat TEXT NOT NULL, member TEXT NOT NULL, name TEXT NOT NULL, vote TEXT NOT NULL,
  PRIMARY KEY (government_id, entry, member)) WITHOUT ROWID;
CREATE INDEX votes_by_member ON votes (government_id, member);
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


# What a contributor calls a note, and what the MCP looks for in every database.
NOTE_KIND = {"moved": "series_break", "as_filed": "likely_error", "other": "context"}


def load_payments(conn: sqlite3.Connection) -> None:
    agencies: dict[str, tuple[int, str]] = {}
    vendors: dict[str, int] = {}
    totals: dict[int, int] = {}
    kinds: dict[tuple[str, str], int] = {}
    def rows():
        for year, code, label, category, sub, name, cents, count in payment_rows(PUBLIC):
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



def governments(state):
    places = registry.places(state)
    labels = {}
    if state == "wa":
        with (ROOT / "engine/older/wa.csv").open(encoding="utf-8") as fp:
            labels = {row["id"]: row for row in csv.DictReader(fp)}
    for p in places.values():
        if p.id in labels:
            yield tuple(labels[p.id].values())
        else:
            county = ", ".join(places[c].name.removesuffix(" County") for c in p.counties if c in places)
            yield p.id, p.name, p.kind, county, p.function


def insert_source(db, item, state):
    m = item.meta
    db.execute("INSERT INTO sources VALUES (?,?,?,?,?,?,?,?,?)", (
        item.id, m["title"], m["publisher"], m["url"], m["retrieved"], m.get("data_through", ""),
        m.get("full_covers", m["covers"]), m.get("full_leaves_out", m["leaves_out"]), m.get("updates", "")))
    ids = {k: f"{item.id}/{k}" for k in item.measures}
    db.executemany("INSERT INTO measures VALUES (?,?,?,?,?,?)", (
        (ids[k], v["label"], v["basis"], v["unit"], v.get("full_definition", v["definition"]), item.id)
        for k, v in item.measures.items()))

    def figures():
        for r in source.rows(item.folder, m):
            if r["place"].partition("/")[0] != state:
                continue
            value = float(r["value"])
            if not math.isfinite(value):
                raise ValueError(f"{item.id} needs a finite value on line {r.line}")
            yield (r["place"], ids[r["measure"]], r["category"], r["period_type"], r["period"],
                   value, r["status"], r["through"])
    db.executemany("INSERT INTO figures VALUES (?,?,?,?,?,?,?,?)", figures())
    db.executemany("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", (
        (item.id, row["id"], row["place"], *(row[k] for k in source.ENTRY_FIELDS[2:])) for row in item.entries))
    db.executemany("INSERT INTO votes VALUES (?,?,?,?,?,?,?)", (
        (item.id, r["entry"], r["place"], r["seat"], r["member"], r["name"], r["vote"]) for r in council.votes(item.folder)))
    notes = item.notes
    if item.id == "wa/results-crime":
        # The published series breaks exceed the reader's 5 MB JSON limit. Only this snapshot is exempt.
        archive = item.folder / "series-notes.json.gz"
        if archive.is_symlink() or hashlib.sha256(archive.read_bytes()).hexdigest() != (
                "30bec2e2caf08964501b1d5e036f158f9b0cbe063b1678cef814070a374be8ec"):
            raise ValueError("The archived Washington crime notes changed. Add new notes in notes.json.")
        notes = notes + json.loads(gzip.decompress(archive.read_bytes()))
    db.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?)", (
        (n["place"], ids[n["measure"]], n.get("category", ""), n["period"], NOTE_KIND.get(n["kind"], n["kind"]), n["note"])
        for n in notes if n["place"].partition("/")[0] == state))


@contextmanager
def database(path, schema=""):
    """A new database, which takes its place only when it is whole."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as folder:
        temp = Path(folder) / path.name
        with closing(sqlite3.connect(temp)) as db:
            db.executescript("PRAGMA synchronous=OFF; PRAGMA cache_size=-98304; PRAGMA foreign_keys=ON;" + schema)
            yield db
            db.execute("ANALYZE")
            db.commit()
        temp.replace(path)
    print(f"Wrote {path}", flush=True)


def state_db(state, folders):
    with database(BUILD / f"{state}.db", SCHEMA) as db:
        db.executemany("INSERT INTO governments VALUES (?,?,?,?,?)", governments(state))
        for folder in folders:
            insert_source(db, source.read(folder, figures=False), state)
        if state == "wa":
            add_national(db, state)
        db.execute("CREATE INDEX figures_by_measure ON figures (measure_id, period, category, government_id, value)")
        if state == "wa":
            load_payments(db)


US_SCHEMA = """
CREATE TABLE places (pk INTEGER PRIMARY KEY, id TEXT UNIQUE, name TEXT, kind TEXT, state TEXT, county TEXT,
  population INTEGER, population_year TEXT, lat REAL, lon REAL, website TEXT, census_id TEXT, geoid TEXT,
  nces_id TEXT, function TEXT, active INTEGER);
CREATE INDEX by_state ON places(state,kind,name);
CREATE TABLE aliases (name TEXT, place INTEGER, PRIMARY KEY(name,place)) WITHOUT ROWID;
CREATE TABLE counties (county INTEGER, place INTEGER, PRIMARY KEY(county,place)) WITHOUT ROWID;
CREATE TABLE zips (zip TEXT, n INTEGER, place INTEGER, alone INTEGER, PRIMARY KEY(zip,n)) WITHOUT ROWID;
CREATE TABLE records (id TEXT PRIMARY KEY, json TEXT);
CREATE TABLE leads (place INTEGER, record TEXT, topic TEXT, title TEXT, url TEXT, updated TEXT);
CREATE INDEX leads_by_place ON leads(place,updated DESC,title);
CREATE TABLE sources (pk INTEGER PRIMARY KEY, id TEXT UNIQUE, place INTEGER, title TEXT, publisher TEXT,
  url TEXT, retrieved TEXT, covers TEXT, leaves_out TEXT, updates TEXT);
CREATE TABLE measures (pk INTEGER PRIMARY KEY, id TEXT UNIQUE, source INTEGER, record TEXT, label TEXT, unit TEXT,
  basis TEXT, definition TEXT, same_as TEXT, topic TEXT);
CREATE INDEX shared ON measures(same_as);
CREATE INDEX by_source ON measures(source);
CREATE TABLE links (place INTEGER, record TEXT, source INTEGER, none TEXT, see TEXT, PRIMARY KEY(place,record,source)) WITHOUT ROWID;
CREATE TABLE coverage (place INTEGER, record TEXT, source INTEGER, own TEXT, first_period TEXT, last_period TEXT,
  national INTEGER, elsewhere TEXT, PRIMARY KEY(place,record,source)) WITHOUT ROWID;
CREATE INDEX by_record ON coverage(record,own,place);
CREATE TABLE categories (pk INTEGER PRIMARY KEY, category TEXT UNIQUE);
CREATE TABLE periods (pk INTEGER PRIMARY KEY, period_type TEXT, period TEXT, UNIQUE(period_type,period));
CREATE TABLE editions (pk INTEGER PRIMARY KEY, status TEXT, through TEXT, doc TEXT, UNIQUE(status,through,doc));
CREATE TABLE observations (place INTEGER, measure INTEGER, category INTEGER, period INTEGER, value REAL, edition INTEGER,
  PRIMARY KEY(place,measure,category,period)) WITHOUT ROWID;
CREATE VIEW figures AS SELECT o.place,o.measure,c.category,p.period_type,p.period,o.value,e.status,e.through,e.doc
  FROM observations o JOIN categories c ON c.pk=o.category JOIN periods p ON p.pk=o.period
  JOIN editions e ON e.pk=o.edition;
CREATE TABLE notes (place INTEGER, measure INTEGER, category TEXT, period TEXT, kind TEXT, note TEXT,
  PRIMARY KEY(place,measure,category,period,kind)) WITHOUT ROWID;
CREATE TABLE entries (source INTEGER, id TEXT, place INTEGER, record TEXT, date TEXT, until TEXT, title TEXT,
  text TEXT, status TEXT, url TEXT, doc TEXT, location TEXT, PRIMARY KEY(source,id)) WITHOUT ROWID;
CREATE INDEX by_place ON entries(place,record,date);
CREATE TABLE votes (source INTEGER, entry TEXT, vote TEXT, members TEXT, PRIMARY KEY(source,entry,vote)) WITHOUT ROWID;
CREATE TABLE members (source INTEGER, member TEXT, period TEXT, name TEXT, place INTEGER, seat TEXT,
  PRIMARY KEY(source,member,period)) WITHOUT ROWID;
CREATE TABLE words (source INTEGER, bill TEXT, period TEXT, parts TEXT, words TEXT, PRIMARY KEY(source,bill,period)) WITHOUT ROWID;
CREATE TABLE cards (id TEXT PRIMARY KEY, json TEXT) WITHOUT ROWID;
"""


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def directory(db):
    places = [p for state in registry.states() for p in registry.places(state).values()]
    ids = {p.id: i for i, p in enumerate(places, 1)}
    db.executemany("INSERT INTO places VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
        (ids[p.id], p.id, p.name, p.kind, p.state, "|".join(p.counties), p.population, p.population_year,
         p.lat, p.lon, p.website, p.census_id, p.geoid, p.nces_id, p.function, int(p.active)) for p in places))
    db.executemany("INSERT INTO counties VALUES (?,?)", (
        (ids[c], ids[p.id]) for p in places for c in p.counties if c in ids))
    db.executemany("INSERT INTO zips VALUES (?,?,?,?)", (
        (code, n, ids[p], int(alone)) for code, (touched, alone) in registry.zips().items() for n, p in enumerate(touched) if p in ids))
    db.executemany("INSERT OR IGNORE INTO aliases VALUES (?,?)", (
        (registry.slug(name).replace("-", " "), ids[p.id]) for p in places
        for name in {p.name, p.id.rsplit("/", 1)[-1], p.id, p.name + " " + p.state}))
    db.executemany("INSERT INTO records VALUES (?,?)", (
        (r, encode(records.load(r))) for r in records.NAMES))
    for file in sorted((registry.FOLDER / "leads").glob("*.csv")):
        with file.open(encoding="utf-8") as stream:
            db.executemany("INSERT INTO leads VALUES (?,?,?,?,?,?)", (
                (ids[r["place"]], r["record"], r["topic"], r["title"], r["url"], r["updated"])
                for r in csv.DictReader(stream) if not councils.shut(r["url"])))
    db.executemany("INSERT INTO leads VALUES (?,?,?,?,?,?)", ((ids[r["place"]], r["record"], r["topic"], r["title"], r["url"], r["updated"]) for r in councils.leads() if r["place"] in ids))
    return places, ids


def period_key(period):
    return period.removeprefix("FY")


def catalog(db, item, ids, heads):
    m = item.meta
    owner = ids[item.place]
    national = item.place == "us"
    key = db.execute("INSERT INTO sources VALUES (NULL,?,?,?,?,?,?,?,?,?)", (
        item.id, owner, m["title"], m["publisher"], m["url"], m["retrieved"], m["covers"],
        m["leaves_out"], m.get("updates", ""))).lastrowid
    measures = {}
    for name, measure in item.measures.items():
        measures[name] = db.execute("INSERT INTO measures VALUES (NULL,?,?,?,?,?,?,?,?,?)", (
            item.id + "/" + name, key, measure["record"], measure["label"], measure["unit"], measure["basis"],
            measure["definition"], measure.get("same_as", ""), measure.get("topic", ""))).lastrowid
    spans = {}

    def cover(place, record, period):
        pair = (place, record)
        if pair not in spans:
            spans[pair] = [period, period]
        else:
            span = spans[pair]
            if period == span[0] == span[1]:
                return
            if period_key(period) < period_key(span[0]):
                span[0] = period
            if period_key(period) > period_key(span[1]):
                span[1] = period

    # A measure that can be compared with other places comes first.
    order = {name: (not m.get("same_as"), i) for i, (name, m) in enumerate(item.measures.items())}

    def head(pk, record, rank, period, question, answer):
        """The one line a lit square shows: the first measure's newest total, from the most local source."""
        # A state has many records, and one of them is about the state as a whole: "wa/spending-state", and not what an hour of home care costs.
        own = (-len(item.place), item.id.rsplit("/", 1)[-1] not in (record, record + "-state") if "/" not in item.place and pk == ids[item.place] else False)
        held = heads.get((pk, record))
        key = (own, rank)
        if held is None or key < held[0] or key == held[0] and period_key(period) > period_key(held[1]):
            heads[pk, record] = (key, period, question, answer, item.id)

    if national:
        categories = dict(db.execute("SELECT category,pk FROM categories"))
        periods = {(k, p): i for i, k, p in db.execute("SELECT * FROM periods")}
        editions = {(s, t, d): i for i, s, t, d in db.execute("SELECT * FROM editions")}
        nc, np, ne = len(categories), len(periods), len(editions)

    def figures():
        for r in source.rows(item.folder, m):
            pk = ids[r["place"]]
            measure = r["measure"]
            value = float(r["value"])
            if not math.isfinite(value):
                raise ValueError(f"{r.file}, line {r.line}: check the value and period")
            # A state's spending in a county is the state's record, not the county's.
            whose = item.measures[measure].get("whose")
            if not whose or whose == r["place"]:
                cover(pk, item.measures[measure]["record"], r["period"])
                if not national and not r["category"] and tells(value, item.measures[measure]):
                    says = item.measures[measure]
                    head(pk, says["record"], order[measure], r["period"], says["label"], (value, says["unit"], says["label"]))
            if national:
                category = categories.setdefault(r["category"], len(categories) + 1)
                period = periods.setdefault((r["period_type"], r["period"]), len(periods) + 1)
                edition = editions.setdefault((r["status"], r["through"], r["doc"]), len(editions) + 1)
                yield pk, measures[measure], category, period, value, edition

    db.executemany("INSERT INTO observations VALUES (?,?,?,?,?,?)", figures())
    if national:
        db.executemany("INSERT INTO categories VALUES (?,?)", ((i, c) for c, i in categories.items() if i > nc))
        db.executemany("INSERT INTO periods VALUES (?,?,?)", ((i, *p) for p, i in periods.items() if i > np))
        db.executemany("INSERT INTO editions VALUES (?,?,?,?)", ((i, *e) for e, i in editions.items() if i > ne))
        db.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?)", (
            (ids[n["place"]], measures[n["measure"]], n.get("category", ""), n["period"], NOTE_KIND.get(n["kind"], n["kind"]), n["note"])
            for n in item.notes))
    # A program copies all a council does. The page of the place shows the newest thing that it decided, and not its paperwork or what is only planned.
    made = m.get("adapter") and {"laws", "meetings"} & set(m["records"])
    first = None if not made else council.newest(item.entries) if "laws" in made else council.comes_next(item.entries, m.get("body", ""), m["retrieved"])
    for row in item.entries:
        pk = ids[row["place"]]
        cover(pk, row["record"], row["date"])
        if not national and (not made or row is first):
            head(pk, row["record"], (False, -1), row["date"], council.COUNTED_AS.sub("", row["title"]),
                 (f"{council.told(row['date'])}, {row['date'][:4]}, " if made and row["record"] == "meetings" else "") + facts.first_sentence(row["text"]))
        db.execute("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                   (key, row["id"], pk, *(row[k] for k in source.ENTRY_FIELDS[2:])))
    if national:
        db.executemany("INSERT INTO votes VALUES (?,?,?,?)", ((key, r["entry"], r["vote"], r["members"]) for r in source.votes(item.folder)))
        db.executemany("INSERT INTO members VALUES (?,?,?,?,?,?)", (
            (key, r["member"], r["period"], r["name"], ids[r["place"]], r["seat"]) for r in source.members(item.folder)))
        db.executemany("INSERT INTO words VALUES (?,?,?,?,?)", ((key, r["bill"], r["period"], r["parts"], r["words"]) for r in source.words(item.folder)))
    if not national:
        for pk, record in spans:
            flag = pk, record, "partial"
            heads[flag] = heads.get(flag, True) and item.partial(record)
    for record in m["records"]:
        db.execute("INSERT INTO links VALUES (?,?,?,?,?)",
                   (owner, record, key, m.get("none", ""), m.get("see", "")))
        if not spans or m.get("none"):
            db.execute("INSERT INTO coverage VALUES (?,?,?,?,?,?,?,?)",
                       (owner, record, key, "none" if m.get("none") or national else "link",
                        "", "", 0, m.get("see", "")))
    db.executemany("INSERT INTO coverage VALUES (?,?,?,?,?,?,?,?)", (
        (place, record, key, "none" if national else "loaded", first, last, int(national), "")
        for (place, record), (first, last) in spans.items()))


def cards(db, places, heads):
    notes = defaultdict(list)
    for pk, measure, category, period, kind, note in db.execute("""
        SELECT n.place,m.id,n.category,n.period,n.kind,n.note FROM notes n JOIN measures m ON m.pk=n.measure
        WHERE EXISTS (SELECT 1 FROM figures f WHERE f.place=n.place AND f.measure=n.measure
                      AND f.category=n.category AND f.period=n.period)
        ORDER BY n.place,m.id,n.category,n.period,n.kind"""):
        notes[pk].append(dict(measure=measure, category=category, period=period, kind=kind, note=note))
    leads = defaultdict(list)
    for pk, record, topic, title, url, updated in db.execute(
            """SELECT * FROM leads ORDER BY place,
               instr('budget spending payments meetings laws officials audits taxes lawsuits elections services results about', record),updated DESC,title,url"""):
        if len(leads[pk]) < 5:
            leads[pk].append(dict(record=record, topic=topic, title=title, url=url, updated=updated,
                                  status="found by machine, not checked"))
    # What a merge changes travels with the site as small files, so the national database stays as it is.
    about = {i: dict(id=i, title=t, publisher=b, url=u, retrieved=r, covers=c, leaves_out=o, updates=d)
             for i, t, b, u, r, c, o, d in db.execute(
                 "SELECT id,title,publisher,url,retrieved,covers,leaves_out,updates FROM sources WHERE id NOT LIKE 'us/%'")}
    told = {(place, sid): dict(none=none, see=see) for place, sid, none, see in db.execute(
        "SELECT l.place,s.id,l.none,l.see FROM links l JOIN sources s ON s.pk=l.source WHERE l.none<>''")}
    rows = db.execute("""SELECT c.place,c.record,s.id,c.own,c.first_period,c.last_period,c.national,c.elsewhere
                         FROM coverage c JOIN sources s ON s.pk=c.source ORDER BY c.place,c.record,c.source""")
    groups = groupby(rows, lambda r: r[0])
    current, group = next(groups, (None, ()))
    seats = legislature.Seats(db)
    for i, p in enumerate(places, 1):
        squares = {r: {} for r in records.applies(p)}
        facts_square, used = {}, {}
        if i == current:
            for _, record, sid, own, first, last, national, elsewhere in group:
                square = facts_square if record == "about" else squares.setdefault(record, {})
                if sid in about:
                    used[sid] = dict(about[sid], **told.get((i, sid), {}))
                if not square:
                    square.update(own="none", first_period="", last_period="", sources=[], national=False, elsewhere="")
                square["sources"].append(sid)
                if national:
                    square["national"] = True
                elif own == "loaded":
                    square["own"] = own
                    square["first_period"] = min(first, square["first_period"] or first, key=period_key)
                    square["last_period"] = max(last, square["last_period"], key=period_key)
                elif own == "link" and square["own"] == "none":
                    square["own"] = own
                if elsewhere:
                    square["elsewhere"] = elsewhere
            current, group = next(groups, (None, ()))
            for record, square in squares.items():
                if heads.get((i, record, "partial")):
                    square["partial"] = True
                if square.get("own") == "loaded" and (i, record) in heads:
                    _, period, question, answer, sid = heads[i, record]
                    square["say"] = dict((dict(question=question, answer=answer) if isinstance(answer, str) else
                                          dict(question=f"{question}, {spoken(period)}", answer=printed(*answer))), source=sid)
        if p.id in registry.RUN_BY:
            for record, square in squares.items():
                squares[record] = {**dict(own="none", first_period="", last_period="", sources=[], national=False), **square, "elsewhere": registry.RUN_BY[p.id]}
        lit = sum(s.get("own") == "loaded" for s in squares.values())
        sits = seats.of(p, i) if p.active else None
        yield p.id, encode(dict(id=p.id, name=p.name, kind=p.kind, state=p.state, county="|".join(p.counties),
                                population=p.population, website=p.website, **({"website_unsure": True} if p.website and p.id in registry.unsure() else {}), squares=squares, about=facts_square, sources=list(used.values()),
                                leads=leads.get(i, []), notes=notes.get(i, []), lit=lit, **({"easy": easy} if (easy := councils.easy(p.id, squares)) else {}),
                                **({"facts": [sits]} if sits else {})))


def spoken(period):
    quarter = re.fullmatch(r"(\d{4})-Q([1-4])", period)
    if quarter:
        return ("January to March", "April to June", "July to September", "October to December")[int(quarter[2]) - 1] + " " + quarter[1]
    return f"fiscal year {period[2:]}" if re.fullmatch(r"FY\d{4}", period) else period


def printed(value, unit, label=""):
    # Missouri taxes 19% of what a home is worth. A rate for each $100 "of property value" would make the bill five times too high there.
    base = "full market value" if re.search("full value", label) else "taxable value"      # New York's rates are worked out on the full value.
    if unit == "usd":
        said = f"${abs(value):,.2f}" if abs(value) < 100 and round(value, 2) % 1 else facts.money(value, exact=True)    # A tax of 55 cents on each gallon isn't $1.
        if label.startswith("Surplus or shortfall"):
            return f"A {'shortfall' if value < 0 else 'surplus'} of {said}"
        return ("-" if value < 0 else "") + said
    if unit == "percent" and re.search("property tax rate", label, re.I):    # Nobody thinks of a tax rate as 0.57402%, and nobody says four decimals.
        cents = 100 * value
        said = f"${value:,.2f}" if round(cents) >= 100 else f"{cents:.{0 if cents >= 10 else 1}f}".removesuffix(".0")
        return f"{said}{'' if said[0] == '$' else ' cent' if said == '1' else ' cents'} for each $100 of {base}"
    if unit == "percent" and re.search("sales tax", label, re.I):    # 7.75% isn't 7.8%.
        return f"{value:.4f}".rstrip("0").rstrip(".") + "%"
    if unit == "percent":
        return f"{value:.{1 if abs(value) >= 1 else 2}f}".rstrip("0").rstrip(".") + "%"
    if unit == "usd_per_1000_av":
        return f"${value:,.2f} for each $1,000 of {base}"
    text = f"{value:,.0f}" if float(value).is_integer() or value >= 100 or unit in ("people", "students") else f"{value:,.1f}"
    one, more = dict(people=("person", "people"), students=("student", "students"), fte=("full-time job", "full-time jobs"), households=("household", "households"),
                     offenses=("offense", "offenses"), claims=("claim", "claims"), minutes=("minute", "minutes")).get(unit, ("", ""))
    return f"{text} {one if text == '1' else more}".strip()


def tells(value, measure):
    """Whether a number can stand alone on a page. A yes or no is kept as 1 and 0, and nobody spends less than nothing, though some lists say so."""
    return not (measure["definition"].startswith("1 when ") or value < 0 and measure["unit"] == "usd" and not re.search("shortfall|loss|balance|change", measure["label"], re.I))


def bucket(place_id):
    """Which of 64 files in its state holds a place's card. FNV-1a, so JavaScript can work it out in one line too."""
    h = 0x811C9DC5
    for byte in place_id.encode():
        h = (h ^ byte) * 0x01000193 & 0xFFFFFFFF
    return f"{h % 64:02x}"


def write_cards(db):
    files = defaultdict(list)
    for place_id, card in db.execute("SELECT id,json FROM cards ORDER BY id"):
        files[place_id.partition("/")[0], bucket(place_id)].append(f"{json.dumps(place_id)}:{card}")
    root = BUILD / "cards"
    shutil.rmtree(root, ignore_errors=True)
    for (state, name), held in files.items():
        (root / state).mkdir(parents=True, exist_ok=True)
        (root / state / f"{name}.json").write_text("{" + ",".join(held) + "}", encoding="utf-8")
    print(f"Wrote {len(files):,} card files", flush=True)


def national_db(folders, key, left_out, release):
    """build/kept/national.db: the directory of places and every national publication, with nothing of any state or town.
    The sentences about each place and the pages about the country are made from it alone, so they stay as they are
    until a national record, the registry or the engine changes. Returns what it was made from."""
    left_out = list(left_out)
    kept.forget(kept.NATIONAL)
    with database(kept.NATIONAL, US_SCHEMA) as db:
        _, ids = directory(db)
        for folder in folders:
            db.execute("SAVEPOINT publication")
            try:
                catalog(db, source.read(folder, figures=False), ids, {})
            except (ValueError, KeyError, OSError, sqlite3.IntegrityError) as error:
                db.execute("ROLLBACK TO publication")
                if release:
                    raise
                left_out.append(source.source_id(folder))
                print(f"Skipped {source.source_id(folder)}: {error}", file=sys.stderr)
            db.execute("RELEASE publication")
        db.execute("CREATE INDEX ranking ON observations(measure,period,category,value,place)")
        contradict.write(db)
        facts.note_jumps(db, facts.Facts(db))
    made = kept.without(key, left_out)
    kept.keep(kept.NATIONAL, made)
    return made


def copy_national(db):
    """Every national publication, from the database that holds only those. Its sources and measures are numbered
    after the ones already here, as if each folder had been read in its turn. The notes on jumps are left for later,
    because the place cards are made before them. Returns what was added to the numbers of the measures."""
    s, m = (db.execute(f"SELECT coalesce(max(pk),0) FROM {table}").fetchone()[0] for table in ("sources", "measures"))
    db.execute("INSERT INTO sources SELECT pk+?,id,place,title,publisher,url,retrieved,covers,leaves_out,updates FROM national.sources ORDER BY pk", (s,))
    db.execute("INSERT INTO measures SELECT pk+?,id,source+?,record,label,unit,basis,definition,same_as,topic FROM national.measures ORDER BY pk", (m, s))
    for table in ("categories", "periods", "editions"):
        db.execute(f"INSERT INTO {table} SELECT * FROM national.{table} ORDER BY pk")
    db.execute("INSERT INTO observations SELECT place,measure+?,category,period,value,edition FROM national.observations", (m,))
    db.execute("INSERT INTO notes SELECT place,measure+?,category,period,kind,note FROM national.notes WHERE kind<>'jumps'", (m,))
    db.execute("INSERT INTO entries SELECT source+?,id,place,record,date,until,title,text,status,url,doc,location FROM national.entries", (s,))
    db.execute("INSERT INTO votes SELECT source+?,entry,vote,members FROM national.votes", (s,))
    db.execute("INSERT INTO members SELECT source+?,member,period,name,place,seat FROM national.members", (s,))
    db.execute("INSERT INTO words SELECT source+?,bill,period,parts,words FROM national.words", (s,))
    db.execute("INSERT INTO links SELECT place,record,source+?,none,see FROM national.links", (s,))
    db.execute("INSERT INTO coverage SELECT place,record,source+?,own,first_period,last_period,national,elsewhere FROM national.coverage", (s,))
    return m


def us_db(folders, made):
    """build/us.db: the national tables as they are kept, and around them what each state's and town's folder says."""
    if kept.made_from(kept.NATIONAL) != made:
        raise ValueError("The national tables in build/kept aren't the ones this build made or found. Run the build again.")
    if kept.made_from(kept.FACTS) != made:
        kept.forget(kept.FACTS)
        with database(kept.FACTS) as db, closing(sqlite3.connect(f"file:{kept.NATIONAL}?mode=ro", uri=True)) as numbers:
            facts.write(numbers, db)
        kept.keep(kept.FACTS, made)
    with database(BUILD / "us.db", US_SCHEMA) as db:
        db.execute("ATTACH DATABASE ? AS national", (str(kept.NATIONAL),))
        places, ids = directory(db)
        heads, added = {}, None
        for is_national, group in groupby(folders, lambda f: source.source_id(f).startswith("us/")):
            if is_national:
                added = copy_national(db)
            else:
                for folder in group:
                    catalog(db, source.read(folder, figures=False), ids, heads)
        db.execute("CREATE INDEX ranking ON observations(measure,period,category,value,place)")
        db.executemany("INSERT INTO cards VALUES (?,?)", cards(db, places, heads))
        write_cards(db)
        if added is not None:
            db.execute("INSERT INTO notes SELECT place,measure+?,category,period,kind,note FROM national.notes WHERE kind='jumps'", (added,))
        db.commit()
        db.execute("DETACH DATABASE national")
        db.execute("ATTACH DATABASE ? AS sentences", (str(kept.FACTS),))
        db.execute(facts.TABLE)
        db.execute("INSERT INTO facts SELECT place,json FROM sentences.facts ORDER BY place")
        db.commit()
        db.execute("DETACH DATABASE sentences")
        # A receipt, and why a tax bill rose, are made from a state's own tables too. So they are added here each time and never kept.
        receipts.write(db, folders)
        rise.write(db, folders)


def add_national(db, state):
    db.commit()
    db.execute("ATTACH DATABASE ? AS us", (str(kept.NATIONAL),))
    db.execute("""INSERT INTO sources SELECT id,title,publisher,url,retrieved,'',covers,leaves_out,updates
                  FROM us.sources WHERE id LIKE 'us/%'""")
    db.execute("""INSERT INTO measures SELECT m.id,m.label,m.basis,m.unit,m.definition,s.id
                  FROM us.measures m JOIN us.sources s ON m.source=s.pk WHERE s.id LIKE 'us/%'""")
    db.execute("""INSERT INTO figures SELECT p.id,m.id,f.category,f.period_type,f.period,f.value,f.status,f.through
                  FROM us.places p JOIN us.figures f ON f.place=p.pk JOIN us.measures m ON m.pk=f.measure
                  WHERE p.state=?""", (state,))
    db.execute("""INSERT INTO notes SELECT p.id,m.id,n.category,n.period,n.kind,n.note
                  FROM us.notes n JOIN us.places p ON p.pk=n.place JOIN us.measures m ON m.pk=n.measure
                  WHERE p.state=?""", (state,))
    db.commit()
    db.execute("DETACH DATABASE us")


def loaded(folders):
    """{record: the places whose own record of that kind is loaded}, as us.db will say it, from the states' and towns' folders alone."""
    ids, found = defaultdict(lambda: len(ids) + 1), defaultdict(list)
    with closing(sqlite3.connect(":memory:")) as db:
        db.executescript(US_SCHEMA)
        for folder in folders:
            catalog(db, source.read(folder, figures=False), ids, {})
        names = {pk: name for name, pk in ids.items()}
        for record, pk in db.execute("SELECT DISTINCT record,place FROM coverage WHERE own='loaded'"):
            found[record].append(names[pk])
    return {record: sorted(held) for record, held in sorted(found.items())}


def ask(pool, folders, keys, known):
    """Start the check of every folder that hasn't passed exactly as it is, the largest first."""
    size = lambda f: sum(p.stat().st_size for p in source.figure_files(f))
    return {f: pool.submit(check._one, f) for f in sorted(folders, key=size, reverse=True) if keys[f] not in known}


def checked(folders, asked, release):
    """The folders that pass. One that fails stops the build, unless it is national and nobody is releasing."""
    accepted = []
    for folder in folders:
        fixes = asked[folder].result().fixes if folder in asked else []
        if not fixes:
            accepted.append(folder)
            continue
        name = source.source_id(folder)
        reason = f"{name} failed {fixes[0].rule} at {fixes[0].where}. Run ./civic check {name} for details."
        if release or not name.startswith("us/"):
            raise ValueError(reason)
        print("Skipped " + reason, file=sys.stderr)
    return accepted


def in_order(pool, first=lambda item: 0):
    """A `map` that runs in the pool, starts with what `first` gives the largest number, and answers in the order asked."""
    def run(job, items):
        items = list(items)
        started = {item: pool.submit(job, item) for item in sorted(items, key=first, reverse=True)}
        return (started[item].result() for item in items)
    return run


def pages_from(made, held):
    """What the pages about the country are made from: national.db, the places where a record that one of them asks about
    is loaded, and the names of the other pages, because a page links only to pages that are there."""
    from engine import answers
    us = answers.HOMES["us"]
    others = [name for home in answers.HOMES.values() if home is not us for folder in answers.folders(home.pages)
              for name in [f"{home.id}/{folder.name}"] if answers.exists(name, us)]
    return kept.mark(made, *(encode(held.get(record, [])) for record in answers.asks(us)), *others)


def country_pages(pool, made, held):
    """The pages about the whole country, from where they are kept. Made again only when what they are made from changed."""
    from engine import answers
    kept.LOADED.write_text(encode(held), encoding="utf-8")
    made = pages_from(made, held)
    if kept.made_from(kept.US_ANSWERS) != made:
        home, new = answers.HOMES["us"], kept.US_ANSWERS.with_name("us-answers.new")
        shutil.rmtree(new, ignore_errors=True)
        longest = lambda folder: (folder / "data.py").stat().st_size if (folder / "data.py").is_file() else 0     # A guess at the slowest, so it starts first.
        national = [f for f in answers.folders(home.pages) if not answers.all_records(f)]
        failed = answers.build_home(answers.Home("us", home.pages, home.db, new), set(), in_order(pool, longest), national)
        if failed:
            sys.exit(f"{failed} answers failed")
        kept.forget(kept.US_ANSWERS)
        shutil.rmtree(kept.US_ANSWERS, ignore_errors=True)
        new.replace(kept.US_ANSWERS)
        kept.keep(kept.US_ANSWERS, made)
    else:
        print("Kept the pages about the country", flush=True)
    shutil.rmtree(answers.HOMES["us"].out, ignore_errors=True)
    shutil.copytree(kept.US_ANSWERS, answers.HOMES["us"].out)


def build(state=None, release=False):
    if release and check.blind():              # Before anything that passed earlier counts.
        raise ValueError(" ".join(check.blind()))
    started = time.perf_counter()
    said = lambda step: print(f"{step}, at {time.perf_counter() - started:.0f} seconds", flush=True)
    folders = source.folders()
    us = [f for f in folders if source.source_id(f).startswith("us/")]
    common = kept.shared()
    keys, known = kept.verdicts(folders, common), kept.passed()
    # "spawn" on every computer, as in check.many: from Python 3.14 on, Linux would talk to its helpers through a socket, and the fence lets none open.
    pool = ProcessPoolExecutor(PROCESSES, get_context("spawn"), check._share, (check.survey(),))
    try:
        # The national folders are checked first, because everything about the country waits for them and for nothing else.
        national = checked(us, ask(pool, us, keys, known), release)
        left_out = [source.source_id(f) for f in us if f not in national]
        made = kept.national_kept(common, left_out)
        making = None if made else pool.submit(national_db, national, kept.national(common), left_out, release)
        local = [f for f in folders if f not in us]
        accepted = sorted(national + checked(local, ask(pool, local, keys, known), release))
        kept.remember_passed(keys[f] for f in accepted)
        said(f"Checked {sum(keys[f] not in known for f in folders):,} of {len(folders):,} folders. The others passed before, exactly as they are")
        made = making.result() if making else made
        said("The national tables are " + ("made" if making else "kept"))
        states = defaultdict(list)
        for f in accepted:
            owner = source.source_id(f).partition("/")[0]
            if owner != "us" and (not state or owner == state):
                states[owner].append(f)
        jobs = [pool.submit(us_db, accepted, made), *(pool.submit(state_db, st, states[st]) for st in sorted(states, key=lambda st: st != "wa"))]
        if "wa" in states:
            from engine import answers, export
            country_pages(pool, made, pool.submit(loaded, [f for f in accepted if f not in us]).result())
            jobs[1].result()
            failed = answers.build_home(answers.HOMES["wa"], set(), in_order(pool))
            if failed:
                sys.exit(f"{failed} answers failed")
        for job in jobs:
            job.result()
        if "wa" in states:      # The pages about the country that read what states and towns added are made last, from us.db, and never kept.
            us = answers.HOMES["us"]
            failed = answers.build_home(us, set(), in_order(pool), [f for f in answers.folders(us.pages) if answers.all_records(f)])
            if failed:
                sys.exit(f"{failed} answers failed")
        if release and not state:
            with closing(sqlite3.connect(f"file:{BUILD / 'us.db'}?mode=ro", uri=True)) as db:
                few = facts.lost(db)
            if few:
                sys.exit("Sentences are missing on the pages. " + "; ".join(few))
        said("The databases and the answers are made")
        if "wa" in states:
            export.main()
    finally:
        pool.shutdown(cancel_futures=True)
    # The export removes files it didn't write, so these come last.
    wanted.write(BUILD, os.environ.get("CIVIC_LIVE_JSON"))
    said("Done")


def names():
    """What build/kept would be made from today, for whoever stores that folder between builds: see docs/build.md.
    It never fails: a folder that can't be read gives a name that nothing was stored under, and the build says what is wrong."""
    try:
        folders, common = source.folders(), kept.shared()
        made = kept.national(common)
        pages = pages_from(made, loaded([f for f in folders if not source.source_id(f).startswith("us/")]))
    except Exception as error:      # Whatever a stranger's folder can do to the reading of it.
        made = pages = "unreadable"
        print(error, file=sys.stderr)
    print("national=" + made)
    print("answers=" + pages)


def main(argv=None):
    parser = argparse.ArgumentParser(prog="./civic build")
    parser.add_argument("state", nargs="?", choices=registry.states())
    parser.add_argument("--release", action="store_true", help="stop on any source that fails its check")
    parser.add_argument("--kept", action="store_true", help="build nothing. Print what build/kept would be made from")
    args = parser.parse_args(argv)
    try:
        if args.kept:
            return names()
        build(args.state, args.release)
    except (ValueError, OSError, sqlite3.Error) as error:
        print(error, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
