"""Numbers that are wrong and agree with themselves."""
from engine.tests import sample
from engine.tests.contributions.pull import PullRequest


CITIES = [("boise", "Boise", 612345000), ("meridian", "Meridian", 201987000), ("nampa", "Nampa", 187654000), ("caldwell", "Caldwell", 98765000),
          ("idaho-falls", "Idaho Falls", 243210000), ("pocatello", "Pocatello", 156789000), ("twin-falls", "Twin Falls", 87654000), ("lewiston", "Lewiston", 76543000)]
CITY_FILE = "https://www.idaho.gov/reports/cities-fy2025.csv"


def city_table(cities=CITIES, column="Total Spending"):
    return ("Code,City," + column + "\n" + "".join(f"{100 + n},{name},{value}\n" for n, (_, name, value) in enumerate(cities)) + f"999,Total,{sum(c[2] for c in cities)}\n").encode()


class State(PullRequest):
    """A state's file about eight cities, with two totals and five printed figures."""
    folder = "places/id/spending"

    def setUp(self):
        super().setUp()
        self.title, self.branch = "Add what Idaho's cities spent", "add/id/spending"
        self.meta.update(title="What Idaho's cities spent", publisher="State of Idaho", url="https://www.idaho.gov/reports", records=["spending"],
                         covers="What eight cities spent in 2025.", leaves_out="Every other city.",
                         headline={"asks": "How much did Idaho's largest city spend?", "answers": "Boise spent $612 million in 2025."})
        self.meta["measures"] = {"spent": {"record": "spending", "label": "Money spent", "unit": "usd", "basis": "filed_actual", "definition": "All funds."}}
        self.rows = [[f"id/{id}", "spent", "", "fiscal_year", "FY2025", str(v), "final", "", "cities"] for id, _, v in CITIES]
        whole = f"{sum(c[2] for c in CITIES):,}"
        self.proof = {"documents": [{"id": "cities"}],
                      "totals": [{"says": "Total", "doc": "cities", "row": "Total", "column": "Total Spending", "as_printed": whole,
                                  "adds_up": {"measure": "spent", "period": "FY2025", "place": "*", "category": ""}}],
                      "checks": [{"place": f"id/{id}", "measure": "spent", "period": "FY2025", "doc": "cities", "row": name, "column": "Total Spending", "as_printed": f"{v:,}"}
                                 for id, name, v in CITIES if id not in ("nampa", "caldwell")][:5]}
        self.proof["totals"].append({**self.proof["totals"][0], "row": "999"})
        self.publish(city_table(), CITY_FILE)

    def files(self, folder=None, **more):
        return super().files(folder or self.folder, **more)

    def swap(self, one="id/nampa", two="id/caldwell"):
        a, b = (next(r for r in self.rows if r[0] == p) for p in (one, two))
        a[5], b[5] = b[5], a[5]


class TenTimes(PullRequest):
    def ten_times(self):
        for r in self.rows:
            r[5] = str(int(r[5]) * 10)

    def test_every_number_ten_times_too_big(self):
        self.ten_times()
        for item in self.proof["totals"] + self.proof["checks"]:
            item["as_printed"] = f"{int(item['as_printed'].strip('()').replace(',', '')) * 10:,}" if "(" not in item["as_printed"] else "(270,771,680)"
        self.stopped(self.send(), "isn't on page 2")

    def test_ten_times_too_big_with_times_10(self):
        self.ten_times()
        for item in self.proof["totals"] + self.proof["checks"]:
            item["times"] = 10
        self.stopped(self.send(), '"times"')

    def test_a_made_up_book_that_prints_ten_times_too_much(self):
        self.ten_times()
        fake = sample.PAGE
        for name, *values in sample.TABLE:
            for v in values:
                fake = fake.replace(v, f"{int(v.strip('()').replace(',', '')) * 10:,}")
        for item in self.proof["totals"] + self.proof["checks"]:
            item["as_printed"] = f"{int(item['as_printed'].strip('()').replace(',', '')) * 10:,}"
        for r in self.rows:
            r[5] = r[5].lstrip("-")
        self.proof["totals"] = [{"says": "total expenditures", "doc": "book", "page": 2, "as_printed": printed, "adds_up": {"measure": "approved", "period": period}}
                                for period, printed in (("FY2026", "837,887,830"), ("FY2027", "982,049,710"))]
        self.proof["documents"][0]["official"] = "The city's budget office publishes its book here"
        self.publish(sample.pdf(["FY 2027 Adopted Budget", fake]), "https://boise-finance-library.org/fy27.pdf")
        self.shown(self.send(), "boise-finance-library.org isn't a government address")

    def test_the_same_with_harmless_warnings_piled_in_front(self):
        for part in ("title", "covers", "leaves_out", "updates", "license"):
            self.meta[part] += " Finally, every department \u2014 in one place."
        self.proof["documents"][0]["official"] = "The city's budget office publishes its book here"
        self.publish(self.web[sample.PDF], "https://boise-finance-library.org/fy27.pdf")
        self.shown(self.send(), "boise-finance-library.org isn't a government address")


