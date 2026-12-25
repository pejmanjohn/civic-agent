"""Crime reported to police since 1979, for the country and the states, and since 2022 for cities and counties."""

from engine.answers import AnswerError, Chart, Database, PageData, Places, Point, Series

SOURCE, PEOPLE = "us/results-crime", "us/about-population"
FIRST, WORST, LAST = "1979", "1991", "2025"  # the first year held, the worst for violent crime, the newest
BEFORE, HIGH = "2019", "2022"
THEFTS = "thefts and break-ins"
SKIP = "2021"  # too few police sent reports, and the FBI says not to compare it with any other year
SINCE = "2022 to 2025"
SMALLEST = 10_000  # residents in the cities we count
ENOUGH = 50        # with fewer crimes than this in both years, a few of them change the picture

# The FBI says Alabama, Montana and New York can't be compared with their own earlier years, and that it had little from North Dakota for 2025.
BROKEN = ("al", "mt", "ny")
THIN = "nd"
LONG = f"id NOT IN ({', '.join(repr(s) for s in (*BROKEN, THIN))})"

# One row for each place and year, for the country and the states: crimes, and people as the FBI counted them.
YEARS = """
    WITH y AS (
        SELECT id, name, period,
               max(CASE WHEN measure = 'results-crime/estimated_violent' AND category = '' THEN value END) AS violent,
               max(CASE WHEN measure = 'results-crime/estimated_property' AND category = '' THEN value END) AS property,
               max(CASE WHEN category = 'Murder' THEN value END) AS murder,
               max(CASE WHEN category = 'Burglary' THEN value END) AS burglary,
               max(CASE WHEN measure = 'results-crime/crime_population' THEN value END) AS people
        FROM f WHERE measure IN ('results-crime/estimated_violent', 'results-crime/estimated_property', 'results-crime/crime_population')
        GROUP BY id, period
    )"""
# Each state now, beside two earlier years. All three are for each person.
STATES = YEARS + f"""
    , s AS (
        SELECT n.id, n.name, 1000 * n.violent / n.people AS rate,
               100 * (n.violent / n.people / (h.violent / h.people) - 1) AS violent, 100 * (n.property / n.people / (h.property / h.people) - 1) AS property,
               100 * (n.violent / n.people / (w.violent / w.people) - 1) AS long
        FROM y n JOIN y h ON h.id = n.id AND h.period = '{HIGH}' JOIN y w ON w.id = n.id AND w.period = '{WORST}'
        WHERE n.period = '{LAST}' AND n.id <> 'us'
    )"""
# Each city, town and county, with the first and last full year its police sent. A figure far from the years beside it is left out.
LOCAL = """
    WITH c AS (
        SELECT f.id, f.name, f.kind, f.state, f.reg_pop, f.period, substr(f.measure, 15) AS what, f.value FROM f
        WHERE (f.measure LIKE 'results-crime/police%' OR f.measure LIKE 'results-crime/sheriff%' OR f.measure LIKE 'results-crime/county_police%')
              AND f.category = '' AND f.active = 1
              AND NOT EXISTS (SELECT 1 FROM notes n JOIN measures m ON m.pk = n.measure
                              WHERE n.place = f.pk AND n.kind = 'likely_error' AND n.period = f.period AND m.id = 'us/' || f.measure)
    ), one AS (
        SELECT id, name, kind, state, reg_pop, period, replace(replace(what, '_violent', ''), '_property', '') AS who,
               max(CASE WHEN what LIKE '%_violent' THEN value END) AS violent, max(CASE WHEN what LIKE '%_property' THEN value END) AS property
        FROM c GROUP BY id, period, who HAVING violent + property > 0  /* a year of nothing at all is more often a year nobody sent */
    ), l AS (
        SELECT a.id, a.name, a.kind, a.state, a.reg_pop, a.who, a.period AS was, b.period AS now,
               a.violent AS v_was, b.violent AS v_now, a.property AS p_was, b.property AS p_now
        FROM one a JOIN one b ON b.id = a.id AND b.who = a.who
        WHERE a.period = (SELECT min(period) FROM one x WHERE x.id = a.id AND x.who = a.who)
          AND b.period = (SELECT max(period) FROM one x WHERE x.id = a.id AND x.who = a.who)
    )"""
CITIES = LOCAL + f", k AS (SELECT * FROM l WHERE kind IN ('city', 'town') AND was = '{HIGH}' AND now = '{LAST}' AND reg_pop >= {SMALLEST})"

# Places with no police of their own, and who does the work. Each is in the FBI's list under the county.
SERVED = {"nv/las-vegas": "nv/clark-county", "ny/hempstead-town": "ny/nassau-county",
          "ny/north-hempstead-town": "ny/nassau-county", "ny/oyster-bay-town": "ny/nassau-county"}


