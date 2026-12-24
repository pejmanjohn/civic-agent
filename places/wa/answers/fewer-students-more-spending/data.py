"""What schools have spent since the last year before the court-ordered money, and why it kept growing with fewer students."""

from engine.answers import PageData, AnswerError, Chart, Database, Point, Series


# The money that followed the McCleary ruling arrived in 2018-19. Staff and spending by type are on file from 2019-20.
START, JUMP, PEAK, END = "2017-18", "2018-19", "2019-20", "2025-26"
VALUE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = ?"
CHANGE = """
    SELECT {sign} * (b.value - a.value){scale} FROM figures a
    JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id AND b.category = a.category
    WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = ? AND a.period = ? AND b.period = ?
"""
SUPPORT = "Other professional staff, including counselors and nurses"
AIDES = "Support staff, including aides, drivers and cooks"
LOCAL = "Local property taxes and other local taxes"
ADMINISTRATION = ("Central administration", "Principals and program supervision")
ACTIVITY = {"Teaching": "Teaching and school activities", "Student and teacher support": "Counseling, health and teacher support",
            "Technology, printing, debt and other": "Technology and other", "Principals and program supervision": "Principals and supervisors",
            "Central administration": "District offices"}
PAY = "SUM(CASE WHEN category LIKE 'Salaries of %' OR category = 'Employee benefits' THEN value END)"
PRICES = {"source_id": "wa/about-income-and-inflation", "status": "provisional"}
TEACHERS = {"source_id": "wa/spending-teachers"}


