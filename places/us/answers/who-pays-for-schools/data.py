"""Who pays for public schools: the state, local money or the federal government, in the country, each state and each district."""

from engine.answers import AnswerError, Chart, Database, PageData, Places, Point, Series

MONEY = "us/spending-schools"
NOW, BEFORE = "2023-24", "2018-19"
HARTFORD, LEBANON = "vt/schools/hartford", "nh/schools/lebanon"
FEWEST = 10          # a state with fewer districts has no middle to speak of
SMALLEST = 100_000   # dollars. Below this it is an office and not a school system

# A city, county or state that runs more than one school system holds each under a category, so add them up.
SHARES = """
    WITH paid AS MATERIALIZED (
        SELECT l.pk, l.id, l.kind, l.state, l.period, SUM(l.value) AS l, SUM(s.value) AS s, SUM(d.value) AS d, SUM(l.value + s.value + d.value) AS total,
               SUM(l.status = 'estimated' OR d.status = 'estimated') AS estimated, MAX(s.status = 'estimated') AS state_estimated
        FROM f l JOIN f s ON s.pk = l.pk AND s.measure = 'spending-schools/state' AND s.category = l.category AND s.period = l.period
        JOIN f d ON d.pk = l.pk AND d.measure = 'spending-schools/federal' AND d.category = l.category AND d.period = l.period
        WHERE l.measure = 'spending-schools/local' AND l.active = 1 AND (l.kind <> 'state' OR l.category = '' OR l.id = 'dc')
        GROUP BY l.pk, l.period
    ), share AS (SELECT *, 100.0 * l / total AS local, 100.0 * s / total AS from_state, 100.0 * d / total AS federal FROM paid WHERE total > 0)"""
STATES = SHARES + ", st AS (SELECT * FROM share WHERE kind = 'state' AND id NOT IN ('dc', 'pr'))"
DISTRICTS = SHARES + f""", ds AS (
        SELECT * FROM share WHERE kind NOT IN ('state', 'country') AND period = '{NOW}' AND total >= {SMALLEST} AND estimated = 0
          AND pk IN (SELECT pk FROM f WHERE measure = 'services-schools/students' AND value > 0)
    ), o AS (
        SELECT state, from_state, ROW_NUMBER() OVER (PARTITION BY state ORDER BY from_state) AS n, COUNT(*) OVER (PARTITION BY state) AS size FROM ds
    ), m AS (
        SELECT state, MAX(size) AS districts, AVG(CASE WHEN n IN ((size + 1) / 2, (size + 2) / 2) THEN from_state END) AS middle FROM o GROUP BY state
    )"""
SPENT = f"SELECT value FROM f WHERE id = ? AND measure = 'spending-schools/current' AND category = '' AND period = '{NOW}'"
SPECIAL = {"dc": "Washington, D.C. isn't part of a state. The city pays **{local}** of its school money, and the federal government pays {federal}.",
           "pr": "In Puerto Rico, the federal government pays **{federal}** of the schools' money. Puerto Rico's own government pays {from_state}."}


def two_biggest(r) -> str:
    """The two biggest payers. The third is "the rest", because three rounded shares often add up to 99 or 101."""
    payers = [("the state", "from_state", "the state's"), ("local money", "local", "local"), ("the federal government", "federal", "federal")]
    (who, first, _), (other, second, _), (_, _, rest) = sorted(payers, key=lambda payer: -r[payer[1]])
    if r[first] > 99.9:
        return f"{who} pays **all of it**."
    return f"{who} pays **{{{first}}}** and {other} pays {{{second}}}. The rest is {rest}."


def say(r) -> str:
    line = two_biggest(r)
    line = line[0].upper() + line[1:]
    if r["state"] == "tx" and r["local"] > 50:
        line += " Some Texas districts have to send part of their local taxes to the state. That part still counts as local here."
    if (r["districts"] or 0) >= FEWEST:
        line += f" In a typical {r['state_name']} district, the state pays {{middle}}."
    if r["state_estimated"]:
        line += " A small part of the state's money is the Census Bureau's estimate."
    return line


