import hashlib
import tempfile
import unittest
from datetime import date
from pathlib import Path

from engine import renew, rowread
from engine.tests.sample import Case, xlsx

MEASURES = {"rate": {"record": "taxes", "label": "Sales tax in total", "unit": "percent"}, "spent": {"record": "spending", "label": "Money spent", "unit": "usd"},
            "score": {"record": "results", "label": "Graduation", "unit": "percent"}, "pupils": {"record": "services", "label": "Students", "unit": "count"}}


def rows(measure, period, values, category=""):
    return [{"place": f"id/town-{n}", "measure": measure, "category": category, "period_type": "calendar_year", "period": period, "value": str(v)} for n, v in enumerate(values) if v is not None]


class Periods(unittest.TestCase):
    def test_the_next_one(self):
        for now, then in (("2025", "2026"), ("FY2025", "FY2026"), ("2024-25", "2025-26"), ("1999-00", "2000-01"), ("2026-Q3", "2026-Q4"), ("2026-Q4", "2027-Q1")):
            self.assertEqual((renew.step(now), renew.step(then, -1)), (then, now))
        self.assertIsNone(renew.parts("2024-30"))
        self.assertIsNone(renew.parts("latest"))

    def test_how_publishers_write_the_next_period(self):
        """All of these are real: the last file's name, its period, and the next file's name."""
        for old, period, new in (("SalesTaxRates10-1-26.xlsx", "2026-Q4", "SalesTaxRates1-1-27.xlsx"), ("pub17001026.xlsx", "2026-Q4", "pub17000127.xlsx"), ("acgr25.txt", "2024-25", "acgr26.txt"),
                                 ("LSU_Q426_Excel.xlsx", "2026-Q4", "LSU_Q127_Excel.xlsx"), ("october2026.xlsx", "2026-Q4", "january2027.xlsx"), ("cmreb2023.xlsx", "2023", "cmreb2024.xlsx"),
                                 ("ufb/2526/download/approp26.csv", "2025-26", "ufb/2627/download/approp27.csv"), ("Revenues%20and%20Expenditures%202023-2024.xlsx", "2023-24", "Revenues%20and%20Expenditures%202024-2025.xlsx"),
                                 ("2026 Overall Score", "2025-26", "2027 Overall Score"), ("SY24-25", "2024-25", "SY25-26")):
            self.assertIn(new, renew.moved(old, period), old)
        self.assertEqual(renew.moved("Total Tax Rate", "2026-Q4"), [])
        # A year further back is a part of the story.
        self.assertIn("Census 2010 for 2026", renew.moved("Census 2010 for 2025", "2025"))


