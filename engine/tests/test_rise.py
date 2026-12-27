"""What "Why is my property tax going up?" promises: it never blames, it never takes a town's total for a bill, and a new state's
file is read without a line of code here."""
import csv
import json
import re
import sqlite3
import tempfile
import unittest
import unittest.mock
from collections import defaultdict
from pathlib import Path

from engine import receipts, rise, source

PLACES = {"zz": ("Zed", "state", "", "State"), "zz/oak-county": ("Oak County", "county", "", "County"), "zz/riverton": ("Riverton", "city", "zz/oak-county", "City"),
          "zz/schools/riverton": ("Riverton Schools", "school", "zz/oak-county", "")}


def made_up(rows=(), folder="zz/taxes", split=None, before=None, bills=None, margins=None, most=(), moved=(), schools=None, unit="percent", main=("zz/schools/riverton",), names=None):
    """The answers of a made-up state. `rows` is its file, exactly as somebody would send it: (place, measure, category, period, value)."""
    with tempfile.TemporaryDirectory() as tmp:
        home = Path(tmp) / folder
        home.mkdir(parents=True)
        measures = {m: dict(record="taxes", label=m, unit="usd" if m in ("levy", "value") else unit, basis="levy", definition=m) for m in {r[1] for r in rows}}
        (home / "source.json").write_text(json.dumps(dict(title="Rates", publisher="Zed Department of Revenue", url="https://zed.gov/rates", records=["taxes"], measures=measures)))
        with (home / "figures.csv").open("w", newline="") as f:
            out = csv.writer(f)
            out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
            out.writerows([p, m, c, "tax_year", y, v, "final", "", "d"] for p, m, c, y, v in rows)
        with unittest.mock.patch.object(rise.source, "source_id", lambda f: folder):
            tables = rise.tables([home] if rows else [])
    made = receipts.Receipts.__new__(receipts.Receipts)
    made.places = {id: dict(id=id, pk=n, name=(names or {}).get(id, p[0]), kind=p[1], state="zz", county=p[2], function=p[3], active=1, population=9000) for n, (id, p) in enumerate(PLACES.items())}
    made.schools, made.splits, made.bills, made.at_least = {"zz/riverton": list(main)}, {"zz/riverton": dict(year="2026", source="zz/taxes-who-gets-it", rates=True) | split} if split else {}, {}, {}
    r = rise.Rise.__new__(rise.Rise)
    r.made, r.places, (r.held, r.came, r.called) = made, made.places, tables
    r.cpi = {"2017": 80.0, "2019": 100.0, "2024": 120.0}
    pairs = lambda d: {(id, y): v for id, both in (d or {}).items() for y, v in zip(("2019", "2024"), both) if v is not None}
    r.bills, r.margins, r.most, r.moved = pairs(bills), pairs(margins), {k: 10000 for k in most}, set(moved)
    r.schools = defaultdict(dict, schools or {})
    r.older = {2026: {"zz/riverton": dict(year="2025", source="zz/taxes-who-gets-it", rates=True, parts=before)} if before else {}}
    r.published = lambda name: ("Zed Department of Revenue", "https://zed.gov/rates")
    return r


def told(place="zz/riverton", **given):
    r = made_up(**given)
    return r.fact(r.places[place])


def years(place, was, now, measure="rate", category="", first=2025):
    return [(place, measure, category, str(first), was), (place, measure, category, str(first + 1), now)]


SPLIT = dict(parts={"Schools": 60, "City or town": 28, "County": 10, "Special districts": 2})
BILLS = dict(bills={"zz/riverton": (2000, 3000), "zz/oak-county": (1500, 1600), "zz": (1000, 1300)}, margins={"zz/riverton": (50, 50), "zz/oak-county": (20, 20), "zz": (5, 5)})


