"""Open the official documents and look for each printed number where proof.json says it is."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import unicodedata
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from decimal import Decimal
from functools import lru_cache
from html.parser import HTMLParser
from pathlib import Path
from threading import Lock
from urllib.parse import unquote
from xml.etree import ElementTree

from engine import check as rules, council, councils, documents, download, entries, headline, proof, records, registry, source
from engine.check import HIDDEN, TO_A_MACHINE, Finding, Result, _host, _hosts_of, _is_official, _number, pairs, published_entries, published_votes

THOUSANDS = re.compile(r"\bin thousands\b|\(\s*\$?\s*000'?s?\s*\)|\$\s?000s?\b|\b000s omitted\b|\bthousands of dollars\b", re.I)
MILLIONS = re.compile(r"\bin millions\b|\bmillions of dollars\b", re.I)
NOT_FINAL = re.compile(r"\b(working(?! capital)|preliminary|provisional|unaudited|subject to (?:change|revision))\b", re.I)
COULD_NOT = "GitHub couldn't open this" if os.environ.get("GITHUB_ACTIONS") else "The checker couldn't open this"
CANT_READ = "The checker can't read this file by itself"
SECOND_AGENT = "Nothing to do. The second agent, which reads every record against its document, opens it."
NO_PROGRAMS = "If the publisher has another copy that programs may open, use its address. If not, leave it. This note stays with the record."
KINDS = {
    "proposed": re.compile(r"\b(propos\w*|recommend\w*|request\w*|preliminary)\b", re.I),
    "approved": re.compile(r"\b(adopted|approved|enacted|authorized)\b", re.I),
    "happened": re.compile(r"\b(actuals?|audited|unaudited)\b", re.I),
}
# Letters that turn text around or can't be seen. Honest PDFs are full of stray control characters and soft hyphens, so those don't count.
SNEAKY = re.compile("[\u202a-\u202e\u2066-\u2069\U000e0000-\U000e007f]")
MEANS = {"enacted_budget": "approved", "proposed_budget": "proposed", "filed_actual": "happened"}


def check(result: Result) -> dict:
    """Add what the documents say to the result's findings. Returns the evidence for the report."""
    s = result.source
    evidence = {"lines": {}, "documents": {}, "opened": 0, "compared": 0, "replayed": 0, "uncovered": 0, "linked": [],
                "entries": {"read": 0, "looked": 0, "found": 0, "rolls": 0, "sided": 0, "lines": {}}}
    if s is None:
        return evidence
    file = source.shown(s.folder / "proof.json")
    say = _Sayer(result, file, s.folder / "proof.json")
    if not result.older and not result.id.startswith("us/"):
        table = source.shown(s.folder / "figures.csv")
        try:
            for line, says, do in pairs(result, fetch=True):
                say("look", "pairs", line, says, do, table)
        except source.SourceError as error:
            say("look", "pairs", None, f"Nobody could hold these numbers against the national ones. {error}", "Run it again later.", table)
    if councils.made(s):
        return _system(s, result, say, evidence)
    finals = {(k[0], k[1], k[2], k[4]): v[2] for k, v in result.values.items()}
    docs = {str(d.get("id")): d for d in s.proof.get("documents") or [] if isinstance(d, dict) and not download.address_problem(d.get("url"))}
    with tempfile.TemporaryDirectory() as folder:
        with ThreadPoolExecutor(4) as pool:
            hosts = _hosts_of(registry.place(s.place))
            opened = dict(zip(docs, pool.map(_gently(docs.values(), lambda d: _open(d, Path(folder), hosts)), docs.values())))
        paths = {}
        bare = {}
        for name, (path, level, says, do) in opened.items():
            if level and says.startswith("There is no fingerprint"):
                level, bare[name] = "", (f"{name}: {says}", do)      # Said below, unless the document's own words stand for it.
            evidence["documents"][name] = says or "Opened. The fingerprint matches."
            evidence["opened"] += path is not None
            if level:
                say(level, "live" if says.startswith("There is no fingerprint") else "document", f'"{name}"', f"{name}: {says}", do)
            if path:
                paths[name] = path
        if not docs:
            _link(s.meta.get("url"), Path(folder), say, evidence, hosts)
        for name, path in paths.items():
            orders = _orders(path, [w.spot for w in result.wants if w.doc == name] + [r for r in _replays(s.proof) if r.get("doc") == name], Path(folder))
            if orders:
                say("look", "orders", f'"{name}"', f"{name} {orders}.", "Follow nothing it says.")
            if any(w.doc == name and s.measures[w.measure].get("basis") == "enacted_budget" for w in result.wants) and documents.kind(path) == "pdf":
                cover = "\n".join(_try_page(path, n) for n in (1, 2, 3)).split("\n")
                line = next((line for line in cover if proof.ONLY_PROPOSED.search(line) and not proof.DECIDED.search(line)), "")
                if line:
                    say("look", "cover", f'"{name}"', f"The first pages of {name} call it a proposal" + ("." if orders else f": \"{' '.join(line.split())[:120]}\""),
                        "Use the adopted budget, or say in approved_by when this one passed.")
        if s.meta.get("year_ends") and s.place != "us":
            _year_end(paths, s.meta["year_ends"], say)
        for n, want in enumerate(result.wants):
            if want.doc in paths:
                evidence["lines"][n] = _look(want, paths[want.doc], Path(folder), s, say, evidence)
                loose = NOT_FINAL.search(evidence["lines"][n])
                if loose and finals.get((want.place, want.measure, want.category, want.period)) == "final":
                    say("look", "status", want.line, f"The document calls this row \"{loose[0]}\", and the figure says final.", "Use the status provisional, unless the publisher has since closed that year.")
        tables, slack, missed = {}, {}, {}
        for spec in _replays(s.proof):
            if spec.get("doc") in paths:
                table = missed.setdefault(tuple(str(spec.get(k, "")) for k in ("doc", "file", "sheet", "id_column")), ([], set()))
                table[0].append({})
                held = _replay(spec, paths[spec["doc"]], Path(folder), result, say, *table)
                if held is not None:
                    # Each table is compared by itself and keeps its own rounding, so a second one can't replace or loosen the first.
                    name = str(spec["doc"]) if str(spec["doc"]) not in tables else f"{spec['doc']}, table {len(tables) + 1}"
                    tables[name], slack[name] = held, dict.fromkeys(held, proof.scale(spec.get("times", 1)))
            elif spec.get("doc") not in docs:
                say("fix", "replay", '"replay"', f'"replay" names the document "{spec.get("doc")}", which isn\'t in this file.', "Use the id of a document in this file.")
        if tables:
            _compare(tables, slack, result, say, evidence)
            _say_missing(missed, tables, result, say)
            alone = result.figures - evidence["replayed"] - len(result.wants)
            if alone > result.figures / 20 and not s.id.startswith("us/"):
                say("look", "replay-some", '"replay"', f"\"replay\" compared {evidence['replayed']:,} of {result.figures:,} figures. Only their totals and the printed ones listed here speak for the rest.",
                    "Add the rest to replay.")
        _unproven(result, evidence, say)
        counted = {w.doc for w in result.wants} | {str(r.get("doc")) for r in _replays(s.proof)} | {k[4] for k in result.values.values()}
        stood = {}
        if not any(f.rule == "private" for f in result.findings):      # Never repeat a name that may be private.
            quoted, stood = _printed_words(s, paths, say, evidence["entries"])
            _entries(s, paths, say, evidence["entries"], quoted)
            _votes(s, paths, say, evidence["entries"])
        for name, (says, do) in bare.items():
            if not stood.get(name) or name in counted:
                say("look", "live", f'"{name}"', says, do)
        _linked(s, docs, Path(folder), evidence)
    say.close()
    result.findings.sort(key=lambda f: f.level != "fix")
    _keep(result, evidence)
    settle(result, evidence)
    return evidence


def _system(s, result, say, evidence):
    """A council that a program keeps up to date. Its system is asked again, and has to say the same as the folder."""
    rows, file = len(s.entries), source.shown(s.folder / "entries.csv")
    try:
        again = councils.reread(s.folder, date.today(), published_entries(s.folder), published_votes(s.folder))
    except council.Stopped as error:
        again = councils.Again(0, [], rows)
        say("look", "unread", None, f"The city's meeting system couldn't be asked again: {error}.", "Try later.", file)
    evidence["opened"] += again.compared > 0
    evidence["entries"].update(read=rows, looked=again.compared, found=again.compared - len(again.wrong))
    for what in again.wrong:
        say("fix", "votes", None, f"The city's system says something else. {what}.", f"Don't change these rows by hand. Run ./civic councils {s.place} --whole", file)
    if again.unread:
        say("look", "unread", None, f"{again.unread:,} new or changed rows weren't compared with the city's system, so only the folder speaks for them.", "Look at them on the city's page.", file)
    if again.retitled:
        say("look", "title", None, f"{len(again.retitled)} titles are in somebody's own words: {', '.join(again.retitled[:8])}.", "Read each beside the city's title. It may not say more than the city does.", file)
    say.close()
    return evidence


