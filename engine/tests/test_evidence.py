from unittest.mock import patch

from engine import check, evidence, report
from engine.tests.sample import PAGE, HAS_PDF, Case, pdf
import unittest
from types import SimpleNamespace


class Spots(Case):
    @unittest.skipUnless(HAS_PDF, "needs pdftotext")
    def test_answers_and_printed_values_link_only_to_opened_documents(self):
        self.publish(pdf(["Adopted budget", PAGE]))
        self.proof["examples"] = [dict(ask="How much for police?", measure="approved", period="FY2026", category="Police", answer="101433245"),
                                  dict(ask="What about 2027?", measure="approved", period="FY2027", category="Police", answer="105117980"),
                                  dict(ask="And 2028?", measure="approved", period="FY2028", category="Police")]
        checked = self.online()
        self.passes(checked)
        visible = report.text(report.data(checked, self.evidence)).partition("<details>")[0]
        self.assertIn("$101,433,245", visible)
        self.assertIn("printed", visible)
        self.assertIn("No answer in this record.", visible)
        self.assertIn("#page=2", visible)
        self.assertIn("without an exact spot", visible)
        self.assertNotIn("](", report.text(report.data(checked, None)))

    def test_only_new_samples_and_a_link_for_the_sum_of_several_parts(self):
        self.proof["examples"] = [dict(ask="In all?", measure="approved", period="FY2027", answer="98204971"),
                                  dict(ask="For police?", measure="approved", period="FY2026", category="Police", answer="101433245"),
                                  dict(ask="And 2028?", measure="approved", period="FY2028")]
        result = self.check()
        self.passes(result)
        before = {k: v for k, v in result.values.items() if k[-1] == "FY2026"}
        seen = dict(opened_docs={"book": "pdf"}, opened=1, compared=7, replayed=0, numbers={"all": 0},
                    lines=dict.fromkeys(range(len(result.wants)), "opened"))
        with patch.object(check, "published", return_value=before):
            data = report.for_workflow(report.data(result, seen))
        self.assertTrue(data["samples"])
        self.assertEqual(data["examples"][0][-1], "#page=2")
        self.assertTrue(all("Boise, FY2027" in r["measure"] for r in data["samples"]))
        self.assertEqual([t["period"] for t in data["totals"]], ["FY2027"])
        self.assertNotIn("FY2026", str(data["spots"]))

    def test_one_download_with_original_cells_beside_our_amounts(self):
        r = self.check()
        for i, w in enumerate(r.wants):
            w.spot = {"sheet": "Libraries", "cell": f"B{i + 1}"}
        seen = dict(opened_docs={"book": "xlsx"}, lines=dict.fromkeys(range(len(r.wants)), "opened"))
        _, spots = evidence.summary(r, seen)
        self.assertEqual(sum(bool(row[1]) for row in spots), 1)
        text = " ".join(row[0] for row in spots)
        self.assertIn("$105,117,980 (printed 105,117,980)", text)
        self.assertIn("sheet Libraries, cell B3", text)
        self.assertIn("sheet Libraries, cell B4", text)

    def test_an_opened_roster_can_link_to_each_whole_profile(self):
        path = self.home / "council.html"
        path.write_text('<a href="#tab-1"><span>Mayor Ann Lee</span></a><div id="tab-1">Term</div>'
                        '<a href="#nowhere">Sam Jones</a><a href="https://elsewhere.gov">Sam Jones</a>')
        rows = [dict(id="a", text="Ann Lee"), dict(id="b", text="Sam Jones")]
        self.assertEqual(evidence.profiles(path, rows), {"a": "#tab-1"})

    def test_the_local_report_names_every_figure_without_a_spot(self):
        s = SimpleNamespace(entries=[], proof={})
        values = [(f"id/town-{i}", "receipts", "Total", "calendar_year", "2026") for i in range(80)]
        result = SimpleNamespace(source=s, wants=[], answers=[], values=values, figures=len(values))
        _, spots = evidence.summary(result, {})
        text = " ".join(row[0] for row in spots)
        self.assertIn("80 without an exact spot", text)
        for place, *_ in values:
            self.assertIn(place + " receipts Total 2026", text)

    def test_a_roster_link_for_each_name_seat_and_term(self):
        rows = [dict(id=str(i), doc="members", title=f"City Council, Position {i}", text=name, record="officials",
                     date="2024-01-01", until="2027-12-31", where="Term") for i, name in enumerate(("Ann Lee", "Dana Fox"), 1)]
        s = SimpleNamespace(entries=rows, proof={"examples": [{"entry": "1"}]})
        r = SimpleNamespace(source=s, wants=[], answers=["Position 1? Ann Lee"], values={}, figures=0)
        answers, spots = evidence.summary(r, {"opened_docs": {"members": "html"}})
        self.assertEqual([row[3] for row in answers + spots if row[3]], ["#:~:text=Ann%20Lee", "#:~:text=Dana%20Fox"])
        self.assertEqual(spots[1][0], "Position 2, Dana Fox, January 2024 to December 2027")

    def test_a_table_cell_a_heading_and_a_bad_link(self):
        self.assertEqual(evidence.spot("a", dict(sheet="FY 2026", cell="A2"), {"a": "xlsx"}), ("sheet FY 2026, cell A2", ""))
        self.assertEqual(evidence.spot("a", {}, {"a": "html"}, "Jane Doe")[1], "#:~:text=Jane%20Doe")
        self.assertFalse(evidence.address('https://a.gov/x"><img', "#page=2"))
        self.assertFalse(evidence.address("https://a.gov/x", "#a](file)"))
