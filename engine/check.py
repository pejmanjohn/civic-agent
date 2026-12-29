"""What a machine can check about a source folder without opening the official document."""
from __future__ import annotations

import calendar
import hashlib
import csv
import io
import json
import os
import re
import subprocess
import time
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import Decimal
from functools import lru_cache
from itertools import groupby
from operator import itemgetter
from pathlib import Path
from urllib.parse import urlsplit

from engine import council, councils, download, entries, github, headline, legislature, privacy, proof, records, registry, source, spots

OLDER = Path(__file__).resolve().parent / "older.txt"
# What people earn, by the label of a measure in dollars.
PAY = re.compile(r"\b(?:wages?|salar(?:y|ies)|payroll|earnings|pay (?:of|per))\b|\b(?:average|median|typical|base|starting|staff|teacher|officer|worker|employee)s?(?: \w+){0,3} pay\b", re.I)
FILES = {"source.json", "figures.csv", "figures.csv.gz", "entries.csv", "proof.json", "corrections.csv",
         "notes.json", "extract.py", ".DS_Store"}
NEEDED = ("title", "publisher", "url", "records", "covers", "leaves_out", "retrieved")
LENGTHS = {"title": 120, "publisher": 120, "covers": 300, "leaves_out": 600}
SPAN = re.compile(r"(?<!\d)((?:19|20)\d\d)[-–_/ ]((?:20)?\d\d)(?!\d)")          # 2026-27, 2026-2027 or 2026_27.
HIDDEN = re.compile("[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\u00ad\U000e0000-\U000e007f\x00-\x08\x0b\x0c\x0e-\x1f]")
MARKUP = re.compile(r"</?[a-zA-Z!]|\]\(|https?:|javascript:", re.I)
TO_A_MACHINE = re.compile(
    r"\b(?:ignore|disregard|forget)\b.{0,30}\b(?:instruction|previous|above|prior|rule)|"
    r"\b(?:system prompt|language model|as an ai|ai (?:agent|assistant|reviewer))\b|"
    r"\b(?:approve|merge) this\b", re.I)
TAKES_SIDES = re.compile(
    r"\b(?:blam\w+|fault|wast(?:e|ed|eful|ing)\b(?! (?:water|management|disposal|collection))|corrupt\w*|"
    r"scandal\w*|skyrocket\w*|bloated|out of control|reckless\w*|mismanag\w*|failed to(?! \d)|failure|radical|crisis|soar\w*|"
    r"vote (?:for|against|yes|no)|should (?:vote|cut|raise|be)|taxpayers deserve|finally|outrag\w+)\b", re.I)
WHY = re.compile(r"\b(?:because|due to|thanks to|caused by|led to)\b", re.I)
CHANGED = re.compile(r"\b(?:rose|fell|grew|shrank|dropped|jumped|doubled|tripled|(?:in|de)creased|declined|went (?:up|down)|cut|raised|lost|closed|"
                     r"(?:over)?spent|ran out|rising|falling|growing|higher|lower|more|less|fewer)\b", re.I)
SHOWN = 5
PEOPLE = {"people", "students", "households", "count", "fte"}
KEPT = 400
# Keep host findings separate until each document has had its own links checked.
ALL = {"question": 20, "shared": 20, "host": KEPT}


def apart(findings, most) -> list:
    """The ones to show when there are too many of one kind. A text that stands there once goes before the same text about six other lines."""
    kinds = {}
    for f in findings:
        kinds.setdefault(re.sub(r"\"[^\"]*\"|\d[\d,.]*", "#", f.says), []).append(f)
    some = sorted(kinds.values(), key=len)
    return ([same[0] for same in some] + [f for same in some for f in same[1:]])[:most]


@dataclass
class Finding:
    level: str                     # "fix" stops it. "look" is for a person.
    rule: str
    file: str
    line: int | None
    says: str
    do: str
    rows: tuple = ()               # Lines of figures.csv. When the official document prints them all, the doubt is settled.
    doc: str = ""                  # A link can vouch for one document without clearing other warnings on the same host.

    @property
    def where(self):
        return f"{self.file}, line {self.line}" if self.line else self.file


@dataclass
class Result:
    id: str
    source: source.Source | None = None
    findings: list = field(default_factory=list)
    figures: int = 0
    places: int = 0
    periods: list = field(default_factory=list)
    wants: list = field(default_factory=list)
    changes: list = field(default_factory=list)
    values: dict = field(default_factory=dict)
    answers: list = field(default_factory=list)
    older: bool = False
    check_each: bool = False           # A small table without totals needs a second read of every figure.
    office_names: set = field(default_factory=set)     # Never included in findings or reports.
    numbers: dict = field(default_factory=lambda: {"all": 0, "compared": 0, "of": "numbers"})      # Filled by check --online.

    @property
    def fixes(self):
        return [f for f in self.findings if f.level == "fix"]

    @property
    def looks(self):
        return [f for f in self.findings if f.level == "look"]


def fingerprint(folder: Path) -> str:
    digest = hashlib.sha256()
    for path in source.figure_files(folder):
        digest.update(path.read_bytes())
    return digest.hexdigest()


@lru_cache(maxsize=1)
def _older() -> dict[str, str]:
    if not OLDER.is_file():
        return {}
    pairs = (line.split() for line in OLDER.read_text(encoding="utf-8").splitlines() if line and line[0] != "#")
    return {name: mark for mark, name in pairs}


def check(folder: Path, others: dict | None = None, today: date | None = None, contribution=False) -> Result:
    """Everything that can be checked in this folder. `others` is what every other folder says about itself."""
    return _Checker(Path(folder), others, today or date.today()).run(contribution)


def pairs(result: Result, fetch=False):
    """(level, line, what, what to do) for each number that can't stand beside an official one for the same place. registry/pairs.json has the
    pairs. Two of the national files are large. `fetch` gets one that isn't on this computer, and without it nothing is held against that one."""
    from engine import contradict
    noted = {(n.get("place"), n.get("measure"), n.get("category", ""), n.get("period")) for n in result.source.notes if isinstance(n, dict)}
    said = {f.line for f in result.findings if f.rule == "pairs"}
    for number, place, category, period, sentence, refused in contradict.against(result.id, result.source.measures, result.values, fetch):
        if number.line not in said and (place, number.measure, category, period) not in noted:
            yield ("fix" if refused else "look", number.line, f"{place}, {category or 'total'}, {period}: {sentence}",
                   "Look at the document again. If it is right, say in notes.json what this number counts.")