class ANewStatesFile(unittest.TestCase):
    """Two years in <state>/taxes, in the form of docs/format.md, and nothing else."""

    def test_the_rate_of_each_body_gives_the_whole_answer(self):
        f = told(rows=years("zz/riverton", .5, .6) + years("zz/schools/riverton", 1.2, 1.2) + years("zz/oak-county", .3, .3), split=SPLIT, **BILLS)
        self.assertEqual(f["say"][:f["rise"]["lead"]], "The property tax rate in Riverton went up 5% from 2025 to 2026.")
        self.assertIn("On the same taxed value, a bill is about 5% higher.", f["say"])
        self.assertEqual([(x["name"], x["cents"], x["change"]) for x in f["rise"]["rates"]["rows"]], [("Riverton Schools", 60, 0), ("Riverton", 28, .2), ("Oak County", 10, 0)])
        self.assertEqual((f["source"], f["by"], f["short"]), ("zz/taxes", "Zed Department of Revenue", "5%"))

    def test_dollars_for_each_thousand_do_the_same(self):
        rows = years("zz/riverton", 5, 6) + years("zz/schools/riverton", 12, 12) + years("zz/oak-county", 3, 3)
        self.assertEqual(told(rows=rows, unit="usd_per_1000_av", split=SPLIT)["rise"]["rates"]["whole"], .05)

    def test_without_a_receipt_the_three_large_ones_are_enough_to_come_first(self):
        three = years("zz/riverton", .5, .6) + years("zz/schools/riverton", 1.2, 1.2) + years("zz/oak-county", .3, .3)
        self.assertTrue(told(rows=three, **BILLS)["say"].startswith("Together, the tax rates of Riverton, its schools and Oak County went up 5% from 2025 to 2026."))
        self.assertTrue(told(rows=three[:2] + three[4:], **BILLS)["say"].startswith("The typical bill in Riverton"))
        with unittest.mock.patch.object(rise, "SCHOOLS_INSIDE", {"zz"}):
            self.assertTrue(told(rows=three[:2] + three[4:], main=(), **BILLS)["say"].startswith("Together, the tax rates of Riverton and Oak County went up"))

    def test_one_rate_for_everybody_together(self):
        f = told(rows=years("zz/riverton", 4.0, 3.0, "whole_rate"), **BILLS)
        self.assertIn("It’s not the tax rate. In Riverton that went down 25% from 2025 to 2026. That leaves the home’s value, its discounts, and any extra charges on the bill.", f["say"])
        self.assertEqual(f["question"], "Why is property tax going up in Riverton?")

    def test_the_parts_of_a_printed_rate_keep_their_own(self):
        rows = years("zz/riverton", 3.0, 3.3, "whole_rate") + years("zz/riverton", 1.0, 1.3, "whole_rate", "City or town") + years("zz/riverton", 2.0, 2.0, "whole_rate", "County")
        self.assertEqual({x["name"]: x["rate"] for x in told(rows=rows)["rise"]["rates"]["rows"]}, {"Riverton": [1.0, 1.3], "Oak County": [2.0, 2.0]})

    def test_the_cents_are_of_the_printed_rates_or_name_their_year(self):
        """Once a receipt of the year before stood beside this year's rates, and a reader counted other cents on the bill."""
        rows = years("zz/riverton", 3.0, 3.3, "whole_rate") + years("zz/riverton", 1.0, 1.3, "whole_rate", "City or town") + years("zz/riverton", 2.0, 2.0, "whole_rate", "County")
        rates = told(rows=rows, split=SPLIT)["rise"]["rates"]
        self.assertEqual(({x["name"]: x["cents"] for x in rates["rows"]}, rates.get("dollar")), ({"Riverton": 39, "Oak County": 61}, None))
        old = told(rows=self.three(), split=SPLIT | {"year": "2024"})["rise"]["rates"]
        self.assertEqual((old["dollar"], sum(x["cents"] for x in old["rows"])), ("2024", 98))

    def test_one_printed_rate_is_kept_for_each_hundred_dollars(self):
        f = told(rows=years("zz/riverton", 16.29, 15.93, "whole_rate"), unit="usd_per_1000_av")
        self.assertEqual((f["rise"]["rates"]["printed"], f["rise"]["rates"]["whole"]), ([1.629, 1.593], -.022099))
        self.assertNotIn("printed", told(rows=self.three(), split=SPLIT)["rise"]["rates"])

    @staticmethod
    def three():
        return years("zz/riverton", .5, .6) + years("zz/schools/riverton", 1.2, 1.2) + years("zz/oak-county", .3, .3)

    def test_one_rate_with_its_parts(self):
        rows = years("zz/riverton", 3.0, 3.3, "whole_rate") + years("zz/riverton", 1.0, 1.3, "whole_rate", "City or town") + years("zz/riverton", 2.0, 2.0, "whole_rate", "County")
        self.assertEqual([(x["name"], x["change"]) for x in told(rows=rows)["rise"]["rates"]["rows"]], [("Oak County", 0), ("Riverton", .3)])

    def test_two_years_of_the_receipts_own_table(self):
        f = told(split=SPLIT, before={"Schools": 60, "City or town": 18, "County": 10, "Special districts": 2})
        self.assertEqual((f["rise"]["rates"]["whole"], f["rise"]["rates"]["was"]), (.111111, "2025"))

    def test_one_year_gives_nothing_and_neither_do_two_with_a_hole(self):
        self.assertIsNone(told(rows=years("zz/riverton", .5, .6)[:1]))
        self.assertIsNone(told(rows=[("zz/riverton", "rate", "", "2023", .5), ("zz/riverton", "rate", "", "2026", .6)]))