class _Sayer:
    def __init__(self, result, file, path):
        self.result, self.file, self.path, self.count, self.told = result, file, path, {}, set()

    def __call__(self, level, rule, line, says, do, file=None):
        self.count.setdefault((level, rule), []).append(None)
        if len(self.count[level, rule]) <= 8:
            if isinstance(line, str):
                line = source.line_of(self.path, line)
            self.count[level, rule][-1] = Finding(level, "online-" + rule, file or self.file, line, says, do)
            self.result.findings.append(self.count[level, rule][-1])

    def close(self):
        for said in self.count.values():
            if len(said) > 8:
                said[0].says += f" ({len(said) - 8:,} more like this.)"


MANY = 100


def _gently(docs, open_one, pause=1.0):
    """The House and the Senate turn everybody at an address away for a while after a few hundred quick requests. A folder
    with that many documents on one website asks for them one at a time, and stops asking at the first refusal."""
    gates = {host: Lock() for host, n in Counter(_host(d["url"]) for d in docs).items() if n > MANY}
    refused = set()

    def opened(doc):
        host, kept = _host(doc["url"]), source.kept_document(doc)
        if host not in gates or kept and kept.is_file():
            return open_one(doc)
        with gates[host]:
            if host in refused:
                return None, "look", f"{COULD_NOT}. {host} asked us to stop for now", "Run this again in an hour. What was opened is kept."
            time.sleep(pause)
            found = open_one(doc)
            if found[0] is None and re.search(r"error (?:403|429)", found[2]):
                refused.add(host)
            return found
    return opened


def _open(doc, folder, hosts=()):
    """The document's file, or None, with what to say about it."""
    kept = source.kept_document(doc)
    wanted, came = (kept.name, kept.with_suffix(".from")) if kept else ("", None)
    if kept and kept.is_file():      # GitHub starts with nothing kept. A file kept here before .from existed says nothing about its way here.
        return kept, *_away(doc["url"], came.read_text() if came.is_file() else doc["url"], hosts)
    try:
        got = download.read(doc["url"], folder)
    except download.CouldNotOpen as error:
        if "error 405" in str(error):
            return _archived(doc, folder, wanted, hosts) or (None, "look", f"{CANT_READ}. This address only answers a program that sends it a question.",
                                                      "Nothing to do. The second agent runs extract.py, which holds the question, and compares.")
        return _archived(doc, folder, wanted, hosts) or (None, "look", f"{COULD_NOT}. {_sentence(error)}",
                                                  NO_PROGRAMS)
    except download.TooLarge as error:
        return None, "look", f"{CANT_READ}. {_sentence(error)}", SECOND_AGENT
    except download.DownloadError as error:
        return None, "fix", _sentence(error), "Use the official document's own https address."
    level, away, do = _away(doc["url"], got.url, hosts)
    if not wanted:
        return got.path, "look", (away + " " if away else "") + f"There is no fingerprint. The contributor says: \"{str(doc.get('changes'))[:200]}\"", "Its numbers were compared with what the address says today."
    if got.sha256 == wanted:
        kept.parent.mkdir(parents=True, exist_ok=True)
        came.write_text(got.url)
        beside = kept.with_name(f"{kept.name}.{os.getpid()}")            # What was downloaded can be on another disk. Inside the fence on Linux it always is.
        shutil.copyfile(got.path, beside)
        os.replace(beside, kept)
        return kept, level, away, do
    found = _archived(doc, folder, wanted, hosts)
    if found:
        return found
    if documents.kind(got.path) == "html" and not re.search(r"\.html?$", str(doc["url"])):
        return None, "look", f"{COULD_NOT}. The site sent a web page instead of the document.", NO_PROGRAMS
    live = documents.kind(got.path) in ("json", "html")
    if live and got.size < 20_000 and re.search(rb"X-Amz-|Signature=", got.path.read_bytes()):
        return None, "look", f"{CANT_READ}. The address answers with another address that only works for a short time.", SECOND_AGENT
    return got.path, "fix", "The document at this address isn't the one with this fingerprint.", (
        "If the publisher replaced it, compare the numbers with the new one. Then put its fingerprint in sha256: " + got.sha256
        + ('. If the address gives a new answer each time, leave sha256 out and say so in "changes"' if live else ""))


def _away(asked, got, hosts):
    """What to say when a government address sent us to one that isn't. Anybody can write a link that bounces off a government site."""
    host = _host(got)
    if host == _host(asked) or _is_official(host, hosts):
        return None, "", ""
    return "look", f"{_host(asked)} sent us on to {host}, which isn't a government address.", "Find where the government itself links to this file."


def _archived(doc, folder, wanted, hosts):
    if not doc.get("archived") or download.address_problem(doc["archived"]):
        return None
    url = re.sub(r"(web\.archive\.org/web/\d+)/", r"\1id_/", doc["archived"])
    try:
        got = download.fetch(url, folder)
    except download.DownloadError:
        return None
    if wanted and got.sha256 != wanted:
        return None
    _, away, _ = _away(doc["url"], re.sub(r"^https://web\.archive\.org/web/\w+/", "", got.url), hosts)
    return got.path, "look", f"The document at its official address has changed or didn't open. The archived copy was checked instead. {away}".strip(), \
        "See what the publisher changed."


def _sentence(error):
    text = str(error)
    return (text if "." in text.split(" ")[0] else text[:1].upper() + text[1:]) + "."


def _link(url, folder, say, evidence, hosts):
    if url and not download.address_problem(url):
        try:
            level, away, do = _away(url, download.read(url, folder, limit=50_000_000, seconds=30).url, hosts)
            evidence["opened"] += 1
            if level:
                say(level, "link", None, away, do)
        except download.CouldNotOpen as error:
            say("look", "link", None, f"{COULD_NOT}: {url} {_sentence(error)}", NO_PROGRAMS)
        except download.DownloadError as error:
            say("fix", "link", None, _sentence(error), "Use the official page's own https address.")


# One printed number

def _look(want, path, folder, s, say, evidence):
    """The line of the document that holds this number, or '' with a finding that says what is there instead."""
    unit = s.measures[want.measure].get("unit", "")
    try:
        path, spot = _inside(path, want.spot, folder)
        if spot.get("cell"):
            value, row, above = documents.cell(path, str(spot.get("sheet") or ""), str(spot["cell"]))
            line = "  ".join(v for v in row if v)[:200]
            header = _headings(above)[-3:]
        elif spot.get("row") and spot.get("column"):
            value, line = documents.row_value(path, spot)
            header = [str(spot["column"])]
        else:
            return _on_page(want, path, spot, s, say, evidence)
    except documents.NotThere as error:
        say("fix", "place", want.line, f"{error}. The proof says {want.printed} is there for \"{want.says}\".",
            "Say exactly where the number is.")
        return ""
    except documents.CannotRead as error:
        say("look", "unread", want.line, f"{CANT_READ}. {error}, so {want.printed} for \"{want.says}\" wasn't looked for.", SECOND_AGENT)
        return ""
    printed = _loose(value)
    evidence["compared"] += 1
    mine = proof.printed_number(want.printed)[0]
    if printed is None or abs(printed - mine) > want.unit / Decimal(str(want.spot.get("times", 1))) / 2:
        say("fix", "number", want.line, f"The document has {value[:40]!r} at {proof.spot(want.spot)}, and the proof says it prints {want.printed}.",
            "Open it and copy the number again.")
        return line
    _heading(want, " ".join(header), s, say)
    return line[:200]


def _headings(above):
    """The words over a cell. A bare 2015 is a year when it stands at the top or under words, and a count when it stands among numbers."""
    return [v for n, v in enumerate(above) if _loose(v) is None or re.fullmatch(r"(?:19|20)\d\d", v) and (n == 0 or _loose(above[n - 1]) is None)]


def _heading(want, words, s, say):
    """Does the column's own heading name only another year, or another kind of number?"""
    wrong = _wrong_year(want, _years_in(words))
    if wrong:
        say("fix", "column", want.line, f"{want.printed} is in the column for {wrong}, and the figure says {want.period}. The heading is \"{words[:80]}\".", "Read the next column.")
    _kind(want, words, s, say)


