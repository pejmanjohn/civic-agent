"""What a reviewer reads: what no program can judge comes first."""
from __future__ import annotations

import textwrap

from engine import evidence as locations
from engine import check, compare, councils, entries, national, online, proof, records, registry, show, source


# Worth knowing, and no reason to doubt the work. Every other remark earns "look closely", and the contributor can answer it.
MILD = {"headline-none", "words", "zeros", "gap", "year-ends", "proof-doc", "proof-years", "settled", "online-replay-left", "online-replay-spelled", "online-words-unopened", "online-words-unsaid", "online-beside-left"}
# What a program counted is for the author, who hears it before sending, and for the reader, who has to settle each one before the record can go in. The kinds that
# aren't here are doubts: a number on the wrong place, a headline whose first isn't the first, a name that is said to be missing and isn't. So is any new kind.
MILD |= {"online-count-" + kind for kind in ("apart", "below", "beside", "crooked", "days", "ends", "everyone", "flips", "headline", "hidden", "inside", "kinds", "larger", "lopsided", "missing", "months", "names", "numbers", "out", "pairs", "parts", "same", "second",
                                             "tiny", "total", "totals", "twice", "unnamed", "votes", "years")}

# What somebody hides or fakes comes before what somebody got wrong.
FIRST = ("online-orders", "online-roster", "online-schedule", "online-unseen", "lookalike", "host", "online-document", "online-link", "none", "proposal", "online-cover", "online-replay-names", "unproven")


# What the check says about the same record every year. Whoever read the record saw it, and a program that brings it up to date changes neither its places nor how they are
# matched. How far a number may move is compared in engine/renew.py. By rule and never by its words, because some words in it are the publisher's or a stranger's.
YEARLY = {"jump", "shared", "online-replay-names", "online-replay-twice"}


def _doubts(result):
    """Remarks for a person, the gravest first. What a pull request changes has a list of its own."""
    rank = {rule: n for n, rule in enumerate(FIRST)}
    return sorted((f for f in result.looks if f.rule not in MILD and f.rule != "changed"), key=lambda f: rank.get(f.rule, len(rank)))


def _few(findings, most):
    """No more than this many lines of one kind, so ten small things can't bury a large one."""
    seen, said = {}, []
    for f in findings:
        seen.setdefault(f.rule, []).append(f)
    for rule in dict.fromkeys(f.rule for f in findings):          # All lines of one kind stand together, the odd one first.
        same = check.apart(seen[rule], len(seen[rule]))
        limit = len(same) if rule == "online-schedule" else most
        left = len(same) - limit
        said += [f"{f.where}: {f.says}" + f" ({left} more like this.)" * (n == limit - 1 and left > 0) for n, f in enumerate(same[:limit])]
    return said