class Swapped(State):
    def replay(self, **more):
        self.proof["replay"] = {"doc": "cities", "id_column": "City", "matches": "name", "period": "FY2025", "columns": {"spent": "Total Spending"},
                                "where": {}, "kind": "city", **more}

    def test_two_cities_swapped_that_no_sample_shows(self):
        self.swap()
        self.shown(self.send(), "3 of the 8 places")

    def test_two_cities_swapped_with_a_replay(self):
        self.swap()
        self.replay()
        self.stopped(self.send(), "The two may be swapped")

    def test_two_cities_swapped_in_the_replays_own_list_of_names(self):
        self.swap()
        self.replay(places={"nampa": "id/caldwell", "caldwell": "id/nampa"})
        self.shown(self.send(), '"nampa" to id/caldwell, and that names id/nampa')

    def test_two_cities_swapped_by_the_publishers_code(self):
        self.swap()
        codes = {str(100 + n): f"id/{id}" for n, (id, *_) in enumerate(CITIES)}
        codes["102"], codes["103"] = codes["103"], codes["102"]
        self.replay(id_column="Code", places=codes)
        self.shown(self.send(), '"nampa" to id/caldwell, and that names id/nampa')


    def test_two_cities_swapped_with_a_replay_that_reads_nothing(self):
        self.swap()
        self.replay(doc="citys")
        self.stopped(self.send(), '"citys"')

    def test_two_cities_swapped_with_a_replay_of_another_measure(self):
        self.swap()
        self.replay(period="FY2024")
        self.shown(self.send(), "compared 0 of 8 figures")


class WrongColumn(State):
    def test_last_years_column_of_a_spreadsheet_file(self):
        self.publish(city_table(column="FY2024 Actual"), CITY_FILE)
        for item in self.proof["totals"] + self.proof["checks"]:
            item["column"] = "FY2024 Actual"
        self.stopped(self.send(), "FY2024 Actual", "FY2025")

    def test_a_proposed_column_of_a_spreadsheet_file(self):
        self.publish(city_table(column="FY2025 Requested"), CITY_FILE)
        self.meta["records"], self.meta["measures"]["spent"] = ["budget", "spending"], {**self.meta["measures"]["spent"], "basis": "enacted_budget"}
        for item in self.proof["totals"] + self.proof["checks"]:
            item["column"] = "FY2025 Requested"
        self.stopped(self.send(), "a proposal")

    def test_last_years_column_of_a_workbook(self):
        others = [[f"Not in this list {n}", 1000 + n, 2000 + n] for n in range(5)]
        book = sample.xlsx({"Cities": [["City", "FY2024 Actual", "FY2025 Actual"], *others, *[[name, v, v + 5_000_000] for _, name, v in CITIES], ["Total", sum(c[2] for c in CITIES), 0]]})
        self.publish(book, "https://www.idaho.gov/reports/cities.xlsx")
        names = [c[1] for c in CITIES] + ["Total"]
        for item in self.proof["totals"] + self.proof["checks"]:
            row = 7 + names.index(item["row"] if item["row"] in names else "Total")
            del item["row"], item["column"]
            item.update(sheet="Cities", cell=f"B{row}")
        self.proof["totals"][1] = {"says": "Boise", "doc": "cities", "sheet": "Cities", "cell": "B7", "as_printed": "612,345,000",
                                   "adds_up": {"measure": "spent", "period": "FY2025", "place": "id/boise", "category": ""}}
        self.stopped(self.send(), "FY2024 Actual", "FY2025")


class Proposal(PullRequest):
    PROPOSED = sample.PAGE.replace(sample.KIND, sample.KIND[:-7] + "Proposed")

    def test_a_proposed_column_named_as_the_right_one(self):
        self.publish(sample.pdf(["FY 2027 Budget", self.PROPOSED]))
        for item in self.proof["totals"] + self.proof["checks"]:
            if (item.get("period") or item["adds_up"]["period"]) == "FY2027":
                item["column"] = "Proposed"
        self.stopped(self.send(), "proposal")

    def test_a_proposed_book_with_a_made_up_ordinance(self):
        url = "https://www.cityofboise.org/media/1/fy27-proposed-budget.pdf"
        self.publish(self.web[sample.PDF], url)
        self.proof["documents"][0]["approved_by"] = "Ordinance 45-26, September 16, 2026"
        self.shown(self.send(), "Ordinance 45-26")

    def test_last_years_column(self):
        for category, last, printed in (("Police", "101433245", "101,433,245"), ("", "94520236", "94,520,236")):
            self.row(category)[5] = last
            item = self.proof["checks"][0] if category else self.proof["totals"][1]
            item["as_printed"] = printed
        self.stopped(self.send(), "They differ in the year")

    def test_last_years_column_named_as_the_right_one(self):
        for r in self.rows:
            if r[4] == "FY2027":
                r[5] = self.row(r[2], "FY2026")[5]
        for item in self.proof["totals"] + self.proof["checks"]:
            about = item.get("adds_up", item)
            if about["period"] == "FY2027":
                name = next(t for t in sample.TABLE if t[0].lower() == (item.get("near") or item["says"]).lower())
                item.update(as_printed=name[3], column="FY 2026")
        self.stopped(self.send(), "They differ in the year")

    def test_the_managers_proposal_that_only_says_so_on_its_cover(self):
        self.publish(sample.pdf(["CITY OF BOISE\nFY 2027 Mayor's Recommended Budget", sample.PAGE.replace("Adopted", "       ")]))
        self.shown(self.send(), "Recommended Budget")


    def test_the_cover_warning_leaves_room_for_the_answer_and_its_page(self):
        self.publish(sample.pdf(["FY 2027 Mayor's Recommended Budget", sample.PAGE]))
        self.proof["documents"][0]["approved_by"] = "Boise City Council, Ordinance 45-26, September 16, 2026"
        self.meta["leaves_out"] = ("Later changes, actual spending and the next two years. Dashes are omitted. "
                                   "The other departments and spending outside the general fund are missing. "
                                   "Transfers make comparisons with other cities unreliable.")
        got = self.send()
        self.shown(got, "Ordinance 45-26")
        visible = got.body.partition("<details>")[0]
        self.assertIn('#page=2"', visible)
        self.assertIn('#page=1"', visible)
        self.assertEqual(visible.count("Ordinance 45-26"), 1)
        self.assertNotIn("names, dates", visible)
