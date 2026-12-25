"""We don't show what one person earns, whoever prints it. In a town of 200 everybody knows who the one police officer is."""
import csv
import importlib.util
import io
import sys
import unittest
import zipfile
from datetime import datetime, timezone
from unittest import mock

from engine import national, source
from engine.tests.sample import Case

JOBS = "us/services-government-jobs"
MEASURES = {"employees": {}, "payroll": {"paid_to": "employees"}}
#            Police  Roads   Parks   everybody
TOWNS = {"id/boise": {"Police": (300, 2_000_000), "Roads": (90, 500_000), "Parks": (60, 200_000), "": (450, 2_700_000)},
         "id/crouch": {"Police": (1, 4_100), "Roads": (3, 9_000), "Parks": (2, 5_000), "": (6, 18_100)},          # The rest would give the officer away.
         "id/clayton": {"Roads": (1, 777), "": (1, 777)},
         "id/stanley": {"Police": (1, 4_200), "Parks": (1, 2_900), "Roads": (4, 9_500), "": (6, 16_600)}}           # Two are gone, and nobody can tell which got what.


def table(measures=("employees", "payroll")):
    rows = [[town, measure, part, "month", "2022-03", str(held[n]), "final", "2022-03-31", "units"] for n, measure in enumerate(("employees", "payroll")) if measure in measures
            for town, parts in TOWNS.items() for part, held in parts.items()]
    text = io.StringIO()
    csv.writer(text, lineterminator="\n").writerows([source.FIGURE_FIELDS, *rows])
    return text.getvalue()


def amounts(rows):
    return {(r["place"], r["category"]) for r in rows if r["measure"] == "payroll"}


SHOWN = {("id/boise", part) for part in TOWNS["id/boise"]} | {("id/crouch", ""), ("id/crouch", "Roads"), ("id/stanley", ""), ("id/stanley", "Roads")}


class EveryReader(Case):
    def setUp(self):
        super().setUp()
        with zipfile.ZipFile(self.home / "figures.zip", "w") as book:
            book.writestr("figures/id.csv", table())
        files = {"name": "figures.zip", "url": "https://example.org/figures.zip", "sha256": "0" * 64}
        self.folder = self.write(JOBS, **{"source.json": {"measures": MEASURES, "files": files}, "figures.csv": None, "proof.json": None})
        for patch in (mock.patch.object(source, "cache_path", lambda files: self.home / "figures.zip"), mock.patch.object(source, "_measured", source._measured.__wrapped__),
                      mock.patch.object(source, "_said", source._said.__wrapped__)):
            patch.start()
            self.addCleanup(patch.stop)
        self.meta = source.read(self.folder, figures=False).meta

    def test_the_database_and_the_pages_get_no_pay_of_one_person(self):
        rows = list(source.rows(self.folder, self.meta))
        self.assertEqual(amounts(rows), SHOWN)
        self.assertEqual(sum(r["measure"] == "employees" for r in rows), sum(map(len, TOWNS.values())), "That one person works there is no secret.")

    def test_one_place_and_a_comparison_get_none_either(self):
        for town in TOWNS:
            self.assertEqual(amounts(national.rows_for(self.folder, town, self.meta)), {at for at in SHOWN if at[0] == town})
        found = list(national.of_places(JOBS + "/payroll", list(TOWNS)))
        self.assertEqual(amounts(found), SHOWN)
        self.assertEqual({r["measure"] for r in found}, {"payroll"}, "The counts only came along for the rule.")

    def test_without_the_rule_the_officer_s_pay_is_there(self):
        with mock.patch.object(source, "pay_of_one", lambda rows, measures: {}):
            self.assertIn(("id/crouch", "Police"), amounts(source.rows(self.folder, self.meta)))


class TheRule(unittest.TestCase):
    def hidden(self, measures, *rows):
        return {part: one for (_, _, part, _, _), one in source.pay_of_one([dict(place="x", period_type="month", period="2022-03", measure=m, category=c, value=v) for m, c, v in rows], measures).items()}

    def test_full_time_and_part_time_count_together(self):
        measures = {"full": {}, "part": {}, "pay": {"paid_to": "full + part"}}
        self.assertEqual(self.hidden(measures, ("full", "", 1), ("part", "", 1), ("pay", "", 9000)), {})
        self.assertEqual(self.hidden(measures, ("full", "", 0), ("part", "", 1), ("pay", "", 900)), {"": True})
        self.assertEqual(self.hidden(measures, ("full", "", .25), ("pay", "", 900)), {"": True})

    def test_a_part_that_somebody_else_left_out_counts_as_missing(self):
        """Taking out the officer's pay alone isn't enough: the total and the others still give it away. A second time, nothing more goes."""
        rows = [r for part, (n, pay) in TOWNS["id/crouch"].items() for r in (("employees", part, n), ("payroll", part, pay))]
        rows.remove(("payroll", "Police", 4_100))
        self.assertEqual(self.hidden(MEASURES, *rows), {"Parks": False})
        rows.remove(("payroll", "Parks", 5_000))
        self.assertEqual(self.hidden(MEASURES, *rows), {})

    def test_no_pay_and_no_count_hide_nothing(self):
        self.assertEqual(self.hidden(MEASURES, ("employees", "", 1), ("payroll", "", 0)), {})
        self.assertEqual(self.hidden(MEASURES, ("payroll", "", 900)), {})

    def whole(self, **parts):
        """A town with a total: how many get each part, and how much."""
        parts[""] = [sum(p[n] for p in parts.values()) for n in (0, 1)]
        return self.hidden(MEASURES, *(r for part, (n, pay) in parts.items() for r in (("employees", part, n), ("payroll", part, pay))))

    def test_others_go_only_when_the_total_would_tell(self):
        self.assertEqual(self.hidden(MEASURES, *(r for part, (n, pay) in TOWNS["id/crouch"].items() for r in (("employees", part, n), ("payroll", part, pay)))), {"Police": True, "Parks": False})
        self.assertEqual(self.hidden(MEASURES, ("employees", "Police", 1), ("payroll", "Police", 4100), ("employees", "Roads", 3), ("payroll", "Roads", 9000)), {"Police": True}, "Nobody shows a total.")

    def test_what_goes_is_large_enough_to_hide_it(self):
        """$769 for travel beside a salary of $82,936 would hide nothing."""
        self.assertEqual(self.whole(Roads=(1, 80_000), Travel=(3, 700), Parks=(4, 60_000), Fire=(9, 90_000)), {"Roads": True, "Parks": False})
        self.assertEqual(self.whole(Roads=(1, 80_000), Travel=(3, 700), Parks=(4, 30_000)), {"Roads": True, "Parks": False, "Travel": False})
        self.assertEqual(self.whole(Roads=(1, 80_000), Clerk=(1, 500), Parks=(4, 50_000), Fire=(9, 90_000)), {"Roads": True, "Clerk": True, "Parks": False}, "Two are gone, and one of them is nearly nothing.")

    def test_the_police_go_last(self):
        self.assertEqual(self.whole(Roads=(1, 4_000), Police=(2, 6_000), Parks=(9, 20_000)), {"Roads": True, "Parks": False})
        self.assertEqual(self.whole(Roads=(1, 4_000), Police=(2, 6_000)), {"Roads": True, "Police": False})


