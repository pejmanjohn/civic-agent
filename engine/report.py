"""What a reviewer reads: what only a person can judge comes first."""
from __future__ import annotations

from engine import online, proof, records, registry, source


def data(result, evidence: dict | None) -> dict:
    s = result.source
    place = registry.place(s.place) if s.place else None
    docs = [d for d in s.proof.get("documents") or [] if isinstance(d, dict)]
    lines = (evidence or {}).get("lines", {})
    unit = lambda name: s.measures.get(name, {}).get("unit", "")
    samples, totals = [], []
    for n, want in enumerate(result.wants):
        times = str(want.spot.get("times", 1))
        what = {"measure": want.measure, "category": want.category, "period": want.period, "place": want.place,
                "value": proof.money(want.found, unit(want.measure)) if want.parts else "no row", "as_printed": want.printed,
                "times": times, "says": want.says, "where": proof.spot({k: v for k, v in want.spot.items() if k not in ("near", "says")}),
                "doc": want.doc, "matches": want.matches, "line": lines.get(n, "")}
        (totals if want.kind == "total" else samples).append(what)
    questions = []
    for record in s.meta.get("records") or []:
        questions += records.questions(record, place.name if place else s.place)
    return {
        "source": result.id, "ok": not result.fixes, "adds": _adds(result, place),
        "changes": [_change(c, unit(c["key"][1])) for c in result.changes],
        "publisher": s.meta.get("publisher", ""), "url": s.meta.get("url", ""),
        "official": [{"id": d.get("id", ""), "url": d.get("url", ""), "why": d.get("official", ""), "approved_by": d.get("approved_by", ""),
                      "seen": (evidence or {}).get("documents", {}).get(str(d.get("id")), "")} for d in docs],
        "totals": totals, "samples": samples[:10], "words": _words(s), "cleared_names": len(s.meta.get("not_private") or {}),
        "warnings": [f"{f.where}: {f.says}" for f in result.looks], "fixes": [f"{f.where}: {f.says}" for f in result.fixes],
        "checked": _checked(result, evidence), "questions": questions[:3],
    }


def _adds(result, place):
    s = result.source
    who = f"{place.name} ({place.id})" if place else s.place
    names = " and ".join(records.NAMES.get(r, r) for r in s.meta.get("records") or [])
    if s.meta.get("none"):
        return f"Says who does this for {who}: {s.meta['none']}"
    if not result.figures and not s.entries:
        return f"Adds a link to the official page for {names}, {who}. No numbers."
    parts = []
    if result.figures:
        span = result.periods[0] if len(result.periods) == 1 else f"{result.periods[0]} to {result.periods[-1]}"
        parts.append(f"{result.figures:,} figure{'s' * (result.figures != 1)}, {span}")
        if result.places > 1:
            parts.append(f"{result.places:,} places")
    if s.entries:
        parts.append(f"{len(s.entries):,} dated item{'s' * (len(s.entries) != 1)}")
    return f"Adds {names} for {who}: {', '.join(parts)}."


def _change(change, unit):
    place, measure, category, _, period = change["key"]
    now = proof.money(change["now"], unit) if change["now"] else "gone"
    return f"{place}, {measure}, {category or 'total'}, {period}: {proof.money(change['was'], unit)} -> {now}. {change['reason'] or 'No reason given.'}"


def _words(s):
    said = [(f, s.meta[f]) for f in ("title", "covers", "leaves_out", "updates", "beside", "none") if s.meta.get(f)]
    for name, m in s.measures.items():
        said += [(f"{name}, {part}", m[part]) for part in ("label", "definition") if m.get(part)]
    said += [("note", n["note"]) for n in s.notes if isinstance(n, dict) and n.get("note")]
    said += [("correction", c["reason"]) for c in s.corrections if c["reason"]]
    return [[where, str(text)] for where, text in said]


