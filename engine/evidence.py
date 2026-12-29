"""Where a neighbor can check an answer. Only a document opened by the check can supply a link."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date
from urllib.parse import quote

from engine import entries, proof, registry


def profiles(path, people):
    """A collapsed directory may link each name to a panel containing the term."""
    with path.open("rb") as stream:
        html = stream.read(4_000_000).decode("utf-8", "replace")
    panels = set(re.findall(r"""\bid=["']([a-zA-Z][a-zA-Z0-9_-]{0,120})["']""", html))
    tabs = re.findall(r"""<a\b[^>]{0,800}\bhref=["']#([a-zA-Z][a-zA-Z0-9_-]{0,120})["'][^>]{0,800}>(.{1,600}?)</a>""", html, re.I | re.S)
    links = [(id, " ".join(re.sub("<[^>]+>", "", label).lower().split())) for id, label in tabs if id in panels]
    return {e["id"]: "#" + panel for e in people for panel, label in links if e["text"] and e["text"].lower() in label}


def sample_place(place):
    p = registry.place(place) if place and place != "*" else None
    return p.name if p else place


def spot(doc, item, opened, text=""):
    kind = opened.get(doc)
    if not kind:
        return "", ""
    page = item.get("page")
    if page and kind == "pdf":
        return f"Page {page}", f"#page={page}"
    if kind == "html" and (text or item.get("row")):
        text = str(text or item["row"])
        return text, "#:~:text=" + quote(text, safe="").replace("-", "%2D")
    if item.get("cell") or item.get("row"):
        return proof.spot({k: v for k, v in item.items() if k != "near"}), ""
    return doc, ""


def figure_key(want):
    if want.kind == "total":
        return want.place, want.measure, "" if want.category == "*" else want.category, want.period
    return want.place, want.measure, want.category, want.period


def unchanged_figure(want, unchanged):
    return figure_key(want) in unchanged or (bool(want.parts) and all(
        (p, want.measure, c, want.period) in unchanged for _, p, c, _ in want.parts))


def summary(result, evidence, unchanged=()):
    s = result.source
    evidence = evidence or {}
    opened = evidence.get("opened_docs", {})
    groups, by_key, printed = defaultdict(list), {}, {}
    for i, want in enumerate(result.wants):
        key = figure_key(want)
        if unchanged_figure(want, unchanged) or not want.parts or not want.matches or not evidence.get("lines", {}).get(i):
            continue
        place, measure, category, period = key
        label, fragment = spot(want.doc, want.spot, opened, want.spot.get("near"))
        if label and key not in by_key:
            value = evidence.get("printed", {}).get(str(i), want.printed)
            ours = proof.money(want.found, s.measures[measure].get("unit", ""))
            who = sample_place(place) if place != "*" else "All places"
            sample = f"{who}, {period}, {category or want.says or measure}, {ours} (printed {value})"
            if not fragment and (want.spot.get("cell") or want.spot.get("row")):
                printed[key] = f" (printed {value}, {label})"
                sample += f", {label}"
                label = "Download " + want.doc
            by_key[key] = want.doc, label, fragment
            groups[by_key[key]].append(sample)
    seats = set()
    unmatched = set((evidence or {}).get("unmatched", []))
    first, missing_people = [], defaultdict(list)
    for e in s.entries:
        if reason := evidence.get("not_opened", {}).get(e["id"]):
            missing_people[e["doc"], reason].append(e["text"])
            continue
        if e["id"] in unchanged and e["id"] not in unmatched:
            continue
        doc = e["doc"]
        official = e["record"] == "officials"
        label, fragment = spot(doc, {"page": entries.page(e["where"])}, opened, entries.roster_name(e["text"]) if official else e["title"])
        if not label:
            continue
        if official:
            if opened[doc] == "html":
                fragment = evidence.get("profiles", {}).get(e["id"], fragment)
                label = "Profile" if not fragment.startswith("#:~:") else "Roster"
            month = lambda t: date.fromisoformat(t[:10]).strftime("%B %Y") if re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", t) else t
            end = e["until"]
            if entries.TERM_MONTH.fullmatch(end):
                term = (month(e["date"]) + " " if e["date"] else "") + "until " + entries.term_end(end)
            else:
                term = " to ".join(month(t) for t in (e["date"], end) if t)
            if e["id"] in unmatched:
                first.append(["Not matched by the program. " + ", ".join(filter(None, (e["title"], e["text"], term))), doc, label, fragment])
                continue
            places_key = doc, label, fragment
            seats.add(places_key)
            groups[places_key].append(", ".join(filter(None, (e["title"].removeprefix("City Council, "), e["text"], term))))
            by_key[e["id"]] = places_key
        else:
            by_key[e["id"]] = doc, label, fragment
            groups[by_key[e["id"]]].append(e["title"])
    answers, places, linked = [], [], set()
    for case, said in zip(s.proof.get("examples") or [], result.answers):
        key = case.get("entry") or (case.get("place") or s.place, case.get("measure"), case.get("category") or "", case.get("period"))
        if key in unchanged:
            continue
        doc, label, fragment = by_key.get(key, ("", "", ""))
        if case.get("field") == "until" and case.get("answer"):
            said = case["ask"] + " " + entries.term_end(case["answer"])
        if "measure" in case and case.get("answer"):
            said = case["ask"] + " " + proof.money(case["answer"], s.measures.get(case["measure"], {}).get("unit", ""))
        said += printed.get(key, "")
        if (doc, label, fragment) in seats or key in printed:
            if (doc, label, fragment) in linked:
                doc, label, fragment = "", "", ""
            else:
                linked.add((doc, label, fragment))
        answers.append([said, doc, label, fragment])
    for (doc, label, fragment), rows in groups.items():
        if (doc, label, fragment) in seats or label.startswith("Download "):
            for row in rows:
                places.append([row, doc, label, fragment] if (doc, label, fragment) not in linked else [row, "", "", ""])
                linked.add((doc, label, fragment))
            continue
        count = f"{len(rows)} {'items' if s.entries else 'figures'}. " if len(rows) > 1 else ""
        places.append([count + rows[0], doc, label, fragment])
    missing = [f"{p} {m} {c} {year}" for p, m, c, _, year in result.values if (p, m, c, year) not in by_key and (p, m, c, year) not in unchanged]
    if result.figures and not missing and result.values and not unchanged:
        places.insert(0, [f"{result.figures} of {result.figures} figures found here.", "", "", ""])
    if missing:
        places.insert(0, [f"{len(missing)} without an exact spot. For example {missing[0]}.", "", "", ""])
        more = ""
        for name in missing[1:]:
            if len(more) + len(name) > 480:
                if more:
                    places.append(["No exact spot. " + more, "", "", ""])
                more = ""
            more = ", ".join(filter(None, (more, name)))
        if more:
            places.append(["No exact spot. " + more, "", "", ""])
    unopened = []
    for (doc, reason), names in missing_people.items():
        head = f"Not opened. {doc}: {reason[:160]} "
        line = head
        for name in names:
            if len(line) + len(name) > 590 and line != head:
                unopened.append([line, "", "", ""])
                line = head
            line += (", " if line != head else "") + name
        unopened.append([line, "", "", ""])
    return answers, unopened + first + places + evidence.get("covers", [])


def address(url, fragment):
    base = url.partition("#")[0]
    if re.fullmatch(r"https?://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(/[A-Za-z0-9._~/%+=&?-]*)?", base) and re.fullmatch(r"(?:#[A-Za-z0-9._~/%+:!=?-]+)?", fragment):
        return base + fragment
    return ""
