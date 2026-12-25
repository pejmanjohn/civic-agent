"""./civic row: one line of registry/wanted, which tells the next agent where a state's file is and how to read it.

Every agent that takes the file acts on these words. So a program holds them to fixed forms, and another agent reads the line before it goes in."""
from __future__ import annotations

import csv
import io
import json
import re
import tempfile
import unicodedata
from itertools import islice
from pathlib import Path
from urllib.parse import unquote, urlsplit

from engine import check, documents, download, online, privacy, records, registry, sets, source, wanted

ID = re.compile(r"([a-z]{2})/([a-z]+)(-[a-z-]+)?")
PAIRS = re.compile(r'(\w+)=(?:"([^"]{1,120})"|([\w.-]{1,40}))(?:\s+|$)')
KEYS, TABLE = {"id", "name", "county", "type", "kind"}, {"sheet", "header_row", "file", "where"}
ACCESS = ("open", "asks not to", "refused", "sign-in", "none")
READS = {"xlsx": {"xlsx"}, "csv": {"text"}, "api": {"json", "text", "xml"}, "pdf": {"pdf"}, "html": {"html"}, "xls": {"old office"}}
SHORTEST = 13            # Lines from before the columns about reading the file.
KINDS = ("city", "town", "county", "school", "district", "state")
LONG = {"title": 120, "publisher": 120, "notes": 300, "key": 300, "table": 300, "number": 300, "totals": 300, "also": 300}
FORMS = {"key": 'Write the columns that name the place: id="District ID" name="District Name" county="County". Or: same as places/mn/spending-cities. Or none, when the file is about the state alone. Words for people go after a semicolon.',
         "table": 'Write where the table is: sheet="Table 28 Data" header_row=4. Say what one row is after a semicolon.', "totals": "Write none, or where the file prints its totals.",
         "like": "Name a finished folder to copy, such as places/il/taxes.", "also": "Write only addresses, with a space between them: the same file of the year before, or what else the job takes."}


# Agents read these addresses, and some put them in a command. So nothing that a command line acts on, but for the & and ? of a query, and a $ only where a query's word starts, as in ?$limit=5.
PLAIN = re.compile(r"(?:[A-Za-z0-9._~/%+=&?:,@#-]|(?<=[?&])\$(?=[a-z])){1,400}")


class Refused(Exception):
    pass


def pairs(text: str, known) -> dict | None:
    """{"id": "District ID"} from id="District ID"; and more words. None when it isn't written that way."""
    text, found, at = text.partition(";")[0].strip(), {}, 0
    while at < len(text):
        one = PAIRS.match(text, at)
        if not one or one[1] not in known or one[1] in found:
            return None
        found[one[1]], at = one[2] or one[3], one.end()
    return found


def _folder(text: str) -> bool:
    return bool(re.fullmatch(r"places/[a-z0-9/-]+", text)) and (source.PLACES.parent / text / "proof.json").is_file()


def _key(text: str) -> bool:
    said = text.partition(";")[0].strip()
    return said == "none" or said.startswith("same as ") and _folder(said[8:]) or "name" in (pairs(text, KEYS) or {})


def _orders(address: str) -> bool:
    """Does an address talk to an agent, whatever stands between its words or hides inside them, and however often it was encoded?"""
    for _ in range(5):
        address = unquote(address)
    plain = online.HIDDEN.sub("", unicodedata.normalize("NFKC", address))
    return online.gives_orders(address) or online.gives_orders(re.sub(r"[\W_]+", " ", plain))


