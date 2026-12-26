"""How many planted mistakes do our checks catch? Run with python3 -I engine/tests/mutations.py [--full].

It copies errors a tired person makes into real contributions, and runs the checks a pull request gets. It skips a
source that isn't under places/, or whose documents aren't in the cache yet (./civic check --online keeps them).
It fails when more than 5 in 100 get through, when a correct source is refused, and when nothing was planted. A script can
repeat its own mistake.
"""
import argparse
import csv
import hashlib
import json
import random
import re
import shutil
import sys
import tempfile
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from copy import deepcopy
from datetime import date, timedelta
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from time import monotonic
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine import check, documents, entries, online, registry, report, source

SOURCES = ("tx/results", "tx/taxes", "tx/marfa/taxes", "id/boise/budget", "or/portland/budget",
           "oh/cuyahoga-county/payments", "pr/guaynabo/budget", "ma/amherst-town/laws",
           "az/schools/maricopa-county-community-college/taxes")
SEED = 20261224
sheet = documents._sheet


@lru_cache(maxsize=6)
def cached_sheet(path, name):
    return tuple(sheet(path, name))


def inspect(folder, others):
    result = check.check(folder, others)
    if not result.fixes:
        seen = online.check(result)
        if seen["opened"] != len(result.source.proof["documents"]) or any(
                f.rule == "online-unread" for f in result.looks):
            raise RuntimeError(f"Could not read all documents for {result.id}")
    return result


def key(row):
    return row["place"], row["measure"], row["period"], row["category"]


