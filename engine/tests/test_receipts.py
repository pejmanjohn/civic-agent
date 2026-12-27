"""What a receipt promises: it adds up, it names the right body, and a county never says it is somebody's own bill."""
import json
import re
import sqlite3
import unittest
import unittest.mock
from collections import Counter
from pathlib import Path

from engine import answers, receipts, source
from engine.tests import built

TABLES = [f for f in source.folders() if source.source_id(f).endswith("/" + receipts.RECORD) or source.source_id(f) == "wa/taxes-property"]


def made(splits, bills=None, **places):
    r = receipts.Receipts.__new__(receipts.Receipts)
    r.places = {id: dict(id=id, name=p[0], kind=p[1], county=p[2], function=p[3], state=id[:2], active=1, population=5000) for id, p in places.items()}
    r.splits, r.bills, r.schools, r.near = {id: {"year": "2021", "bill": None, "source": "us/taxes-who-gets-it", **s} for id, s in splits.items()}, bills or {}, {}, {}
    r.at_least = {}
    return r


def town(parts, name="Riverton", kind="city", function="City", state="il", bills=None, **split):
    id = f"{state}/riverton"
    r = made({id: dict(parts=parts, **split)}, {id: bills} if bills else None, **{id: (name, kind, f"{state}/river-county", function), f"{state}/river-county": ("River County", "county", "", "County")})
    return r.fact(r.places[id])


class EveryReceipt(unittest.TestCase):
    """The rules hold for each place in the tables, without a database."""

    @classmethod
    def setUpClass(cls):
        cls.splits = receipts.splits(TABLES)
        r = receipts.Receipts.of_registry(cls.splits)
        cls.places = r.places
        cls.facts = {id: f for id in cls.splits if id in r.places for f in [r.fact(r.places[id])] if f}

    def test_there_are_receipts_for_thousands_of_places(self):
        self.assertGreater(len(self.facts), 9000)

    def test_the_lines_add_up_to_the_total_and_the_cents_to_a_dollar(self):
        for id, f in self.facts.items():
            slip = f["receipt"]
            self.assertAlmostEqual(sum(l["amount"] for l in slip["lines"]), slip["total"], places=2, msg=id)
            self.assertEqual(sum(l["cents"] for l in slip["lines"]), 100, id)
            self.assertTrue(all(l["cents"] >= 0 for l in slip["lines"]), id)

    def test_the_cents_people_quote_are_the_bars_of_city_hall(self):
        for id, f in self.facts.items():
            hall = next((l for l in f["receipt"]["lines"] if l.get("hall")), None)
            if hall and hall["cents"] > 1 and len(f["receipt"]["lines"]) > 1:
                self.assertRegex(f["receipt"]["foot"], rf"^{hall['name']} (?:(got|gets? about) {hall['cents']} cents of every dollar|(got|gets?) nearly every cent)(, and (ran|runs|run) the schools with it)?\.$", id)

    def test_the_first_sentence_ends_where_the_fact_says(self):
        for id, f in self.facts.items():
            first, rest = f["say"][:f["lead"]], f["say"][f["lead"]:]
            self.assertTrue(first.endswith(".") and (not rest or rest.startswith(" ")), (id, first, rest))
            self.assertIn(f["receipt"]["year"], first, id)

    def test_a_city_stands_on_the_row_where_most_of_it_is(self):
        """A corner of Waukegan lies in Libertyville Township. Its slip once had that corner's schools and its bill of $13,623."""
        s = self.splits["il/waukegan"]
        self.assertLess(s["bill"], 6000)
        self.assertAlmostEqual(100 * s["parts"]["Schools"] / sum(s["parts"].values()), 49.3, delta=1)

    def test_a_town_in_two_counties_stands_where_most_of_its_people_live(self):
        """Two thirds of Spring Hill, Tennessee live in Williamson County. Its slip once had the taxes of Maury County."""
        for id, county in (("tn/spring-hill", "Williamson County"), ("il/hanover-park", "Cook County"), ("mi/northville", "Oakland County"), ("in/otterbein", "Benton County")):
            self.assertIn(county, [l["name"] for l in self.facts[id]["receipt"]["lines"]], id)

    def test_no_town_has_another_towns_row(self):
        """New Jersey's budget file gave Ventnor City the numbers of Port Republic, to the cent. No table behind a slip does that."""
        rows, at = {}, {}
        for folder in TABLES:
            if source.source_id(folder).endswith("/" + receipts.RECORD):
                for r in source.read(folder).figures:
                    if r["measure"] in ("levied", "average_bill") and len(r["value"].replace(".", "").strip("0")) >= 5:
                        at.setdefault((r["place"][:2], r["period"], r["measure"], r["category"], r["value"]), set()).add(r["place"])
        for places in at.values():
            for a in places:
                for b in places:
                    if a < b:
                        rows[a, b] = rows.get((a, b), 0) + 1
        self.assertEqual({pair for pair, same in rows.items() if same > 1}, set())

    def test_the_average_home_of_a_township_isnt_called_the_citys(self):
        r = receipts.Receipts.of_registry(self.splits)
        r.bills = {"il/elmhurst": self.splits["il/elmhurst"]["bill"]}          # Its own homeowners say the same.
        f = r.fact(r.places["il/elmhurst"])["receipt"]
        self.assertNotIn("home here", f["small"] + f["each"])
        self.assertIn("not only of Elmhurst", f["how"])
        self.assertEqual(self.facts["nj/ventnor-city"]["receipt"]["small"], "The average home here. Yours can differ.")

    def test_nothing_is_only_said_where_the_table_prints_a_zero_and_no_other_table_of_the_state_disagrees(self):
        printed, billed = set(), {}
        for folder in TABLES:
            if source.source_id(folder).endswith("/" + receipts.RECORD):
                printed |= {r["place"] for r in source.read(folder).figures if r["category"] == "City or town" and float(r["value"]) == 0}
        for r in source.read(source.PLACES / "il" / "taxes").figures:
            if r["measure"] == "billed" and not r["category"]:
                billed[r["place"], r["period"]] = float(r["value"])
        nothing = {id for id, f in self.facts.items() for l in f["receipt"]["lines"] if l["who"] == "It charges no property tax"}
        self.assertGreater(len(nothing), 60)
        self.assertEqual(nothing - printed, set())
        self.assertEqual({id for id in nothing if billed.get((id, self.facts[id]["receipt"]["year"]), 0) > 0}, set())

    def test_a_county_never_says_your_bill(self):
        for id, f in self.facts.items():
            if f["receipt"]["of"] == "county":
                self.assertEqual([l["name"] for l in f["receipt"]["lines"] if l.get("hall")], [self.places[id]["name"]], id)
                self.assertEqual(f["receipt"]["total"], 100, id)
                self.assertNotRegex(json.dumps(f), r"\b[Yy]ours?\b", id)

    def test_one_line_of_small_print_and_the_rest_behind_a_tap(self):
        """Six of ten readers stopped at the small print."""
        for id, f in self.facts.items():
            self.assertLessEqual(len(f["receipt"]["small"]), 62, id)
            self.assertGreater(len(f["receipt"]["how"]), 40, id)

    def test_every_receipt_names_who_publishes_it(self):
        for id, f in self.facts.items():
            self.assertTrue(f["by"] and f["url"].startswith("https://"), id)