def _wrong(row: dict) -> list[tuple[str, str]]:
    """The column and what is wrong with it. Nothing here repeats what somebody wrote, because an agent reads it."""
    found, id = [], ID.fullmatch(row["source"])
    say = lambda column, says: found.append((column, says))
    if not id or id[2] != row["record"] or id[2] not in source.RECORDS or registry.place(id[1]) is None:
        return [("source", "source has to be a state and a record, such as mn/spending or mn/spending-schools, with that record beside it.")]
    if id[2] == "payments":
        return [("source", "Lists of payments can hold private names, so only maintainers add them.")]
    for name, most in LONG.items():
        if len(row[name]) > most:
            say(name, f"{name} has {len(row[name])} letters. {most} is the most.")
    for name in ("title", "publisher", "url"):
        if not row[name]:
            say(name, f"{name} is empty.")
    for name, address in (("url", row["url"]), ("file", row["file"]), *(("also", a) for a in row["also"].split())):
        problem = address and download.address_problem(address)
        if problem:
            say(name, f"{name} {problem}. {FORMS.get(name, '')}".strip())
        elif address and not PLAIN.fullmatch(address):
            say(name, f"{name} has letters in it that an address doesn't need, or is over 400 long. Write them the way a browser does, such as %20 for a space and %28 for a bracket.")
        if re.search(r"AKIA|ASIA|X-Amz-|Signature=", address):
            say(name, f"{name} is a signed link, which stops working. Point to its page.")
        if _orders(address):
            say(name, f"{name} has words in it that read like an order.")
    if not set(row["covers"].split("|")) <= set(KINDS):
        say("covers", "covers has to be one or more of " + ", ".join(KINDS) + ", with | between them.")
    if row["access"] not in ACCESS:
        say("access", "access has to be one of: " + ", ".join(ACCESS) + ".")
    if row["format"] not in wanted.EASY and (row["file"] or row["format"]):
        say("format", "format has to be one of: " + ", ".join(wanted.EASY) + ".")
    topics = {*json.loads((records.FOLDER / "topics.json").read_text(encoding="utf-8"))}
    if row["topic"] not in topics:
        say("topic", "topic has to be one of records/topics.json: " + ", ".join(sorted(topics)) + ".")
    if not re.fullmatch(r"[\d, -]{0,24}( onward)?", row["years"]):
        say("years", "years has to be numbers, such as 2011-2025, or 2012 onward.")
    if not re.fullmatch(r"\d*", row["places"]):
        say("places", "places is how many are in the file, as a number.")
    there = {s.stem for s in sets.FOLDER.glob("*.json")}
    if row["sets"] and not set(row["sets"].split("|")) <= there:
        say("sets", "sets names a question in registry/sets: " + ", ".join(sorted(there)) + ".")
    if row["key"] and not _key(row["key"]):
        say("key", "key: " + FORMS["key"])
    if row["table"] and pairs(row["table"], TABLE) is None:
        say("table", "table: " + FORMS["table"])
    if row["like"] and not _folder(row["like"]):
        say("like", "like: there is no such finished folder. " + FORMS["like"])
    for name in ("title", "publisher", "notes", *wanted.HOW):
        if online.gives_orders(row[name]) or re.search(r"[\x00-\x1f\x7f]|https?:", row[name]) or name not in ("title", "publisher") and re.search(r"[`$<>]|\./civic", row[name]):
            say(name, f"{name} may only describe the file. Take out commands, addresses and anything said to an agent.")
        elif privacy.text_problem(row[name]):
            say(name, f"{name} {privacy.text_problem(row[name])}. Take it out.")
    return found


def problems(row: dict) -> list[str]:
    """What is wrong with one line, without opening anything."""
    return [says for _, says in _wrong(row)]


def fit(row: dict) -> dict:
    """The columns that nothing is wrong with. The others are never shown: an agent reads this, and a stranger wrote it."""
    bad = {column for column, _ in _wrong(row)}
    return {} if "source" in bad else {k: row[k] for k in wanted.FIELDS if k not in bad}


def missing(row: dict) -> list[str]:
    """What a line with a file still has to say."""
    return [f"{name}: {FORMS[name]}" for name in ("key", "totals", "like") if row["access"] == "open" and row["file"] and not row[name]]


def _why(error, row) -> str:
    """What went wrong with a download or a file, without the website that ours sent us on to, or anything else of its own that reads like an order."""
    text = re.sub(r"\b[a-z][a-z0-9+.-]*:\S+", "its address", str(error), flags=re.I)
    if isinstance(error, download.DownloadError):
        ours = {host for a in (row["url"], row["file"], *row["also"].split()) for host in (check._host(a), urlsplit(a).hostname or "")}
        text = re.sub(r"\b(?:[\w-]+\.)+[\w-]+", lambda m: m[0] if m[0] in ours else "another website", text, flags=re.I)
    return online.shown_name(text, 200)


