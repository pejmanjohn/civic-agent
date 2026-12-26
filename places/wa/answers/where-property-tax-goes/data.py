"""Where the property tax on one example home goes, statewide and in each county, and who decides each part."""

from engine.answers import PageData, AnswerError, Chart, Database, PlaceRow, Places, Point, Series


YEAR = "2025"
HOME = 500_000  # the example home. The page says so in words.
SCHOOLS = {"Local school taxes": ("Local school districts",), "The state's school tax": ("State schools",)}
MAIN = {
    "County government and roads": ("County government", "County roads"),
    "Cities and towns": ("Cities and towns",),
    "Fire and ambulance": ("Fire protection", "Emergency medical services"),
}
SMALL = {
    "Libraries": ("Libraries",), "Hospitals": ("Hospital districts",), "Parks": ("Parks",), "Ports": ("Ports",),
    "Sound Transit": ("Sound Transit",), "Flood control": ("Flood control",), "Cemeteries, water and other": ("Other districts",),
}
ALL = {**SCHOOLS, **MAIN, **SMALL}
SCHOOL = tuple(c for part in SCHOOLS.values() for c in part)
# Not decided by voters, as far as the records say. Everything else in property_tax_by_approval was.
NOT_VOTED = ("State school tax", "Other local levies")
AUBURN, FEDERAL_WAY, PASCO = "wa/schools/auburn", "wa/schools/federal-way", "wa/schools/pasco"
BONDS = "School bonds"


def among(names) -> str:
    return ", ".join("'" + name.replace("'", "''") + "'" for name in names)


def part_sql(where: str, measure: str = "wa/taxes-property/property_tax_billed") -> str:
    """The part of the example home's bill that goes to some taxes: the area's average rate, split the way its tax was split."""
    return (f"SELECT {HOME // 1000} * r.value * SUM(f.value) / t.value FROM figures f "
            "JOIN figures t ON t.government_id = f.government_id AND t.measure_id = f.measure_id AND t.period = f.period AND t.category = '' "
            "JOIN figures r ON r.government_id = f.government_id AND r.measure_id = 'wa/taxes-property/property_tax_average_rate' AND r.period = f.period AND r.category = '' "
            f"WHERE f.measure_id = '{measure}' AND f.category <> '' AND f.government_id = ? AND f.period = ? AND {where}")