class Years(unittest.TestCase):
    def test_a_newer_year_in_the_same_folder_replaces_the_old_one(self):
        row = lambda year, part, value: dict(place="il/riverton", measure="levied", category=part, period=year, value=value)
        table = type("Table", (), dict(meta=dict(publisher="A state", url="https://a.gov"), figures=[row("2025", "Schools", 6), row("2021", "Schools", 9), row("2021", "Townships", 1), row("2025", "City or town", 4)]))
        with unittest.mock.patch.object(receipts.source, "read", lambda folder: table), unittest.mock.patch.object(receipts.source, "source_id", lambda folder: "il/taxes-who-gets-it"):
            split = receipts.splits(["il"])["il/riverton"]
        self.assertEqual((split["year"], split["parts"]), ("2025", {"Schools": 6, "City or town": 4}))


    def test_the_line_that_moved_the_most(self):
        far, line, old, new = receipts.moved({"parts": {"Schools": 8, "City or town": 2}}, {"parts": {"Schools": 50, "City or town": 30, "Special districts": 20}})
        self.assertEqual((round(far), line, round(old), round(new)), (30, "Schools", 80, 50))

    def test_a_states_own_folder_wins_over_the_national_one_in_any_order(self):
        row = lambda year, value: dict(place="vt/riverton", measure="rate", category="Schools", period=year, value=value)
        table = lambda *rows: type("Table", (), dict(meta=dict(publisher="A state", url="https://a.gov"), figures=[*rows]))
        held = {"us/taxes-who-gets-it": table(row("2022", 1)), "vt/taxes-who-gets-it": table(row("2025", 2))}
        with unittest.mock.patch.object(receipts.source, "read", held.get), unittest.mock.patch.object(receipts.source, "source_id", lambda folder: folder):
            for folders in (list(held), list(held)[::-1]):
                self.assertEqual(receipts.splits(folders)["vt/riverton"]["year"], "2025")