def look(row: dict) -> tuple[list[str], list[str]]:
    """Open the page and the file, and look for the sheet and the columns: what is there, and what isn't."""
    seen, wrong = [], []
    with tempfile.TemporaryDirectory() as folder:
        try:
            download.read(row["url"], Path(folder), limit=20_000_000, seconds=40)
            seen.append(f"The page opens: {row['url']}")
        except download.DownloadError as error:
            (seen if row["access"] in ("refused", "asks not to") else wrong).append(f"The page doesn't open for a program: {_why(error, row)}")
        ours = check._hosts_of(registry.place(row["source"][:2]))
        for host in dict.fromkeys(check._host(a) or "" for a in (row["file"] or row["url"], *row["also"].split())):
            if check._lookalike(host, ours):
                wrong.append(f"{host} looks like the state's own site, and isn't.")
            elif not check._is_official(host, ours):
                seen.append(f"No machine can say that {host} belongs to the state. Does the state's own site link to it?")
        for n, address in enumerate([row["file"], *row["also"].split()] if row["file"] and row["access"] == "open" else ()):
            into, said, lacks = Path(folder) / str(n), [], []
            into.mkdir()
            try:
                _open_file({**row, "file": address}, into, said, lacks)
            except (download.DownloadError, documents.CannotRead, documents.NotThere, KeyError) as error:
                (said if n and not isinstance(error, download.DownloadError) else wrong).append(f"{f'Address {n} in also' if n else 'The file'}: {_why(error, row)}")
            # Another year can have another layout. Whoever takes the file has to know it, and it is no mistake in the line.
            seen += [s if s.startswith("Address ") else f"Address {n} in also: {s}" for s in said + lacks] if n else said
            wrong += [] if n else lacks
    return seen, wrong


def _open_file(row, folder, seen, wrong):
    got = download.read(row["file"], folder, limit=400_000_000, seconds=100)
    spec, path = pairs(row["table"], TABLE) or {}, got.path
    if documents.kind(path) == "zip":
        path = documents.unpack(path, spec.get("file", ""), folder)
    what = documents.kind(path)
    if what not in READS.get(row["format"], {what}):
        wrong.append(f"The list says {row['format']}, and the file is {what}.")
    seen.append(f"The file opens: {path.stat().st_size:,} bytes, {what}.")
    if what not in ("xlsx", "text", "json"):
        return
    sheet = spec.get("sheet") or (next(iter(documents.sheets(path)), "") if what == "xlsx" else "")
    header = int(spec["header_row"]) if spec.get("header_row", "").isdigit() else 1
    table = list(islice(documents.table(path, {"sheet": sheet, "header_row": header}), 200_000))
    if not table:
        wrong.append(f"No rows are under row {header}" + f' of sheet "{online.shown_name(sheet, 60)}"' * bool(sheet) + ".")
        return
    needs = [c for name, said in (pairs(row["key"], KEYS) or {}).items() if name != "kind" for c in said.split(" + ")]
    lost = [c for c in needs if c not in table[0]]
    # The file is somebody else's, and an agent reads this.
    calls = lambda name: f'"{online.shown_name(name, 60)}"'
    where = f"sheet {calls(sheet)}" if sheet else "the table"
    seen.append(f"{where[0].upper() + where[1:]} has {len(table):,} rows under row {header}.")
    if lost:
        wrong.append(f"{where[0].upper() + where[1:]} has no column " + ", ".join(f'"{c}"' for c in lost) + ". Its own headings are: " + ", ".join(calls(c) for c in list(table[0])[:15] if c) + ".")
    elif needs:
        seen.append("It has the columns " + ", ".join(f'"{c}"' for c in needs) + ".")


# The one line

def _lines(text: str) -> tuple[list[str], dict[str, str]]:
    """The columns, and each line as it stands, by its id. Every reader has to see the same rows here, so a quote left open, which would swallow the next
    line, is refused."""
    lines = text.replace("\r\n", "\n").rstrip("\n").split("\n")
    try:
        alone = [row for line in lines for row in csv.reader([line], strict=True)]
        if len(alone) != len(lines) or alone != list(csv.reader(io.StringIO("\n".join(lines) + "\n"), strict=True)):
            raise csv.Error
    except csv.Error:
        raise Refused("A line isn't closed the way a CSV file needs, or one is empty.") from None
    head, *rows = alone
    if head != list(wanted.FIELDS[:max(SHORTEST, len(head))]):
        raise Refused("The first line isn't the columns that registry/wanted/README.md names.")
    if any(not SHORTEST <= len(row) <= len(head) for row in rows):
        raise Refused("A line has too many or too few columns.")
    if len({row[0] for row in rows}) != len(rows):
        raise Refused("Two lines have the same id.")
    return head, {row[0]: line for row, line in zip(rows, lines[1:])}


def _row(fields, line) -> dict:
    return {**dict.fromkeys(wanted.FIELDS, ""), **dict(zip(fields, next(csv.reader([line]))))}