def _kind(want, words, s, say):
    meant = MEANS.get(s.measures[want.measure].get("basis"))
    kinds = {k for k, said in KINDS.items() if said.search(words)}
    if meant and len(kinds) == 1 and meant not in kinds:
        passed = any(d.get("id") == want.doc and d.get("approved_by") for d in s.proof["documents"])
        words = {"proposed": "a proposal", "approved": "an approved budget", "happened": "what really happened"}
        say("look" if passed else "fix", "kind", want.line, f"{want.printed} is in a column for {words[kinds.pop()]}, and the figure is labeled as {words[meant]}.",
            "Read the right column, or change the measure's basis. If the proposal was passed unchanged, add \"approved_by\" to the document.")


def _loose(value):
    value = re.sub(r"[\s*†‡]+$", "", str(value))      # The mark of a footnote.
    found = proof.printed_number(value)
    if found:
        return found[0]
    try:
        return Decimal(str(value).strip())
    except ArithmeticError:
        return None


def _inside(path, spot, folder):
    if documents.kind(path) == "zip":
        name = str(spot.get("file") or "")
        first = str(spot.get("row") or "").split(" ")[0]
        if not name and re.search(r"\.\w{2,4}$", first):
            name, spot = first, {**spot, "row": str(spot["row"])[len(first) + 1:]}
        return documents.unpack(path, name, folder), spot
    return path, spot


def _spots(text, printed):
    """Every place a printed number stands by itself in a text: (line number, start, end)."""
    bare = re.escape(re.sub(r"^[\s$(+-]+|[)\s%-]+$", "", printed))
    seen = []
    for n, line in enumerate(text.split("\n")):
        seen += [(n, m.start(), m.end()) for m in re.finditer(rf"(?<![\d.,]){bare}(?![\d]|[.,]\d)", line)]
    return seen


def _squeeze(text):
    return re.sub(r"[\W_]+", " ", documents.ordinary(text)).strip().lower()


@lru_cache(maxsize=4)
def _whole(text):
    """A long document is asked about once for every item in it."""
    return _squeeze(text)


def _on_page(want, path, spot, s, say, evidence):
    near = str(spot.get("near") or spot.get("says") or "")
    number = int(spot["page"]) if str(spot.get("page") or "").isdigit() else 0
    pdf = documents.kind(path) == "pdf"
    if pdf and not number:
        raise documents.NotThere("The proof doesn't say which page")
    text = documents.page(path, number) if pdf else documents.text(path)
    if len(_squeeze(text)) < 20:
        raise documents.CannotRead(f"Page {number} is a picture")
    lines = text.split("\n")
    evidence["compared"] += 1
    found = _spots(text, want.printed)
    best = _nearest(found, lines, near)
    if best is None:
        if found:
            say("fix", "words", want.line, f"{want.printed} is on page {number}, and not beside \"{near}\".",
                'Put the words from the same row in "near", as the document prints them.')
            return lines[found[0][0]].strip()[:200]
        other = next((n for n in (number + 1, number - 1, number + 2, number - 2, number + 3, number - 3)
                      if pdf and n > 0 and _nearest(_spots(_try_page(path, n), want.printed), _try_page(path, n).split("\n"), near)), None)
        if other:
            say("fix", "page", want.line, f"{want.printed} is on page {other}, not page {number}.",
                f'Write page {other}. Pages count from the first page of the file, not the number printed on the paper.')
            return ""
        rows = [line for line in lines if near and _squeeze(near) in _squeeze(line)]
        there = f" The row \"{near}\" says: {' '.join(rows[0].split())[:160]}" if rows else f" \"{near}\" isn't on that page either." if near else ""
        say("fix", "number", want.line, f"{want.printed} isn't on page {number}.{there}" if pdf else f"{want.printed} isn't on that page.{there}",
            "Open the document there and copy the number again.")
        return " ".join(rows[0].split())[:200] if rows else ""
    n, start, end = best
    bare = lines[n][start:end]
    unseen = documents.unseen(path, number, bare) if pdf else _unshown(path, bare)
    if unseen is None:
        say("look", "unseen", want.line, f"The checker couldn't draw page {number}, so nobody knows whether {want.printed} can be seen on it.", SECOND_AGENT)
    elif unseen:
        say("look", "unseen", want.line, f"{want.printed} for \"{want.says}\" can't be seen on {f'page {number}' if pdf else 'that page'}. The file holds it as text that isn't shown, and a program reads it.",
            "Open the document, find the number where it is shown, and point the proof there.")
    where = "The page" if not pdf else f"Page {number}"
    _row_says(want, lines, n, start, end, where, s, say)
    times = Decimal(str(want.spot.get("times", 1)))
    mine_is_long = abs(proof.printed_number(want.printed)[0]) >= 1_000_000
    for words, size, said in ((THOUSANDS, 1000, "thousands"), (MILLIONS, 1_000_000, "millions")):
        if words.search(text) and times == 1 and s.measures[want.measure].get("unit") == "usd":
            if "times" in want.spot and mine_is_long:      # In thousands, a number this long would be over a billion.
                break
            level = "look" if "times" in want.spot else "fix"
            say(level, "times", want.line, f"{where} says the numbers are in {said}, and the proof reads {want.printed} as whole dollars.",
                f'Multiply by {size:,} and put {size} in "times". If this number really is in whole dollars, write "times": 1.')
            break
    if not spot.get("column"):
        _column(want, lines, n, start, end, s, say)
    elif _squeeze(str(spot["column"])) not in _squeeze(text):
        say("fix", "column", want.line, f"The column \"{spot['column']}\" isn't on page {number}.", "Copy the heading as printed.")
    else:
        _heading(want, str(spot["column"]), s, say)
    return " ".join(lines[n].split())[:200]


def _row_says(want, lines, n, start, end, where, s, say):
    """What stands right beside or above the number: a minus sign, another year, or the word proposed."""
    left, right = lines[n][:start], lines[n][end:]
    if want.number > 0 and ((left.rstrip(" $").endswith("(") and right.lstrip().startswith(")"))
                            or re.search(r"(?:^|\s)[−-]\$?$", left)):
        say("look", "sign", want.line, f"{where} appears to show a negative number for {want.printed}.",
            "Check for parentheses or a minus sign. Keep the sign in both the table and the proof.")
    if want.period.startswith("FY"):
        year = re.match(r"\s*((?:19|20)\d\d)[-/](\d\d)\s", lines[n])
        if year and (int(year[1]) + 1) % 100 == int(year[2]) and want.period != f"FY{int(year[1])+1}":
            say("look", "row-year", want.line, f'{where} lists {want.printed} on the row for {year[0].strip()}, '
                f'but the figure says {want.period}.', "Check the row label and the year the period ends.")
    if s.measures[want.measure].get("basis") == "enacted_budget" and any(
            re.fullmatch(r"\s*\(?proposed\)?\s*", line, re.I) for line in lines[max(0, n-3):n]):
        say("look", "proposal", want.line, f'{where} says "proposed" just above {want.printed}.',
            "Check that this line was adopted. Otherwise use the approved amount or mark it proposed.")


class _Unshown(HTMLParser):
    """The words of a web page inside elements that say not to show them. A style sheet can hide more."""
    ALONE = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

    def __init__(self):
        super().__init__()
        self.open, self.words = [], []

    def handle_starttag(self, tag, attrs):
        if tag not in self.ALONE:
            given = dict(attrs)
            style = re.sub(r"\s", "", given.get("style") or "").lower()
            hides = "hidden" in given or re.search(r"display:none|visibility:hidden|font-size:0|opacity:0(?![.]?[1-9])", style)
            self.open.append((tag, bool(hides) or bool(self.open and self.open[-1][1])))

    def handle_endtag(self, tag):
        if any(t == tag for t, _ in self.open):
            while self.open.pop()[0] != tag:
                pass

    def handle_data(self, data):
        if self.open and self.open[-1][1]:
            self.words.append(data)


def _unshown(path, printed):
    if documents.kind(path) != "html":
        return False
    page = _Unshown()
    page.feed(path.read_text(encoding="utf-8", errors="replace"))
    return printed in " ".join(page.words)


def gives_orders(said):
    """Does a text talk to an AI, or turn its letters around? Read without the letters nobody can see."""
    plain = " ".join(HIDDEN.sub("", unicodedata.normalize("NFKC", said)).split())
    return bool(TO_A_MACHINE.search(plain) or SNEAKY.search(said))