def data(result, evidence: dict | None) -> dict:
    s = result.source
    place = registry.place(s.place) if s.place else None
    docs = [d for d in s.proof.get("documents") or [] if isinstance(d, dict)]
    lines = (evidence or {}).get("lines", {})
    unit = lambda name: s.measures.get(name, {}).get("unit", "")
    before = check.published(s.folder) if result.values else {}
    unchanged = {(p, m, c, year) for (p, m, c, kind, year), row in result.values.items()
                 if (old := before.get((p, m, c, kind, year))) and (old[0], *old[2:]) == (row[0], *row[2:])}
    samples, totals = [], []
    for n, want in enumerate(result.wants):
        if locations.unchanged_figure(want, unchanged):
            continue
        times = str(want.spot.get("times", 1))
        what = {"measure": want.measure, "category": want.category, "period": want.period, "place": want.place,
                "value": proof.money(want.found, unit(want.measure)) if want.parts else "no row", "as_printed": (evidence or {}).get("printed", {}).get(str(n), want.printed),
                "times": times, "says": want.says, "where": proof.spot({k: v for k, v in want.spot.items() if k not in ("near", "says")}),
                "doc": want.doc, "matches": want.matches, "rounded": want.rounded, "line": lines.get(n, "")}
        (totals if want.kind == "total" else samples).append(what)
    held = (evidence or {}).get("entries", {}).get("lines", {})
    named = councils.named(s, s.meta.get("not_private") or ())
    items = [{"id": e["id"], "title": named.get(e["id"], e["title"]), "date": e["date"], "until": e["until"], "text": e["text"], "where": f"{e['doc']}, {e['where']}", "url": e["url"], "line": held.get(e["id"], "")}
             for e in s.entries]
    if items and check.is_published(s.folder):
        published = check.published_entries(s.folder)
        unchanged.update(e["id"] for e in s.entries if published.get(e["id"]) == e)
        items = [e for e in items if e["id"] not in unchanged]
    examples, spots = locations.summary(result, evidence, unchanged) if not result.fixes else ([], [])
    return {
        "examples": examples, "spots": spots, "opened_docs": list((evidence or {}).get("opened_docs", {})),
        "source": result.id, "ok": not result.fixes, "adds": _adds(result, place),
        "changes": [_change(c, unit) for c in result.changes],
        "publisher_linked": (evidence or {}).get("publisher_linked", False),
        "publisher": s.meta.get("publisher", ""), "url": s.meta.get("url", ""),
        "official": [{"id": d.get("id", ""), "url": d.get("url", ""), "why": " ".join(filter(None, (d.get("official"), d.get("official_url")))), "approved_by": " ".join(filter(None, (d.get("approved_by"), d.get("approved_url")))),
                      "seen": (evidence or {}).get("documents", {}).get(str(d.get("id")), "")} for d in docs],
        "totals": totals, "samples": samples[:10], "entries": items, "words": _words(s, result), "cleared_names": len(s.meta.get("not_private") or {}),
        "warnings": _few(_doubts(result), 3), "noted": _few([f for f in result.looks if f.rule in MILD], 1),
        "yearly": _few([f for f in _doubts(result) if f.rule in YEARLY], 3),
        "fixes": [f"{f.where}: {f.says}" for f in result.fixes],
        "numbers": {k: (evidence or {}).get("numbers", {}).get(k, 0) for k in ("all", "compared", "differ", "named", "left")}, "checked": _checked(result, evidence), "not_checked": _not_checked(result, evidence), "questions": result.answers or answers(s)[:3],
    }


def answers(s, place=None) -> list[str]:
    """Questions this source itself can answer about its own place, or about one inside it."""
    only, place = place, place or registry.place(s.place)
    if place is None:
        return []
    mine = [e for e in s.entries if only is None or e["place"] == place.id]
    named = councils.named(s, s.meta.get("not_private") or ())
    asked = [f"How did the vote go on \"{e['title']}\"?" for e in mine if entries.vote(e["text"]) and e["id"] not in named]
    if not asked and mine:
        asked = [str(records.load(r).get("question", "")) for r in dict.fromkeys(e["record"] for e in mine)]
    period = lambda a, b: f"in {a}" if a == b else f"from {a} to {b}"
    about = [place.id] if only else [place.id] + [ids[0] for ids in show.reaches(s.folder, place.id).values()] if source.figure_files(s.folder) and place.id != "us" else []
    for name, m in s.measures.items():
        for id in dict.fromkeys(about):
            periods = sorted({(records.period_year(r["period_type"], r["period"]), r["period"].replace("FY", "")) for r in national.rows_for(s.folder, id, s.meta)
                              if r["measure"] == name and records.period_year(r["period_type"], r["period"])})
            if periods:
                label, where = str(m.get("label", name)).rstrip("."), registry.place(id).name
                first, last = periods[0][1], periods[-1][1]
                known = records.shared().get(m.get("same_as"), {}).get("question")
                if known:
                    asked.append(known.replace("{place}", where))
                elif m.get("lists") == "payees":
                    asked.append(f"Which companies did {where} pay most?")
                elif (m.get("record"), m.get("basis")) == ("budget", "enacted_budget"):
                    asked.append(f"What did {where} approve spending on {period(first, last)}?")
                else:
                    asked.append(f'How did "{label}" change in {where} from {first} to {last}?' if first != last else f'What was "{label}" in {where} in {last}?')
                break
    return list(dict.fromkeys(q for q in asked if q))