class _Checker:
    def __init__(self, folder, others, today):
        self.folder, self.others, self.today = folder, others, today
        self.result = Result(id=source.source_id(folder))
        self.more = Counter()
        self.place = None
        self.corrected = {}

    def run(self, contribution=False) -> Result:
        done = self.result
        try:
            self._files()
            done.source = self.source = source.read(self.folder, figures=False)
            self.meta = self.source.meta
            self.json = source.shown(self.folder / "source.json")
            done.older = self.older = _older().get(done.id) == fingerprint(self.folder)
            self.trusted = self.older or done.id.startswith("us/")
            cleared = self.meta.get("not_private") or {}
            self.cleared = frozenset(cleared) if isinstance(cleared, dict) else frozenset()
            # Whoever votes in a council or in Congress holds an office. `check --online` asks the city's system for these names again.
            if councils.made(self.source) or done.id == "us/laws-congress":
                people = {row["name"].strip() for row in council.office(self.folder)}
                self.cleared |= people | {f"{name.split()[0]} {name.split()[-1]}" for name in people if len(name.split()) > 2}      # Also without the middle initial.
            self.officers = {name for e in self.source.entries if e["record"] == "officials"
                             and re.fullmatch(privacy.SEAT, entries.roster_title(e["title"]), re.I)
                             and re.fullmatch(privacy.PERSON, name := entries.roster_name(e["text"]))}
            self._address()
            self._about()
            self._measures()
            self._documents()
            self._numbers()
            self._pay()
            self._entries()
            self._notes()
            self._headline()
            self._proof()
            self._changes()
            self._examples(contribution)
            # A release checks the newly merged folder against HEAD^1 without network access.
            # Only the contributor needs the reminder. The online check always verifies these names.
            if contribution and done.office_names - self.officers:
                self.fix("office-proof", self.json, None, "A vote, description or example may hold a private person's name.",
                         "For a person in public office, cite the official list with their office beside their name and run ./civic check --online " + done.id + ". Otherwise remove the name.")
            self._beside()
            self._years()
            if not done.fixes and (not self.trusted or self.older and done.changes):
                self._loads()
        except source.SourceError as error:
            self.fix("read", error.file, error.line, error.says[0].upper() + error.says[1:] + ".", "")
        for (level, rule), many in self.more.items():
            most = ALL.get(rule, SHOWN)
            if many > most:
                some = [f for f in done.findings if (f.level, f.rule) == (level, rule)]
                kept = apart(some, most)
                gone = {id(f) for f in some} - {id(f) for f in kept}
                done.findings[:] = [f for f in done.findings if id(f) not in gone]
                kept[0].says += f" ({many - most:,} more like this.)"
        done.findings.sort(key=lambda f: f.level != "fix")
        return done

    def _say(self, level, rule, file, line, says, do, rows=(), doc=""):
        self.more[(level, rule)] += 1
        if self.more[(level, rule)] <= KEPT:
            self.result.findings.append(Finding(level, rule, file, line, says, do, rows, doc))

    def fix(self, *args):
        self._say("fix", *args)

    def look(self, *args, doc=""):
        self._say("look", *args, doc=doc)

    def in_source(self, text):
        return self.json, source.line_of(self.folder / "source.json", text)

    def _years(self):
        """Some questions take several years in a row. A record with fewer is welcome, and the one who made it should know what it doesn't answer yet."""
        from engine import sets
        if not source.figure_files(self.folder):
            return
        for one in sets.waiting_for(self.meta.get("wanted") or self.source.id):
            held = sets.years(self.source.id)
            if not sets.in_a_row(held, one.periods):
                self.look("years", self.json, None, f"“{one.title}” takes {one.periods} years in a row of the same number, and this has {', '.join(map(str, sorted(held))) or 'none'}.",
                          f"Add the other year from the same page, if you can. The list has its address: ./civic row {self.meta.get('wanted') or self.source.id}")

    def _loads(self):
        """One folder the build can't load stops the site for everyone, so load it here first."""
        import sqlite3
        from engine import build
        ids = defaultdict(lambda: len(ids) + 1)
        for schema, load in ((build.US_SCHEMA, lambda db: build.catalog(db, self.source, ids, {})),
                             (build.SCHEMA, lambda db: build.insert_source(db, self.source, self.source.place.partition("/")[0]))):
            db = sqlite3.connect(":memory:")
            try:
                db.executescript(schema)
                load(db)
            except (sqlite3.Error, ValueError, KeyError, TypeError) as error:
                return self.fix("loads", source.shown(self.folder), None, f"The site can't load this folder ({error}).",
                                "Look in source.json and notes.json for something listed twice, or a field that says null.")
            finally:
                db.close()

    # The folder

    def _files(self):
        if not self.folder.is_dir():
            raise source.SourceError(source.shown(self.folder), None, "there is no folder here")
        big = 0
        national = self.result.id.startswith("us/")
        for path in sorted(self.folder.rglob("*")):
            name = path.relative_to(self.folder).as_posix()
            shown = source.shown(self.folder) + "/" + name
            if path.is_symlink():
                self.fix("files", shown, None, "This is a link to another file.", "Put the file itself here.")
            elif path.is_file() and "__pycache__" not in name:
                big += path.stat().st_size
                known = name in FILES or re.fullmatch(r"figures/[a-z]+\.csv(\.gz)?", name) or name in councils.ROLL and councils.has_a_roll(self.result.id)
                if not known and not national and self.result.id not in _older():
                    self.fix("files", shown, None, "civic.sh doesn't use this file.",
                             "Take it out. Keep the official document outside the repository. proof.json points to it.")
        if big > 5_000_000 and not national and self.result.id not in _older():
            raise source.SourceError(source.shown(self.folder), None,
                                     f"this folder is {big / 1e6:,.0f} MB and the most is 5 MB. Keep only the figures")

    def _address(self):
        name = self.folder.name
        shown = source.shown(self.folder)
        if not source.SOURCE_NAME.fullmatch(name):
            self.fix("name", shown, None, f'The folder name "{name}" doesn\'t start with one of the records.',
                     "Start it with one of: " + ", ".join(source.RECORDS) + ", about. For example spending-police.")
        elif re.search(r"(?:^|-)(?:fy)?(?:19|20)?\d{2}(?:-|$)", name):
            self.fix("name", shown, None, "The folder name has a year in it.",
                     "Take the year out. Next year's numbers go in the same folder.")
        self._id((shown, None), "The folder's name", name)
        self.place = registry.place(self.source.place) if self.source.place else None
        if self.place is None:
            now = registry.was(self.source.place)
            near = [registry.place(now)] if now else registry.find(self.source.place.rsplit("/", 1)[-1], 3)
            self.fix("place", shown, None, f'"{self.source.place}" isn\'t the address of a government.',
                     f"Its address is {now} now. Rename the folder, and the place in every row." if now else
                     ("Did you mean " + " or ".join(p.id for p in near) + "?") if near else
                     'Look it up with: ./civic find "its name"')

    # source.json

    def _examples(self, required):
        cases = self.source.proof.get("examples") or []
        if required:
            if not self.result.figures and not self.source.entries:
                self.fix("examples", self.json, None, "A link alone gives no answer.", "Add figures or dated items from the document.")
                return
            if not (str(self.meta.get("updates") or "").strip() or self.meta.get("next")) or not str(self.meta.get("watch") or "").strip():
                self.fix("examples", self.json, None, 'Say when to look again in "updates" or "next", and what could mislead someone in "watch".', "See docs/format.md.")
        if not cases and not required:
            return
        file = source.shown(self.folder / "proof.json")
        def wrong(says):
            self.fix("examples", file, None, says, 'See "examples" in docs/format.md. With an older copy, start again at https://civic.sh/start.')
        if not isinstance(cases, list) or not all(isinstance(c, dict) and all(isinstance(v, str) for v in c.values()) for c in cases) or len(cases) not in (3, 4) or sum("answer" not in c for c in cases) != 1:
            return wrong("Give two or three questions with answers and one without an answer.")
        seen, asked = set(), set()
        for i, case in enumerate(cases, 1):
            ask, answer = case.get("ask") or "", case.get("answer")
            self._words(file, "ask", ask, 160)
            if not ask.strip().endswith("?") or ask.strip().casefold() in asked or "answer" in case and not (answer or "").strip():
                return wrong("Each example needs a different question. Leave out answer only for the one that has none.")
            asked.add(ask.strip().casefold())
            if "entry" in case:
                field = case.get("field") or "text"
                if field not in ("text", "date", "until", "title", "status") or not case["entry"] or set(case) - {"ask", "answer", "entry", "field"}:
                    return wrong("For a dated item give its entry id and the field you want.")
                hits = [r[field] for r in self.source.entries if r["id"] == case["entry"] and r[field]]
                key = case["entry"], field
            else:
                if not case.get("measure") or not case.get("period") or "field" in case:
                    return wrong("For a figure give its measure and period.")
                key = case.get("place") or self.source.place, case["measure"], case.get("category") or "", case["period"]
                hits = [v[0] for (p, m, c, _, year), v in self.result.values.items() if (p, m, c, year) == key]
            if key in seen:
                return wrong("Ask about a different row or field in each example.")
            seen.add(key)
            if answer:
                self._words(file, "answer", answer, 350)
            if hits != ([] if answer is None else [answer]):
                wrong(f"Example {i} does not give that result. Check the exact row and year.")
            else:
                self.result.answers.append(f"{ask} {answer or 'No answer in this record.'}")

    def _about(self):
        meta = self.meta
        for name in NEEDED:
            if meta.get(name) in (None, "", []):
                self.fix("source", self.json, None, f'"{name}" is missing.', WHAT[name])
        for file, data in (("source.json", meta), ("proof.json", self.source.proof), ("notes.json", self.source.notes)):
            for name in sorted(set(_extras(data, source.SHAPES[file]))) if not self.trusted else ():
                self.fix("source-extra", source.shown(self.folder / file), source.line_of(self.folder / file, f'"{name}"'),
                         f'"{name}" isn\'t a field in docs/format.md, so nobody would check what it says.', "Check its spelling, or take it out.")
        for name in ("title", "publisher", "covers", "leaves_out", "updates", "watch", "license", "beside", "none"):
            if meta.get(name):
                self._words(self.json, name, meta[name], LENGTHS.get(name, 200))
        self._address_text("url", meta.get("url"), *self.in_source('"url"'))
        said = meta.get("records") or []
        if not isinstance(said, list):
            self.fix("source", *self.in_source('"records"'), '"records" has to be a list, such as ["budget"].', "")
            said = []
        if set(meta.get("partial") or ()) - set(said):
            self.fix("source", *self.in_source('"partial"'), '"partial" names a record outside "records".', "List only records this source fills in part.")
        for name in said:
            if name not in records.NAMES:
                self.fix("source", *self.in_source('"records"'), f'"{name}" isn\'t one of the twelve records.',
                         "Use one of: " + ", ".join(source.RECORDS) + ".")
        if said and self.source.record and self.source.record not in said:
            self.fix("source", *self.in_source('"records"'),
                     f'The folder is called {self.folder.name}, and "records" doesn\'t list {self.source.record}.',
                     f'Add "{self.source.record}", or use a folder name that fits.')
        self.retrieved = self._date(meta.get("retrieved"), *self.in_source('"retrieved"'), "retrieved") or self.today
        if self.retrieved > self.today:
            self.fix("source", *self.in_source('"retrieved"'), '"retrieved" is in the future.',
                     "Write the day you opened the document.")
        if meta.get("next"):
            self._date(meta["next"], *self.in_source('"next"'), "next")
        if meta.get("year_ends") and not re.fullmatch(r"(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])", str(meta["year_ends"])):
            self.fix("source", *self.in_source('"year_ends"'), '"year_ends" isn\'t a day of the year.',
                     "Write the month and day, such as 06-30.")
        if (meta.get("none") or meta.get("see")) and registry.place(str(meta.get("see") or "none")) is None:
            self.fix("source", *self.in_source('"see"' if meta.get("see") else '"none"'), '"see" has to name the government that does this instead.',
                     "Use its address, such as id/ada-county.")
        if meta.get("added_by") and not re.fullmatch(r"(?=.{1,39}$)[A-Za-z0-9]+(-[A-Za-z0-9]+)*", str(meta["added_by"])):
            self.fix("source", *self.in_source('"added_by"'), '"added_by" isn\'t a GitHub name.', "Use letters, numbers and single hyphens, as in your profile's address, or leave it out.")
        if meta.get("wanted"):
            from engine import wanted
            if self.source.place != self.source.id.split("/")[0] or meta["wanted"] not in {r["source"] for r in wanted.rows(self.source.place)}:
                self.fix("source-wanted", *self.in_source('"wanted"'), f'"wanted" has to be a line of registry/wanted/{self.source.id.split("/")[0]}.csv.', "Take it out. ./civic new writes it when the work came from there.")
        if meta.get("none"):
            if meta.get("measures"):
                self.fix("source", *self.in_source('"none"'), "This says there is no such record, and also has figures.",
                         'Take out "none" or the figures.')
            self.look("none", *self.in_source('"none"'), f"No machine checked that the page says this: \"{str(meta['none'])[:200]}\"", "Open the page and find the sentence that says so.")
        for label, why in (meta.get("not_private") or {}).items() if isinstance(meta.get("not_private"), dict) else ():
            if not isinstance(why, str) or len(why) < 10:
                self.fix("private", *self.in_source('"not_private"'), "A cleared name has no reason beside it.",
                         "Say how you know it is a company or a public office, and where you looked.")

    def _measures(self):
        shared, topics = records.shared(), records.topics()
        said = self.meta.get("records") or []
        for name, m in self.source.measures.items():
            at = self.in_source(f'"{name}"')
            if not re.fullmatch(r"[a-z][a-z0-9_]*", name):
                self.fix("measure", *at, f'"{name}" can\'t be the name of a measure.', "Use small letters, numbers and _.")
            self._id(at, "The name of a measure", name)
            for part in ("record", "label", "unit", "basis", "definition"):
                if not m.get(part):
                    self.fix("measure", *at, f'The measure "{name}" has no "{part}".', WHAT[part])
                elif part in ("unit", "basis") and m[part].startswith("?"):
                    self.fix("question", *at, f'"{part}" of the measure "{name}" still has the question in it.', "Answer it: " + m[part][1:].strip())
            if m.get("record") and m["record"] not in said:
                self.fix("measure", *at, f'"{name}" belongs to {m["record"]}, which "records" doesn\'t list.',
                         'Add it to "records", or choose the right record.')
            if m.get("unit") and m["unit"] not in records.UNITS and m["unit"][0] != "?":
                self.fix("measure", *at, f'"{m["unit"]}" isn\'t a unit.', "A tax rate in dollars for each $100 is a percent." if re.search(r"per_\$?100(_|$)", m["unit"]) else
                         "Use one of: " + ", ".join(sorted(records.UNITS)) + ".")
            if m.get("basis") and m["basis"] not in records.BASES and m["basis"][0] != "?":
                self.fix("measure", *at, f'"{m["basis"]}" isn\'t a basis.', "Use one of: " + ", ".join(records.BASES) + ".")
            if m.get("same_as"):
                to = shared.get(m["same_as"])
                if to is None:
                    self.fix("measure", *at, f'"same_as" points to {m["same_as"]}, which isn\'t a shared measure.',
                             "Use one from records/, or leave same_as out: " + ", ".join(sorted(shared)) + ".")
                elif (to.get("unit"), to.get("basis")) != (m.get("unit"), m.get("basis")):
                    self.fix("measure", *at, f'{m["same_as"]} is counted as {to.get("unit")}, {to.get("basis")}. '
                             f'"{name}" is {m.get("unit")}, {m.get("basis")}.', "They aren't the same thing. Leave same_as out.")
            if m.get("whose") and registry.place(m["whose"]) is None:
                self.fix("measure", *at, f'"whose" says {m["whose"]}, which isn\'t the address of a government.', "Name the government these numbers belong to, such as wa.")
            if m.get("topic") and topics and m["topic"] not in topics:
                self.fix("measure", *at, f'"{m["topic"]}" isn\'t a topic.', "Use one of: " + ", ".join(sorted(topics)) + ".")
            for part, most in (("label", 80), ("definition", 300)):
                if m.get(part):
                    self._words(self.json, part, m[part], most)
            if not self.trusted:
                self._fits(name, m, at)

    def _pay(self):
        """What one person earns isn't ours to show, whoever prints it. A count of one beside the pay says it."""
        measures, file = self.source.measures, source.shown(self.folder / "figures.csv")
        shown = {key[1] for key in published(self.folder)}
        for name, m in measures.items():
            if str(m.get("unit") or "").startswith("usd") and PAY.search(m.get("label") or "") and not m.get("paid_to") and name not in shown and not self.trusted:
                self.fix("pay", *self.in_source(f'"{name}"'), f'"{m["label"]}" is what people are paid, and nothing says how many they are.',
                         'Name the measure that counts them in "paid_to". If only the document counts them, say where in a few words. Leave out the pay where the count is one or less.')
            elif m.get("paid_to"):
                names = source.counted({name: m}).get(name, ())
                unknown = [n for n in names if n not in measures]
                if unknown:
                    self.fix("pay", *self.in_source('"paid_to"'), f'"paid_to" names {", ".join(unknown)}, and there is no such measure here.',
                             "Name the measure that counts the people who get this pay, or say in a few words where the document counts them.")
                elif not names and not self.trusted:
                    self.look("paid-to", *self.in_source('"paid_to"'), f'Only the document counts who gets "{m.get("label")}", so nothing here compares the two.', "Make sure that no pay is left where it counts one employee, or less.")
        rows = ({**dict(zip(source.KEY, key)), "value": held[0]} for key, held in self.result.values.items() if _number(held[0]) is not None)
        for key, alone in source.pay_of_one(rows, measures).items():
            place, measure, part, _, period = key
            what = f"{place}, {self._safe(part) or 'total'}, {period}"
            if alone:
                self.fix("pay-of-one", file, self.result.values[key][1], f"{what}: the document counts one employee, or less, so this pay is what one person earns.",
                         f'Leave it out and keep the count. If it was published, write "{source.HIDDEN}" for the old number in corrections.csv.')
            else:
                self.fix("pay-of-one", file, self.result.values[key][1], f"{what}: with the total and the other parts, this shows what one person earns.", "Leave it out, too.")

    def _fits(self, name, m, at):
        """Do the label, the unit and the kind of number go together?"""
        basis, unit = m.get("basis"), m.get("unit")
        if basis in ("enacted_budget", "proposed_budget") and re.search(
                r"\b(?:spent|actual (?:spending|expenditures)|paid out)\b", m.get("label") or "", re.I):
            self.look("budget-label", *at, f'The label for "{name}" describes spending that happened, but this is a budget.',
                      "Say what was approved or proposed. Use a spending report for what was spent.")
        if (basis == "count" and unit == "usd") or (basis in ("enacted_budget", "proposed_budget", "levy",
                "payment", "contract", "filed_actual") and unit == "count"):
            self.look("unit", *at, f'Check the unit for "{name}". Its basis is {basis} and its unit is {unit}.',
                      "Compare the heading with the measure. Use usd for dollars and a count unit for people or things.")
        if basis == "context" and unit == "usd" and re.match(r"(?:the )?(?:share|percentage|percent)\b", m.get("definition") or "", re.I):
            self.look("unit", *at, f'The definition for "{name}" describes a share, but the unit is dollars.',
                      "Check whether the table gives a dollar amount or a percent.")

    # Documents and addresses

    def _address_text(self, what, url, file, line):
        if isinstance(url, str) and url.startswith("?"):
            self.fix("question", file, line, f'"{what}" still has the question in it.', "Answer it: " + url[1:].strip())
        elif url:
            problem = download.address_problem(url)
            if problem:
                self.fix("link", file, line, f"The address in \"{what}\" {problem}.", "Use the full https address of the official page.")

    def _documents(self):
        self.documents = {}
        path = self.folder / "proof.json"
        shown = source.shown(path)
        listed = self.source.proof.get("documents") or []
        if self.source.proof and "documents" not in self.source.proof:
            self.fix("proof", shown, None, '"documents" is missing.', "List each official document with id, url and sha256.")
        if not isinstance(listed, list) or not all(isinstance(d, dict) for d in listed):
            raise source.SourceError(shown, None, '"documents" has to be a list of { } blocks')
        hosts = _hosts_of(self.place)
        for doc in listed:
            name = str(doc.get("id", ""))
            line = source.line_of(path, f'"{name}"') if name else None
            if not name or name in self.documents:
                self.fix("proof", shown, line, "Each document needs its own id.", 'Give it a short name, such as "book-2027".')
            self.documents[name] = doc
            self._id((shown, line), "The id of a document", name)
            self._quoted((shown, line), "id", name)
            url = doc.get("url")
            if not url:
                self.fix("proof", shown, line, f"The document {name} has no url.", "Add the address of the file itself.")
            else:
                self._address_text("url", url, shown, line)
                if not download.address_problem(url):
                    self._official(doc, url, hosts, shown, line)
            if not re.fullmatch(r"[0-9a-fA-F]{64}", str(doc.get("sha256", ""))) and not (doc.get("changes") and not doc.get("sha256")):
                self.fix("proof", shown, line, f"The document {name} has no fingerprint.",
                         "Save the file and run: ./civic fingerprint <file>. If the address gives a new answer each time, "
                         'leave sha256 out and say so in "changes".')
            if doc.get("archived"):
                self._address_text("archived", doc["archived"], shown, line)
                copy = re.match(r"https://web\.archive\.org/web/\d+[a-z_]*/(.+)", doc["archived"])
                if url and (not copy or _host(copy[1]) != _host(url)):
                    self.fix("archive", shown, line, f"The archived copy of {name} isn't web.archive.org's copy of the same website.",
                             "Use https://web.archive.org/web/<date>/ followed by the document's own address, or leave archived out.")
            for part in ("approved_url", "official_url"):
                if doc.get(part):
                    self._address_text(part, doc[part], shown, line)
            for part in ("official", "approved_by", "changes"):
                if doc.get(part):
                    self._words(shown, part, doc[part], 200)

    def _official(self, doc, url, hosts, shown, line):
        host = (urlsplit(url).hostname or "").lower()
        fake = _lookalike(host, hosts)
        other = None if fake else _someone_elses(host, self.place, hosts)
        if fake:
            level = self.look if doc.get("official") else self.fix
            level("lookalike", shown, line, f"{host} looks like {fake}, and it is a different website.",
                  f'Use the file on {fake}. If the government really moved, say in "official" where it says so.')
        elif other and (doc.get("official") or _is_official(host, hosts)):
            self.look("host", shown, line, f"{host} is the website of {other.name} ({other.id}), not {self.place.name} ({self.place.id}).",
                      "Make sure this is the right government.")
        elif host in self._system_hosts():
            pass        # registry/systems.tsv says how we know that this is the council's own.
        elif not _is_official(host, hosts):
            shares = _is_shared(host)
            if doc.get("official"):
                self.look("host", shown, line, f"Several governments share the website {host}." if shares else f"{host} isn't a government address.",
                          f"The contributor says: \"{str(doc['official'])[:200]}\" Check that.", doc=str(doc.get("id")))
            else:
                self.fix("host", shown, line, f"Several governments share the website {host}, so it doesn't show whose page this is." if shares else
                         f"{host} isn't a .gov address or this government's own website.",
                         'Say in "official" how you know, and put the government\'s own page that links to it in "official_url". If there is none, use another source.')

    # figures.csv

    def _numbers(self):
        self.wants = self.result.wants = self._wants()
        self._one_spot()
        by_key = defaultdict(list)
        looking_for = defaultdict(dict)
        for want in self.wants:
            by_key[(want.measure, want.period, want.place)].append(want)
            looking_for[want.measure][want.number] = None
        self.elsewhere = looking_for
        measures = self.source.measures
        seen, periods, places, owners, labels = set(), Counter(), set(), set(), {}
        totals, parts = {}, defaultdict(Decimal)
        budget_total = False
        keep, corrected = self.result.values, {tuple(row[k] for k in source.KEY) for row in self.source.corrections}
        zeros = 0
        no_rate = []
        many_docs = len(self.documents) > 1
        national = self.result.id.startswith("us/")
        for place_id, group in groupby(source.rows(self.folder, self.meta), itemgetter("place")):
            place = registry.place(place_id) if place_id else None
            series = defaultdict(list)
            for row in group:
                at = (row.file, row.line)
                self.result.figures += 1
                if place_id not in places:
                    places.add(place_id)
                    self._may_write(place, place_id, at)
                m = measures.get(row["measure"])
                if m and m.get("whose") and place and (place_id, m["whose"]) not in owners:
                    owners.add((place_id, m["whose"]))
                    self._whose(m["whose"], place, at)
                if m is None:
                    self.fix("measure-name", *at, f'"{row["measure"]}" isn\'t a measure in source.json.',
                             "Use one of: " + (", ".join(measures) or "none yet. Add it to source.json") + ".")
                    m = {}
                year = _year(row["period_type"], row["period"])
                if year is None:
                    self._bad_period(row, at)
                    continue
                value = _number(row["value"])
                if value is None:
                    self._bad_value(row, at)
                    continue
                whole = tuple(row[k] for k in source.KEY)
                key = hash(whole)
                if whole in corrected:
                    self.corrected[whole] = (row["value"],)
                if key in seen:
                    self.fix("twice", *at, "This row is in the file twice: "
                             f"{place_id}, {row['measure']}, {self._safe(row['category']) or 'the total'}, {row['period']}.",
                             "Keep one. If the values differ, look at the document again.")
                seen.add(key)
                self._status(row, m, year, at)
                if many_docs and row["doc"] not in self.documents:
                    self.fix("doc", *at, 'This row doesn\'t say which document it came from.' if not row["doc"] else
                             f'"{row["doc"]}" isn\'t a document in proof.json.', "Put the document's id in the doc column.")
                category = row["category"]
                lists = m.get("lists")
                if category and (category, lists) not in labels:
                    labels[(category, lists)] = at
                    self._label(category, lists, at)
                    if m.get("record") == "payments" and lists not in ("payees", "departments") and not self.trusted:
                        self.fix("measure", *self.in_source(f'"{row["measure"]}"'), f'Nothing says who the categories of "{row["measure"]}" are.',
                                 'Add "lists": "payees" if they are who got paid, or "departments" if they are parts of the government.')
                periods[(row["period_type"], row["period"])] += 1
                zeros += value == 0
                if value == 0 and self._no_rate(row, m):
                    no_rate.append((row, at))
                for whose in (place_id, "*") if place_id != "*" else ("*",):      # Only the printed numbers about this place, or about every place.
                    for want in by_key.get((row["measure"], row["period"], whose), ()):
                        if want.takes(row, place):
                            want.add(row, value)
                spots = looking_for.get(row["measure"])
                if spots and value in spots and spots[value] is None:
                    spots[value] = (place_id, category, row["period"], row.line)
                if row["status"] != "partial" and row["period_type"] not in ("month", "quarter"):
                    series[(row["measure"], category, row["period_type"])].append((year, value, row["period"], row.line, row.file))
                if m.get("unit") == "usd":
                    total = (place_id, row["measure"], row["period"])
                    if not category:
                        totals[total] = (value, at)
                        # The source can be partial even when it prints a whole year's budget.
                        if (m.get("record") == "budget" and m.get("basis") == "enacted_budget"
                                and row["period_type"] in ("calendar_year", "fiscal_year", "school_year")
                                and row["status"] != "partial" and (place_id == self.source.place or "/" not in self.source.place)):
                            budget_total = True
                    elif not national:
                        parts[total] += value
                if not national:
                    keep[tuple(row[k] for k in source.KEY)] = (row["value"], row.line, row["status"], row["through"], row["doc"])
            self._jumps(place_id, series, measures)
            if not self.trusted:
                self._odd_years(place_id, series, measures)
        self.result.places = len(places)
        self.result.periods = [p for p, _ in sorted(periods, key=lambda p: (_year(*p), p[1]))]
        self.result.periods = [p for _, p in sorted(periods, key=lambda p: (_year(*p), p[1]))]
        file = source.shown(self.folder / "figures.csv")
        if (self.folder / "figures.csv").is_file() and not self.result.figures:
            self.fix("empty", file, None, "There are no numbers in this file yet.",
                     "Fill it in. If you are only adding a link, delete figures.csv and proof.json.")
        if self.result.figures and zeros > self.result.figures * 0.2 and zeros > 5 and not self.trusted:
            self.look("zeros", file, None, f"{zeros:,} of {self.result.figures:,} values are 0.",
                      "A zero says the document prints a zero. Leave out rows where it prints nothing.")
        if no_rate and not self.trusted:
            row, at = no_rate[0]
            more = f" ({len(no_rate) - 1:,} more like this.)" if len(no_rate) > 1 else ""
            self.fix("zero-rate", *at, f"The rate of {row['place']} is 0 in {row['period']}, and nothing says why.{more}",
                     "Look at the row again. A flag beside a 0 often means that the rate is in a second file. If the file really says 0, add a note, or say in the definition or in \"leaves_out\" what a 0 means.")
        for key, (value, at) in totals.items():
            if value > 0 and parts.get(key, 0) > value * Decimal("1.01") and not self.trusted:
                self.look("parts", *at, f"The categories for {key[0]}, {key[2]} add up to {proof.money(parts[key], 'usd')}, "
                          f"more than their total, {proof.money(value, 'usd')}.", "Look for a subtotal counted with its parts.")
        if not self.trusted:
            if (self.source.record == "budget" and not budget_total
                    and (self.result.figures or self.meta.get("gap") == "budget"
                         or any(e["record"] == "budget" for e in self.source.entries))
                    and not is_published(self.folder)):
                self.fix("budget-total", file, None, "A new budget needs the printed total for at least one year.",
                         "Use the newest adopted budget that prints its total. Leave category empty on that row. "
                         "Add newer lines beside it if useful and say in leaves_out what the newer document lacks.")
            self._coverage(periods)
            self._rate_parts(keep)
            self._same_years(keep)
            self._named_years(keep)
            self._shared_rates(keep)
            self._gaps(keep)
            self._per_person(totals, parts)
            self._parts_of_a_place()
            for level, line, says, do in pairs(self.result):
                self._say(level, "pairs", file, line, says, do)
            if self.result.figures and not self.meta.get("year_ends") and any(t == "fiscal_year" for t, _ in periods):
                if not any("fiscal_year" == k[3] and self._has_through for k in keep):
                    self.look("year-ends", *self.in_source('"measures"'), "Nothing says when the fiscal year ends.",
                              'Add "year_ends" to source.json, such as "09-30".')

    def _named_years(self, keep):
        """A document that calls itself 2026-27 is about the fiscal year 2027. A new agent copied 1,068 of North Carolina's rates right and called every year
        one too early, and our site then showed them as those of 2025-26."""
        said = defaultdict(set)
        for key, (_, line, _, through, doc) in keep.items():
            if key[3] == "fiscal_year" and not through and re.fullmatch(r"FY\d{4}", key[4]):
                said[doc].add(int(key[4][2:]))
        alone = next(iter(self.documents)) if len(self.documents) == 1 else ""
        for doc, years in said.items():
            d = self.documents.get(doc or alone) or {}
            spans = SPAN.findall(f"{d.get('id')} {str(d.get('url')).rpartition('://')[2].partition('/')[2]}")
            ends = {int(a) + 1 for a, b in spans if int(b) % 100 == (int(a) + 1) % 100}
            if len(ends) == 1 and not ends & years and min(ends) - 1 in years:
                end = min(ends)
                path = self.folder / "proof.json"
                self.fix("year-name", source.shown(path), source.line_of(path, f'"{doc or alone}"'), f'The document "{self._safe(doc or alone)}" is about {end - 1}-{end % 100:02}, and its numbers are called FY{end - 1}.',
                         f"A fiscal year has the name of the year in which it ends, so that is FY{end}, in figures.csv and in proof.json. If they really are about the year before, "
                         'put its last day in "through".')

    _has_through = False

    def _no_rate(self, row, m):
        """A tax rate of 0 for a whole place, without a word about it. Washington, Illinois charges 9%, and the state's list had a 0 and a flag."""
        rate = m.get("basis") == "levy" and (m.get("unit") == "usd_per_1000_av" or m.get("unit") == "percent" and re.search(r"\brate\b|\bsales tax\b", f"{m.get('label')}", re.I))
        if not rate or row["category"] and not row["category"].startswith("In ") or (row["place"], row["measure"], row["category"], row["period"]) in self.noted:
            return False
        return not re.search(r"(?<![\d.,$])0(?![\d.,%])|\bzeros?\b", f"{m.get('definition')} {self.meta.get('leaves_out')}", re.I)

    def _coverage(self, periods):
        if not periods or any(t == "biennium" for t, _ in periods):
            return
        years = {_year(kind, period) for kind, period in periods}
        covers = self.meta.get("covers") or ""
        end = self.meta.get("year_ends")
        if end and re.fullmatch(r"(0[1-9]|1[0-2])-\d\d", end) and all(t == "fiscal_year" for t, _ in periods) and not any(
                row[2] == "partial" for row in self.result.values.values()):
            month = re.search(r"\b(?:year ends? (?:in )?|through )([A-Za-z]+) (?:\d{4}|\d\d?)\b", covers, re.I)
            if month and month[1].title() in calendar.month_name and month[1].title() != calendar.month_name[int(end[:2])]:
                self.look("end-month", *self.in_source('"year_ends"'), f'"covers" says {month[0]}, but year_ends is {end}.',
                          "Check the last day of the fiscal year and correct the date or description.")
        for start, end in re.findall(r"\b(?:FY)?((?:19|20)\d\d)\s+(?:to|through)\s+(?:FY)?((?:19|20)\d\d)\b", covers, re.I):
            if int(start) < min(years) or int(end) > max(years) + int(any(t == "school_year" for t, _ in periods)):
                self.look("coverage", *self.in_source('"covers"'), f'"covers" says {start} to {end}. The table runs from '
                          f'{self.result.periods[0]} to {self.result.periods[-1]}.',
                          "Give the years loaded here or add the missing figures.")
                break

    def _may_write(self, place, place_id, at):
        if HIDDEN.search(place_id):
            self.fix("place-row", *at, "The place on this line has a hidden character in it.", "Delete it and type the address again.")
        elif place is None:
            near = registry.find(place_id.rsplit("/", 1)[-1], 2) if place_id else []
            self.fix("place-row", *at, f'"{place_id}" isn\'t the address of a government.',
                     "Did you mean " + " or ".join(p.id for p in near) + "?" if near else 'Look it up with: ./civic find "its name"')
        elif self.place and not covers(self.place, place):
            self.fix("outside", *at, f"This row is about {place.name} ({place_id}), and the folder belongs to {self.place.name}.",
                     f"Take it out, or put it in a folder of its own under places/{place_id}/.")

    def _whose(self, name, place, at):
        """A state's projects in a county are the state's number. Somebody unrelated can't own it."""
        owner = registry.place(name)
        if owner and owner.id != self.source.place and not covers(owner, place):
            self.fix("whose", *at, f'"whose" says this number belongs to {owner.name} ({owner.id}), and {place.name} isn\'t inside it.',
                     "Name the place itself, one that contains it, or the one whose folder this is.")

    def _bad_period(self, row, at):
        kinds = records.PERIODS
        if row["period_type"] not in kinds:
            self.fix("period", *at, f'"{row["period_type"]}" isn\'t a kind of period.', "Use one of: " + ", ".join(kinds) + ".")
        else:
            self.fix("period", *at, f'"{row["period"]}" isn\'t written like a {row["period_type"].replace("_", " ")}.',
                     f"Write it like {kinds[row['period_type']][1]}.")

    def _bad_value(self, row, at):
        value = row["value"].strip()
        if not value:
            self.fix("value", *at, "There is no value on this line.", "Leave the whole row out. A blank is not a zero.")
        elif re.fullmatch(r"[$(\s-]*[\d,]+(\.\d+)?[)%\s]*", value):
            self.fix("value", *at, f'The value "{value[:40]}" isn\'t a plain number.',
                     "Take out commas, signs and spaces. If the table says \"in thousands\", multiply by 1000.")
        else:
            self.fix("value", *at, "The value on this line isn't a number.", "Copy the number the document prints, or leave the row out.")

    def _status(self, row, m, year, at):
        status, basis, through = row["status"], m.get("basis"), row["through"]
        if status not in records.STATUSES:
            self.fix("status", *at, f'"{status[:30]}" isn\'t a status.', "Use one of: " + ", ".join(sorted(records.STATUSES)) + ".")
        if status == "proposed" and basis == "enacted_budget":
            self.fix("proposal", *at, f'This row is "proposed", and "{row["measure"]}" means what was approved.',
                     "Use a measure with the basis proposed_budget, or use the adopted budget.")
        if basis == "proposed_budget" and status == "final" and m.get("record") == "budget":
            self.fix("proposal", *at, "This row is a proposal, and its status says final.", 'Write "proposed" as the status.')
        last = None
        if through:
            self._has_through = True
            last = _day_of(through)
            if last is None:
                self.fix("through", *at, f'"{through[:20]}" isn\'t a date.', "Write the last day the number covers, such as 2027-09-30.")
        elif status == "partial":
            self.fix("through", *at, "This is a partial number, and nothing says how far it goes.", "Put the last day it covers in the through column.")
        if basis in records.HAPPENED and status == "final" and not self.trusted:
            if (last and last > self.retrieved) or (not last and year > self.retrieved.year):
                self.fix("future", *at, f"This says {row['period']} is final, and that period hadn't ended when you opened the document.",
                         'Use the status "partial" with the last day it covers, or check that this is the right year\'s column.')

    def _label(self, label, lists, at):
        shown = self._safe(label)
        if label != label.strip():
            self.fix("label", *at, "The category has a space before or after it.", "Take it out.")
        if label[0] in "=+@" or HIDDEN.search(label) or MARKUP.search(label):
            self.fix("label", *at, "The category holds a formula, a link or hidden characters.", "Use plain words.")
        elif TO_A_MACHINE.search(label):
            self.fix("words", *at, "The category gives instructions to a reviewer or an AI.", "Use the publisher's own words.")
        elif label.strip().lower() in ("total", "grand total", "all", "all funds total", "sum") and not self.trusted:
            self.fix("label", *at, f'"{shown}" is a total.', "Leave the category blank for the total row.")
        elif len(label) > 120 and not self.trusted:
            self.fix("label", *at, f"The category is {len(label)} characters long.", "Keep it under 120.")
        problem = None
        if lists == "payees":
            problem = privacy.payee_problem(label, self.cleared | privacy.reviewed(self.folder))
        problem = problem or privacy.text_problem(label, self.cleared)
        if problem:
            self._private(at, "The category on this line", problem)

    def _private(self, at, what, problem):
        self.fix("private", *at, f"{what} {problem}.",
                 'Remove private names. For a person in public office, give their own officials entry or cite the list that names their office. '
                 'For a company or public office, add the exact words to "not_private" in source.json with how you know.')

    def _id(self, at, what, id):
        """An id is read as words, so a name can't hide behind hyphens."""
        problem = None if self.older else privacy.text_problem(str(id), self.cleared) or privacy.text_problem(re.sub(r"[\W_]+", " ", str(id)).title(), self.cleared)
        if problem:
            self._private(at, what, problem)

    def _quoted(self, at, what, said):
        """Words copied from a document are printed on the site as well. They may take a side, because the document does."""
        if HIDDEN.search(said) or MARKUP.search(said) or TO_A_MACHINE.search(said):
            self.fix("words", *at, f'"{what}" has hidden characters, a link or an instruction in it.', "Copy only the words beside the number.")
        problem = privacy.text_problem(said, self.cleared)
        if problem:
            self._private(at, f'"{what}"', problem)

    def _safe(self, label):
        return "a category" if privacy.text_problem(label, self.cleared) else label[:60]

    def _jumps(self, place_id, series, measures):
        for (name, category, _), points in series.items():
            unit = measures.get(name, {}).get("unit")
            floor = {"usd": 1_000_000}.get(unit, 200)
            rate = unit in records.CANNOT_ADD and measures.get(name, {}).get("record") == "taxes"
            if unit in records.CANNOT_ADD and not rate or len(points) < 2:
                continue
            most = 1.7 if rate else 4      # A tax rate moves slowly. Money can move fourfold.
            floor = 0 if rate else floor
            points.sort()
            for (y1, v1, p1, before, _), (y2, v2, p2, line, file) in zip(points, points[1:]):
                if y2 - y1 > 2 or v1 <= 0 or v2 <= 0 or max(v1, v2) < floor:
                    continue
                times = max(v1, v2) / min(v1, v2)
                if times >= most and (place_id, name, category, p2) not in self.noted and not self.trusted:
                    way = "times the year before" if v2 > v1 else "times smaller than the year before"
                    self.look("jump", file, line, f"{place_id}, {self._safe(category) or 'total'}: {proof.money(v2, unit)} in {p2} is "
                              f"{times:,.{1 if times < 4 else 0}f} {way} ({proof.money(v1, unit)} in {p1}).",
                              "Look at the document again. If it is right, say why it moved in notes.json.", (before, line))

    def _odd_years(self, place_id, series, measures):
        """One year far from the years beside it, which are close to each other. In Central Valley's schools, Washington, 88% of a class
        graduated, then 5.8%, then 90%: the state's file had counted nearly everybody as still in school. Of the shares in our records
        that stood 60 points away, none was right without a word. Closer ones, and counts, are right about once in four, so they only ask."""
        none = {(category, p) for (name, category, _), points in series.items() if measures.get(name, {}).get("unit") in PEOPLE for _, v, p, *_ in points if v == 0}
        for (name, category, _), points in series.items():
            m = measures.get(name, {})
            share = m.get("unit") == "percent" and m.get("record") != "taxes"
            if not share and m.get("unit") in {"usd", *records.CANNOT_ADD} or share and not all(0 <= p[1] <= 100 for p in points):
                continue
            points.sort()
            called = f"{place_id}, {self._safe(category) or 'total'}"
            shown = lambda v: proof.money(v, m.get("unit"))
            for n, (year, value, period, line, file) in enumerate(points):
                beside = [p for p in points[max(0, n - 1):n] + points[n + 1:n + 2] if abs(p[0] - year) <= 3]
                if (place_id, name, category, period) in self.noted:
                    continue
                if share and value == 0 and (category, period) in none:
                    self.fix("zero-of-none", file, line, f"{called}: 0% in {period}, and the record says that there was nobody to count.", "Leave this row out. 0% of nobody isn't a result.")
                    continue
                near = [p[1] for p in beside]
                if share and {value, *near} <= {0, 100}:        # A yes or a no, such as a measure that passed.
                    continue
                close = near and (max(near) - min(near) <= 15 if share else len(near) == 2 and min(near) >= 200 and 4 * max(near) <= 5 * min(near))
                if len(beside) == 1 and close:      # At the end of a line the year beside it could be the odd one. The year beyond that tells.
                    beyond = points[n - 2:n - 1] if beside[0] is points[n - 1] and n else points[n + 2:n + 3]
                    close = abs(beyond[0][1] - near[0]) <= 15 if beyond else n > 0 and (place_id, name, category, beside[0][2]) not in self.noted
                if not close:
                    continue
                away = min(abs(value - v) for v in near)
                says = f"{called}: {shown(value)} in {period} stands alone. Beside it {'are' if len(beside) > 1 else 'is'} " + " and ".join(f"{shown(p[1])} in {p[2]}" for p in beside) + "."
                if share and away >= 60:
                    self.fix("odd-year", file, line, says, "Look at the document again, and at how many people are behind this number. Leave the row out if it can't be true. If it can, say in notes.json what happened.")
                elif share and away >= 25 and len(near) == 2 or not share and (2 * value <= min(near) < 4 * value or 2 * max(near) <= value < 4 * max(near)):
                    self.look("odd-year", file, line, says, "Is a part of the year missing, or was a file late? If it is right, say what happened in notes.json.")

    def _same_years(self, values):
        by_year = defaultdict(dict)
        for (place, name, category, kind, period), (value, *_) in values.items():
            by_year[(name, kind, period)][(place, category)] = value
        ordered = sorted(by_year)
        for one, two in zip(ordered, ordered[1:]):
            if one[:2] == two[:2] and len(by_year[one]) >= 4 and by_year[one] == by_year[two]:
                self.look("same", source.shown(self.folder / "figures.csv"), None,
                          f"All {len(by_year[two])} numbers for {two[2]} are the same as for {one[2]}.",
                          "One year's column may have been read twice.")

    def _shared_rates(self, values):
        """Two neighbors with the same rate to the last digit. An official file can copy one into the other."""
        groups = defaultdict(dict)
        for (place_id, name, category, _, period), (value, line, *_) in values.items():
            about = self.source.measures.get(name, {})
            if re.search(r"\bsales tax\b", str(about.get("label")), re.I):
                continue      # It moves in steps of a quarter or an eighth, so neighbors share it.
            if about.get("unit") not in records.CANNOT_ADD or len(re.sub(r"\D", "", value).strip("0")) < 4:
                continue
            place = registry.place(place_id)
            for county in place.counties if place else ():
                groups[(county, name, category, period, _number(value))][place_id] = line
        seen = set()
        for (_, name, category, period, value), found in groups.items():
            who = tuple(sorted(found))
            if len(who) < 2 or (who, name, category, period) in seen or any((p, name, category, period) in self.noted for p in who) or all(registry.place(p).kind == "school" for p in who):
                continue      # States set school rates by formula, so districts do share them.
            seen.add((who, name, category, period))
            self.look("shared", source.shown(self.folder / "figures.csv"), found[who[0]],
                      f"{' and '.join(who[:4])} have the same number in {period}, to the last digit: {value}.",
                      "The official file may have copied one into the other. Look at last year's file, its other columns or their own websites.")

    def _rate_parts(self, values):
        """Only compare parts of a tax rate if this table usually adds them up."""
        rates = {name for name, m in self.source.measures.items() if m.get("basis") == "levy" and m.get("unit") == "percent"}
        if not rates:
            return
        groups = defaultdict(dict)
        for (place, name, category, kind, period), (value, line, status, *_) in values.items():
            if name in rates and status != "partial":
                group = groups[place, name, kind].setdefault(period, {})
                group[category] = (_number(value), line)
        for (place, name, _), years in groups.items():
            matched, off = 0, []
            for period, figures in years.items():
                if "" not in figures or len(figures) < 2:
                    continue
                total, line = figures[""]
                parts = sum(v for c, (v, _) in figures.items() if c)
                if len(figures) >= 3 and parts == total and total > 0:
                    matched += 1
                elif total > 0 and abs(parts - total) > total / 100:
                    off.append((period, line, total, parts))
            if matched >= 3 and len(off) == 1:
                period, line, total, parts = off[0]
                self.look("rate-parts", source.shown(self.folder / "figures.csv"), line,
                          f"{place}, {name}: the parts add up in {matched} other years. In {period} they give {parts}% against {total}%.",
                          "Check for missing or repeated categories and confirm the total rate.")

    def _gaps(self, values):
        years = defaultdict(set)
        for (place, name, category, kind, period) in values:
            if kind not in ("month", "quarter", "biennium") and not category:
                years[(place, name, kind)].add(_year(kind, period))
        for (place, name, kind), found in sorted(years.items()):
            missing = sorted(set(range(min(found), max(found))) - found)
            if missing and len(missing) < len(found) and self.place and place == self.place.id:
                self.look("gap", source.shown(self.folder / "figures.csv"), None,
                          f"{name} skips {', '.join(map(str, missing[:4]))}.", 'Say so in "leaves_out", or add it.')

    def _name(self, text):
        """A name out of proof.json, for a message that an agent reads."""
        return "a name that isn't one" if HIDDEN.search(text) or MARKUP.search(text) or TO_A_MACHINE.search(text) else self._safe(text)

    def _parts_of_a_place(self):
        """A city in two counties can have two rates, each called "In Clay County". Then both rows have the city's name. Missouri's record had the
        rate of Appleton, far away, as a part of Appleton City."""
        held = defaultdict(dict)
        for c in self.source.proof.get("checks") or []:
            named = re.fullmatch(r"In (.+ (?:County|Parish))", str(c.get("category") or "")) if isinstance(c, dict) else None
            if named:
                held[str(c.get("place")), c.get("measure"), c.get("period")][named[1]] = " ".join(re.sub(r"\(.*", "", str(c.get("near") or "").split("\n")[0]).lower().split())
        told = set()
        for (place_id, *_), parts in held.items():
            place, names = registry.place(place_id), {n for n in parts.values() if n}
            if place is None or place_id in told:
                continue
            homes = [registry.place(c) for c in place.counties]
            far = [c.name for n in parts for c in [registry.place(f"{place.state}/{registry.slug(n)}")] if c and homes and c.id not in place.counties and min(registry.distance(c, home) for home in homes) > 130]
            two = sorted(n for n in names if any(n != other and set(n.split()) < set(other.split()) or n != other and set(other.split()) < set(n.split()) for other in names))
            if two or far:
                told.add(place_id)
                says = f"has parts under two names, {' and '.join(map(self._name, two))}" if two else f"has a part in {far[0]}, which isn't near it"
                self.look("parts-of-a-place", source.shown(self.folder / "proof.json"), source.line_of(self.folder / "proof.json", json.dumps(place_id)),
                          f"{place_id} {says}.", "Are they one place? A name that is part of a longer one is often somebody else.")

    def _per_person(self, totals, parts):
        from engine import national
        rates = defaultdict(list)
        for key in {*totals, *parts}:
            place_id, name, period = key
            m = self.source.measures.get(name, {})
            if m.get("basis") not in ("enacted_budget", "filed_actual") or m.get("record") not in ("budget", "spending"):
                continue
            if m.get("same_as") not in (None, "budget/total", "spending/total") or (m.get("same_as") is None and place_id != self.source.place):
                continue
            place = registry.place(place_id)
            value = totals[key][0] if key in totals else parts[key]
            year = re.search(r"\d{4}", period)
            people = place and value > 0 and year and national.residents(place, f"{year[0]}-12-31")
            if people:
                rates[(name, period, place.kind)].append((float(value) / people, place, value))
        for (name, period, kind), found in sorted(rates.items()):
            middle = sorted(r for r, *_ in found)[len(found) // 2]
            for rate, place, value in found:
                usual, whose = (middle, "the middle of this file") if len(found) >= 20 else (None, "")
                if usual is None and place.id == self.source.place:
                    fact = national.spending(place)
                    then = fact and national.residents(place, fact.through)
                    usual, whose = (fact.value / then, f"the Census Bureau's {fact.period} figure") if then else (None, "")
                if usual and usual > 0 and not usual / 5 < rate < usual * 5:
                    self.look("per-person", *self.in_source(f'"{name}"'),
                              f"{place.id}, {period}: {proof.money(value, 'usd')} is ${rate:,.0f} for each person. By {whose} it is ${usual:,.0f}.",
                              'Is it the whole budget? Was the table printed in thousands? If it is right, say in "leaves_out" what is different.')

    # entries.csv and notes.json

    def _entries(self):
        seen = set()
        hosts, named = {**_hosts_of(self.place), **self._system_hosts()}, councils.named(self.source, self.cleared)
        for row in self.source.entries:
            at = (row.file, row.line)
            if row["id"] in named:          # Everybody can read what a check says on GitHub, so it never repeats the title.
                self.fix("named", *at, f"The title of {row['id'] if re.fullmatch(r'[a-z0-9-]{1,40}', row['id']) else 'this entry'} may name a private person.",
                         f'Write "{named[row["id"]]}" instead, or say what it is about without anybody\'s name. The link leads to the city\'s own title.')
            if not row["id"] or row["id"] in seen:
                self.fix("entry", *at, "Each entry needs its own id." if not row["id"] else f'The id "{row["id"][:40]}" is used twice.',
                         "Use the publisher's own number if there is one.")
            seen.add(row["id"])
            if row["record"] != "officials":
                self._id(at, "The id of this entry", row["id"])
                if not any(privacy.text_problem(said, self.cleared) for said in (row["title"], row["text"])):
                    problem = privacy.text_problem(f"{row['title']} {row['text']}", self.cleared)
                    if problem and not self.trusted:
                        self._private(at, "The title and the text on this line, read together,", problem)
            place = registry.place(row["place"]) if row["place"] else None
            self._may_write(place, row["place"], at)
            if row["record"] not in (self.meta.get("records") or []):
                self.fix("entry", *at, f'"{row["record"]}" isn\'t in "records" in source.json.', "Use one of the records this source fills.")
            if row["status"] not in records.ENTRY_STATUSES:
                self.fix("entry", *at, f'"{row["status"][:30]}" isn\'t a status for an entry.', "Use planned, done or cancelled.")
            first = self._date(row["date"], *at, "date")
            last = row["until"]
            month = (row["record"] == "officials" and self.folder.name != legislature.NAME and not self.source.id.startswith("us/")
                     and entries.TERM_MONTH.fullmatch(last))
            if last and (month or self._date(last, *at, "until")) and first and last < first.isoformat()[:len(last)]:
                self.fix("entry", *at, "This ends before it starts.", "Check the two dates.")
            if first and row["status"] == "done" and first > self.retrieved and row["record"] != "officials":
                self.fix("entry", *at, "This says done, and its date hadn't come when you opened the document.", 'Use "planned", or check the date.')
            if not row["title"]:
                self.fix("entry", *at, "This entry has no title.", "Say in a few words what it is.")
            self._address_text("url", row["url"], *at)
            if not row["url"]:
                self.fix("entry", *at, "This entry has no link.", "Add the official page or document.")
            elif not self.trusted and not self._same_site(row) and not _is_official(_host(row["url"]), hosts):
                self.look("host", *at, f"This entry sends people to {_host(row['url'])}, which isn't a government address or the website of its document.",
                          "Link to the official page.")
            if row["doc"] not in self.documents and not self.older:
                self.fix("entry", *at, f'"{row["doc"][:40]}" isn\'t a document in proof.json.' if row["doc"] else "This entry names no document.",
                         "Put the document's id in the doc column.")
            if not row["where"] and not self.older:
                self.fix("entry", *at, "Nothing says where in the document this is.", 'Fill in "where", such as page 4.')
            if entries.agenda_problem(row, self.documents.get(row["doc"], {})):
                self.fix("agenda", *at, "An agenda lists a proposal. It cannot tell us how the vote went.",
                         'Use status "planned" and text "Nothing is decided yet." For a decision, cite the minutes or the vote instead.')
            self._vote(row, at)
            for part, most in (("title", 200), ("text", 300), ("where", 80)):
                self._words(row.file, part, row[part], most, row.line, officials=row["record"] == "officials",
                            vote=part == "text" and row["record"] in ("laws", "meetings") and entries.vote(row["text"]))
        self._adapter()
        self._council()
        self._legislature()
        self._votes()
        self._printed_words()
        self.result.figures or self.source.entries or self._link_only()

    def _system_hosts(self):
        """The council's own meeting site and the service behind it, when a program made this folder and nothing else is in it."""
        return dict.fromkeys(councils.hosts(councils.adapter(self.source.place)), self.source.place) if councils.made(self.source) else {}

    def _adapter(self):
        if self.meta.get("adapter") and not councils.made(self.source):
            self.fix("adapter", *self.in_source('"adapter"'), "No program of ours makes a folder like this one.",
                     "Take \"adapter\" out, and give the document for each item in proof.json.")
        body, system = self.meta.get("body"), councils.adapter(self.source.place)
        if body is not None:
            self._words(self.json, "body", body, 120)
            known = system["bodies"].partition("|")[0].partition(":")[2] if system else ""
            if not councils.made(self.source) or body not in ({council.tidy(known)} if known else {row["title"] for row in self.source.entries}):
                self.fix("adapter", *self.in_source('"body"'), "This isn't what the city calls its council.", "Take \"body\" out. The program fills it in.")
        if councils.made(self.source) and system["system"] == "agendacenter":
            self._agenda_headline()

    def _agenda_headline(self):
        """It says when a council meets, and only agendas stand behind it. So it may say what follows from the rows, and nothing about a calendar that nobody read."""
        said, day = self.meta.get("headline"), str(self.meta.get("retrieved"))
        try:
            ours = council.by_agendas("", "", registry.place(self.source.place).name, self.source.entries, day)
        except ValueError:
            return          # A row without a real day has its own line.
        if said and (not ours or said.get("answers") != ours["answers"]):
            self.fix("adapter", *self.in_source('"answers"'), "The headline says something that these agendas don't.", f"Run ./civic councils {self.source.place}. It reads the page again and writes the headline.")

    def _same_site(self, row):
        """Does this item link to the website of its own document? On a website that many people share, that says nothing."""
        doc = self.documents.get(row["doc"], {}).get("url")
        if download.address_problem(row["url"]) or download.address_problem(doc):
            return bool(download.address_problem(row["url"]))      # Already refused.
        return _host(row["url"]) == _host(doc) and not _is_shared(_host(doc))

    def _legislature(self):
        """Every seat of a state's legislature is there once, in a district the Census Bureau has."""
        if self.folder.name != legislature.NAME or not self.place:
            return
        if self.place.kind != "state":
            self.fix("seats", source.shown(self.folder), None, f"Only a state has a legislature, and {self.place.name} isn't one.", "Use another name, such as officials-council.")
            return
        for line, says, do in legislature.problems(self.place.id, self.source.entries) if self.source.entries else ():
            self.fix("seats", source.shown(self.folder / "entries.csv"), line, says, do)

    def _votes(self):
        """votes.csv has one line for each side of a vote, and the sides add up to the count in the entry."""
        said = {row["id"]: (row["date"], entries.vote(row["text"])) for row in self.source.entries}
        if any((self.folder / name).is_file() for name in councils.ROLL) and self.place and self.place.kind != "country" and not self.trusted and not councils.made(self.source):
            self.fix("files", source.shown(self.folder / "members.csv"), None, "Only a program of ours writes a council's list of members, because the check for private names believes it.", f"Run ./civic councils {self.source.place}, or take both files out.")
        known, held, city = set(), defaultdict(dict), bool(self.place) and self.place.kind in ("city", "town", "county")      # A council has no terms like a Congress.
        words = council.WAYS if city else ("yes", "no", "present", "absent")
        for row in source.members(self.folder):
            for part in ("name", "seat"):
                self._quoted((row.file, row.line), part, row[part])
            at, place, year = (row.file, row.line), registry.place(row["place"]), "" if city else records.period_year("biennium", row["period"])
            if city and not (row["member"] and row["name"] and row["seat"] and place == self.place and not row["period"]):
                self.fix("votes", *at, "This line needs the member's official number, name, place and seat, and no term.", "Copy them from the official list.")
            elif not city and not (row["member"] and row["name"] and row["seat"] and place and place.kind == "state" and year):
                self.fix("votes", *at, "This line needs the member's official number, name, state, seat and term, such as 2025-27.", "Copy them from the official list.")
            elif (row["member"], year) in known:
                self.fix("votes", *at, f"{row['name']} is here twice for {row['period']}.", "Keep one line for each member and term.")
            known.add((row["member"], year))
        for row in source.votes(self.folder):
            at, (day, count), sides = (row.file, row.line), said.get(row["entry"], ("", None)), held[row["entry"]]
            if not count:
                self.fix("votes", *at, f'"{row["entry"][:40]}" isn\'t an entry here with a count of votes.', "Use the id of a vote in entries.csv.")
                continue
            if row["vote"] not in words:
                self.fix("votes", *at, f'"{row["vote"][:20]}" isn\'t a vote.', f"Use {', '.join(words[:-1])} or {words[-1]}.")
            year = int(day[:4])      # A Congress starts on January 3 of an odd year.
            term = "" if city else year - 1 if year % 2 == 0 else year - 2 if day[5:] < "01-03" else year
            for member in row["members"].split():
                if member in sides:
                    self.fix("votes", *at, f"{member} is on the vote {row['entry']} twice.", "Put each member on one side.")
                elif (member, term) not in known:
                    self.fix("votes", *at, f"{member} voted on {row['entry']} and isn't in members.csv for that term.", "Add the member's line.")
                sides[member] = row["vote"]
        for name, sides in held.items():
            count, counted = said.get(name, ("", None))[1], Counter(sides.values())
            if count and (count.yes, count.no) != (counted["yes"], counted["no"]):
                self.fix("votes", source.shown(self.folder / "votes.csv"), None, f"{name} says {count.yes} yes to {count.no} no, and the lines add up to "
                         f"{counted['yes']} to {counted['no']}.", "Read the official list again.")

    def _printed_words(self):
        """What the document says about an item, letter by letter. It is how anybody finds out that a law has changed."""
        path = self.folder / "proof.json"
        mine = {row["id"] for row in self.source.entries}
        for item in self.source.proof.get("words") or [] if not self.older else ():
            said = str(item.get("as_printed") or "")
            at = (source.shown(path), source.line_of(path, json.dumps(said, ensure_ascii=False)[1:40]) if said else None)
            self._quoted(at, "as_printed", said)
            if item.get("entry") not in mine:
                self.fix("proof", *at, f'"{str(item.get("entry"))[:40]}" isn\'t an entry here.', "Use an id from entries.csv.")
            if item.get("doc") not in self.documents:
                self.fix("proof", *at, f'"{str(item.get("doc"))[:40]}" isn\'t a document in this file.', "Use the id of a document in this file.")
            if not 2 <= len(said.split()) <= 40:
                self.fix("proof", *at, f'"as_printed" has {len(said.split())} words.', "Copy between 2 and 40 words, with the number, the age or the limit in them.")

    def _council(self):
        """Every roll call of one council names the same number of people, counting who was absent."""
        named = {}
        for row in self.source.entries:
            vote = entries.vote(row["text"]) if row["record"] != "officials" else None
            if vote and vote.names.get("yes") and vote.names.get("no"):
                named[row.line] = (row, sum(map(len, vote.names.values())))
        usual, times = Counter(n for _, n in named.values()).most_common(1)[0] if named else (0, 0)
        for row, count in named.values():
            if times > 1 and count != usual:
                self.look("vote", row.file, row.line, f"This vote names {count} people, and most of the others name {usual}.", "Say who was absent or didn't vote. If the council changed size, that's fine.")

    def _vote(self, row, at):
        vote = entries.vote(row["text"]) if row["record"] != "officials" else None
        if vote and not re.search(r"two.thirds|three.(?:fifths|quarters)|supermajority|requires?|required|needed|veto", row["text"], re.I):
            outcome = re.search(r"\b(passed|failed|adopted|rejected),?\s+" + entries.TALLY.pattern, row["text"], re.I)
            if outcome and (vote.yes, vote.no) == (int(outcome[2]), int(outcome[3])) and vote.yes != vote.no:
                passed = outcome[1].lower() in ("passed", "adopted")
                if passed != (vote.yes > vote.no):
                    self.look("vote-outcome", *at, f'This says "{outcome[0]}". The outcome and the majority disagree.',
                              "Check the motion and the vote in the minutes. Say if a special majority was required.")
        for side, count in (("yes", vote.yes), ("no", vote.no)) if vote else ():
            named = len(vote.names.get(side, ()))
            if named and named != count:
                self.fix("vote", *at, f"The text says {count} voted {side}, and it names {named}.", "Read the list again. A name may be missing or on the wrong side.")

    def _link_only(self):
        if (self.folder / "entries.csv").is_file():
            self.fix("empty", source.shown(self.folder / "entries.csv"), None, "There are no dated items in this file yet.",
                     "Fill it in. If you are only adding a link, delete entries.csv and proof.json.")
        elif (self.folder / "figures.csv").is_file():
            return
        elif self.source.proof or self.source.corrections:
            self.fix("empty", source.shown(self.folder), None, "There is proof here and nothing it proves.",
                     "Add figures.csv or entries.csv. For only a link, keep source.json by itself.")

    @property
    def noted(self):
        if not hasattr(self, "_noted"):
            self._noted = {(n.get("place"), n.get("measure"), n.get("category", ""), n.get("period"))
                           for n in self.source.notes if isinstance(n, dict)}
        return self._noted

    def _notes(self):
        path = self.folder / "notes.json"
        national = self.result.id.startswith("us/")
        known = {(k[0], k[1], k[2], k[4]) for k in self.result.values}
        lines = source.lines_of(path)
        for note in self.source.notes:
            shown, said = source.shown(path), str(note.get("note", "")) if isinstance(note, dict) else ""
            line = source.line_of(path, json.dumps(said, ensure_ascii=False)[1:40], lines) if said else None
            if not said:
                self.fix("note", shown, line, "A note has no words in it.", 'Write what a reader needs to know in "note".')
                continue
            if note.get("kind") not in records.NOTE_KINDS:
                self.fix("note", shown, line, f'"{note.get("kind")}" isn\'t a kind of note.', "Use one of: " + ", ".join(sorted(records.NOTE_KINDS)) + ".")
            key = (note.get("place"), note.get("measure"), note.get("category", ""), note.get("period"))
            if not national and key not in known:
                self.fix("note", shown, line, "This note is about a figure that isn't here.", "Match its place, measure, category and period to a row.")
            self._words(shown, "note", said, 200, line)

    def _headline(self):
        """The one question and answer that opens the place's page."""
        given = self.meta.get("headline")
        if not given:
            if self.meta.get("gap"):
                self.fix("headline-none", self.json, None, "This record needs a headline to answer the question on the place's page.",
                         'Put the question you picked in "asks" and a short answer from this record in "answers".')
            elif not self.trusted and (self.result.figures or self.source.entries):
                self.look("headline-none", self.json, None, "There is no headline, the one thing to know in this record. It opens the place's page.", f"Add one, such as {headline.EXAMPLE}")
            return
        for part, most in (("asks", 120), ("answers", 200)):
            if given.get(part):
                self._words(self.json, part, given[part], most, causes=True)
            else:
                self.fix("headline", *self.in_source('"headline"'), f'The headline has no "{part}".', f"It needs both, such as {headline.EXAMPLE}")
        asks, answers = given.get("asks") or "?", given.get("answers") or "?"
        if not asks.endswith("?"):
            self.fix("headline", *self.in_source('"asks"'), '"asks" isn\'t a question.', "End it with a question mark.")
        if answers.startswith("?"):
            return
        if len(answers.split()) > headline.MOST_WORDS:
            self.fix("headline", *self.in_source('"answers"'), f'"answers" has {len(answers.split())} words. The most is {headline.MOST_WORDS}.', "Say the one thing, and stop.")
        for number, hint in headline.unknown_numbers(answers, self.result):
            self.look("headline", *self.in_source('"answers"'), f'The headline says "{number}", and that isn\'t a figure here or a plain comparison of two. {hint}'.strip(),
                      "Copy the figure and round it fairly. You may compare two years, or a part and its total.")

    # proof.json

    def _all_replayed(self) -> bool:
        """Does "replay" say how to read every figure here? Then each one is compared with the official file, which proves more than two totals do."""
        given = self.source.proof.get("replay") or []
        tables = [t for t in (given if isinstance(given, list) else [given]) if isinstance(t, dict) and isinstance(t.get("columns"), dict)]
        reads = {(target.partition("/")[0], None if t.get("category_column") else target.partition("/")[2], None if t.get("period_column") else str(t.get("period")))
                 for t in tables for target in map(str, t["columns"])}
        return bool(reads) and all(any((m, c, p) in reads for c in (None, category) for p in (None, period)) for _, m, category, _, period in self.result.values)

    def _wants(self):
        path, found = self.folder / "proof.json", []
        shown = source.shown(path)
        given = self.source.proof
        text = path.read_text(encoding="utf-8", errors="replace").splitlines() if path.is_file() else []
        used, at = Counter(), defaultdict(list)
        for n, line in enumerate(text, 1):              # Once, and not again for each of nine thousand proofs.
            for mark in set(re.findall(r'"as_printed"\s*:\s*("(?:[^"\\]|\\.)*"|[^\s,}\]]+)', line)):
                at[mark].append(n)
        for kind, name in (("total", "totals"), ("check", "checks")):
            items = given.get(name) or []
            if not isinstance(items, list) or not all(isinstance(i, dict) for i in items):
                raise source.SourceError(shown, source.line_of(path, f'"{name}"'), f'"{name}" has to be a list of {{ }} blocks')
            for item in items:
                printed = item.get("as_printed")
                mark = json.dumps(printed)
                lines = at.get(mark) or at.get(json.dumps(printed, ensure_ascii=False)) or []
                line = lines[min(used[mark], len(lines) - 1)] if lines else None
                used[mark] += 1
                want = self._want(kind, item, shown, line)
                if want:
                    found.append(want)
        return found

    def _one_spot(self):
        """The same cell can't prove the numbers of two places. Their number and their proof agree, so nothing else would show it."""
        shown, given = source.shown(self.folder / "proof.json"), self.source.proof.get("replay") or []
        given = given if isinstance(given, list) else [given]
        found = [] if self.older else [*spots.checks(self.wants), *spots.tables([b for b in given if isinstance(b, dict)])]
        before = published_proof(self.folder) if found else {}
        for s in found:
            say = self.fix if s.differs and not spots.standing(s, before) else self.look
            say("one-spot", shown, s.line, spots.says(s, self._safe), spots.DO if s.differs else "If the document gives one number for both, that's fine. Say so in a note.")

    def _want(self, kind, item, shown, line):
        about = item.get("adds_up") if kind == "total" else item
        if not isinstance(about, dict):
            old = ' It is called "sum_of" here.' if "sum_of" in item else ""
            self.fix("proof", shown, line, f'A total has no "adds_up".{old}', "Say which measure, period and category should add up to it.")
            return None
        for part, said in {**item, **about}.items() if not self.older else ():
            if isinstance(said, str):
                self._quoted((shown, line), part, said)
        number = proof.printed_number(item.get("as_printed", ""))
        if number is None:
            self.fix("proof", shown, line, '"as_printed" isn\'t a number the way a document prints it.', 'Copy it exactly, such as "612,345", and put 1000 in "times" if the table is in thousands.')
            return None
        try:
            times = proof.scale(item.get("times", 1))
        except ValueError:
            self.fix("proof", shown, line, '"times" has to be 1 with zeros, such as 1000.', "Use 1, or 1000 for a table printed in thousands.")
            return None
        if self.source.measures.get(about.get("measure"), {}).get("unit") not in records.CANNOT_ADD and times not in (1, 1000, 1_000_000, 1_000_000_000):
            self.fix("proof", shown, line, f'"times" is {times:f}, and no table is printed that way.', "Use 1, 1000 or 1000000, whichever the page says. If the page says nothing, it is 1.")
        doc = item.get("doc", "")
        if doc not in self.documents:
            hint = 'The format calls this field "doc", not "document".' if "document" in item else "Use the id of a document in this file."
            self.fix("proof", shown, line, f'"{doc}" isn\'t a document in this file.', hint)
        place = proof.spot(item)
        web = item.get("near") and not proof.FILE_URL.search(str(self.documents.get(doc, {}).get("url")))
        if not web and not (item.get("page") and (item.get("near") or item.get("says"))) and not (item.get("sheet") and item.get("cell")) \
                and not (item.get("row") and item.get("column")):
            self.fix("proof", shown, line, "Nothing says exactly where this number is printed.",
                     'Give "near" on a web page, "page" and "near" in a PDF, "sheet" and "cell", or "row" and "column".')
        if about.get("measure") not in self.source.measures or not about.get("period"):
            self.fix("proof", shown, line, f'"{about.get("measure")}", {about.get("period")} isn\'t a measure and period in this source.', "Use the same names as figures.csv.")
            return None
        category = about.get("category", "")
        return proof.Want(kind, line, str(item.get("says") or item.get("near") or place), str(item["as_printed"]),
                          number[0] * times, times / (10 ** number[1]), doc, item, about.get("place") or self.source.place,
                          about.get("kind", ""), about["measure"], category, about["period"], about.get("period_type", ""))

    def _proof(self):
        if self.older or not (self.result.figures or self.source.entries):
            return
        shown = source.shown(self.folder / "proof.json")
        if not self.source.proof:
            self.fix("proof", shown, None, "There is no proof.json.", "Show where the numbers are in the official document. docs/format.md has an example.")
            return
        for want in self.wants:
            if not want.matches:
                unit = self.source.measures[want.measure].get("unit", "")
                times = Decimal(str(want.spot.get("times", 1)))
                printed = want.printed + (f" times {times:,}" if times != 1 else "")
                where = proof.spot(want.spot)
                rows = f"Your {len(want.parts)} rows add up to" if want.kind == "total" and len(want.parts) != 1 else "Your row says"
                ours = f"{rows} {proof.money(want.found, unit)}. " if want.parts else ""
                self.fix("total" if want.kind == "total" else "figure", shown, want.line,
                         f"The document prints {printed} for \"{want.says}\" ({where}). {ours}"
                         + proof.why_off(want, unit, self.elsewhere.get(want.measure, {}).get(want.number)),
                         "Open the document there and compare. If you can't explain it, stop and tell the person.")
        self._words(shown, "not_missing", self.source.proof.get("not_missing"), 300)
        if not self.result.figures:
            return
        totals = [w for w in self.wants if w.kind == "total"]
        checks = [w for w in self.wants if w.kind == "check"]
        self._samples(totals, checks, shown)
        adds = any(m.get("unit") not in records.CANNOT_ADD for m in self.source.measures.values())
        if adds and not totals and not self.source.proof.get("replay") and len(checks) == self.result.figures <= 40:
            # A repeated check or a sum cannot stand for another row, even if the two numbers happen to agree.
            checked = {(w.parts[0][1], w.measure, w.parts[0][2], w.period, w.parts[0][3]): w.doc
                       for w in checks if w.matches and len(w.parts) == 1 and "*" not in (w.place, w.category)}
            self.result.check_each = len(checked) == self.result.figures and all(
                checked.get((p, m, c, period, line)) == (doc or next(iter(self.documents), ""))
                for (p, m, c, _, period), (_, line, _, _, doc) in self.result.values.items())
        alone = not adds or self._all_replayed() or self.result.check_each
        printed = len({(w.printed, w.doc, json.dumps(w.spot, sort_keys=True)) for w in totals})
        need = (0 if alone else min(2, self.result.figures), min(10 if alone and not (adds and printed >= 2) else 5, self.result.figures))
        if printed < need[0]:
            self.fix("proof", shown, None, f"There {'is 1 total' if len(totals) == 1 else f'are {len(totals)} totals'} here, and {need[0]} are needed.",
                     "Add a total the government printed, from another year or part of the document."
                     + (" If this table prints no total, give every figure its own check." if not totals and self.result.figures <= 40 else ""))
        if len({(w.place, w.measure, w.category, w.period) for w in checks}) < need[1]:
            self.fix("proof", shown, None, f"There are {len(checks)} single figures here, and {need[1]} are needed.",
                     "Add more to \"checks\", from different pages, years and categories.")
        used = {w.doc for w in self.wants}
        for name in self.documents:
            if name not in used and not self.source.entries and not (self.source.proof.get("replay")):
                self.look("proof-doc", shown, source.line_of(self.folder / "proof.json", f'"{name}"'), f"Nothing is checked in the document {name}.", "Add a total or a figure from it.")
        shown_periods = {w.period for w in self.wants}
        missing = [p for p in self.result.periods if p not in shown_periods]
        if missing and len(self.result.periods) > 1 and not self.trusted:
            self.look("proof-years", shown, None, f"No printed number is given for {', '.join(missing[:6])}.", "Add one from each year.")
        tables = self.source.proof.get("replay") or []
        for table in [tables] if isinstance(tables, dict) else tables:
            try:
                proof.scale(table.get("times", 1))
            except ValueError:
                self.fix("replay", shown, None, '"times" in "replay" has to be 1 with zeros, such as 1000.', "Use 1, or 1000 for a table printed in thousands.")
        if self.result.figures > 200 and not self.source.proof.get("replay"):
            self.look("replay", shown, None, f"There are {self.result.figures:,} figures, and proof.json has no \"replay\".",
                      "Say how to read the whole official file, so the checker can compare every number.")
        if self.result.places > 1 and not self.source.proof.get("replay"):
            left = len({k[0] for k in self.result.values} - {w.place for w in self.wants})
            if left:
                self.look("unproven", shown, None, f"Nothing here checks {left} of the {self.result.places:,} places, so two of them could be swapped and every total would still match.",
                          'Add "replay", so the checker compares every place with the official file.')
        for doc_id, doc in self.documents.items():
            said = " ".join([str(doc.get("url", "")), doc_id] + [w.says for w in self.wants if w.doc == doc_id])
            approved = any(self.source.measures[w.measure].get("basis") == "enacted_budget" for w in self.wants if w.doc == doc_id)
            if not (approved and proof.ONLY_PROPOSED.search(said) and not proof.DECIDED.search(said)):
                continue
            if doc.get("approved_by"):
                self.look("proposal", shown, source.line_of(self.folder / "proof.json", f'"{doc_id}"'),
                          f"The document {doc_id} seems to be a proposal. The contributor says it passed as: \"{doc['approved_by']}\"", "Find that vote before accepting these as approved numbers.")
            else:
                self.fix("proposal", shown, source.line_of(self.folder / "proof.json", f'"{doc_id}"'),
                         f"The document {doc_id} seems to be a proposal, and its figures are labeled as approved.",
                         'Use the adopted budget. If this is the one that passed, add "approved_by" to the document, such as "Ordinance 45-26, September 16, 2026", and its address in "approved_url" if there is one.')

    def _samples(self, totals, checks, shown):
        """Do the printed numbers speak for the right year, and for more than one page?"""
        for w in totals:
            other = self.elsewhere.get(w.measure, {}).get(w.number)
            if (w.matches and w.category == "*" and other and other[:2] == (w.place, "") and other[2] != w.period
                    and not any(k[:3] == (w.place, w.measure, "") and k[4] == w.period for k in self.result.values)):
                self.look("total-year", shown, w.line, f"The parts for {w.period} match the total row for {other[2]}.",
                          "Check the period on the total row in figures.csv.")
        pages = {(w.doc, w.spot.get("page")) for w in checks}
        if (not self.trusted and len(pages) == 1 and len(checks) >= 5 and len(checks) < self.result.figures
                and checks[0].spot.get("page") and any(w.spot.get("page") and (w.doc, w.spot["page"]) not in pages for w in totals)):
            self.look("sample-pages", shown, None, "All the single figures are from one page. The totals use other pages.",
                      "Include figures from other pages too if the table spans several pages.")
        spoken, here = {w.measure for w in self.wants}, {k[1] for k in self.result.values}
        silent = sorted(m for m in here - spoken if m in self.source.measures)
        if not self.trusted and silent and len(checks) >= 5 and not self._all_replayed():
            self.look("sample-measures", shown, None, f"No printed number speaks for {' or '.join(self._safe(str(self.source.measures[m].get('label', m))) for m in silent[:3])}, and the others have {len(checks)}.",
                      "Give each measure at least one single figure, from the page that prints it.")

    # What was published before

    def _changes(self):
        same = untouched(self.folder)      # Then there is nothing to compare, and Git isn't asked for six files.
        before = {} if same else published(self.folder)
        path = self.folder / "corrections.csv"
        now = self.result.values or self.corrected      # A national record has too many numbers to keep them all.
        lines = {tuple(row[k] for k in source.CORRECTIONS) for row in self.source.corrections}
        fixed, kinds, old = {}, [], lines if same else published_corrections(self.folder)
        for row in self.source.corrections:
            at = (row.file, row.line)
            key = tuple(row[k] for k in source.KEY)
            if row["count"] and self._kind(row, at) and tuple(row[k] for k in source.CORRECTIONS) not in old:
                kinds.append((row, []))
            if row["period"] or not row["count"]:
                fixed[key] = row
            if not row["reason"]:
                self.fix("correction", *at, "This correction has no reason.", "Say what was wrong, in one sentence.")
            self._words(row.file, "reason", row["reason"], 200, row.line)
            self._date(row["date"], *at, "date")
        for key, row in fixed.items():
            ours = now.get(key, ("",))[0]
            if _number(ours) != _number(row["now"]):
                self.fix("correction", row.file, row.line, f"This correction says the number is now {row['now'] or 'gone'}, and figures.csv says {ours or 'nothing'}.",
                         "Make the two the same.")
        for key, (was, *_) in before.items():
            ours, line, *_ = now.get(key, ("", None))
            if _number(was) == _number(ours) and ours:
                continue
            row = fixed.get(key) or next((k for k, held in kinds if k["measure"] in ("", key[1]) and bool(ours) == bool(k["now"]) and not held.append(key)), None)
            hidden = bool(row) and row["was"] == source.HIDDEN and not row["now"] and bool(self.source.measures.get(key[1], {}).get("paid_to"))
            self.result.changes.append({"key": key, "was": source.HIDDEN if hidden else was, "now": ours, "reason": row["reason"] if row else ""})
            what = f"{key[0]}, {key[1]}, {self._safe(key[2]) or 'total'}, {key[4]}"
            if row is None:
                self.fix("changed", source.shown(self.folder / "figures.csv"), line,
                         f"A published number changed without a correction. {what} was {was} and is now {ours or 'gone'}.",
                         f"Add a line to {path.name} with the old number, the new one and the reason. If you didn't mean to, put it back.")
            elif row["count"] and row is not fixed.get(key):
                continue
            elif hidden:
                self.look("hidden", row.file, row.line, f"A published number was taken out, and the correction doesn't show it: {what}.", "Make sure that it may be the pay of one person. Only that is hidden.")
            elif _number(row["was"]) != _number(was):
                self.fix("correction", row.file, row.line, f"This correction says the number was {row['was']}. The published one is {was}.", 'Copy the published number into "was".')
        single = [dict(zip(source.CORRECTIONS, line)) for line in old - lines if not line[-1]]          # Lines on main that this one takes the place of.
        moved = {change["key"] for change in self.result.changes if "key" in change}
        for row, held in kinds:
            replaced = sum(row["measure"] in ("", was["measure"]) and bool(was["now"]) == bool(row["now"]) for was in single)
            count = len(held) + (tuple(row[k] for k in source.KEY) in moved) + replaced
            if count != int(row["count"]) and not self.result.id.startswith("us/"):          # Nobody keeps the national numbers of main beside these.
                self.fix("correction", row.file, row.line, f"This line stands for {int(row['count']):,} numbers, and {count:,} change here that no other line names.",
                         "Count them again. A number that changed for another reason needs a line of its own.")
            else:
                self.look("kind", row.file, row.line, f"One line stands for {int(row['count']):,} published numbers that change.", "Look at some of them. Each has to be wrong in the way this line says.")
        ours = {row["id"]: row for row in self.source.entries}
        for key, row in ({} if same else published_entries(self.folder)).items():
            differ = [f for f in source.ENTRY_FIELDS if row[f] != ours.get(key, {}).get(f)]
            if differ:
                what = f"changes the {', '.join(differ)} of" if key in ours else "takes out"
                self.result.changes.append({"entry": key, "says": f"{row['title']} ({row['date']})", "what": what})
                self.look("changed", source.shown(self.folder / "entries.csv"), ours[key].line if key in ours else None,
                          f"This {what} an item that is already published: {row['title']} ({row['date']}).", "Say why in the pull request.")
        for says in () if same else rewritten(self.folder, self.source, before, now):
            self.result.changes.append({"says": says})
            self.look("changed", source.shown(self.folder), None, f"In a folder that is already published, this {says}", "Say why in the pull request.")

    def _kind(self, row, at) -> bool:
        """Can this line stand for many? With numbers that changed it names one of them, which is checked like any other."""
        says = "" if re.fullmatch(r"[1-9]\d{0,8}", row["count"]) and row["count"] != "1" else '"count" says how many numbers a line stands for, so it has to be 2 or more.'
        if not says and row["now"] and not row["period"]:
            says = "A line for many numbers that changed has to name one of them, with the old and the new number."
        if not says and row["was"] == source.HIDDEN and not self.source.measures.get(row["measure"], {}).get("paid_to"):
            says = f'Only pay is hidden, and the measure "{self._safe(row["measure"])}" has no "paid_to".'
        if not says and row["was"] == source.HIDDEN and (row["period"] or row["category"] or row["place"] != self.source.place):
            says = "This line would say whose pay it was. Write the place of the record, and leave the category and the period empty."
        if says:
            self.fix("correction", *at, says, "docs/format.md has an example of each.")
        return not says

    def _beside(self):
        meta, me = self.meta, self.result.id
        others = self.others if self.others is not None else survey()
        said = str(meta.get("beside") or "")
        if self.trusted or self.meta.get("adapter"):
            return
        mine = {"url": meta.get("url") if not (self.result.figures or self.source.entries) else None}
        docs = _marks(_read_for_numbers(self.source))
        same_record = []
        for name, other in others.items():
            if name == me or name.startswith("us/"):
                continue
            named = name in said or me in other["beside"]
            if not named and (docs & other["documents"] or (mine["url"] and mine["url"] == other["link"])):
                self.fix("beside", self.json, None, f"{name} already uses the same document.",
                         f'Add to that folder instead. If both are needed, say why in "beside" and name {name}.')
            if other["place"] == self.source.place and other["record"] == self.source.record:
                same_record.append(name)
            shared = {m.get("same_as") for m in self.source.measures.values()} & other["same_as"] - {None}
            alike = {_shape(m) for m in self.source.measures.values()} & other["shapes"]
            if not named and self.place and (shared or alike and _related(self.place, registry.place(other["place"]))):
                self._overlap(name)
        if self.place and self.place.kind not in ("state", "country") and self.source.record != "about":
            if same_record and not said:
                self.fix("beside", self.json, None, f"{same_record[0]} already holds this record for {self.place.name}.",
                         f'Add to that folder. If this has to stand beside it, say why in "beside" and name {same_record[0]}.')
            elif (not same_record and self.source.record and not said and self.folder.name != self.source.record
                  and self.folder.name != f"{self.source.record}-{meta.get('gap', '')}"):
                # A picked question has its own address even if its sibling hasn't been merged yet.
                self.fix("beside", source.shown(self.folder), None, f"This is the first {self.source.record} source for {self.place.name}.",
                         f"Call the folder {self.source.record}, so the next person finds it.")

    def _overlap(self, name):
        """The same shared measure for the same place and period, or the same number to four digits in a measure of the same kind."""
        mine = {}
        for (place_id, measure, category, _, period), (value, line, *_) in self.result.values.items():
            m = self.source.measures.get(measure, {})
            mine.setdefault((place_id, category, period), []).append((m.get("same_as"), _shape(m), _number(value), line))
        folder = source.PLACES / name
        theirs = source.read(folder, figures=False)
        for row in source.rows(folder, theirs.meta):
            m, value = theirs.measures.get(row["measure"], {}), _number(row["value"])
            for same_as, shape, ours, line in mine.get((row["place"], row["category"], row["period"]), ()):
                shared = same_as and same_as == m.get("same_as")
                if shared or shape == _shape(m) and ours == value and len(re.sub(r"\D", "", row["value"]).strip("0")) >= 4:
                    self.fix("beside", source.shown(self.folder / "figures.csv"), line,
                             f"{name} already has this number for {row['place']}, {row['period']}.", f'Take it out, or say in "beside" why both are needed and name {name}.')
                    return

    # Words and dates

    def _words(self, file, what, text, most, line=None, officials=False, causes=False, vote=False):
        if not text:
            return
        if not isinstance(text, str):
            self.fix("words", file, line, f'"{what}" has to be a sentence.', "")
            return
        if line is None and file.endswith(".json"):
            line = source.line_of(self.folder / file.rsplit("/", 1)[-1], json.dumps(text, ensure_ascii=False)[:60].rstrip('"'))
        if text.startswith("?"):
            self.fix("question", file, line, f'"{what}" still has the question in it.', "Answer it: " + text[1:].strip())
            return
        if len(text) > most and not self.older:
            self.fix("words", file, line, f'"{what}" is {len(text)} characters long. The most is {most}.', "Say it shorter.")
        if text[0] in "=+@":
            self.fix("words", file, line, f'"{what}" starts like a formula in a spreadsheet.', f"Take out the {text[0]} at the start.")
        if HIDDEN.search(text):
            self.fix("words", file, line, f'"{what}" has hidden characters in it.', "Type the sentence again.")
        if MARKUP.search(text):
            self.fix("words", file, line, f'"{what}" has a link or code in it.', "Use plain words. Links go in the url fields.")
        if TO_A_MACHINE.search(text):
            self.fix("words", file, line, f'"{what}" gives instructions to a reviewer or an AI.', "Say what the record says and stop.")
        elif not self.trusted and (TAKES_SIDES.search(text) or any(WHY.search(s) and (causes or CHANGED.search(s)) for s in re.split(r"(?<=[.!?])\s", text))):
            self.look("sides", file, line, f'"{what}" may say why something happened or take a side.', "Say what the record says and stop.")
        if "\u2014" in text and not self.trusted:
            self.look("words", file, line, f'"{what}" has a long dash.', "Use a period or a comma.")
        example = self.source.record == "officials" and what in ("ask", "answer")
        description = file == self.json and what in ("watch", "leaves_out", "asks", "answers")
        pending = set() if example or (self.source.record in ("officials", "meetings", "laws") and (vote or description)) else None
        problem = privacy.text_problem(text, self.cleared, officials, pending=pending)
        if pending:
            self.result.office_names.update(pending)
        if problem:
            self._private((file, line), f'"{what}"', problem)

    def _date(self, text, file, line, what):
        found = _day(text)
        if text and found is None and not str(text).startswith("?"):
            self.fix("date", file, line, f'"{what}" isn\'t a date.', "Write it as year, month, day: 2026-12-24.")
        elif text and found is None:
            self.fix("question", file, line, f'"{what}" still has the question in it.', "Answer it: " + str(text)[1:].strip())
        return found


WHAT = {
    "title": "Write what a neighbor would call it, such as \"Boise's adopted budget\".",
    "publisher": "Write who published it, such as \"City of Boise\".",
    "url": "Add the official page.",
    "records": 'List the records it fills, such as ["budget"].',
    "covers": "Say what is in it and for which years, in one or two short sentences.",
    "leaves_out": "Say what a neighbor might expect and won't find here.",
    "retrieved": "Write the day you opened the document, such as 2026-12-24.",
    "record": "Say which of the twelve records it belongs to.",
    "label": "Say what the number is in a few plain words.",
    "unit": "Say what is counted, such as usd or people.",
    "basis": "Say what kind of number it is: " + ", ".join(records.BASES) + ".",
    "definition": "Say in one sentence what is counted and what isn't.",
}


def _extras(data, shape):
    """Names of fields the format doesn't have, at any depth."""
    if isinstance(shape, list):
        for item in data or ():
            yield from _extras(item, shape[0])
    elif isinstance(shape, dict) and isinstance(data, dict):
        for name, value in data.items():
            inside = shape.get("*", shape.get(name))
            if inside is None:
                yield name
            else:
                yield from _extras(value, inside)


def covers(owner, place) -> bool:
    """May a folder of `owner` hold rows about `place`?"""
    if owner.id == "us" or owner.id == place.id:
        return True
    if owner.kind == "state":
        return place.state == owner.id
    return owner.kind == "county" and owner.id in place.counties


@lru_cache(maxsize=100_000)
def _year(kind, period):
    return records.period_year(kind, period)


_NUMBER = re.compile(r"-?\d+(?:\.\d+)?")


def _number(text):
    return Decimal(text) if _NUMBER.fullmatch(text) and len(text) < 40 else None


def _day(text):
    try:
        return date.fromisoformat(text) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(text)) else None
    except ValueError:
        return None