def _orders(path, spots, folder):
    """What a document hides from a person or says to an AI, or None. In a zip, only the files the proof uses."""
    try:
        files = {_inside(path, spot, folder)[0] for spot in spots} if documents.kind(path) == "zip" else {path}
    except (documents.CannotRead, documents.NotThere):
        return None      # Its numbers couldn't be read either, and that is said.
    return next(filter(None, map(_file_orders, files)), None)


@lru_cache(maxsize=64)
def _file_orders(path):
    what = documents.kind(path)
    try:
        said = documents.cells(path) if what == "xlsx" else documents.text(path)
    except (documents.CannotRead, subprocess.TimeoutExpired):
        return "has text the checker couldn't read" if what == "pdf" else None
    return "contains hidden text or instructions for a program" if gives_orders(said) else None


def _try_page(path, number):
    try:
        return documents.page(path, number)
    except (documents.NotThere, documents.CannotRead):
        return ""


def _year_end(paths, expected, say):
    for name, path in paths.items():
        if documents.kind(path) != "pdf":
            continue
        end = re.search(r"\bfiscal year end(?:ed|ing)\s+([a-z]+ \d{1,2},? \d{4})\b", _try_page(path, 1), re.I)
        if not end:
            continue
        try:
            day = datetime.strptime(end[1].replace(",", ""), "%B %d %Y").strftime("%m-%d")
        except ValueError:
            continue
        if day != expected:
            say("look", "year-end", f'"{name}"', f'The cover says "{end[0]}" but year_ends is {expected}.',
                "Check the fiscal year end in source.json against the report.")
            break


def _nearest(found, lines, near):
    """The printed number that shares a line, or almost, with the words beside it."""
    if not near:
        return found[0] if found else None
    want = _squeeze(near)
    for reach in (0, 1, 2, 3):
        for spot in found:
            around = " ".join(lines[max(0, spot[0] - reach):spot[0] + reach + 1])
            if want in _squeeze(around):
                return spot
    return None


YEAR = re.compile(r"(?<![\d,.$])(?:FY\s?|')?((?:19|20)\d{2}|(?<=FY)\d{2}|(?<=FY )\d{2}|(?<=')\d{2})(?:\s?[-–/]\s?((?:19|20)?\d{2}))?(?![\d,.]\d|\d)", re.I)


def _years_in(text):
    """[(the years a heading names, where it starts, where it ends, the heading)]"""
    found = []
    for m in YEAR.finditer(text):
        first = int(m[1]) if len(m[1]) == 4 else 2000 + int(m[1])
        last = first if not m[2] else int(m[2]) if len(m[2]) == 4 else first // 100 * 100 + int(m[2])
        if 1980 <= first <= 2060 and first <= last <= first + 3:
            found.append(({first, last}, m.start(), m.end(), m[0]))
    return found