def _adds(result, place):
    s = result.source
    adds = "Updates" if check.is_published(s.folder) else "Adds"
    who = f"{place.name} ({place.id})" if place else s.place
    names = " and ".join(records.NAMES.get(r, r) for r in s.meta.get("records") or [])
    if s.meta.get("none"):
        return f"Says who does this for {who}: {s.meta['none']}"
    if not result.figures and not s.entries:
        return f"{adds} a link to the official page for {names}, {who}. No numbers."
    parts = []
    if result.figures:
        span = result.periods[0] if len(result.periods) == 1 else f"{result.periods[0]} to {result.periods[-1]}"
        parts.append(f"{result.figures:,} figure{'s' * (result.figures != 1)}, {span}")
        if result.places > 1:
            parts.append(f"{result.places:,} places")
    if s.entries:
        parts.append(f"{len(s.entries):,} dated item{'s' * (len(s.entries) != 1)}")
    return f"{adds} {names} for {who}: {', '.join(parts)}."


def _change(change, unit):
    if "entry" in change:
        return f"{change['what'][0].upper()}{change['what'][1:]} a published item: {change['says']}"
    if "says" in change:
        return change["says"][0].upper() + change["says"][1:]
    place, measure, category, _, period = change["key"]
    unit = unit(measure)
    now = proof.money(change["now"], unit) if change["now"] else "gone"
    was = change["was"] if change["was"] == source.HIDDEN else proof.money(change["was"], unit)
    return f"{place}, {measure}, {category or 'total'}, {period}: {was} -> {now}. {change['reason'] or 'No reason given.'}"


def _words(s, result):
    said = [(f"headline, {part}", text) for part, text in (s.meta.get("headline") or {}).items() if text]
    said += [(f, s.meta[f]) for f in ("title", "leaves_out", "watch", "next", "body", "covers", "updates", "beside", "none", "license") if s.meta.get(f)]
    for name, m in s.measures.items():
        said += [(f"{name}, {part}", m[part]) for part in ("label", "definition") if m.get(part)]
    said += [("note", n["note"]) for n in s.notes if isinstance(n, dict) and n.get("note")]
    said += [("correction", c["reason"]) for c in s.corrections if c["reason"]]
    said += [("categories", line) for line in textwrap.wrap("; ".join(dict.fromkeys(k[2] for k in result.values if k[2])), 480)]
    return [[where, str(text)] for where, text in said]


def _checked(result, evidence):
    totals = [w for w in result.wants if w.kind == "total"]
    said = [compare.line(evidence["numbers"]).rstrip(".")] if evidence and evidence["numbers"]["all"] else []
    if result.wants:
        said += [f"{sum(w.matches for w in totals)} of {len(totals)} totals match"] * bool(totals)
        checks = [w for w in result.wants if w.kind == "check"]
        said.append(f"{sum(w.matches for w in checks)} of {len(checks)} single figures match")
    if evidence is None:
        said.append("the official documents were not opened")
    elif result.source.proof:
        docs = result.source.proof.get("documents") or []
        said.append(f"{evidence['opened']} of {len(docs)} documents opened")
        said += [f"{evidence['compared']} printed numbers looked up"] * bool(result.wants)
        if evidence["replayed"]:
            left = evidence.get("uncovered", 0)
            said.append(f"{evidence['replayed']:,} figures compared with the official file" + (f", {left:,} it doesn't hold" if left else ""))
    seen = (evidence or {}).get("entries") or {}
    if seen.get("read"):
        said.append(f"{seen['found']:,} of {seen['looked']:,} names, counts and numbers found where {seen['read']:,} dated items say they are")
    if seen.get("rolls"):
        said.append(f"each member's side compared with the document for {seen['sided']} of {seen['rolls']} votes")
    said.append(f"{len(result.fixes)} to fix, {len(result.looks)} to look at")
    first = said.pop(0) + ". " if evidence and evidence["numbers"]["all"] else ""
    if evidence and evidence.get("read_twice") and not result.fixes:
        first += "The document prints no total. Every figure was read twice. "
    return first + ", ".join(said) + "."


