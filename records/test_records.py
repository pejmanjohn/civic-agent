import json
import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
KINDS = set("country state county city town school district tribe".split())
DOCUMENTS = {
    "officials": "officeholders ethics",
    "meetings": "agendas",
    "laws": "council-minutes legislation fiscal-notes rules",
    "elections": "results-at-polls ballot-measures campaigns voting",
    "budget": "adopted-budget forecast building-plan",
    "spending": "annual-filing audited-accounts pay grants",
    "taxes": "debt pensions tax-rates fees",
    "payments": "checkbook contracts",
    "services": "enrollment roads transit permits parks requests public-records",
    "results": "graduation crime response water homelessness health",
    "audits": "findings investigations",
    "lawsuits": "settlements courts",
    "about": "housing population",
}
JARGON = re.compile(r"[—–]|\b(?:GAAP|ACFR|CIP|OPEB|KPI|NIBRS|imputation|encumbrances?|"
                    r"jurisdictions?|pursuant|appropriations?|disbursements?|ad valorem|"
                    r"denominator|utilize|stakeholders?|prices)\b", re.I)


def load(name):
    return json.loads((ROOT / (name + ".json")).read_text(encoding="utf8"))


class Records(unittest.TestCase):
    def test_questions_and_kinds(self):
        questions = load("questions")
        self.assertEqual([q["question"] for q in questions],
                         ["Who decided?", "What did it cost?", "What came of it?"])
        self.assertEqual([k for q in questions for k in q["records"]], list(DOCUMENTS)[:-1])
        self.assertEqual({p.stem for p in ROOT.glob("*.json")}, set(DOCUMENTS) | {"questions", "topics", "first"})
        for q in questions:
            self.assertEqual(len(q["records"]), 4)
            for k in q["records"]:
                self.assertEqual(load(k)["tab"], q["id"])
        self.assertEqual(load("about")["tab"], "about")
        for kind in KINDS:
            applies = [k for k in list(DOCUMENTS)[:-1] if kind in load(k)["who_has_it"]]
            if kind == "district":
                self.assertEqual(applies, ["officials", "meetings", "spending", "taxes", "services", "audits"])
            else:
                self.assertEqual(applies, list(DOCUMENTS)[:-1])
            self.assertEqual(applies[:2], ["officials", "meetings"])
            self.assertIn("spending" if kind == "district" else "budget", applies[:5])

    def test_what_to_look_for_first(self):
        first = load("first")
        self.assertEqual(set(first["kinds"]), KINDS - {"country"})
        groups = [*first["kinds"].items(), *(("school" if k == "Colleges" else "district", v) for k, v in first["does"].items())]
        for kind, items in groups:
            for x in items:
                r = load(x["record"])
                self.assertIn(kind, r["who_has_it"], x["asks"])
                if "document" in x:
                    self.assertIn(x["document"], DOCUMENTS[x["record"]].split())
                self.assertRegex(x["asks"], r"^[^?\n]+\?$")
                self.assertNotRegex(x["asks"] + x["look"], JARGON)
                self.assertLessEqual(len(x["look"]), 180)

    def test_plain_questions_and_documents(self):
        seen = []
        for i, (key, items) in enumerate(DOCUMENTS.items(), 1):
            r = load(key)
            self.assertEqual((r["id"], r["order"]), (key, i))
            self.assertIn(r["shape"], {"figures", "entries", "both"})
            self.assertIsInstance(r["needs_care"], bool)
            self.assertTrue(r["usually"].strip())
            if key != "about":
                self.assertRegex(r["line"], r"^[A-Z].{20,130}\.$")
                self.assertNotRegex(r["line"], JARGON)
                self.assertRegex(r["ask"], r"^[a-z][a-z ]{4,20}$", "goes in the line people paste: Help me add council votes for Boise")
            self.assertEqual(len(set(r["opens"])), 3)
            for q in r["opens"]:
                self.assertIn("{place}", q)
                self.assertRegex(q.format(place="Boise"), r"^[^?\n]+\?$")
            self.assertCountEqual([x["id"] for x in r["look_for"]], items.split())
            seen.extend(items.split())
            for x in [r, *r["look_for"]]:
                self.assertTrue(set(x["who_has_it"]) and set(x["who_has_it"]) <= set(r["who_has_it"]) <= KINDS)
                self.assertTrue(1 <= len(x["name"].split()) <= 5)
                self.assertRegex(x["question"], r"^[^?\n]+\?$")
                for field in ("where_to_look", "misleads"):
                    self.assertTrue(x[field].strip() and len(x[field]) <= 200)
            self.assertNotRegex(json.dumps(r, ensure_ascii=False), JARGON)
        self.assertEqual(len(seen), 43)
        self.assertEqual(len(set(seen)), 43)

    def test_comparisons(self):
        topics = load("topics")
        self.assertEqual(len(topics), len(set(topics)))
        for key in DOCUMENTS:
            for name, m in load(key)["measures"].items():
                self.assertEqual(name, m["id"])
                self.assertRegex(name, r"^[a-z][a-z0-9_]*$")
                self.assertTrue(m["label"].strip())
                self.assertRegex(m["definition"], r"^[^\n]{1,200}$")
                self.assertIn(m["topic"], topics)
                self.assertIn(m["unit"], "usd people students fte percent offenses count".split())
                self.assertIn(m["basis"], "count context enacted_budget filed_actual payment forecast levy".split())
        total = load("spending")["measures"]["total"]
        self.assertEqual(load("budget")["measures"]["total"]["basis"], "enacted_budget")
        self.assertEqual(total["basis"], "filed_actual")
        self.assertCountEqual(total["categories"], total["category_topics"].keys())
        self.assertEqual(total["category_topics"]["Police"], "safety")
        self.assertTrue(set(total["category_topics"].values()) <= set(topics))
        self.assertIn("fall enrollment", load("spending")["measures"]["per_student"]["definition"])


if __name__ == "__main__":
    unittest.main()
