"""The sentence a place opens with. The figures were worked out in strategy/editorial.md, part 3, before this code existed."""

import re
import json
import sqlite3
import unittest
from collections import Counter

from engine import answers, facts, source
from engine.build import printed, spoken, tells
from engine.facts import Facts
from engine.opening import UNUSUAL, Openings, one_of, standouts
from engine.registry import RUN_BY
from engine.tests import built

OPENS = {
    "or/eugene": "Eugene spent 36 cents of every dollar on electricity or gas in the year ending June 2024. Fewer than 1 in 5 U.S. cities of similar size spend even 10 cents on that.",
    "tx/marfa": "Marfa has 11.8% fewer people than in 2020. That is a bigger loss than in 9 of 10 Texas cities of similar size. The middle one grew 1.8%.",
    "id/boise": "238,429 people lived in Boise in 2025, 2,396 more than in 2020.",
    "ak/bethel": "Bethel spent $766 for each resident on police in the year ending June 2024. That is more than in 9 of 10 U.S. cities of similar size. The middle one spent $310.",
    "fl/medley": "1,075 people lived in Medley in 2025, 16 more than in 2020.",
    "pa/centralia": "4 people lived in Centralia, a borough in Columbia County, in 2025.",
    "nd/adams-township": "36 people lived in Adams Township, Walsh County, in 2025.",
    "va/york-county": "71,374 people lived in York County in 2025, 1,138 more than in 2020.",
    "tx/harris-county": "600 public bodies tax or serve people in Harris County: the county itself, 34 cities and villages, 29 school districts and 536 special districts.",
    "va/fairfax-county": "Fairfax County spent 47 cents of every dollar on schools in the year ending June 2024. Fewer than 1 in 5 U.S. counties of similar size spend even 10 cents on that.",
    "or/schools/eugene-school-district-4j": "15,675 students were enrolled in Eugene School District 4J in fall 2025, 9% fewer than ten years before.",
    "ny/schools/kiryas-joel-village-union-free": "122 students were enrolled in Kiryas Joel Village Union Free School District in fall 2025, 18% more than ten years before.",
    "or/districts/lane-fire-authority": "Lane Fire Authority is one of 55 special districts in Lane County. It spent $9.2 million in the year ending June 2022.",
    "ct/districts/southington-town-housing-authority": "Southington Town Housing Authority is a special district in Connecticut.",
}