def figures(db: Database):
    rose = [r["id"] for r in db.rows(STATES + " SELECT id FROM s WHERE violent >= 0")]
    if rose != ["ks"]:
        raise AnswerError(f"the page says violent crime rose only in Kansas since {HIGH}, and it rose in {rose}")
    changes = db.rows(YEARS + """ SELECT b.period, b.murder / a.murder AS times FROM y a JOIN y b ON b.id = a.id AND CAST(b.period AS int) = CAST(a.period AS int) + 1
                      WHERE a.id = 'us' ORDER BY times""")
    if (changes[-1]["period"], changes[0]["period"]) != ("2020", LAST):
        raise AnswerError("2020 is no longer the biggest rise in murder in one year, or the newest year the biggest drop")

    def one(sql, unit, period, **more):
        return db.figure(YEARS + sql, unit=unit, period=period, source_id=SOURCE, **more)

    def every(what, year):
        return one(f" SELECT people / {what} FROM y WHERE id = 'us' AND period = '{year}'", "count", year)

    def fell(what, a, b):
        return one(f" SELECT 100 * (1 - b.{what} / b.people / (a.{what} / a.people)) FROM y a JOIN y b ON b.id = a.id AND b.period = '{b}' WHERE a.id = 'us' AND a.period = '{a}'", "percent", f"{a} to {b}")

    def state(sql, unit, period):
        return db.figure(STATES + sql, unit=unit, period=period, source_id=SOURCE)

    def moved(what, a, b, way):
        """States, without D.C., where the rate moved that way."""
        return one(f" SELECT count(*) FROM y a JOIN y b ON b.id = a.id AND b.period = '{b}' WHERE a.id NOT IN ('us', 'dc') AND a.period = '{a}' "
                   f"AND b.{what} / b.people {way} a.{what} / a.people", "count", f"{a} to {b}")

    def cities(sql, unit="percent"):
        return db.figure(CITIES + sql, unit=unit, period=SINCE, source_id=SOURCE)

    def murders(year):
        return one(f" SELECT murder FROM y WHERE id = 'us' AND period = '{year}'", "count", year)

    return {
        "years": one(f" SELECT CAST('{LAST}' AS int) - CAST('{FIRST}' AS int) FROM y LIMIT 1", "count", f"{FIRST} to {LAST}"),
        "breakin_then": every("burglary", "1980"),
        "breakin_now": every("burglary", LAST),
        "violent_then": every("violent", WORST),
        "violent_now": every("violent", LAST),
        "violent_fall": fell("violent", WORST, LAST),
        "murder_rise": one(f" SELECT 100 * (b.murder / a.murder - 1) FROM y a JOIN y b ON b.id = a.id AND b.period = '2020' WHERE a.id = 'us' AND a.period = '{BEFORE}'", "percent", "2019 to 2020"),
        "murder_drop": one(f" SELECT 100 * (1 - b.murder / a.murder) FROM y a JOIN y b ON b.id = a.id AND b.period = '{LAST}' WHERE a.id = 'us' AND a.period = '2024'", "percent", "2024 to 2025"),
        "murders_now": murders(LAST),
        "murders_2014": murders("2014"),
        "more_people": one(f" SELECT round((b.people - a.people) / 1e6) FROM y a JOIN y b ON b.id = a.id AND b.period = '{LAST}' WHERE a.id = 'us' AND a.period = '{FIRST}'", "count", f"{FIRST} to {LAST}"),
        "kansas": state(" SELECT violent FROM s WHERE id = 'ks'", "percent", SINCE),
        "alaska": state(f" SELECT rate / (SELECT 1000 * violent / people FROM y WHERE id = 'us' AND period = '{LAST}') FROM s WHERE id = 'ak'", "times", LAST),
        "cities": cities(" SELECT count(*) FROM k", "count"),
        "cities_violent": cities(" SELECT 100.0 * sum(v_now < v_was) / count(*) FROM k"),
        "cities_property": cities(" SELECT 100.0 * sum(p_now < p_was) / count(*) FROM k"),
        "left_out": db.figure("SELECT count(*) FROM notes n JOIN measures m ON m.pk = n.measure JOIN places p ON p.pk = n.place "
                              "WHERE n.kind = 'likely_error' AND m.id LIKE 'us/results-crime/%' AND p.kind <> 'state' AND p.id <> 'us'", unit="count", period=SINCE, source_id=SOURCE),
        "held": db.figure("SELECT 1000 * round(count(*) / 1000.0) FROM f WHERE measure LIKE 'results-crime/%' AND measure NOT LIKE '%estimated%' AND measure <> 'results-crime/crime_population'", unit="count", period=SINCE, source_id=SOURCE),
        "nineties": moved("violent", WORST, "2000", ">="),
        "murder_states": moved("murder", BEFORE, "2020", "<="),
    }


