"""Start a source folder with the questions to answer."""
from __future__ import annotations

import csv
import json
import re
from datetime import date

from engine import records, registry, show, source

ASKS = {
    "title": "? What would a neighbor call this? Such as \"{name}'s {record}\"",
    "publisher": "? Who published it?",
    "url": "? The official page, starting with https://",
    "covers": "? What is in it, and for which years? One or two short sentences.",
    "leaves_out": "? What might a neighbor expect and not find here?",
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
        raise Refused(f'"{place_id}" isn\'t the address of a government.' + (" Did you mean " + " or ".join(p.id for p in near) + "?" if near else ""))
    record, folder = match[1], source.PLACES / name
    beside = [p.name for p in folder.parent.glob(record + "*") if p != folder and (p / "source.json").is_file()] if folder.parent.is_dir() else []
    if last != record and not beside and place.kind not in ("state", "country") and record != "about":
        raise Refused(f"This would be the first {record} source for {place.name}. Next: ./civic new {place_id}/{record}")
    made = []
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / "source.json"
    kind = records.load(record)
    if not path.is_file():
        meta = {k: v.format(name=place.name, record=records.NAMES[record].lower()) for k, v in ASKS.items()}
        site = f" {place.name}'s own site is {place.website}" if registry.own_site(place) else ""
        meta["url"] += site
        meta = {**{k: meta[k] for k in ("title", "publisher", "url")}, "records": [record], "covers": meta["covers"],
                "leaves_out": meta["leaves_out"], "updates": "? How often does a new one come out? Such as every September",
                "retrieved": date.today().isoformat()}
        if beside:
            meta["beside"] = f"? Why is this needed beside {place_id}/{beside[0]}? Or add to that folder instead."
        _write(path, meta)
        made.append("source.json")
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


def _proof(numbers):
    given = {"documents": [{"id": "book-2027", "url": "? The address of the file itself", "sha256": "? Run: ./civic fingerprint <the file you saved>"}]}
    return {**given, "totals": [], "checks": []} if numbers else given


def _write(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _next(name, place, record, kind, made, more):
    said = [f"Made places/{name}/ with {', '.join(made)}." if made else f"places/{name}/ is already there, and nothing was missing."]
    if kind.get("where_to_look") and not more:
        said += ["", f"Where to look: {kind['where_to_look']}", f"What misleads: {kind.get('misleads', '')}"]
        said += [f"  {l['name']}: {l['where_to_look']}" for l in kind.get("look_for", [])[:4] if not (show.college(place) and l["id"] == "graduation")]
    found = [l for l in show.leads(place, [record], 3)]
    if found and not more:
        said += ["", "Found by machine, not checked yet:"] + [f"  {l['title'][:70]}  {l['url']}" for l in found]
    if more:
        shared = {k: m for k, m in records.shared().items() if k.startswith(record + "/") and not (show.college(place) and m.get("topic") == "schools")}
        if shared and (source.PLACES / name / "figures.csv").exists():
            said += ["", "If a measure means exactly the same as one of these, add \"same_as\", so people can compare places. If not, leave it out:"]
            said += [f"  {k}: {m['label']}. {m['unit']}, {m['basis']}" for k, m in shared.items()]
        said += ["", "Next: fill in figures.csv or entries.csv, then proof.json. docs/format.md has every column."]
    else:
        said += ["", "Next: answer each question in source.json. That is enough for a link.",
                 f"For numbers:      ./civic new {name} --numbers", f"For dated items:  ./civic new {name} --entries",
                 f"If {place.name} doesn't do this job, add two fields to source.json that say who does, with a url that shows it:",
                 '  "none": "Riverton does not run a jail. The county does.",  "see": "<the county\'s address>"']
    return said + [f"Then: ./civic check {name}"]