class WordsTest(unittest.TestCase):
    def test_a_rate_is_said_the_way_people_say_it(self):
        for value, said in ((0.5192, "52 cents for each $100 of taxable value"), (0.0432, "4.3 cents for each $100 of taxable value"), (0.01, "1 cent for each $100 of taxable value"),
                            (0.996, "$1.00 for each $100 of taxable value"), (3.7756, "$3.78 for each $100 of taxable value")):
            self.assertEqual(printed(value, "percent", "City property tax rate"), said)

    def test_a_rate_is_not_said_on_what_the_home_would_sell_for(self):
        """A home worth $200,000 in Missouri is taxed on $38,000. At $8.50 for each $100 the bill is $3,230, and not $17,000."""
        rate = source.read(source.PLACES / "mo/taxes-who-gets-it", figures=False).measures["rate"]
        said = printed(8.5, "percent", rate["label"])
        self.assertEqual(said, "$8.50 for each $100 of taxable value")
        rule = next(r["text"] for r in source.read(source.PLACES / "mo/taxes-rules").entries if r["id"] == "value-taxed")
        share = re.search(r"on (\d+)% of your home’s market value", rule)[1]
        self.assertIn(f"of taxable value, {share}% of a home's worth", rate["definition"])
        self.assertEqual(printed(11.42, "usd_per_1000_av", "Its own property tax rate"), "$11.42 for each $1,000 of taxable value")
        self.assertEqual(printed(17.1, "usd_per_1000_av", "School tax rate per $1,000 of full value"), "$17.10 for each $1,000 of full market value")

    def test_a_sales_tax_is_not_charged_on_property(self):
        self.assertEqual([printed(v, "percent", "Sales tax in total, whole county") for v in (7.75, 8.0, 8.875)], ["7.75%", "8%", "8.875%"])
        self.assertEqual(printed(7.75, "percent", "Share of the payment limit used"), "7.8%")
        self.assertEqual((spoken("2027-Q1"), spoken("FY2027"), spoken("2025")), ("January to March 2027", "fiscal year 2027", "2025"))

    def test_a_number_says_what_it_counts(self):
        for value, unit, label, said in ((1, "offenses", "Violent crimes reported by local police", "1 offense"), (228, "offenses", "Crimes", "228 offenses"), (1, "students", "Students", "1 student"),
                                         (112.18, "students", "Students in the class", "112 students"), (9.04, "students", "Students in the class", "9 students"), (81.46, "fte", "Teaching jobs", "81.5 full-time jobs"),
                                         (0.554, "usd", "State gas tax for each gallon", "$0.55"), (37.42, "usd", "Hourly rate", "$37.42"), (77, "usd", "Money taken in", "$77"), (629529.4, "usd", "Money spent", "$629,529"),
                                         (-4_000_000, "usd", "Surplus or shortfall in day-to-day school funds", "A shortfall of $4 million"), (629529, "usd", "Surplus or shortfall in day-to-day school funds", "A surplus of $629,529")):
            self.assertEqual(printed(value, unit, label), said)

    def test_what_is_no_number_stands_on_no_page(self):
        """A page said "Under the state's financial rules in December 2026: 1", and another "Money spent: -$324,210"."""
        kinds = {"rules": dict(definition="1 when the state listed the district, 0 when it had released it.", unit="index", label="Under the state's rules"),
                 "spent": dict(definition="All of it.", unit="usd", label="Money spent"), "short": dict(definition="In less out.", unit="usd", label="Surplus or shortfall in school funds")}
        for value, kind, stands in ((1, "rules", False), (0, "rules", False), (-324210, "spent", False), (0, "spent", True), (-4, "short", True)):
            self.assertIs(tells(value, kinds[kind]), stands, (value, kind))

    def test_a_college_is_no_school_district(self):
        self.assertEqual(one_of("Gila Community College District", "school", "az", 12, "Gila County", "Post-Secondary"), "Gila Community College District is a community college district in Gila County.")
        self.assertEqual(one_of("Daytona State College", "school", "fl", 2, "Volusia County", "Post-Secondary"), "Daytona State College is a public college in Volusia County.")
        self.assertEqual(one_of("Ashe Prep Charter School", "school", "wa", 0, "King County", "Charter school"), "Ashe Prep Charter School is a charter school in King County.")
        self.assertEqual(one_of("Chief Leschi Schools", "school", "wa", 0, "Pierce County", "Tribal compact school"), "Chief Leschi Schools is a tribal school in Pierce County.")
        self.assertEqual(one_of("Hope Township", "school", "nj", 9, "Warren County", "Elementary Only"), "Hope Township is one of 9 school districts in Warren County.")

    def test_an_earlier_count_says_which_crime_it_counts(self):
        rows = lambda *counts: [(None, str(2022 + i), n, "final") for i, n in enumerate(counts)]
        self.assertEqual(Facts._since(rows(11, 5, 1, 0)), " In 2022 there were 11 violent crimes.")
        self.assertEqual(Facts._since(rows(1, 3)), " In 2022 there was 1 violent crime.")
        self.assertEqual(Facts._since(rows(0, 3)), " In 2022 there were no violent crimes.")
        for counts in ((300, 301, 299, 300), (900, 700, 500, 300), (300, 400, 250, 350), (100, 101, 900, 905)):
            self.assertIn("violent crimes", Facts._since(rows(*counts)), counts)