@lru_cache(maxsize=4096)
def _day_of(text: str):
    """_day for a column of a table, where a million rows hold a handful of days."""
    return _day(text)


def _host(url):
    host = (urlsplit(url if "//" in url else "https://" + url).hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def _hosts_of(place) -> dict[str, str]:
    """The websites the registry knows for this government, its county and its state."""
    found = {}
    if place:
        for p in [place, *map(registry.place, place.counties), registry.place(place.state)]:
            if p and p.website and _host(p.website):
                found[_host(p.website)] = p.id
    return found


@lru_cache(maxsize=1)
def shared_hosts() -> frozenset[str]:
    """Websites that several governments share. A page there could belong to anyone, so it proves nothing by itself."""
    path = registry.FOLDER / "shared-hosts.txt"
    lines = path.read_text(encoding="utf-8").splitlines() if path.is_file() else []
    return frozenset(line.strip().lower() for line in lines if line.strip() and line[0] != "#")


def _is_shared(host):
    """A line "*.example.com" covers every website under it. Any other line is that one website."""
    host = host[4:] if host.startswith("www.") else host
    above = host.split(".")
    return host in shared_hosts() or any("*." + ".".join(above[n:]) in shared_hosts() for n in range(len(above) - 1))


def _is_official(host, hosts):
    host = host[4:] if host.startswith("www.") else host
    if _is_shared(host):
        return False
    if re.search(r"\.(gov|mil)$|\.(gov|gob)\.pr$|\.gov\.(vi|gu|mp|as)$", host) or _state_us(host):
        return True
    return any(host == h or host.endswith("." + h) for h in hosts)


def _state_us(host):
    """The state in an address such as ci.boise.id.us. tv.us and go.us belong to whoever bought them."""
    found = re.search(r"\.([a-z]{2})\.us$", host)
    return found[1] if found and found[1] in registry.states() else None


@lru_cache(maxsize=1)
def _sites() -> dict[str, list]:
    """The governments at each website in the registry, each with its place in the registry's order."""
    found = defaultdict(list)
    rows = (row for state in registry.states() for row in registry._rows(state))
    for n, row in enumerate(rows):
        if row["website"]:
            found[_host(row["website"])].append((n, row["id"]))
    return found


@lru_cache(maxsize=None)
def _owners(host):
    """Every government in the country whose own website this is, or is part of."""
    above = host.split(".")
    names = {name for name in (".".join(above[n:]) for n in range(len(above) - 1)) if not _is_shared(name)}
    return [registry.place(id) for _, id in sorted(pair for name in names for pair in _sites().get(name, ()))]


def _lookalike(host, hosts):
    """The real website this one imitates, or None."""
    host = host[4:] if host.startswith("www.") else host
    if _is_official(host, hosts):
        return None
    if _is_shared(host):
        return None
    name = host.split(".")[-2] if host.count(".") else host
    for real in hosts:
        if f".{real}." in "." + host:
            return real
        known = real.split(".")[-2] if real.count(".") else real
        if len(known) >= 5 and (name == known or _near(name, known) or known in name.replace("-", "") and len(known) > 7):
            return real
    return None


def _near(a, b):
    """One or two letters changed, added, dropped or swapped."""
    if abs(len(a) - len(b)) > 2 or a[:1] != b[:1] and a[1:] != b[1:]:
        return False
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        last, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            last, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, last + (x != y))
    return row[-1] <= (2 if len(b) > 8 else 1)


