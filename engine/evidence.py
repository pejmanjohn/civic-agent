"""Where a neighbor can check an answer. Only a document opened by the check can supply a link."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date
from urllib.parse import quote

from engine import entries, proof


def spot(doc, item, opened, text=""):
    kind = opened.get(doc)
    if not kind:
        return "", ""
    page = item.get("page")
    if page and kind == "pdf":
        return f"Page {page}", f"#page={page}"
    if item.get("cell"):
        return proof.spot(item), "#" + quote(f"{item.get('sheet', '')}!{item['cell']}", safe="!")
    if kind == "html" and text:
        return text, "#:~:text=" + quote(text, safe="").replace("-", "%2D")
    return (proof.spot(item) if item.get("row") else doc), ""


def summary(result, evidence):
    s = result.source
    opened = (evidence or {}).get("opened_docs", {})
    groups, by_key = defaultdict(list), {}
    for i, want in enumerate(result.wants):
        if len(want.parts) != 1 or not want.matches or not (evidence or {}).get("lines", {}).get(i):
            continue
        _, place, category, *_ = want.parts[0]
        key = place, want.measure, category, want.period
        label, fragment = spot(want.doc, want.spot, opened, want.spot.get("near"))
        if label and key not in by_key:
            printed = want.printed
            ours = proof.money(want.found, s.measures[want.measure].get("unit", ""))
            sample = f"{category or want.measure} {want.period}, {ours} (printed {printed})"
            by_key[key] = (want.doc, label, fragment)
            groups[by_key[key]].append(sample)
    rosters, seats = {}, set()
    for e in s.entries:
        doc = e["doc"]
        official = e["record"] == "officials"
        label, fragment = spot(doc, {"page": entries.page(e["where"])}, opened, e["text"] if official else e["title"])
        if not label:
            continue
        if official:
            if opened[doc] == "html":
                fragment = rosters.setdefault(doc, fragment)
                label = "Council page" if "council" in e["title"].lower() else "Roster"
            month = lambda t: date.fromisoformat(t[:10]).strftime("%B %Y") if re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", t) else t
            term = " to ".join(month(t) for t in (e["date"], e["until"]) if t)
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
        doc, label, fragment = by_key.get(key, ("", "", ""))
        if "measure" in case and case.get("answer"):
            said = case["ask"] + " " + proof.money(case["answer"], s.measures.get(case["measure"], {}).get("unit", ""))
        if (doc, label, fragment) in seats:
            if (doc, label, fragment) in linked:
                doc, label, fragment = "", "", ""
            else:
                linked.add((doc, label, fragment))
        answers.append([said, doc, label, fragment])
    for (doc, label, fragment), rows in groups.items():
        if (doc, label, fragment) in seats:
            for row in rows:
                places.append([row, doc, label, fragment] if (doc, label, fragment) not in linked else [row, "", "", ""])
                linked.add((doc, label, fragment))
            continue
        count = f"{len(rows)} {'items' if s.entries else 'figures'}. " if len(rows) > 1 else ""
        places.append([count + rows[0], doc, label, fragment])
    missing = [f"{p} {m} {c} {year}" for p, m, c, _, year in result.values if (p, m, c, year) not in by_key]
    if result.figures and not missing and result.values:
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
    return answers, places + (evidence or {}).get("covers", [])


def address(url, fragment):
    base = url.partition("#")[0]
    if re.fullmatch(r"https?://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(/[A-Za-z0-9._~/%+=&?-]*)?", base) and re.fullmatch(r"(?:#[A-Za-z0-9._~/%+:!=?-]+)?", fragment):
        return base + fragment
    return ""
