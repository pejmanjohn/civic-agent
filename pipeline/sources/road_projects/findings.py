"""First listed vs later listed amounts and a small completion check."""

import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
import prices  # noqa: E402

data = json.loads((HERE / "projects.json").read_text())
meta = json.loads((HERE / "source.json").read_text())
for k in (
    "M00500R",
    "M00400R",
    "M00600R",
    "M00800R",
    "M00900R",
    "L4000054",
    "809936Z",
    "L1000110",
    "L1100101",
    "L2000201",
    "L2000234",
    "L1000199",
    "0BI4001",
):
    rows = data[k]["history"]
    first = rows[0]
    end = next(r for r in rows if r["year"] == 2025)
    baseline = prices.adjust(
        first["dollars"], first["year"], end["year"], "calendar_year"
    )
    print(
        k,
        first["year"],
        first["dollars"],
        end["dollars"],
        rows[-1]["dollars"],
        "growth",
        round(100 * (end["dollars"] / first["dollars"] - 1), 2),
        "CPI baseline",
        round(baseline),
        "real change",
        round(100 * (end["dollars"] / baseline - 1), 2),
    )
for pin, line in [("M00500R", 18), ("M00600R", 19), ("M00400R", 20)]:
    values = {r["year"]: r["dollars"] for r in data[pin]["history"]}
    extra = data[f"2022NL1 line {line}"]["history"][0]
    print(
        pin,
        "2021 to 2022 change",
        values[2022] - values[2021],
        "package",
        extra["dollars"],
    )
completed = []
for x in meta["agencies"]:
    if x["measure"] == "wsdot_completion":
        pin = x["pin"]
        first = data[pin]["history"][0]
        completed.append((abs(x["dollars"] - first["dollars"]), first["dollars"]))
        print(
            pin,
            first["year"],
            first["dollars"],
            x["year"],
            x["dollars"],
            100 * (x["dollars"] / first["dollars"] - 1),
            prices.adjust(first["dollars"], first["year"], x["year"], "calendar_year"),
        )
for pct in (5, 10):
    print(
        "within",
        pct,
        "percent",
        sum(delta * 100 <= pct * start for delta, start in completed),
        "of",
        len(completed),
    )
print(
    "totals",
    sum(len(p["history"]) for p in data.values()),
    sum(m["pages"] for m in meta["lists"].values()),
    sum(len(m["totals"]) for m in meta["lists"].values()),
    sum(len(m["differences"]) for m in meta["lists"].values()),
)