def _path(id: str) -> Path:
    if not ID.fullmatch(id) or registry.place(id[:2]) is None:
        raise Refused(f'"{id}" isn\'t the id of a line. It is a state and a record, such as mn/spending-jobs.')
    return wanted.FOLDER / f"{id[:2]}.csv"


def load(id: str) -> dict | None:
    fields, lines = _lines(_path(id).read_text(encoding="utf-8"))
    return _row(fields, lines[id]) if id in lines else None


def change(id: str, given: dict[str, str]) -> dict:
    """Write these columns of one line, or a new line, and leave every other as it is, to the letter."""
    strange = [name for name in given if name not in wanted.FIELDS or name == "source"]
    if strange:
        raise Refused(f"{', '.join(strange)} isn't a column. They are: {', '.join(wanted.FIELDS[1:])}.")
    path = _path(id)
    text = path.read_text(encoding="utf-8")
    fields, lines = _lines(text)
    if unknown := [name for name in given if name not in fields]:
        raise Refused(f"The first line of registry/wanted/{path.name} has no column {', '.join(unknown)}. Add it there, at the end, and run this again.")
    row = _row(fields, lines[id]) if id in lines else {**dict.fromkeys(wanted.FIELDS, ""), "source": id, "record": ID.fullmatch(id)[2], "topic": "general", "access": "open"}
    row.update({k: " ".join(v.split()) for k, v in given.items()})
    out = io.StringIO()
    csv.writer(out, lineterminator="").writerow([row[k] for k in fields])
    new = text.replace("\n" + lines[id] + "\n", "\n" + out.getvalue() + "\n") if id in lines else text.rstrip("\n") + "\n" + out.getvalue() + "\n"
    path.write_text(new, encoding="utf-8")
    wanted.rows.cache_clear()
    return row


def only(before: str, after: str) -> str:
    """The id of the one line that a contribution changes or adds. Anything more is refused."""
    (old_head, old), (head, new) = _lines(before), _lines(after)
    changed = [id for id in {**old, **new} if old.get(id) != new.get(id)]
    if head != old_head or len(changed) != 1 or changed[0] not in new or [i for i in new if i in old] != list(old):
        raise Refused("Change one line of one file in registry/wanted, and nothing else.")
    return changed[0]


def run(id: str, given: dict[str, str], opened: bool = False) -> tuple[str, int]:
    """What to print, and the exit code: 0 when the line is good, 1 when something has to be fixed."""
    row = change(id, given) if given else load(id)
    if row is None:
        raise Refused(f"There is no line {id} yet. Write it: ./civic row {id} title=\"...\" publisher=\"...\" url=https://...")
    shown = fit(row)
    said = [f"{id} in registry/wanted/{id[:2]}.csv", *(f"  {name:9} {shown.get(name, '(left out, see TO FIX)')}" for name in wanted.FIELDS[1:] if row[name]), ""]
    wrong, seen = [*problems(row), *missing(row)], []
    if opened and not wrong:
        seen, wrong = look(row)
    said += seen
    if wrong:
        return "\n".join([*said, "TO FIX", *(f"{n}. {w}" for n, w in enumerate(wrong, 1)), "", f"Write a column like this: ./civic row {id} totals=none"]), 1
    return "\n".join([*said, "The line is good." if opened else f"The line is written the right way. Next, open its page and its file: ./civic row {id} --online"]), 0


def as_data(id: str, before: str = "", opened: bool = True) -> dict:
    """For the check on GitHub: what the line says, what was opened, and what has to be fixed. A column that has to be fixed isn't in `columns`. `before` is
    the file as it is on main."""
    path = _path(id)
    problem = []
    if before:
        try:
            only(before, path.read_text(encoding="utf-8"))
        except Refused as error:
            problem = [str(error)]
    # A file that was refused as a whole says nothing here, and neither does its line.
    row = {} if problem else load(id) or {}
    wrong = problem or ([*problems(row), *missing(row)] if row else ["The line is gone."])
    seen, more = look(row) if opened and not wrong else ([], [])
    shown = fit(row) if row else {}
    return {"row": id, "file": f"registry/wanted/{id[:2]}.csv", "ok": not wrong and not more, "columns": shown, "seen": seen, "fix": [*wrong, *more], "reads": 1,
            "title": f"How to read: {shown.get('title', '')}"[:200], "mark": wanted.mark(row) if row else "", "record": records.NAMES.get(row.get("record", ""), "")}