def charts(db: Database) -> dict[str, Chart]:
    def yearly(name, what, per=""):
        return db.series(name, YEARS + f" SELECT period, {what} {per} FROM y WHERE id = 'us' AND period <> '{SKIP}' ORDER BY period")

    states = db.rows(STATES + f" SELECT id, name, long FROM s WHERE {LONG} ORDER BY long")
    up = {r["id"] for r in states if r["long"] > 0}
    if up != {"ak", "sd", "vt", "wv"}:
        raise AnswerError(f"the page names the states with more violent crime than in {WORST}, and they are now {sorted(up)}")
    gap = "Too few police sent reports in 2021 to compare it with other years, so it's blank."
    return {
        "main": Chart("lines", "Violent crimes reported to police for every 1,000 people", "index", [yearly("Violent crimes", "1000 * violent", "/ people")], [SOURCE], noun="Year", note=gap),
        "murder": Chart("columns", "Murders counted by police in the United States", "count", [yearly("Murders", "murder")], [SOURCE], noun="Year", note=gap),
        "states": Chart("dots", "Change in violent crime for each person, 1991 to 2025, by state", "percent",
                        [Series("Change since 1991", [Point(r["name"], r["long"], highlight=r["long"] > 0, named=r["id"] in up | {"ct", "ca", "tx"}) for r in states])], [SOURCE],
                        noun="State", plus=True,
                        note="Alabama, Montana, New York and North Dakota are left out. The FBI says their numbers can't be compared, or that it had too few."),
    }


def my_place(db: Database) -> Places:
    country = db.rows(YEARS + f" SELECT 100 * (b.violent / a.violent - 1) AS v, 100 * (b.property / a.property - 1) AS p FROM y a JOIN y b ON b.id = a.id AND b.period = '{LAST}' WHERE a.id = 'us' AND a.period = '{HIGH}'")[0]
    if not country["v"] < 0 > country["p"]:
        raise AnswerError("the country's counts no longer fell since 2022, and the box says they did")
    sql = LOCAL + f"""
        , ranked AS (SELECT *, row_number() OVER (PARTITION BY id ORDER BY who = 'sheriff') AS n FROM l),
        served AS (SELECT * FROM (VALUES {', '.join(f"('{a}', '{b}')" for a, b in SERVED.items())})),
        r AS (
            SELECT id, kind, reg_pop, was, now, v_was, v_now, p_was, p_now, who, '' AS county, id AS counted FROM ranked WHERE n = 1
            UNION ALL
            SELECT s.column1, 'served', p.population, r.was, r.now, r.v_was, r.v_now, r.p_was, r.p_now, r.who, r.name, r.id
            FROM served s JOIN ranked r ON r.id = s.column2 AND r.n = 1 JOIN places p ON p.id = s.column1
        )
        SELECT r.*, abs(100.0 * (v_now / nullif(v_was, 0) - 1)) AS violent, abs(100.0 * (p_now / nullif(p_was, 0) - 1)) AS property,
               {-country["v"]} AS us_violent, {-country["p"]} AS us_property,
               100.0 * (b.value / a.value - 1) AS grew_signed, abs(100.0 * (b.value / a.value - 1)) AS grew
        FROM r LEFT JOIN f a ON a.id = r.id AND a.measure = 'about-population/population' AND a.category = '' AND a.period = r.was
               LEFT JOIN f b ON b.id = r.id AND b.measure = a.measure AND b.category = '' AND b.period = r.now
        ORDER BY r.id"""

    def say(r):
        who = {"police": "Police", "sheriff": "The sheriff's office", "county_police": "County police"}[r["who"]]
        where = {"sheriff": " That's only the area the sheriff covers, not the cities with police of their own.",
                 "county_police": " That leaves out cities with police of their own."}.get(r["who"], "")
        if r["counted"] == "nv/clark-county":
            who, where = "The Las Vegas police", " They serve the city and the parts of the county outside other cities."
        if r["kind"] == "served":
            who = "The police it shares with the county" if r["id"] == "nv/las-vegas" else f"The {r['county']} police, who serve it,"
            where = where if r["id"] == "nv/las-vegas" else " That's everywhere they work in the county."
        counted = f"{who} counted **{{v_now}}** violent {plural('crime', r['v_now'])} and {{p_now}} {'theft or break-in' if r['p_now'] == 1 else THEFTS} in {r['now']}"
        if r["was"] == r["now"] or r["was"] > "2023" or r["now"] < "2024":
            why = " It changed how it reports in 2024, so earlier years can't be compared." if r["id"] == "ca/los-angeles" else \
                  " That's the last full year we have." if r["now"] < "2024" else " We need more years to see which way it's going."
            return f"We can't say yet. {counted}." + why + where
        few_violent, few_thefts = (max(r[k + "_now"], r[k + "_was"]) < ENOUGH for k in "vp")
        before = f" In {r['was']} it was {{v_was}} and {{p_was}}."
        if few_thefts:
            return f"There's too little to say. {counted}." + before + where
        moves = [r["property"], 0 if few_violent else r["violent"]]
        if None in moves or max(moves) > 50:
            return f"We can't be sure. {counted}." + before + " A change that big can come from how crimes are counted, and these records don't say." + where
        v, p = way(r["v_was"], r["v_now"]), way(r["p_was"], r["p_now"])
        than, same = f"in {r['now']} than in {r['was']}", f"in {r['now']} as in {r['was']}"
        if few_violent:
            first = {"fewer": "Not theft.", "more": "Theft is.", "same": "Not much has changed."}[p]
            line = (f"{first} {who} counted {amount('property', p, bold=True)} {THEFTS} {same if p == 'same' else than}. "
                    f"There were {{v_now}} violent {plural('crime', r['v_now'])}, too few to show a trend.")
        else:
            first = {frozenset({"same"}): "Not much has changed.", frozenset({"fewer", "more"}): "It depends on the crime."}.get(frozenset({v, p}), "Yes." if "more" in (v, p) else "No.")
            line = (f"{first} {who} counted {amount('violent', v, bold=True)} violent crimes {same if v == 'same' else than}, "
                    f"{'but' if {v, p} == {'fewer', 'more'} else 'and'} {amount('property', p)} {THEFTS}.")
        if r["who"] == "police" and r["kind"] != "served" and (r["grew"] or 0) >= 5:
            line += f" The number of people living here {'grew' if r['grew_signed'] > 0 else 'fell'} {{grew}} over those years."
        if (r["was"], r["now"]) == (HIGH, LAST) and not few_violent:
            where += " These are totals, not counts for each person. The country's totals fell {us_violent} and {us_property}."
        return line + where

    count = lambda period: dict(unit="count", period=period, source_id=SOURCE)
    percent = lambda source=SOURCE: dict(unit="percent", period=SINCE, source_id=source)
    rows = db.place_rows(sql, say=say, v_now=count("the newest full year"), p_now=count("the newest full year"), v_was=count("the first full year"), p_was=count("the first full year"),
                         violent=percent(), property=percent(), us_violent=percent(), us_property=percent(), grew=percent(PEOPLE))
    return Places("Is crime going up in {place}?", "", "oh/columbus", {}, [*rows, *state_rows(db)])