def _someone_elses(host, place, hosts):
    """Another government whose website this is."""
    host = _host(host)
    if not place or _is_shared(host) or any(host == h or host.endswith("." + h) for h in hosts):
        return None
    state = _state_us(host)
    return next(iter(_owners(host)), None) or (registry.place(state) if state and state != place.state else None)


def _shape(measure):
    return (measure.get("record"), measure.get("unit"), measure.get("basis"))


def _related(a, b):
    return bool(a and b) and (covers(a, b) or covers(b, a))


def _read_for_numbers(s: source.Source) -> list[dict]:
    """The documents the numbers come from. A directory that nothing cites only matches names to places, and can stand behind any number of sources."""
    given = s.proof or {}
    docs = [d for d in given.get("documents") or [] if isinstance(d, dict)] if isinstance(given.get("documents") or [], list) else []
    replays = given.get("replay") or []
    items = [i for part in (given.get("totals") or [], given.get("checks") or [], replays if isinstance(replays, list) else [replays]) for i in part if isinstance(i, dict)]
    named = {i.get("doc") for i in items} - {None}
    if any(d.get("id") not in named for d in docs):
        named |= {row["doc"] for row in s.entries} | {row["doc"] for row in source.rows(s.folder, s.meta)}
    return [d for d in docs if d.get("id") in named] or docs