class Years(unittest.TestCase):
    def told(self, before, after, usual=None):
        return renew.compare(before, after, MEASURES, after[-1]["period"], usual).trips

    def test_a_quiet_year_goes_through(self):
        before, after = rows("spent", "FY2025", [2_000_000 + 9_000 * n for n in range(60)]), rows("spent", "FY2026", [2_100_000 + 9_300 * n for n in range(60)])
        self.assertEqual(self.told(before, before + after), [])
        self.assertEqual(self.told(rows("rate", "2025", [6.0] * 20), rows("rate", "2025", [6.0] * 20) + rows("rate", "2026", [6.5] + [6.0] * 19)), [])

    def test_what_stops_one(self):
        towns = [2_000_000 + 9_000 * n for n in range(60)]
        next_year = [int(v * 1.05) for v in towns]
        old = rows("spent", "FY2025", towns)
        for says, made in (("published numbers would change", rows("spent", "FY2025", [1, *towns[1:]]) + rows("spent", "FY2026", next_year)),
                           ("made nothing", old), ("fewer places", old + rows("spent", "FY2026", next_year[:50])), ("every number is the same", old + rows("spent", "FY2026", towns)),
                           ("the middle place moved", old + rows("spent", "FY2026", [v * 2 for v in towns])), ("went from 2000000 to 2100000000", old + rows("spent", "FY2026", [2_100_000_000, *next_year[1:]])),
                           ("2 numbers would be added to years that are published", rows("spent", "FY2025", [*towns, 5_000_000, 6_000_000]) + rows("spent", "FY2026", next_year)),
                           ("no year before it to compare", old + rows("spent", "FY2026", next_year) + rows("score", "FY2026", [80, 90])), ("20 lines of FY2026 weren't there", old + rows("spent", "FY2026", [*next_year, *towns[:20]])),
                           ("no place had a 0", old + rows("spent", "FY2026", [0, *next_year[1:]])), ("5 places moved further than usual", old + rows("spent", "FY2026", [v * 5 for v in next_year[:5]] + next_year[5:]))):
            with self.subTest(says=says):
                self.assertIn(says, " ".join(self.told(old, made)))

    def test_a_rate_a_hundred_times_too_high(self):
        """Missouri wrote 0.08891 one quarter and 8.8910% the next."""
        old = rows("rate", "2026-Q4", [0.08] * 100)
        self.assertIn("went from 0.08 to 8", " ".join(self.told(old, old + rows("rate", "2027-Q1", [8, *[0.08] * 98, 0.081]))))

    def test_a_record_that_always_jumps_may_jump(self):
        years = {y: [100_000_000 * (30 if n % 20 == y % 20 else 1) + y * 1000 for n in range(100)] for y in range(2020, 2026)}
        before = [r for y in range(2020, 2025) for r in rows("spent", str(y), years[y])]
        usual = renew.jumps(before, MEASURES)
        self.assertEqual(usual["spent"], (10, 10))
        after = before + rows("spent", "2025", years[2025])
        self.assertTrue(self.told(before, after))
        self.assertEqual(self.told(before, after, usual), [])

    def test_percent_points(self):
        old = rows("score", "2024-25", [80 + n % 9 for n in range(40)])
        self.assertEqual(self.told(old, old + rows("score", "2025-26", [81 + n % 9 for n in range(40)])), [])
        self.assertIn("the middle place moved", " ".join(self.told(old, old + rows("score", "2025-26", [70 + n % 9 for n in range(40)]))))

    def test_what_the_program_left_open_is_said_again(self):
        old = rows("rate", "2025", [6.0, 6.1, 6.2])
        said = {"measures": MEASURES}
        found = renew.told(renew.Record(old, said, {}, []), renew.Record(old + rows("rate", "2026", [6.0, 6.2, 6.2]), said, {"renewed": {"on": "2026-12-25", "open": ["9 names of last time aren't in the new file: 1, 2, ….", *["x"] * 9]}}, []))
        self.assertEqual((found.trips[0][:7], len(found.trips)), ("9 names", 4))
        self.assertEqual(renew.unsettled(["1"], ["2", "3"], [], 500), [])
        self.assertEqual(len(renew.unsettled(["1"] * 11, ["2"] * 16, ["Statewide Total"], 500)), 3)