def _not_checked(result, evidence):
    """What a person still has to read, said plainly."""
    s, said = result.source, []
    if evidence is None:
        said.append("anything in the official documents")
    if s.entries:
        said.append("whether each title says fairly what the item was about, and whether an item is missing")
        rolls = ((evidence or {}).get("entries") or {})
        if evidence and rolls.get("rolls", 0) > rolls.get("sided", 0):
            said.append("who voted which way, where the document doesn't list the names under each side")
    if (evidence or {}).get("replayed") and evidence.get("uncovered"):
        said.append(f"{evidence['uncovered']:,} figures that the replayed file doesn't hold, beyond the ones in proof.json")
    elif result.figures > (evidence or {}).get("numbers", {}).get("compared", 0) and result.figures > len([w for w in result.wants if w.kind == "check"]) and not (evidence or {}).get("replayed") and not result.older:
        said.append("the numbers that no program found in the document, beyond adding up to the totals")
    return ". ".join(x[0].upper() + x[1:] for x in said) + "." if said else ""


def _quote(text, most=200):
    text = " ".join(str(text).split()).translate(str.maketrans({"`": "'", "|": "/", "<": "‹", ">": "›"}))
    return text if len(text) <= most else text[:most - 1] + "…"


def text(d: dict) -> str:
    """Markdown that reads well in a terminal and in a pull request, in under 60 lines."""
    urls = {doc["id"]: doc["url"] for doc in d["official"] if doc["id"] in d.get("opened_docs", ())}
    lines = [f"**Not ready. {len(d['fixes'])} to fix first.** `{_quote(d['fixes'][0], 240)}`", ""] if d["fixes"] else []
    lines += [f"### {d['source']}", "", f"`{_quote(d['adds'])} From {_quote(d['publisher'])}.`", ""]
    for said, doc, label, fragment in d.get("examples", []) + d.get("spots", [])[:8]:
        url = locations.address(urls.get(doc, ""), fragment)
        link = f" [`{_quote(label)}`]({url})" if url else ""
        lines.append(f"- `{_quote(said, 540)}`{link}")
    words = dict(d["words"])
    lines += ["", *[f"{label} | `{_quote(words[k], 600)}`" for k, label in (("title", "Title"), ("leaves_out", "What it leaves out")) if k in words]]
    warnings = d["warnings"]
    if warnings and not any(r[0] and warnings[0].endswith(r[0]) for r in d.get("spots", [])[:8]):
        lines += ["", f"**{len(warnings)} to check.** `{_quote(warnings[0], 120)}`"]
        if len(warnings[0]) <= 120:
            warnings = warnings[1:]
    lines += ["", "<details><summary>Documents, changes and checks</summary>", ""]
    for said, doc, label, fragment in d.get("spots", [])[8:]:
        url = locations.address(urls.get(doc, ""), fragment)
        lines.append(f"- `{_quote(said, 540)}`" + (f" [`{_quote(label)}`]({url})" if url else ""))
    if d["changes"]:
        lines += ["**What this changes in the published record**", ""] + [f"- {_quote(c)}" for c in d["changes"][:8]]
        lines += [f"- and {len(d['changes']) - 8} more"] * (len(d["changes"]) > 8) + [""]
    else:
        lines += ["**What this changes in the published record:** nothing.", ""]
    lines += ["**What no program can judge**", "", f"- Publisher: {_quote(d['publisher'])}. `{_quote(d['url'], 500)}`"]
    for doc in d["official"][:4]:
        why = f" The contributor says: \"{_quote(doc['why'])}\"" if doc["why"] else ""
        passed = f" Passed as: \"{_quote(doc['approved_by'])}\"" if doc["approved_by"] else ""
        url = locations.address(urls.get(doc["id"], ""), "") or f"`{_quote(doc['url'], 500)}`"
        lines.append(f"- Document {_quote(doc['id'], 40)}: {url}{why}{passed} {_quote(doc['seen'])}".rstrip())
    if len(d["official"]) > 4:
        lines.append(f"- and {len(d['official']) - 4} more documents in proof.json")
    for t in d["totals"][:4]:
        by = f" x {int(t['times']):,}" if t["times"].isdigit() and t["times"] != "1" else ""
        lines.append(f"- Total \"{_quote(t['says'])}\", {t['period']}: printed {t['as_printed']}{by} ({t['where']}). Ours: {t['value']}." + (" Rounding explains the difference." if t["rounded"] else ""))
    if d["cleared_names"]:
        lines.append(f"- {d['cleared_names']} label(s) looked like a person's name, and the contributor says they aren't. See \"not_private\" in source.json.")
    lines += ["", "Every sentence that is new (quoted, not checked):"]
    lines += [f"> {where}: {_quote(said, 600)}" for where, said in d["words"][:14]]
    if len(d["words"]) > 14:
        lines.append(f"> and {len(d['words']) - 14} more in source.json and notes.json")
    if d["samples"]:
        lines += ["", "**Figures beside the document**", "", "| Figure | Ours | Printed | The line in the document |", "|---|---|---|---|"]
        for s in d["samples"]:
            who = "" if d["source"].startswith(s["place"] + "/") else s["place"] + ", "
            line = _quote(s["line"], 110).replace("|", "/") or f"not opened, {s['where']}"
            lines.append(f"| {who}{_quote(s['category'] or s['measure'])}, {s['period']} | {s['value']} | {s['as_printed']}{'' if s['matches'] else ' DOES NOT MATCH'} | {line} |".replace("| and |", "|"))
    if d["entries"]:
        lines += ["", "**Dated items beside the document**", "", "| Date | Item | Ours | The line in the document |", "|---|---|---|---|"]
        for e in d["entries"][:8]:
            lines.append(f"| {entries.span(e)} | {_quote(e['title'])} | {_quote(e['text'], 300)} | {_quote(e['line'], 90) or _quote(e['where'], 60)} |")
        lines += [f"| | and {len(d['entries']) - 8} more | | |"] * (len(d["entries"]) > 8)
    if warnings:
        lines += ["", "**Worth a look**", ""] + [f"- {_quote(w, 500)}" for w in warnings[:8]]
        lines += [f"- and {len(warnings) - 8} more"] * (len(warnings) > 8)
    if d["noted"]:
        lines += ["", "**Also noted**", ""] + [f"- {_quote(w, 200)}" for w in d["noted"][:4]]
        lines += [f"- and {len(d['noted']) - 4} more"] * (len(d["noted"]) > 4)
    lines += ["", f"**Machine checks:** {d['checked']}"]
    if d["not_checked"]:
        lines.append(f"**Not checked by a machine:** {d['not_checked']}")
    if d["questions"]:
        lines += ["", "**Neighbor questions** " + " ".join(_quote(q) for q in d["questions"])]
    lines += ["", "</details>"]
    return "\n".join(lines)


def for_workflow(d: dict) -> dict:
    """The same report as data. Everything in it is text a stranger may have written."""
    samples = [{**s, "measure": f"{locations.sample_place(s['place'])}, {s['period']}, {s['category'] or s['measure']}"} for s in d["samples"]]
    samples += [{"measure": f"{e['title']}, {entries.span(e)}", "value": e["text"], "as_printed": "", "matches": bool(e["line"]), "line": e["line"] or e["where"],
                 "category": "", "period": e["date"], "place": "", "where": e["where"], "doc": "", "says": "", "times": "1"} for e in d["entries"]]
    return {**d, "samples": samples[:30], "checked": d["checked"] + (f" Not checked by a machine: {d['not_checked']}" if d["not_checked"] else "")}