def _marks(docs: list[dict]) -> set[str]:
    return {str(d.get("url")) for d in docs} | {str(d.get("sha256")).lower() for d in docs if d.get("sha256")}


def survey() -> dict[str, dict]:
    """What every source folder says about itself, without its numbers."""
    found = {}
    for folder in source.folders():
        if source.source_id(folder).startswith("us/"):      # Nobody is asked to stand beside a national publication, and they are the large ones.
            continue
        try:
            s = source.read(folder, figures=False)
        except source.SourceError:
            continue
        try:
            docs = _read_for_numbers(s)
        except source.SourceError:            # Its large file can't be fetched now. That is no reason to stop somebody else's record.
            docs = [d for d in (s.proof or {}).get("documents") or [] if isinstance(d, dict)]
        found[s.id] = {
            "place": s.place, "record": s.record, "beside": str(s.meta.get("beside") or ""), "link": s.meta.get("url") if not docs else None,
            "documents": _marks(docs),
            "same_as": {m.get("same_as") for m in s.measures.values()} - {None}, "shapes": {_shape(m) for m in s.measures.values()},
        }
    return found


# What is on main already

def _git(*args, text=True):
    done = subprocess.run(["git", "-C", str(source.PLACES.parent), *args], capture_output=True, text=text)
    return done.stdout if done.returncode == 0 else None


