"""Start a source folder with the questions to answer."""
from __future__ import annotations

import csv
import json
import re
from datetime import date

from engine import check, council, councils, next as hand, records, registry, show, source

ASKS = {
    "title": "? What would a neighbor call this? Such as \"{name}'s {record}\"",
    "publisher": "? Who published it?",
    "url": "? The official page, starting with https://",
    "covers": "? What is in it, and for which years? One or two short sentences.",
    "leaves_out": "? What might a neighbor expect and not find here? ./civic words counts who is missing",
}


MEASURE = {
    "label": "? What is the number, in a few plain words? Rename name_it too, such as rate",
    "unit": "? One of: " + ", ".join(sorted(records.UNITS)),
    "basis": "? One of: " + ", ".join(records.BASES),
    "definition": "? What is counted, and what isn't?",
}


HEADLINE = {
    "asks": "? What is the one question a neighbor would ask of this? It opens the place's page. Or take headline out",
    "answers": "? The answer, in 25 words or fewer, with numbers from this folder",
}


class Refused(Exception):
    pass


def make(name: str, numbers: bool = False, entries: bool = False) -> list[str]:
    """Create the folder, or add what is missing to one that is there. Returns what to say."""
    name = re.sub(r"^places/|/$", "", name.strip())
    place_id, _, last = name.rpartition("/")
    place = registry.place(place_id) if place_id else None
    match = source.SOURCE_NAME.fullmatch(last)
    if not match:
        near = ", ".join(source.RECORDS)
        raise Refused(f'End the address with a record, such as {name}/budget. The records are: {near}.' if registry.place(name) else
                      f'"{last}" isn\'t a record. Use one of: {near}.')
    if re.search(r"\d{2,4}$", last):
        raise Refused("Leave the year out of the name. Next year's numbers go in the same folder.")
    if place is None:
        near = registry.find(place_id, 3)
        raise Refused(f'"{place_id}" isn\'t an address we know.' + (" Did you mean " + " or ".join(p.id for p in near) + "?" if near else ""))
    record, folder = match[1], source.PLACES / name
    beside = [p.name for p in folder.parent.glob(record + "*") if p != folder and (p / "source.json").is_file()] if folder.parent.is_dir() else []
    if last != record and not beside and place.kind not in ("state", "country") and record != "about":
        raise Refused(f"This would be the first {record} source for {place.name}. Next: ./civic new {place_id}/{record}")
    if last == record and not folder.exists() and councils.fills(place_id, record):
        return _by_program(place, record)
    made = []
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "source.json"
    kind = records.load(record)
    if not path.is_file():
        meta = {k: v.format(name=place.name, record=records.NAMES[record].lower()) for k, v in ASKS.items()}
        site = f" {place.name}'s website is {place.website}" + (", and no program could tell that it is theirs. Look first" if place.id in registry.unsure() else "") if registry.own_site(place) else ""
        meta["url"] += site
        meta = {**{k: meta[k] for k in ("title", "publisher", "url")}, "records": [record], "covers": meta["covers"],
                "leaves_out": meta["leaves_out"], "updates": "? How often does a new one come out? Such as every September",
                "retrieved": date.today().isoformat()}
        row = hand.row(name)
        if row.get("id"):
            meta["wanted"] = row["id"]            # So that nobody is handed the same file again, whatever this folder is called.
        if beside:
            meta["beside"] = f"? Why is this needed beside {place_id}/{beside[0]}? Or add to that folder instead."
        _write(path, meta)
        made.append("source.json")
    if numbers and any((folder / f).exists() for f in ("figures.csv.gz", "figures")):
        return [f"places/{name}/ is here already, with its figures. Nothing was changed.", "To bring it up to date: open the page behind its url, and add the newer year with its extract.py. Then: ./civic check " + name]
    if numbers or entries:
        meta = json.loads(path.read_text(encoding="utf-8"))
        if numbers and "measures" not in meta:
            meta["measures"] = {"name_it": {"record": record, **MEASURE}}
        if "headline" not in meta:
            meta["headline"] = dict(HEADLINE)
        _write(path, meta)
        for file, fields in (("figures.csv", source.FIGURE_FIELDS if numbers else ()), ("entries.csv", source.ENTRY_FIELDS if entries else ())):
            if fields and not (folder / file).exists():
                with (folder / file).open("w", encoding="utf-8", newline="") as stream:
                    csv.writer(stream, lineterminator="\n").writerow(fields)
                made.append(file)
        if not (folder / "proof.json").exists():
            _write(folder / "proof.json", _proof(numbers))
            made.append("proof.json")
    return _next(name, place, record, kind, made, numbers or entries)