def examples(name, rows, meta, proof, sample, rng, trial):
    if "text" in rows[0]:
        for i, row in enumerate(rows):
            text = row["text"]
            vote = entries.vote(text)
            yes, no = vote.names["yes"], vote.names["no"]
            for offset in sample([1, -1, 7, -7]):
                trial("date", i, {"date": str(date.fromisoformat(row["date"]) + timedelta(days=offset))})
            page = entries.page(row["where"])
            trial("page", i, {"where": row["where"].replace(f"Page {page}", f"Page {page+1}")})
            trial("tally", i, {"text": entries.TALLY.sub(f"{vote.yes + 1} to {vote.no}", text, 1)})
            for a, b in sample([(a, b) for a in yes for b in no]):
                trial("side", i, {"text": text.replace(a, "@").replace(b, a).replace("@", b)})
            # The words of a record change: "Motion passed" became "Passed 11 to 1", and then nothing was planted and the same text counted as missed.
            turned = re.sub("passed|failed", lambda m: {"passed": "failed", "failed": "passed", "Passed": "Failed", "Failed": "Passed"}[m[0]], text, count=1, flags=re.I)
            if turned == text:
                raise ValueError((name, "outcome", "no outcome to turn around", text[:80]))
            trial("outcome", i, {"text": turned})
        return

    checks = proof["checks"]
    index = {key(r): i for i, r in enumerate(rows)}
    places = {r["place"]: i for i, r in enumerate(rows)}
    refs = {index[c.get("place", name.rsplit("/", 1)[0]), c["measure"], c["period"], c.get("category", "")]: j
            for j, c in enumerate(checks)}

    def number(kind, i, value, **spot):
        value = format(Decimal(value), "f")
        if value != rows[i]["value"] and Decimal(value) != Decimal(rows[i]["value"]):
            printed = format(Decimal(value), ",f")
            trial(kind, i, {"value": value}, refs[i], {"as_printed": printed, **spot})

    measures = meta["measures"]
    for i in sample(list(refs)) + sample([i for i in range(len(rows)) if i not in refs]):
        value = rows[i]["value"]
        digits = [j for j, d in enumerate(value) if d.isdigit()]
        j = rng.choice(digits)
        changed = value[:j] + str((int(value[j]) + 1) % 10) + value[j+1:]
        if i not in refs:
            trial("unsampled", i, {"value": changed})
            continue
        number("digit", i, changed)
        swaps = [j for j in digits if j+1 in digits and value[j] != value[j+1]]
        if swaps:
            j = rng.choice(swaps)
            number("transpose", i, value[:j] + value[j:j+2][::-1] + value[j+2:])
        if "0" in value[1:]:
            number("zero", i, value[:1] + value[1:].replace("0", "", 1))
        if measures[rows[i]["measure"]]["unit"] == "percent":
            for kind, factor in (("rate10", 10), ("rate100", 100), ("fraction", Decimal(".01"))):
                number(kind, i, Decimal(value) * factor)
    for i in refs:
        if rows[i]["value"].startswith("-"):
            number("sign", i, rows[i]["value"][1:])
    for i in sample([i for i in refs if "page" in checks[refs[i]]]):
        trial("page", i, {}, refs[i], {"page": checks[refs[i]]["page"] + rng.choice([-1, 1])})
    for (doc, page), count in Counter((c["doc"], c.get("page")) for c in checks).items():
        if page and 5 <= count < len(checks):
            pool = [c for c in checks if (c["doc"], c["page"]) == (doc, page)]
            for n in range(5, count + 1):
                trial("one page", 0, {}, proof_edit={"checks": rng.sample(pool, n)})

    if name == "tx/taxes":
        cities = [p for p in places if registry.place(p).kind == "city"]
        counties = defaultdict(list)
        for p in cities:
            for county in registry.place(p).counties:
                counties[county].append(p)
        for kind, pairs in [
            ("swapped", list(zip(cities, cities[1:]))),
            ("neighbor", [(a, b) for group in counties.values() for a, b in zip(group, group[1:])]),
            ("namesake", [(a, a.replace("tx/", "tx/schools/")) for a in cities])]:
            choices = [(a, b) for a, b in pairs if b in places and rows[places[a]]["value"] != rows[places[b]]["value"]]
            for a, b in sample(choices, 5):
                trial(kind, places[a], {"place": b}, swap=(a, b, places[b]))

    if len(rows) < 500:
        for i in sample([i for i in refs if i+1 < len(rows) and rows[i]["period"] == rows[i+1]["period"]
                         and rows[i]["measure"] == rows[i+1]["measure"]]):
            number("next row", i, rows[i+1]["value"])
        for i in sample([i for i in refs if rows[i]["period"].startswith("FY")]):
            r = rows[i]
            prior = index.get((r["place"], r["measure"], f'FY{int(r["period"][2:])-1}', r["category"]))
            if prior is not None:
                number("last year", i, rows[prior]["value"])
        for i in sample([i for i in refs if rows[i]["category"]]):
            r = rows[i]
            total = index.get((*key(r)[:3], ""))
            if total is not None:
                number("total as part", i, rows[total]["value"])
            trial("omitted", i, None, refs[i])
            trial("duplicate", i, {"category": r["category"] + " services"}, refs[i], duplicate=True)
        for i in sample([i for i in refs if not rows[i]["category"]]):
            period = rows[i]["period"]
            wrong = period[:-4] + str(int(period[-4:]) - 1)
            trial("year", i, {"period": wrong}, refs[i], {"period": wrong})
        if rows[0]["period_type"] == "calendar_year":
            for i in sample(list(refs)):
                period = "FY" + rows[i]["period"]
                trial("calendar", i, {"period_type": "fiscal_year", "period": period}, refs[i], {"period": period})
    for m, spec in measures.items():
        if spec["basis"] == "enacted_budget":
            trial("spent", 0, {}, measure=(m, {"label": "Money spent on " + spec["label"].lower()[:58]}))
        unit = "usd" if spec["unit"] != "usd" else "count"
        trial("count as usd" if spec["basis"] == "count" else "unit", 0, {}, measure=(m, {"unit": unit}))
    if meta.get("year_ends"):
        for end in ("06-30", "09-30", "12-31"):
            if end != meta["year_ends"]:
                trial("year end", 0, {}, about={"year_ends": end})
    years = sorted(set(r["period"] for r in rows))
    trial("coverage", 0, {}, about={"covers": f"Annual figures for {int(years[0].lstrip('FY')[:4])-1} through {years[-1].lstrip('FY')[:4]}."})

    if name.startswith("az/"):
        for label, printed in [("2025-26", "1,966,887"), ("2024-25", "3,276,401")]:
            trial("sign", 0, {"value": printed.replace(",", "")}, spot={"as_printed": printed},
                  extra=(107, "Levy adjustments " + label, label, "-" + printed, 1))
        for i in sample([i for i in refs if rows[i]["measure"] != "collected"]):
            number("column", i, rows[i+1]["value"])
        for i in sample([i for i in refs if i+3 < len(rows)]):
            number("other print", i, rows[i+3]["value"], near=f"{int(rows[i]['period'][2:])-2}-{int(rows[i]['period'][-2:])-1}")
    if name == "tx/marfa/taxes":
        for i in sample(list(range(0, len(rows), 3))):
            number("column", i, rows[i+2]["value"], cell=checks[refs[i+2]]["cell"])
    if name == "id/boise/budget":
        i = next(i for i in refs if rows[i]["category"] == "Airport")
        number("subtotal", i, "764588048", near="total enterprise Funds")
        number("subtotal", i, "401151321", near="total tax Funds")
        number("subtotal", i, "69161026", near="total other Funds")
        for page, label, printed in [(35, "Departmental revenue", "37,404"), (36, "Development fees", "23,633"),
                                     (41, "Internal charges", "18,036"), (42, "Liquor tax", "3,986")]:
            trial("thousands", 0, {"value": printed.replace(",", "")}, spot={"times": 1},
                  extra=(page, label, "Revenue", printed, 1000))
    if name == "or/portland/budget":
        for label, right, wrong in [("Principal", "380,000", "270,000"), ("Interest", "96,143", "282,897"),
                                    ("Debt service", "476,143", "552,897")]:
            trial("proposal", 0, {"value": wrong.replace(",", "")}, spot={"as_printed": wrong},
                  extra=(162, label + " on the 2022 Series B bond", "2026/27", right, 1))