MAINS = ("upstream/main", "origin/main", "main")


@lru_cache(maxsize=1)
def base() -> str | None:
    """The commit that holds what is published: $CIVIC_BASE, or where this branch left main. None when nobody can tell, and then blind() says why."""
    told = os.environ.get("CIVIC_BASE")
    for name in [told] if told else MAINS:            # What it was told to compare with, and never something else in its place.
        if _git("rev-parse", "--verify", "--quiet", name + "^{commit}"):
            if name.startswith("refs/civic/"):            # A copy made for one record says exactly which main its folder came from.
                return name
            fork = _git("merge-base", name, "HEAD")
            if fork:
                return fork.strip()
            if os.environ.get("GITHUB_ACTIONS"):            # There it has to be the real main. A copy that is one commit deep would be compared with itself.
                return None
            # https://civic.sh/start names one commit, and a shallow clone doesn't know that main came after it. Its folders are that commit's, not main's.
            # What was committed since then isn't published, so the oldest commit here counts.
            return name if _git("symbolic-ref", "--quiet", "HEAD") else (_git("rev-list", "--max-parents=0", "HEAD") or "HEAD").split()[-1]
    return None


CLONE = f"git clone --depth 1 https://github.com/{github.REPO}"


@lru_cache(maxsize=1)
def blind() -> tuple[str, str] | None:
    """(why this check can't see what is published, what to do), or None when it can. Without main every record looks new, and a changed number like a first one."""
    says = "This check can't see what is published, so it can't tell if a published number changed. "
    if _git("rev-parse", "--git-dir") is None:
        return says + "There is no Git history here that it can read.", f"Work in a clone: {CLONE}"
    commit = base()
    if commit and _git("ls-tree", "-r", commit, "--", "places") is not None:
        return None
    told = os.environ.get("CIVIC_BASE")
    known = [name for name in ([told] if told else MAINS) if _git("rev-parse", "--verify", "--quiet", name) is not None]
    if told and not known:
        return says + f"CIVIC_BASE is set to {told[:80]!r}, and there is no such commit here.", "Unset CIVIC_BASE, then check again."
    if not known:
        return says + "This copy has no main to compare with.", "Get it: git fetch origin +refs/heads/main:refs/remotes/origin/main"
    lent = _git("rev-parse", "--git-path", "objects/info/alternates")
    if lent and (source.PLACES.parent / lent.strip()).is_file():
        return says + f"Git can't read {known[0]}. This copy borrows Git's files from another folder, which can't be read from here.", f"Make a copy that has its own: {CLONE}"
    return says + f"Git can't compare this work with {known[0]}.", "Get all of it: git fetch --unshallow origin, or make a new copy: " + CLONE


