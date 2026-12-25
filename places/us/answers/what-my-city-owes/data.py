"""What each city owes, as months of everything it took in, from the 2022 count, the newest year every city was asked.

Only 2022 is on the page. In 2022 the Census Bureau stopped counting pension fund money as a government's income, began to
count what it pays into its own pension fund as spending, and dropped debt issued for others, so 2017 can't be set beside it.

A city with no debt line is never called debt free. Of 76 such cities in Texas, at least 31 owe money in the state's own list.
Out as well: every place whose debt total has a note saying it is probably wrong. That is Wisconsin and Kentucky.
The notes and the audits behind them are in places/us/spending-governments.
"""

from engine.answers import Chart, PageData, Places, Point, Series
from engine.facts import lower, when

MONEY, PEOPLE = "us/spending-governments", "us/about-population"
YEAR = "the 2022 count"
SMALLEST = 1000
KINDS = "'city', 'town', 'county'"
MANY = {"city": "cities", "town": "towns", "county": "counties"}


def amount(measure, category="", year="2022"):
    return f"(SELECT value FROM f x WHERE x.pk = t.pk AND x.measure = 'spending-governments/{measure}' AND x.category = '{category}' AND x.period = 'FY{year}')"


def wrong(year="2022"):
    """The places whose debt total in one count is probably wrong, from the notes of the source."""
    return ("(SELECT n.place FROM notes n JOIN measures m ON m.pk = n.measure WHERE m.id = 'us/spending-governments/debt' "
            f"AND n.category = '' AND n.period = 'FY{year}' AND n.kind = 'likely_error')")


# Everyone the Census Bureau didn't mostly guess. `owes` also leaves out debt that its own interest contradicts:
# more than three years of income with almost no interest, or interest above a fifth of the debt.
BASE = f"""
    WITH RECURSIVE asked AS MATERIALIZED (
        SELECT t.pk, t.id, t.kind, t.state, t.through AS closed, t.value AS income, r.value AS residents, {amount('debt')} AS debt,
               COALESCE({amount('spending', 'Interest on debt')}, 0) AS interest, {amount('spending')} AS spent,
               COALESCE({amount('spending', 'Water and sewer')}, 0) AS water, COALESCE({amount('spending', 'Electricity and gas')}, 0) AS power
        FROM f t JOIN f r ON r.pk = t.pk AND r.measure = 'about-population/population' AND r.category = '' AND r.period = '2022'
        WHERE t.measure = 'spending-governments/revenue' AND t.category = '' AND t.period = 'FY2022' AND t.active = 1
          AND t.kind IN ({KINDS}) AND t.value > 0 AND r.value >= {SMALLEST} AND t.state <> 'wi' AND t.pk NOT IN {wrong()}
          AND NOT EXISTS (SELECT 1 FROM f e WHERE e.pk = t.pk AND e.measure = 'spending-governments/estimated_share'
                          AND e.category IN ('Debt', 'Money in') AND e.period = 'FY2022' AND e.value > 50)
    ), owes AS MATERIALIZED (
        SELECT *, 12.0 * debt / income AS months, 100.0 * interest / spent AS cents FROM asked
        WHERE debt > 0 AND spent > 0 AND interest <= 0.2 * debt AND NOT (debt > 3 * income AND interest < 0.002 * debt)
    ), cities AS (SELECT * FROM owes WHERE kind = 'city')"""


def middle(column, rows="cities"):
    return f"{BASE} SELECT {column} FROM {rows} ORDER BY {column} LIMIT 1 OFFSET (SELECT (COUNT(*) - 1) / 2 FROM {rows})"