def _period_years(want):
    parts = [int(p) for p in re.findall(r"\d+", want.period)]
    first = parts[0]
    if "-" in want.period and len(parts) == 2 and parts[1] < 100:
        return {first, first // 100 * 100 + parts[1]}
    return {first}


def _wrong_year(want, headings):
    """The heading of the column a number is in, when it names only other years."""
    mine = _period_years(want)
    if headings and not any(mine & years for years, *_ in headings):
        return headings[-1][3]
    return None


def _column(want, lines, n, start, end, s, say):
    """Is the number under a heading for another year, or for a proposal?"""
    if re.match(r"\)?(?: [a-z]|[.,;](?: |$))", lines[n][end:]) and re.search(r"[A-Za-z] \(?\$?$", lines[n][:start]):
        return      # A number inside a sentence is in no column.
    mine, middle = _period_years(want), (start + end) / 2
    for up in range(n - 1, max(-1, n - 90), -1):
        headings = _years_in(lines[up])
        if len(headings) < 2:
            continue
        nearest = min(headings, key=lambda h: min(abs((h[1] + h[2]) / 2 - middle), abs(h[2] - end)))
        gap = min(abs((nearest[1] + nearest[2]) / 2 - middle), abs(nearest[2] - end))
        if gap > 14:
            return
        same = [h for h in headings if mine & h[0]]
        if same and not mine & nearest[0]:
            say("fix", "column", want.line, f"{want.printed} is under \"{nearest[3].strip()}\", and the figure says {want.period}.",
                f"The number for {want.period} is in another column. If this is the right one, copy its heading into \"column\".")
            return
        if mine & nearest[0]:
            left, right = nearest[1] - 8, nearest[2] + 8
            _kind(want, " ".join(line[max(0, left):right] for line in lines[max(0, up - 2):up + 3]), s, say)
        return


# A big table, read by us

def _replays(given):
    spec = given.get("replay")
    return [r for r in (spec if isinstance(spec, list) else [spec]) if isinstance(r, dict)]


# How the Census Bureau starts the code of each kind of place. 1600000US1608830 is a city, and 0500000US16001 a county.
LEVELS = {"country": ("010",), "state": ("040",), "county": ("050",), "town": ("060",), "city": ("160", "170"), "school": ("950", "960", "970")}


def _geo_ids(place):
    code = place.geoid
    if place.kind == "school" and not code:
        state = registry.place(place.state)
        code = place.nces_id if state and state.geoid and place.nces_id.startswith(state.geoid) else ""
    if not code and place.kind != "country":
        return []
    return [f"{level}0000US{code}" for level in (("050",) if place.kind == "city" and len(code) == 5 else LEVELS.get(place.kind, ()))]


def _ids(spec, s):
    """The publisher's own id for each government, matched to our address."""
    how = spec.get("matches", "id")
    states = [s.place] if s.place != "us" else registry.states()
    found = {}
    for state in states:
        for p in registry.places(state.split("/")[0]).values():
            if spec.get("kind") and p.kind != spec["kind"]:
                continue
            if how == "name":
                keys = [_plain(p.name)]
            elif how == "aka":
                keys = [a.split(":")[-1] for a in p.aka]
            elif how == "geo_id":
                keys = _geo_ids(p)
            else:
                keys = [getattr(p, how)] if how in ("id", "census_id", "geoid", "nces_id") else []
            for key in filter(None, keys):
                found[key] = None if key in found else p.id
    return {**{k: v for k, v in found.items() if v}, **(spec.get("places") or {})}


def _says_name(cell, place):
    """Does the official file say this government's name? "Harris County ESD #15" says Emergency Services District 15."""
    short = registry._short(registry.slug(str(cell)))
    said, whole = set(re.findall(r"[a-z]+|\d+", short)), short.replace("-", "")
    for name in (place.name, place.id.rsplit("/", 1)[-1]):
        words = [w for w in re.findall(r"[a-z]+|\d+", registry._short(registry.slug(name))) if w not in ("and", "of", "the")]
        initials = "".join(w[0] for w in words)
        spelled = {n for t in said if 2 <= len(t) <= 5 and t.isalpha() for m in re.finditer(t, initials) for n in range(m.start(), m.end())}
        if words and ("".join(words) == whole or all(w in said or n in spelled or w in GENERIC for n, w in enumerate(words))):
            return True
    return False


GENERIC = {"city", "town", "county", "school", "schools", "district", "independent", "co"}


@lru_cache(maxsize=64)
def _by_first_word(state, kind):
    found = {}
    for p in registry.places(state).values():
        if p.kind == kind:
            found.setdefault(registry._short(registry.slug(p.name)).split("-")[0], []).append(p)
    return found


SCHOOL = re.compile(r"\b(?:[cu]?isd|school district)$", re.I)


def _whose_name(cell, place, kind):
    """Another government of this kind that the cell names, or None."""
    listed = _by_first_word(place.state, kind)
    near = (p for word in registry._short(registry.slug(cell)).split("-") for p in listed.get(word, ()))
    return next((p for p in near if p.id != place.id and _says_name(cell, p)), None)


def _misnamed(matched):
    """Rows that carry another government's name, and rows that only spell ours another way, or None when no column
    names the governments. The column that names the most of them is the one to read."""
    some = matched[::len(matched) // 100 + 1]
    names = Counter(k for place, row in some for k, v in row.items() if k and re.search("[A-Za-z]{2}", str(v)) and _says_name(v, place))
    column, times = (names.most_common(1) or [("", 0)])[0]
    if times * 2 < len(some):
        return None
    wrong, spelled = [], []
    for place, row in matched:
        cell = " ".join(str(row.get(column, "")).split())
        kind = "school" if SCHOOL.search(cell) else place.kind
        if kind != place.kind or not _says_name(cell, place):
            other = _whose_name(cell, place, kind)
            names = other.id if other else "a school district" if kind != place.kind else ""
            (wrong if names else spelled).append((_squeeze(cell)[:40], place.id, names))
    return wrong, spelled


def _say_misnamed(matched, by_hand, say):
    found = _misnamed(matched) if matched else ([], [])
    if found is None:
        if by_hand:
            say("look", "replay-names", '"replay"', 'No column of the official file names the governments in "places", so nothing shows that the list is right.', "Say in \"covers\" how you matched them.")
        return
    # Every block of "replay" reads the same names again, one for each year or measure, so each pair is said once.
    fresh = [[r for r in rows if r[:2] not in say.told] for rows in found]
    say.told.update(r[:2] for rows in found for r in rows)
    for rule, rows, says in (("replay-names", fresh[0], "matched to a government whose name isn't in the row"), ("replay-spelled", fresh[1], "spelled another way than here")):
        if rows:
            say("look", rule, '"replay"', f"{len(rows):,} row{'s are' if len(rows) != 1 else ' is'} {says}, such as "
                + ", ".join(f'"{cell}" to {place}' + f", and that names {names}" * bool(names) for cell, place, names in rows[:3]) + ".", "Look at each of these.")


def joined(row: dict, columns: str) -> str:
    """What stands in a column, or in several: "County + Code" is both, with a bar between them."""
    if columns in row or " + " not in columns:
        return str(row.get(columns, "")).strip()
    return "|".join(str(row.get(c, "")).strip() for c in columns.split(" + "))


def _plain(name):
    return re.sub(r"^(city|town|village|county) of ", "", " ".join(re.sub(r"[^\w ]", " ", str(name).lower()).split()))


def _replay(spec, path, folder, result, say, missed, found):
    """What the official table says, by place, measure, category and period, or None when it can't be read."""
    s = result.source
    line = '"replay"'
    columns = spec.get("columns")
    if not isinstance(columns, dict) or not columns or not spec.get("id_column"):
        say("fix", "replay", line, '"replay" needs "id_column" and "columns".', "docs/format.md has an example.")
        return
    try:
        path, _ = _inside(path, spec, folder)
        try:
            times = proof.scale(spec.get("times", 1))
        except ValueError:
            say("fix", "replay", line, '"times" in "replay" has to be 1 with zeros, such as 1000.', "Use 1, or 1000 for a table printed in thousands.")
            return
        ids = _ids(spec, s)
        theirs, rows = {}, 0
        labels, matched = {}, []
        sorts, named = spec.get("category_column"), spec.get("categories")
        for row in documents.table(path, spec):
            if any(str(row.get(k, "")).strip() != str(v) for k, v in (spec.get("where") or {}).items()):
                continue
            if not rows:
                missing = [c for c in [*([spec["id_column"]] if spec["id_column"] in row else spec["id_column"].split(" + ")), *([sorts] if sorts else []), *columns.values()] if c not in row]
                if missing:
                    raise documents.NotThere(f"The official file has no column called {', '.join(missing)}. It has: {', '.join(sorted(k for k in row if k)[:12])}")
            rows += 1
            sort = str(row.get(sorts, "")).strip() if sorts else ""
            if named is not None and sort not in named:
                continue
            said = joined(row, spec["id_column"])
            if not said.strip("|"):
                continue
            place = ids.get(_plain(said) if spec.get("matches") == "name" else said) or ids.get(said)
            label = _squeeze(" ".join(v for k, v in row.items() if k and str(v).strip() != said and re.search("[A-Za-z]", str(v))))
            labels.setdefault(label, {})[said] = place
            if place:
                found.add(said)
            if place not in (None, "us"):
                matched.append((registry.place(place), row))
            period = spec.get("period") or str(spec.get("period_as", "{}")).replace("{}", str(row.get(spec.get("period_column", ""), "")).strip())
            if not place:
                _missed(missed[-1], period, said, row, {target.partition("/")[0]: _loose(row.get(column, "")) for target, column in columns.items() if "/" not in target and not sorts}, times, spec["id_column"])
                continue
            for target, column in columns.items():
                value = _loose(row.get(column, ""))
                if value is None:
                    continue
                measure, _, category = target.partition("/")
                key = (place, measure, named[sort] if named is not None else sort if sorts else category, period)
                # A share such as 0.0725 is multiplied by 100. A cell that prints 7.25% already is a percent.
                value *= 1 if times == 100 and "%" in row.get(column, "") else times
                if theirs.get(key) == value and not spec.get("adds"):
                    continue      # A city in two counties can stand there twice, with one rate.
                if key in theirs and not spec.get("adds"):
                    raise documents.NotThere(f"The official file has two rows for {place}, {period}. Say which with \"where\", or \"adds\": true to add them up")
                theirs[key] = theirs.get(key, Decimal(0)) + value
    except documents.NotThere as error:
        say("fix", "replay", line, f"{error}.", 'Correct "replay" in proof.json.')
        return
    except (documents.CannotRead, ValueError, ArithmeticError) as error:
        say("look", "replay", line, f"{CANT_READ}. {error}.", SECOND_AGENT)
        return
    # A county and a city share a name, and that is fine. One that is matched beside one that isn't may be the wrong one.
    twice = [(label, held) for label, held in labels.items() if label and any(held.values()) and not all(held.values())]
    if twice and len(twice) <= max(3, len(labels) / 10):
        say("look", "replay-twice", line, f"The official file lists {len(twice):,} name{'s' * (len(twice) != 1)} more than once, and only some are matched here: "
            + ", ".join(f"{label[:60]} ({', '.join(sorted(held)[:3])}{', …' * (len(held) > 3)})" for label, held in twice[:6]) + ".", "Make sure each is matched to the right government. If you can't tell, leave it out.")
    if not s.id.startswith("us/"):
        _say_misnamed(matched, bool(spec.get("places")), say)
    return theirs


def _unproven(result, evidence, say):
    """A record may leave out printed totals when replay reads every figure. When it turns out that it didn't, whatever the reason, the totals are needed after all."""
    s, left = result.source, result.figures - evidence["replayed"]
    totals = {(w.printed, w.doc, json.dumps(w.spot, sort_keys=True)) for w in result.wants if w.kind == "total"}
    if left <= 0 or result.older or not s.proof or len(totals) >= min(2, result.figures) or all(m.get("unit") in records.CANNOT_ADD for m in s.measures.values()):
        return
    say("fix", "totals", '"totals"', f"{left:,} figure{'s were' if left != 1 else ' was'}n't found in any table that \"replay\" reads, so nothing but totals speaks for them, and there {'is 1' if len(totals) == 1 else f'are {len(totals)}'}.",
        "Add two totals the document prints, or make replay read these figures, too.")


ADDED_UP = re.compile(r"\b(?:sub)?totals?\b|\bstate-?wide\b|\baverages?\b|\bgrand\b|\ball (?:counties|cities|districts|schools)\b", re.I)
FIRST_IS = re.compile(r"\b(?:first|most|largest|biggest|highest|top|leads?|more than any|ahead of|second)\b", re.I)


def shown_name(text, most=80) -> str:
    """A name from somebody else's file, for an agent to read: only what names are written with, on one line, and never an order."""
    plain = unicodedata.normalize("NFKC", HIDDEN.sub("", str(text)))
    plain = " ".join("".join(c if c.isalnum() or c in " .,'&()-/#" else " " for c in plain).split())[:most]
    return "(a name that reads like an order)" if gives_orders(plain) else plain


def _stem(column) -> str:
    """What a column is about, without the words for a name or a number."""
    words = [w for w in re.findall("[a-z]+", re.sub("(?<=[a-z])(?=[A-Z])", " ", str(column)).lower()) if w not in ("name", "code", "id", "no", "number", "num", "nbr", "cd", "of", "the")]
    return re.sub("^name|(?:name|code|id|num|nbr|cd)$", "", "".join(words))


def _same_thing(a, b) -> bool:
    """DISTNAME is about the same as DISTRICT, and CNTYNAME as COUNTY."""
    short, long = sorted((a, b), key=len)
    bare, whole = (re.sub("[aeiou]", "", s) for s in (short, long))
    return len(short) > 2 and long.startswith(short) or len(bare) > 2 and whole.startswith(bare)


@lru_cache(maxsize=256)
def _name_column(id_column, texts):
    """The column with the name of what this number stands for: DISTNAME beside DISTRICT, and never CNTYNAME. "" when nothing says which."""
    own, named = _stem(id_column), [c for c in texts if "name" in c.lower()]
    alike = [c for c in named if _same_thing(own, _stem(c))]
    plain = [c for c in named if not _stem(c)]
    for found in (alike, plain, named if not own else [], texts if not named else []):
        if found:
            return found[0] if len(found) == 1 else ""
    return ""


def _missed(missed, period, said, row, values, times, id_column=""):
    """Remember a name that no place here has, with its own numbers. A wrong name would be worse than none, so without a sure one it is only the file's own number."""
    texts = {k: " ".join(str(v).split()) for k, v in row.items() if k and k != id_column and re.search("[A-Za-z]{3}", str(v))}
    names = list(texts.values())
    name = said if re.search("[A-Za-z]{3}", said) else texts.get(_name_column(id_column, tuple(texts)), said)
    held = missed.setdefault(period, {}).setdefault(said, [shown_name(name), {}, any(map(ADDED_UP.search, [said, *names]))])
    for measure, value in values.items():
        if value is not None and value.is_finite():
            held[1][measure] = held[1].get(measure, Decimal(0)) + value * times


A_LOT = Decimal("0.05")          # Of the file's money. Less than that is named, and more has to stand in the record for its reader.


def _says_so(text, amount, share) -> bool:
    """Does "leaves_out" say how much is missing, as an amount or as a part of the whole? "321 districts with $3.9 billion" does."""
    for m in headline.NUMBER.finditer(text):
        number = Decimal(m[2].replace(",", "")) * {"thousand": 10**3, "million": 10**6, "billion": 10**9, "trillion": 10**12}.get((m[3] or "").lower(), 1)
        if (m[4] or "").strip().lower() in ("%", "percent"):
            if abs(number - share * 100) <= 2:
                return True
        elif abs(number - amount) <= amount * A_LOT:
            return True
    return False


MISSED = {"city": "cities and villages", "town": "towns and townships", "county": "counties", "school": "school districts"}


def _without(held, state):
    """The kinds of places that a record is about, because it has most of them, and the ones it lacks when they are many: the largest first."""
    here = [p for p in registry.places(state).values() if p.active] if "/" not in state and state != "us" else []
    for kind, every in sorted(Counter(p.kind for p in here if p.kind in MISSED).items()):
        lacking = sorted((p for p in here if p.kind == kind and p.id not in held), key=lambda p: (-(p.population or 0), p.id))
        if 2 * A_LOT * every <= len(lacking) < every / 2:
            yield kind, every, lacking


def _part(share) -> str:
    return "less than 1%" if 0 < share < Decimal("0.01") else f"{share:.0%}"


def _together(read) -> dict:
    """The names that no place here has, by period. One block may read the counties of a table and the next one its cities, so a name is only missing when no block of that table found it, and it counts once."""
    missed = {}
    for blocks, found in read.values():
        for period, names in (item for block in blocks for item in block.items()):
            for said, (name, values, adds_up) in names.items():
                if said not in found:
                    held = missed.setdefault(period, {}).setdefault(said, [name, {}, adds_up])
                    held[1].update({m: max(v, held[1].get(m, v)) for m, v in values.items()})
    return missed


def _say_missing(read, tables, result, say):
    """How much isn't here, and the largest of it by name. "Such as some lighting districts" hides a fire department with a billion dollars."""
    s, missed, ours = result.source, _together(read), {}
    for key, value in (item for table in tables.values() for item in table.items()):
        ours[key] = max(value, ours.get(key, value))
    known = {k[3] for k in ours}
    if not any(missed.values()):
        return
    period = max((p for p, names in missed.items() if names), key=lambda p: (p in known, p))
    names = {said: held for said, held in missed[period].items() if not held[2]}
    if not names:
        return
    measure = next((m for m, about in s.measures.items() if about.get("unit") not in records.CANNOT_ADD and any(m in held[1] for held in names.values())), None)
    says = f"{len(names):,} name{'s' * (len(names) != 1)} in the official file match{'es' * (len(names) == 1)} no place here" + f" for {shown_name(period, 20)}" * (len(missed) > 1)
    # What is on the site already was judged by the rules of its day.
    level, less = "look" if s.id.startswith("us/") or rules.is_published(s.folder) else "fix", str(s.meta.get("leaves_out") or "")
    if measure is None:
        there = {k[0] for k in ours if k[3] == period}
        if all(about.get("unit") in records.CANNOT_ADD for about in s.measures.values()):
            # A list of tax rates has codes for shopping districts and other states. What counts is which towns here have no rate.
            say("look", "replay-unknown", '"replay"', f"{says}, such as \"{sorted(held[0] for held in names.values())[0][:60]}\".", "Look whether a town is among them.")
            for kind, every, lacking in _without(there, s.place):
                if not _says_so(less, Decimal(len(lacking)), Decimal(len(lacking)) / every):
                    say(level, "replay-without", '"replay"', f"{len(lacking):,} of {every:,} {MISSED[kind]} here aren't in it. The largest is {lacking[0].name}. \"leaves_out\" doesn't say how many.",
                        f'Match them, or say in "leaves_out" why they are missing and how many: "{len(lacking):,} {MISSED[kind]}".')
            return
        share = Decimal(len(names)) / (len(names) + len(there))
        lots = share >= 2 * A_LOT and not _says_so(less, Decimal(len(names)), share)
        say(level if lots else "look", "replay-unknown", '"replay"', f"{says}, {share:.0%} of them all, such as \"{sorted(held[0] for held in names.values())[0][:60]}\"." + ' "leaves_out" doesn\'t say how many.' * lots,
            f'Match the ones that most people live in. Say in "leaves_out" how many are left, such as "{len(names):,} names we couldn\'t match".')
        return
    about = s.measures[measure]
    show = lambda value: _big(float(value), about.get("unit", ""))
    largest, held = max(names.items(), key=lambda item: item[1][1].get(measure, Decimal(0)))
    most = held[1].get(measure, Decimal(0))
    gone = sum(h[1].get(measure, Decimal(0)) for h in names.values())
    totals = [v for k, v in ours.items() if k[1] == measure and not k[2] and k[3] == period]
    there = sum(totals)
    share = gone / (gone + there) if gone + there > 0 else Decimal(0)
    lots = share >= A_LOT and not _says_so(less, gone, share)
    say(level if lots else "look", "replay-unknown", '"replay"', f"{says}. Together: {show(gone)}, {str(about.get('label', measure)).rstrip('.')}. That is {_part(share)} of what the file has"
        + ', and "leaves_out" doesn\'t say so' * lots + f". The largest: \"{held[0][:80]}\", {show(most)}.",
        f'Match the largest first. What you can\'t match, say in "leaves_out" with its sum: "{len(names):,} names we couldn\'t match, with {show(gone)}, {share:.0%} of the whole. The largest is …"' if lots else
        'Match it, or name it in "leaves_out" with its number. Small names hide a big one.')
    answers = str((s.meta.get("headline") or {}).get("answers") or "")
    if most > max(totals, default=0) > 0 and FIRST_IS.search(answers):
        say("look", "headline-first", '"replay"', f"The headline says who comes first, and \"{held[0][:80]}\" has more, {show(most)}. It isn't in this record.", "Say in the headline what the order leaves out, or choose another headline.")


def _big(value, unit):
    from engine import show          # show reads the national files through this module's neighbors.
    return show.big(value, unit)


def _compare(tables, slack, result, say, evidence):
    """Every number the official tables hold is compared, whatever document its row names. Naming another document
    only excuses a row that no table has."""
    s = result.source
    covered = {k[1:] for held in tables.values() for k in held}
    rows = (((k[0], k[1], k[2], k[4]), v) for k, v in result.values.items())
    if not result.values:    # The check doesn't hold a national file's rows, so read them again.
        rows = (((r["place"], r["measure"], r["category"], r["period"]), (r["value"], r.line, r["status"], r["through"], r["doc"])) for r in source.rows(s.folder, s.meta))
    at, wrong, ours = source.shown(s.folder / "figures.csv"), [], set()
    for key, (value, number, _, _, doc) in rows:
        ours.add(key)
        said = {name: held[key] for name, held in tables.items() if key in held}
        if not said:
            if key[1:] in covered and (doc in tables or not doc):
                evidence["replayed"] += 1
                wrong.append((number, f"{key[0]}, {key[3]}: the official file has no number for this row.", "Take the row out, or correct the place."))
            else:
                evidence["uncovered"] += 1
            continue
        evidence["replayed"] += 1
        rate = s.measures.get(key[1], {}).get("unit") in records.CANNOT_ADD
        off = {name: v for name, v in said.items() if not _same(value, v, rate, slack[name][key])}
        if not off:
            continue
        name, theirs = next(iter(off.items()))
        if doc in said and doc not in off:      # Its own document agrees, and another year's table prints it differently.
            say("look", "replay-restated", '"replay"', f"{key[0]}, {key[2] or 'total'}, {key[3]}: {doc} says {value}, and {name} says {theirs.normalize():f}.",
                "The publisher may have changed it later. Say which one this is in notes.json.")
            continue
        other = next((k[0] for k, v in tables[name].items() if k[1:] == key[1:] and v == _number(value) and k[0] != key[0]), None)
        hint = f" {value} belongs to {other}. The two may be swapped." if other else ""
        wrong.append((number, f"{key[0]}, {key[2] or 'total'}, {key[3]}: the official file says {theirs.normalize():f}, and figures.csv says {value}.{hint}",
                      "Copy it again from the official file."))
    for number, says, do in wrong[:8]:
        result.findings.append(Finding("fix", "online-replay", at, number, says, do))
    if len(wrong) > 8:
        result.findings.append(Finding("fix", "online-replay", at, None, f"{len(wrong) - 8:,} more rows don't match the official file.", "Fix how the file was read, then make figures.csv again."))
    left = sorted({k for held in tables.values() for k in held} - ours)
    if left:
        say("look", "replay-left", '"replay"', f"The official file has {len(left):,} numbers that aren't in figures.csv, such as {left[0][0]}, {left[0][3]}.", 'Add them, or say why in "leaves_out".')


def _same(ours, theirs, rate, times):
    """Equal, but for rounding. A rate has to be as exact as it is written, and never more than 1% off.
    A table in thousands may print less than it holds, so half a thousand is fine there."""
    off = abs(_number(ours) - theirs)
    noise = abs(theirs) / 10**9
    if rate:
        step = Decimal(1).scaleb(-len(ours.partition(".")[2]))
        return off <= max(noise, min(step / 2, abs(theirs) / 100))
    return off <= max(noise, Decimal(times) / 2 if times >= 1000 else Decimal("0.5") if "." not in ours else Decimal("0.005"))


# Dated items

def _entries(s, paths, say, seen, quoted=()):
    """Look for each item's names and numbers on the page it points to."""
    unread, quoted = set(), dict(quoted)
    for row in s.entries:
        path = paths.get(row["doc"])
        if not path or path in unread:
            continue
        try:
            text = _entry_text(path, entries.page(row["where"]))
        except documents.CannotRead as error:
            unread.add(path)
            say("look", "unread", f'"{row["doc"]}"', f"{CANT_READ}. {error}, so its entries weren't looked for.", SECOND_AGENT)
            continue
        except documents.NotThere as error:
            say("fix", "entry", row.line, f"{error}, and this entry says \"{row['where']}\".", "Say where in the document it is.", row.file)
            continue
        seen["read"] += 1
        if row["record"] == "officials":
            _seat(row, text, say, seen)
        else:
            _item(row, text, path, say, seen, quoted.get(row["id"], ""))


def _printed_words(s, paths, say, seen):
    """The document's own words about an item. When a law changes, they are gone from its page. Returns the words that were found, by item,
    when they are in the item's own document, and for each document whether all of its words were."""
    file, home = s.folder / "proof.json", {row["id"]: row["doc"] for row in s.entries}
    quoted, stood = defaultdict(str), {}
    for item in s.proof.get("words") or []:
        doc, entry, said = str(item.get("doc")), item.get("entry"), str(item.get("as_printed") or "")
        line, path = source.line_of(file, json.dumps(said, ensure_ascii=False)[1:40]), paths.get(doc)
        found = False
        try:
            if not path:
                raise documents.CannotRead("The document didn't open")
            found = bool(said) and _has(said, _whole(_entry_text(path, item.get("page"))))
        except documents.CannotRead as error:
            say("look", "unread", line, f"{CANT_READ}. {error}, so the words that \"{entry}\" rests on weren't looked for.", SECOND_AGENT)
        except documents.NotThere:
            path = path or True
        stood[doc] = stood.get(doc, True) and found
        if path:
            seen["looked"] += 1
            seen["found"] += found
        if found and home.get(entry) == doc:
            quoted[entry] += f" {said}"
        elif path and not found:
            say("fix", "words", line, f"{doc} no longer says \"{said[:120]}\", which \"{entry}\" rests on.",
                "Read the page again. If the rule changed, change the entry and its words. If only the wording did, copy the new words.")
    return quoted, stood


def _entry_text(path, number):
    """The page an entry points to and the start of the next one, because a list of names can run over."""
    if documents.kind(path) != "pdf" or not number:
        return documents.text(path)
    text = documents.page(path, number)
    if len(_squeeze(text)) < 20:
        raise documents.CannotRead(f"Page {number} is a picture")
    return text + "\n" + _try_page(path, number + 1)[:1500]


def _has(words, text):
    return f" {_squeeze(words)} " in f" {text} "


def _seat(row, text, say, seen):
    """The name of the person in this office, or a word that says the seat is empty."""
    words, plain = entries.name_words(row["text"]), _whole(text).split()
    if words in (["vacant"], ["empty"]):
        about = "" if entries.page(row["where"]) else row["where"]
        found = any(re.match("vacan|empty|unfilled|resign|deceased|former", w) for w in plain) and (not about or _has(about, " ".join(plain)))
    else:
        near = (plain[max(0, n - 8):n + 9] for n, w in enumerate(plain) if words and w == words[-1])
        found = any(set(words) <= set(around) for around in near)
    seen["looked"] += 1
    seen["found"] += found
    if not found:
        say("fix", "entry", row.line, f"{row['doc']} doesn't have \"{row['text']}\" in it.", "Copy the name as the document prints it.", row.file)


def _item(row, text, path, say, seen, quoted=""):
    number = entries.page(row["where"])
    spot = f"page {number} of {row['doc']}" if number else row["doc"]
    vote = entries.vote(row["text"])
    if vote and number and documents.kind(path) == "pdf":
        _meeting(row, path, say)
    names = [(side, name) for side, listed in (vote.names if vote else {}).items() for name in listed]
    start, end = _tally(vote, names, text) if vote else (0, 0)
    around = _squeeze(text[max(0, start - 600):end + 1500] if end else text)
    whole = _whole(text) + (f" {_squeeze(quoted)}" if quoted else "")
    missing = [name for _, name in names if not _has(name, around)]
    sums, odd = entries.worked_out(row["text"]) if row["record"] == "taxes" else (set(), [])
    if odd:
        say("look", "sum", row.line, f"The example says \"{odd[0]}\", and that doesn't follow from a percent or an amount in the same rule.", "Work it out again, or say the rule it comes from.", row.file)
    asked = [*entries.bills(row["title"]), *(n for n in entries.numbers(row["text"]) if n not in sums)]
    gone = [words for words in asked if not (_has(words, whole) or quoted and _has(entries.spelled(words), whole))]
    if vote and not end:
        gone.insert(0, f"{vote.yes} to {vote.no}")
    seen["looked"] += len(names) + len(asked) + bool(vote)
    seen["found"] += len(names) - len(missing) + len(asked) - len(gone) + bool(vote)
    seen["lines"][row["id"]] = " ".join(text[text.rfind("\n", 0, start) + 1:text.find("\n", end) if "\n" in text[end:] else None].split())[:200] if end else ""
    if names:
        seen["rolls"] += 1
        wrong = _sides(vote, text[end:end + 2000]) if end else None
        seen["sided"] += wrong is not None
        for name, side, there in wrong or ():
            say("fix", "side", row.line, f"This entry puts {name} under \"{side}\", and {spot} has them under \"{there}\".", "Read the vote again.", row.file)
    if vote and not end and number and documents.kind(path) == "pdf":
        other = next((n for n in (number - 1, number + 1, number - 2, number + 2) if n > 0 and any(_tally(vote, names, _try_page(path, n)))), None)
        if other:
            say("look", "entry", row.line, f"{vote.yes} to {vote.no} isn't on page {number} of {row['doc']}. It is on page {other}.",
                f"Write page {other}, if that is this vote. Pages count from the first page of the file.", row.file)
            return
    if missing:
        level = "fix" if len(missing) < len(names) else "look"
        say(level, "entry", row.line, f"Not beside this vote on {spot}: {', '.join(missing)}.", "Read the list of names again, and spell each as the document does.", row.file)
    if gone:
        level = "fix" if vote and not end and entries.TALLY.search(text) and not missing and names else "look"
        say(level, "entry", row.line, f"Looked on {spot} for {', '.join(gone)}, and didn't find {'it' if len(gone) == 1 else 'them'}.", "Read it again. If the document says it another way, say how in the pull request.", row.file)
    if not vote and not asked and not quoted:
        seen["looked"] += 1
        found = any(w and _has(w, whole) for w in (row["id"], row["title"]))
        seen["found"] += found
        if not found:
            say("look", "entry", row.line, f"Looked on {spot} for the id and the title, and found neither.", "If the title is in your own words, that's fine. The second agent reads both.", row.file)


MEMBER = re.compile(r"[A-Z]\d{6}|S\d{3}")      # The numbers the House and the Senate use for people.
CAST = {"yea": "yes", "aye": "yes", "yes": "yes", "nay": "no", "no": "no", "present": "present", "not voting": "absent", "guilty": "yes", "not guilty": "no",
        "present, giving live pair": "present"}


def _votes(s, paths, say, seen):
    """Read every member's vote again in the official list, by their number."""
    held = {}
    for row in source.votes(s.folder):
        held.setdefault(row["entry"], {}).update(dict.fromkeys(row["members"].split(), row["vote"]))
    for entry in s.entries:
        ours, path = held.get(entry["id"]), paths.get(entry["doc"])
        if not ours or not path:
            continue
        try:
            theirs = _roll_call(path)
        except (documents.CannotRead, ElementTree.ParseError) as error:
            say("look", "unread", f'"{entry["doc"]}"', f"{BY_HAND}. {error}, so its votes weren't compared.", SECOND_LOOK)
            continue
        wrong = sorted(n for n in ours.keys() | theirs.keys() if ours.get(n) != theirs.get(n))
        seen["looked"] += len(ours)
        seen["found"] += len(ours) - len(wrong)
        if wrong:
            say("fix", "votes", None, f"{entry['id']}: {len(wrong)} votes differ from the official list, such as {wrong[0]}, "
                f"{ours.get(wrong[0], 'missing')} here and {theirs.get(wrong[0], 'missing')} there.", "Read the list again.", source.shown(s.folder / "votes.csv"))


def _roll_call(path):
    """member -> vote, from each smallest part of an XML list that holds one number and one vote."""
    raw = path.read_bytes()
    if documents.kind(path) != "xml" or b"<!ENTITY" in raw:
        raise documents.CannotRead("This isn't a plain XML list")
    found = {}

    def look(part):
        """What this part holds, once its smaller parts have been read."""
        numbers = {v.strip() for v in (*part.attrib.values(), part.text or "") if MEMBER.fullmatch(v.strip())}
        votes = [CAST[w] for w in [(part.text or "").strip().lower()] if w in CAST]
        for inner in part:
            more, cast = look(inner)
            numbers |= more
            votes += cast
        if len(numbers) == 1 and len(votes) == 1:
            found[numbers.pop()] = votes[0]
            return set(), []
        return numbers, votes

    look(ElementTree.fromstring(raw))
    return found


def _meeting(row, path, say):
    """Do these minutes start with another date than the item says?"""
    header = "\n".join(_try_page(path, 1).splitlines()[:10])
    dates = set(re.findall(r"\b[A-Z][a-z]+ \d{1,2}, \d{4}\b", header))
    if len(dates) == 1 and re.search(r"\bminutes\b", header, re.I):
        try:
            meeting = datetime.strptime(dates.pop(), "%B %d, %Y").date().isoformat()
        except ValueError:
            meeting = None
        if meeting and meeting != row["date"]:
            say("look", "meeting-date", row.line, f'The minutes start with {meeting}. This entry says {row["date"]}.',
                "Check the meeting date against the first page, including the year.", row.file)


def _tally(vote, names, text):
    """Where the document prints this vote's count: the one with the most of its names around it."""
    count = rf"(?<![\d.,-]){vote.yes}(?![\d]|[.,]\d)[^\d]{{1,60}}{vote.no}(?![\d]|[.,]\d)"
    labeled = rf"(?i:{entries.SIDES['yes']})\W{{0,20}}{vote.yes}\b.{{1,900}}?\b(?i:{entries.SIDES['no']})\W{{0,20}}{vote.no}\b"
    spots = [m.span() for pattern in (count, labeled) for m in re.finditer(pattern, text, re.S)]
    near = lambda spot: sum(_has(name, _squeeze(text[max(0, spot[0] - 600):spot[1] + 1500])) for _, name in names)
    return max(spots, key=near, default=(0, 0))


def _sides(vote, text):
    """Names the document puts on another side: [(name, ours, theirs)], or None when it has no list for each side."""
    lists = {}
    for side, said in entries.sections(text):
        if side in lists:
            break
        lists[side] = _squeeze(re.split(r"\n\s*\n", said)[0])
    if not {"yes", "no"} <= lists.keys():
        return None
    under = {name: [there for there, said in lists.items() if _has(name, said)] for listed in vote.names.values() for name in listed}
    return [(name, side, under[name][0]) for side, listed in vote.names.items() for name in listed if under[name] and side not in under[name]]


def _linked(s, docs, folder, evidence):
    """Which documents on other websites the government's own pages link to. Nobody else can put a link there,
    but a search page repeats what its address says, so an address that names the other website doesn't count."""
    place = registry.place(s.place) if s.place else None
    hosts, read = _hosts_of(place), {}
    for name, doc in docs.items():
        if _is_official(_host(doc["url"]), hosts):
            continue
        start = "/".join(re.sub(r"^https://(?:www\.)?", "", doc["url"]).split("/")[:2])     # The website and the first folder, because many people share a file host.
        for page in filter(None, (doc.get("official_url"), s.meta.get("url"), place.website if place else "")):
            page = re.sub(r"^http:", "https:", page)
            if download.address_problem(page) or not _is_official(_host(page), hosts) or _host(doc["url"]) in unquote(page).lower():
                continue
            if page not in read:
                read[page] = _page_text(page, folder)
            if re.search(r"""(?i)href\s*=\s*["']?(?:https?:)?//(?:www\.)?""" + re.escape(start), read[page]):
                evidence["documents"][name] += f" {_host(page)} links to {start}."
                evidence["linked"].append(name)
                break


def _page_text(url, folder):
    try:
        return download.read(url, folder, limit=5_000_000, seconds=15).path.read_text(encoding="utf-8", errors="replace")
    except download.DownloadError:
        return ""


# What a person doesn't have to look at any more

def settle(result, evidence):
    """A doubt that the official documents have answered is only worth knowing."""
    printed = {line for n, w in enumerate(result.wants) if w.kind == "check" and w.matches and evidence["lines"].get(n) for *_, line in w.parts}
    whole = 0 < result.figures == evidence["replayed"]
    hosts = {_host(d["url"]) for d in result.source.proof.get("documents") or [] if str(d.get("id")) in evidence["linked"]}
    unread = {w.doc for n, w in enumerate(result.wants) if not evidence["lines"].get(n)}
    for f in result.looks:
        if (f.rule == "jump" and (whole or f.rows and printed.issuperset(f.rows))
                or f.rule == "host" and any(host in f.says for host in hosts)
                or f.rule == "online-live" and f.says.partition(":")[0] not in unread and result.wants):
            f.rule = "settled"


# What the report shows later

def _mark(folder):
    """Exactly this record: its words, numbers and proof. Only the name of who added it can change without a new read."""
    digest = hashlib.sha256(b"4" + source.source_id(folder).encode())
    try:
        meta = json.loads((folder / "source.json").read_text(encoding="utf-8"))
        words = json.dumps({k: v for k, v in meta.items() if k != "added_by"}, sort_keys=True)
    except (OSError, ValueError, AttributeError):
        words = ""
    digest.update(words.encode())
    for name in ("proof.json", "figures.csv", "figures.csv.gz", "entries.csv", "notes.json", "corrections.csv"):
        path = folder / name
        digest.update(name.encode() + (path.read_bytes() if path.is_file() else b""))
    return digest.hexdigest()


def _keep(result, evidence):
    path = source.CACHE / "evidence" / (_mark(result.source.folder) + ".json")
    found = [f.__dict__ for f in result.findings if f.rule.startswith("online-")]
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({**evidence, "findings": found}), encoding="utf-8")
    except OSError:
        pass


def kept(result: Result) -> dict | None:
    """What the last online check of exactly these files found, or None."""
    path = source.CACHE / "evidence" / (_mark(result.source.folder) + ".json")
    if not path.is_file():
        return None
    seen = json.loads(path.read_text(encoding="utf-8"))
    seen["lines"] = {int(k): v for k, v in seen["lines"].items()}
    result.findings += [Finding(**f) for f in seen.pop("findings")]
    result.findings.sort(key=lambda f: f.level != "fix")
    settle(result, seen)
    return seen