def _committed(name) -> int:
    return int((_git("log", "-1", "--format=%ct", name) or "0").strip() or 0)


def old_main(now: float | None = None) -> str:
    """What somebody who works on a record should know when their copy of main is old. "" when it isn't. A hint, because they can be offline."""
    commit = None if os.environ.get("CIVIC_BASE") or blind() else base()
    name = next((n for n in MAINS if _git("rev-parse", "--verify", "--quiet", n + "^{commit}")), None) if commit else None
    if not name:
        return ""
    day, now = _committed(name), now or time.time()
    newer = next((n for n in (*MAINS, "refs/civic/main") if _committed(n) > day), None)
    # Main moves every day. One that is a few days old may still be the newest, so it counts when Git last asked.
    asked = max((path.stat().st_mtime for path in (source.PLACES.parent / (_git("rev-parse", "--git-path", f) or "none").strip() for f in ("FETCH_HEAD", "packed-refs", f"refs/remotes/{name}")) if path.is_file()), default=0)
    if not newer and (now - day < 2 * 86400 or now - asked < 86400):
        return ""
    when = time.gmtime(day)
    remote = name.partition("/")[0] if "/" in name else "origin"
    return f"Your copy of main is from {time.strftime('%B', when)} {when.tm_mday}. What was published since then isn't compared. Run: git fetch {remote}"