def build(db: Database) -> PageData:
    def change(measure, category="", *, unit="percent", sign=1, start=START, end=END, period="", source_id="wa/spending-schools", status="final"):
        sql = CHANGE.format(sign=sign, scale=" * 100.0 / a.value" if unit == "percent" else "")
        return db.figure(sql, measure, category, start, end, unit=unit, period=period or f"{start} to {end}", source_id=source_id, status=status)

    def amount(measure, category="", period=END, unit="usd", source_id="wa/spending-schools"):
        return db.figure(VALUE, measure, category, period, unit=unit, period=period, source_id=source_id)

    def cents(*categories):
        plain = CHANGE.format(sign=1, scale="")
        added = " + ".join(f"({plain})" for _ in categories)
        params = [p for c in categories for p in ("wa/spending-schools/school_spending", c, START, END)]
        return db.figure(f"SELECT 100.0 * ({added}) / ({plain})", *params, "wa/spending-schools/school_spending", "", START, END,
                         unit="count", period=f"{START} to {END}", source_id="wa/spending-schools")

    figures = {
        "spending_up": change("wa/spending-schools/school_spending"),
        "spending_added": change("wa/spending-schools/school_spending", unit="usd"),
        "spending_now": amount("wa/spending-schools/school_spending"),
        "inflation": change("wa/about-income-and-inflation/cpi_us", **PRICES),
        "students_down": change("wa/spending-schools/school_enrollment_k12", sign=-1),
        "students_lost": change("wa/spending-schools/school_enrollment_k12", unit="count", sign=-1),
        "state_share": db.figure(f"SELECT 100.0 * ({VALUE}) / ({VALUE})", "wa/spending-schools/school_revenue", "State", END, "wa/spending-schools/school_revenue", "", END,
                                 unit="percent", period=END, source_id="wa/spending-schools"),
        "pay_now": db.figure(f"SELECT 100.0 * {PAY} / SUM(CASE WHEN category = '' THEN value END) FROM figures "
                             "WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending_by_type' AND period = ?", END,
                             unit="percent", period=END, source_id="wa/spending-schools"),
        # The court ruling, and after it.
        "jump": change("wa/spending-schools/school_spending", end=JUMP),
        "jump_spent": change("wa/spending-schools/school_spending", unit="usd", end=JUMP),
        "jump_state": change("wa/spending-schools/school_revenue", "State", unit="usd", end=JUMP),
        "local_drop": change("wa/spending-schools/school_revenue", LOCAL, unit="usd", sign=-1, end=JUMP),
        "jump_net": db.figure(f"SELECT ({VALUE}) + ({VALUE}) - ({VALUE}) - ({VALUE})", "wa/spending-schools/school_revenue", "State", JUMP, "wa/spending-schools/school_revenue", LOCAL, JUMP,
                              "wa/spending-schools/school_revenue", "State", START, "wa/spending-schools/school_revenue", LOCAL, START, unit="usd", period=f"{START} to {JUMP}", source_id="wa/spending-schools"),
        "school_tax_up": db.figure("SELECT 100.0 * (SUM(CASE period WHEN '2019' THEN value END) / SUM(CASE period WHEN '2017' THEN value END) - 1) FROM figures "
                                   "WHERE government_id = 'wa' AND measure_id = 'wa/taxes-property/property_tax_billed' AND category IN ('State schools', 'Local school districts')",
                                   unit="percent", period="2017 to 2019", source_id="wa/taxes-property"),
        "since_up": change("wa/spending-schools/school_spending", start=JUMP),
        "since_inflation": change("wa/about-income-and-inflation/cpi_us", start=JUMP, **PRICES),
        "inflation_seattle": change("wa/about-income-and-inflation/cpi_seattle", start=JUMP, **PRICES),
        # Teacher pay.
        "pay_long": change("wa/spending-teachers/teacher_pay", **TEACHERS),
        "pay_jump": change("wa/spending-teachers/teacher_pay", end=JUMP, **TEACHERS),
        "pay_then": amount("wa/spending-teachers/teacher_pay", period=START, **TEACHERS),
        "pay_latest": amount("wa/spending-teachers/teacher_pay", **TEACHERS),
        "benefits_up": change("wa/spending-teachers/teacher_benefits", **TEACHERS),
        # Cents of every extra dollar. A percent here read like the size of a raise.
        "admin_cents": cents(*ADMINISTRATION),
        "teaching_cents": cents("Teaching"),
        "admin_before": db.figure(f"SELECT 100.0 * (({VALUE}) + ({VALUE})) / ({VALUE})",
                                  *[p for c in ADMINISTRATION for p in ("wa/spending-schools/school_spending", c, START)], "wa/spending-schools/school_spending", "", START,
                                  unit="count", period=START, source_id="wa/spending-schools"),
        # Staff.
        "teachers_lost": change("wa/spending-schools/school_staff", "Teachers", unit="count", sign=-1, start=PEAK),
        "teachers_lost_share": change("wa/spending-schools/school_staff", "Teachers", sign=-1, start=PEAK),
        "students_since": change("wa/spending-schools/school_enrollment_k12", sign=-1, start=PEAK),
        "federal_high": amount("wa/spending-schools/school_revenue", "Federal", period="2021-22"),
        "federal_now": amount("wa/spending-schools/school_revenue", "Federal"),
        "staff_up": change("wa/spending-schools/school_staff", start=PEAK),
        # Special education. The state's spending is by the year that ends in June.
        "sped_up": change("wa/spending-state/outlook_agency_spending", "Special Education", start="FY2020", end="FY2025", period="2019-20 to 2024-25", source_id="wa/spending-state"),
        "sped_students": change("wa/spending-state-history/special_education_students", start=PEAK, end="2024-25", source_id="wa/spending-state-history"),
    }

    f = {name: figure.value for name, figure in figures.items()}
    jumps = db.rows(
        "SELECT b.period, b.value / a.value AS grew FROM figures a JOIN figures b ON b.government_id = a.government_id AND b.measure_id = a.measure_id "
        "AND b.category = a.category AND CAST(SUBSTR(b.period, 1, 4) AS INTEGER) = CAST(SUBSTR(a.period, 1, 4) AS INTEGER) + 1 "
        "WHERE a.government_id = 'wa' AND a.measure_id = 'wa/spending-schools/school_spending' AND a.category = '' ORDER BY grew DESC LIMIT 1")
    peak = db.rows("SELECT period FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_enrollment_k12' AND category = '' ORDER BY value DESC LIMIT 1")
    if jumps[0]["period"] != JUMP or peak[0]["period"] != PEAK:
        raise AnswerError("the largest yearly jump or the enrollment peak moved; rewrite the story")
    unspent = f["jump_net"] - f["jump_spent"]
    saved = [db.value(VALUE, "wa/spending-schools/school_fund_balance", "", y) for y in ("2016-17", START, JUMP)]
    if unspent < 2e8 or abs((saved[2] - saved[1]) - (saved[1] - saved[0]) - unspent) > 0.2 * unspent:
        raise AnswerError("the 2018-19 money no longer adds up to spending and savings; rewrite how that year added up")
    others = db.value(VALUE, "wa/spending-schools/school_revenue", "", JUMP) - db.value(VALUE, "wa/spending-schools/school_revenue", "", START) - f["jump_net"]
    if abs(others) > 5e7 or db.value(VALUE, "wa/spending-schools/school_revenue", LOCAL, PEAK) >= db.value(VALUE, "wa/spending-schools/school_revenue", LOCAL, JUMP):
        raise AnswerError("other income moved in 2018-19, or local taxes no longer fell again in 2019-20; rewrite the note")
    billed = {k: [db.value(VALUE, "wa/taxes-property/property_tax_billed", k, y) for y in ("2017", "2018", "2019")] for k in ("", "State schools", "Local school districts")}
    if billed["Local school districts"][2] >= billed["Local school districts"][0] or f["school_tax_up"] < 5 or billed[""][2] <= billed[""][0]:
        raise AnswerError("the state's school tax no longer rose by more than local school taxes fell from 2017 to 2019")
    if not 0 < f["since_up"] - f["since_inflation"] < 10:
        raise AnswerError("spending since 2018-19 moved against inflation; rewrite that section")
    if abs(f["since_up"] - f["inflation_seattle"]) > 2:
        raise AnswerError("spending no longer kept up with Seattle inflation; rewrite the note")
    if f["students_since"] < f["teachers_lost_share"] + 1:
        raise AnswerError("students no longer fell by clearly more than teaching jobs")
    if not 0 < f["admin_before"] - f["admin_cents"] < 4 or f["teaching_cents"] < 51:
        raise AnswerError("the shares of the extra money changed; rewrite the section on administrators")
    if f["sped_students"] > 6 or f["sped_up"] < 30:
        raise AnswerError("special education changed; rewrite why it costs more")
    if f["pay_now"] < 75 or f["pay_long"] < f["inflation"] + 10:
        raise AnswerError("pay no longer explains most of the increase")
    if f["federal_high"] != db.value("SELECT MAX(value) FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_revenue' AND category = 'Federal'"):
        raise AnswerError("federal money for schools no longer peaked in 2021-22")
    teachers = db.rows("SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_staff' AND category = 'Teachers' ORDER BY period")
    top = max(teachers, key=lambda r: r["value"])["period"]
    after = [r["value"] for r in teachers if r["period"] >= top]
    if top != "2021-22" or after != sorted(after, reverse=True):
        raise AnswerError("teaching jobs no longer peaked in 2021-22 and fell every year since")

    def moved(name, measure, period_type="school_year"):
        return db.series(name, "SELECT b.period, 100.0 * (b.value - a.value) / a.value FROM figures a JOIN figures b ON b.government_id = a.government_id "
                         "AND b.measure_id = a.measure_id AND b.category = a.category AND b.period_type = a.period_type "
                         "WHERE a.government_id = 'wa' AND a.measure_id = ? AND a.category = '' AND a.period_type = ? AND a.period = ? "
                         "AND b.period BETWEEN a.period AND ? ORDER BY b.period", measure, period_type, START, END)

    def added(measure, category, start):
        return db.value(VALUE, measure, category, END) - db.value(VALUE, measure, category, start)

    kinds = [r["category"] for r in db.rows("SELECT DISTINCT category FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-schools/school_spending' AND category <> ''")]
    shares = [Point(ACTIVITY.get(c, c), 100 * added("wa/spending-schools/school_spending", c, START) / f["spending_added"], highlight=c in ADMINISTRATION,
                    part_of="Administration" if c in ADMINISTRATION else "") for c in kinds]
    if abs(sum(p.value for p in shares) - 100) > 0.1:
        raise AnswerError("the activities do not add up to the increase in school spending")
    rank = {p.label: f["admin_cents"] if p.part_of else p.value for p in shares}
    shares.sort(key=lambda p: (-rank[p.label], p.part_of, -p.value))
    jobs = sorted((Point(label, round(added("wa/spending-schools/school_staff", c, PEAK)), highlight=c == "Teachers") for label, c in (
        ("Aides, drivers, cooks and office staff", AIDES), ("Counselors, nurses and other specialists", SUPPORT),
        ("Principals and administrators", "Principals and administrators"), ("Teachers", "Teachers"))), key=lambda p: -p.value)

    charts = {
        "change": Chart("lines", "Percent change since 2017-18", "percent",
                        [moved("Spending", "wa/spending-schools/school_spending"), moved("Inflation", "wa/about-income-and-inflation/cpi_us"), moved("Students", "wa/spending-schools/school_enrollment_k12")],
                        ["wa/spending-schools", "wa/about-income-and-inflation"],
                        note="Spending on running schools, US inflation, and K-12 students. The 2025-26 inflation figure could still change a little."),
        "districts": Chart("bars", "Where each extra dollar of school spending went, 2017-18 to 2025-26, in cents", "count",
                           [Series("Cents of each extra dollar", shares)], ["wa/spending-schools"],
                           note="School activities include sports. "),
        "staff": Chart("bars", "Change in the number of full-time jobs in schools, 2019-20 to 2025-26", "count",
                       [Series("Jobs", jobs)], ["wa/spending-schools"], plus=True,
                       note="Teachers and specialists include some who work under contract."),
        "teachers": Chart(
            "lines", "Average pay for a full-time teacher", "usd",
            [db.series("Average pay", "SELECT period, value FROM figures WHERE government_id = 'wa' AND measure_id = 'wa/spending-teachers/teacher_pay' ORDER BY period"),
             db.series("If it had kept up with inflation", f"SELECT c.period, c.value / ({VALUE}) * ({VALUE}) FROM figures c WHERE c.government_id = 'wa' "
                       "AND c.measure_id = 'wa/about-income-and-inflation/cpi_us' AND c.period_type = 'school_year' AND c.period BETWEEN ? AND ? ORDER BY c.period",
                       "wa/about-income-and-inflation/cpi_us", "", START, "wa/spending-teachers/teacher_pay", "", START, START, END)],
            ["wa/spending-teachers", "wa/about-income-and-inflation"], noun="School year",
            note="Classroom teachers in public schools, with extra contracts and without benefits. The second line is 2017-18 pay raised by US inflation."),
        "special": Chart("bars", "Change from 2019-20 to 2024-25", "percent",
                         [Series("Change", [Point("State spending on special education", f["sped_up"], highlight=True),
                                            Point("Inflation", change("wa/about-income-and-inflation/cpi_us", start=PEAK, end="2024-25", source_id="wa/about-income-and-inflation").value),
                                            Point("Students the state paid for", f["sped_students"])])],
                         ["wa/spending-state", "wa/spending-state-history", "wa/about-income-and-inflation"], plus=True,
                         note="State money only, not local or federal money. These records run from 2019-20 to 2024-25."),
    }

    return PageData(topic="schools", figures=figures, charts=charts)