def _checked(result, evidence):
    totals = [w for w in result.wants if w.kind == "total"]
    said = []
    if result.wants:
        said.append(f"{sum(w.matches for w in totals)} of {len(totals)} totals match")
        checks = [w for w in result.wants if w.kind == "check"]
        said.append(f"{sum(w.matches for w in checks)} of {len(checks)} single figures match")
    if evidence is None:
        said.append("the official documents were not opened")
    elif result.source.proof:
        docs = result.source.proof.get("documents") or []
        said.append(f"{evidence['opened']} of {len(docs)} documents opened")
        said.append(f"{evidence['compared']} printed numbers looked up")
        if evidence["replayed"]:
            said.append(f"{evidence['replayed']:,} figures compared with the official file")
    said.append(f"{len(result.fixes)} to fix, {len(result.looks)} to look at")
    return ", ".join(said) + "."


def _quote(text, most=200):
    text = " ".join(str(text).split()).translate(str.maketrans({"`": "'", "|": "/", "<": "‹", ">": "›"}))
    return text if len(text) <= most else text[:most - 1] + "…"


def text(d: dict) -> str:
    """Markdown that reads well in a terminal and in a pull request, in under 60 lines."""
    lines = [f"### {d['source']}", "", d["adds"], ""]
    if d["fixes"]:
        lines += [f"**Not ready. {len(d['fixes'])} to fix first:** {_quote(d['fixes'][0], 240)}", ""]
    if d["changes"]:
        lines += ["**Published numbers this changes**", ""] + [f"- {_quote(c)}" for c in d["changes"][:8]]
        lines += [f"- and {len(d['changes']) - 8} more"] * (len(d["changes"]) > 8) + [""]
    else:
        lines += ["**Published numbers this changes:** none.", ""]
    lines += ["**Only a person can judge**", "", f"- Publisher: {_quote(d['publisher'])}. {d['url']}"]
    for doc in d["official"][:4]:
        why = f" The contributor says: \"{_quote(doc['why'])}\"" if doc["why"] else ""
        passed = f" Passed as: \"{_quote(doc['approved_by'])}\"" if doc["approved_by"] else ""
        lines.append(f"- Document {_quote(doc['id'], 40)}: {doc['url']}{why}{passed} {_quote(doc['seen'])}".rstrip())
    if len(d["official"]) > 4:
        lines.append(f"- and {len(d['official']) - 4} more documents in proof.json")
    for t in d["totals"][:4]:
        by = f" x {int(t['times']):,}" if t["times"].isdigit() and t["times"] != "1" else ""
        lines.append(f"- Total \"{_quote(t['says'], 80)}\", {t['period']}: printed {t['as_printed']}{by} ({t['where']}). Ours: {t['value']}.")
    if d["cleared_names"]:
        lines.append(f"- {d['cleared_names']} label(s) looked like a person's name, and the contributor says they aren't. See \"not_private\" in source.json.")
    lines += ["", "Every sentence that is new (quoted, not checked):"]
    lines += [f"> {where}: {_quote(said, 300)}" for where, said in d["words"][:14]]
    if len(d["words"]) > 14:
        lines.append(f"> and {len(d['words']) - 14} more in source.json and notes.json")
    if d["samples"]:
        lines += ["", "**Figures beside the document**", "", "| Figure | Ours | Printed | The line in the document |", "|---|---|---|---|"]
        for s in d["samples"]:
            who = "" if d["source"].startswith(s["place"] + "/") else s["place"] + ", "
            line = _quote(s["line"], 110).replace("|", "/") or f"not opened, {s['where']}"
            lines.append(f"| {who}{_quote(s['category'] or s['measure'], 40)}, {s['period']} | {s['value']} | {s['as_printed']}{'' if s['matches'] else ' DOES NOT MATCH'} | {line} |".replace("| and |", "|"))
    if d["warnings"]:
        lines += ["", "**Worth a look**", ""] + [f"- {_quote(w, 260)}" for w in d["warnings"][:7]]
        lines += [f"- and {len(d['warnings']) - 7} more"] * (len(d["warnings"]) > 7)
    lines += ["", f"**Machine checks:** {d['checked']}"]
    if d["questions"]:
        lines += ["", "**Questions this opens:** " + " ".join(d["questions"])]
    return "\n".join(lines)


def for_workflow(d: dict) -> dict:
    """The same report as data. Everything in it is text a stranger may have written."""
    samples = [{**s, "measure": f"{s['category'] or s['measure']}, {s['period']}"} for s in d["samples"]]
    return {**d, "samples": samples}