def run(job):
    name, full = job
    original = source.PLACES / name
    rng = random.Random(f"{SEED}/{name}")
    others = {k: v for k, v in check.survey().items() if k not in SOURCES}
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp).resolve()
        folder = root / "places" / name
        shutil.copytree(original, folder)
        for other in others:
            # The check reads neighbors that share a measure, and those of its own state that hold the same kind of number.
            if not other.startswith("us/") and (others[other]["same_as"] or other.split("/")[0] == name.split("/")[0]):
                shutil.copytree(source.PLACES / other, root / "places" / other)
        (root / "cache/documents").mkdir(parents=True)
        proof = json.loads((folder / "proof.json").read_text())
        for doc in proof["documents"]:
            sha = doc["sha256"]
            cached = source.CACHE / "documents" / sha
            if hashlib.sha256(cached.read_bytes()).hexdigest() != sha:
                raise ValueError(f"Bad cache for {name}, {doc['id']}")
            (root / "cache/documents" / sha).symlink_to(cached.resolve())
        with patch.object(source, "PLACES", root / "places"), patch.object(source, "CACHE", root / "cache"), \
             patch.object(documents, "_sheet", cached_sheet), patch.object(online, "_linked", return_value=None):
            return exercise(name, folder, others, proof, rng, full)


