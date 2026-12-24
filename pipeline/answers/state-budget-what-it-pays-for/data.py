"""Shares of the revised 2025-27 operating budget, for all funds and for the funds in the budget outlook."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


# Agencies and areas cover the same money. Each piece below comes from one view and none overlap:
# the four agencies sit inside "Other Human Services" and "Special Appropriations".
PIECES = [
    ("Health Care Authority, including Medicaid", "agency", "Washington State Health Care Authority"),
    ("Public schools", "area", "Public Schools"),
    ("Social and Health Services", "area", "Department of Social and Health Services"),
    ("Colleges, universities and student aid", "area", "Higher Education"),
    ("Children, Youth, and Families", "agency", "Department of Children, Youth, and Families"),
    ("Natural resources and environment", "area", "Natural Resources"),
    ("Corrections, including prisons and community supervision", "agency", "Department of Corrections"),
    ("Debt payments", "agency", "Bond Retirement and Interest"),
]
ONE = "SELECT value FROM figures WHERE government_id = 'wa' AND measure_id = ? AND category = ? AND period = '2025-27'"
SHARE = f"SELECT 100.0 * ({ONE}) / ({ONE})"


def build(db: Database) -> PageData:
    budget = {"period": "July 2025 to June 2027", "source_id": "state_operating_budget"}
    hca, schools = PIECES[0][2], PIECES[1][2]

    def shares(fund: str) -> list[Point]:
        measure = {"area": f"operating_{fund}_revised", "agency": f"operating_{fund}_revised_agency"}
        total = db.value(ONE, measure["area"], "")
        points = [Point(label, 100 * db.value(ONE, measure[view], name) / total, highlight=name in (hca, schools))
                  for label, view, name in PIECES]
        rest = 100 - sum(point.value for point in points)
        if not 0 < rest < 15:
            raise AnswerError(f"the pieces of the {fund} budget no longer fit")
        return [*points, Point("Everything else, such as courts, public health and running agencies", rest)]

    everything, outlook = shares("total"), shares("outlook")
    if max(everything, key=lambda p: p.value) != everything[0] or max(outlook, key=lambda p: p.value) != outlook[1]:
        raise AnswerError("the largest piece changed; rewrite the text")

    figures = {
        "both": db.figure(f"SELECT 100.0 * (({ONE}) + ({ONE})) / ({ONE})", "operating_total_revised_agency", hca,
                          "operating_total_revised", schools, "operating_total_revised", "", unit="percent", **budget),
        "total": db.figure(ONE, "operating_total_revised", "", unit="usd", **budget),
        "general": db.figure(ONE, "operating_outlook_revised", "", unit="usd", **budget),
        "hca": db.figure(ONE, "operating_total_revised_agency", hca, unit="usd", **budget),
        "schools": db.figure(ONE, "operating_total_revised", schools, unit="usd", **budget),
        "dshs": db.figure(ONE, "operating_total_revised", PIECES[2][2], unit="usd", **budget),
        "schools_general": db.figure(SHARE, "operating_outlook_revised", schools,
                                     "operating_outlook_revised", "", unit="percent", **budget),
        "hca_general": db.figure(SHARE, "operating_outlook_revised_agency", hca,
                                 "operating_outlook_revised", "", unit="percent", **budget),
        "roads": db.figure(ONE, "transportation_budget", "", unit="usd",
                           **{**budget, "source_id": "state_transportation_budget"}),
        "building": db.figure(ONE, "capital_new", "", unit="usd", **{**budget, "source_id": "state_capital_budget"}),
    }
    return PageData(
        topic="state",
        figures=figures,
        charts={
            "all": Chart("shares", "Who gets the {total} operating budget", "percent",
                         [Series("Share of all operating money", everything)], ["state_operating_budget"],
                         note="Two years of approved spending, as revised in April 2026."),
            "general": Chart("shares", "Who gets the {general} in the General Fund and related accounts", "percent",
                             [Series("Share of the General Fund and related accounts", outlook)], ["state_operating_budget"],
                             note="This money is part of the larger total. Do not add the two."),
        },
    )