class WholeState(unittest.TestCase):
    """A town without a slip of its own opens with its state's."""

    def slips(self, *counted, splits=None, **places):
        db = sqlite3.connect(":memory:")
        db.executescript("CREATE TABLE places(pk INTEGER PRIMARY KEY,state,kind); CREATE TABLE measures(pk,id); CREATE TABLE figures(place,measure,category,period,value); CREATE TABLE sources(id,url);"
                         "INSERT INTO measures VALUES (1,'us/spending-governments/revenue'); INSERT INTO sources VALUES ('us/spending-who-spends-it','https://www.census.gov/2022');")
        for n, (state, kind, value) in enumerate(counted):
            db.execute("INSERT INTO places VALUES (?,?,?)", (n, state, kind))
            db.execute("INSERT INTO figures VALUES (?,1,'Property tax','FY2022',?)", (n, value))
        names = {"id": "Idaho", "ar": "Arkansas", "ny": "New York", "ma": "Massachusetts", "la": "Louisiana", "sc": "South Carolina"}
        r = made(splits or {}, **{st: (n, "state", "", "") for st, n in names.items()}, **places)
        return receipts.whole_states(db, r)

    def test_it_divides_what_everybody_in_the_state_took_in(self):
        slip = self.slips(("id", "school", 30), ("id", "city", 28), ("id", "county", 29), ("id", "district", 13))["id"]["receipt"]
        self.assertEqual((slip["of"], slip["foot"], sum(l["cents"] for l in slip["lines"]), slip["year"], slip["by"]), ("state", "City halls got 28 cents of every dollar.", 100, "2022", "U.S. Census Bureau"))

    def test_there_is_none_where_the_state_takes_a_real_part_or_a_sum_is_true_of_nobody(self):
        self.assertEqual(self.slips(("ar", "school", 22), ("ar", "city", 9), ("ar", "county", 16), ("ar", "state", 51), ("ny", "city", 56), ("ny", "school", 33)), {})

    def test_what_is_different_for_a_home_is_said(self):
        self.assertIn("free of most taxes", self.slips(("la", "school", 41), ("la", "city", 22), ("la", "county", 37))["la"]["receipt"]["how"])
        self.assertEqual(self.slips(("sc", "school", 54), ("sc", "city", 12), ("sc", "county", 34)), {})

    def test_where_the_town_pays_for_the_schools_the_line_says_so(self):
        slip = self.slips(("ma", "town", 60), ("ma", "city", 39), ("ma", "district", 1))["ma"]["receipt"]
        self.assertIn("They pay for the schools too", slip["lines"][0]["who"])

    def test_a_states_own_tables_come_first(self):
        parts = dict(year="2025", parts={"Schools": 6, "City or town": 4}, dollars=True)
        slip = self.slips(("id", "school", 1), ("id", "city", 99), splits={"id/a-county": parts, "id/b-county": parts}, **{f"id/{c}-county": (c, "county", "", "") for c in "ab"}).get("id")
        self.assertIsNone(slip)          # Nobody says who published Idaho's.
        with unittest.mock.patch.dict(receipts.STATES, {"id": ("Idaho State Tax Commission", "https://tax.idaho.gov/", "")}):
            slip = self.slips(("id", "school", 1), ("id", "city", 99), splits={"id/a-county": parts, "id/b-county": parts}, **{f"id/{c}-county": (c, "county", "", "") for c in "ab"})["id"]["receipt"]
        self.assertEqual((slip["foot"], slip["year"], slip["by"]), ("City halls got 40 cents of every dollar.", "2025", "Idaho State Tax Commission"))