def exercise(name, folder, others, proof, rng, full):
    meta = json.loads((folder / "source.json").read_text())
    path = folder / ("entries.csv" if (folder / "entries.csv").exists() else "figures.csv")
    with path.open(newline="") as stream:
        rows = list(csv.DictReader(stream))
    records = []

    def sample(items, limit=None):
        count = limit or (1 if len(rows) > 500 else 3)
        return rng.sample(items, min(len(items), 12 if full else count))

    def evaluate(kind, variant, target, table, about, evidence, baseline=None):
        with path.open("w", newline="") as stream:
            writer = csv.DictWriter(stream, list(rows[0]), lineterminator="\n")
            writer.writeheader()
            writer.writerows(table)
        for file, data in (("source", about), ("proof", evidence)):
            (folder / (file + ".json")).write_text(json.dumps(data, indent=1, ensure_ascii=False))
        signature = hashlib.sha256(path.read_bytes() + (folder / "proof.json").read_bytes()
                                   + (folder / "source.json").read_bytes()).hexdigest()[:16]
        if signature in seen:
            return
        seen.add(signature)
        result = inspect(folder, others)
        warnings = Counter((f.rule, f.says) for f in result.looks if f.rule not in report.MILD)
        if baseline is None:
            if result.fixes:
                raise ValueError((name, kind, result.fixes))
            records.append((name, kind, variant, target, "clean", list(warnings.elements()), signature))
            return warnings
        found = [f.rule for f in result.fixes] or [rule for rule, _ in (warnings - baseline).elements()]
        outcome = "refused" if result.fixes else "warned" if found else "missed"
        records.append((name, kind, variant, target, outcome, sorted(set(found)), signature))

    seen = set()
    clean = evaluate("original", "control", 0, rows, meta, proof)

    def trial(kind, i, edit, j=None, spot=None, *, swap=None, duplicate=False, about=None,
              measure=None, proof_edit=None, extra=None):
        table, data, evidence = rows.copy(), deepcopy(meta), deepcopy(proof)
        baseline = clean
        checks = evidence.get("checks", [])
        if extra:
            page, label, near, printed, times = extra
            data["measures"]["detail"] = dict(data["measures"][rows[0]["measure"]], label=label, definition=label)
            i, j = len(table), len(checks)
            value = str(int(printed.replace(",", "")) * times)
            base = rows[3] if near == "2024-25" else rows[0]
            table.append(dict(base, measure="detail", value=value))
            as_printed = f"({printed[1:]})" if printed.startswith("-") else printed
            checks.append(dict(measure="detail", doc=base["doc"], period=base["period"],
                               page=page, near=near, as_printed=as_printed, times=times))
            baseline = evaluate(kind, "control", label, table, data, evidence)
        if measure:
            data["measures"][measure[0]].update(measure[1])
        if about:
            data.update(about)
        if duplicate:
            table.append(dict(table[i], **edit))
        elif edit is None:
            del table[i]
        else:
            table[i] = dict(table[i], **edit)
        if swap:
            a, b, other = swap
            table[other] = dict(table[other], place=a)
        target = extra[1] if extra else measure[0] if measure else i+2
        if edit != {} or about or measure:
            evaluate(kind, "source" if about or measure else "table", target, table, data, evidence, baseline)
        if swap:
            mapping = {a: b, b: a}
            ids = evidence["replay"]["places"]
            for code, place in ids.items():
                ids[code] = mapping.get(place, place)
            for c in checks:
                c["place"] = mapping.get(c["place"], c["place"])
        elif proof_edit:
            evidence.update(proof_edit)
        elif "text" in rows[0] or measure or about:
            # These claims can only be repeated in the document description.
            if measure:
                claim = f'{measure[0]}: {next(iter(measure[1].values()))}'
            elif about:
                claim = about.get("covers") or f'Fiscal year ending {about["year_ends"]}.'
            else:
                claim = f'{table[i]["date"]}. {table[i]["text"].split(". ")[0]}.'
                if kind == "side":
                    added = set(entries.vote(table[i]["text"]).names["yes"]) - set(entries.vote(rows[i]["text"]).names["yes"])
                    claim = f'Council minutes. {added.pop()} voted yes.'
                if kind == "page":
                    claim = "Council minutes. " + table[i]["where"]
            doc = next(d for d in evidence["documents"] if d["id"] == table[i]["doc"])
            doc["official"] = f'{data["publisher"]}. {claim}'
        elif j is None:
            return
        elif duplicate:
            checks.append(dict(checks[j], **edit))
        elif edit is None:
            del checks[j]
        else:
            checks[j].update(spot)
        variant = "proof" if edit == {} and not (measure or about) else "both"
        evaluate(kind, variant, target, table, data, evidence, baseline)

    examples(name, rows, meta, proof, sample, rng, trial)
    return records


def ready(name):
    """Is this source here, with every document it needs?"""
    path = source.PLACES / name / "proof.json"
    return path.is_file() and all((kept := source.kept_document(d)) and kept.is_file() for d in json.loads(path.read_text(encoding="utf-8"))["documents"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", nargs="*", help="source ids under places/ (default: all nine examples)")
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--json", type=Path, help="write individual decisions")
    args = parser.parse_args()
    start = monotonic()
    here = [s for s in args.sources or SOURCES if ready(s)]
    print(f"{len(here)} sources. " + (f"Not here, or without their documents: {', '.join(s for s in args.sources or SOURCES if s not in here)}." if len(here) < len(args.sources or SOURCES) else ""))
    with ProcessPoolExecutor(max_workers=4) as pool:
        records = [row for group in pool.map(run, [(s, args.full) for s in here]) for row in group]
    if args.json:
        args.json.write_text(json.dumps(records, indent=1, ensure_ascii=False) + "\n")
    counts = defaultdict(Counter)
    for name, kind, variant, target, outcome, findings, signature in records:
        if outcome != "clean":
            counts[kind][outcome] += 1
    print("Kind             Planted Refused Warned Missed")
    for kind, c in sorted(counts.items()) + [("Total", sum(counts.values(), Counter()))]:
        print(f"{kind:16} {sum(c.values()):7} {c['refused']:7} {c['warned']:6} {c['missed']:6}")
    print(f"{len(records)} checks including controls, 0 errors, seed {SEED}, {monotonic()-start:.1f} s")
    all_kinds = sum(counts.values(), Counter())
    if not all_kinds:
        sys.exit("Nothing was planted, so this says nothing about our checks. ./civic check --online tx/taxes fetches one document it can use.")
    if all_kinds["missed"] * 20 > sum(all_kinds.values()):
        sys.exit("More than 5 in 100 mistakes got through.")


if __name__ == "__main__":
    main()
