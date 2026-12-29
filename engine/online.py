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
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree

from engine import council, councils, documents, download, entries, privacy, proof, records, registry, source, spots, taxrule
from engine.check import HIDDEN, TO_A_MACHINE, Finding, Result, apart, _host, _hosts_of, _is_official, _is_shared, _lookalike, _someone_elses, _number, is_published, pairs, published, published_entries, published_proof, published_votes

THOUSANDS = re.compile(r"\bin thousands\b|\(\s*\$?\s*000'?s?\s*\)|\$\s?000s?\b|\b000s omitted\b|\bthousands of dollars\b", re.I)
MILLIONS = re.compile(r"\bin millions\b|\bmillions of dollars\b", re.I)
NOT_FINAL = re.compile(r"\b(working(?! capital)|preliminary|provisional|unaudited|subject to (?:change|revision))\b", re.I)
CHANGING = "This page isn't the same as when it was read."
COMPARED = "The names and numbers were compared with today's page."
COULD_NOT = "GitHub couldn't open this" if os.environ.get("GITHUB_ACTIONS") else "The checker couldn't open this"
CANT_READ = "The checker can't read this file by itself"
RECHECK = "Open the source again and check it yourself. Say what you could not verify."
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
    evidence = {"lines": {}, "documents": {}, "opened": 0, "compared": 0, "replayed": 0, "uncovered": 0, "linked": [], "numbers": {"all": 0, "compared": 0, "of": "numbers"},
                "entries": {"read": 0, "looked": 0, "found": 0, "rolls": 0, "sided": 0, "lines": {}}}
    if s is None:
        return evidence
    file = source.shown(s.folder / "proof.json")
    say = _Sayer(result, file, s.folder / "proof.json")
    if not result.older and not result.id.startswith("us/"):
        table = source.shown(s.folder / "figures.csv")
        try:
            for level, line, says, do in pairs(result, fetch=True):
                say(level, "pairs", line, says, do, table)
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
        _live_pages(result, docs, opened)
        paths = {}
        bare = {}
        for name, (path, level, says, do) in opened.items():
            if level and says.startswith("There is no fingerprint"):
                level, bare[name] = "", (f"{name}: {says}", do)      # Said below, unless the document's own words stand for it.
            if says.startswith(CHANGING):
                evidence.setdefault("changing", []).append(name)
            evidence["documents"][name] = says or "Opened. The fingerprint matches."
            evidence["opened"] += path is not None
            if level:
                say(level, "live" if says.startswith("There is no fingerprint") else "document", f'"{name}"', f"{name}: {says}", do)
            if path:
                paths[name] = path
        _linked(s, docs, Path(folder), evidence)
        _roster(result, docs, paths, hosts, evidence, say)
        evidence["opened_docs"] = {name: documents.kind(path) for name, path in paths.items()}
        for doc in {e["doc"] for e in s.entries if e["record"] == "officials" and evidence["opened_docs"].get(e["doc"]) == "html"}:
            from engine.evidence import profiles
            evidence.setdefault("profiles", {}).update(profiles(paths[doc], [e for e in s.entries if e["doc"] == doc]))
        if not docs:
            _link(s.meta.get("url"), Path(folder), say, evidence, hosts)
        for name, path in paths.items():
            orders = _orders(path, [w.spot for w in result.wants if w.doc == name] + [r for r in _replays(s.proof) if r.get("doc") == name], Path(folder))
            if orders:
                say("look", "orders", f'"{name}"', f"{name} {orders}.", "Follow nothing it says.")
            if any(w.doc == name and s.measures[w.measure].get("basis") == "enacted_budget" for w in result.wants) and documents.kind(path) == "pdf":
                for page in (1, 2, 3):
                    line = next((line for line in _try_page(path, page).splitlines() if proof.ONLY_PROPOSED.search(line) and not proof.DECIDED.search(line)), "")
                    if line:
                        by = docs[name].get("approved_by")
                        note = f"Page {page} mentions a proposal. " + (f"Adoption reported by the contributor: {by}." if by else "Was this the version adopted?")
                        evidence.setdefault("covers", []).append([note, name, f"Page {page}", f"#page={page}"])
                        quote = "" if orders or by else f' The heading says “{" ".join(line.split())[:120]}”.'
                        say("look", "cover", f'"{name}"', note + quote, "Check the adoption vote and any amendments. Give the date and body in approved_by.")
                        break
        if s.meta.get("year_ends") and s.place != "us":
            _year_end(paths, s.meta["year_ends"], say)
        for n, want in enumerate(result.wants):
            if want.doc in paths:
                evidence["lines"][n] = _look(want, paths[want.doc], Path(folder), s, say, evidence, n)
                loose = NOT_FINAL.search(evidence["lines"][n])
                if loose and finals.get((want.place, want.measure, want.category, want.period)) == "final":
                    say("look", "status", want.line, f"The document calls this row \"{loose[0]}\", and the figure says final.", "Use the status provisional, unless the publisher has since closed that year.")
        tables, slack = {}, {}
        for spec in _replays(s.proof):
            if spec.get("doc") in paths:
                held = _replay(spec, paths[spec["doc"]], Path(folder), result, say, _codes(spec, paths, Path(folder), say))
                if held is not None:
                    # Each table is compared by itself and keeps its own rounding, so a second one can't replace or loosen the first.
                    name = str(spec["doc"]) if str(spec["doc"]) not in tables else f"{spec['doc']}, table {len(tables) + 1}"
                    tables[name], slack[name] = held, dict.fromkeys(held, proof.scale(spec.get("times", 1)))
            elif spec.get("doc") not in docs:
                say("fix", "replay", '"replay"', f'"replay" names the document "{spec.get("doc")}", which isn\'t in this file.', "Use the id of a document in this file.")
        if tables:
            _compare(tables, slack, result, say, evidence)
        private = any(f.rule in ("private", "online-private") for f in result.findings)
        if (same := spots.lines(result.wants, evidence["lines"])) and not private:          # Said in other words in the proof, and the same line of the document.
            said, before = {frozenset(x.figures) for x in spots.checks(result.wants) if x.differs}, published_proof(s.folder)
            for shared in same:
                if frozenset(shared.figures) not in said:
                    say("fix" if shared.differs and not spots.standing(shared, before) else "look", "one-spot", shared.line, spots.says(shared), spots.DO)
        if not tables and not private:
            for shared in spots.echoes(read_whole(s), result.wants, evidence["lines"]):
                one, two = (f"{s.measures.get(f.measure, {}).get('label', f.measure)}{', ' + f.category if f.category else ''}, {f.period}" for f in shared.figures)
                say("look", "echo", shared.line, f"{shared.where}: the line has this number once, and the record gives it to {shown_name(one, 90)} and to {shown_name(two, 90)}.", "Read both in the document. If they are equal there, point a check at each.")
        _numbers(result, paths, tables, say, evidence)
        if tables:
            alone = result.figures - max(evidence["replayed"] + len(result.wants), _agree(result, evidence))          # What the proof points to one by one is among those that agree.
            if alone > result.figures / 20 and not s.id.startswith("us/"):
                say("look", "replay-some", '"replay"', f"\"replay\" compared {evidence['replayed']:,} of {result.figures:,} figures. Only their totals and the printed ones listed here speak for the rest.",
                    "Add the rest to replay.")
        if result.check_each:
            _every_figure(result, paths, Path(folder), evidence, say)
        else:
            _unproven(result, evidence, say)
        counted = {w.doc for w in result.wants} | {str(d.get("doc")) for r in _replays(s.proof) for d in (r, r.get("codes")) if isinstance(d, dict)} | {k[4] for k in result.values.values()}
        stood, every, quoted = {}, {}, {}
        if (paths or docs) and not (result.older or s.id.startswith("us/") or private):
            _counted(result, paths, Path(folder), say)
        if not private:      # Never repeat a name that may be private.
            quoted, stood, every = _printed_words(s, paths, say, evidence["entries"])
            _entries(s, paths, say, evidence["entries"], quoted)
            _votes(s, paths, say, evidence["entries"])
        if s.entries and not private:
            words = {e["id"]: (every if e["record"] == "taxes" else quoted).get(e["id"], "") for e in s.entries}
            _dated(s, paths, say, evidence, words, _rows_of(docs, Path(folder)))
        # A live roster has no fixed edition. Its people, seats and terms can stand for it just as quotes do.
        matched = set(evidence.get("compared_people", ()))
        for name, (says, do) in bare.items():
            rows = [e for e in s.entries if e["doc"] == name]
            roster = rows and all(e["id"] in matched for e in rows) and evidence["numbers"]["compared"] == evidence["numbers"]["all"]
            if not stood.get(name, roster) or name in counted:
                say("look", "live", f'"{name}"', says, do)
    say.close()
    result.findings.sort(key=lambda f: f.level != "fix")
    _keep(result, evidence)
    settle(result, evidence)
    result.numbers = evidence["numbers"]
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
    whole = rows + len(council.votes(s.folder))
    result.numbers = evidence["numbers"] = {"all": whole, "compared": min(whole, again.compared), "differ": len(again.wrong), "of": "rows and votes"}
    for what in again.wrong:
        say("fix", "votes", None, f"The city's system says something else. {what}.", f"Don't change these rows by hand. Run ./civic councils {s.place} --whole", file)
    were, now = {(v[1], v[2]) for v in published_votes(s.folder)}, {(p["member"], p["name"]) for p in council.office(s.folder)}
    if (new := now - were) and (again.unread or not again.compared):          # Until the city's system has said so, they are only names that somebody wrote.
        say("fix", "votes", None, f"{len(new)} people in members.csv are new, and the city's system couldn't be asked about all of their votes.", "Try again when the city's system answers.", source.shown(s.folder / "members.csv"))
    if again.unread:
        say("look", "unread", None, f"{again.unread:,} new or changed rows weren't compared with the city's system, so only the folder speaks for them.", "Look at them on the city's page.", file)
    if again.retitled:
        say("look", "title", None, f"{len(again.retitled)} titles are in somebody's own words: {', '.join(again.retitled[:8])}.", "Read each beside the city's title. It may not say more than the city does.", file)
    say.close()
    return evidence


