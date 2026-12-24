"""What tax breaks save, what ending them would bring in, and what companies report claiming.

The state's 2024 Tax Exemption Study covers four years. This page uses the last one, July 2026 to June 2027,
because it is the current budget year and the first two years count no money, or only part of a year, from repeal.
Company reports cover calendar years and are never added to the study. Data center reports include local tax.
"""

from engine.answers import AnswerError, Chart, Database, PageData, Point, Series

YEAR, REPORT = "FY2027", "2025"
SAVED, REPEAL, CLAIM = "wa/taxes-exemptions/tax_break_state_savings", "wa/taxes-exemptions/tax_break_state_repeal", "wa/taxes-exemptions/tax_break_claimed"
TOTAL = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = '' AND period = ?"
# Every entry in the study ends with its own code, such as "E1630-1)".
ITEMS = "SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = ? AND period = ? AND ({})"
# What people save minus what the state expects to collect, for the entries that match.
GAP = """
    SELECT SUM(s.value - r.value) FROM figures s JOIN figures r ON r.government_id = s.government_id
      AND r.measure_id = 'wa/taxes-exemptions/tax_break_state_repeal' AND r.category = s.category AND r.period = s.period
    WHERE s.government_id = 'wa' AND s.measure_id = 'wa/taxes-exemptions/tax_break_state_savings' AND s.category <> '' AND s.period = ? AND ({})
"""
COMPANY = "SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-exemptions/tax_break_claimed' AND period = ? AND category LIKE ?"
BOTH = ("SELECT SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-exemptions/tax_break_claimed' AND period = ? "
        "AND (category LIKE 'MICROSOFT CORPORATION |%' OR category LIKE 'THE BOEING COMPANY |%')")
PROPERTY = "s.category LIKE '%(Property Tax, %'"
# Three entries in the study's group on legal limits are smaller for other reasons: wages nobody would report, doubt about
# a tax on rent, and road contracts that are already signed.
LAW = ("s.category LIKE 'Legal limits on taxation |%' AND s.category NOT LIKE '%(Property Tax, %' "
       "AND NOT (s.category LIKE '%, E1074-1)' OR s.category LIKE '%, E1033-1)' OR s.category LIKE '%, E1537-1)')")
ESTATES, VISITORS = "s.category LIKE '%, E1237-1)'", "s.category LIKE '%, E1721-1)'"

TOP = {  # The ten biggest, in order. Blue marks the ones that many households use.
    "E1408-1": ("Stocks, bank accounts and patents", False),
    "E1533-1": ("Services", True),
    "E1083-1": ("Selling a home or other real estate", True),
    "E1579-1": ("Sales the state isn't allowed to tax", False),
    "E1237-1": ("Estates too small for the estate tax", True),
    "E1721-1": ("Things visitors and newcomers bring", False),
    "E1125-1": ("Business income the state isn't allowed to tax", False),
    "E1074-1": ("Paychecks", True),
    "E1630-1": ("Groceries", True),
    "E1252-1": ("Fuel shipped out of state", False),
}
AEROSPACE = ("E1160-1", "E1161-1", "E1690-1", "E1036-1", "E1146-1", "E1013-1", "E1180-1")
DATA_CENTERS = ("E1694-1", "E1757-1")
# Ended or mostly ended by the 2025 and 2026 laws (ESSB 5814, 5794 and 6231): online advertising, live presentations,
# data processing, insurance agents, gold and silver, and data centers.
ENDED = ("E1561-1", "E1558-1", "E1563-1", "E1030-1", "E1003-1", "E1549-1", *DATA_CENTERS)
SERVICES = "E1533-1"
# In the study's business group but not a break for businesses today: student housing that schools own, and a credit that has expired.
NOT_BUSINESS = ("E1305-1", "E1171-1")


def codes(*which: str) -> str:
    return " OR ".join(f"category LIKE '%, {code})'" for code in which)


