"""Prepare the allowlist and replay the checked answers against the read-only snapshot."""
import json
import math
from pathlib import Path
import sqlite3
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine.answers import PLACEHOLDER
from engine.privacy import LABEL, check_answer
from engine.older.payments import organization
from engine.prices import _index, price_note


def price_indexes(db):
    periods = set(db.execute("SELECT period_type,period FROM figures WHERE measure_id='wa/about-income-and-inflation/cpi_us' AND status IN ('final','provisional')"))
    for kind, period in sorted(periods):
        value, status = _index(period, kind)
        yield kind, period, value, status, price_note(period) or ""
        if kind == "fiscal_year" and ("fiscal_year", f"FY{int(period[2:])-1}") in periods:
            label = f"{int(period[2:])-2}-{period[-2:]}"
            value, status = _index(label, "biennium")
            yield "biennium", label, value, status, price_note(label) or ""


def keys(items):
    # A checkbook aggregate has no entry in measures. Give the usable SQL
    # column and integer year, never a synthetic id for get_figures.
    return [
        dict(table="payments", column=m.split(".")[1], fiscal_year=int(p[2:]), period_type=t, period=p)
        if m.startswith("payments.") else dict(measure_id=m, period_type=t, period=p)
        for m, t, p in sorted(items)
    ]


def documents(db, folder):
    # Record inputs when SQLite reads a value. This works for joins, CTEs, bound
    # parameters and arithmetic across sources without guessing from prose.
    inputs = set()
    rows = set()

    def record(measure, kind, period, value):
        inputs.add((measure, kind, period))
        return value

    db.create_function("record_input", 4, record)
    # COUNT(*) and thresholds need no numeric column. Keep their row sources
    # separate, since the planner may visit other periods before filtering.
    def visit(measure, kind, period):
        rows.add((measure, kind, period))
        return 1

    db.create_function("visit", 3, visit)
    db.executescript("""
        CREATE TEMP VIEW figures AS SELECT government_id,measure_id,category,period_type,period,
          record_input(measure_id,period_type,period,value) AS value,status,data_through
          FROM main.figures WHERE visit(measure_id,period_type,period);
        CREATE TEMP VIEW payments AS SELECT fiscal_year,agency_code,agency,category,subcategory,vendor,
          record_input('payments.amount','fiscal_year','FY'||fiscal_year,amount) AS amount,
          record_input('payments.payments','fiscal_year','FY'||fiscal_year,payments) AS payments FROM main.payments;
    """)
    sources = {r[0]: dict(title=r[1], url=r[2], retrieved_at=r[3]) for r in
               db.execute("SELECT id,title,url,retrieved_at FROM sources")}
    pages = []
    for path in sorted(folder.glob("*.json")):
        page = json.loads(path.read_text())
        check_answer(db, page, organization)
        pages.append(document(db, page, sources, inputs, rows))
    if not pages:
        raise ValueError("Build the answers before loading D1")
    return pages


def document(db, page, sources, inputs, rows):
    """One checked answer, with each of its numbers worked out again. `inputs` and `rows` fill up as SQLite reads."""
    figures = page["figures"]
    all_inputs = set()
    used = set()
    for key, figure in figures.items():
        inputs.clear()
        rows.clear()
        sql, params = figure.pop("sql"), figure.pop("params")
        [(value,)] = db.execute(sql, params).fetchall()
        if not math.isclose(value, figure["value"], rel_tol=1e-12, abs_tol=0.001):
            raise ValueError(f"Rebuild or check {page['slug']}/{key}: value or inputs changed")
        if not inputs:
            inputs.update(rows)
        if not inputs:
            if " FROM " in sql.upper() and " FROM GOVERNMENTS " not in sql.upper() and not page["slug"].startswith("us/"):
                raise ValueError(f"No recorded inputs for {page['slug']}/{key}")
            figure["calculation"] = dict(sql=sql, params=params)
        used.add(figure["source_id"])
        all_inputs.update(inputs)
        figure["inputs"] = keys(inputs)
        figure.pop("exact", None)

    def render(text):
        return PLACEHOLDER.sub(lambda m: figures[m[1]]["display"], text)

    summary = dict(slug=page["slug"], question=page["question"], answer=render(page["answer"]),
                   inputs=keys(all_inputs))
    body = []
    for block in page["body"]:
        if "chart" in block:
            chart = page["charts"][block["chart"]]
            body.extend(render(s) for s in (chart["title"], chart["note"]) if s)
            body.extend(" to ".join(filter(None, (w["from"], w.get("to")))) + ": " + render(w["text"])
                        for w in chart.get("callouts", ()))
            used.update(chart["source_ids"])
        elif "place" not in block:
            body.extend(render(block[k]) for k in ("heading", "answer", "text") if block.get(k))
            body.extend(render(step) for step in block.get("steps", ()))
    # Which section a source supports only matters to the website.
    outside = [{k: v for k, v in source.items() if k != "section"} for source in page["outside"]]
    # Kept apart from the text, which has a size limit of its own.
    notes = [render(note["text"]) for block in page["body"] for note in block.get("notes", ())]
    return dict(summary=summary, body=body, figures=figures, notes=notes,
                sources={s: sources[s] for s in sorted(used)},
                leaves_out=list(map(render, page["leaves_out"])), outside=outside)


def check_payees(db):
    if not db.execute("SELECT 1 FROM vendors WHERE name=?", (LABEL,)).fetchone():
        raise ValueError("Missing shared privacy label. Rebuild the database with the engine")
    for table, column in [("vendors", "name"), ("figures", "category"), ("notes", "category")]:
        where = "" if table == "vendors" else " WHERE measure_id IN ('wa/payments/state_payments_vendor','state_payments_vendor')"
        for name, in db.execute(f"SELECT DISTINCT {column} FROM {table}{where}"):
            if name != LABEL and not organization(name):
                raise ValueError(f"Unpublished payee in {table}. Rebuild the public snapshot before loading D1")


def main(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    check_payees(db)
    pages = documents(db, path.parent / "answers")
    slugs = {}
    if path.name != "fixture.db":
        folder = path.parent / "site"
        for file in (folder / "payments").glob("*.json"):
            page = json.loads(file.read_text())
            if page["slug"] != file.stem or not organization(page["name"]):
                raise ValueError("Invalid or private payee page")
            slugs[page["name"]] = file.stem
        if not slugs or len(slugs) != json.loads((folder / "manifest.json").read_text())["counts"]["payments"]:
            raise ValueError("Rebuild the site's payment data before loading D1")
    json.dump(dict(label=LABEL, pages=pages, slugs=slugs,
                   prices=list(price_indexes(db))), sys.stdout)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