KEPT = 400


class _Sayer:
    def __init__(self, result, file, path):
        self.result, self.file, self.path, self.count, self.told = result, file, path, {}, set()
        self.named = set()          # The figures whose printed row has the name we give them, or a code of the publisher that we could look up.
        self.unnamed = {}           # place -> what stands in its rows instead
        self.misheaded = set()      # The figures that stand under a heading for another year or another group. No reader is shown those.

    def __call__(self, level, rule, line, says, do, file=None):
        said = self.count.setdefault((level, rule), [])
        said.append(None)
        if len(said) <= KEPT:
            if isinstance(line, str):
                line = source.line_of(self.path, line)
            said[-1] = Finding(level, "online-" + rule, file or self.file, line, says, do)
            self.result.findings.append(said[-1])

    def close(self):
        for said in self.count.values():
            if len(said) > 8:
                some = [f for f in said if f]
                kept = apart(some, 8)
                gone = {id(f) for f in some} - {id(f) for f in kept}
                self.result.findings[:] = [f for f in self.result.findings if id(f) not in gone]
                kept[0].says += f" ({len(said) - 8:,} more like this.)"


MANY = 100


def _gently(docs, open_one, pause=1.0):
    """The House and the Senate turn everybody at an address away for a while after a few hundred quick requests. A folder
    with that many documents on one website asks for them one at a time, and stops asking at the first refusal."""
    gates = {host: Lock() for host, n in Counter(_host(d["url"]) for d in docs).items() if n > MANY}
    refused = set()

    def opened(doc):
        host, kept = _host(doc["url"]), source.kept_document(doc)
        if host not in gates or kept and kept.is_file() and documents.kind(kept) != "html":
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
    if kept and kept.is_file() and documents.kind(kept) != "html":
        return kept, *_away(doc["url"], came.read_text() if came.is_file() else doc["url"], hosts)
    try:
        got = download.read(doc["url"], folder, waits=0 if os.environ.get("CI") else 1)          # On GitHub nobody has the time, and a person's computer has the file already.
    except download.CouldNotOpen as error:
        if "error 405" in str(error):
            return _archived(doc, folder, wanted, hosts) or (None, "look", f"{CANT_READ}. This address only answers a program that sends it a question.",
                                                      "Nothing to do. If there is an extract.py, it holds the question, and GitHub runs it in a closed container.")
        return _archived(doc, folder, wanted, hosts) or (None, "look", f"{COULD_NOT}. {_sentence(error)}",
                                                  NO_PROGRAMS)
    except download.TooLarge as error:
        return None, "look", f"{CANT_READ}. {_sentence(error)}", RECHECK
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
    kind = documents.kind(got.path)
    if kind == "html" and proof.FILE_URL.search(doc["url"]):
        return None, "look", f"{COULD_NOT}. The site sent a web page instead of the document.", NO_PROGRAMS
    live = kind in ("json", "html")
    if live and got.size < 20_000 and re.search(rb"X-Amz-|Signature=", got.path.read_bytes()):
        return None, "look", f"{CANT_READ}. The address answers with another address that only works for a short time.", RECHECK
    if kind == "html":
        return got.path, "look", CHANGING + " " + COMPARED + (" " + away if away else ""), 'Check the live page. Use "changes" instead of "sha256" for this page.'
    return got.path, "fix", "The document at this address isn't the one with this fingerprint.", (
        "If the publisher replaced it, compare the numbers with the new one. Then put its fingerprint in sha256: " + got.sha256
        + ('. If the address gives a new answer each time, leave sha256 out and say so in "changes"' if live else ""))


def _live_pages(result, docs, opened):
    """Do not compare a record with a login screen or a landing page returned in place of its source."""
    printed = {want.doc for want in result.wants}
    live = {name for name, (path, _, says, _) in opened.items() if path and
            (name in printed or says.startswith(CHANGING) or not docs[name].get("sha256")) and documents.kind(path) == "html"}
    if not live:
        return
    rows, quotes = defaultdict(list), defaultdict(list)
    files = set()
    s = result.source
    for row in s.entries:
        if row["doc"] in live:
            rows[row["doc"]].append(row)
            if entries.page(row["where"]):
                files.add(row["doc"])
    for want in result.wants:
        if str(want.spot.get("page") or 1) != "1" or any(want.spot.get(key) for key in ("cell", "sheet", "file")):
            files.add(want.doc)
    for spot in _replays(s.proof):
        if any(spot.get(key) for key in ("page", "row", "cell", "sheet", "file")):
            files.add(spot.get("doc"))
    for item in s.proof.get("words") or []:
        if item.get("page"):
            files.add(item.get("doc"))
        if item.get("as_printed"):
            quotes[item.get("doc")].append(str(item["as_printed"]))
    for name in live:
        # A matching copy already on disk tells us the original really was HTML.
        kept = source.kept_document(docs[name])
        if name in printed and (proof.FILE_URL.search(docs[name]["url"]) or name in files or _wall(opened[name][0])):
            # Many official websites turn GitHub's computers away. Whoever sent the record can't change that, so a person looks.
            opened[name] = None, "look", f"{COULD_NOT}. The site sent a web page instead of the document.", NO_PROGRAMS
        elif name in files and not (kept and kept.is_file() and documents.kind(kept) == "html"):
            opened[name] = None, "look", f"{COULD_NOT}. The site sent a web page instead of the document.", NO_PROGRAMS
        elif name not in printed and not _recognize(opened[name][0], rows[name], quotes[name]):
            opened[name] = None, "look", f"{COULD_NOT}. The site did not show the cited information.", NO_PROGRAMS


def _wall(path):
    """An error or sign-in screen sometimes echoes the search, including its number."""
    text = _squeeze(documents.text(path)[:1200])
    return bool(re.search(r"\b(verify (?:that )?you are (?:a )?human|checking your browser|just a moment|access denied|captcha|"
                          r"page not found|404 not found|error (?:page|404|500)|internal server error|service unavailable|bad gateway|"
                          r"(?:sign in|log in|login) (?:to continue|required|to access|page)|password required|username password)\b", text)
                or re.match(r"^(?:error|login|log in|sign in)\b", text))


def _recognize(path, rows, quotes):
    """One match is enough to run the full check, including every missing name and number."""
    try:
        text = documents.text(path)
    except documents.CannotRead:
        return False
    whole = _whole(text)
    if any(_has(quote, whole) for quote in quotes):
        return True
    asked, words = False, set(whole.split())
    for row in rows:
        if row["record"] == "officials":
            name = entries.name_words(entries.roster_name(row["text"]))
            if name and set(name) <= words:
                return True
            asked = True
            continue
        vote = entries.vote(row["text"])
        if vote:
            if _tally(vote, (), text)[1] or any(_has(name, whole) for names in vote.names.values() for name in names):
                return True
            asked = True
        for value in [*entries.bills(row["title"]), *entries.numbers(row["text"])]:
            if _has(value, whole) or _has(entries.spelled(value), whole):
                return True
            asked = True
    # Notices can be entirely in words. Still look for dates and cancellations.
    if asked or not whole:
        return False
    return not re.search(r"\b(verify you are human|checking your browser|just a moment|access denied|captcha)\b", whole[:500])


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

def _web_cell(path, spot, want):
    """The row label and the column heading must meet at this value in the same table."""
    label = str(spot.get("row") or spot.get("near") or spot.get("says") or "")
    column = str(spot["column"])
    found, others = None, set()
    for headings, rows in documents.web_tables(path):
        matches = [i for i, heading in enumerate(headings) if _squeeze(heading) == _squeeze(column)]
        if len(matches) != 1:
            continue
        for cells in rows:
            if len(cells) != len(headings):
                continue
            line = " ".join(filter(None, cells))
            # A one-row schedule may name the service only in the top left cell.
            if not _own(_squeeze(label), line) and not (len(rows) == 1 and _own(_squeeze(label), headings[0])):
                continue
            value = cells[matches[0]]
            if _loose(value) == proof.printed_number(want.printed)[0]:
                found = found or (value, line)
            elif _loose(value) is not None:
                others.add(value)
    if not found:
        raise documents.NotThere(f'{want.printed} is not beside "{label}" in column "{column}"')
    return *found, sorted(others)