@built.whole("us")
class CrimeTest(unittest.TestCase):
    """Read from the finished table, as the site does."""

    @classmethod
    def setUpClass(cls):
        db = sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True)
        cls.addClassCleanup(db.close)
        cls.said = {place: next((f["say"] for f in json.loads(held) if f["id"] == "crime"), "") for place, held in db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('mo/vinita-park','nc/charlotte','md/baltimore-county','oh','us','oh/columbus')")}

    def test_a_rate_uses_the_people_the_police_serve(self):
        self.assertIn("That is 10.1 violent crimes for every 1,000 people in the area they serve.", self.said["mo/vinita-park"])
        self.assertNotIn("1,000", self.said["nc/charlotte"])
        self.assertIn("also serves parts of Mecklenburg County", self.said["nc/charlotte"])
        self.assertIn("for every 1,000 residents", self.said["oh/columbus"])

    def test_every_sentence_about_a_place_is_whole(self):
        with sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True) as db:
            cut = [f["say"] for held, in db.execute("SELECT json FROM facts") for f in json.loads(held) if not f["say"].endswith(".")]
        self.assertEqual((len(cut), cut[:3]), (0, []))

    def test_a_county_police_department_is_not_the_whole_county(self):
        self.assertIn("Cities with their own police aren't in it.", self.said["md/baltimore-county"])

    def test_states_and_the_country_have_the_long_view(self):
        self.assertIn("At its highest since 1979, in 1991, it was 7.6.", self.said["us"])
        self.assertIn("The FBI estimates that police in Ohio heard about", self.said["oh"])