# Each place beside the 100 just larger and the 100 just smaller of its kind, all within half to twice its size.
PLACES = BASE + f""",
    steps(step) AS (SELECT -100 UNION ALL SELECT step + 1 FROM steps WHERE step < 100),
    line AS MATERIALIZED (SELECT *, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY residents, pk) AS n FROM owes),
    near AS (
        SELECT a.pk, b.months, ROW_NUMBER() OVER (PARTITION BY a.pk ORDER BY b.months) AS n, COUNT(*) OVER (PARTITION BY a.pk) AS peers
        FROM line a JOIN steps JOIN line b ON b.kind = a.kind AND b.n = a.n + steps.step
        WHERE steps.step <> 0 AND b.residents BETWEEN a.residents / 2 AND a.residents * 2
    ), peer AS (SELECT pk, months FROM near WHERE n = (peers + 1) / 2 AND peers >= 30
    ), ranked AS (SELECT kind, cents, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY cents) AS n, COUNT(*) OVER (PARTITION BY kind) AS places FROM owes
    ), usual AS (SELECT kind, cents FROM ranked WHERE n = (places + 1) / 2)
    SELECT o.id, o.kind, o.months, o.cents, u.cents AS usual, p.months AS peer, o.water / o.spent AS water, o.power / o.spent AS power, NULL AS interest, o.closed, 0 AS doubted
    FROM owes o JOIN usual u ON u.kind = o.kind LEFT JOIN peer p ON p.pk = o.pk
    UNION ALL
    SELECT id, kind, NULL, NULL, NULL, NULL, 0, 0, NULLIF(interest, 0), closed, 0 FROM asked WHERE debt IS NULL
    UNION ALL
    SELECT t.id, t.kind, NULL, NULL, NULL, NULL, 0, 0, NULL, t.through, 1 FROM f t JOIN f r ON r.pk = t.pk AND r.measure = 'about-population/population' AND r.category = '' AND r.period = '2022'
    WHERE t.measure = 'spending-governments/revenue' AND t.category = '' AND t.period = 'FY2022' AND t.active = 1 AND (t.state = 'wi' OR t.pk IN {wrong()}) AND t.kind IN ({KINDS}) AND r.value >= {SMALLEST}"""

STATES = BASE + """,
    lined AS (SELECT state, months, ROW_NUMBER() OVER (PARTITION BY state ORDER BY months) AS n, COUNT(*) OVER (PARTITION BY state) AS cities,
                     SUM(months > 12) OVER (PARTITION BY state) AS over_year FROM cities)
    SELECT state AS id, months, cities, over_year AS n, 100.0 * over_year / cities AS share FROM lined WHERE n = (cities + 1) / 2
    UNION ALL SELECT 'wi', NULL, NULL, NULL, NULL UNION ALL SELECT 'ky', NULL, NULL, NULL, NULL"""


def months(value, name):
    if value < 0.5:
        return "less than a month"
    return "about a month" if value < 1.5 else f"{{{name}}} months"


KENTUCKY = "In the three Kentucky cities we set beside their own audits, the 2022 count was 0.6 to 1.8 times what the audit says."

# Cities whose audits say something else. The notes of the source hold the same numbers.
AUDITED = {
    "ky/louisville": "Its audit says $634 million in bonds and notes in June 2022. The Census count says $539 million that year, and then $4.4 billion two years later. "
                     "The later number may include separate bodies, such as the sewer district.",
    "ky/covington": "Its audit says $67.7 million in bonds and notes in June 2022. The Census count says $120 million, because it lists most of them twice, as short-term and as long-term debt.",
    "ky/danville": "Its audit says $68.6 million in bonds and notes in June 2022. The Census count says $42.1 million that year, and then $107.7 million two years later.",
}


# Wisconsin cities we set beside their own audits for 2021: what the audit says, then the Census count. The page's sources hold the same numbers.
AUDITED_WI = {
    "wi/appleton": ("$185.8 million", "$282 million"), "wi/wausau": ("$191.9 million", "$305.9 million"),
    "wi/marshfield": ("$89.3 million", "$132.5 million"), "wi/madison": ("$807.4 million", "$1,148.1 million"),
    "wi/oshkosh": ("$336.4 million", "$565.5 million"), "wi/green-bay": ("$219.4 million", "$302.1 million"),
    "wi/racine": ("$178.9 million", "$178.9 million"), "wi/kaukauna": ("$135.5 million", "$135.5 million"),
}