class TheRealTable(unittest.TestCase):
    def test_no_pay_stands_beside_a_count_of_one(self):
        """62,424 did, on December 25, 2026."""
        folder = source.PLACES / JOBS
        meta = source.read(folder, figures=False).meta
        if not source.cache_path(meta["files"]).is_file():
            self.skipTest("The large table isn't on this computer.")
        for state in ("wy", "ri", "de"):
            count, pay = {}, {}
            for r in source.public(folder, source.parse(source.cached_state(folder, meta["files"], state), "table")):
                {"employees": count, "payroll": pay}.get(r["measure"], {})[r["place"], r["category"], r["period"]] = float(r["value"])
            self.assertEqual([at for at, amount in pay.items() if amount and count[at] <= 1], [])
            self.assertTrue([at for at, people in count.items() if people == 1], "The count stays.")


class WhatSomebodySendsIn(Case):
    def record(self, staff, **measure):
        meta = {**self.meta, "records": ["spending", "services"], "measures": {
            "wages": {"record": "spending", "label": "Wages and salaries", "unit": "usd", "basis": "filed_actual", "definition": "Pay before deductions.", "topic": "general", **measure},
            "staff": {"record": "services", "label": "Employees", "unit": "people", "basis": "count", "definition": "Everybody on the payroll.", "topic": "general"}}}
        rows = [["id/boise", m, part, "fiscal_year", "FY2027", str(v), "final", "", "book"] for part, people, pay in staff for m, v in (("staff", people), ("wages", pay)) if v is not None]
        return [f for f in self.check("id/boise/spending", **{"source.json": meta, "figures.csv": [source.FIGURE_FIELDS, *rows]}).fixes if f.rule.startswith("pay")]

    def test_the_pay_of_one_employee_stops_it_without_saying_the_amount(self):
        found = self.record([("Police", 1, 61234), ("Roads", 5, 250000)], paid_to="staff")
        self.assertEqual([f.rule for f in found], ["pay-of-one"])
        self.assertIn("this pay is what one person earns", found[0].says)
        self.assertNotIn("61", found[0].says + found[0].do)
        self.assertEqual(self.record([("Police", 1, None), ("Roads", 5, 250000)], paid_to="staff"), [])

    def test_a_whole_beside_the_other_parts_gives_it_away(self):
        found = self.record([("Police", 1, 61234), ("Roads", 5, 250000), ("Parks", 2, 90000), ("", 8, 401234)], paid_to="staff")
        self.assertEqual(["Parks" in f.says for f in found], [False, True])

    def test_pay_has_to_say_who_gets_it(self):
        found = self.record([("Police", 4, 250000)])
        self.assertIn("nothing says how many they are", found[0].says)
        self.assertEqual(self.record([("Police", 4, 250000)], paid_to="Page 3 of the report counts them."), [])
        self.assertIn("there is no such measure here", self.record([("Police", 1, 61234)], paid_to="staff + helpers")[0].says)


class TheLiveFeed(Case):
    def test_a_hidden_number_is_not_said_there(self):
        at = source.ROOT / ".github" / "ci"
        with mock.patch.object(sys, "path", [str(at), *sys.path]):
            spec = importlib.util.spec_from_file_location("live_feed", at / "live.py")
            live = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(live)
        line = lambda was: ["id/boise", "approved", "Police", "fiscal_year", "FY2027", was, "", "book", "page 2", "One employee.", "2026-12-24"]
        kind = [["id", "approved", "", "fiscal_year", "", "hidden", "", "", "", "One employee.", "2026-12-24", "88732"], [*line("7000"), "310"]]
        folder = self.write(**{"corrections.csv": [source.CORRECTIONS, [*line("hidden"), ""], [*line("7000"), ""], *kind]})
        said = [f["what"] for f in live.fixed([folder], datetime(2026, 12, 25, tzinfo=timezone.utc))]
        self.assertEqual(sorted(said), ["310 numbers like this one were wrong. We had $7,000. It is nothing.", "We had $7,000. It is nothing.", "We took 88,732 numbers out.", "We took a number out that may be the pay of one person."])


if __name__ == "__main__":
    unittest.main()
