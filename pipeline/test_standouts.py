"""Run python3 -B pipeline/test_standouts.py after building the public money DB."""
from __future__ import annotations

import hashlib
import json
import os
import random
import re
import sqlite3
import subprocess
import sys
import unittest
from collections import Counter
from pathlib import Path
from statistics import median

if __package__:
    from .answers import CHARTS, DB, UNITS
    from .standouts import OUT, build_standouts
else:
    from answers import CHARTS, DB, UNITS
    from standouts import OUT, build_standouts


def export(seed):
    subprocess.run([sys.executable, "-B", str(Path(__file__).with_name("standouts.py"))],
                   env={**os.environ, "PYTHONHASHSEED": str(seed)}, check=True)
    return {p: hashlib.sha256(p.read_bytes()).digest() for p in OUT.glob("*/*.json")}


class StandoutTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
        cls.addClassCleanup(cls.db.close)
        cls.gov = {g: (name, kind, detail) for g, name, kind, detail in cls.db.execute("""
            SELECT id,name,kind,detail FROM governments WHERE kind IN ('school','city','county')
        """)}
        cls.first = export(17)
        cls.second = export(317)
        cls.pages = {}
        for g, (_, kind, _) in cls.gov.items():
            slug = g.split(":")[-1] + ("-county" if kind == "county" else "")
            cls.pages[g] = json.loads((OUT / kind / (slug + ".json")).read_bytes())
        cls.stories = [(g, s) for g, p in sorted(cls.pages.items()) for s in p]

    def test_repeat_and_export_contract(self):
        self.assertEqual(self.first, self.second)
        self.assertEqual(len(self.first), 648)
        self.assertEqual(self.pages, build_standouts(self.db))
        self.assertEqual(Counter(k for _, k, _ in self.gov.values()), dict(city=281, county=39, school=328))
        self.assertGreater(sum(len(p) >= 4 for p in self.pages.values()), 500)
        for gid, p in self.pages.items():
            self.assertLessEqual(len(p), 7)
            self.assertEqual(len({s["topic"] for s in p}), len(p))
            if gid not in {"city:hatton", "school:17901", "school:17915", "school:21018"}:
                self.assertTrue(p, gid)
                if any(item["type"] == "growth" for item in p):
                    self.assertEqual(p[0]["type"], "growth", gid)
                for item in p:
                    self.assertNotIn("general government", item["headline"].lower(), gid)
        self.assertEqual(self.pages["school:17915"], [])
        self.assertEqual(self.pages["school:21018"], [])

    def test_prose_charts_and_comparison_groups(self):
        sources = dict(self.db.execute("SELECT id,source_id FROM measures"))
        for g, s in self.stories:
            f, c, chart = s["figures"], s["comparison"], s["chart"]
            self.assertRegex(s["headline"], r"\d")
            self.assertNotRegex(s["headline"] + s["context"], r"—|\b(least|most|worst|best|highest|lowest)\b")
            self.assertEqual(f["status"], "final")
            self.assertTrue(1 <= len(re.findall(r"(?<!\b[A-Z])(?<!\bSt)[.!?](?: |$)", s["context"])) <= 2, s["context"])
            self.assertIn(chart["kind"], CHARTS)
            self.assertIn(chart["unit"], UNITS)
            self.assertEqual(chart["source_ids"], f["source_ids"])
            for key in f["inputs"]:
                self.assertEqual(sources[key["measure_id"]], key["source_id"])
                self.assertIn(key["source_id"], f["source_ids"])
                if key["measure_id"] == "sao_spending":
                    self.assertIn(key["category"], {"Police and sheriff", "Parks",
                                  "Courts and jail", "Streets and roads", "Planning and economic development",
                                  "Housing and community services", "Recreation, culture and education",
                                  "Health and hospitals"})
            peers = c["members"]
            self.assertEqual(len(peers), c["count"])
            self.assertEqual(len({p["id"] for p in peers}), len(peers))
            if s["type"] == "growth":
                self.assertEqual([p["id"] for p in peers], [g])
                self.assertEqual(chart["kind"], "lines")
                self.assertGreaterEqual(len(chart["series"][0]["points"]), 3)
                self.assertGreaterEqual(len(f["periods"]), 2)
                self.assertNotIn("2025-26", f["periods"])
                self.assertIn("inflation", s["context"] + s["headline"])
                continue
            self.assertGreaterEqual(len(peers), 1 if s["type"] == "twin" else 2)
            self.assertEqual(len(f["periods"][-3:]), 3)
            self.assertIn(str(len(peers)), c["name"])
            for p in peers:
                self.assertNotEqual(p["id"], g)
                self.assertEqual(self.gov[p["id"]][1:], self.gov[g][1:])
                ratio = p["size"] / f["local"]["size"]
                if ratio < .5:
                    self.assertIn(g, {"city:seattle", "county:king"})
                    self.assertIn(p["name"], s["context"])
                    self.assertIn("smaller", s["context"])
                self.assertTrue(.25 <= ratio <= 2)
                if s["type"] == "twin":
                    self.assertTrue(1/1.1 <= ratio <= 1.1)
                    self.assertTrue(.7 <= p["assessed_value"]/f["local"]["assessed_value"]/ratio <= 1/.7)
            self.assertEqual(f["comparison"], median(p["value"] for p in peers))
            self.assertNotEqual(f["comparison"], f["local"]["value"])
            if f["local"]["before"] is None:
                points = chart["series"][0]["points"]
                self.assertEqual([p["value"] for p in points if p["highlight"]], [f["local"]["value"]])
                self.assertEqual([p["value"] for p in points if not p["highlight"]], [f["comparison"]])
            else:
                self.assertEqual(chart["kind"], "lines")
                for series in chart["series"]:
                    self.assertEqual([p["label"] for p in series["points"]], f["periods"])

    def test_no_missing_flagged_or_provisional_inputs(self):
        valid = set(self.db.execute("""
            SELECT f.government_id, f.measure_id, f.category, f.period
            FROM figures f JOIN governments g ON g.id=f.government_id
            WHERE f.status='final' AND value>0 AND g.kind IN ('city','county','school')
            AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.government_id=f.government_id
                  AND n.measure_id=f.measure_id AND n.period=f.period AND n.category IN ('',f.category)
                  AND n.kind IN ('likely_error','series_break'))
        """))
        for g, s in self.stories:
            f, c = s["figures"], s["comparison"]
            years = f["periods"]
            self.assertEqual([int(y[:4]) for y in years], list(range(int(years[0][:4]), int(years[-1][:4])+1)))
            for member in {g, *(p["id"] for p in c["members"])}:
                if s["type"] != "growth":
                    self.assertIn((member, c["size_measure"], "", c["size_period"]), valid)
                    if s["type"] == "twin":
                        self.assertIn((member, "assessed_value", "", c["size_period"][:4]), valid)
                for y in years:
                    for key in f["inputs"]:
                        row = member, key["measure_id"], key["category"], y
                        self.assertTrue(row in valid, row)

    def check_sql(self, g, s):
        f, c = s["figures"], s["comparison"]
        years = f["periods"]
        a, *others = f["inputs"]
        b = others[0] if others else a
        # Join raw figures by year. No calls to the generator's data loader,
        # peer calculations, annual conversion or selection logic.
        sql = """
            SELECT n.period, n.value, d.value
            FROM figures n JOIN figures d ON n.government_id=d.government_id AND n.period=d.period
            WHERE n.government_id=? AND n.measure_id=? AND n.category=?
            AND d.measure_id=? AND d.category=? AND n.period BETWEEN ? AND ?
            AND n.status='final' AND d.status='final' ORDER BY n.period
        """
        def read(member):
            rows = self.db.execute(sql, (member, a["measure_id"], a["category"], b["measure_id"],
                                          b["category"], years[0], years[-1])).fetchall()
            self.assertEqual([r[0] for r in rows], years)
            return rows

        if s["type"] == "growth":
            actual, reference = s["chart"]["series"]
            rows = read(g)
            self.assertEqual([(p["label"], p["value"]) for p in actual["points"][:len(rows)]], [(y,n) for y,n,d in rows])
            for point in actual["points"][len(rows):]:
                self.assertEqual(point["label"], "2025-26")
                self.assertEqual(point["value"], self.db.execute("""
                    SELECT value FROM figures WHERE government_id=? AND measure_id=? AND category=?
                    AND period=? AND status='final'""", (g,a["measure_id"],a["category"],point["label"])).fetchone()[0])
            self.assertEqual(f["size"], [d for y,n,d in rows])
            self.assertEqual(len(reference["points"]), len(rows))
            for i, (y, n, d) in enumerate(rows):
                self.assertEqual(reference["points"][i]["label"], y)
                expected = rows[0][1]/rows[0][2] * d * f["cpi"][i]/f["cpi"][0]
                self.assertAlmostEqual(reference["points"][i]["value"], expected, delta=.005)
            self.assertAlmostEqual(f["difference"], rows[-1][1]-expected, delta=.005)
            self.assertAlmostEqual(f["growth_percent"], 100*(rows[-1][1]-rows[0][1])/rows[0][1])
            return
        annual = []
        for member in [f["local"], *c["members"]]:
            rows = read(member["id"])
            amounts = []
            for _, n, d in rows:
                if s["type"] == "tax_mix":
                    amounts.append(100*n/(n+d))
                elif a["measure_id"] == "sao_general_coverage":
                    amounts.append(n*365/100)
                elif not others:
                    amounts.append(n)
                elif a["measure_id"] == "school_fund_balance":
                    amounts.append(365*n/d)
                elif a["measure_id"] == "school_staff":
                    amounts.append(n*1000/d)
                elif b["measure_id"] in ("school_spending", "school_revenue", "property_tax_billed"):
                    amounts.append(100*n/d)
                else:
                    amounts.append(n/d)
            annual.append(amounts)
            recent = sorted(amounts[-3:])[1]
            self.assertAlmostEqual(member["current"], recent)
            expected = recent
            if len(years) > 3:
                start = sorted(amounts[:3])[1]
                self.assertAlmostEqual(member["before"], start)
                expected = recent - start
                if s["type"] == "enrollment":
                    expected *= 100/start
            self.assertAlmostEqual(member["value"], expected)
        if len(years) > 3:
            for i in range(len(years)):
                local, peer = s["chart"]["series"]
                self.assertAlmostEqual(local["points"][i]["value"], annual[0][i])
                self.assertAlmostEqual(peer["points"][i]["value"], median(v[i] for v in annual[1:]))

    def test_60_random_standouts_plus_every_type(self):
        sample = random.Random(20261223).sample(self.stories, 60)
        for kind in sorted({s["type"] for g,s in self.stories} - {s["type"] for g,s in sample}):
            sample.append(next((g,s) for g,s in self.stories if s["type"] == kind))
        for g, s in sample:
            with self.subTest(place=g, headline=s["headline"]):
                self.check_sql(g, s)


if __name__ == "__main__":
    unittest.main(verbosity=2)
