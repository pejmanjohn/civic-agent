"""One local page that shows a place the way the site will, drawn from the folders on this computer."""
from __future__ import annotations

import tempfile
from html import escape
from pathlib import Path

from engine import check, national, proof, records, registry, report, show, source

STYLE = """
:root{--paper:#f7f5ef;--ink:#1c1b18;--soft:#66635a;--line:#d9d5c8;--lit:#f2c230;--link:#1f4f8f}
@media(prefers-color-scheme:dark){:root{--paper:#171613;--ink:#efece2;--soft:#a5a195;--line:#3a382f;--lit:#e3b120;--link:#9dc0f0}}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.5 Georgia,serif}
main{max-width:920px;margin:0 auto;padding:24px 16px 80px}a{color:var(--link)}nav,.soft,small{color:var(--soft);font-size:14px}
h1{font-size:44px;line-height:1.1;margin:16px 0 4px}h2{font-size:22px;margin:40px 0 8px}h3{font-size:16px;margin:24px 0 8px}
.squares{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.sq{border:1px solid var(--line);padding:12px;min-height:104px}.sq b{display:block}.sq.loaded{background:var(--lit);color:#1c1b18;border-color:var(--lit)}
.sq.loaded a{color:inherit}.sq small{display:block;margin-top:6px}.sq.loaded small{color:#3b330f}
table{border-collapse:collapse;width:100%;font-size:15px}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line)}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
section{overflow-x:auto}.here{font-size:19px}
.note{border-left:3px solid var(--lit);padding-left:12px;font-size:15px}
"""


def write(place) -> Path:
    folder = Path(tempfile.gettempdir()) / "civic-preview"
    folder.mkdir(exist_ok=True)
    path = folder / (place.id.replace("/", "-") + ".html")
    path.write_text(page(place), encoding="utf-8")
    return path


MOST_YEARS, MOST_SOURCES = 8, 12


