"""Convert FIT general fund coverage back to the Auditor's whole days."""

from answers import PageData, Chart, Database, Point, Series


# The Auditor uses the same benchmark for cash and GAAP filers (guide, pp. 4 and 7).
BENCHMARK = 60
MINIMUM = 10_000
COVERAGE = """
    WITH cities AS (
        SELECT g.id, g.name, ROUND(f.value * 3.65) AS days, p.value AS residents,
               ? AS benchmark, ? AS minimum
        FROM governments g
        JOIN figures f ON f.government_id = g.id AND f.category = ''
        LEFT JOIN figures p ON p.government_id = g.id AND p.period = f.period
          AND p.measure_id = 'population' AND p.category = ''
        WHERE g.kind = 'city' AND f.period = '2024' AND f.measure_id = 'sao_general_coverage'
          AND NOT EXISTS (
              SELECT 1 FROM notes n WHERE n.government_id = g.id AND n.period = f.period
                AND n.measure_id IN ('population', 'sao_general_coverage') AND n.kind = 'likely_error'
          )
    )
"""


def build(db: Database) -> PageData:
    figures = {}
    for key, query in [
        ("negative", "SELECT COUNT(*) FROM cities WHERE days < 0"),
        ("spokane", "SELECT days FROM cities WHERE id = 'city:spokane'"),
        ("benchmark", "SELECT MIN(benchmark) FROM cities"),
        ("below", "SELECT COUNT(*) FROM cities WHERE days < benchmark"),
        ("total", "SELECT COUNT(*) FROM cities"),
        ("minimum", "SELECT MIN(minimum) FROM cities"),
        ("sunnyside", "SELECT days FROM cities WHERE id = 'city:sunnyside'"),
    ]:
        figures[key] = db.figure(
            COVERAGE + query, BENCHMARK, MINIMUM, unit="count", period="2024",
            source_id="ofm_population" if key == "minimum" else "sao_filings",
        )
    figures["combined"] = db.figure(
        """SELECT ROUND(f.value * 3.65) FROM figures f
           WHERE f.government_id = 'city:sunnyside' AND f.period = '2024'
             AND f.measure_id = 'sao_governmental_coverage' AND f.category = ''
             AND NOT EXISTS (
                 SELECT 1 FROM notes n WHERE n.government_id = f.government_id AND n.period = f.period
                   AND n.measure_id = f.measure_id AND n.kind = 'likely_error'
             )""",
        unit="count", period="2024", source_id="sao_filings",
    )
    rows = db.rows(
        COVERAGE + "SELECT * FROM cities WHERE residents >= minimum AND days < benchmark ORDER BY days, name",
        BENCHMARK, MINIMUM,
    )
    chart = Chart(
        "bars", "Days of general fund spending covered at the end of 2024", "count",
        [Series("Days", [
            Point(r["name"], r["days"], link="/places/" + r["id"].split(":")[1],
                  highlight=r["name"] == "Sunnyside") for r in rows
        ])],
        ["sao_filings", "ofm_population"],
        note="Cities with at least {minimum} residents and less than {benchmark} days of coverage.",
    )
    return PageData(
        topic="places",
        figures=figures,
        charts={"coverage": chart},
    )
