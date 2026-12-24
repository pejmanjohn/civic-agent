"""One local page that shows a place the way the site will, drawn from the folders on this computer."""
from __future__ import annotations

import tempfile
from html import escape
from pathlib import Path

from engine import national, records, registry, show, source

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
.note{border-left:3px solid var(--lit);padding-left:12px;font-size:15px}
"""


def write(place) -> Path:
    folder = Path(tempfile.gettempdir()) / "civic-preview"
    folder.mkdir(exist_ok=True)
    path = folder / (place.id.replace("/", "-") + ".html")
    path.write_text(page(place), encoding="utf-8")
    return path


def page(place) -> str:
    found = show.squares(place)
    state = registry.place(place.state)
    lit = sum(s.own == "loaded" for s in found.values())
    trail = " › ".join(p.name for p in (registry.place("us"), state if state and state.id != place.id else None, place) if p)
    parts = [f"<nav>{escape(trail)}</nav><h1>{escape(place.name)}</h1><p class=soft>{escape(show.about(place))}</p>",
             f"<p class=note>This is a preview on your computer. Nothing is public yet. {lit} of {len(found)} squares {'is' if lit == 1 else 'are'} lit.</p>"]
    for question, group in records.QUESTIONS:
        tiles = "".join(_tile(found[r], place) for r in group if r in found)
        parts.append(f"<h3>{escape(question)}</h3><div class=squares>{tiles}</div>")
    words = show.national_words(place)
    if words:
        parts.append("<h2>What national records say</h2><ul>" + "".join(f"<li>{escape(w)}</li>" for w in words) + "</ul>")
    for folder in show._direct(place.id):
        try:
            parts.append(_source(source.read(folder, figures=False), place))
        except source.SourceError as error:
            parts.append(f"<h2>{escape(folder.name)}</h2><p>{escape(str(error))}</p>")
    return (f"<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            f"<title>{escape(place.name)} preview</title><style>{STYLE}</style><main>{''.join(parts)}</main></html>")


def _tile(square, place):
    words = escape(square.words(place))
    link = f' <a href="{escape(square.link)}" rel=noreferrer>Open it</a>' if square.link.startswith("https://") and square.own == "link" else ""
    return f"<div class='sq {square.own}'><b>{escape(records.NAMES[square.record])}</b><small>{words}.{link}</small></div>"


def _source(s, place):
    meta = {k: escape(str(s.meta.get(k, ""))) for k in ("title", "publisher", "covers", "leaves_out", "retrieved")}
    link = str(s.meta.get("url", ""))
    said = [f"<h2 id='{escape(s.folder.name)}'>{meta['title']}</h2><p>{meta['covers']}</p><p><b>What it leaves out.</b> {meta['leaves_out']}</p>"]
    rows = [r for r in national.rows_for(s.folder, place.id, s.meta)]
    for name, m in s.measures.items():
        mine = [r for r in rows if r["measure"] == name]
        years = sorted({(records.period_year(r["period_type"], r["period"]) or 0, r["period"]) for r in mine})[-4:]
        if not years:
            continue
        value = {(r["category"], r["period"]): float(r["value"]) for r in mine}
        labels = sorted({c for c, _ in value if c}, key=lambda c: -abs(value.get((c, years[-1][1]), 0)))
        head = "".join(f"<th class=n>{escape(p)}</th>" for _, p in years)
        def line(label, shown):
            cells = "".join(f"<td class=n>{show.big(value[(label, p)], m.get('unit', '')) if (label, p) in value else ''}</td>" for _, p in years)
            return f"<tr><td>{escape(shown)}</td>{cells}</tr>"
        body = (line("", "Total") if any((c == "") for c, _ in value) else "") + "".join(line(c, c) for c in labels[:15])
        more = f"<p class=soft>and {len(labels) - 15} more</p>" if len(labels) > 15 else ""
        said.append(f"<h3>{escape(str(m.get('label', name)))}</h3><p class=soft>{escape(str(m.get('definition', '')))}</p><table><tr><th></th>{head}</tr>{body}</table>{more}")
    for row in [e for e in s.entries if e["place"] == place.id][:20]:
        said.append(f"<p><b>{escape(row['date'])}</b> {escape(row['title'])}. {escape(row['text'])}</p>")
    for note in s.notes:
        if isinstance(note, dict) and note.get("place") == place.id:
            said.append(f"<p class=note>{escape(str(note.get('note', '')))}</p>")
    where = f' <a href="{escape(link)}" rel=noreferrer>The official page</a>.' if link.startswith("https://") else ""
    said.append(f"<p class=soft>{meta['publisher']}. Read on {meta['retrieved']}.{where}</p>")
    return "<section>" + "".join(said) + "</section>"
