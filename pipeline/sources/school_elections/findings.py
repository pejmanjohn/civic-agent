"""Reproduce the resident comparisons from contract files without accessing the build."""

import collections
import csv
import gzip
import json
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import prices  # noqa: E402


def school(y):
    return f"{y}-{(y + 1) % 100:02d}"


def read(source):
    with gzip.open(HERE.parent / source / "figures.csv.gz", "rt") as stream:
        for r in csv.DictReader(stream):
            if r["government_id"].startswith("school:"):
                yield (
                    (
                        r["government_id"][7:],
                        r["measure_id"],
                        r["period"],
                        r["category"],
                    ),
                    float(r["value"]),
                )


def analyze():
    elections = json.loads(gzip.decompress((HERE / "elections.json.gz").read_bytes()))
    elections = [r for r in elections if not r["duplicate_of"]]
    bonds = [r for r in elections if r["type"] == "BO"]
    reported = [
        v
        for (_, m, _, c), v in read("school_elections")
        if m == "school_ballot_yes" and " Bond" in c
    ]
    assert sorted(reported) == sorted(r["yes_percent"] for r in bonds)
    print(
        "bonds",
        len(bonds),
        collections.Counter(r["passed"] for r in bonds),
        sum(bool(r["returns"]) for r in bonds),
    )
    print("ospi", collections.Counter(r["ospi_flag"] for r in bonds))
    print(
        "bonds by result status",
        collections.Counter((r["result_status"], r["passed"]) for r in bonds),
    )
    for share in [60, 55, 50]:
        win = [r for r in bonds if r["yes_percent"] >= share and r["yes_percent"] > 50]
        print(
            "share", share, len(win), "failed", sum(r["passed"] is False for r in win)
        )
        if share == 60:
            continue
        changed = [r for r in win if not r["clears_share"]]
        print(
            "new",
            len(changed),
            len(set(r["code"] for r in changed)),
            sum(r["amount"] for r in changed),
        )
    print(
        "bond majority failures by year",
        sorted(
            collections.Counter(
                r["date"][:4]
                for r in bonds
                if r["yes_percent"] > 50 and r["passed"] is False
            ).items()
        ),
    )
    print(
        "vote matched only",
        collections.Counter(
            r["passed"] for r in bonds if r["returns"] and r["yes_percent"] > 50
        ),
    )
    print(
        "levies",
        collections.Counter(r["passed"] for r in elections if r["type"] != "BO"),
    )
    ops = collections.defaultdict(list)
    for r in elections:
        if r["type"] in ("M&O", "ENRICH"):
            ops[r["code"], int(r["date"][:4])].append(r)
    finance = dict(read("school_finance"))
    tax = dict(read("property_tax"))
    cases = []
    others = []
    for (code, y), attempts in sorted(ops.items()):
        if not 2014 <= y <= 2024 or not any(r["passed"] is False for r in attempts):
            continue
        attempts.sort(key=lambda r: r["date"])

        def get(m, t, cat=""):
            return finance.get((code, "school_" + m, school(t), cat))

        def billed(t, cat=""):
            return tax.get((code, "property_tax_own_levy", str(t), cat))

        a, b = y - 1, y + 1
        values = [
            (
                get("spending", t),
                get("staff", t),
                get("enrollment", t),
                get("spending_per_student", t),
            )
            for t in (a, b)
        ]
        for t, (sp, staff, en, pp) in zip((a, b), values):
            assert abs(sp / en - pp) < 1
            if staff is None and t < 2019:
                continue
            total = sum(
                v
                for (g, m, p, c), v in finance.items()
                if g == code and m == "school_staff" and p == school(t) and c
            )
            assert abs(total - staff) < 0.1, (code, t, total, staff)
        case = dict(
            code=code,
            district=attempts[0]["district"],
            year=y,
            periods=[school(a), school(b)],
            cpi_factor=prices.adjust(1, school(a), school(b), "school_year"),
            price_note=prices.price_note(school(a), school(b)),
            passed=[r["passed"] for r in attempts],
            dates=[r["date"] for r in attempts],
            matched=[bool(r["returns"]) for r in attempts],
            votes=[r["yes_percent"] for r in attempts],
            before=values[0],
            after=values[1],
            tax=[(billed(t), billed(t, "Enrichment levy")) for t in (y, y + 1)],
        )
        if y < 2018 or len(attempts) < 2 or any(case["passed"]):
            others.append(case)
            continue
        cases.append(case)
        print(code, y, case["district"], case["votes"], case["tax"], values)
    for i, name in enumerate(
        ("general fund", "staff", "students", "spending per student")
    ):
        changes = [r["after"][i] / r["before"][i] - 1 for r in cases]
        print(
            name,
            len(changes),
            sum(x < 0 for x in changes),
            statistics.median(changes),
            sum(r["before"][i] for r in cases),
            sum(r["after"][i] for r in cases),
        )
    for c in ("before", "after"):
        print(
            c,
            "weighted per pupil",
            sum(r[c][0] for r in cases) / sum(r[c][2] for r in cases),
        )
    if not all(all(r["matched"]) for r in cases):
        raise ValueError("Recheck all repeated losses")
    for group in (
        cases,
        [r for r in cases if r["tax"][1][1] is None],
        [r for r in cases if not r["price_note"]],
        cases + others,
        [r for r in others if r["passed"] == [False, True] and r["year"] >= 2020],
        [r for r in cases + others if r["year"] >= 2020],
    ):
        print(
            "Enrichment line absent",
            sum(r["tax"][1][1] is None for r in group),
            "of",
            len(group),
            "district-years in",
            len(set(r["code"] for r in group)),
            "districts",
        )
        for i, name in enumerate(("spending", "staff", "students", "per student")):
            changes = [
                r["after"][i] / r["before"][i] / (r["cpi_factor"] if i in (0, 3) else 1)
                - 1
                for r in group
                if r["before"][i] is not None
            ]
            print(
                "real",
                name,
                len(changes),
                sum(x < 0 for x in changes),
                statistics.median(changes),
            )
    (HERE / "levy_followup.json").write_text(
        json.dumps(
            dict(
                columns=[
                    "General fund spending",
                    "Staff FTE",
                    "Enrollment FTE",
                    "Spending per student",
                ],
                tax_columns=["Total district levy billed", "Enrichment levy billed"],
                tax_years=["Election year", "Following year"],
                cases=cases,
                other_years_with_a_loss=others,
            ),
            indent=2,
        )
        + "\n"
    )
    return cases


if __name__ == "__main__":
    analyze()