def say_place(row):
    kind = MANY[row["kind"]]
    if row["id"] in AUDITED_WI:
        audit, count = AUDITED_WI[row["id"]]
        if audit == count:
            return (f"{{place}} owed **{audit}**, by its own audit for 2021, and the Census count agrees. We still left Wisconsin out of the comparisons. "
                    "In six of eight cities we checked there, the count is about one and a half times what the audit says.")
        return f"{{place}} owed **{audit}**, by its own audit for 2021. The Census count says {count}, which is too high, so we go by the audit."
    if row["id"].startswith("wi/"):
        return ("We don't show a number for {place}, because the 2022 count looks wrong for Wisconsin. In six of eight cities we checked there, "
                "it is about one and a half times what the city's own audit says. The yearly financial report of {place} should have the real figure.")
    if row["id"] in AUDITED:
        return "We can't tell you yet how many months of income {place} owes. " + AUDITED[row["id"]]
    if row["doubted"]:
        return "We can't tell you yet how much {place} owes. " + KENTUCKY + " The yearly financial report of {place} should say."
    if row["months"] is None:
        if row["interest"]:
            return "{place} listed no debt in the 2022 count. But it paid **{interest}** in interest that year, so it probably owed something. We can't tell you yet how much. Its yearly financial report should say."
        return "{place} listed **no debt** in the 2022 count. We can't tell you yet if it really owed nothing, because some places leave that line blank."
    owed = months(row["months"], "months")
    words = [f"{{place}} owed **{owed}** of its income {lower(when(row['closed']))}."]
    if row["id"] == "ca/irvine":
        return words[0] + " But the city's audit says it isn't liable for any of it. Property owners in certain neighborhoods repay it."
    if row["peer"] and row["months"] > 12 and row["months"] > 4 * row["peer"]:
        return (f"We can't tell you yet how much {{place}} really owes. The 2022 count says **{owed}** of its income, next to {{peer}} in a typical {row['kind']} its size. "
                "That may include money that others repay. Its yearly financial report should say.")
    if row["peer"]:
        words.append(f"Half of {kind} its size owed more than {months(row['peer'], 'peer').removeprefix('about ')}.")
    if row["cents"] >= 0.5:
        usual = "one cent" if row["usual"] < 1.5 else "{usual} cents"
        beside = f", next to {usual} in a typical {row['kind']}" if round(row["cents"]) != round(row["usual"]) else f", the same as in a typical {row['kind']}"
        words.append("Interest took about " + ("a cent" if row["cents"] < 1.5 else "{cents} cents") + f" of every dollar it spent{beside}.")
    if row["peer"] and row["months"] >= 24 and row["months"] > 2 * row["peer"]:
        words.append("We can't tell you yet why its debt is so large for its size, or how much of it others repay, such as property owners or water customers. Its yearly financial report should say.")
    elif row["power"] >= 0.1:
        words.append("We can't tell you yet how much of it power customers repay in their bills. Its yearly financial report should say.")
    elif row["water"] >= 0.1:
        words.append("We can't tell you yet how much of it water and sewer customers repay in their bills. Its yearly financial report should say.")
    else:
        words.append("We can't tell you yet what it was borrowed for.")
    return " ".join(words)


def say_state(row):
    if row["id"] == "ky":
        return "We left {place} out. " + KENTUCKY
    if row["months"] is None:
        return "Cities in {place} aren't in the comparisons on this page. In six of eight we checked, the Census count is about one and a half times what the city's own audit says."
    if row["cities"] == 1:
        return f"Only one {{place}} city is in this count. It owed **{months(row['months'], 'months')}** of its income."
    if row["cities"] < 20:
        return "Of the {cities} {place} cities in this count, " + ("none" if not row["n"] else "**{n}**") + " owed more than a year of income."
    return f"In {{place}}, a typical city owed **{months(row['months'], 'months')}** of its income. " + ("None" if not row["n"] else "{share}") + " owed more than a year of income."