def build(db: Database) -> PageData:
    db.conn.execute("PRAGMA cache_size = -200000")

    def share(who, place, period=NOW, **more):
        return db.figure(SHARES + f" SELECT {who} FROM share WHERE id = ? AND period = ?", place, period, unit="percent", period=period, source_id=MONEY, **more)

    def spent(place):
        return db.figure(SPENT, place, unit="usd_per_student", period=NOW, source_id=MONEY)

    figures = {
        "vt_state": share("from_state", "vt"), "nh_local": share("local", "nh"),
        "us_state": share("from_state", "us"), "us_local": share("local", "us"),
        "us_federal": share("federal", "us"), "federal_before": share("federal", "us", BEFORE), "nh_state": share("from_state", "nh"),
        "hartford": share("from_state", HARTFORD), "lebanon": share("local", LEBANON),
        "id_state": share("from_state", "id"), "id_spent": spent("id"), "ny_state": share("from_state", "ny"), "ny_spent": spent("ny"),
    }
    states = db.rows(STATES + f""" SELECT st.*, p.name, c.value AS spent FROM st JOIN places p ON p.pk = st.pk
        JOIN f c ON c.pk = st.pk AND c.measure = 'spending-schools/current' AND c.category = '' AND c.period = st.period ORDER BY st.period, st.from_state""")
    now = [r for r in states if r["period"] == NOW]
    order = {period: [r["id"] for r in states if r["period"] == period] for period in ("2013-14", BEFORE, NOW)}
    mean = lambda key: sum(r[key] for r in now) / len(now)
    spread = lambda a, b: sum((r[a] - mean(a)) * (r[b] - mean(b)) for r in now)
    towns = {r["id"]: r for r in db.rows(SHARES + " SELECT * FROM share WHERE id IN (?, ?) AND period = ?", HARTFORD, LEBANON, NOW)}
    per = {place: db.value(SPENT, place) for place in towns}
    checks = {
        "50 states": len(now) == 50,
        "Vermont's state pays the most in every year": all(ids[-1] == "vt" for ids in order.values()),
        "New Hampshire's pays the least, five years earlier too": order[NOW][0] == order[BEFORE][0] == "nh",
        "Idaho spends the least on each student": min(now, key=lambda r: r["spent"])["id"] == "id",
        "New York spends the most": max(now, key=lambda r: r["spent"])["id"] == "ny",
        "Idaho's state share is one of the biggest, and New York's is below the middle": order[NOW].index("id") >= 44 and order[NOW].index("ny") < 25,
        "no pattern between who pays and how much is spent": abs(spread("from_state", "spent") / (spread("from_state", "from_state") * spread("spent", "spent")) ** 0.5) < 0.2,
        "the two towns spend about the same": 0.9 < per[HARTFORD] / per[LEBANON] < 1.1,
        "federal money is the smallest part": figures["us_federal"].value < 15,
    }
    if not all(checks.values()):
        raise AnswerError(f"the results changed; reread the page before publishing it: {[name for name, ok in checks.items() if not ok]}")

    def town(name, place):
        r = towns[place]
        return Series(name, [Point("From the state", r["from_state"]), Point("Local money", r["local"]),
                             Point("Spent on each student", per[place], unit="usd_per_student")])

    charts = {
        "main": Chart("dots", "How much of each state's school money comes from the state government", "percent",
                      [Series("From the state", [Point(r["name"], r["from_state"], highlight=r["id"] == "vt", second=r["id"] == "nh",
                                                       more=[f"Local {r['local']:.0f}%, federal {r['federal']:.0f}%"]) for r in now])], [MONEY],
                      noun="State", zero=True, note="Each dot is a state. School year 2023-24."),
        "towns": Chart("versus", "Who pays for schools on each side of the river, 2023-24", "percent",
                       [town("Hartford, Vermont", HARTFORD), town("Lebanon, New Hampshire", LEBANON)], [MONEY],
                       note="The rest is federal. Spending on each student is for running the schools, not for new buildings."),
        "spending": Chart("scatter", "The state's share and what schools spend on each student, by state, 2023-24", "usd_per_student",
                          [Series("Spent on each student", [Point(r["name"], r["spent"], x=r["from_state"], highlight=r["id"] == "vt", second=r["id"] == "nh",
                                                                  named=r["id"] in ("id", "ny", "hi")) for r in now])], [MONEY],
                          x={"label": "Share of school money from the state", "unit": "percent"}, noun="State", measure="Spent on each student"),
    }

    spec = {name: dict(unit="percent", period=NOW, source_id=MONEY) for name in ("local", "from_state", "federal", "middle", "nation")}
    nation = figures["us_state"].value

    def say_state(r):
        return SPECIAL.get(r["id"]) or f"In {r['name']}, {two_biggest(r)} Across the country, states pay {{nation}}."

    rows = [
        *db.place_rows(DISTRICTS + " SELECT ds.id, ds.state, ds.local, ds.from_state, ds.federal, ds.state_estimated, m.middle, m.districts, p.name AS state_name FROM ds "
                       "JOIN m ON m.state = ds.state JOIN places p ON p.id = ds.state ORDER BY ds.id", say=say, **spec_for(spec, "nation")),
        *db.place_rows(SHARES + " SELECT share.id, p.name, share.local, share.from_state, share.federal, ? AS nation FROM share JOIN places p ON p.pk = share.pk "
                       f"WHERE share.kind = 'state' AND share.period = '{NOW}' ORDER BY share.id", nation, say=say_state, **spec_for(spec, "middle")),
    ]
    return PageData("schools", figures, charts, {"school-payers": Places("Who pays for the schools in {place}?", "", "oh/schools/columbus-city", {}, rows)})


def spec_for(spec, without):
    return {name: what for name, what in spec.items() if name != without}