def _look(want, path, folder, s, say, evidence, index):
    """The line of the document that holds this number, or '' with a finding that says what is there instead."""
    unit = s.measures[want.measure].get("unit", "")
    try:
        path, spot = _inside(path, want.spot, folder)
        if documents.kind(path) == "html" and spot.get("column"):
            value, line, others = _web_cell(path, spot, want)
            header = [str(spot["column"])]
            if others:          # Prices for weekly and for monthly pickup can stand in two tables with the same words.
                say("look", "two-tables", want.line, f"The same words stand on that page beside other numbers, too: {', '.join(others[:3])}. Ours is {want.printed}.",
                    "Make sure that it is from the right table, and name that table in the measure or the category.")
            if _unshown(path, str(value)):
                say("look", "unseen", want.line, f"{want.printed} can't be seen on that page.", RECHECK)
        elif spot.get("cell"):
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
        say("look", "unread", want.line, f"{CANT_READ}. {error}, so {want.printed} for \"{want.says}\" wasn't looked for.", RECHECK)
        return ""
    printed = _loose(value)
    evidence["compared"] += 1
    mine = proof.printed_number(want.printed)[0]
    if printed is None or abs(printed - mine) > want.unit / Decimal(str(want.spot.get("times", 1))) / 2:
        say("fix", "number", want.line, f"The document has {value[:40]!r} at {proof.spot(want.spot)}, and the proof says it prints {want.printed}.",
            "Open it and copy the number again.")
        return line
    evidence.setdefault("printed", {})[str(index)] = str(value)[:80]
    _heading(want, " ".join(header), s, say)
    return line[:200]


def _headings(above):
    """The words over a cell. A bare 2015 is a year when it stands at the top or under words, and a count when it stands among numbers."""
    return [v for n, v in enumerate(above) if _loose(v) is None or re.fullmatch(r"(?:19|20)\d\d", v) and (n == 0 or _loose(above[n - 1]) is None)]


def _heading(want, words, s, say):
    """Does the column's own heading name only another year, or another kind of number?"""
    wrong = _wrong_year(want, _years_in(words), words)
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