class OneReceipt(unittest.TestCase):
    def test_the_answers_round_a_dollar_as_a_receipt_does(self):
        """mcp/src/cents.ts has the same rule for /ask. Both are held to one list."""
        for case in json.loads((Path(__file__).resolve().parents[2] / "mcp" / "test" / "cents.json").read_text(encoding="utf-8")):
            self.assertEqual(receipts.cents(case["amounts"], case["first"]), case["cents"], case["name"])

    def test_an_average_bill_the_state_prints_comes_before_the_survey(self):
        slip = town({"Schools": 3, "City or town": 1}, state="nj", bill=4000.4, bills=9000)["receipt"]
        self.assertEqual((slip["total"], slip["each"]), (4000, "a year, for the average home"))

    def test_illinoiss_average_home_counts_only_when_the_citys_own_homeowners_say_about_the_same(self):
        near, far = (town({"Schools": 3, "City or town": 1}, bill=b, bills=4600)["receipt"] for b in (5000.0, 14004.0))
        self.assertEqual((near["total"], near["foot"]), (5000, "City hall got 25 cents of every dollar."))
        self.assertEqual((far["total"], far["foot"], far["estimate"]), (4600, "City hall gets about 25 cents of every dollar.", True))
        r = made({"il/riverton": dict(parts={"Schools": 3, "City or town": 1}, bill=5371.0)}, **{"il/riverton": ("Riverton", "city", "il/river-county", "City"), "il/river-county": ("River County", "county", "", "County")})
        for limit in ({"il/riverton": 10000}, {}):          # Hinsdale's slip said $8,821, and half of its homeowners pay $10,000 or more. In 120 cities the survey has no number at all.
            r.at_least = limit
            for bill in (5371.0, 8821.0, 10400.0):
                r.splits["il/riverton"]["bill"] = bill
                slip = r.fact(r.places["il/riverton"])["receipt"]
                self.assertEqual((slip["total"], slip["small"]), (100, "Out of every $100 of property tax here. Yours can differ."), bill)

    def test_an_average_stands_beside_what_half_the_homeowners_pay(self):
        """In Long Branch the slip says $12,633, and the question box $8,226. Both are right."""
        how = lambda bill, bills=None: town({"Schools": 3, "City or town": 1}, state="nj", bill=bill, bills=bills)["receipt"]["how"]
        half = "Half the homeowners here told the Census Bureau, in answers from 2020 to 2024, that they pay $8,226 or less."
        self.assertIn(f"{half} A few expensive homes can pull an average up.", how(12633.0, 8226))
        self.assertIn(half, how(6000.0, 8226))
        self.assertNotIn("expensive", how(6000.0, 8226))
        self.assertNotIn("Half", how(12633.0))
        self.assertNotIn("Half", town({"Schools": 3, "City or town": 1}, bill=5000.0, bills=4600)["receipt"]["how"])          # Illinois's slip says whose home it is.

    def test_a_bill_of_five_years_before_is_no_bill_of_today(self):
        """Fairfield, Connecticut, is at "$10,000 or more" now, and its slip said $9,737, "in answers from 2020 to 2024". 488 slips did that."""
        db = sqlite3.connect(":memory:")
        db.executescript("CREATE TABLE places (pk,id,name,kind,state,county,function,active,population); CREATE TABLE measures (pk,id); CREATE TABLE figures (place,measure,category,period,value);")
        db.executemany("INSERT INTO places VALUES (?,?,?,'town','ct','','Town',1,5000)", [(n, f"ct/{p}-town", p.title()) for n, p in enumerate(("fairfield", "small", "today"))])
        db.executemany("INSERT INTO measures VALUES (?,?)", [(1, receipts.SURVEY), (2, receipts.SURVEY + "_limit")])
        db.executemany("INSERT INTO figures VALUES (?,?,?,?,?)", [(0, 1, "", "2019", 9737), (0, 2, "At least", "2024", 10000), (1, 1, "", "2019", 844), (2, 1, "", "2019", 5000), (2, 1, "", "2024", 6000), (2, 2, "At least", "2019", 10000)])
        r = receipts.Receipts(db, [])
        self.assertEqual((r.bills, r.at_least), ({"ct/today-town": 6000}, {"ct/fairfield-town": 10000}))
        rows = [dict(place="ct/fairfield-town", measure="property_tax", category="", period="2019", value="9737"), dict(place="ct/fairfield-town", measure="property_tax_limit", category="At least", period="2024", value="10000")]
        r.bills, r.at_least = {}, {}
        with unittest.mock.patch.object(receipts.national, "rows_for", lambda *a: rows):          # The same for a check before anything is built.
            self.assertTrue(r.ask("ct/fairfield-town"))
        self.assertEqual((r.bills, r.at_least), ({}, {"ct/fairfield-town": 10000}))

    def test_the_years_beside_a_bill_are_those_of_its_row(self):
        """The words said "from 2020 to 2024" whatever row the bill came from. Now both come from one place."""
        rows = [dict(place="il/riverton", measure="property_tax", category="", period=p, value=v) for p, v in (("2019", "4000"), ("2024", "5000"))]
        for year, total, words in (("2024", 5000, "in answers from 2020 to 2024"), ("2019", 4000, "in answers from 2015 to 2019")):
            r = made({"il/riverton": dict(parts={"Schools": 3, "City or town": 1})}, **{"il/riverton": ("Riverton", "city", "il/river-county", "City"), "il/river-county": ("River County", "county", "", "County")})
            with unittest.mock.patch.object(receipts, "SURVEYED", year), unittest.mock.patch.object(receipts.national, "rows_for", lambda *a: rows):
                r.ask("il/riverton")
                slip = r.fact(r.places["il/riverton"])["receipt"]
            self.assertEqual((slip["total"], words in slip["how"]), (total, True))

    @built.whole("us")
    def test_every_bill_on_a_page_has_the_years_of_its_own_row(self):
        """Read from the build, as a visitor gets it: 488 slips said $9,737 "from 2020 to 2024", and that was the survey of 2015 to 2019."""
        dollars = lambda text: int(text.replace(",", ""))
        with sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True) as db:
            survey = {(p, y): round(v) for p, y, v in db.execute("SELECT f.place,f.period,f.value FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id=? AND f.category=''", (receipts.SURVEY,))}
            wrong, looked = [], Counter()

            def held(place, kind, amount, last, first=None):
                looked[kind] += 1
                if survey.get((place, last)) != amount or first and int(last) - int(first) != 4:
                    wrong.append((place, kind, amount, last))
            for place, text in db.execute("SELECT place,json FROM facts"):
                for f in json.loads(text):
                    slip, say = f.get("receipt") or {}, f.get("say", "")
                    if f.get("id") == "receipt" and (years := re.search(r"in answers from (\d{4}) to (\d{4})", slip["how"])):
                        half = re.search(r"that they pay \$([\d,]+) or less", slip["how"])
                        held(place, "receipt", dollars(half[1]) if half else slip["total"], years[2], years[1])
                    elif f.get("id") == "receipt" and slip.get("estimate"):
                        wrong.append((place, "no years", slip["total"], ""))
                    elif f.get("id") == "tax-bill" and (bill := re.search(r" paid \$([\d,]+) a year in property tax, owners told a survey from (\d{4}) to (\d{4})", say)):
                        held(place, "tax-bill", dollars(bill[1]), bill[3], bill[2])
                    elif f.get("id") == "tax-up" and "of" not in (f.get("rise") or {}).get("bill", {"of": 1}):
                        for bill in re.finditer(r"The typical bill in .+? (?:was \$(?P<at>[\d,]+) in (?P<then>\d{4})|went (?:down )?from \$(?P<was>[\d,]+) to \$(?P<now>[\d,]+) in the five years to (?P<last>\d{4})|stayed about the same in the five years to (?P<same>\d{4}), at \$(?P<still>[\d,]+))", say):
                            last = bill["then"] or bill["last"] or bill["same"]
                            held(place, "tax-up", dollars(bill["at"] or bill["now"] or bill["still"]), last)
                            if bill["was"]:
                                held(place, "tax-up before", dollars(bill["was"]), str(int(last) - 5))
        self.assertGreater(min(looked[k] for k in ("receipt", "tax-bill", "tax-up", "tax-up before")), 1000, looked)
        self.assertEqual(wrong[:5], [], f"{len(wrong)} bills aren't those of the years beside them")

    def test_the_survey_is_called_an_estimate(self):
        slip = town({"Schools": 3, "City or town": 1}, bills=2000)["receipt"]
        self.assertEqual(slip["total"], 2000)
        self.assertIn("An estimate", slip["small"])
        self.assertIn("from different years", slip["how"])
        # Nobody was sent this bill, so nobody "got" a part of it.
        self.assertEqual(slip["foot"], "City hall gets about 25 cents of every dollar.")

    def test_a_printed_bill_was_paid(self):
        slip = town({"Schools": 3, "City or town": 1}, bill=4000.0, bills=4100)["receipt"]
        self.assertEqual(slip["foot"], "City hall got 25 cents of every dollar.")
        # Illinois's average bill has the homeowner's break in it already. New Jersey's says "not including credits and deductions".
        self.assertIn("after the break for living in your own home", slip["how"])
        self.assertIn("before credits and deductions", town({"Schools": 3, "City or town": 1}, state="nj", bill=4000.0)["receipt"]["how"])

    def test_the_two_largest_special_districts_are_named(self):
        self.assertEqual(receipts.boards({"parks": 5, "library": 3}), "Parks and library")
        self.assertEqual(receipts.boards({"parks": 5, "library": 3, "airport": 1}), "Parks, library and others")
        self.assertEqual(receipts.boards({"parks": 5, "": 3}), "Parks and others")
        self.assertEqual(receipts.boards({}), receipts.BOARDS_DO)
        # Another count names them only when the two make up half of what they charge here.
        self.assertEqual(receipts.boards({"hospitals": 40, "fire": 20, "": 5}, 100), "Mostly hospitals and fire")
        self.assertEqual(receipts.boards({"hospitals": 30, "fire": 10}, 100), receipts.BOARDS_DO)

    def test_without_any_bill_a_town_divides_a_hundred_dollars(self):
        self.assertEqual(town({"Schools": 3, "City or town": 1})["receipt"]["total"], 100)

    def test_a_receipt_names_a_district_only_when_it_is_the_towns(self):
        r = made({"il/riverton": dict(parts={"Schools": 3, "City or town": 1})}, **{"il/riverton": ("Riverton", "city", "il/river-county", "City"), "il/river-county": ("River County", "county", "", "County"),
                 "il/schools/a": ("Riverton Community Unit School District 1", "school", "", ""), "il/schools/b": ("Oak School District 2", "school", "", "")})
        def who(*ids):
            r.schools = {"il/riverton": list(ids)} if ids else {}
            return next(l["who"] for l in r.fact(r.places["il/riverton"])["receipt"]["lines"] if l["name"] == "Schools")
        a, b = "il/schools/a", "il/schools/b"
        self.assertEqual(who(a), "Riverton School District 1")
        self.assertEqual(who(a, b), "Riverton School District 1 and Oak School District 2")
        self.assertEqual(who(a, "others"), "Riverton School District 1. Some homes are in another district")
        self.assertEqual(who(a, "most"), "Riverton School District 1. Some homes are in another district")
        # Half of Excelsior Township in Michigan is in one district, and half in another. It said "and".
        self.assertEqual(who(a, b, "or"), "Riverton School District 1 or Oak School District 2, by address")
        # Illinois has the rate of a district with a corner of the city, or with none of it. Barrington's receipt had the name of Reavis Township's.
        self.assertEqual({who(a, "corner"), who(a, "stranger"), who()}, {"The school districts here"})

    def test_the_marks_of_the_list_come_through(self):
        held = receipts.main_schools()
        self.assertEqual({m for ids in held.values() for m in ids if "/" not in m}, {"others", "most", "or", "corner", "stranger"})
        self.assertEqual(held["il/barrington"], ["il/schools/barrington"])
        self.assertEqual(held["il/bolingbrook"][1:], ["corner"])

    def test_a_tax_that_only_a_homeowner_pays_is_told_as_theirs(self):
        """In South Dakota a rented home pays the schools nearly half more than one with its owner in it, and the receipt was "a typical home"."""
        slip = town({"Schools": 3, "City or town": 1}, state="sd", bills=2000, rates=True)
        self.assertEqual(slip["say"], "City hall gets about 25 cents of every dollar of a homeowner’s property tax in Riverton, by the rates of 2021 for the tax due in 2022. Schools get 75.")
        self.assertEqual(slip["say"][:slip["lead"]][-5:], "2022.")
        self.assertEqual(slip["label"], "of a homeowner’s property tax dollar went to city hall, 2021, due in 2022")
        self.assertEqual((slip["receipt"]["small"], slip["receipt"]["due"]), ("An estimate if the owner lives there. Yours can differ.", "2022"))
        self.assertTrue(slip["receipt"]["how"].endswith("It is for a home the owner lives in. The tax for 2021 is due in 2022."))
        for state in ("mi", "vt", "az"):
            for bills in (2000, None):
                f = town({"Schools": 3, "City or town": 1}, state=state, bills=bills, rates=True, about=("The state", "https://x.gov"))
                self.assertIn(" of a homeowner’s property tax in Riverton", f["say"])
                self.assertIn("if the owner lives there", f["receipt"]["small"])
                self.assertEqual(f["receipt"]["how"].count("a home the owner lives in"), 1)
                self.assertNotIn("due", f["receipt"])
        # Illinois taxes each home at the same rate, whoever lives in it.
        self.assertNotIn("owner", town({"Schools": 3, "City or town": 1}, rates=True)["say"])

    def test_a_county_is_everybodys_and_in_south_dakota_its_tax_is_due_a_year_later(self):
        county = lambda state, parts: (lambda r: r.fact(r.places[f"{state}/river-county"]))(made({f"{state}/river-county": dict(parts=parts, dollars=True)}, **{f"{state}/river-county": ("River County", "county", "", "County")}))
        f = county("sd", {"Schools": 60, "County": 30, "City or town": 10})
        self.assertEqual(f["say"], "River County got 30 cents of every dollar of property tax charged there for 2021, due in 2022. Schools got 60 and city halls got 10.")
        # Minnesota's table has one column for its cities and its towns.
        f = county("mn", {"County": 50, "City or town": 30, "Schools": 20})
        self.assertEqual(f["say"], "River County got 50 cents of every dollar of property tax charged there in 2021. Cities and towns got 30 and schools got 20.")
        self.assertIn(("Cities and towns", "All of them in the county"), [(l["name"], l["who"]) for l in f["receipt"]["lines"]])

    def test_a_city_with_another_districts_cents_has_no_receipt(self):
        """Bolingbrook's said that schools get 63 cents. That was with the rate of a district that has 4% of its land, and with its own it is 70."""
        held = receipts.wrong_cents()
        self.assertEqual(held["il/bolingbrook"], [63.0, 70.2])
        self.assertTrue(all(now is None or abs(was - now) >= 2 for was, now in held.values()))
        self.assertEqual(set(held) & set(receipts.splits(TABLES)), set())

    def test_the_line_has_the_name_of_the_body(self):
        for kind, function, name, hall in (("city", "Village", "Riverton", "Village hall"), ("town", "Town", "Riverton", "Town hall"),
                                           ("town", "Township", "Riverton Township", "The township"), ("city", "Borough", "Riverton", "Borough hall")):
            foot = town({"Schools": 3, "City or town": 1}, name=name, kind=kind, function=function)["receipt"]["foot"]
            self.assertEqual(foot, f"{hall} got 25 cents of every dollar.")

    def test_a_town_that_runs_its_schools_gets_every_cent(self):
        """A search result shows only the last sentence of the slip, and "every cent" alone would hide that it pays for the schools."""
        for parts, foot in (({"City or town, which runs the schools": 100}, "City hall got every cent, and ran the schools with it."),
                            ({"City or town, which runs the schools": 990, "Special districts": 10}, "City hall got 99 cents of every dollar, and ran the schools with it."),
                            ({"City or town, which runs the schools": 9990, "Special districts": 10}, "City hall got nearly every cent, and ran the schools with it.")):
            f = town(parts, bill=6000.0)
            self.assertEqual(f["receipt"]["foot"], foot)
            self.assertIn("of the property tax in" if len(parts) == 1 else "of property tax in", f["say"])
            self.assertRegex(f["say"], ", and it runs the schools too\\.")

    def test_where_the_state_pays_for_the_schools_the_one_that_charges_gets_every_cent(self):
        f = town({"City or town, which charges the whole tax": 100}, bill=2000.0)
        self.assertEqual(f["receipt"]["foot"], "City hall got every cent.")
        self.assertNotIn("schools", json.dumps(f["receipt"]["lines"]) + f["say"])

    def test_a_town_is_not_held_against_townships(self):
        """Carmel stood beside "497 Indiana towns", and most of them were townships."""
        places = {f"in/t{i}": (f"T{i} Township", "town", "", "Township") for i in range(30)} | {f"in/c{i}": (f"C{i}", "city", "", "City" if i % 2 else "Town") for i in range(30)} | {"in": ("Indiana", "state", "", "")}
        r = made({}, **places)
        facts = {id: {"receipt": {"of": "town", "lines": [{"hall": True, "cents": 3 if id.startswith("in/t") else 40}]}} for id in places if id != "in"}
        receipts.beside(r, facts)
        self.assertEqual(facts["in/c1"]["receipt"]["beside"], {"n": 30, "who": "Indiana cities and towns with 2,500 people or more", "middle": 40})
        self.assertEqual(facts["in/t1"]["receipt"]["beside"]["who"], "Indiana townships with 2,500 people or more")

    def test_no_row_for_the_town_itself_is_no_zero_and_a_minus_is_no_slip(self):
        """Six Wisconsin towns with a tax below zero were printed as "$0. It charges no property tax"."""
        self.assertIsNone(town({"Schools": 3, "County": 1}))
        self.assertIsNone(town({"Schools": 3, "County": 1, "City or town": -1}))

    def test_a_city_hall_that_charges_no_property_tax_is_on_the_slip_with_nothing(self):
        f = town({"Schools": 3, "County": 1, "City or town": 0}, name="Gurnee", function="Village", bill=9073.0)
        hall = next(l for l in f["receipt"]["lines"] if l.get("hall"))
        self.assertEqual((f["receipt"]["foot"], hall["amount"], hall["cents"], hall["who"]), ("Village hall got nothing.", 0, 0, "It charges no property tax"))
        self.assertIn("Village hall got nothing of the property tax in Gurnee in 2021.", f["say"])

    def test_a_countys_slip_is_about_the_county(self):
        """Its blue line and the sentence at the foot were about the city halls, on the county's own page."""
        parts = {"Schools": 60, "City or town": 25, "County, with fire and water districts": 15}
        r = made({"il/river-county": dict(parts=parts)}, **{"il/river-county": ("River County", "county", "", "County")})
        f = r.fact(r.places["il/river-county"])
        self.assertEqual([l["name"] for l in f["receipt"]["lines"] if l.get("hall")], ["River County"])
        self.assertEqual(f["receipt"]["foot"], "River County got 15 cents of every dollar.")
        self.assertEqual(f["say"], "River County got 15 cents of every dollar of property tax charged there in 2021. Schools got 60 and city halls got 25.")
        self.assertEqual((f["short"], f["label"]), ("15 cents", "of every property tax dollar went to River County, 2021"))

    def test_a_county_is_held_against_the_counties_of_its_state(self):
        ids = [f"id/{n}-county" for n in "abc"]
        r = made({i: dict(parts={"Schools": 50, "City or town": 30, "County": n}, dollars=True) for i, n in zip(ids, (20, 20, 80))}, **{"id": ("Idaho", "state", "", "")}, **{i: (i, "county", "", "County") for i in ids})
        facts = {i: r.fact(r.places[i]) for i in ids}
        receipts.beside(r, facts)
        self.assertEqual(facts[ids[0]]["receipt"]["beside"], {"who": "Idaho’s counties together", "whole": 33})

    def test_who_spends_is_about_the_county_too_unless_it_spends_next_to_nothing(self):
        db = sqlite3.connect(":memory:")
        db.executescript("CREATE TABLE places(pk,id,name,kind,active); CREATE TABLE measures(pk,id); CREATE TABLE figures(place,measure,category,period,value); CREATE TABLE notes(place,measure,kind,period);")
        db.execute("INSERT INTO measures VALUES (1,?)", ("us/" + receipts.PEOPLE,))
        for n, (id, name) in enumerate((("ak/denali-borough", "Denali Borough"), ("al/fayette-county", "Fayette County"))):
            db.execute("INSERT INTO places VALUES (?,?,?,'county',1)", (n, id, name))
            db.execute("INSERT INTO figures VALUES (?,1,'','2022',16000)", (n,))
        for id, who in (("ak/denali-borough", "Denali Borough"), ("al/fayette-county", "City halls")):
            f = receipts.spending(db, source.folders())[id]
            self.assertEqual([l["name"] for l in f["receipt"]["lines"] if l.get("hall")], [who])
            self.assertTrue(f["receipt"]["foot"].startswith(who + " spent ") and f["say"].startswith(who + " spent "), f["say"])

    def test_less_than_half_a_cent_is_not_rounded_to_nothing(self):
        self.assertIn("less than a cent", town({"Schools": 999, "City or town": 1})["receipt"]["foot"])

    def test_one_line_that_is_not_the_whole_tax_is_no_receipt(self):
        self.assertIsNone(town({"County": 5}))

    def test_a_county_whose_own_page_contradicts_the_state_is_held_back(self):
        r = made({"md/bowie": dict(parts={"County": 1, "City or town": 1})}, **{"md/bowie": ("Bowie", "city", "md/prince-georges-county", "City")})
        self.assertIsNone(r.fact(r.places["md/bowie"]))


