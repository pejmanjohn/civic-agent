"""What Washington's public pension plans hold and promise, who is paid, who pays in, and what two new laws change.

Needs pdftotext and SSL_CERT_FILE. Everything is from official documents: the Department of Retirement Systems' annual
report for the year that ended in June 2026, its table of contribution rates, the State Actuary's valuation, cost
estimates and studies, the State Investment Board's report for June 2026, and two state budget documents. Tables are
checked against their printed totals. The share of promises set aside is the one in the annual report: what the plan's
investments were worth on June 30, divided by the cost today of the pensions already earned. The State Actuary spreads
investment gains and losses over several years, so its percentages for the same day are different.
"""
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from html import unescape
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
LEG = "https://leg.wa.gov/"
FILES = {
    "annual report": "https://www.drs.wa.gov/wp-content/uploads/2026/10/2026-ACFR-Document-102226.pdf",
    "contribution rates": "https://www.drs.wa.gov/employer/ch6/",
    "valuation": LEG + "media/hfnjazfd/2025avr.pdf",
    "2025 law": "https://fnspublic.ofm.wa.gov/FNSPublicSearch/GetPDF?packageID=75036",
    "2026 law": "https://fnspublic.ofm.wa.gov/FNSPublicSearch/GetPDF?packageID=77672",
    "old police and fire plan": "https://app.leg.wa.gov/committeeschedules/Home/Document/289864",
    "old plans since 1990": LEG + "media/yveha231/2010ra.pdf",
    "risk": LEG + "studies-audits-and-reports/actuarial-reporting/pensions/funding/pension-risk-assessment/",
    "yearly returns": LEG + "studies-audits-and-reports/actuarial-reporting/pensions/supporting-information/return-on-investment/",
    "returns to June 2026": "https://www.sib.wa.gov/docs/reports/quarterly/qr063026.pdf",
    "April 2026 outlook": "https://erfc.wa.gov/sites/default/files/2026-04/20260422_Enacted_Sup_BO_Adopted.pdf",
    "governor's plan": "https://ofm.wa.gov/wp-content/uploads/2026/12/WA-Governors_2027-29_Proposed_Budget_Full.pdf",
}
# The first seven names are also used in the state_debt source.
PLANS = {
    "PERS Plan 1": "Public employees (PERS) Plan 1",
    "PERS Plan 2/3": "Public employees (PERS) Plan 2/3",
    "TRS Plan 1": "Teachers (TRS) Plan 1",
    "TRS Plan 2/3": "Teachers (TRS) Plan 2/3",
    "PSERS Plan 2": "Public safety employees (PSERS) Plan 2",
    "LEOFF Plan 1": "Law enforcement officers and firefighters (LEOFF) Plan 1",
    "LEOFF Plan 2": "Law enforcement officers and firefighters (LEOFF) Plan 2",
    "SERS Plan 2/3": "School employees (SERS) Plan 2/3",
    "WSPRS Plan 1/2": "State Patrol (WSPRS) Plan 1/2",
}
BANDS = ["0-500", "501-1,000", "1,001-1,500", "1,501-2,000", "2,001-2,500", "2,501-3,000", "3,001-3,500", "3,501-4,000", "4,001+"]
MONTHLY = {"$1,000 or less": 2, "$1,001 to $2,000": 2, "$2,001 to $3,000": 2, "$3,001 to $4,000": 2, "Over $4,000": 1}
SERVICE = ["5 to 10 years", "11 to 15 years", "16 to 20 years", "21 to 25 years", "26 to 30 years", "31 years or more"]
# The columns of the yearly statement, page by page. Workers' own investment accounts are not pensions, so they are left out.
COLUMNS = [["PERS Plan 1", "PERS Plan 2/3", "", "SERS Plan 2/3", ""], ["PSERS Plan 2", "TRS Plan 1", "TRS Plan 2/3", "", "LEOFF Plan 1"],
           ["LEOFF Plan 2", "WSPRS Plan 1/2", "JRS", "JRF"]]


def words(raw, *how):
    return subprocess.run(["pdftotext", *how, "-", "-"], input=raw, capture_output=True, check=True).stdout.decode()