def build(db: Database) -> PageData:
    study = {"unit": "usd", "period": "July 2026 to June 2027", "source_id": "wa/taxes-exemptions", "status": "provisional"}
    report = {"unit": "usd", "period": REPORT, "source_id": "wa/taxes-exemptions", "status": "final"}

    def saved(*which):
        return db.figure(ITEMS.format(codes(*which)), SAVED, YEAR, **study)

    def gap(where):
        return db.figure(GAP.format(where), YEAR, **study)

    business = f"category LIKE 'Businesses |%' AND NOT ({codes(SERVICES)})"
    figures = {
        "savings": db.figure(TOTAL, SAVED, YEAR, **study),
        "repeal": db.figure(TOTAL, REPEAL, YEAR, **study),
        "groceries": saved("E1630-1"),
        "drugs": saved("E1621-1"),
        "stocks": saved("E1408-1"),
        "services": saved(SERVICES),
        "realestate": db.figure(ITEMS.format(codes("E1083-1")), REPEAL, YEAR, **study),
        "gains": saved("E1218-1"),
        # State and local sales tax on food, for each resident in April 2026.
        "per_person": db.figure(
            f"SELECT (({ITEMS.format(codes('E1630-1'))}) + ({ITEMS.format(codes('E1630-1'))})) / "
            "(SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/about-income-and-inflation/population_april' AND category = '' AND period = 'FY2026')",
            SAVED, YEAR, "wa/taxes-exemptions/tax_break_local_savings", YEAR, **study),
        "gap_law": gap(LAW),
        "business_repeal": db.figure(ITEMS.format(f"{business} AND NOT ({codes(*ENDED, *NOT_BUSINESS)})"), REPEAL, YEAR, **study),
        "known": db.figure("SELECT COUNT(*) FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category <> '' AND period = ?",
                           SAVED, YEAR, **{**study, "unit": "count"}),
        "microsoft": db.figure(COMPANY, REPORT, "MICROSOFT CORPORATION |%", **report),
        "microsoft_before": db.figure(COMPANY, "2024", "MICROSOFT CORPORATION |%", **{**report, "period": "2024"}),
        "microsoft_deferral": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-exemptions/tax_break_annual_deferral' AND period = ? "
                                        "AND category LIKE 'MICROSOFT CORPORATION |%'", REPORT, **report),
        "boeing": db.figure(COMPANY, REPORT, "THE BOEING COMPANY |%", **report),
        "boeing_2018": db.figure(COMPANY, "2018", "THE BOEING COMPANY |%", **{**report, "period": "2018"}),
        "coreweave": db.figure(COMPANY, REPORT, "COREWEAVE, INC. |%", **report),
        "centers": db.figure(COMPANY, REPORT, "%| Data Center Sales & Use Tax Exemption", **report),
        # Companies report the whole deferral every year for eight years. The database keeps one year's part.
        "amazon": db.figure("SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/taxes-exemptions/tax_break_annual_deferral' AND period = ? "
                            "AND category LIKE 'AMAZON.COM SERVICES LLC |%'", REPORT, **report),
        # What two companies reported saving in a year, next to the shortfall. A comparison of size, not of what the state would collect.
        "two": db.figure(BOTH, REPORT, **report),
        "two_share": db.figure(f"SELECT 100.0 * ({BOTH}) / (SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/staff_ending' "
                               "AND category = '' AND period = 'FY2028')", REPORT, **{**report, "unit": "percent"}),
        "staff": db.figure("SELECT -value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/budget-outlook/staff_ending' AND category = '' AND period = 'FY2028'",
                           unit="usd", period="June 30, 2028", source_id="wa/budget-outlook", status="provisional"),
    }
    f = {key: figure.value for key, figure in figures.items()}
    f |= {"gap_property": gap(PROPERTY).value, "gap_estates": gap(ESTATES).value, "gap_visitors": gap(VISITORS).value}

    entries = db.rows("SELECT category, value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category <> '' AND period = ? ORDER BY value DESC", SAVED, YEAR)
    ranked = [(row["category"].rsplit(", ", 1)[1][:-1], row["value"]) for row in entries]
    if [code for code, _ in ranked[:10]] != list(TOP):
        raise AnswerError("the ten biggest tax breaks have changed")
    if f["microsoft"] < 0.5 * f["centers"]:
        raise AnswerError("Microsoft no longer has most of the data center savings")
    if ranked[0][1] > f["savings"] / 5 or f["groceries"] < f["drugs"]:
        raise AnswerError("the biggest tax breaks no longer compare as the page says")
    rest = f["savings"] - f["repeal"] - sum(f[key] for key in ("gap_property", "gap_law", "gap_estates", "gap_visitors"))
    if not 0 < rest < f["gap_visitors"]:
        raise AnswerError("the reasons for the two totals no longer explain most of the difference")
    if abs(db.value(ITEMS.format("category LIKE '%(Property Tax, %'"), REPEAL, YEAR)) > 5e6:
        raise AnswerError("the state would now collect something from ending property tax breaks")
    companies = db.rows("SELECT substr(category, 1, instr(category, ' | ') - 1) AS name, SUM(value) AS value FROM figures WHERE government_id = 'wa' "
                        "AND measure_id = ? AND period = ? GROUP BY name ORDER BY value DESC", CLAIM, REPORT)
    if [c["name"] for c in companies[:3]] != ["MICROSOFT CORPORATION", "THE BOEING COMPANY", "COREWEAVE, INC."] or companies[3]["value"] > 7e6:
        raise AnswerError("the largest company claims have changed")
    if db.value("SELECT COUNT(*) FROM figures WHERE measure_id = ? AND period = ? AND category LIKE 'MICROSOFT CORPORATION |%' "
                "AND category NOT LIKE '%| Data Center Sales & Use Tax Exemption'", CLAIM, REPORT):
        raise AnswerError("Microsoft now reports something besides data centers")
    if db.value("SELECT COUNT(*) FROM figures WHERE measure_id = ? AND period = ? AND category LIKE 'THE BOEING COMPANY |%' "
                "AND category NOT LIKE '%| Aerospace %'", CLAIM, REPORT):
        raise AnswerError("Boeing now reports something besides aerospace")
    if db.value(ITEMS.format(codes(*AEROSPACE)), REPEAL, YEAR) > 2 * f["boeing"]:
        raise AnswerError("Boeing may no longer have most of the aerospace savings")
    if not f["business_repeal"] > 1.5 * f["staff"] > f["staff"] > f["groceries"] > 5 * f["two"]:
        raise AnswerError("the shortfall no longer compares with these tax breaks as the page says")

    def lines(name, company):
        return db.series(name, "SELECT period, SUM(value) FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category LIKE ? "
                         "AND period >= '2018' GROUP BY period ORDER BY period", CLAIM, company)

    def ending(label, *which, **kind):
        return Point(label, db.value(ITEMS.format(codes(*which)), REPEAL, YEAR), **kind)

    industry = sorted((
        ending("Online lending and money transfers", "E1551-1"), ending("Factory and research equipment", "E1587-1"),
        ending("Investment income", "E1114-1"), ending("Online marketplaces", "E1560-1"),
        ending("Aerospace", *AEROSPACE, highlight=True), ending("Small businesses", "E1158-1")), key=lambda p: -p.value)
    if sum(p.value for p in industry) > f["business_repeal"]:
        raise AnswerError("the business breaks on the chart add up to more than all of them")

    charts = {
        "biggest": Chart("bars", "The ten biggest tax breaks, by what they save in state taxes in a year", "usd",
                         [Series("State taxes saved", [Point(TOP[code][0], value, highlight=TOP[code][1]) for code, value in ranked[:10]])],
                         ["wa/taxes-exemptions"], note="Blue marks the ones that many households use. Businesses use some of those too. State estimates for July 2026 to June 2027."),
        "totals": Chart("steps", "Why ending every tax break would bring in less than people save", "usd",
                        [Series("State taxes", [
                            Point("What tax breaks save", f["savings"]),
                            Point("Property tax: the bill moves to someone else", -f["gap_property"]),
                            Point("The state isn't allowed to tax it", -f["gap_law"]),
                            Point("Small estates that likely wouldn't pay", -f["gap_estates"]),
                            Point("Visitors and newcomers who wouldn't pay", -f["gap_visitors"]),
                            Point("Many smaller reasons", -rest),
                            Point("What ending them would bring in", f["repeal"], highlight=True)])],
                        ["wa/taxes-exemptions"], note="State taxes only, for July 2026 to June 2027. The state's estimates. This site sorted the reasons."),
        "industry": Chart("bars", "Some of the biggest business tax breaks, by what ending each one would bring in", "usd",
                          [Series("State taxes", industry)], ["wa/taxes-exemptions"], note="State taxes for July 2026 to June 2027, by the state's estimate."),
        "companies": Chart("lines", "What Microsoft and Boeing reported saving each year", "usd",
                           [lines("Microsoft", "MICROSOFT CORPORATION |%"), lines("Boeing", "THE BOEING COMPANY |%")],
                           ["wa/taxes-exemptions"], lead="Microsoft", noun="Year",
                           note="Calendar years, from the companies' reports to the state. We start in 2018, when the state changed the report."),
        "scale": Chart("bars", "A year of some tax breaks, next to the shortfall", "usd",
                       [Series("One year", [
                           Point("Breaks mainly for businesses", f["business_repeal"], highlight=True),
                           ending("Groceries", "E1630-1"), ending("Prescription drugs", "E1621-1"),
                           Point("Microsoft and Boeing together", f["two"])])],
                       ["wa/taxes-exemptions", "wa/budget-outlook"], ref={"value": f["staff"], "label": "the shortfall"},
                       note="The first three bars are what the state expects it could collect in a year. The first leaves out services and breaks that have already ended. The last bar is what the two companies reported saving in 2025."),
    }
    return PageData(topic="taxes", figures=figures, charts=charts)