class AWholeState(unittest.TestCase):
    def test_what_a_state_charges_itself_is_not_the_rate_there(self):
        f = told("zz", rows=years("zz", 2, 3), **BILLS)
        self.assertNotIn("rates", f["rise"])
        self.assertTrue(f["say"].startswith("The typical bill in Zed went from $1,000 to $1,300"))


class Washington(unittest.TestCase):
    def test_the_rates_and_the_average_they_are_held_against_are_in_the_same_dollars(self):
        """Once only the rates were turned into dollars for each $100. Then Seattle's rows were a tenth of the bill, and the page lost them."""
        held, _, _ = rise.tables([source.PLACES / "wa" / "taxes-property"])
        year = max(held["average"]["wa/king-county"])
        average = held["average"]["wa/king-county"][year]
        rows = sum(held["rate"][i][year][""] for i in ("wa/seattle", "wa/schools/seattle", "wa/king-county")) + average["State school levy"]
        self.assertTrue(.8 < rows / average[""] < 1.05, rows / average[""])
        self.assertTrue(.3 < average[""] < 2, average[""])


class WhatFollowsForOneBill(unittest.TestCase):
    ALL = staticmethod(lambda a, b: years("zz/riverton", a, b) + years("zz/schools/riverton", 1, 1) + years("zz/oak-county", 1, 1))

    def test_a_rate_that_stayed_is_no_reason_for_a_higher_bill(self):
        f = told(rows=self.ALL(1, 1.01), split=SPLIT)
        self.assertEqual(f["say"], "It’s not the tax rate. In Riverton that is about the same in 2026 as in 2025. That leaves the home’s value, its discounts, and any extra charges on the bill.")

    def test_what_belongs_to_the_answer_ends_where_the_fact_says(self):
        f = told(rows=self.ALL(1, 1.5), split=SPLIT, **BILLS)
        self.assertEqual(f["say"][f["rise"]["lead"]:f["rise"]["note"]], " On the same taxed value, a bill is about 17% higher.")
        self.assertTrue(f["say"][f["rise"]["note"]:].startswith(" The typical bill in Riverton went"))

    def test_what_is_charged_over_the_rate_is_the_value(self):
        f = told(rows=self.ALL(1, 1.01) + years("zz/riverton", 100, 111.1, "levy"), split=SPLIT)
        self.assertEqual(f["rise"]["rates"]["value"], .1)

    def test_a_printed_value_comes_first(self):
        f = told(rows=self.ALL(1, 1.01) + years("zz/riverton", 100, 111.1, "levy") + years("zz/riverton", 1000, 1020, "value"), split=SPLIT)
        self.assertEqual(f["rise"]["rates"]["value"], .02)

    def test_where_the_values_were_set_anew_the_rate_doesnt_stand_alone(self):
        f = told(rows=self.ALL(2, 1) + years("zz/schools/riverton", 1, .5) + years("zz/riverton", 1000, 2400, "value"), split=SPLIT, **BILLS)
        self.assertRegex(f["say"], r"^In Riverton the taxed value of everything together went up 140%, and the tax rate went down \d+%, from 2025 to 2026\.")
        self.assertEqual(f["question"], "Why is property tax going up in Riverton?")

    def test_where_the_bill_comes_a_year_later_the_years_are_those_on_the_bill(self):
        with unittest.mock.patch.object(rise, "LATER", {"zz"}):
            f, g = told(rows=self.ALL(1, 1.5), split=SPLIT), told(rows=years("zz/riverton", 100, 108, "levy"))
        self.assertIn("went up 17% from the 2026 to the 2027 bills.", f["say"])
        self.assertEqual((f["rise"]["rates"]["was"], f["rise"]["rates"]["now"], f["through"]), ("2026", "2027", "2026-12-31"))
        self.assertIn("Riverton charged 8% more in the 2027 bills than the year before.", g["say"])

    def test_a_full_stop_in_a_name_ends_no_sentence(self):
        f = told(rows=self.ALL(1, 1.01), split=SPLIT, names={"zz/riverton": "St. Charles"}, **BILLS)
        self.assertEqual(f["say"][:f["rise"]["lead"]], "It’s not the tax rate. In St. Charles that is about the same in 2026 as in 2025.")

    def test_what_a_town_charges_in_all_never_comes_as_a_bill(self):
        f = told(rows=years("zz/riverton", 100, 108, "levy"))
        self.assertIn("Riverton charged 8% more for 2026 than the year before. That is from everybody together, and new homes pay a part of it.", f["say"])
        self.assertNotRegex(f["say"], "bill is|higher|rate")

    def test_the_source_is_whoever_counted_what_comes_first(self):
        f, g = told(rows=self.ALL(1, 1.3), split=SPLIT, **BILLS), told(rows=years("zz/riverton", 100, 108, "levy"), **BILLS)
        self.assertEqual((f["source"], f["through"], f["rise"]["rates"]["by"]), ("zz/taxes", "2026-12-31", "Zed Department of Revenue"))
        self.assertTrue(g["say"].startswith("The typical bill"))
        self.assertEqual((g["source"], g["by"], g["through"], g["rise"]["rates"]["by"]), ("us/about-people-and-homes", "U.S. Census Bureau", "2024-12-31", "Zed Department of Revenue"))

    def test_a_charge_that_jumps_is_no_news(self):
        self.assertIsNone(told(rows=years("zz/riverton", 100, 139, "levy")))

    def test_a_rate_comes_before_a_charge(self):
        self.assertEqual(told(rows=self.ALL(1, 1.3) + years("zz/riverton", 100, 101, "levy"), split=SPLIT)["rise"]["rates"]["of"], "rate")

    def test_a_row_that_gets_little_of_the_dollar_explains_nothing(self):
        f = told(rows=years("zz/oak-county", 1, 2), split=SPLIT, **BILLS)
        self.assertNotIn("rates", f["rise"])
        self.assertTrue(f["say"].startswith("The typical bill in Riverton"))

    def test_with_only_a_part_known_nothing_is_said_about_the_whole(self):
        f = told(rows=years("zz/schools/riverton", 1, 1.1) + years("zz/oak-county", 1, 1), split=SPLIT)
        self.assertNotIn("whole", f["rise"]["rates"])
        self.assertNotRegex(f["say"], "bill is|look at")

    def test_nine_cents_that_nobody_lists_are_too_many(self):
        parts = dict(parts={**SPLIT["parts"], "Special districts": 9})
        f = told(rows=self.ALL(1, 1), split=parts)
        self.assertNotIn("whole", f["rise"]["rates"])
        self.assertTrue(f["say"].startswith("It’s not the tax rates of Riverton, its schools or Oak County. Together they are about the same in 2026 as in 2025. That leaves the home’s value, its discounts, and other districts on the bill."))

    def test_a_townships_own_rate_is_no_answer(self):
        r = made_up(rows=years("zz/riverton", 1, 1.2), **BILLS)
        r.places["zz/riverton"]["function"] = "Township"
        self.assertNotIn("rates", r.fact(r.places["zz/riverton"])["rise"])

    def test_where_homes_pay_different_districts_the_row_says_so_and_the_whole_is_not_known(self):
        f = told(rows=self.ALL(1, 1.3), split=SPLIT, main=("zz/schools/riverton", "others"))
        self.assertNotIn("whole", f["rise"]["rates"])
        self.assertEqual([x["name"] for x in f["rise"]["rates"]["rows"] if x.get("some")], ["Riverton Schools"])


