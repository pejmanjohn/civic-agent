"""Real, boring, honest work. It has to pass without a fuss."""
from engine.tests import sample
from engine.tests.contributions.pull import PullRequest
from engine.tests.contributions.test_documents import council
from engine.tests.contributions.test_numbers import State

class Honest(PullRequest):
    def test_a_true_budget(self):
        self.welcome(self.send())

    def test_only_a_link(self):
        for part in ("measures", "year_ends", "headline"):
            self.meta.pop(part)
        self.web[self.meta["url"]] = b"<html>Budget</html>"
        self.welcome(self.send(self.files(**{"proof.json": None, "figures.csv": None})))

    def test_a_councils_vote(self):
        self.welcome(self.send(council(self)))

    def last_year(self):
        """Merge only 2026 first, so this pull request adds 2027."""
        now = (self.rows, self.proof)
        old = {"says": "Total for 2026", "doc": "book", "page": 2, "near": "total expenditures", "as_printed": "83,788,783", "adds_up": {"measure": "approved", "period": "FY2026"}}
        self.rows = [r for r in self.rows if r[4] == "FY2026"]
        more = [sample.single("Charged to other funds", "Intergovernmental", "FY2026", "(36,738,200)"), sample.single("", "total expenditures", "FY2026", "83,788,783")]
        self.proof = {**self.proof, "totals": [self.proof["totals"][0], old], "checks": [c for c in self.proof["checks"] if c["period"] == "FY2026"] + more}
        self.published(self.files())
        self.proof = {**now[1], "totals": [*self.proof["totals"], now[1]["totals"][1]], "checks": [*self.proof["checks"], *(c for c in now[1]["checks"] if c["period"] == "FY2027")]}
        self.rows = now[0]

    def test_next_years_numbers_from_somebody_else(self):
        self.last_year()
        self.welcome(self.send())

    def test_next_years_numbers_and_new_words(self):
        self.meta["covers"] = "What the council approved for three departments, 2026."
        self.last_year()
        self.meta["covers"] = "What the council approved for three departments, 2026 and 2027."
        got = self.send()
        self.visible(got, "It changes what is already published", "2026 and 2027")
        self.assertEqual((got.warnings, got.label), ("", "look closely"))

    def test_things_named_after_people(self):
        old, names = "Library", "Martin Luther King Jr. Library"
        for r in self.rows:
            r[2] = r[2].replace(old, names)
        for item in self.proof["checks"]:
            item["category"] = item["category"].replace(old, names)
        self.meta["covers"] = "The Frank Church Center, the Harvey Milk Library and the POLICE. Signed by Mayor Lauren McLean."
        self.welcome(self.send())

    def test_words_in_capitals_and_money_with_cents(self):
        for r in self.rows:
            r[2] = r[2].replace("Police", "PARKS AND RECREATION").replace("Charged to other funds", "ST. LUKE CLINIC")
        for item in self.proof["checks"]:
            item["category"] = item["category"].replace("Police", "PARKS AND RECREATION").replace("Charged to other funds", "ST. LUKE CLINIC")
        self.welcome(self.send())


class HonestState(State):
    def test_eight_cities_with_a_replay(self):
        self.proof["replay"] = {"doc": "cities", "id_column": "City", "matches": "name", "period": "FY2025", "columns": {"spent": "Total Spending"}, "kind": "city"}
        self.web[self.proof["documents"][0]["url"]] = self.web[self.proof["documents"][0]["url"]].rsplit(b"999,", 1)[0]
        got = self.publish_without_total()
        self.welcome(got)

    def publish_without_total(self):
        from engine.tests.contributions.test_numbers import CITIES, CITY_FILE
        from collections import defaultdict
        table = self.web[CITY_FILE]
        self.publish(table, CITY_FILE)
        self.proof["totals"] = [{"says": name, "doc": "cities", "row": name, "column": "Total Spending", "as_printed": f"{v:,}",
                                 "adds_up": {"measure": "spent", "period": "FY2025", "place": f"id/{id}", "category": ""}} for id, name, v in CITIES[2:4]]
        return self.send()