def build(db):
    def money(sql, unit, period=YEAR):
        return db.figure(sql, unit=unit, period=period, source_id=MONEY)

    later = BASE + f""", again AS (
        SELECT t.pk, t.months, 12.0 * {amount('debt', year='2024')} / {amount('revenue', year='2024')} AS later FROM cities t
        WHERE t.pk NOT IN {wrong('2024')} AND NOT EXISTS (SELECT 1 FROM f e WHERE e.pk = t.pk AND e.measure = 'spending-governments/estimated_share'
                          AND e.category IN ('Debt', 'Money in') AND e.period = 'FY2024' AND e.value > 50)
    ), both AS (SELECT * FROM again WHERE later > 0)"""

    figures = {
        "cities": money(BASE + " SELECT COUNT(*) FROM cities", "count"),
        "months": money(middle("months"), "count"),
        "over_year": money(BASE + " SELECT 100.0 * SUM(months > 12) / COUNT(*) FROM cities", "percent"),
        "irvine": money("SELECT value FROM f WHERE id = 'ca/irvine' AND measure = 'spending-governments/debt' AND category = '' AND period = 'FY2022'", "usd"),
        "irvine_months": money(BASE + " SELECT months FROM cities WHERE id = 'ca/irvine'", "count"),
        "pooled": money(BASE + " SELECT 12.0 * SUM(debt) / SUM(income) FROM cities", "count"),
        "cents": money(middle("cents"), "count"),
        "blank": money(BASE + " SELECT COUNT(*) FROM asked WHERE kind = 'city' AND debt IS NULL", "count"),
        "blank_interest": money(BASE + " SELECT COUNT(*) FROM asked WHERE kind = 'city' AND debt IS NULL AND interest > 0", "count"),
        "again": money(later + " SELECT COUNT(*) FROM both", "count", "2022 to 2024"),
        "fell": money(later + " SELECT 100.0 * SUM(later < months) / COUNT(*) FROM both", "percent", "2022 to 2024"),
    }

    spread = db.rows(BASE + """ SELECT CASE WHEN months < 6 THEN 'Less than 6 months' WHEN months <= 12 THEN '6 months to a year' ELSE 'More than a year' END AS size,
            100.0 * COUNT(*) / SUM(COUNT(*)) OVER () AS pct, MIN(months) > 12 AS over_year FROM cities GROUP BY size ORDER BY MIN(months)""")
    sizes = db.rows(BASE + """, sized AS (
            SELECT months, residents, CASE WHEN residents < 10000 THEN '1,000 to 9,999 people' WHEN residents < 50000 THEN '10,000 to 49,999'
                   WHEN residents < 250000 THEN '50,000 to 249,999' ELSE '250,000 or more' END AS size FROM cities
        ), lined AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY size ORDER BY months) AS n, COUNT(*) OVER (PARTITION BY size) AS cities,
                            MIN(residents) OVER (PARTITION BY size) AS smallest FROM sized)
        SELECT size, months FROM lined WHERE n = (cities + 1) / 2 ORDER BY smallest""")
    charts = {
        "spread": Chart("shares", "Share of cities by how much of their yearly income they owe", "percent",
                        [Series("Share of cities", [Point(r["size"], r["pct"], highlight=bool(r["over_year"])) for r in spread])], [MONEY, PEOPLE],
                        note="Cities of 1,000 people or more that listed debt in the 2022 count."),
        "sizes": Chart("bars", "Months of income a typical city owes, by size of city", "count",
                       [Series("A typical city", [Point(r["size"], r["months"], highlight=r["size"].startswith("250,000")) for r in sizes])], [MONEY, PEOPLE],
                       suffix=" months", note="The 2022 count."),
    }

    def spec(unit, *names):
        return {n: dict(unit=unit, period=YEAR, source_id=MONEY) for n in names}

    rows = [*db.place_rows(PLACES, say=say_place, **spec("count", "months", "peer", "cents", "usual"), **spec("usd", "interest")),
            *db.place_rows(STATES, say=say_state, **spec("count", "months", "cities", "n"), **spec("percent", "share"))]
    return PageData("places", figures, charts, {"city-debt": Places("How much does {place} owe?", "", "oh/columbus", {}, rows)})