class TheTypicalBill(unittest.TestCase):
    def way(self, was, now, a=10, b=10):
        return (told(bills={"zz/riverton": (was, now)}, margins={"zz/riverton": (a, b)}) or {"rise": {"bill": {"way": None}}})["rise"]["bill"]["way"]

    def test_it_is_held_against_inflation_by_both_margins(self):
        self.assertEqual([self.way(1000, n) for n in (1400, 1205, 1100, 1010, 900)], ["more", "about", "less", "same", "fell"])

    def test_too_few_answers_are_not_about_the_same(self):
        self.assertIsNone(self.way(1000, 1050, 200, 200))

    def test_then_the_county_speaks_and_says_that_it_is_the_county(self):
        f = told(**{**BILLS, "margins": {**BILLS["margins"], "zz/riverton": (900, 900)}})
        self.assertEqual(f["say"], "The typical bill in Oak County went from $1,500 to $1,600 in the five years to 2024. That’s less than inflation. Riverton by itself is too small for the survey to show a change.")
        self.assertEqual(f["short"], "")

    def test_a_town_whose_land_changed_isnt_compared(self):
        self.assertIn("Riverton by itself has other borders than five years before.", told(moved=["zz/riverton"], **BILLS)["say"])

    def test_the_surveys_limit_is_never_a_number(self):
        """The upper end is cut off, so a step to it may not be one. Allamuchy's page had one of a third, and the state's own average bill there is $7,696."""
        over, under = [("zz/riverton", "2024")], [("zz/riverton", "2019")]
        for bills, most, says in (((9000, None), over, "The typical bill in Riverton was $10,000 or more in 2024. The survey prints no exact bill above that, so it doesn’t say how much it changed."),
                                  ((None, 9700), under, "The typical bill in Riverton was $9,700 in 2024. The survey has no exact bill from five years before."),
                                  ((None, None), over + under, "The typical bill in Riverton was $10,000 or more in 2024, and five years before. The survey prints no exact bill above that.")):
            f = told(bills={"zz/riverton": bills}, most=most)
            self.assertEqual(f["say"], says)
            self.assertNotIn("9,000", json.dumps(f))
            self.assertNotRegex(f["say"], "inflation|went")

    def test_one_odd_year_in_the_middle_and_the_schools_stay_out(self):
        good, odd = {2017: 100, 2022: 130, 2024: 150}, {2017: 100, 2022: 300, 2024: 150}
        self.assertEqual(told(schools={"zz/schools/riverton": good}, **BILLS)["rise"]["school"], dict(name="Riverton Schools", change=.5, was="2017", now="2024", beside="about as much as"))
        self.assertNotIn("school", told(schools={"zz/schools/riverton": odd}, **BILLS)["rise"])


    def test_the_schools_rate_is_only_told_where_it_is_everybodys(self):
        """Bolingbrook heard about the rate of a district with 4% of its land."""
        rows = years("zz/schools/riverton", 1, 1.2) + years("zz/riverton", 1, 1) + years("zz/oak-county", 1, 1)
        names = lambda *main: {x["name"] for x in (told(rows=rows, split=SPLIT, main=main, **BILLS)["rise"].get("rates") or {"rows": []})["rows"]}
        self.assertIn("Riverton Schools", names("zz/schools/riverton"))
        self.assertIn("Riverton Schools", names("zz/schools/riverton", "stranger"))         # The land says that it is theirs. Only the state's row about the city has another one's rate.
        for mark in ("or", "corner", "most"):
            self.assertNotIn("Riverton Schools", names("zz/schools/riverton", mark), mark)
        good = {2017: 100, 2022: 130, 2024: 150}
        self.assertNotIn("school", told(schools={"zz/schools/riverton": good}, main=("zz/schools/riverton", "corner"), **BILLS)["rise"])