def read(name):
    raw = fetch(FILES[name])
    if raw.startswith(b"%PDF"):
        return words(raw, "-layout")
    text = re.sub(r"(?s)<(script|style).*?</\1>", "", raw.decode())
    return unescape(re.sub(r"<[^>]+>", " ", re.sub(r"</(tr|p|div|h\d|li)>", "\n", text)))


def numbers(text):
    """Printed amounts. A dash is zero and parentheses are below zero."""
    return [0.0 if d else (-1 if a else 1) * float(n.replace(",", ""))
            for a, n, d in re.findall(r"(\()?\$?\s*(\d[\d,]*(?:\.\d+)?)\)?%?|([—–])", text)]


def after(text, start, size=6000):
    return text[text.index(start):][:size]


def line(text, label, count):
    found = numbers(re.search(rf"^[ \t]*{label}[ \t$]+(.*)$", text, re.M)[1])
    check(f"{label} columns", len(found), count)
    return found


def close(label, actual, expected, gap):
    if abs(actual - expected) > gap:
        raise ValueError(f"{label}: {actual} is not {expected}")


def has(label, text, sentence):
    check(label, sentence in re.sub(r"\s+", " ", text), True)


def main():
    with ThreadPoolExecutor(6) as pool:
        doc = dict(zip(FILES, pool.map(read, FILES)))
    report, rows = doc["annual report"], []

    def add(measure, period, value, category="", period_type="fiscal_year", status="final"):
        rows.append(dict(government_id="wa", measure_id=measure, category=category, period_type=period_type, period=str(period),
                         value=value, status=status, data_through=""))

    # What each plan holds and what it has promised, for ten years. The report prints the share too.
    held, owed = {}, {}
    for plan in PLANS:
        parts = re.split(rf"{re.escape(plan)}: Schedule of Net Pension Liability\n", report)[1:3]
        check(f"{plan} tables", len(parts), 2)
        for part, newest in zip(parts, (2026, 2021)):
            check(f"{plan} dates", re.findall(r"6/30/(\d{4})", part[:900])[:5], [str(newest - i) for i in range(5)])
            promised, assets = line(part, "Total Pension Liability", 5), line(part, "Plan Fiduciary Net Position¹?", 5)
            printed = numbers(re.search(r"^Liability\s+(.*%.*)$", part, re.M)[1])
            for i in range(5):
                close(f"{plan} {newest - i}", 100 * assets[i] / promised[i], printed[i], 0.006)
                held[plan, newest - i], owed[plan, newest - i] = 1000 * assets[i], 1000 * promised[i]
    for (plan, year), amount in held.items():
        add("pension_held", f"FY{year}", amount, PLANS[plan])
        add("pension_promised", f"FY{year}", owed[plan, year], PLANS[plan])
    for year in range(2017, 2027):
        add("pension_held", f"FY{year}", sum(held[p, year] for p in PLANS))
        add("pension_promised", f"FY{year}", sum(owed[p, year] for p in PLANS))
    # What changed the promises of the two old plans besides time: benefits in 2022 and assumptions in 2026.
    raised = cheaper = 0
    for plan in ("PERS Plan 1", "TRS Plan 1"):
        part = re.split(rf"{plan}: Schedule of Changes in Net Pension Liability\n", report)[1][:6000]
        check(f"{plan} changes", re.findall(r"6/30/(\d{4})", part[:900])[:5], [str(year) for year in range(2026, 2021, -1)])
        raised += line(part, "Changes of Benefit Terms", 5)[4]
        cheaper -= line(part, "Changes in Assumptions", 5)[0]
    check("changes to the old plans", (raised, cheaper), (1942269, 560551))
    add("pension_old_plans_changed", "FY2022", 1000 * raised, "Expected raises counted for the first time")
    add("pension_old_plans_changed", "FY2026", 1000 * cheaper, "Less, because assumptions changed")
    has("expected raises", report, "these ad hoc adjustments are substantively automatic under GASB 67 requirements")
    has("size of the expected raises", report, "we assume all annuitants receive an annual 2.0% increase to benefits unless otherwise receiving larger increases under current law")
    # The same promises if the investments earn 1 point less each year.
    # This table is beside a column of text, so the plan's name can come late in the line.
    table = after(report, "Discount Rate Sensitivity", 6000)
    for plan in PLANS:
        low, now, high = numbers(re.search(rf"{re.escape(plan)}\s+\$(.*)$", table, re.M)[1])
        close(f"{plan} gap", 1000 * now, owed[plan, 2026] - held[plan, 2026], 1500)
        check(f"{plan} order", low > now > high, True)
        add("pension_promised_if_lower", "FY2026", held[plan, 2026] + 1000 * low, PLANS[plan])

    # People, by plan and by what they get.
    table = after(report, "Number of Participating Members\nAs of June 30, 2026", 6000)
    total = line(table, "Total", 5)
    count, old_workers = [0] * 5, 0
    for name in (*(f"{s} Plan {n}" for s, n in (("PERS", 1), ("PERS", 2), ("PERS", 3), ("SERS", 2), ("SERS", 3), ("PSERS", 2), ("TRS", 1), ("TRS", 2),
                                               ("TRS", 3), ("LEOFF", 1), ("LEOFF", 2), ("WSPRS", 1), ("WSPRS", 2))), "JRS", "JRF"):
        row = line(table, name, 5)
        count = [a + b for a, b in zip(count, row)]
        if name in ("PERS Plan 1", "TRS Plan 1"):
            old_workers += row[2] + row[3]
        if name == "LEOFF Plan 1":
            add("pension_people", "FY2026", row[0], "Paid by the old police and firefighter plan")
    check("people", count, total)
    check("people across", sum(total[:4]), total[4])
    add("pension_people", "FY2026", total[0], "Paid a pension")
    add("pension_people", "FY2026", total[1], "Left the job, pension still to come")
    add("pension_people", "FY2026", total[2] + total[3], "Working")
    add("pension_people", "FY2026", old_workers, "Working, in the old plans for teachers and public employees")

    sizes, big = [0] * len(BANDS), 0
    recipients = report[re.search(r"Schedules of Benefit Recipients by Type of Benefit\s+PERS Plan 1\s", report).start():]
    for plan in ("PERS Plan 1", "PERS Plan 2", "PERS Plan 3", "SERS Plan 2", "SERS Plan 3", "PSERS Plan 2", "TRS Plan 1", "TRS Plan 2", "TRS Plan 3",
                 "LEOFF Plan 1", "LEOFF Plan 2", "WSPRS Plan 1", "WSPRS Plan 2"):
        part = re.split(rf"^\s*{plan}\n", recipients, maxsplit=1, flags=re.M)[1][:7000]
        has(f"{plan} year", part[:200], "For the 12 Months Ended June 30, 2025")
        found = [numbers(re.search(rf"^[ \t$]*{re.escape(b)}[³]?[ \t]+(.*)$", part, re.M)[1])[0] for b in BANDS]
        check(f"{plan} recipients", sum(found), numbers(re.search(r"^\s*Totals\s+(.*)$", part, re.M)[1])[0])
        sizes = [a + b for a, b in zip(sizes, found)]
        if plan.startswith(("LEOFF", "WSPRS")):
            big += found[-1]
    valuation = doc["valuation"]
    summary = after(valuation, "Retirees and Beneficiaries", 900)
    check("recipients", sum(sizes), line(summary, "Number", 2)[0])
    start = 0
    for label, bands in MONTHLY.items():
        add("pension_recipients_by_size", "FY2025", sum(sizes[start:start + bands]), label)
        start += bands
    add("pension_recipients_by_size", "FY2025", sum(sizes))
    add("pension_over_4000_police_fire", "FY2025", big)
    average = line(summary, "Average Annual Benefit", 2)
    check("average pension", average, [28612, 27700])
    add("pension_average", "FY2025", average[0])
    has("workers' pay", valuation, "Average Annual Salary $93,174")
    add("pension_average_pay", "FY2025", 93174)

    # The State Actuary's own share for the two old plans, which spreads investment gains and losses over several years.
    table = after(valuation, "Funded Status on an Actuarial Value Basis", 4000)
    shares = [int(n) for n in re.findall(r"(\d+)%", re.search(r"^\s*2025\s+(.*%.*)$", table, re.M)[1])]
    check("the actuary's shares", shares, [94, 103, 96, 100, 99])
    add("pension_actuary_share", "FY2025", shares[0], PLANS["PERS Plan 1"])
    add("pension_actuary_share", "FY2025", shares[2], PLANS["TRS Plan 1"])

    # New pensions in the largest plan, by years worked.
    part = re.search(r"Schedules of Average Benefit Payments to Service Retirees \(cont\.\)\s+PERS Plan 2\n(?s:.{3000})", report)[0]
    has("newest year", part[:700], "Period 7/1/2024 to 6/30/2025")
    pension, pay, people = line(part, "Average Monthly Benefit", 6), line(part, r"Average Final Salary \(Monthly\)", 6), line(part, "Number of Active Retirees", 6)
    check("longest careers", (pension[-1], pay[-1], people[-1]), (5405.96, 8294.26, 1013))
    for i, years in enumerate(SERVICE):
        add("pension_new_monthly", "FY2025", pension[i], years)
        add("pension_new_final_pay", "FY2025", pay[i], years)
        add("pension_new_people", "FY2025", people[i], years)

    # Money in and out in the newest year, for the pension plans only.
    paid = {"Employers": 0, "Workers": 0, "The state's extra share": 0, "Pensions paid": 0}
    across = {"Employer": 0, "State": 0, "Benefits": 0}
    for page, columns in enumerate(COLUMNS, 1):
        part = after(report, f"Ended June 30, 2026, with Comparative Combined Totals for June 30, 2025 — Page {page} of 4", 9000)
        part = part[:part.index("Beginning of Year")]
        got = {label: line(part, label, len(columns)) for label in ("Employer", "Plan Member", "State", "Plan Member Restorations", "Benefits")}
        for i, plan in enumerate(columns):
            for label in across:
                across[label] += got[label][i]
            if plan in PLANS:
                paid["Employers"] += got["Employer"][i]
                paid["Workers"] += got["Plan Member"][i] + got["Plan Member Restorations"][i]
                paid["The state's extra share"] += got["State"][i]
                paid["Pensions paid"] += got["Benefits"][i]
    part = after(report, "Ended June 30, 2026, with Comparative Combined Totals for June 30, 2025 — Page 4 of 4", 9000)
    for label, amount in across.items():
        own_accounts, program, printed, _ = line(part, label, 4)
        close(label, amount + own_accounts + program, printed, 3)
    for label, amount in paid.items():
        add("pension_yearly_money", "FY2026", 1000 * amount, label)
    has("where the money came from", valuation, "over the past 20 years across all plans, investment returns have comprised approximately 70% of the pension fund’s total income")
    add("pension_income_from_investments", "FY2025", 70)

    # What employers and workers pay, on June 30 of each year. The employer's rate includes the department's small fee.
    rates = doc["contribution rates"]
    for label, start in (("Public employees", "PERS Plan 2 – state agencies"), ("Teachers", "TRS Plan 2 school districts and educational service districts")):
        table = re.sub(r"\s+", " ", rates[rates.rindex(start):][:9000])
        # From, through, the worker's rate and the employer's. A stray 2 is a footnote mark. The newest row has no end date.
        periods = re.findall(r"(\d+)/(\d+)/(\d{4})(?: 2)? (?:(\d+)/(\d+)/(\d{4}) )?(0\.\d+) (0\.\d+)", table)
        for year in range(2017, 2027):
            day = (year, 6, 30)
            inside = [(float(w), float(e)) for m1, d1, y1, m2, d2, y2, w, e in periods
                      if (int(y1), int(m1), int(d1)) <= day and (not y2 or (int(y2), int(m2), int(d2)) >= day)]
            worker, employer = inside[0]
            add("pension_rate_workers", f"FY{year}", round(100 * worker, 2), label)
            add("pension_rate_employers", f"FY{year}", round(100 * employer, 2), label)
        if label == "Public employees":
            check("2021 and 2026 employer rates", [r["value"] for r in rows if r["measure_id"] == "pension_rate_employers" and r["period"] in ("FY2021", "FY2026")], [12.97, 5.58])

    # Investments.
    has("20 years", re.search(r"Total Fund\s.*", doc["returns to June 2026"][doc["returns to June 2026"].index("CTF • Performance"):])[0],
        "10.67% 9.40% 7.75% 10.14% 8.14%")
    for years, value in (("1 year", 10.67), ("5 years", 7.75), ("10 years", 10.14), ("20 years", 8.14)):
        add("pension_return", "FY2026", value, years)
    yearly = {int(y): (-1 if a else 1) * float(v) for y, a, v in re.findall(r"\b(20\d\d)\s+(\()?(\d+\.\d+)%", doc["yearly returns"])}
    check("years of returns", sorted(yearly), list(range(2000, 2027)))
    check("2009 and 2021", (yearly[2009], yearly[2021], yearly[2026]), (-22.84, 28.68, 10.67))
    for year, value in yearly.items():
        add("pension_return_yearly", f"FY{year}", value)
    grown = 1.0
    for year in range(2007, 2027):
        grown *= 1 + yearly[year] / 100
    close("20 years, worked out", 100 * (grown ** (1 / 20) - 1), 8.14, 0.02)
    has("the assumption", valuation, "Valuation Interest Rate 7.25%")
    add("pension_return_assumed", "FY2026", 7.25)

    has("chance of new extra payments", doc["risk"], "Our model estimates that the chance of additional contribution rates during 2030-39 is between 20% and 25% for PERS 1 and TRS 1")
    has("risk page", doc["risk"], "last updated in the fall of 2026")
    add("pension_extra_payments_chance", "FY2039", 20, "Low")
    add("pension_extra_payments_chance", "FY2039", 25, "High")

    # The 2025 law, by the State Actuary.
    note = doc["2025 law"]
    first = after(note, "Budget Impacts", 900)
    main_account, local, employers = (line(first, name, 3) for name in ("General Fund-State", "Local Government", "Total Employer"))
    check("2025 law", (main_account, employers), ([-511.6, -575.4, -216.2], [-1237.6, -1085.4, -764.8]))
    for i, years in enumerate(("2025-27", "2027-29")):
        for who, amounts in (("The state's general fund", main_account), ("Local governments", local), ("All employers", employers)):
            add("pension_law_2025_savings", years, -1e6 * amounts[i], who, "biennium")
    pause = {}
    for year, *amounts in re.findall(r"^\s*(20[23]\d)\s+(\d\.\d+)%\*?\s+(\d\.\d+)%\s+\((\d\.\d+)%\)\s+(\d\.\d+)%\s+(\d\.\d+)%\s+\((\d\.\d+)%\)", after(note, "Projected UAAL Contribution Rates", 3000), re.M):
        pause[int(year)] = [float(a) for a in amounts]
    check("years with lower payments", sorted(pause), list(range(2026, 2031)))
    has("later payments", note, "2035-2040 0.00% 0.38% 0.38% 0.00% 0.75% 0.75%")
    has("later cost", note, "these UAAL rates will be lower through FY 2030, but higher from FY 2031-40. This results in a short-term savings but a long-term cost.")

    # Payments for raises given since 2018 stop for four years and then run longer. What that adds up to by June 2040.
    table = after(note, "Budget Impacts (Due to Benefit Improvement Re-Amortization Change)", 3500)
    totals = [numbers(t)[-1] for t in re.findall(r"^\s*Total Employer\s+(.*)$", table, re.M)]
    check("payments put off", totals, [-420.6, -426.3, 711.4])
    has("the old schedule", note, "2034 0.08% 0.38% 0.30% 0.16% 0.75% 0.59% 2035-2040 0.00%")
    has("the new schedule", note, "will be paid with a fixed rate from July 1, 2029, through June 30, 2040")
    add("pension_pause_later_cost", "FY2040", 1e6 * totals[2])

    # The 2026 law on the old police and firefighter plan, by the State Actuary.
    note = doc["2026 law"]
    has("transfer", note, "LEOFF 1 trust fund on June 30, 2029, of an estimated $3.9 billion to the Pension Surplus Holding Account (PSHA)")
    table = after(note, "Investment Return Sensitivity\n", 500)
    check("transfer range", re.findall(r"(\d+\.25)% Return\s+\$([\d.]+)", table), [("2.25", "2.5"), ("12.25", "5.7")])
    for label, amount in (("Best estimate", 3.9), ("If investments earn 5 points less a year", 2.5), ("If investments earn 5 points more a year", 5.7)):
        add("pension_old_police_fire_moved", "FY2029", 1e9 * amount, label)
    check("chance of a gap", re.findall(r"^\s*(Current Law|Under This Bill)\s+(\d+)%", note, re.M)[:2], [("Current Law", "5"), ("Under This Bill", "40")])
    add("pension_old_police_fire_risk", "FY2045", 5, "Without the 2026 law")
    add("pension_old_police_fire_risk", "FY2045", 40, "With the 2026 law")
    study = after(doc["old police and fire plan"], "Historic LEOFF 1 Contributions by Source", 4000)
    check("who paid in", re.search(r"Total\s+\$([\d.]+)\s+\$([\d.]+)\s+\$([\d,.]+)", study).groups(), ("266.4", "266.3", "1,801.2"))
    for who, amount in (("Employers", 266.4), ("Workers", 266.3), ("The state", 1801.2)):
        add("pension_old_police_fire_paid_in", "FY2000", 1e6 * amount, who)
    enacted = numbers(re.search(r"Pension Surplus Holding Account\s+(.*)", doc["April 2026 outlook"])[1])
    check("in the enacted budget", enacted, [0, 0, 0, 0, 880, 880])
    governor = numbers(re.search(r"Pension Surplus Holding\s+(.*)", doc["governor's plan"])[1])
    check("in the governor's plan", governor, [0, 0, 0, 0, 1880, 1880, 0, 0, 0])
    add("pension_surplus_to_rainy_day", "FY2029", 880e6, "In the outlook for the enacted budget, April 2026")
    add("pension_surplus_to_rainy_day", "FY2029", 1880e6, "In the governor's plan, December 2026", status="proposed")

    # How the gap in the two old plans grew, in millions, rounded by the State Actuary to the nearest $100 million.
    table = after(doc["old plans since 1990"], "Reconciliation of UAAL Changes*", 3500)
    steps = {}
    for label in (r"Starting Balance \(6/30/1990\)", "Negative Amortization", "Investment Experience Gains", "Funding Shortfall", "Benefit Improvements", "Liability / Other", r"Ending Balance \(6/30/2009\)"):
        steps[label] = sum(numbers(re.search(rf"{label}(.*)$", table, re.M)[1])[-2:])
    start, slow, gains, short, better, other, end = steps.values()
    check("the old plans' gap", (start, end), (6000, 6900))
    check("steps", start + slow + gains + short + better + other, end)
    for label, amount in (("Short in 1990", start), ("Payments too small", slow + short), ("Benefits raised for past work", better),
                          ("Investments did better than expected", -gains), ("Other changes", -other), ("Short in 2009", end)):
        add("pension_old_plans_gap", "FY2009", 1e6 * amount, label)

    drs, actuary = "Department of Retirement Systems, annual report for the year ended June 30, 2026, ", "Office of the State Actuary, "
    measures = [dict(id=i, label=label, basis=basis, unit=unit, definition=text, source_id=SID) for i, label, basis, unit, text in (
        ("pension_held", "What pension plans hold", "filed_actual", "usd",
         drs + "schedules of net pension liability. Market value of each plan's investments on June 30. Divide by pension_promised for the share set aside. Never add years. One plan's money can't pay another plan's pensions."),
        ("pension_promised", "What pension plans have promised for work already done", "forecast", "usd",
         drs + "same schedules, total pension liability. An estimate that assumes yearly investment returns of 7.25% in 2026 and 7% in 2022 to 2025. A higher assumption makes the promise look smaller. Covers workers of cities, counties and schools too, not only the state."),
        ("pension_promised_if_lower", "The same promises on the same day, priced at 6.25% a year instead of 7.25%", "forecast", "usd",
         drs + "Note 4, sensitivity to the discount rate. What the plan holds plus the printed net pension liability at 6.25%. This changes only the assumption. It is not a forecast of what happens if investments earn less."),
        ("pension_old_plans_changed", "What changed the promises of the two old plans in 2022 and 2026", "forecast", "usd",
         drs + "schedules of changes in net pension liability, PERS Plan 1 and TRS Plan 1 together. In 2022 the State Actuary began counting yearly raises of 2% that lawmakers have not passed but are expected to keep giving. In 2026 new assumptions, mainly a 7.25% return instead of 7%, made the promises look smaller."),
        ("pension_people", "People in the state's pension plans", "count", "people",
         drs + "Note 2. Counts places in a plan, so someone in two plans counts twice. Paid a pension includes survivors, former spouses and two small plans for judges."),
        ("pension_recipients_by_size", "People paid a pension, by monthly amount", "count", "people",
         drs + "schedules of benefit recipients, year ended June 30, 2025. All plans except the two small ones for judges. Leaves out former spouses. Includes survivors. The top group is everyone over $4,000."),
        ("pension_over_4000_police_fire", "Police, firefighters and troopers paid over $4,000 a month", "count", "people", drs + "same schedules, LEOFF and WSPRS plans."),
        ("pension_average", "Average yearly pension", "filed_actual", "usd",
         actuary + "2025 Actuarial Valuation Report, all systems. Includes people who worked a few years and people who worked thirty. Before taxes."),
        ("pension_average_pay", "Average pay of workers in the plans", "filed_actual", "usd", actuary + "2025 Actuarial Valuation Report, all systems."),
        ("pension_actuary_share", "Share of promises set aside, by the State Actuary's method", "context", "percent",
         actuary + "2025 Actuarial Valuation Report, funded status on an actuarial value basis, for the two old plans that are short. Do not mix with pension_held divided by pension_promised."),
        ("pension_new_monthly", "Average monthly pension for new retirees in PERS Plan 2, by years worked", "filed_actual", "usd",
         drs + "schedules of average benefit payments to service retirees, retired July 2024 to June 2025."),
        ("pension_new_final_pay", "Average final monthly pay of the same new retirees", "filed_actual", "usd", drs + "same schedules."),
        ("pension_new_people", "How many new retirees that is", "count", "people", drs + "same schedules."),
        ("pension_yearly_money", "Money paid into and out of the pension plans", "filed_actual", "usd",
         drs + "statement of changes in fiduciary net position. Leaves out workers' own Plan 3 accounts, the deferred compensation program and the judges' plans. Employers include state agencies, colleges, schools, cities, counties and utilities."),
        ("pension_income_from_investments", "Share of pension plan income that came from investments", "context", "percent",
         actuary + "2025 Actuarial Valuation Report, page 35. All plans over the past 20 years, about."),
        ("pension_rate_employers", "What employers pay into pensions, as a share of pay", "context", "percent",
         "Department of Retirement Systems, employer handbook chapter 6. Rate on June 30 for state agencies (PERS Plan 2) and school districts (TRS Plan 2). Includes extra payments for the old plans and an administrative fee of about 0.2%."),
        ("pension_rate_workers", "What Plan 2 workers pay into pensions, as a share of pay", "context", "percent", "Same tables as pension_rate_employers."),
        ("pension_return", "What the plans' shared investment fund earned, average per year", "context", "percent", "State Investment Board, quarterly report for June 30, 2026, for the Commingled Trust Fund, the shared fund that holds the plans' money. After investment costs. Each plan's own return differs a little."),
        ("pension_return_yearly", "What the plans' shared investment fund earned in one year", "context", "percent", actuary + "from the State Investment Board. Years end June 30."),
        ("pension_return_assumed", "What the plans assume investments will earn each year", "context", "percent", actuary + "2025 Actuarial Valuation Report."),
        ("pension_extra_payments_chance", "Chance that the two old plans need extra payments beyond those already scheduled", "forecast", "percent",
         actuary + "risk assessment page, updated in fall 2026. Any time from July 2029 to June 2039, over 2,000 simulated futures. The page gives a range."),
        ("pension_pause_later_cost", "What putting off payments for the two old plans adds by June 2040", "forecast", "usd",
         actuary + "fiscal note for ESSB 5357 as passed, May 8, 2025, appendix B. What all employers pay from July 2025 to June 2040 for raises given to retirees from 2018 to 2025, compared with the old schedule, which ended in June 2034. Adds up dollars as they are paid. The actuary says the two schedules have a similar value in today's money. The state pays about $487 million of it and local governments $224 million. Not comparable with pension_law_2025_savings for the general fund, which is one payer, two years and both parts of the law. Leaves out the pause in the other extra payments, which the actuary did not expect to add costs unless investments fall short."),
        ("pension_law_2025_savings", "What the 2025 pension law saves employers", "forecast", "usd",
         actuary + "fiscal note for ESSB 5357 as passed, May 8, 2025. Counts both a higher assumed return, for all plans but police and fire, and the pause in extra payments for the two old plans. By two-year budget. The general fund is only one of the accounts that pay. Payments for the old plans are higher from 2031 to 2040."),
        ("pension_old_police_fire_moved", "Money the 2026 law would move out of the old police and firefighter plan", "forecast", "usd",
         actuary + "fiscal note for E2SHB 2034 as passed, April 3, 2026. On June 30, 2029, after the plan keeps 110% of what it expects to pay. The law sets the formula, not the amount. The low and high estimates assume returns of 2.25% and 12.25% a year until then, and the amount could fall outside them."),
        ("pension_old_police_fire_risk", "Chance that the old police and firefighter plan falls short by 2045", "forecast", "percent", actuary + "same fiscal note. Share of 2,000 simulated futures in which the plan needs money from the state."),
        ("pension_old_police_fire_paid_in", "Who paid into the old police and firefighter plan", "filed_actual", "usd",
         "Select Committee on Pension Policy, LEOFF 1 Study, November 18, 2025. Payments from 1971 to 2000, not adjusted for inflation and without investment earnings."),
        ("pension_surplus_to_rainy_day", "Pension surplus counted on for the rainy day fund", "forecast", "usd",
         "Year ending June 2029. Economic and Revenue Forecast Council outlook of April 22, 2026, and the governor's proposed 2027-29 budget, page 17."),
        ("pension_old_plans_gap", "How the gap in the two old plans changed from 1990 to 2009", "forecast", "usd",
         actuary + "2010 Risk Assessment, figure 2.15. PERS Plan 1 and TRS Plan 1 together, rounded. Payments too small adds negative amortization and the funding shortfall."),
    )]
    raises = "From 2022 on, this counts yearly raises that lawmakers have not passed but are expected to keep giving. Earlier years do not, so they look better by comparison."
    notes = [dict(government_id="wa", measure_id="pension_promised", category="", period="FY2026", kind="context",
                  note="The state now assumes investments earn 7.25% a year instead of 7%, which makes the promise look smaller than in earlier years."),
             *(dict(government_id="wa", measure_id="pension_promised", category=PLANS[p], period="FY2022", kind="series_break", note=raises) for p in ("PERS Plan 1", "TRS Plan 1"))]
    source = dict(
        id=SID, title="Public pension reports", publisher="Washington Department of Retirement Systems, Office of the State Actuary and State Investment Board",
        url="https://www.drs.wa.gov/2026-acfr-now-available-newsfeed/", files=FILES, retrieved_at=date.today().isoformat(), data_through="2026-06-30", update_cadence="Yearly",
        covers="What the nine main state-run pension plans hold and have promised from 2017 to 2026, who is paid, how much, who pays in, investment returns, and official estimates for the pension laws of 2025 and 2026.",
        leaves_out="City-run plans in Seattle, Tacoma and Spokane, volunteer firefighters, college retirement plans, two small plans for judges, and workers' own investment accounts in Plan 3.")
    folder = contract.write_source(source, measures, rows, [dict(id="wa", kind="state", name="Washington", county="")], notes)
    check("contract", contract.problems([contract.read_source(folder)]), [])
    print(len(rows), "figures")


if __name__ == "__main__":
    main()