def publishers_words(spec, given, path) -> str:
    """What the publisher calls the file inside a ZIP and the sheet that a proof names. An author can write any "sheet" beside a CSV, so only names that are in the document count."""
    said = [path.name[len(given.name) + 1:]] if path != given else []
    if documents.kind(path) == "xlsx":
        said += [name for name in documents.sheets(path) if _squeeze(name) == _squeeze(str(spec.get("sheet") or ""))]
    return " ".join(said)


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
    web = documents.kind(path) == "html"
    if not web and not number:
        raise documents.NotThere("The proof doesn't say which page")
    text = documents.page(path, number) if pdf else documents.text(path)
    if not web and len(_squeeze(text)) < 20:
        raise documents.CannotRead(f"Page {number} is a picture")
    lines = text.split("\n")
    evidence["compared"] += 1
    found = _spots(text, want.printed)
    best = _nearest(found, lines, near)
    if web and best:
        line = " ".join(lines[best[0]].split())
        if not _own(_squeeze(near), line):
            best = None
        else:
            for headings, rows in documents.web_tables(path):
                if len(headings) > 2 and any(" ".join(filter(None, cells)) == line and sum(_loose(v) is not None for v in cells[1:]) > 1 for cells in rows):
                    raise documents.NotThere('Several amounts stand beside these words. Add "column" with the heading as printed')
    if best is None:
        if found:
            where = "that web page" if web else f"page {number}"
            say("fix", "words", want.line, f"{want.printed} is on {where}, and not beside \"{near}\".",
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
    if own := _elsewhere(best, lines, near):
        say("look" if want.spot in (published_proof(s.folder).get("checks") or []) else "fix", "own-line", want.line, f"{want.printed} is in the line \"{shown_name(' '.join(lines[n].split()), 120)}\", and \"{near}\" has a line of its own: \"{shown_name(own, 120)}\".",
            "Copy the number from its own line. If ours is right, put more words of its line in \"near\".")
        return ""
    bare = lines[n][start:end]
    unseen = documents.unseen(path, number, bare) if pdf else _unshown(path, bare)
    if unseen is None:
        say("look", "unseen", want.line, f"The checker couldn't draw page {number}, so nobody knows whether {want.printed} can be seen on it.", RECHECK)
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
    # "Chester" is the line that begins so, before "Cheraw, Chesterfield".
    best = max(((_own(want, lines[spot[0]]), -i, spot) for i, spot in enumerate(found)), default=(0, 0, None))
    if best[0]:
        return best[2]
    for reach in (0, 1, 2, 3):
        for spot in found:
            around = " ".join(lines[max(0, spot[0] - reach):spot[0] + reach + 1])
            if want in _squeeze(around):
                return spot
    return None


def _own(want, line) -> int:
    """How well a line has these words: 4 when its label is just that, 3 when it begins with them, 2 when they stand in it, 0 when they don't, or only as a part of longer ones."""
    said, label = f" {_squeeze(line)} ", re.split(r"\s{2,}|\t|\s(?=[$(]*\d)", line.strip(" \t*"), maxsplit=1)[0]
    return 4 if _squeeze(label) == want else 3 if said.startswith(f" {want} ") else 2 if f" {want} " in said else 0


def _elsewhere(spot, lines, near):
    """The line that begins with these words and holds other numbers, when ours was found in a line that only mentions them. Then ours is a neighbor's."""
    want = _squeeze(near)
    if not want or _own(want, lines[spot[0]]) >= 3 or want not in _squeeze(lines[spot[0]]):          # A label can run over two lines.
        return ""
    mine = [line for line in lines if _own(want, line) >= 3 and re.search(r"\d", line[len(near):])]
    return " ".join(mine[0].split())[:160] if mine else ""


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


def _in_fall(period, text) -> set:
    """The school year 2024-25 began in the fall of 2024, and many call it 2025. So "Fall 2024" is a heading for FY2025, too."""
    return {int(y) for y in re.findall(r"\b(?:fall|autumn)(?: of)? '?(20\d\d)\b", text, re.I) + re.findall(r"\b(20\d\d) (?:fall|autumn)\b", text, re.I)
            if period in (f"FY{int(y) + 1}", f"SY{int(y) + 1}")}


def _period_years(want):
    parts = [int(p) for p in re.findall(r"\d+", want.period)]
    first = parts[0]
    if "-" in want.period and len(parts) == 2 and parts[1] < 100:
        return {first, first // 100 * 100 + parts[1]}
    return {first}


def _wrong_year(want, headings, text=""):
    """The heading of the column a number is in, when it names only other years."""
    mine = _period_years(want) | _in_fall(want.period, text)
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
        mine |= _in_fall(want.period, lines[up])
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


NOT_PRINTED = "a name that isn't printed here"


def _cell(text) -> str:
    """What a row says, short enough to show. Looked at for a person's name before its capitals are gone, because that is how such a name is found."""
    return NOT_PRINTED if privacy.text_problem(" ".join(str(text).split())) else _squeeze(text)[:40]


def _names_column(matched) -> str:
    """The column that names the most of the governments, or "" when none does."""
    some = matched[::len(matched) // 100 + 1]
    names = Counter(k for place, row in some for k, v in row.items() if k and re.search("[A-Za-z]{2}", str(v)) and _says_name(v, place))
    column, times = (names.most_common(1) or [("", 0)])[0]
    return column if times * 2 >= len(some) else ""


def _named_in(row, column, place) -> tuple[str, str, str]:
    """("named", "spelled" another way or "wrong", what the row says there, the other government that it names)"""
    cell = " ".join(str(row.get(column, "")).split())
    kind = "school" if SCHOOL.search(cell) else place.kind
    if kind == place.kind and _says_name(cell, place):
        return "named", "", ""
    other = _whose_name(cell, place, kind)
    names = other.id if other else "a school district" if kind != place.kind else ""
    return "wrong" if names else "spelled", _cell(cell), names


def _misnamed(matched):
    """Rows that carry another government's name, and rows that only spell ours another way, or None when no column names the governments."""
    column = _names_column(matched)
    if not column:
        return None
    found = [(*_named_in(row, column, place), place.id) for place, row in matched]
    return tuple([(cell, id, names) for how, cell, names, id in found if how == state] for state in ("wrong", "spelled"))


def _is_code(said, place) -> bool:
    """Is this the number that everybody knows this place by, such as the Census Bureau's?"""
    known = {str(c) for c in (place.census_id, place.geoid, place.nces_id, *_geo_ids(place), *(a.split(":")[-1] for a in place.aka)) if c}
    return said in known or said.isdigit() and len(said.lstrip("0")) > 3 and said.lstrip("0") in {c.lstrip("0") for c in known}


def code_list(spec, file, folder) -> dict:
    """The publisher's own list of its codes: code -> the name beside it there. A code with two names says nothing."""
    about, found = spec.get("codes"), {}
    path = file(str(about.get("doc"))) if isinstance(about, dict) and about.get("id_column") and about.get("name_column") else None
    if path:
        path, _ = _inside(path, about, folder)
        for row in documents.table(path, about):
            code, name = joined(row, about["id_column"]), joined(row, about["name_column"])
            if code.strip("|") and name.strip("|"):
                found.setdefault(code, set()).add(name)
    return {code: next(iter(names)) for code, names in found.items() if len(names) == 1}


def _codes(spec, paths, folder, say) -> dict:
    if not spec.get("codes"):
        return {}
    try:
        found = code_list(spec, paths.get, folder)
        if found:
            return found
        why = "has no codes with names beside them there"
    except documents.NotThere as error:
        why = f"can't be used. {error}"
    except (documents.CannotRead, ValueError) as error:
        say("look", "replay", '"codes"', f"{CANT_READ}. {error}.", RECHECK)
        return {}
    say("fix", "replay", '"codes"', f"The document \"{shown_name(spec['codes'].get('doc') if isinstance(spec['codes'], dict) else '')}\" {why}.", 'Correct "codes" in proof.json. It needs "doc", "id_column" and "name_column".')
    return {}


def whose(matched, by_hand, codes, about="", headed=True) -> tuple[set, dict]:
    """(the places whose every row has their name or a code that a program can look up, place -> what stands in each of its other rows).
    `matched` is [(place, row, what the id column says)]. A list of codes that somebody made by hand is no proof, unless the publisher's own list has the same names. One good row of a place says nothing about the next one.
    A name that is written another way, such as "Aberdeen twp", is one when ./civic match is sure of the same place by name, kind and county."""
    from engine import counts          # It stands on this module.
    column, left, loose = _names_column([m[:2] for m in matched]) if matched else "", {}, []
    for place, row, said in matched:
        listed = codes.get(said) if codes else None
        sure = not by_hand or _is_code(said, place) or bool(listed) and _says_name(listed, place)
        how, cell, _ = _named_in(row, column, place) if column else ("spelled", _cell(listed or said), "")
        if listed and not _says_name(listed, place):
            how, cell = "wrong", _cell(listed)
        code = _cell(said)
        if how == "wrong" or how == "spelled" and not sure:
            loose.append((how, place, said, cell if code == cell else f"{cell} ({code})"))
    known = counts.surely(matched, about, headed) if 0 < len({place.id for how, place, *_ in loose if how == "spelled"}) <= 3000 else {}          # With more than that a few seconds of matching settle nothing.
    for how, place, said, cell in loose:
        if how == "wrong" or known.get((place.id, said)) != place.id:
            left.setdefault(place.id, set()).add(cell)
    return {place.id for place, *_ in matched} - set(left), left


def _heading_fits(column, spec, period, category, others) -> bool:
    """Where a column or a sheet says a year or a group, is it ours? The group of columns beside the right one reads the same way."""
    years = [y for text in (column, spec.get("sheet"), spec.get("file")) for ys, *_ in _years_in(str(text or "")) for y in ys]
    ours = {int(y) for y in re.findall(r"(?:19|20)\d\d", period)} | {int(period[:2] + y) for y in re.findall(r"^\d{4}-(\d\d)$", period)} | {y for text in (column, spec.get("sheet"), spec.get("file")) for y in _in_fall(period, str(text or ""))}
    said = _squeeze(str(column))
    return not (years and ours and not ours & set(years)) and not (said != _squeeze(category) and said in {_squeeze(o) for o in others if o and o != category})


def _say_misnamed(matched, by_hand, left, say):
    found = _misnamed(matched) if matched else ([], [])
    if found is None:
        if by_hand and left:
            say("look", "replay-names", '"replay"', f"No column of the official file names the governments in \"places\", so nothing shows that {len(left):,} of them are right.",
                "Does the publisher have a list with each code and its name? Add it to the documents, and to that block of \"replay\" as \"codes\". docs/table.md says how.")
        return
    found = found[0], [r for r in found[1] if not by_hand or r[1] in left]
    # Every block of "replay" reads the same names again, one for each year or measure, so each pair is said once.
    fresh = [[r for r in rows if r[:2] not in say.told] for rows in found]
    say.told.update(r[:2] for rows in found for r in rows)
    for rule, rows, says in (("replay-names", fresh[0], "matched to a government whose name isn't in the row"), ("replay-spelled", fresh[1], "spelled another way than here")):
        if rows:
            say("look", rule, '"replay"', f"{len(rows):,} row{'s are' if len(rows) != 1 else ' is'} {says}, such as "
                + ", ".join(f'"{cell}" to {place}' + f", and that names {names}" * bool(names) for cell, place, names in rows[:3]) + ".", "Look at each of these.")


def _names_row(first):
    """(the row that says what each column is, the row above it), in a sheet whose columns only have letters: the one with the most words, and hardly anything else."""
    words = lambda row: [bool(re.search("[A-Za-z]{3}", str(v))) for k, v in row.items() if k and str(v).strip()]
    rows = [n for n, row in enumerate(first) if len(words(row)) > 3 and sum(words(row)) >= .8 * len(words(row))]
    at = max(rows, key=lambda n: sum(words(first[n])), default=None)
    return (first[at], first[at - 1] if at else {}) if at is not None else ({}, {})


def _same_heading(columns, first, matched, say):
    """New Jersey's sheet has "Local Tax for Municipal Purposes" three times. Two agents took the wrong one, because its name fits."""
    if not matched:
        return
    row, above = _names_row(first)
    letter = lambda k: re.fullmatch("[A-Z]{1,3}", k)
    order = lambda k: (len(k), k)

    def under(k):
        """What a heading over several columns says above this one."""
        over = [c for c, v in above.items() if letter(c) and str(v).strip() and order(c) <= order(k)]
        return shown_name(" ".join(str(above[max(over, key=order)]).split()), 70) if over else ""

    others = []
    for column in dict.fromkeys(columns.values()):
        name = re.sub(r" \([A-Z]{1,3}\)$", "", column)
        called = " ".join(str(row.get(column, "")).split()) if letter(column) else name
        if not re.search("[A-Za-z]{3}", called) or ("heading", column) in say.told:
            continue
        say.told.add(("heading", column))
        twins = [k for k, v in row.items() if k and k != column and letter(k) and " ".join(str(v).split()) == called] if letter(column) else [
            k for k in matched[0][1] if k != column and k.startswith(name + " (") and re.fullmatch(r" \([A-Z]{1,3}\)", k[len(name):])]
        for twin in twins:
            both = [(place, a, b) for place, r in matched for a, b in [(_loose(r.get(column, "")), _loose(r.get(twin, "")))] if a is not None and b is not None]
            differ = sorted((x for x in both if x[1] != x[2]), key=lambda x: -abs(x[1] - x[2]))
            if len(differ) > .7 * len(both):
                others.append(f'{shown_name(column, 60)} and {shown_name(twin, 60)}, "{shown_name(called, 50)}"')            # Not the same thing at all. A few cells in "checks" show it.
            elif differ:
                place, a, b = differ[0]
                stand = [f'{k} stands under "{under(k)}"' for k in (column, twin) if letter(k) and under(k)]
                say("look", "replay-heading", '"replay"', f'Two columns of the official file are called "{shown_name(called, 60)}", and they are nearly the same. You took {shown_name(column, 60)}. {shown_name(twin, 60)} differs in {len(differ):,} of {len(both):,} rows, such as {place.id}: '
                    + f"{a:,.10g} and {b:,.10g}." + (" " + ", and ".join(stand) + "." if stand else ""), "Hold a few of those rows against another official number, and say in the definition which one this is.")
    if others and ("headings",) not in say.told:
        say.told.add(("headings",))
        say("look", "replay-headings", '"replay"', f"{len(others)} of your columns share{'s' * (len(others) == 1)} a name with another one: " + "; ".join(others[:4]) + ".", "Read what stands above each, and make sure that you took the right one.")


def _other_rows(matched, rest, numbers, values, say):
    """A place whose own row isn't in "places", and another one is. In Illinois a city's own row had a flag and no number, and its number
    stood in a second file, so Pekin got the rate of its corner in the next county, and Glenview the rate of Glen View."""
    from engine import match
    cities = [(p, row) for p, row in matched if p.kind in ("city", "town")]
    if not cities or not rest:
        return
    world, some = match._places(cities[0][0].state), cities[::len(cities) // 100 + 1]
    names = Counter(k for p, row in some for k, v in row.items() if k and re.search("[A-Za-z]{2}", str(v)) and _says_name(str(v).split("\n")[0], p))
    if not names:
        return
    name = names.most_common(1)[0][0]

    def of(row):
        """Its name, and the county that a column of its own or a line under the name says."""
        said, *under = [" ".join(x.split()) for x in str(row.get(name, "")).split("\n")]
        return said, next((c for c in map(world.county, [*under, *(str(row.get(k, "")) for k in lies)]) if c), "")

    lies = []
    counted = Counter(k for _, row in some for k, v in row.items() if k and k != name and world.county(str(v)))
    lies = [k for k, n in counted.most_common(1) if n * 2 > len(some)]
    key = lambda words, kind: match._key_of(match._core(words, kind))
    open_rows = defaultdict(list)
    for row in rest:
        said, county = of(row)
        if said and county:
            open_rows[key(match._tokens(said), "city"), county].append((said, county, row))
    parts = {k[0] for k in values if k[2].startswith("In ")}
    found, told = [], set()
    for place, row in cities:
        said, county = of(row)
        if place.id in parts or place.id in told or place.id not in world.words:
            continue
        for home in place.counties:
            others = open_rows.get((key(world.words[place.id], place.kind), home), ())
            if any(numbers(its) == numbers(row) for *_, its in others):
                continue            # Both parts of the city pay the same, so one row stands for both.
            for other, where, its in others:
                theirs = numbers(its)
                if place.id in told or match._tokens(other) == match._tokens(said) and where == county:
                    continue
                told.add(place.id)
                blank = not any(theirs)
                found.append(f"{place.id} has the row {shown_name(said, 60)} in {registry.place(county).name if county else 'no county'}, and {shown_name(other, 60)} in {registry.place(where).name} is left out" + (", which has no number" if blank else ""))
    if found and ("rows", len(found)) not in say.told:
        say.told.add(("rows", len(found)))
        say("look", "replay-rows", '"replay"', f"{len(found):,} place{'s have' if len(found) != 1 else ' has'} another row of the official file: " + ". ".join(found[:4]) + ("…" if len(found) > 4 else "."),
            "Give a place the row of its own county, or each part its own number. A row with a flag or a 0 often has its number in a second file or sheet.")


def joined(row: dict, columns: str) -> str:
    """What stands in a column, or in several: "County + Code" is both, with a bar between them."""
    if columns in row or " + " not in columns:
        return str(row.get(columns, "")).strip()
    return "|".join(str(row.get(c, "")).strip() for c in columns.split(" + "))


def _plain(name):
    return re.sub(r"^(city|town|village|county) of ", "", " ".join(re.sub(r"[^\w ]", " ", str(name).lower()).split()))


def _replay(spec, path, folder, result, say, codes=()):
    """What the official table says, by place, measure, category and period, or None when it can't be read."""
    s = result.source
    line = '"replay"'
    columns = spec.get("columns")
    if not isinstance(columns, dict) or not columns or not spec.get("id_column"):
        say("fix", "replay", line, '"replay" needs "id_column" and "columns".', "docs/format.md has an example.")
        return
    try:
        given = path
        path, _ = _inside(path, spec, folder)
        calls = publishers_words(spec, given, path)
        try:
            times = proof.scale(spec.get("times", 1))
        except ValueError:
            say("fix", "replay", line, '"times" in "replay" has to be 1 with zeros, such as 1000.', "Use 1, or 1000 for a table printed in thousands.")
            return
        ids = _ids(spec, s)
        theirs, rows = {}, 0
        labels, matched, first, rest, apart = {}, [], [], [], {}
        groups = [str(t).partition("/")[2] for t in columns]
        sorts, named = spec.get("category_column"), spec.get("categories")
        for row in documents.table(path, spec):
            if len(first) < 12:
                first.append(row)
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
            if place not in (None, "us"):
                matched.append((registry.place(place), row, said))
            period = spec.get("period") or str(spec.get("period_as", "{}")).replace("{}", str(row.get(spec.get("period_column", ""), "")).strip())
            if not place:
                rest.append(row)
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
                if (column, period, category) not in apart:
                    apart[column, period, category] = _heading_fits(column, spec, period, category, groups)
    except documents.NotThere as error:
        say("fix", "replay", line, f"{error}.", 'Correct "replay" in proof.json.')
        return
    except (documents.CannotRead, ValueError, ArithmeticError) as error:
        say("look", "replay", line, f"{CANT_READ}. {error}.", RECHECK)
        return
    # A county and a city share a name, and that is fine. One that is matched beside one that isn't may be the wrong one.
    twice = [(label, held) for label, held in labels.items() if label and any(held.values()) and not all(held.values())]
    if twice and len(twice) <= max(3, len(labels) / 10):
        say("look", "replay-twice", line, f"The official file lists {len(twice):,} name{'s' * (len(twice) != 1)} more than once, and only some are matched here: "
            + ", ".join(f"{label[:60]} ({', '.join(sorted(held)[:3])}{', …' * (len(held) > 3)})" for label, held in twice[:6]) + ".", "Make sure each is matched to the right government. If you can't tell, leave it out.")
    mine, left = whose(matched, bool(spec.get("places")), codes or {}, calls, not spec.get("fixed"))
    if not s.id.startswith("us/"):
        named = [m[:2] for m in matched]
        _say_misnamed(named, bool(spec.get("places")), left, say)
        _same_heading(columns, first, named, say)
        read = lambda row: [v and v * (1 if times == 100 and "%" in str(row.get(c, "")) else times) for c in columns.values() for v in [_loose(row.get(c, ""))]]
        _other_rows(named, rest, read, result.values, say)
    fits = {(measure, category, spec.get("period")): apart.get((column, spec.get("period"), category), True) for target, column in columns.items() for measure, _, category in [str(target).partition("/")]}
    alone = {k[0] for k in theirs} == {s.place}
    headed = {k for k in theirs if (fits.get((k[1], k[2], k[3]), True) if spec.get("period") else all(apart.values()))}
    if hasattr(say, "named"):
        say.misheaded |= set(theirs) - headed
        say.named |= {k for k in headed if alone or k[0] in mine}
        for id, cells in left.items() if not alone else ():
            say.unnamed.setdefault(id, set()).update(cells)
    return theirs


TOTAL_LABEL = re.compile(r"(?<![a-z])(?:sub[ -]?)?totals?(?![a-z])", re.I)


def _table_total(path, spot, checked):
    """Find a possible sum of the checked parts, even if the contributor omitted its entire row."""
    kind = documents.kind(path)
    sheet = kind == "xlsx" and spot.get("cell")
    # Compare the columns actually cited. On a printed page, count numeric columns from the
    # right so that a number in the department name doesn't move all the amounts by one.
    def amounts(row):
        values = (proof.printed_number(word.rstrip("*†‡")) for word in reversed(row.split()))
        return dict(enumerate(value[0] for value in values if value))

    parts = defaultdict(list)
    cited = set()
    for line, where, printed in checked:
        cited.add(line)
        if sheet:
            parts[str(where["cell"]).strip().strip("$0123456789").upper()].append(printed)
        elif where.get("row") and kind != "html":
            parts[where["column"]].append(printed)
        else:
            for i, amount in amounts(line).items():
                if amount == printed:
                    parts[i].append(amount)
    # A salary schedule can repeat the same TOTAL row for each step. Another step
    # isn't a sum of its peers. A separate grand total over subtotals still matters.
    step = re.compile(r"^total\s+[$(\d]", re.I)
    steps = all(step.match(line) for line in cited)

    def candidate(line):
        return (line[:200] not in cited and TOTAL_LABEL.search(line) and re.search(r"\d", line)
                and not (steps and step.match(line)))

    def possible(values):
        # A credit can make the whole smaller than a part. When uncertain, ask for the row.
        return not any(i in values and min(seen) >= 0 and max(seen) > values[i] for i, seen in parts.items())

    if sheet or (spot.get("row") and kind != "html"):
        if sheet:
            rows = (("  ".join(v for v in cells.values() if v), cells)
                    for _, cells in documents._rows(path, spot.get("sheet") or ""))
        else:
            rows = ((row[""], row) for row in documents.table(path, spot))
        for line, cells in rows:
            if candidate(line):
                values = {k: value[0] for k, v in cells.items() if k and (value := proof.printed_number(v))}
                if possible(values):
                    return line
        return

    if kind == "html":
        # Headings like "2026 Total monthly bill" contain numbers too. Only a row
        # in the cited table can be a sum of its figures.
        matched = set()
        for _, rows in documents.web_tables(path):
            lines = [" ".join(filter(None, cells)) for cells in rows]
            here = cited.intersection(line[:200] for line in lines)
            if here:
                matched.update(here)
                for line in lines:
                    if candidate(line) and possible(amounts(line)):
                        return line
        if matched == cited:
            return

    text = documents.page(path, int(spot["page"])) if kind == "pdf" else documents.text(path)
    # A blank line and a new heading start a different table. A blank alone doesn't.
    blank = here = False
    total = None
    for row in text.splitlines():
        line = " ".join(row.split())
        if not line:
            blank = True
            continue
        if blank and not re.search(r"\d", line):
            here, total = False, None
        blank = False
        if line[:200] in cited:
            here = True
        elif candidate(line) and possible(amounts(line)):
            total = line
        if here and total:
            return total


def _every_figure(result, paths, folder, evidence, say):
    """Only the actual lines read back from each check count. An inferred match elsewhere cannot replace one."""
    if result.fixes:
        return
    try:
        tables = defaultdict(list)
        for i, want in enumerate(result.wants):
            line = evidence["lines"].get(i)
            if not line:
                raise documents.CannotRead("A line could not be read")
            path, spot = _inside(paths[want.doc], want.spot, folder)
            key = (path, spot.get("sheet"), spot.get("page"), spot.get("header_row"), bool(spot.get("cell")))
            tables[key].append((line, spot, want))
        for (path, *_), rows in tables.items():
            _, spot, want = rows[0]
            checked = [(line, where, proof.printed_number(w.printed)[0]) for line, where, w in rows]
            if total := _table_total(path, spot, checked):
                say("fix", "totals", want.line, f'The table in {want.doc} prints a total that may cover these figures: "{shown_name(total, 140)}".',
                    'If these are parts, include the printed row and give its "as_printed" and "adds_up" in proof.json under "totals". '
                    'For separate rates or averages, cite a table of those figures alone. Never add them together.')
                return
    except (documents.CannotRead, documents.NotThere):
        say("fix", "totals", '"checks"', "The checker could not read every figure again in the document.",
            "Use a copy that opens and give each figure its exact row or cell.")
        return
    evidence["read_twice"] = True


def _unproven(result, evidence, say):
    """A record may leave out printed totals when replay reads every figure. When it turns out that it didn't, whatever the reason, the totals are needed after all."""
    s, left = result.source, result.figures - max(evidence["replayed"], _agree(result, evidence))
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
    plain = " ".join("".join(c if c.isalnum() or c in " .,'&()-/#%$" else " " for c in plain).split())[:most]
    return "(a name that reads like an order)" if gives_orders(plain) else plain


def _counted(result, paths, folder, say):
    """What a program can count in the same files, said to the author first. Whoever reads the record later gets the ones that are left."""
    from engine import read, tally, words      # They stand on this module.
    papers = read.Papers(s := read.load(result.id), folder)
    papers.opened = {name: (paths.get(name), "") for name in papers.docs}
    for fact in tally.facts(s, papers, 12):
        say("look", "count-" + fact.kind, '"replay"', fact.says, fact.do or fact.ask)
    if s.figures:
        ours = words.look_over(s, papers, lambda level, rule, line, says, do, file: say(level, rule, source.line_of(s.folder / file, line), says, do, source.shown(s.folder / file)))
        for f in result.looks:      # A number that no figure has, and that the count has.
            if f.rule == "headline" and any(f.says.startswith(f'The headline says "{number}"') for number in ours):
                f.rule = "settled"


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


def read_whole(s):
    """The record with its rows. The check goes through them without keeping them."""
    return s if s.figures else source.read(s.folder)


def _agree(result, evidence) -> int:
    """The figures that a program found in the document, and that are the same there."""
    return max(0, evidence["numbers"]["compared"] - evidence["numbers"].get("differ", 0)) if result.figures else 0


def _numbers(result, paths, tables, say, evidence):
    """How many of its numbers a program has compared with the document: in a whole file, one by one, or in the printed table that the proof points to."""
    s, at = result.source, {(k[0], k[1], k[2], k[4]): v[1] for k, v in result.values.items()}
    known = set(at)
    evidence["numbers"] = numbers = {"all": result.figures, "compared": min(result.figures, evidence["replayed"]), "of": "numbers"}
    if not known:
        return
    done = known & {k for held in tables.values() for k in held}
    alone = [(n, w) for n, w in enumerate(result.wants) if len(w.parts) == 1 and w.matches and evidence["lines"].get(n)]
    single = known & {(w.parts[0][1], w.measure, w.parts[0][2], w.period) for _, w in alone}
    from engine import compare, read      # They stand on this module.
    found = compare.tables(read.load(s.id), paths.get, done) if paths and len(done) < len(known) else compare.Found()
    numbers["named"] = 0
    seen = done | single | (known & (set(found.same) | {k for k, o in found.other.items() if o.sure}))
    printed = {n: _line_names(w, evidence["lines"][n], s) for n, w in alone}
    named = say.named & done | known & set(found.same) - {k for k, o in found.other.items() if o.sure} | {(w.parts[0][1], w.measure, w.parts[0][2], w.period) for n, w in alone if printed[n]}
    numbers.update(compared=len(seen), named=len(named & seen), differ=sum(o.sure and k not in single for k, o in found.other.items()))
    # Those that a reader can look at one by one. When another number has no name, or a person's name stands in one of the rows, nobody can.
    loose, cells = seen - named, [cell for held in say.unnamed.values() for cell in held]
    if loose and loose <= done - say.misheaded and {k[0] for k in loose} <= set(say.unnamed) and not any(NOT_PRINTED in cell or gives_orders(cell) for cell in cells):
        numbers["left"] = len(cells)
    left = sorted(known - seen)
    before = {(k[0], k[1], k[2], k[4]): v[0] for k, v in published(s.folder).items()} if found.other and is_published(s.folder) else {}
    called = lambda k: f"{registry.place(k[0]).name if registry.place(k[0]) and k[0] != s.place else ''} {k[2] or s.measures.get(k[1], {}).get('label', k[1])}, {k[3]}".strip()
    if left and seen:
        say("look", "beside-left", '"checks"', f"No program found {len(left):,} of the {len(known):,} numbers in the document, such as {'; '.join(map(called, left[:4]))}.", "Give each one its page and the words of its line in \"checks\", or add \"replay\".")
    for k, o in sorted(found.other.items()):
        if k in single:
            continue
        unit = s.measures.get(k[1], {}).get("unit", "")
        say("fix" if o.sure and before.get(k) != o.row["value"] else "look", "beside", at.get(k),
            f"{called(k)}: the record says {proof.money(o.row['value'], unit)}. On {o.where} the document's line \"{o.says}\" has {proof.money(o.value, unit)} there." + (f" Ours stands {o.stands}." if o.stands else ""),
            "Copy it again, and look at the numbers beside it. If ours is right, point a check at its line." if o.sure else "Is ours worked out from several lines? Then say so in a note.", source.shown(s.folder / "figures.csv"))


def _line_names(want, line, s) -> bool:
    """Does the printed line have the name of the place, and of the group, that we give its number? The author only pointed at it."""
    from engine import compare
    column = want.spot.get("column") if want.spot.get("row") and not want.spot.get("cell") else ""          # Then the column was found by this name. Beside a cell it is only the author's word.
    said, place, category = compare._tokens(f"{line} {column or ''}"), want.parts[0][1], want.parts[0][2]
    here, label = registry.place(place), re.split(r"\s[$(]*\d", f" {line}", maxsplit=1)[0].strip()
    core = compare._core(place) if here else frozenset()
    if not said or place != s.place and not (core and core <= said):
        return False
    if here and place == s.place and not category and not core <= said and _whose_name(label, here, here.kind):          # A line about somebody else.
        return False
    group = compare._tokens(category)
    return not category or (group - compare.PLAIN or group) <= said


def _roster(result, docs, paths, hosts, evidence, say):
    s = result.source
    seats, lists = {}, defaultdict(set)
    for e in s.entries:
        if e["record"] == "officials":
            name = entries.roster_name(e["text"])
            seats[name] = e
            lists[e["doc"]].add((name, entries.roster_title(e["title"]).lower()))
    if not seats and not result.office_names:
        return
    listed, missing = set(), {}
    for doc, path in paths.items():
        if (doc not in lists and not result.office_names or documents.kind(path) not in ("pdf", "html", "text", "docx")
                or "sent us on to" in evidence["documents"][doc] or "isn't the one with this fingerprint" in evidence["documents"][doc]):
            continue
        trusted = _is_official(_host(docs[doc]["url"]), hosts) or doc in evidence["linked"]
        try:
            text = documents.text(path)
        except documents.CannotRead:
            continue
        for name, term in privacy.roster(text, lists.get(doc, ())):
            if trusted or name in seats and seats[name]["doc"] == doc:
                listed.add(name)
            if doc not in lists:
                continue
            try:
                ended = datetime.strptime(term, "%B %Y").strftime("%Y-%m") < str(s.meta.get("retrieved"))[:7]
            except ValueError:
                ended = False
            note = f"The page still lists this person. The printed term ended in {term}." if ended else ""
            if name not in seats:
                missing[name] = term if ended else ""
            elif note and seats[name]["doc"] == doc and f"term ended in {term}".lower() not in seats[name]["title"].lower():
                e = seats[name]
                say("fix", "roster", e.line, note, "Include that note in the title. Do not assume another term.", e.file)
    if missing:
        by_term = defaultdict(list)
        for name, term in missing.items():
            by_term[term].append(name)
        words = " ".join(", ".join(names) + (f" (printed term ended in {term})." if term else ".") for term, names in by_term.items())
        say("look", "roster", None, "Missing from the record but listed in office. " + words,
            "Include each person and any printed end of term. Check for a newer list.", source.shown(s.folder / "entries.csv"))
    if result.office_names:
        evidence["offices_verified"] = result.office_names <= listed
        result.findings[:] = [f for f in result.findings if f.rule != "office-proof"]
        if not evidence["offices_verified"]:
            say("fix", "private", None, "A vote, description or example may hold a private person's name.",
                "For a person in public office, cite an official list that puts the office beside this name. Remove all other names.",
                source.shown(s.folder / "source.json"))


def _dated(s, paths, say, evidence, quoted, row=None):
    """The same for people and dated items: the names, counts and dates."""
    from engine import compare
    seen, days = evidence["entries"], compare.dates(s, paths, quoted, row)
    people = [e for e in s.entries if e["record"] == "officials"]
    if people:
        opened, names = set(seen.get("opened", ())), set(seen.get("names", ()))
        uncertain = set(days.unchecked) | (opened - names)
        days.unchecked = [e["id"] for e in people if e["id"] in opened and e["id"] in uncertain]
        evidence["not_opened"] = {e["id"]: evidence["documents"].get(e["doc"], COULD_NOT) if e["doc"] not in paths else CANT_READ
                                  for e in people if e["id"] not in opened}
        evidence["compared_people"] = [e["id"] for e in people if e["id"] in opened and e["id"] not in uncertain]
    unread = len(s.entries) - seen["read"]
    matched = seen["found"] - len(set(days.unchecked) & set(seen.get("names", []))) + days.same
    by_number = 0 if any(e["record"] == "taxes" for e in s.entries) else matched
    numbers = evidence["numbers"]
    numbers.update(named=numbers.get("named", 0) + by_number, all=numbers["all"] + seen["looked"] + unread + days.all,
                   compared=numbers["compared"] + matched + len(days.other), of="names, dates and numbers")
    if days.unchecked:
        evidence["unmatched"] = days.unchecked
        numbers["unmatched"] = len(days.unchecked)
        names = "name" if len(days.unchecked) == 1 else "names"
        say("look", "seat", None, f"The check could not match {len(days.unchecked)} {names} to their seats and terms.",
            "Compare the names with the office's list, one seat at a time.", source.shown(s.folder / "entries.csv"))
    before = published_entries(s.folder) if days.apart else {}
    for e in days.apart:
        advice = ("Give the office a separate row. Use council dates only if the document also gives them for that office."
                  if compare._office(e["title"]).endswith(compare.LEADERS) else "Check the seat and term in this person's own row or profile.")
        say("look" if before.get(e["id"]) == e else "fix", "seat", e.line, f'{e["id"]}: the document does not show the name, seat and term together.',
            advice, e.file)
    if days.years:
        say("look", "beside-left", None, f"Nobody has compared the tax year of {len(days.years):,} of the {len(s.entries):,} rules with a document, such as {', '.join(e['id'] for e in days.years[:5])}. Their pages don't say which year they are for.",
            "Copy words that name the year into \"words\" for each rule, from any document of this record, such as this year's notice.", source.shown(s.folder / "entries.csv"))
    for e, what, ours, theirs, whose in days.other[:8]:
        say("look" if is_published(s.folder) else "fix", "date", e.line, f"{shown_name(e['text'] if whose else e['title'], 100)}: the record says {ours}, and the document gives {', '.join(theirs[:4])} for {'them' if whose else 'it'}." + (f" {ours} is {whose}'s." if whose else ""),
            "Copy both dates again, by the person's number in the list." if whose else "Copy the day again, from the row with this number.", e.file)


A_SERVICE = re.compile(r"https://webapi\.legistar\.com/v1/[\w-]+/events/?")
ROWS = 60          # Each is one question to the publisher.


def _rows_of(docs, folder):
    """A council's service shows its first thousand meetings at the address in the proof, and those are the oldest. Each meeting has an address of its own."""
    held = {}

    def row(doc, e):
        url, meeting = str((docs.get(doc) or {}).get("url") or ""), re.search(r"\bmeeting (\d+)", e["where"])
        if not meeting or not A_SERVICE.fullmatch(url):
            return None
        url = f"{url.rstrip('/')}/{meeting[1]}"
        if url not in held and len(held) < ROWS:
            try:
                held[url] = download.read(url, folder, limit=5_000_000, seconds=30).path
            except download.DownloadError:
                held[url] = None
        return held.get(url)
    return row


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

SCHEDULE = re.compile(r"\b(?:cancelled|canceled|postponed|rescheduled|held\s+during)\b", re.I)


def _schedule(text):
    """One sentence can cover every date in a calendar. A PDF line break can be mid-sentence."""
    for sentence in re.split(r"(?<=[.!?])\s+|\n\s*\n", text):
        hit = SCHEDULE.search(sentence)
        if not hit:
            continue
        start = max(0, hit.start() - 110)
        quote = " ".join(HIDDEN.sub("", sentence[start:start + 230]).split())
        if start:
            quote = "…" + quote.partition(" ")[2]
        if privacy.text_problem(quote) or gives_orders(quote):
            yield f'The notice mentions “{hit[0]}”. Read it at the source.'
        else:
            yield f'“{quote}”'


def _entries(s, paths, say, seen, quoted=()):
    """Look for each item's names and numbers on the page it points to."""
    unread, quoted = set(), dict(quoted)
    pages, notices = {}, {}
    for row in s.entries:
        path = paths.get(row["doc"])
        if not path or path in unread:
            continue
        try:
            text = _entry_text(path, entries.page(row["where"]))
        except documents.CannotRead as error:
            unread.add(path)
            say("look", "unread", f'"{row["doc"]}"', f"{CANT_READ}. {error}, so its entries weren't looked for.", RECHECK)
            continue
        except documents.NotThere as error:
            say("fix", "entry", row.line, f"{error}, and this entry says \"{row['where']}\".", "Say where in the document it is.", row.file)
            continue
        seen["read"] += 1
        if row["record"] == "officials":
            seen.setdefault("opened", []).append(row["id"])
        if row["status"] == "planned":
            page = entries.page(row["where"]) if documents.kind(path) == "pdf" else None
            if (path, page) not in pages:
                pages[path, page] = list(_schedule(documents.page(path, page) if page else text))
            for quote in pages[path, page]:
                _, _, ids = notices.setdefault(quote.casefold(), (quote, row, set()))
                ids.add(row["id"])
        if row["record"] == "officials":
            _seat(row, text, say, seen)
        else:
            _item(row, text, path, say, seen, quoted.get(row["id"], ""))
    # Put a change of plan ahead of the standing description of a joint meeting.
    for quote, row, ids in sorted(notices.values(), key=lambda item: "held during" in item[0].lower()):
        which = ", ".join(sorted(ids)[:4]) + (f" and {len(ids) - 4} more" if len(ids) > 4 else "")
        say("look", "schedule", row.line, f"Does this apply to {which}? {quote}",
            "Check the notice and any meeting it depends on before listing it as planned.", row.file)


def _printed_words(s, paths, say, seen):
    """The document's own words about an item. When a law changes, they are gone from its page. Returns the words that were found, by item,
    when they are in the item's own document, for each document whether all of its words were, and all the words that were found, for the year they name."""
    file, home = s.folder / "proof.json", {row["id"]: row["doc"] for row in s.entries}
    quoted, stood, every = defaultdict(str), {}, defaultdict(str)
    for item in s.proof.get("words") or []:
        doc, entry, said = str(item.get("doc")), item.get("entry"), str(item.get("as_printed") or "")
        line, path = source.line_of(file, json.dumps(said, ensure_ascii=False)[1:40]), paths.get(doc)
        found = False
        try:
            if not path:
                raise documents.CannotRead("The document didn't open")
            found = bool(said) and _has(said, _whole(_entry_text(path, item.get("page"))))
        except documents.CannotRead as error:
            path = None
            say("look", "unread", line, f"{CANT_READ}. {error}, so the words that \"{entry}\" rests on weren't looked for.", RECHECK)
        except documents.NotThere:
            path = path or True
        stood[doc] = stood.get(doc, True) and found
        if path:
            seen["looked"] += 1
            seen["found"] += found
        every[entry] += f" {said}" * found
        if found and home.get(entry) == doc:
            quoted[entry] += f" {said} ."
        elif path and not found:
            say("fix", "words", line, f"{doc} no longer says \"{said[:120]}\", which \"{entry}\" rests on.",
                "Read the page again. If the rule changed, change the entry and its words. If only the wording did, copy the new words.")
    return quoted, stood, every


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
    if found:
        seen.setdefault("names", []).append(row["id"])
    else:
        if words and set(words) <= set(plain) and words not in (["vacant"], ["empty"]):
            say("look", "entry", row.line, f'The parts of "{row["text"]}" are far apart in {row["doc"]}.', "Check the full name by eye.", row.file)
            return
        say("fix", "entry", row.line, f"{row['doc']} doesn't have \"{row['text']}\" in it.", "Copy the name as the document prints it.", row.file)


def _rule(row, text, say, seen, quoted):
    """A tax rule: every amount, percent, age and day it says, beside the law's own words."""
    whole = _whole(text)
    spot = f"page {entries.page(row['where'])} of {row['doc']}" if entries.page(row["where"]) else row["doc"]
    odd = entries.worked_out(row["text"])[1]
    if odd:
        say("look", "sum", row.line, f"The example says \"{odd[0]}\", and that doesn't follow from a percent or an amount in the same rule.", "Work it out again, or say the rule it comes from.", row.file)
    stands = taxrule.look(row, quoted, lambda digits: _has(digits, whole) or _has(entries.spelled(digits), whole))
    seen["found"] += len(stands["quoted"]) + len(stands["printed"])
    seen["looked"] += len(stands["quoted"]) + len(stands["printed"]) + len(stands["left"])
    gone, left = [n for n in stands["left"] if taxrule.long(n)], [n for n in stands["left"] if not taxrule.long(n)]
    if gone:
        say("look", "entry", row.line, f"Looked on {spot} for {', '.join(taxrule.digits(n) for n in gone)}, and didn't find {'it' if len(gone) == 1 else 'them'}.", "Read it again. If the document says it another way, say how in the pull request.", row.file)
    if left:
        near = next((f" {spot} has {n.text} in \"{shown_name(said, 160)}\"." for n in left if (said := taxrule.beside(n, text))), "")
        say("look", "beside-left", row.line, f"Nobody has compared {', '.join(n.text for n in left)}. {'It isn' if len(left) == 1 else 'They aren'}'t in the words that \"{row['id']}\" rests on.{near}",
            f"Copy the words of {row['doc']} with the number in them into \"words\". If it is your own sum, say what it is made of.", row.file)
    if not quoted and not sum(map(len, stands.values())):
        seen["looked"] += 1
        found = any(w and _has(w, whole) for w in (row["id"], row["title"]))
        seen["found"] += found
        if not found:
            say("look", "entry", row.line, f"Looked on {spot} for the id and the title, and found neither.", "Compare the title with the original.", row.file)


def _item(row, text, path, say, seen, quoted=""):
    if row["record"] == "taxes":
        return _rule(row, text, say, seen, quoted)
    number = entries.page(row["where"])
    spot = f"page {number} of {row['doc']}" if number else row["doc"]
    if row["record"] == "meetings" and _has(row["where"], _whole(text)):
        # Even a verbatim date in the minutes can disagree with its own weekday.
        try:
            printed = datetime.strptime(row["where"], "%A, %B %d, %Y").date()
        except ValueError:
            printed = None
        if printed and printed.isoformat() == row["date"] and not row["where"].lower().startswith(printed.strftime("%A").lower()):
            say("look", "meeting-date", row.line, f'{spot} says "{row["where"]}", but {printed} was a {printed:%A}.',
                "Compare the agenda and meeting notice before choosing the date.", row.file)
    vote = entries.vote(row["text"])
    if vote and number and documents.kind(path) == "pdf":
        _meeting(row, path, say)
    names = [(side, name) for side, listed in (vote.names if vote else {}).items() for name in listed]
    start, end = _tally(vote, names, text) if vote else (0, 0)
    around = _squeeze(text[max(0, start - 600):end + 1500] if end else text)
    whole = _whole(text) + (f" {_squeeze(quoted)}" if quoted else "")
    missing = [name for _, name in names if not _has(name, around)]
    asked = [*entries.bills(row["title"]), *entries.numbers(row["text"])]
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
        # Only a complete list for this vote can contradict an individual name.
        printed = entries.vote(text[start:end + 2000]) if end else None
        complete = {side for side, count in (("yes", vote.yes), ("no", vote.no))
                    if printed and len(printed.names.get(side, [])) == count}
        level = "fix" if any(side in complete and name in missing for side, name in names) else "look"
        say(level, "entry", row.line, f"Not beside this vote on {spot}: {', '.join(missing)}.", "Read the list of names again, and spell each as the document does.", row.file)
    if gone:
        # Another motion on the page can have its own count and the same voters.
        say("look", "entry", row.line, f"Looked on {spot} for {', '.join(gone)}, and didn't find {'it' if len(gone) == 1 else 'them'}.", "Read it again. If the document says it another way, say how in the pull request.", row.file)
    if not vote and not asked and not quoted:
        seen["looked"] += 1
        found = any(w and _has(w, whole) for w in (row["id"], row["title"]))
        seen["found"] += found
        if not found:
            say("look", "entry", row.line, f"Looked on {spot} for the id and the title, and found neither.", "Compare the title with the original.", row.file)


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


class _Links(HTMLParser):
    """Only a link the publisher stands behind. Text in scripts and comments is not a link."""
    def __init__(self):
        super().__init__()
        self.links, self.words = [], []
        self.skip = self.href = ""

    def handle_starttag(self, tag, attrs):
        if self.skip:
            return
        if tag in ("script", "style", "noscript", "template", "svg", "textarea"):
            self.skip = tag
        elif tag == "a":
            self.href, self.words = "", []
            a = dict(reversed(attrs))
            if not {"nofollow", "ugc", "sponsored"}.intersection((a.get("rel") or "").lower().split()):
                href = a.get("href") or ""
                if href.startswith("//"):
                    href = "https:" + href
                if not download.address_problem(href):
                    self.href = href

    def handle_data(self, data):
        if self.href and not self.skip:
            self.words.append(data)

    def handle_endtag(self, tag):
        if self.skip:
            if tag == self.skip:
                self.skip = ""
        elif tag == "a" and self.href:
            self.links.append((self.href, " ".join(self.words)))
            self.href = ""


def _page_links(url, folder):
    try:
        got = download.read(url, folder, limit=5_000_000, seconds=15)
        if _host(got.url) != _host(url) or download.address_problem(got.url):
            return []
        parser = _Links()
        parser.feed(got.path.read_text(encoding="utf-8", errors="replace"))
        parser.close()
        # Search results can echo whatever website the caller put in the address.
        address = unquote(url + " " + got.url).lower()
        return [(link, label) for link, label in parser.links if _host(link) not in address]
    except (download.DownloadError, AssertionError, ValueError):
        return []


def _same_folder(link, url):
    """Many towns share a file server. A partial folder name or a different query proves nothing."""
    there, here = urlsplit(link), urlsplit(url)
    if there.path == here.path:
        return there.query == here.query
    first, slash, _ = here.path.lstrip("/").partition("/")
    return bool(first and slash and there.path.startswith("/" + first + "/"))


def _linked(s, docs, folder, evidence):
    """A state or county can name the town's site. The town itself can point to a folder of files."""
    place = registry.place(s.place) if s.place else None
    hosts, read, named = _hosts_of(place), {}, {}
    publisher = _host(s.meta.get("url") or "")
    for name, doc in docs.items():
        host = _host(doc["url"])
        if _is_official(host, hosts) and _is_official(publisher, hosts):
            continue
        for page in filter(None, (doc.get("official_url"), s.meta.get("url"), place.website if place else "")):
            page = re.sub(r"^http:", "https:", page)
            if download.address_problem(page):
                continue
            site = _host(page)
            owner = next((owner for h, owner in hosts.items() if site == h or site.endswith("." + h)), None)
            if not owner or _is_shared(site) or owner != place.id and not site.endswith(".gov"):
                continue
            if page not in read:
                read[page] = _page_links(page, folder)
            for link, label in read[page]:
                to = _host(link)
                if to not in (host, publisher) or _lookalike(to, hosts) or _someone_elses(to, place, hosts):
                    continue
                if owner != place.id:
                    if not _is_shared(to) and registry.link_names(label, place):
                        named[to] = site
                elif to == host and name not in evidence["linked"] and _same_folder(link, doc["url"]):
                    evidence["documents"][name] += f" {site} links to {host}{urlsplit(link).path}."
                    evidence["linked"].append(name)
    for name, doc in docs.items():
        host = _host(doc["url"])
        if host in named and name not in evidence["linked"]:
            evidence["documents"][name] += f" {named[host]} links to {host} as the website of {place.name}."
            evidence["linked"].append(name)
    evidence["publisher_linked"] = publisher in named


# What a person doesn't have to look at any more

def settle(result, evidence):
    """A doubt that the official documents have answered is only worth knowing."""
    printed = {line for n, w in enumerate(result.wants) if w.kind == "check" and w.matches and evidence["lines"].get(n) for *_, line in w.parts}
    whole = 0 < result.figures == evidence["replayed"]
    unread = {w.doc for n, w in enumerate(result.wants) if not evidence["lines"].get(n)}
    for f in result.looks:
        if (f.rule == "jump" and (whole or f.rows and printed.issuperset(f.rows))
                or f.rule == "host" and f.doc in evidence["linked"]
                or f.rule == "online-live" and f.says.partition(":")[0] not in unread and result.wants):
            f.rule = "settled"


# What the report shows later

def before_send(result, preview):
    """Keep a file by its fingerprint. Check a web page again, even after a successful check here."""
    s = result.source
    docs = s.proof.get("documents") or []
    if all((path := source.kept_document(d)) and path.is_file() and documents.kind(path) != "html" for d in docs):
        return kept(result) or check(result)
    seen = check(result)
    if not preview or result.fixes or not seen.get("changing"):
        return seen
    # Never rewrite a page's proof if a cited name or number went missing.
    changed = set(seen["changing"])
    for n, want in enumerate(result.wants):
        if not seen["lines"].get(n):
            changed.discard(want.doc)
    for entry in s.entries:
        if entry["id"] in seen.get("not_opened", {}) or any(f.line == entry.line and f.file == entry.file and
                f.rule in ("online-entry", "online-unread", "online-beside-left") for f in result.looks):
            changed.discard(entry["doc"])
    if not changed:
        return seen
    path = s.folder / "proof.json"
    # Only the local preview changes the contributor's file. Don't lose an edit made while the page opened.
    data = json.loads(path.read_text(encoding="utf-8"))
    if data != s.proof:
        raise source.SourceError(path, None, "The proof changed while checking the page. Run send again.")
    for doc in data["documents"]:
        if doc["id"] in changed:
            doc.pop("sha256")
            doc["changes"] = doc.get("changes") or CHANGING
    with tempfile.TemporaryDirectory(dir=s.folder) as folder:
        fresh = Path(folder) / path.name
        fresh.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(fresh, path)
    s.proof = data
    _keep(result, seen)
    print("Removed the fingerprint for " + ", ".join(sorted(changed)) + ' and recorded why in "changes".')
    return seen


def _mark(folder):
    """Exactly this record: its words, numbers and proof. Only the name of who added it can change without a new read."""
    digest = hashlib.sha256(b"20" + source.source_id(folder).encode())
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
    if "offices_verified" in seen:
        result.findings[:] = [f for f in result.findings if f.rule != "office-proof"]
    seen["lines"] = {int(k): v for k, v in seen["lines"].items()}
    result.findings += [Finding(**f) for f in seen.pop("findings")]
    result.findings.sort(key=lambda f: f.level != "fix")
    settle(result, seen)
    return seen