def _by_program(place, record):
    """The city's own meeting system says it all. What is left is reading the words the way a neighbor would."""
    day = councils.update(place.id, date.today(), (record,))
    name = f"{place.id}/{record}"
    if day.stopped:
        raise Refused(f"A program reads this council's meeting system, and today it can't: {day.stopped}. Try again tomorrow, or take another record.")
    made = source.PLACES / name / "entries.csv"
    rows = council.load(made.parent, made.name, source.ENTRY_FIELDS) if made.is_file() else []
    if not rows:
        lacks = {"officials": "no list of its members", "meetings": "no meetings", "laws": "no votes"}[record]
        raise Refused(f"{_its(place.name)} own meeting system has {lacks} that a program can read right now. Nothing was made, and nobody did anything wrong. "
                      f'If you were handed this one: ./civic next --failed {name} "gone: {lacks} in its system"')
    said = [f"Made places/{name}/ from {_its(place.name)} own meeting system: {len(rows)} dated items. A program did it, and brings it up to date every day."]
    if record == "laws":
        split = [r for r in rows if re.search(r"\d+ to [1-9]|failed", r["text"], re.I)]
        named = [r for r in rows if r not in split and (len(r["title"]) > 120 or r["title"] in {says for _, says in council.CASES})]
        said += ["", "What is left for you: the titles. The program only shortens the city's own words. Open the link when one is unclear, and make it plainer in entries.csv.",
                 "Say what the city's title says and no more. Leave out private people's names. Where ours says \"A contract\" or \"A claim\", the city's title seemed to name a person.",
                 "Change only the title column, and only where a neighbor would misread it. The daily run keeps your titles. You need no other page of ours for this.",
                 "If a result itself is wrong, such as \"Put off\" for something that passed, don't send it and don't correct it by hand. Tell your person: our rule is wrong, for every city.",
                 "Don't open attachments or agenda files. The website that holds them tells programs to stay out.", "", "Split votes first:"]
        said += [f"  line {rows.index(r) + 2}: {r['title']}  {r['url']}" for r in (split + named)[:25]]
    else:
        meta = json.loads((made.parent / "source.json").read_text(encoding="utf-8"))
        agendas = meta["adapter"] == "agendacenter"         # There the words are short, and one of them can be that a meeting is off.
        said += [f"  {r['date']}  {r['title']}{': ' + r['text'] if record == 'officials' or agendas else ''}" for r in rows[:12]]
        if record == "meetings" and not any(r["status"] == "planned" for r in rows):
            said += ["", f"No meeting of {place.name} is on its calendar yet. The daily run adds one as soon as the city does. Tell them so." if not agendas
                     else f"No agenda for a coming meeting of {place.name} is out yet. The daily run adds one as soon as it is. Tell them so, and that nobody has looked at its calendar." if (meta.get("headline") or {}).get("answers", "").endswith(council.NOT_OUT)
                     else f"{place.name} put something out for a later day that may not be an agenda. So nothing here says if one is out. Tell them so."]
        if record == "officials":
            said += ["", f"Hold these names against the list on {_its(place.name)} own website, one by one. Around an election, a meeting system can leave out somebody who was elected again, or give a member an end that isn't one.",
                     f"If a name is missing, too many or out of date, don't send it and don't correct it by hand: ./civic next --failed {name} \"its system and its website name different people\""]
        else:
            said += ["", "Nothing here was typed by hand, so there is nothing to look up. To see the city's own page, open this one. If it turns you away, that is fine: go on.", f"  {rows[0]['url']}"]
    if record == "laws":
        return said + ["", f"If you changed a title, put it in the headline too: ./civic councils {place.id}", f"Next: ./civic check --online {name}", f"Then: {_send(name)}"]
    result = check.check(source.PLACES / name)
    if check.blind():
        return said + ["", *check.blind()]
    if result.fixes:
        return said + ["", *(f"  {f.says} {f.do}" for f in result.fixes[:5]), "", "A program made this, so the mistake is ours. Tell your person, and take another record."]
    more = next((r for r in councils.EASIEST if r != record and councils.fills(place.id, r) and not (source.PLACES / place.id / r).exists()), None)
    checked = "Checked: nothing to fix." if record == "meetings" else "The program's own check has nothing to fix. It can't know who was left out."
    return said + ["", checked, f"If they want to see it first: ./civic preview {place.id}", f"Then the last step: {_send(name)}", 'In place of "no", say who they work for if it is one of those three.',
                   *([f"Only if they ask for more: {'who is on the council' if more == 'officials' else 'how it voted'} can come the same way, with ./civic new {place.id}/{more}"] if more else [])]