class TheCheckShowsThePagesSlip(unittest.TestCase):
    """`./civic check` once showed Chicago's slip with $6,403. The page said $4,943, because only the build asked the survey."""

    def shown(self, rows):
        with unittest.mock.patch.object(receipts.national, "rows_for", return_value=rows):
            return receipts.preview(receipts.source.PLACES / "vt" / "taxes-who-gets-it")

    def test_it_asks_the_survey_for_the_bill(self):
        said = self.shown([dict(measure="property_tax", category="", period=y, value=v) for y, v in (("2024", "7001"), ("2019", "5000"))])
        self.assertIn("$7,001   a year, for the typical home", said)
        self.assertNotIn("The page may show another total", said)

    def test_without_the_surveys_file_it_says_that_the_page_may_differ(self):
        said = self.shown([])
        self.assertIn("$100.00   of property tax", said)
        self.assertIn("The page may show another total", said)

    def test_a_limit_is_no_bill(self):
        r = made({"il/riverton": dict(parts={"Schools": 1, "City or town": 1}, bill=5371)}, **{"il/riverton": ("Riverton", "city", "il/river-county", "City"), "il/river-county": ("River County", "county", "", "County")})
        with unittest.mock.patch.object(receipts.national, "rows_for", return_value=[dict(measure="property_tax_limit", category="At least", period="2024", value="10000")]):
            self.assertTrue(r.ask("il/riverton"))
        self.assertEqual(r.fact(r.places["il/riverton"])["receipt"]["total"], 100)


if __name__ == "__main__":
    unittest.main()
