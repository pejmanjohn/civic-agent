"""What Washington takes out of pay for Paid Family and Medical Leave and WA Cares. Needs pdftotext.

The state calls these premiums, not taxes, and keeps them out of its tax totals. The most an employer can take out of pay
is the rate times the worker's part. Some employers pay the worker's part, and some people are exempt from WA Cares.
"""
import re
import subprocess
import sys
from datetime import date
from html import unescape
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
FILES = {
    "2019 law": "https://lawfilesext.leg.wa.gov/biennium/2019-20/Htm/Bills/Session%20Laws/House/1399-S.SL.htm",
    "2025 report": "https://esd.wa.gov/media/pdf/4283/2025-annual-paid-family-and-medical-leave-report-finalpdf/download?inline=",
    "rates": "https://esd.wa.gov/media/pdf/5340/paid-leave-program-solvency-and-integrity-4pdf/download?inline=",
    "WA Cares law": "https://app.leg.wa.gov/RCW/default.aspx?cite=50B.04.080",
    "WA Cares today": "https://wacaresfund.wa.gov/employers",
}
RATES = {2019: 0.40, 2020: 0.40, 2021: 0.40, 2022: 0.60, 2023: 0.80, 2024: 0.74, 2025: 0.92, 2026: 1.13}


def words(name):
    raw = fetch(FILES[name])
    if raw.startswith(b"%PDF"):
        raw = subprocess.run(["pdftotext", "-layout", "-", "-"], input=raw, capture_output=True, check=True).stdout
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", raw.decode("utf-8", "replace"))).split())


def says(name, page, sentence):
    check(f"{name} still says {sentence!r}", sentence in page, True)


def main():
    page = {name: words(name) for name in FILES}
    law = page["2019 law"]
    says("2019 law", law, "ending December 31, 2020, the total premium rate shall be four-tenths of one percent")
    says("2019 law", law, "premium rate for family leave benefits shall be equal to one-third of the total premium rate")
    says("2019 law", law, "up to forty-five percent of the full amount of the premium required")
    # All of the family third and 45 percent of the medical two-thirds.
    worker = {2019: 100 * (1 / 3 + 0.45 * 2 / 3), 2020: 100 * (1 / 3 + 0.45 * 2 / 3)}
    says("2025 report", page["2025 report"], "This means employees contributed 71.52% and employers contributed 28.48% towards the total premium for 2025")
    says("2025 report", page["2025 report"], "This translates to employees contributing 71.43% and employers contributing 28.57%")
    worker |= {2025: 71.52, 2026: 71.43}
    chart = page["rates"][page["rates"].index("History of Washington Paid Leave premium rates"):][:900]
    printed = sorted(float(n) for n in re.findall(r"(\d\.\d\d)%", chart))
    check("premium rates in Figure 1", printed, sorted(RATES.values()))
    says("rates", page["rates"], "In 2019 and 2020, statute set the rate at 0.4%")
    says("WA Cares law", page["WA Cares law"], "beginning July 1, 2023, the employment security department shall assess")
    says("WA Cares law", page["WA Cares law"], "The initial premium rate is .58 percent of the individual's wages")
    says("WA Cares law", page["WA Cares law"], "at a rate no greater than .58 percent")
    # The law lets the rate drop from 2026 on. The program's own page has the rate in force.
    says("WA Cares today", page["WA Cares today"], "The premium is 0.58% of an employee")

    rows = []

    def add(measure, year, value):
        rows.append(dict(government_id="wa", measure_id=measure, category="", period_type="calendar_year", period=str(year), value=round(value, 4),
                         status="final", data_through=""))

    for year, rate in RATES.items():
        add("paid_leave_rate", year, rate)
    for year, share in worker.items():
        add("paid_leave_worker_part", year, share)
    for year in range(2019, 2027):   # July 2023 is the first month
        if year != 2023:
            add("wa_cares_rate", year, 0.58 if year > 2023 else 0.0)
    measures = [
        dict(id="paid_leave_rate", source_id=SID, label="Paid Family and Medical Leave premium, employer and worker together", unit="percent", basis="context",
             definition="Percent of pay, up to the Social Security wage limit. Employment Security Department, Paid Leave solvency report, Figure 1."),
        dict(id="paid_leave_worker_part", source_id=SID, label="The part of the Paid Leave premium that can come out of pay", unit="percent", basis="context",
             definition="Percent of the whole premium. For 2019 and 2020 it is worked out from chapter 13, Laws of 2019: all of the family third and 45 percent of the "
                        "medical two-thirds. For 2025 and 2026 it is printed in the 2025 annual report. Employers may choose to pay it."),
        dict(id="wa_cares_rate", source_id=SID, label="WA Cares premium", unit="percent", basis="context",
             definition="Percent of all pay, with no wage limit, all from the worker. RCW 50B.04.080. It began July 1, 2023, so 2023 has no full-year rate here."),
    ]
    source = dict(
        id=SID, title="Premiums taken out of pay in Washington", publisher="Washington Employment Security Department and Washington Legislature",
        url=FILES["rates"], files=FILES, retrieved_at=date.today().isoformat(), data_through="2026", update_cadence="Paid Leave rates change every January",
        covers="Premium rates for Paid Family and Medical Leave since 2019 and for WA Cares, the state's long-term care insurance, since July 2023.",
        leaves_out="Workers' compensation premiums, federal taxes, and what each employer really takes out. The worker's part for 2021 to 2024 is not included.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for year in (2019, 2025, 2026):
        print(year, "worker pays", round(10 * (RATES[year] * worker[year] / 100 + (0.58 if year > 2023 else 0)), 2), "of every $1,000 of pay")


if __name__ == "__main__":
    main()
