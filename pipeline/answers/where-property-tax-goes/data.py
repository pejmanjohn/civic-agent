"""Shares of the property tax bill by who gets the money, statewide and by county."""

from answers import PageData, AnswerError, Chart, Database, Point, Series


YEAR = "2025"
SHARES = """
    WITH shares AS (
        SELECT g.id, REPLACE(g.name, ' County', '') AS name, g.kind, f.category,
               100.0 * f.value / t.value AS share, f.value
        FROM figures f
        JOIN figures t ON t.government_id = f.government_id AND t.measure_id = f.measure_id
             AND t.period = f.period AND t.category = ''
        JOIN governments g ON g.id = f.government_id
        WHERE f.measure_id = 'property_tax_billed' AND f.category <> '' AND f.period = ?
    ), schools AS (
        SELECT id, name, kind, SUM(share) AS share FROM shares
        WHERE category IN ('State schools', 'Local school districts') GROUP BY id
    )
"""
# Shown one by one. Everything smaller is added into one last piece.
SHOWN = ["Local school districts", "State schools", "Cities and towns", "County government",
         "Fire protection", "County roads", "Emergency medical services", "Libraries"]
LABELS = {"State schools": "State levy for public schools"}
NAMED = {"King", "Pierce", "Spokane", "Columbia", "Franklin"}


def build(db: Database) -> PageData:
    counties = db.rows(SHARES + "SELECT id, name, share FROM schools WHERE kind = 'county' ORDER BY share", YEAR)
    if len(counties) != 39 or counties[0]["name"] != "Columbia" or counties[-1]["name"] != "Franklin":
        raise AnswerError("the county range changed; rewrite the section on counties")
    transit = {row["name"] for row in db.rows(
        SHARES + "SELECT name FROM shares WHERE kind = 'county' AND category = 'Sound Transit'", YEAR)}
    if transit != {"King", "Pierce", "Snohomish"}:
        raise AnswerError(f"Sound Transit counties changed: {transit}")

    gap = {row["category"]: row["gap"] for row in db.rows(
        SHARES + "SELECT category, SUM(CASE name WHEN 'Franklin' THEN share WHEN 'Columbia' THEN -share END) AS gap FROM shares "
        "WHERE category IN ('State schools', 'Local school districts') GROUP BY category", YEAR)}
    if gap["Local school districts"] < 0.6 * sum(gap.values()):
        raise AnswerError("local school taxes no longer make up most of the gap between counties; rewrite that section")

    def figure(query, *params, unit="percent"):
        return db.figure(SHARES + query, YEAR, *params, unit=unit, period=YEAR, source_id="property_tax")

    one = "SELECT share FROM shares WHERE name = ? AND category = ?"
    school = "SELECT share FROM schools WHERE name = ?"
    figures = {
        "schools": figure(school, "Washington"),
        "total": figure("SELECT SUM(value) FROM shares WHERE id = 'wa'", unit="usd"),
        "local": figure(one, "Washington", "Local school districts"),
        "state": figure(one, "Washington", "State schools"),
        "cities": figure(one, "Washington", "Cities and towns"),
        "county": figure(one, "Washington", "County government"),
        "fire": figure(one, "Washington", "Fire protection"),
        "columbia": figure(school, "Columbia"),
        "franklin": figure(school, "Franklin"),
        "king": figure(school, "King"),
        "franklin_local": figure(one, "Franklin", "Local school districts"),
        "columbia_local": figure(one, "Columbia", "Local school districts"),
        "columbia_county": figure("SELECT SUM(share) FROM shares WHERE name = ? AND category IN ('County government', 'County roads')",
                                  "Columbia"),
        "transit": figure(one, "King", "Sound Transit"),
    }

    pieces = {row["category"]: row["share"] for row in db.rows(SHARES + "SELECT category, share FROM shares WHERE id = 'wa'", YEAR)}
    rest = sum(share for category, share in pieces.items() if category not in SHOWN)
    points = [Point(LABELS.get(category, category), pieces[category], highlight="school" in category.lower()) for category in SHOWN]
    points.append(Point("Hospitals, parks, ports, transit, flood control and other", rest))
    if abs(sum(point.value for point in points) - 100) > 0.001:
        raise AnswerError("shares do not add up to the whole")

    return PageData(
        topic="taxes",
        figures=figures,
        charts={
            "shares": Chart("shares", "Who gets property tax in Washington, 2025", "percent",
                            [Series("Share of all property tax billed", points)], ["property_tax"]),
            "counties": Chart(
                "dots", "Share of property tax that goes to schools in each county, 2025", "percent",
                [Series("State and local school taxes", [
                    Point(row["name"], row["share"], highlight=row["name"] in NAMED) for row in counties])],
                ["property_tax"]),
        },
    )