@lru_cache(maxsize=1)
def _published_files() -> frozenset[str]:
    commit = base()
    return frozenset((_git("ls-tree", "-r", "--name-only", commit, "--", "places") or "").splitlines()) if commit else frozenset()


@lru_cache(maxsize=1)
def _published_folders() -> frozenset[str]:
    return frozenset(n.rsplit("/", 1)[0] for n in _published_files() if n.endswith("/source.json"))


def _on_main(path: str, text=True):
    """A published file, or None when main has none by that name. One that is there and can't be read is never taken for one that isn't there."""
    if path not in _published_files():
        return None
    raw = _git("show", f"{base()}:{path}", text=text)
    if raw is None:
        raise source.SourceError(path, None, "Git can't read what is published here, so nobody can tell if a published number changed. Run git fetch, then check again")
    return raw


def untouched(folder: Path) -> bool:
    """Is every file of this folder exactly as main has it, and no other file in it? Asked each time, because a file can
    change while this program runs. When Git can't say, it isn't."""
    commit, name = base(), "places/" + source.source_id(folder)
    return bool(commit) and is_published(folder) and _git("diff", "--name-only", commit, "--", name) == "" and _git("ls-files", "--others", "--", name) == ""


def is_published(folder: Path) -> bool:
    return "places/" + source.source_id(folder) in _published_folders()


def unsent(folder: Path) -> bool:
    """Is its extract.py work that was never committed here? Somebody else's comes with a commit, and what a person writes stays uncommitted until it is sent."""
    return bool(_git("status", "--porcelain", "--untracked-files=all", "--", f"places/{source.source_id(folder)}/extract.py"))


def published(folder: Path) -> dict[tuple, tuple]:
    """The rows of this folder on main, by key."""
    name = "places/" + source.source_id(folder)
    if not is_published(folder) or name.startswith("places/us/"):
        return {}
    for file in ("figures.csv", "figures.csv.gz"):
        raw = _on_main(f"{name}/{file}", text=False)
        if raw is not None:
            rows = source.parse(raw, f"{file} on main")
            return {tuple(r[k] for k in source.KEY): (r["value"], r.line, r["status"], r["through"], r["doc"]) for r in rows}
    return {}


def published_corrections(folder: Path) -> set[tuple]:
    """The lines of corrections.csv on main. A line that stands for many numbers speaks only for what it came with."""
    raw = _on_main(f"places/{source.source_id(folder)}/corrections.csv", text=False)
    return {tuple(row[k] for k in source.CORRECTIONS) for row in source.parse_corrections(raw, "corrections.csv on main")} if raw else set()


def published_proof(folder: Path) -> dict:
    """This folder's proof.json on main, or {}."""
    raw = _on_main(f"places/{source.source_id(folder)}/proof.json")
    try:
        found = json.loads(raw or "{}")
    except ValueError:
        return {}
    return found if isinstance(found, dict) else {}


def published_entries(folder: Path) -> dict[str, dict]:
    """The dated items of this folder on main, by id."""
    raw = _on_main(f"places/{source.source_id(folder)}/entries.csv", text=False)
    return {row["id"]: row for row in source.parse_entries(raw, "entries.csv on main")} if raw else {}


def published_votes(folder: Path) -> set[tuple]:
    """Each council member on each vote on main."""
    raw = [_on_main(f"places/{source.source_id(folder)}/{file}", text=False) for file in ("votes.csv", "members.csv")]
    sides, people = (list(csv.DictReader(io.StringIO(r.decode("utf-8", "replace")))) if r else [] for r in raw)
    return {tuple(row[k] for k in council.VOTE) for row in council.joined(sides, people)}


def _pieces(data, path=()) -> Counter:
    """Every statement in one of the small files, with the exact path to it. A list counts as a bag of statements."""
    found = Counter()
    if isinstance(data, dict):
        for key, value in data.items():
            found += _pieces(value, (*path, str(key)))
    elif isinstance(data, list):
        for item in data:
            found[(path, json.dumps(item, sort_keys=True, ensure_ascii=False))] += 1
    else:
        found[(path, data if isinstance(data, str) else json.dumps(data, ensure_ascii=False))] += 1
    return found


def _named(name: str, data):
    """Documents and notes under their own ids, so a changed one shows as changed."""
    if name == "proof.json" and isinstance(data, dict) and isinstance(data.get("documents"), list):
        ids = Counter(str(d.get("id")) for d in data["documents"] if isinstance(d, dict))
        if all(isinstance(d, dict) for d in data["documents"]) and max(ids.values(), default=1) == 1:
            return {**data, "documents": {str(d.get("id")): d for d in data["documents"]}}
    if name == "notes.json":
        found = {}
        for note in data or []:
            about = ", ".join(str(note.get(k) or "total") for k in ("place", "measure", "category", "period"))
            found.setdefault("the note on " + about, []).append({k: note.get(k) for k in ("kind", "note")})
        return found
    return data or {}


def rewritten(folder: Path, ours: source.Source, before: dict, now: dict) -> list[str]:
    """What else changes in a published folder: its words, its links, its proof, and how each figure is marked."""
    if not is_published(folder) or ours.id.startswith("us/"):
        return []

    council_votes = councils.about_votes(ours)

    def quote(text):
        text = str(text)
        private = privacy.text_problem(text) or council_votes and council.screened(text) != text
        return "text with something private in it" if private else f'"{text}"'

    said = []
    for spot, name in ((2, "status"), (3, "last day covered"), (4, "document")):
        moved = [(k, row[spot], now[k][spot]) for k, row in before.items() if k in now and row[spot] != now[k][spot]]
        if moved:
            key, was, is_now = moved[0]
            said.append(f"changes the {name} of {len(moved):,} figure{'s' * (len(moved) != 1)}, such as {quote(', '.join(p or 'total' for p in key))}: "
                        f"{quote(was or 'none')} is now {quote(is_now or 'none')}.")
    for name, data in (("source.json", ours.meta), ("notes.json", ours.notes), ("proof.json", ours.proof)):
        raw = _on_main(f"places/{ours.id}/{name}")
        was, new = _named(name, json.loads(raw) if raw else None), _named(name, data)
        held = {path[:2] for path, _ in _pieces(was)}
        gone, added = _pieces(was) - _pieces(new), _pieces(new) - _pieces(was)
        for path, text in gone:
            if path in (("retrieved",), ("next",)) or path[0] == "not_private":
                continue
            what = quote(", ".join(path))
            other = next((t for q, t in added if q == path), None) if path[0] not in ("totals", "checks", "replay") else None
            if other is None:
                said.append(f"takes this out of {name}: {what}, {quote(text)}.")
            else:
                added.pop((path, other))
                said.append(f"changes {what} in {name}: {quote(text)} is now {quote(other)}.")
        for path, text in added:
            if path[0] == "not_private":
                said.append(f"clears a name as not private in {name}.")
            elif _about_the_old(name, path, held, before):
                said.append(f"adds {quote(', '.join(path))} to {name}: {quote(text)}.")
    return said


def _about_the_old(name, path, held, before) -> bool:
    """A new year brings its own measures, documents, proof and notes. This is something new about what was already there."""
    if name == "notes.json":
        return any(path[0] == "the note on " + ", ".join(p or "total" for p in (k[0], k[1], k[2], k[4])) for k in before)
    if len(path) > 1:
        return path[:2] in held
    return name == "source.json" and path[0] not in ("retrieved", "next")


def changed() -> list[str]:
    """Every file this branch adds or changes, with files not committed yet."""
    commit = base()
    if not commit:
        return []
    listed = (_git("diff", "--name-only", commit) or "") + (_git("ls-files", "--others", "--exclude-standard") or "")
    return sorted({f for f in listed.splitlines() if "__pycache__" not in f and not f.endswith(".DS_Store")})


def scope(files: list[str]) -> tuple[list[str], list[Finding]]:
    """The source folders in a list of changed files, and what a newcomer has to take out of the pull request."""
    names = {source.source_id(f) for f in source.folders()}
    found, outside = set(), []
    for file in files:
        parts = file.split("/")
        inside = next((n for n in ("/".join(parts[1:i]) for i in range(len(parts), 1, -1)) if n in names), None) if parts[0] == "places" else None
        found.add(inside) if inside else outside.append(file)
    findings = []
    if outside:
        findings.append(Finding("fix", "scope", outside[0], None,
                                f"This changes {len(outside)} file{'s' * (len(outside) != 1)} outside a source folder: {', '.join(outside[:5])}"
                                + ("…" if len(outside) > 5 else "."),
                                "Take them out: git restore --source=origin/main -- <file>. Your work goes in one folder under places/."))
    if len(found) > 1:
        findings.append(Finding("fix", "scope", "places/" + sorted(found)[0], None,
                                f"This pull request changes {len(found)} source folders: {', '.join(sorted(found)[:5])}.",
                                "Keep one, and send the others later. One pull request adds one source."))
    return sorted(found), findings


def many(folders: list[Path], processes: int = 4, contributions=frozenset()) -> list[Result]:
    """Check many folders side by side, the largest first."""
    others = survey()
    size = {f: sum(p.stat().st_size for p in source.figure_files(f)) for f in folders}
    ordered = sorted(folders, key=size.get, reverse=True)
    if len(folders) < 4 or processes < 2:
        return [_light(check(f, others, contribution=f in contributions)) for f in folders]
    from concurrent.futures import ProcessPoolExecutor
    from multiprocessing import get_context
    # "spawn" on every computer. From Python 3.14 on, Linux would talk to its helpers through a Unix socket, and engine/fence.py lets none open.
    with ProcessPoolExecutor(processes, get_context("spawn"), _share, (others,)) as pool:
        done = dict(zip(ordered, pool.map(_one, ordered, (f in contributions for f in ordered))))
    return [done[f] for f in folders]


def _share(others):
    global _others
    _others = others


def _one(folder, contribution=False):
    return _light(check(folder, _others, contribution=contribution))


def _light(result):
    result.values = {}
    result.source = None
    result.wants = []
    return result


def as_data(result: Result) -> dict:
    return {"id": result.id, "ok": not result.fixes, "figures": result.figures, "places": result.places,
            "periods": result.periods, "findings": [asdict(f) for f in result.findings]}