def page(place) -> str:
    """What is here comes first, then what is still missing."""
    found = show.squares(place)
    state = registry.place(place.state)
    trail = " › ".join(p.name for p in (registry.place("us"), state if state and state.id != place.id else None, place) if p)
    said, by_facts = show.opening(place)
    parts = [f"<nav>{escape(trail)}</nav><h1>{escape(place.name)}</h1><p class=soft>{escape(show.about(place))}</p>",
             *(f"<p class=here>{escape(s)}</p>" for s in said),
             "<p class=note>This is a preview on your computer. Nothing is public yet.</p>"]
    lit = [s for s in found.values() if s.own == "loaded" or s.inside]
    names = _in_order({name for s in found.values() for name in s.sources} | {source.source_id(f) for f in show._direct(place.id)}, place)
    if lit:
        parts.append("<h2>Here now</h2>" + "".join(f"<p class=here><b>{escape(records.NAMES[s.record])}.</b> {escape(s.words(place))}.</p>" for s in lit))
    for name in names[:MOST_SOURCES]:
        try:
            s = source.read(source.PLACES / name, figures=False)
            parts.append(_source(s, place))
        except source.SourceError as error:
            parts.append(f"<h2>{escape(name)}</h2><p>{escape(str(error))}</p>")
    if len(names) > MOST_SOURCES:
        parts.append(f"<p class=soft>and {len(names) - MOST_SOURCES} more sources</p>")
    parts.append(f"<h2>All {len(found)} squares</h2>")
    for question, group in records.QUESTIONS:
        tiles = "".join(_tile(found[r], place) for r in group if r in found)
        parts.append(f"<h3>{escape(question)}</h3><div class=squares>{tiles}</div>")
    return (f"<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            f"<title>{escape(place.name)} preview</title><style>{STYLE}</style><main>{''.join(parts)}</main></html>")


def newest(place) -> str:
    """The source with a proof that somebody is most likely working on here, or ""."""
    names = {name for s in show.squares(place).values() for name in s.sources if (source.PLACES / name / "proof.json").is_file()}
    return next((n for n in _in_order(names, place) if n in _changed() or n.rpartition("/")[0] == place.id), "")


def _changed():
    return {f.split("/", 1)[1].rsplit("/", 1)[0] for f in check.changed() if f.startswith("places/")}


def _in_order(names, place):
    """What this branch changes, then the place's own folders, then its county's and state's."""
    changed = _changed()
    return sorted(names, key=lambda n: (n not in changed, n.rpartition("/")[0] != place.id, n))


def _tile(square, place):
    words = escape(square.words(place))
    link = f' <a href="{escape(square.link)}" rel=noreferrer>Open it</a>' if square.link.startswith("https://") and square.own == "link" else ""
    return f"<div class='sq {'loaded' if square.inside else square.own}'><b>{escape(records.NAMES[square.record])}</b><small>{words}.{link}</small></div>"


def _source(s, place):
    meta = {k: escape(str(s.meta.get(k, ""))) for k in ("title", "publisher", "covers", "leaves_out", "retrieved")}
    link = str(s.meta.get("url", ""))
    said = [f"<h2 id='{escape(s.folder.name)}'>{meta['title']}</h2>"]
    tables = _tables(s, place)
    if not tables and s.place == place.id:
        for id in dict.fromkeys(ids[0] for ids in show.reaches(s.folder, place.id).values()):
            example = registry.place(id)
            tables += [f"<p class=here>For example, {escape(example.name)} ({escape(id)}):</p>", *_tables(s, example)]
    asks = report.answers(s, None if s.place == place.id else place)[:3]
    said += [f"<p class=here><b>It answers:</b> {escape(' '.join(asks))}</p>"] if asks else []
    said += tables
    for row in [e for e in s.entries if e["place"] == place.id][:20]:
        where = escape(row["where"] or row["doc"] or "the document")
        at = f'<a href="{escape(row["url"])}" rel=noreferrer>{where}</a>' if row["url"].startswith("https://") else where
        said.append(f"<p><b>{escape(row['date'])}</b> {escape(row['title'])}. {escape(row['text'])} <span class=soft>{at}</span></p>")
    said.append(f"<p>{meta['covers']}</p><p><b>What it leaves out.</b> {meta['leaves_out']}</p>")
    where = f' <a href="{escape(link)}" rel=noreferrer>The official page</a>.' if link.startswith("https://") else ""
    said.append(f"<p class=soft>{meta['publisher']}. Read on {meta['retrieved']}.{where}</p>")
    return "<section>" + "".join(said) + "</section>"


def _digits(value):
    """A rate as the document prints it, up to five digits after the point. 0.004 must not turn into 0.0."""
    whole, _, part = value.partition(".")
    return f"{float(value):.5f}".rstrip("0") if len(part) > 5 else value


def _tables(s, place):
    """A table for each measure, newest year first, with the notes that belong to it."""
    rows, said = national.rows_for(s.folder, place.id, s.meta), []
    for name, m in s.measures.items():
        # A stranger wrote these rows. One whose period or value can't be read isn't drawn.
        mine = [r for r in rows if r["measure"] == name and records.period_year(r["period_type"], r["period"]) and check._number(r["value"]) is not None]
        every = sorted({(records.period_year(r["period_type"], r["period"]), r["period"]) for r in mine}, reverse=True)
        years = [p for _, p in every[:MOST_YEARS]]
        if not years:
            continue
        unit = m.get("unit", "")
        value = {(r["category"], r["period"]): r["value"] for r in mine}
        show_one = lambda v: proof.money(_digits(v), unit) if unit in records.CANNOT_ADD else show.big(float(v), unit)
        labels = sorted({c for c, _ in value if c}, key=lambda c: -abs(float(value.get((c, years[0]), 0))))
        head = "".join(f"<th class=n>{escape(p.replace('FY', ''))}</th>" for p in years)
        body = ""
        for label in [*([""] if any(c == "" for c, _ in value) else []), *labels[:15]]:
            cells = "".join(f"<td class=n>{show_one(value[(label, p)]) if (label, p) in value else ''}</td>" for p in years)
            body += f"<tr><td>{escape(label or 'Total' if labels else place.name)}</td>{cells}</tr>"
        more = [f"{len(labels) - 15} more rows"] * (len(labels) > 15) + [f"earlier years, back to {every[-1][1].replace('FY', '')}"] * (len(every) > MOST_YEARS)
        whose = registry.place(m["whose"]) if m.get("whose") not in (None, place.id) else None
        said.append(f"<h3>{escape(str(m.get('label', name)))}</h3><p class=soft>{escape(str(m.get('definition', '')))}"
                    + (f" These numbers are {escape(whose.name)}'s, not {escape(place.name)}'s." if whose else "")
                    + f"</p><table><tr><th></th>{head}</tr>{body}</table>" + (f"<p class=soft>The folder also has {escape(' and '.join(more))}.</p>" if more else ""))
        for note in s.notes:
            if isinstance(note, dict) and note.get("place") == place.id and note.get("measure") == name:
                about = ", ".join(filter(None, (note.get("category"), str(note.get("period", "")).replace("FY", ""))))
                said.append(f"<p class=note><b>{escape(about)}.</b> {escape(str(note.get('note', '')))}</p>")
    return said