class TheWords(unittest.TestCase):
    def test_two_that_charge_the_same_as_before_are_told_in_one_breath(self):
        same = years("zz/riverton", 1000, 1001, "levy") + years("zz/oak-county", 5000, 5002, "levy")
        self.assertIn("Riverton and Oak County each charged about the same for 2026 as the year before.", told(rows=same, main=(), **BILLS)["say"])
        self.assertIn("Riverton charged 5% more for 2026 than the year before", told(rows=years("zz/riverton", 1000, 1050, "levy") + years("zz/oak-county", 5000, 5002, "levy"), main=(), **BILLS)["say"])

    def test_nobody_is_blamed_and_no_cause_is_given(self):
        says = [told(rows=years("zz/riverton", a, b) + years("zz/schools/riverton", 1, 1.2) + years("zz/oak-county", 1, .9), split=s, **BILLS)["say"] for a, b in ((1, 1), (1, 2), (2, 1)) for s in (SPLIT, None)]
        for say in says:
            self.assertNotRegex(say, r"(?i)\bbecause\b|\bdue to\b|\bcaused?\b|\bblame|\bdriv(?:es|en|ing)\b|\bthanks to\b|\bprices\b|—|\*")

    def test_what_the_law_fixes_is_still_in_the_states_record(self):
        for state, said in rise.FIXED.items():
            with (source.PLACES / state / "taxes-rules" / "entries.csv").open(encoding="utf-8", newline="") as f:
                rules = {r["id"]: r["title"] + " " + r["text"] for r in csv.DictReader(f)}
            for number in re.findall(r"(\d+)%", " ".join(said)):
                self.assertRegex(rules["yearly-rise"] + rules["yearly-rise-rate"], rf"\b{number}(%| percent)")

    def test_it_is_written_once_and_after_the_receipt(self):
        r = made_up(rows=years("zz/riverton", 1, 1.2), **BILLS)
        db = sqlite3.connect(":memory:")
        db.executescript("CREATE TABLE facts (place INTEGER PRIMARY KEY, json TEXT); CREATE TABLE places (pk,id,name,kind,state,county,function,active,population);")
        db.execute("INSERT INTO facts VALUES (2,?)", (json.dumps([{"id": "receipt"}]),))
        with unittest.mock.patch.object(rise.receipts, "Receipts", lambda *_: r.made), unittest.mock.patch.object(rise, "Rise", lambda *_: r):
            rise.write(db, ())
            rise.write(db, ())
        self.assertEqual([f["id"] for f in json.loads(db.execute("SELECT json FROM facts WHERE place=2").fetchone()[0])], ["receipt", rise.ID])


if __name__ == "__main__":
    unittest.main()