def _its(name):
    return name + ("'" if name.endswith("s") else "'s")


def _send(name):
    return f'./civic send {name} --job "no"'


def keep_line(folder) -> None:
    """Agents often write source.json anew, and the file's line on the list gets lost. Then somebody else would be handed the same file."""
    path, line = folder / "source.json", hand.row(source.source_id(folder)).get("id")
    if path.is_symlink():
        return
    try:
        meta = json.loads(path.read_text(encoding="utf-8")) if line else {}
    except (OSError, ValueError):
        return            # The check says what is wrong with it.
    if isinstance(meta, dict) and meta and "wanted" not in meta:
        _write(path, {**meta, "wanted": line})


def _proof(numbers):
    given = {"documents": [{"id": "book-2027", "url": "? The address of the file itself", "sha256": "? Run: ./civic fingerprint <the file you saved>"}]}
    return {**given, "totals": [], "checks": []} if numbers else given


def _write(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _next(name, place, record, kind, made, more):
    said = [f"Made places/{name}/ with {', '.join(made)}." if made else f"places/{name}/ is already there, and nothing was missing."]
    row = hand.row(name)
    said += hand.row_says(name, row) if row and more else []
    if kind.get("where_to_look") and not more:
        said += ["", f"Where to look: {kind['where_to_look']}", f"What misleads: {kind.get('misleads', '')}"]
        said += [f"  {l['name']}: {l['where_to_look']}" for l in kind.get("look_for", [])[:4] if not (show.college(place) and l["id"] == "graduation")]
    found = [l for l in show.leads(place, [record], 3)]
    if found and not more:
        said += ["", "Found by machine, not checked yet:"] + [f"  {l['title'][:70]}  {l['url']}" for l in found]
    if more:
        shared = {k: m for k, m in records.shared().items() if k.startswith(record + "/") and not (show.college(place) and m.get("topic") == "schools")}
        if shared and (source.PLACES / name / "figures.csv").exists():
            said += ["", "Does your number mean exactly the same as one of these? Then say so with \"same_as\", and people can compare places. If not, leave it out:"]
            said += [f"  {k}: {m['label']}. {m['unit']}, {m['basis']}" for k, m in shared.items()]
        table = place.kind == "state" and (source.PLACES / name / "figures.csv").exists()
        if table:
            return [*said, "", "Next: docs/table.md has every step for a file about many places."]
        said += ["", "Next: fill in figures.csv or entries.csv, then proof.json. docs/format.md has every column."]
    else:
        said += ["", "Next: answer each question in source.json. That is enough for a link.",
                 f"For numbers:      ./civic new {name} --numbers", f"For dated items:  ./civic new {name} --entries",
                 f"If {place.name} doesn't do this job, add two fields to source.json that say who does, with a url that shows it:",
                 '  "none": "Riverton does not run a jail. The county does.",  "see": "<the county\'s address>"']
    return said + [f"Then: ./civic check {name}"]