def build(db: Database) -> PageData:
    def bill(place="wa", *categories, but=(), measure="wa/taxes-property/property_tax_billed", unit="usd", source_id="wa/taxes-property"):
        where = f"f.category IN ({among(categories)})" if categories else f"f.category NOT IN ({among(but)})" if but else "1"
        return db.figure(part_sql(where, measure), place, YEAR, unit=unit, period=YEAR, source_id=source_id)

    def left_over():
        votes = "wa/taxes-property-votes/property_tax_by_approval"
        parts = [part_sql("1"), part_sql(f"f.category NOT IN ({among(NOT_VOTED)})", votes), part_sql("f.category IN ('State schools')")]
        return db.figure("SELECT " + " - ".join(f"ROUND(({part}))" for part in parts), *("wa", YEAR) * 3, unit="usd", period=YEAR, source_id="wa/taxes-property-votes")

    def share(place, unit="percent"):
        """What schools get of all property tax billed in a place, in percent or in cents of every dollar."""
        return db.figure(
            f"SELECT 100.0 * SUM(CASE WHEN category IN ({among(SCHOOL)}) THEN value END) / SUM(CASE WHEN category = '' THEN value END) "
            "FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_billed' AND government_id = ? AND period = ?", place, YEAR, unit=unit, period=YEAR, source_id="wa/taxes-property")

    def school_tax(district):
        return db.figure(f"SELECT {HOME // 1000} * value FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_own_rate' AND category = '' AND government_id = ? AND period = ?",
                         district, YEAR, unit="usd", period=YEAR, source_id="wa/taxes-property")

    def typical_county(order):
        """County government and roads on the example home: the middle of the ten counties with the fewest or the most people."""
        return db.figure(
            "SELECT AVG(tax) FROM (SELECT tax, ROW_NUMBER() OVER (ORDER BY tax) AS spot FROM ("
            f"SELECT ({part_sql('f.category IN (' + among(MAIN['County government and roads']) + ')').replace('f.government_id = ? AND f.period = ?', 'f.government_id = p.government_id AND f.period = ?')}) AS tax "
            "FROM figures p WHERE p.measure_id = 'wa/about-income-and-inflation/population_april' AND p.category = '' AND p.period = 'FY' || ? AND p.government_id LIKE 'wa/%-county' "
            f"ORDER BY p.value {order} LIMIT 10)) WHERE spot IN (5, 6)", YEAR, YEAR, unit="usd", period=YEAR, source_id="wa/taxes-property")

    school_where = f"f.category IN ({among(SCHOOL)})"
    by_type = dict(measure="wa/taxes-property/property_tax_billed_by_type")
    figures = {
        "bill": bill(),
        "schools": bill("wa", *SCHOOL),
        "cents": share("wa", unit="count"),
        "state": bill("wa", "State schools"),
        "local": bill("wa", "Local school districts"),
        "extras": bill("wa", "School enrichment levies", **by_type),
        "loans": bill("wa", BONDS, **by_type),
        "buildings": bill("wa", "School building, technology and bus levies", **by_type),
        # Who decides.
        "voters": bill("wa", but=NOT_VOTED, measure="wa/taxes-property-votes/property_tax_by_approval", source_id="wa/taxes-property-votes"),
        # What is left of the printed bill, so that the three printed parts add up to it.
        "councils": left_over(),
        # Counties.
        "columbia": share("wa/columbia-county"),
        "franklin": share("wa/franklin-county"),
        "school_gap": db.figure(f"SELECT ({part_sql(school_where)}) - ({part_sql(school_where)})", "wa/franklin-county", YEAR, "wa/columbia-county", YEAR,
                                unit="usd", period=YEAR, source_id="wa/taxes-property"),
        "columbia_rest": bill("wa/columbia-county", but=SCHOOL),
        "franklin_rest": bill("wa/franklin-county", but=SCHOOL),
        "columbia_people": db.figure("SELECT value FROM figures WHERE measure_id = 'wa/about-income-and-inflation/population_april' AND category = '' AND government_id = 'wa/columbia-county' AND period = 'FY' || ?",
                                     YEAR, unit="count", period=YEAR, source_id="wa/about-population"),
        "few_people": typical_county("ASC"),
        "many_people": typical_county("DESC"),
        # Across the street.
        "auburn": school_tax(AUBURN),
        "federal_way": school_tax(FEDERAL_WAY),
    }
    f = {key: figure.value for key, figure in figures.items()}

    def bars(place):
        amounts = {name: bill_part(place, categories) for name, categories in ALL.items()}
        if abs(sum(amounts.values()) - db.value(part_sql("1"), place, YEAR)) > 0.01:
            raise AnswerError(f"the parts of the bill in {place} do not add up to the bill")
        points = [Point(name, amounts[name], highlight=True, part_of="Schools") for name in sorted(SCHOOLS, key=amounts.get, reverse=True)]
        points += [Point(name, amounts[name]) for name in sorted(MAIN, key=amounts.get, reverse=True) if amounts[name]]
        last = "Cemeteries, water and other"
        small = [name for name in sorted(SMALL, key=lambda n: (n != last, amounts[n]), reverse=True) if amounts[name]]
        return points + [Point(name, amounts[name], part_of="Everything else") for name in small]

    def bill_part(place, categories):
        found = db.rows(part_sql(f"f.category IN ({among(categories)})").replace("SELECT ", "SELECT COUNT(*) AS n, ", 1).replace(" FROM", " AS tax FROM", 1), place, YEAR)[0]
        return found["tax"] if found["n"] else 0.0

    # ---- one row for each county
    counties = db.rows("SELECT id, name FROM governments WHERE kind = 'county' ORDER BY name")
    rows, rest, part = [], {}, {}
    for county in counties:
        place, name = county["id"], county["id"].removeprefix("wa/")
        mine = {"home_bill": bill(place), "school_part": bill(place, *SCHOOL), "school_cents": share(place, unit="count")}
        rest[county["name"]], part[county["name"]] = mine["home_bill"].value - mine["school_part"].value, mine["school_cents"].value
        rows.append(PlaceRow(
            id=name, kind="county", name=county["name"], county=name, link="/wa/" + name, figures=mine, bars=bars(place),
            say="At the average tax rate here in 2025, a home valued at $500,000 would owe **{home_bill}**. Schools would get {school_part} of it, or {school_cents} cents of every dollar."))

    # ---- stop the build when a sentence on the page would stop being true
    if len(rows) != 39 or min(part, key=part.get) != "Columbia County" or max(part, key=part.get) != "Franklin County":
        raise AnswerError("the counties where schools get the smallest and largest part changed")
    if max(rest, key=rest.get) != "Columbia County" or min(rest, key=rest.get) != "Franklin County":
        raise AnswerError("Columbia and Franklin no longer have the highest and lowest taxes for everything else")
    if f["columbia_rest"] - f["franklin_rest"] < 2 * f["school_gap"]:
        raise AnswerError("the gap between the two counties is no longer mostly other taxes")
    if f["few_people"] < 1.75 * f["many_people"]:
        raise AnswerError("county taxes in small counties are no longer about twice those in large ones")
    loans = [bill(place, BONDS, **by_type).value for place in ("wa/franklin-county", "wa/columbia-county")]
    if loans[0] - loans[1] < 0.75 * f["school_gap"]:
        raise AnswerError("building loans are no longer most of the gap in school taxes between the two counties")
    passed = [r["period"] for r in db.rows("SELECT period FROM figures WHERE measure_id = 'wa/elections-schools/school_ballot_passed' AND government_id = ? AND category LIKE '%Bond%' "
                                           "AND value = 100 AND period BETWEEN '2014' AND ? ORDER BY period", PASCO, YEAR)]
    if passed != ["2017", "2023"]:
        raise AnswerError(f"the years Pasco voters approved school loans changed: {passed}")
    if round(f["voters"]) + round(f["state"]) + round(f["councils"]) != round(f["bill"]) or round(f["local"]) + round(f["state"]) != round(f["schools"]):
        raise AnswerError("the parts of the bill no longer add up as printed")
    if round(f["extras"]) + round(f["loans"]) + round(f["buildings"]) != round(f["local"]):
        raise AnswerError("the parts of local school taxes no longer add up as printed")
    transit = {r["government_id"] for r in db.rows("SELECT DISTINCT government_id FROM figures WHERE measure_id = 'wa/taxes-property/property_tax_billed' AND category = 'Sound Transit' AND period = ?", YEAR)}
    if transit != {"wa", "wa/king-county", "wa/pierce-county", "wa/snohomish-county"}:
        raise AnswerError(f"Sound Transit counties changed: {transit}")

    note = "School taxes are blue. This is an average. A home pays a city tax or a county road tax, not both."
    return PageData(
        topic="taxes",
        figures=figures,
        charts={"shares": Chart("bars", "Where the average bill on a $500,000 home went, 2025", "usd", [Series("Part of the bill", bars("wa"))], ["wa/taxes-property"], note=note)},
        places={"where-property-tax-goes": Places(
            question="Where does it go in {place}?", start="king-county", rows=rows,
            sentence="At the average tax rate here in 2025, a home valued at $500,000 would owe **{home_bill}**.",
            chart={"kind": "bars", "unit": "usd", "source_ids": ["wa/taxes-property"], "noun": "Tax", "series_name": "Part of the bill",
                   "title": "Where the average bill on a $500,000 home in {place} went, 2025", "note": note})},
    )