@built.whole("us")
class OpeningTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        db = sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True)
        cls.addClassCleanup(db.close)
        cls.made = Openings(db)
        cls.all = {p["id"]: f for p in cls.made.places.values() for f in [cls.made.fact(p)] if f}
        cls.newest = {(pk, year): through for pk, year, through in db.execute(
            "SELECT place,period,through FROM figures WHERE measure=(SELECT pk FROM measures WHERE id='us/spending-governments/spending') AND category='' AND period='FY2024'")}

    def test_the_places_the_rule_was_tried_on(self):
        for place, say in OPENS.items():
            self.assertEqual(self.all[place]["say"], say)

    def test_one_place_in_eleven_has_something_unusual(self):
        fired = Counter(f["rule"] in UNUSUAL for f in self.all.values())
        # 9,631 before large debts, lists of lead pipes and changes too small to notice stopped opening pages.
        # 8,542 before a school district's spending could be used when Census filled in a small part of it.
        self.assertAlmostEqual(fired[True], 8929, delta=0.03 * 8929)
        self.assertEqual(len(self.all), sum(p["kind"] in ("city", "town", "county", "school", "district") for p in self.made.places.values()))

    def test_no_opening_uses_a_total_that_was_mostly_filled_in(self):
        for place, f in self.all.items():
            pk = self.made.by_id[place]["pk"]
            if f["rule"] in ("runs", "police") or "It spent $" in f["say"]:
                self.assertTrue(self.made.sound(pk, self.made.year(pk)), place)

    def test_nothing_opens_with_what_our_own_answers_take_back(self):
        for place, f in self.all.items():
            say = f["say"]
            self.assertNotIn(" owed ", say, place)             # Beside the states' own lists, the count of debt is off by two times or more for 1 city in 6.
            self.assertNotIn("water system", say, place)       # A record of what was reported, good or bad, doesn't say how serious it is.
            if f["rule"] in ("people", "students"):     # is-my-town-shrinking, fewer-students: a border, a merger, an online school.
                change = float(re.search(r"has ([\d.]+)%", say)[1])
                self.assertTrue(2 <= change <= 25 if f["rule"] == "people" else 5 <= change <= 50, say)
        self.assertEqual(self.all["ca/irvine"]["rule"], "count")

    def test_a_page_never_opens_with_an_older_year_than_it_holds(self):
        """Bethel opened with 2022 when 2024 was there."""
        for place, f in self.all.items():
            if f["rule"] in ("runs", "police"):
                pk = self.made.by_id[place]["pk"]
                newest = max((through for (q, _), through in self.newest.items() if q == pk), default="")
                self.assertEqual(f["through"], self.made.closed[pk, self.made.year(pk)], place)
                self.assertTrue(newest[:4] <= f["through"][:4] or self.made.year(pk) != "FY2024", (place, newest, f["through"]))

    def test_two_sentences_on_one_page_give_one_number(self):
        """The opening and the fact below it once divided by different years' residents."""
        told = {}
        for place, held in self.made.db.execute("SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place"):
            told[place] = {f["id"]: f for f in json.loads(held)}
        for place, f in self.all.items():
            if f["rule"] == "police":
                self.assertEqual(f["short"], told[place]["police"]["short"], place)

    def test_a_parish_is_not_divided_by_its_city(self):
        """Terrebonne once spent $1,798 on police for each resident: a parish's money, and Houma's people. More of them voted than live there."""
        for place in facts.WHOLE_PARISH:
            held, = self.made.db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id=?", (place,)).fetchone()
            self.assertNotIn("for each resident", held, place)
            self.assertIn(f"That is for all of {facts.WHOLE_PARISH[place]}", held)
        merged = dict(self.made.db.execute("SELECT id, geoid FROM places WHERE active=1 AND state='la' AND kind='city' AND function NOT IN ('City','Town','Village','')"))
        # Terrebonne has its parish's number, so its residents are the parish's.
        self.assertEqual({i for i, number in merged.items() if len(number) != 5}, set(facts.WHOLE_PARISH))
        self.assertEqual(set(merged) - set(facts.WHOLE_PARISH), {"la/terrebonne"})

    def test_a_small_place_is_told_who_lives_there_and_not_a_change(self):
        for place, f in self.all.items():
            if f["rule"] == "count" and " people lived in " in f["say"]:
                people = int(f["say"].split()[0].replace(",", ""))
                self.assertEqual(people < 1000, bool(re.search(r"\blived in .+(?:, an? \w+ in |, [A-Z][^,]+, in \d{4}\.$)", f["say"])), f["say"])

    def test_nobody_is_said_to_run_what_they_only_pay_for(self):
        """Davis County, Utah, pays for buses it doesn't run, and California's counties run only a few schools."""
        self.assertFalse([place for place, f in self.all.items() if re.search(r"\bruns\b", f["say"]) and "Runs" not in f["say"] and f["rule"] == "runs"])

    def test_a_clean_water_record_never_hides_a_missed_test(self):
        """Grangeville has no broken health rule and 27 violations for missed tests. New York City's case began before the five years, and is open."""
        said = {place: next(f for f in json.loads(held) if f["id"] == "water") for place, held in self.made.db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('id/grangeville','ny/new-york','co/eaton','ca/lompoc')")}
        self.assertIn("no health violations but 27 violations for missed or late tests", said["id/grangeville"]["say"])
        self.assertIn("Where a test was missed, the record can't say if the water met the limit.", said["id/grangeville"]["say"])
        self.assertEqual(said["id/grangeville"]["short"], "27")
        self.assertIn("treated water kept in an open reservoir, since February 1, 2017. It is still open.", said["ny/new-york"]["say"])
        self.assertIn("no qualified operator in charge, from March 1, 2022 to July 7, 2022.", said["co/eaton"]["say"])
        self.assertIn("no missed tests", said["ca/lompoc"]["say"])
        alone = self.made.db.execute("""SELECT count(*) FROM figures z JOIN measures h ON h.pk=z.measure AND h.id='us/results-drinking-water/health_violations'
            JOIN measures t ON t.id='us/results-drinking-water/missed_tests' JOIN figures m ON m.place=z.place AND m.measure=t.pk AND m.category=z.category AND m.value>0
            WHERE z.value=0 AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.place=z.place AND n.measure=z.measure AND n.category=z.category)""").fetchone()[0]
        self.assertEqual(alone, 0)

    def test_what_only_a_map_says_about_water_is_never_the_citys(self):
        """Duncan had the violations of the rural district around it. Only the EPA's map gives Paterson and Rogers a system."""
        said = {place: {f["id"]: f["say"] for f in json.loads(held)} for place, held in self.made.db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('ok/duncan','nj/paterson','nd/rogers','tribes/navajo-nation','tribes/pueblo-of-zia')")}
        self.assertIn("The EPA lists 5 health violations at the water system Duncan is served by", said["ok/duncan"]["water"])
        for place in ("nj/paterson", "nd/rogers"):
            self.assertNotIn("water", said[place])
        self.assertRegex(said["nj/paterson"]["water-system"], r"^On the EPA's map, most of Paterson is in the area of a water system called Passaic Valley Water Commission\. .* at that system .*"
                                                              r"Nothing else in its files says that the system serves Paterson\.$")
        self.assertNotRegex(said["nd/rogers"]["water-system"], r"\d")
        self.assertIn("The Navajo Nation watches over most of them itself", said["tribes/navajo-nation"]["water-systems"])
        self.assertIn("The EPA itself watches over it, and not a state.", said["tribes/pueblo-of-zia"]["water-systems"])
        both = self.made.db.execute("""SELECT count(*) FROM figures z JOIN measures h ON h.pk=z.measure AND h.id LIKE 'us/results-drinking-water/may\\_serve\\_%' ESCAPE '\\'
            WHERE EXISTS (SELECT 1 FROM figures o JOIN measures m ON m.pk=o.measure AND m.id='us/results-drinking-water/health_violations' WHERE o.place=z.place)""").fetchone()[0]
        self.assertEqual(both, 0)

    def test_a_property_tax_bill_past_the_surveys_limit_is_never_a_number(self):
        found = {place: next((f for f in json.loads(held) if f["id"] == "tax-bill"), {}) for place, held in self.made.db.execute(
            "SELECT p.id, f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id IN ('ny/nassau-county','pr/lares','ca/lompoc')")}
        self.assertIn("At least half of the homeowners in Nassau County paid $10,000 or more a year", found["ny/nassau-county"]["say"])
        self.assertIn("paid less than $200 a year", found["pr/lares"]["say"])
        self.assertIn("paid $2,737 a year in property tax, owners told a survey from 2020 to 2024. That is the whole bill", found["ca/lompoc"]["say"])
        printed = self.made.db.execute("SELECT min(value), max(value) FROM figures f JOIN measures m ON m.pk=f.measure WHERE m.id='us/about-people-and-homes/property_tax'").fetchone()
        self.assertTrue(200 <= printed[0] and printed[1] <= 10000, printed)

    def test_words(self):
        for place, f in self.all.items():
            said = " ".join((f["say"], f.get("beside", ""), f["unknown"], f["question"], f["label"]))
            self.assertNotRegex(said, r"\b(highest|lowest|worst|best|governments?|rank|because|wasted?)\b|—|\bNone\b" if self.made.by_id[place]["name"].lower().find("govern") < 0 else "—", place)
            self.assertIn(f["short"].lower(), f["say"].lower())
            self.assertRegex(f["say"], r"^[A-Z0-9(].*\.$", place)
            self.assertNotRegex(said, r"(?:more|less|fewer) than 9 in 10|(?<![\d.,])0%? (?:more|fewer)|(?:grew|shrank|gained|lost) 0%|\bthe the\b|\b1 (?:people|students)\b", place)
            self.assertIn(f.get("add"), (None,) if place in RUN_BY else ("budget", "audits", "results"))

    def test_money_is_from_the_year_the_books_closed(self):
        """The Census Bureau's 2022 holds years that closed from July 2021 to September 2022, and its 2024 a year or more before that."""
        years = Counter()
        for place, f in self.all.items():
            if f["rule"] in ("runs", "police") or "It spent $" in f["say"]:
                pk = self.made.by_id[place]["pk"]
                closed = self.made.closed[pk, self.made.year(pk)]
                self.assertIn(facts.lower(facts.when(closed)), f["say"])
                self.assertNotRegex(f["say"], r"in 202[24]\b")
                years[closed[:4]] += 1
        self.assertGreater(years["2021"], years["2022"])

    def test_a_number_far_from_its_peers_is_held_back_and_shown_lower(self):
        self.assertTrue(self.made.standing(self.made.by_id["nv/las-vegas"], "police")["strange"])
        self.assertIn("We don't know why yet.", facts.Facts.beside(8211, (400, "Florida cities of similar size", 30)))
        self.assertNotIn("why", facts.Facts.beside(391, (415, "U.S. cities of similar size", 34)))

    def test_a_page_never_names_two_middles(self):
        """The line about police and the opening stand on the same places."""
        both = 0
        for place in ("ak/bethel", "or/eugene", "id/boise", "tx/fort-worth", "ky/anchorage", "pa/new-sewickley-township"):
            p = self.made.by_id[place]
            s = self.made.standing(p, "police")
            middle, of, among = self.made.made.similar(p, "Police", self.made.year(p["pk"]))
            self.assertEqual((middle, of, among), (s["middle"], s["of"].removeprefix("of "), s["among"]), place)
            both += 1
        self.assertEqual(both, 6)

    def test_a_contract_with_the_sheriff_is_not_what_policing_costs(self):
        have, _, _ = self.made.made.column("Police", "FY2022")
        self.assertGreaterEqual(min(have.values()), facts.LEAST_FOR_POLICE)
        line = next(f["say"] for f in self.made.made.of(self.made.made.by_id["wi/rib-mountain"]) if f["id"] == "police")
        self.assertRegex(line, r"or \$17 for each resident\. We don't know why it is so low\.$")

    def test_a_year_that_does_not_fit_the_one_before_stands_beside_nobody(self):
        """In 2024 Chester County's file lacks a line that it had two years before."""
        made = self.made.made
        pk = made.by_id["pa/chester-county"]["pk"]
        self.assertEqual(made.unfit[pk, "FY2024"], "FY2022")
        self.assertNotIn(pk, made.column("", "FY2024")[0])
        self.assertIn(pk, made.column("", "FY2022")[0])
        marked = self.made.db.execute("SELECT count(*) FROM notes WHERE kind='jumps'").fetchone()[0]
        self.assertIn(marked, (0, len(made.unfit)))  # 0 is a build from before the mark

    def test_california_is_counted_from_2020(self):
        """Its districts lost their charter schools to another line of the file, not to anything a reader would call a loss."""
        self.assertEqual(self.all["ca/schools/los-angeles"]["say"], "390,235 students were enrolled in Los Angeles Unified School District in fall 2025, 15% fewer than in fall 2020.")
        for place, f in self.all.items():
            if f["rule"] in ("students", "enrolled"):
                if " than " in f["say"] or " as in " in f["say"] or " as ten " in f["say"]:
                    self.assertEqual("2020" in f["say"].split("students", 1)[1], place.startswith("ca/"), f["say"])
                self.assertTrue(not f.get("beside") or place.startswith("ca/") == ("California" in f["beside"]), f.get("beside"))

    def test_the_places_that_stand_out_in_a_state(self):
        db = sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True)
        self.addCleanup(db.close)
        ohio = standouts(db)["oh"]
        self.assertAlmostEqual(ohio["count"], 579, delta=40)
        listed = [p for g in ohio["groups"] for p in g["places"]]
        self.assertEqual(len({p["id"] for p in listed}), ohio["count"])
        self.assertTrue(all(p["id"].startswith("oh/") and p["say"] == self.all[p["id"]]["say"] for p in listed))
        schools = next(g for g in ohio["groups"] if g["id"] == "schools")["places"]
        self.assertIn("oh/schools/olentangy", [p["id"] for p in schools[:5]])

    def test_plain_openings_say_how_places_like_it_did(self):
        self.assertRegex(self.all["oh/dayton"]["beside"], r"^Among \d+ U\.S\. cities of similar size, the middle one grew 1\.\d%\.$")
        self.assertNotIn("beside", self.all["ny/new-york"])


if __name__ == "__main__":
    unittest.main()