def way(was, now):
    """Under 2% either way is no change worth a word."""
    if was == now or was and abs(now / was - 1) < 0.02:
        return "same"
    return "more" if now > was else "fewer"


def amount(name, direction, bold=False):
    if direction == "same":
        return "about as many"
    return f"**{{{name}}} {direction}**" if bold else f"{{{name}}} {direction}"


def plural(word, n):
    return word if n == 1 else word + "s"


def state_rows(db: Database):
    sql = STATES + " SELECT id, name, abs(violent) AS violent, violent AS v, abs(property) AS property, property AS p, abs(long) AS long, long AS l FROM s ORDER BY id"

    def turn(value, name):
        return "was about the same" if abs(value) < 2 else f"{'fell' if value < 0 else 'rose'} {{{name}}}"

    def say(r):
        name = "Washington, D.C.," if r["id"] == "dc" else r["name"]
        v, p = turn(r["v"], "violent").replace("{violent}", "**{violent}**"), turn(r["p"], "property")
        line = f"In {name} violent crime {v} from 2022 to 2025 for each person, and thefts and break-ins {p}."
        if r["id"] in BROKEN:
            return line + " The FBI says its earlier years were counted another way, so we can't go back further."
        if r["id"] == THIN:
            return line + " The FBI had only limited reports from here for 2025, so treat that as a rough guide."
        return line + (f" Violent crime is {{long}} {'lower' if r['l'] < 0 else 'higher'} than in 1991." if abs(r["l"]) >= 2 else " Violent crime is about where it was in 1991.")

    percent = dict(unit="percent", source_id=SOURCE)
    return db.place_rows(sql, say=say, violent=dict(period=SINCE, **percent), property=dict(period=SINCE, **percent), long=dict(period="1991 to 2025", **percent))


def build(db: Database) -> PageData:
    db.conn.execute("PRAGMA cache_size = -200000")
    return PageData("safety", figures(db), charts(db), {"my-crime": my_place(db)})
