"""Compare the same cities before and after removing identified utility costs."""

from answers import PageData, Chart, Database, Point, Series


# BARS 53 except cemeteries (536). Keep unallocated amounts in both totals.
CITIES = """
    WITH spending AS (
        SELECT g.id, g.name, p.value AS residents, ? AS minimum,
               MAX(CASE WHEN s.category = '' THEN s.value END) AS total,
               SUM(CASE WHEN s.category IN (
                   'Storm drainage', 'Cable and internet', 'Electric or gas utility',
                   'Water', 'Sewer and reclaimed water', 'Garbage and recycling',
                   'Combined utilities', 'Irrigation and reclamation'
               ) THEN s.value ELSE 0 END) AS utilities
        FROM governments g
        JOIN figures p ON p.government_id = g.id AND p.measure_id = 'population' AND p.category = ''
        JOIN figures s ON s.government_id = g.id AND s.period = p.period AND s.measure_id = 'sao_spending'
        WHERE g.kind = 'city' AND p.period = '2024'
          AND NOT EXISTS (
              SELECT 1 FROM notes n WHERE n.government_id = g.id AND n.period = p.period
                AND n.measure_id IN ('population', 'sao_spending') AND n.kind = 'likely_error'
          )
        GROUP BY g.id
    ), rates AS (
        SELECT *, total / residents AS reported, (total - utilities) / residents AS adjusted
        FROM spending WHERE residents >= minimum AND total IS NOT NULL
    ), ranked AS (
        SELECT *, RANK() OVER (ORDER BY reported DESC) AS full_rank,
                  RANK() OVER (ORDER BY adjusted DESC) AS adjusted_rank
        FROM rates
    )
"""
MINIMUM = 10_000


def build(db: Database) -> PageData:
    figures = {}
    for key, query, unit, source in [
        ("minimum", "SELECT MIN(minimum) FROM ranked", "count", "ofm_population"),
        ("cities", "SELECT COUNT(*) FROM ranked", "count", "sao_filings"),
        ("full", "SELECT reported FROM ranked WHERE id = 'city:seattle'", "usd_per_person", "sao_filings"),
        ("adjusted", "SELECT adjusted FROM ranked WHERE id = 'city:seattle'", "usd_per_person", "sao_filings"),
        ("before", "SELECT full_rank FROM ranked WHERE id = 'city:port-angeles'", "count", "sao_filings"),
        ("after", "SELECT adjusted_rank FROM ranked WHERE id = 'city:port-angeles'", "count", "sao_filings"),
        ("share", "SELECT 100.0 * utilities / total FROM ranked WHERE id = 'city:port-angeles'", "percent", "sao_filings"),
    ]:
        figures[key] = db.figure(CITIES + query, MINIMUM, period="2024", unit=unit, source_id=source)

    for key, city, category, period in [
        ("sewer_after", "city:port-angeles", "Sewer and reclaimed water", "2024"),
        ("sewer_before", "city:port-angeles", "Sewer and reclaimed water", "2023"),
        ("parks_tacoma", "special:1660", "", "2024"),
    ]:
        figures[key] = db.figure(
            "SELECT value FROM figures WHERE government_id = ? AND measure_id = 'sao_spending' "
            "AND category = ? AND period = ?",
            city, category, period, period=period, unit="usd", source_id="sao_filings",
        )
    figures["seattle_core"] = db.figure(
        CITIES + """SELECT (total - utilities - (
              SELECT SUM(value) FROM figures WHERE government_id = 'city:seattle' AND period = '2024'
                AND measure_id = 'sao_spending'
                AND category IN ('Fire and emergency medical services', 'Libraries', 'Parks')
            )) / residents FROM ranked WHERE id = 'city:seattle'""",
        MINIMUM, period="2024", unit="usd_per_person", source_id="sao_filings",
    )

    charts = {}
    for field, title in [
        ("adjusted", "City spending per resident in 2024, excluding utility services"),
        ("reported", "The same comparison with utilities included"),
    ]:
        rows = db.rows(CITIES + f"SELECT * FROM ranked ORDER BY {field} DESC, name LIMIT 7", MINIMUM)
        charts[field] = Chart(
            "bars", title, "usd_per_person",
            [Series("Spending per resident", [
                Point(r["name"], r[field], link="/places/" + r["id"].split(":")[1],
                      highlight=r["name"] == "Seattle") for r in rows
            ])],
            ["sao_filings", "ofm_population"],
        )

    return PageData(
        topic="places",
        figures=figures,
        charts=charts,
    )