class NextFile(Case):
    """From last year's proof and this year's file to a proof for both."""

    PAGE, OLD, NEW = "https://tax.idaho.gov/rates", "https://tax.idaho.gov/files/rates-2025.xlsx", "https://tax.idaho.gov/files/rates-2026.xlsx"

    def setUp(self):
        super().setUp()
        self.into = Path(tempfile.mkdtemp(dir=self.home))
        self.old = {"Rates 2025": [["Rates of the cities"], ["City", "Name", "Rate 2025"], *[[f"{n:02}", f"Town {n}", 6 + n / 10] for n in range(20)], ["", "Statewide Total", 158]]}
        self.sample = {"documents": [{"id": "rates-2025", "url": self.OLD, "sha256": "a" * 64}], "totals": [{"says": "Statewide Total", "doc": "rates-2025", "sheet": "Rates 2025", "cell": "C23", "as_printed": "158", "adds_up": {"measure": "total", "period": "2025"}}],
                       "replay": [{"doc": "rates-2025", "sheet": "Rates 2025", "header_row": 2, "id_column": "City", "period": "2025", "columns": {"total": "Rate 2025"}, "places": {f"{n:02}": f"id/town-{n}" for n in range(20)}}]}
        self.web[self.OLD] = xlsx(self.old)

    def new(self, sheets):
        self.web[self.NEW] = xlsx(sheets)
        self.web[self.PAGE] = b'<html><a href="/files/rates-2025.xlsx">2025 rates</a> <a href="/files/rates-2026.xlsx">2026 rates</a></html>'
        found = renew.find(self.home, self.sample, {"url": self.PAGE}, self.into)
        proof, period, renamed, notes = renew.advance(self.sample, found, self.into)
        old = renew._get(self.OLD, self.into, "")
        lost = renew.cells(proof, {"rates-2025": old.path}, found, renamed, {"rates-2025": "2025"}, 1)
        return found, proof, period, notes, lost

    def test_a_year_later(self):
        # Its name moved, a line was added above the names, and there is one town more.
        found, proof, period, notes, lost = self.new({"Rates 2026": [["Rates of the cities"], ["From January"], ["City", "Name", "Rate 2026"], *[[f"{n:02}", f"Town {n}", 6.5 + n / 10] for n in range(21)], ["", "Statewide Total", 169]]})
        self.assertEqual((found["rates-2025"].url, found["rates-2025"].how), (self.NEW, "a link with the same name and the next year"))
        self.assertEqual((period, lost), ("2026", []))
        self.assertIn("The column names stand in row 3 now, and were in row 2.", notes)
        block = proof["replay"][1]
        self.assertEqual((block["doc"], block["sheet"], block["header_row"], block["columns"], block["period"]), ("rates-2026", "Rates 2026", 3, {"total": "Rate 2026"}, "2026"))
        self.assertEqual([d["id"] for d in proof["documents"]], ["rates-2026", "rates-2025"])
        self.assertEqual({k: proof["totals"][1][k] for k in ("doc", "sheet", "cell", "as_printed")}, {"doc": "rates-2026", "sheet": "Rates 2026", "cell": "C25", "as_printed": "169"})
        self.assertEqual(proof["totals"][1]["adds_up"]["period"], "2026")
        self.assertEqual(self.sample["replay"][0]["period"], "2025")              # What we had stays as it was.

    def test_a_total_whose_words_stand_there_twice(self):
        """Pennsylvania writes "Statewide Total" in the row of the names as well."""
        sheet = lambda year, rate, total: {f"Rates {year}": [["Rates of the cities"], ["City", "Name", f"Rate {year}"], ["", "Statewide Total", "Percent"], ["", "Statewide Total", total], *[[f"{n:02}", f"Town {n}", rate] for n in range(20)]]}
        self.web[self.OLD] = xlsx(sheet(2025, 6.4, 128))
        self.sample["totals"][0].update(cell="C4", as_printed="128")
        _, proof, _, _, lost = self.new(sheet(2026, 6.5, 130))
        self.assertEqual((proof["totals"][1]["cell"], proof["totals"][1]["as_printed"], lost), ("C4", "130", []))

    def test_another_shape_stops_it(self):
        for change, says in ((["City", "Name", "Percent"], 'no column for "Rate 2025"'), (["Code", "Name", "Rate 2026"], 'no column for "City"')):
            with self.assertRaises(renew.Stopped) as stopped:
                self.new({"Rates 2026": [["Rates of the cities"], change, *[[f"{n:02}", f"Town {n}", 6.5] for n in range(20)]]})
            self.assertEqual(stopped.exception.why, "shape")
            self.assertIn(says, str(stopped.exception))

    def test_what_its_author_did_by_hand_stops_it(self):
        self.sample["replay"][0]["rate_varies_in"] = ["id/town-3"]
        with self.assertRaises(renew.Stopped) as stopped:
            self.new({"Rates 2026": [["x"], ["City", "Name", "Rate 2026"], *[[f"{n:02}", f"Town {n}", 6.5] for n in range(20)]]})
        self.assertIn("rate_varies_in", str(stopped.exception))

    def test_nothing_new(self):
        self.web[self.PAGE] = b'<html><a href="/files/rates-2025.xlsx">2025 rates</a></html>'
        self.sample["documents"][0]["sha256"] = hashlib.sha256(self.web[self.OLD]).hexdigest()
        with self.assertRaises(renew.Stopped) as stopped:
            renew.find(self.home, self.sample, {"url": self.PAGE}, self.into)
        self.assertEqual(stopped.exception.why, "nothing")
        # A page that says "not found" in a friendly way isn't a file, and an address that isn't one of the web's is never opened.
        self.web[self.NEW] = b"<html>We couldn't find that page</html>" * 40
        self.web[self.PAGE] = b'<html><a href="http://10.0.0.1/rates-2026.xlsx">2026 rates</a></html>'
        with self.assertRaises(renew.Stopped):
            renew.find(self.home, self.sample, {"url": self.PAGE}, self.into)

    def test_another_table_with_nearly_the_same_name(self):
        """New Mexico puts the five-year rates beside the four-year ones, and the two names differ in one word."""
        doc = {"url": "https://web.ped.nm.gov/2026/02/Four_Yearcohort2025_SY25-26_version5.2.27.26.xlsx"}
        find = lambda *names_: [url.rpartition("/")[2] for url, _ in renew.on_page(doc, "2024-25", [(f"https://web.ped.nm.gov/2027/02/{n}", "") for n in names_], set())]
        self.assertEqual(find("Five_Yearcohort2025_SY26-27_version5.2.27.26.xlsx"), [])
        self.assertEqual(find("Five_Yearcohort2026_SY26-27_version5.2.27.26.xlsx", "Four_Yearcohort2026_SY26-27_version5.1.3.27.xlsx"), ["Four_Yearcohort2026_SY26-27_version5.1.3.27.xlsx"])

    def test_an_address_that_asks_for_some_years_asks_for_one_more(self):
        for old, new in (("https://a.gov/r.json?$where=year%20in%20(2024,2025)&$group=x", "https://a.gov/r.json?$where=year%20in%20(2024,2025,2026)&$group=x"),
                         ("https://a.gov/r.csv?$where=m=12%20AND%20y%20between%202013%20and%202026&$order=y", "https://a.gov/r.csv?$where=m=12%20AND%20y%20between%202013%20and%202027&$order=y"),
                         ("https://a.gov/r.csv?$where=y%3E%3D2022", "https://a.gov/r.csv?$where=y%3E%3D2022")):
            self.assertEqual(renew.longer(old), new)

    def test_a_corrected_file_at_the_old_address_is_not_the_next_one(self):
        """Illinois always has its newest rates at one address, and nothing in the file says which quarter it is."""
        block = lambda **more: {"doc": "r", "id_column": "code", "period": "2026-Q4", "columns": {"total": "rate"}, "places": {"001": "il/a"}, **more}
        new = {"r": renew.New("https://tax.gov/current.txt", Path("x"), "", renew.SAME_PLACE)}
        self.assertIn("nothing in it says which period", renew.undated({"replay": [block()]}, new)[0])
        self.assertEqual(renew.undated({"replay": [block(sheet="October 2026")]}, new), [])
        new["r"].how = "a link with the same name and the next year"
        self.assertEqual(renew.undated({"replay": [block()]}, new), [])

    def test_one_file_with_every_year(self):
        """Texas and Louisiana put each new year into the same file. The new file takes the place of the old one, and nothing in it is read twice."""
        table = lambda *years: ("District," + ",".join(f"Score {y}" for y in years) + "\n" + "".join(f"{n:03}," + ",".join(str(70 + n + y % 5) for y in years) + "\n" for n in range(40))).encode()
        self.web[self.OLD], self.web[self.NEW] = table(2024, 2025), table(2024, 2025, 2026)
        block = lambda y: {"doc": "scores", "id_column": "District", "period": str(y), "columns": {"score": f"Score {y}"}, "places": {f"{n:03}": f"id/town-{n}" for n in range(40)}}
        given = {"documents": [{"id": "scores", "url": self.OLD, "sha256": "a" * 64}], "replay": [block(2024), block(2025)]}
        proof, period, renamed, _ = renew.advance(given, {"scores": renew._get(self.NEW, self.into, "")}, self.into)
        self.assertEqual((period, renamed, [d["url"] for d in proof["documents"]], [(b["period"], b["columns"]["score"]) for b in proof["replay"]]),
                         ("2026", {"scores": "scores"}, [self.NEW], [("2024", "Score 2024"), ("2025", "Score 2025"), ("2026", "Score 2026")]))

    def test_a_single_figure_of_last_year_is_not_this_years(self):
        """California's row starts with its year. Without the same row for the next year there is nothing to compare, and last year's number isn't it."""
        table = lambda *rows_: ("Key,Crimes\n" + "\n".join(rows_) + "\n").encode()
        self.web[self.OLD], self.web[self.NEW] = table('"2025,Los Angeles,29089",102289'), table('"2025,Los Angeles,29089",102289', '"2026,Los Angeles,29500",99000')
        item = {"doc": "f", "row": "2025,Los Angeles,29089", "column": "Crimes", "as_printed": "102289", "period": "2025"}
        self.assertIsNone(renew._beside(item, None, renew._get(self.NEW, self.into, "").path, {"f": "f"}, "2025", 1))

    def read(self, **odd):
        """What is asked when next year's table is read like this one, but for what is given."""
        old, was = rows("rate", "2025", [6.0, 6.1, 6.2]), {"measures": MEASURES, "covers": "Rates, 2024 to 2025.", "title": "Rates"}
        block = lambda year: {"doc": f"r{year}", "period": year, "sheet": f"Rates {year}", "id_column": "ID", "columns": {"rate": f"FY{year[2:]} rate"}, "where": {"Year": year, "Kind": "Total"}, "places": {"1": "id/town-0"}}
        now = {**was, "covers": "Rates, 2024 to 2026.", **{k: odd.pop(k) for k in ("covers", "title") if k in odd}}
        return renew.told(renew.Record(old, was, {"replay": [block("2025")]}, []), renew.Record(old + rows("rate", "2026", [6.0, 6.2, 6.2]), now, {"replay": odd.get("replay") or [block("2025"), {**block("2026"), **odd}]}, [])).trips

    def test_only_numbers_and_years_may_be_new(self):
        self.assertEqual(self.read(), [])
        self.assertEqual(self.read(covers="Rates, 2024 to 2025."), [])
        self.assertEqual(self.read(covers="Rates, 2024 to 2025. 2026 was added later."), ['The words of "covers" changed, and more than their year.'])
        self.assertEqual(self.read(title="The best rates"), ['The words of "title" changed, and more than their year.'])

    def test_the_new_table_has_to_be_read_the_same_way(self):
        """Another column, line, unit or place makes another number, and nothing else would show it."""
        self.assertEqual(self.read(header_row=4, sheet="rates  2026"), [])
        for odd, says in (({"sheet": "Summary"}, "The sheet of the table for 2026 is not"), ({"columns": {"rate": "Levy 2026"}}, "The columns of the table for 2026 are not"), ({"columns": {"rate": "FY25 rate"}}, "The columns"),
                          ({"id_column": "Other ID"}, "The column with the places"), ({"where": {"Year": "2026", "Kind": "Food"}}, "The lines it takes"), ({"times": 1000}, "The size of the numbers"), ({"category_column": "Fund"}, "The column with the parts"),
                          ({"adds": ["A"]}, "The lines it adds up"), ({"fixed": True}, "The layout"), ({"places": {"1": "id/town-1"}}, "The places"), ({"something": 1}, "The something")):
            with self.subTest(odd):
                found = self.read(**odd)
                self.assertEqual(len(found), 1, found)
                self.assertIn(says, found[0])

    def test_the_tables_of_older_years_stay_as_they_are(self):
        old = {"doc": "r", "period": "2025", "id_column": "ID", "columns": {"rate": "FY25 rate"}}
        new = {**old, "doc": "r2026", "period": "2026", "columns": {"rate": "FY26 rate"}}
        self.assertEqual(renew.reread({"replay": [old]}, {"replay": [old, new]}), [])
        self.assertIn("The columns of the table for 2025", renew.reread({"replay": [old]}, {"replay": [{**old, "columns": {"rate": "FY26 rate"}}, new]})[0])
        self.assertEqual(renew.reread({"replay": [old]}, {"replay": [new]}), ["No table is read for 2025 any more."])
        self.assertEqual(renew.reread({"replay": [old]}, {"replay": [old, {**new, "period": "2027"}]}), ["A table for 2027 is read, and none was read this way before."])
        rolling = {"doc": "all", "period_column": "Year", "id_column": "ID", "columns": {"rate": "Rate"}}
        self.assertEqual(renew.reread({"replay": [rolling]}, {"replay": [rolling]}), [])
        self.assertIn("The columns of the table for every year", renew.reread({"replay": [rolling]}, {"replay": [{**rolling, "columns": {"rate": "Food"}}]})[0])

    def test_everything_is_asked_about(self):
        found = renew.Compared(trips=[f"trip {n}" for n in range(12)] + ["old words"], stale=["old words"])
        asked = rowread.questions(found)
        self.assertEqual((len(asked), asked[-1]), (13, ("open 13", "old words Is that still true?")))
        self.assertIn("what the publisher's file says", asked[0][1])

    def test_the_words_of_the_record(self):
        meta = {"covers": "Sales tax in 14 cities, 2020 to 2025.", "next": "2026-12-01", "retrieved": "2026-01-02", "title": "Rates in 2025"}
        made = renew.words(meta, "2025", "2026", date(2026, 12, 25))
        self.assertEqual(made, {"covers": "Sales tax in 14 cities, 2020 to 2026.", "next": "2027-12-01", "retrieved": "2026-12-25", "title": "Rates in 2025"})
        self.assertEqual(renew.words({**meta, "covers": "Rates from January."}, "2026-Q4", "2027-Q1", date(2026, 12, 25))["next"], "2027-03-01")


if __name__ == "__main__":
    unittest.main()
