"""Assemble public records from the checked source folders."""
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
from collections import defaultdict
from contextlib import closing, contextmanager
from itertools import groupby
from pathlib import Path

from engine import check, contradict, council, councils, facts, legislature, receipts, records, registry, rise, source, wanted
from engine.older.payments import PUBLIC, payment_rows

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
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
def database(name, schema):
    BUILD.mkdir(exist_ok=True)
    path = BUILD / f"{name}.db"
    with tempfile.TemporaryDirectory(dir=BUILD) as folder:
        temp = Path(folder) / path.name
        with closing(sqlite3.connect(temp)) as db:
            db.executescript("PRAGMA synchronous=OFF; PRAGMA cache_size=-98304; PRAGMA foreign_keys=ON;" + schema)
            yield db
            db.execute("ANALYZE")
            db.commit()
        temp.replace(path)
    print(f"Wrote {path}", flush=True)


def state_db(state, folders):
    with database(state, SCHEMA) as db:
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
        own = -len(item.place)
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
                if not national and not r["category"]:
                    says = item.measures[measure]
                    head(pk, says["record"], order[measure], r["period"], says["label"], (value, says["unit"], says["basis"] == "levy"))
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
    for row in item.entries:
        pk = ids[row["place"]]
        cover(pk, row["record"], row["date"])
        if not national:
            head(pk, row["record"], (False, -1), row["date"], row["title"], facts.first_sentence(row["text"]))
        db.execute("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                   (key, row["id"], pk, *(row[k] for k in source.ENTRY_FIELDS[2:])))
    if national:
        db.executemany("INSERT INTO votes VALUES (?,?,?,?)", ((key, r["entry"], r["vote"], r["members"]) for r in source.votes(item.folder)))
        db.executemany("INSERT INTO members VALUES (?,?,?,?,?,?)", (
            (key, r["member"], r["period"], r["name"], ids[r["place"]], r["seat"]) for r in source.members(item.folder)))
        db.executemany("INSERT INTO words VALUES (?,?,?,?,?)", ((key, r["bill"], r["period"], r["parts"], r["words"]) for r in source.words(item.folder)))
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
                                population=p.population, website=p.website, squares=squares, about=facts_square, sources=list(used.values()),
                                leads=leads.get(i, []), notes=notes.get(i, []), lit=lit, **({"easy": easy} if (easy := councils.easy(p.id, squares)) else {}),
                                **({"facts": [sits]} if sits else {})))


def spoken(period):
    return f"fiscal year {period[2:]}" if re.fullmatch(r"FY\d{4}", period) else period


def printed(value, unit, rate=False):
    if unit == "usd":
        return ("-" if value < 0 else "") + facts.money(value, exact=True)
    if unit == "percent" and rate:    # What a tax bill says. Nobody thinks of a tax rate as 0.57402%.
        dollars, _, cents = f"{value:.4f}".rstrip("0").partition(".")
        return f"${dollars}.{cents:0<2} for each $100 of property value"
    if unit == "percent":
        return f"{value:.{1 if abs(value) >= 1 else 2}f}".rstrip("0").rstrip(".") + "%"
    if unit == "usd_per_1000_av":
        return f"${value:,.2f} for each $1,000 of property value"
    text = f"{value:,.0f}" if float(value).is_integer() or value >= 100 else f"{value:,.1f}"
    words = dict(people="people", students="students", fte="full-time jobs", households="households", offenses="offenses", claims="claims", minutes="minutes")
    return f"{text} {words[unit]}" if unit in words else text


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


def us_db(folders, release):
    with database("us", US_SCHEMA) as db:
        places, ids = directory(db)
        heads = {}
        for folder in folders:
            db.execute("SAVEPOINT publication")
            try:
                item = source.read(folder, figures=False)
                catalog(db, item, ids, heads)
            except (ValueError, KeyError, OSError, sqlite3.IntegrityError) as error:
                db.execute("ROLLBACK TO publication")
                if release or not source.source_id(folder).startswith("us/"):
                    raise
                print(f"Skipped {source.source_id(folder)}: {error}", file=sys.stderr)
            db.execute("RELEASE publication")
        db.execute("CREATE INDEX ranking ON observations(measure,period,category,value,place)")
        contradict.write(db)
        db.executemany("INSERT INTO cards VALUES (?,?)", cards(db, places, heads))
        write_cards(db)
        facts.write(db)
        receipts.write(db, folders)
        rise.write(db, folders)


def add_national(db, state):
    db.execute("ATTACH DATABASE ? AS us", (str(BUILD / "us.db"),))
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


def checked(folders, release):
    accepted = []
    for folder, result in zip(folders, check.many(folders)):
        if not result.fixes:
            accepted.append(folder)
            continue
        first = result.fixes[0]
        reason = f"{result.id} failed {first.rule} at {first.where}. Run ./civic check {result.id} for details."
        if release or not result.id.startswith("us/"):
            raise ValueError(reason)
        print("Skipped " + reason, file=sys.stderr)
    return accepted


def build(state=None, release=False):
    folders = checked(source.folders(), release)
    us_db(folders, release)
    states = defaultdict(list)
    for f in folders:
        owner = source.source_id(f).partition("/")[0]
        if owner != "us" and (not state or owner == state):
            states[owner].append(f)
    for st, items in states.items():
        state_db(st, items)
        if st == "wa":
            from engine import answers, export
            answers.main()
            export.main()
    # The export removes files it didn't write, so these come last.
    wanted.write(BUILD, os.environ.get("CIVIC_LEDGER"), os.environ.get("CIVIC_LIVE_JSON"))


def main(argv=None):
    parser = argparse.ArgumentParser(prog="./civic build")
    parser.add_argument("state", nargs="?", choices=registry.states())
    parser.add_argument("--release", action="store_true", help="stop on any source that fails its check")
    args = parser.parse_args(argv)
    try:
        build(args.state, args.release)
    except (ValueError, OSError, sqlite3.Error) as error:
        print(error, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
