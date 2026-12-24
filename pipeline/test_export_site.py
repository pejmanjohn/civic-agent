"""Run on the built DB and answers with python3 pipeline/test_export_site.py."""
import csv
import gzip
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from export_site import DB, OUT, SITE, SOURCES, gazetteer_bytes, organization
from privacy import APPROVED, GIVEN, LABEL, classify, decision


def read(path):
    return json.loads((SITE / f"{path}.json").read_bytes())


def export(seed):
    subprocess.run([sys.executable, "-B", str(Path(__file__).with_name("export_site.py"))],
                   env={**os.environ, "PYTHONHASHSEED": str(seed)}, check=True)
    return {p.relative_to(SITE).as_posix(): hashlib.sha256(p.read_bytes()).digest()
            for p in SITE.rglob("*") if p.is_file()}


class SiteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
        cls.addClassCleanup(cls.db.close)
        cls.first = export(123)
        cls.second = export(456)
        cls.paths = {"/" + path.removesuffix(".json") for path in cls.second}

    def figure(self, gid, measure, year, category=""):
        row = self.db.execute("""
            SELECT value FROM figures WHERE government_id=? AND measure_id=? AND period=? AND category=?
        """, (gid, measure, year, category)).fetchone()
        return row[0] if row else None

    def test_repeatability_and_manifest(self):
        self.assertEqual(self.first.keys(), self.second.keys())
        self.assertEqual([k for k in self.first if self.first[k] != self.second[k]], [])
        manifest = read("manifest")
        self.assertEqual(manifest["build_date"], self.db.execute("SELECT MAX(retrieved_at) FROM sources").fetchone()[0])
        self.assertEqual(manifest["files"], {p: (SITE / p).stat().st_size for p in self.second})
        expected = {"places": 320, "schools": 328, "districts": 1683, "payments": 2000,
                    "answers": len(list(OUT.glob("*.json"))), "compare": 3}
        for folder, count in expected.items():
            paths = list((SITE / folder).glob("*.json"))
            self.assertEqual(len(paths), count, folder)
            if folder != "compare":
                slugs = [json.loads(p.read_bytes())["slug"] for p in paths]
                self.assertEqual(set(slugs), {p.stem for p in paths})
                self.assertEqual(len(set(slugs)), count)
                self.assertTrue(all(re.fullmatch("[a-z0-9-]+", x) for x in slugs))

    def test_government_links(self):
        targets = set()
        for path in (SITE / "places").glob("*.json"):
            p = json.loads(path.read_bytes())
            self.assertEqual(len(p["peers"]), 5)
            for collection in ("cities", "counties", "peers"):
                targets.update("/places/" + x["slug"] for x in p.get(collection, []))
            targets.update("/schools/" + x["slug"] for x in p.get("schools", []))
            for year in p["years"].values():
                for group in year.get("districts_in_this_county", []):
                    self.assertIn(group["county"], p["county"].split(", "))
                    targets.update("/districts/" + x["mcag"] for x in group["districts"])
        for path in (SITE / "schools").glob("*.json"):
            page = json.loads(path.read_bytes())
            self.assertEqual(len(page["peers"]), 5)
            targets.add("/places/" + page["county_slug"])
            targets.update("/schools/" + x["slug"] for x in page["peers"])
        for path in (SITE / "districts").glob("*.json"):
            page = json.loads(path.read_bytes())
            targets.add("/places/" + page["county_slug"])
            targets.update("/districts/" + x["mcag"] for x in page["same_type"])
        for table, count in [("cities", 281), ("counties", 39), ("schools", 328)]:
            data = read("compare/" + table)
            self.assertEqual(len(data["rows"]), count)
            folder = "/schools/" if table == "schools" else "/places/"
            targets.update(folder + row["slug"] for row in data["rows"])
            self.assertTrue(all(len(v) == len(data["columns"]) for row in data["rows"] for v in row["years"].values()))
        for group in ("cities", "counties"):
            targets.update("/places/" + r["slug"] for r in read("map")[group])
        self.assertEqual(targets - self.paths, set())

    def test_answers_and_search(self):
        ids = {s["id"] for s in read("sources")}
        self.assertTrue({i for i, in self.db.execute("SELECT id FROM sources")} <= ids)
        for a in read("answers"):
            self.assertNotIn("{", a["answer"])
            self.assertIn(a["main_figure"]["display"], a["answer"])
            path = a["slug"] + ".json"
            self.assertEqual((SITE / "answers" / path).read_bytes(), (OUT / path).read_bytes())
            page = read("answers/" + a["slug"])
            for related in page["related"]:
                self.assertIn("/answers/" + related, self.paths)
            for figure in page["figures"].values():
                self.assertIn(figure["source_id"], ids)
            for chart in page["charts"].values():
                self.assertTrue(set(chart["source_ids"]) <= ids)
                for series in chart["series"]:
                    for point in series["points"]:
                        if point["link"]:
                            self.assertIn(point["link"], self.paths)
        entries = read("search")
        self.assertEqual(sum(e["kind"] == "vendor" for e in entries), 300)
        self.assertEqual(len({e["path"] for e in entries}), len(entries))
        self.assertTrue({e["path"] for e in entries} <= self.paths)
        self.assertTrue(any(e["path"] == "/schools/17001" and "SPS" in e["aliases"] for e in entries))
        self.assertTrue(any("WSDOT" in e["aliases"] for e in entries))

    def test_places_against_sql(self):
        for name, gid in [("spokane", "city:spokane"), ("seattle", "city:seattle"), ("king-county", "county:king"),
                          ("tacoma", "city:tacoma"), ("kahlotus", "city:kahlotus")]:
            p = read("places/" + name)
            for y, row in p["years"].items():
                total = self.figure(gid, "sao_spending", y)
                pop = self.figure(gid, "population", y)
                self.assertEqual(row["population"], pop)
                self.assertEqual(row["spending"], total)
                self.assertEqual(row["revenue"], self.figure(gid, "sao_revenue", y))
                self.assertEqual(row["capital"], self.figure(gid, "sao_capital", y))
                self.assertEqual(row["debt_payments"], self.figure(gid, "sao_debt_payments", y))
                self.assertEqual(p["property_tax"][y]["levy"], self.figure(gid, "property_tax_own_levy", y))
                self.assertEqual(p["property_tax"][y]["rate"], self.figure(gid, "property_tax_own_rate", y))
                if total is not None:
                    self.assertAlmostEqual(row["per_resident"], total / pop)
                    utilities, = self.db.execute("""
                        SELECT COALESCE(SUM(value),0) FROM figures WHERE government_id=? AND period=?
                        AND measure_id='sao_spending' AND category IN ('Water','Sewer and reclaimed water',
                        'Combined utilities','Electric or gas utility','Storm drainage','Garbage and recycling',
                        'Cable and internet','Irrigation and reclamation')
                    """, (gid, y)).fetchone()
                    self.assertAlmostEqual(row["per_resident_without_utilities"], (total - utilities) / pop)
            self.assertEqual(p["years"]["2025"]["status"], "provisional")
            self.assertEqual(p["years"]["2024"]["status"], "final")
            self.assertEqual(len(p["notes"]), self.db.execute("SELECT COUNT(*) FROM notes WHERE government_id=?", (gid,)).fetchone()[0])
        spokane = read("places/spokane")
        self.assertEqual(spokane["years"]["2024"]["general_fund_days"], 55)
        self.assertEqual(spokane["years"]["2024"]["display"]["per_resident"], "$2,784")
        self.assertEqual(spokane["rank"]["rank"], 52)
        self.assertEqual(read("places/spokane-county")["kind"], "county")
        king = read("places/king-county")
        self.assertEqual(king["state_capital_budget"]["2025-27"]["amount"],
                         self.figure("county:king", "capital_county_map", "2025-27"))
        for item in king["property_tax"]["2025"]["billed_by_district"]:
            self.assertEqual(item["amount"], self.figure("county:king", "property_tax_billed", "2025", item["name"]))
        self.assertEqual({c["slug"] for c in read("places/auburn")["counties"]}, {"king-county", "pierce-county"})

    def test_missing_and_warnings(self):
        page = read("places/chelan-county")
        self.assertIsNone(page["years"]["2024"]["spending"])
        self.assertIsNone(page["rank"]["rank"])
        self.assertIn("No 2024 filing totals", page["missing"])
        self.assertEqual(read("places/hatton")["years"]["2025"]["spending"], 0)
        year = read("places/kahlotus")["years"]["2024"]
        self.assertIsNone(year["general_fund_days"])
        self.assertEqual(year["flags"]["general_fund_days"], ["likely_error"])
        row = read("places/tacoma")["years"]["2015"]
        for key in ("spending", "per_resident", "per_resident_without_utilities"):
            self.assertIn("likely_error", row["flags"][key])
        for table, kind in [("cities", "city"), ("counties", "county")]:
            data = read("compare/" + table)
            pages = {x["slug"]: x for x in data["rows"]}
            for gid, y, category, flag in self.db.execute("""
                SELECT government_id,period,category,kind FROM notes WHERE measure_id='sao_spending'
                AND government_id LIKE ? AND kind IN ('likely_error','series_break')
            """, (kind + ":%",)):
                key = gid.split(":")[1] + ("-county" if kind == "county" else "")
                field = str(data["columns"].index(category or "per_resident"))
                self.assertIn(flag, pages[key]["flags"][y][field])

    def test_peer_notes(self):
        flagged = {gid.removeprefix("city:"): text for gid, text in self.db.execute("""
            SELECT government_id,note FROM notes WHERE period='2024' AND measure_id='sao_spending'
            AND category IN ('Water','Sewer and reclaimed water') AND kind='series_break'
        """)}
        found = set()
        for path in (SITE / "places").glob("*.json"):
            for peer in json.loads(path.read_bytes())["peers"]:
                if peer["slug"] in flagged:
                    found.add(peer["slug"])
                    self.assertIn(flagged[peer["slug"]], [n["note"] for n in peer["notes"]])
                    self.assertIn("series_break", peer["flags"]["per_resident_without_utilities"])
        self.assertEqual(found, {"index", "morton"})

    def test_schools_and_special_districts(self):
        page = read("schools/17001")
        year = page["years"]["2025-26"]
        for key in ("enrollment", "spending_per_student", "revenue_per_student", "fund_balance", "staff"):
            self.assertEqual(year[key], self.figure("school:17001", "school_" + key, "2025-26"))
        self.assertAlmostEqual(year["months_covered"], 12 * year["fund_balance"] / self.figure("school:17001", "school_spending", "2025-26"))
        self.assertEqual(page["statewide"]["2025-26"]["spending_per_student"],
                         self.figure("wa", "school_spending_per_student", "2025-26"))
        self.assertEqual(page["k12_enrollment"]["2026-27"]["status"], "partial")
        self.assertNotIn("2026-27", page["years"])
        self.assertEqual(read("schools/21018")["peer_basis"], "school_enrollment_k12")
        parks = read("districts/1660")
        self.assertEqual(parks["name"], "Parks Tacoma")
        for y, row in parks["years"].items():
            for key in ("spending", "revenue"):
                self.assertEqual(row[key], self.figure("special:1660", "sao_" + key, y))
        self.assertTrue(any(x["mcag"] == "1660" for group in read("places/tacoma")["years"]["2024"]["districts_in_this_county"]
                            for x in group["districts"]))

    def test_molina_and_state(self):
        page = read("payments/molina-healthcare-of-washington")
        self.assertCountEqual(page["raw_names"], ["MOLINA HEALTHCARE OF WASHINGTON", "MOLINA HEALTHCARE OF WA INC"])
        amounts = dict(self.db.execute("""
            SELECT 'FY'||fiscal_year,ROUND(SUM(amount),2) FROM payments
            WHERE vendor IN ('MOLINA HEALTHCARE OF WASHINGTON','MOLINA HEALTHCARE OF WA INC') GROUP BY fiscal_year
        """))
        self.assertEqual({y: p["amount"] for y, p in page["years"].items() if p["amount"] is not None}, amounts)
        self.assertEqual(page["total"], round(sum(v for y, v in amounts.items() if y != "FY2027"), 2))
        self.assertEqual(page["latest_full_year_amount"], amounts["FY2026"])
        self.assertEqual(page["years"]["FY2027"]["status"], "partial")
        self.assertEqual(page["years"]["FY2027"]["data_through"], "2026-11")
        state = read("state")
        for year, row in state["payments"].items():
            self.assertEqual(row["total"], self.figure("wa", "state_payments_total", year))
            self.assertAlmostEqual(sum(x["amount"] for x in row["by_category"]), row["total"], places=2)
            for vendor in row["top_vendors"]:
                if vendor["slug"]:
                    self.assertIn("/payments/" + vendor["slug"], self.paths)
        for section in ("outlook", "operating_budget", "capital_budget", "transportation_budget", "property_tax", "revenue"):
            self.assertTrue(state[section])

    def test_privacy_shards_and_page_selection(self):
        for name in ("JANE DOE", "DOE, JANE A", "A SMITH & B SMITH", "JANE DOE DBA SUNSHINE LLC",
                     "DOE FAMILY HOME LLC", "SAMPLE AFH INC", "JANE DOE FOSTER CARE", "CARE GIVER LLC",
                     "JANE DOE C/O SAMPLE FOUNDATION", "DOE ET AL V STATE OF WASHINGTON", "J DOE MD PLLC"):
            self.assertFalse(organization(name), name)
        self.assertTrue(organization("EXAMPLE CONSTRUCTION LLC"))
        reviewed = {r["display_name"] for r in json.loads((SOURCES / "state_payments/vendor_aliases.json").read_bytes())}
        all_rows = []
        index = read("payments/search/index")
        for prefix in index["shards"]:
            path = "payments/search/" + prefix
            raw = (SITE / (path + ".json")).read_bytes()
            self.assertLess(len(gzip.compress(raw, compresslevel=6)), 60000)
            for row in json.loads(raw)["rows"]:
                name, total, latest, key = row
                self.assertTrue(name in reviewed or organization(name))
                self.assertGreaterEqual(total, 25000)
                self.assertTrue(re.sub("[^a-z0-9]", "", name.lower()).startswith(prefix))
                if key:
                    self.assertIn("/payments/" + key, self.paths)
                    page = read("payments/" + key)
                    self.assertEqual([page["name"], page["total"], page["latest_full_year_amount"]], row[:3])
                all_rows.append(row)
        names = {row[0] for row in all_rows}
        self.assertEqual(len(names), len(all_rows))
        self.assertEqual(len(names), read("manifest")["vendor_privacy"]["retained"])
        self.assertIn("PUGET SOUND ENERGY", names)
        self.assertIn("LEGAL FOUNDATION OF WASHINGTON", names)
        ranked = sorted(all_rows, key=lambda x: (-x[1], x[0]))
        self.assertTrue(all(row[3] for row in ranked[:2000]))
        self.assertFalse(any(row[3] for row in ranked[2000:]))
        self.assertEqual({x["name"] for x in read("search") if x["kind"] == "vendor"}, {r[0] for r in ranked[:300]})

    def test_shared_vendor_decision(self):
        for name in ("ZQTEST  JANE LEE", "ZQTEST  JANE A", "ZQTEST,JANE", "ZQTEST JANE SAMPLE",
                     "JANE R ZQTEST DDS", "EXAMPLE, JOHN", "JANE SMITH PLLC", "JANE'S AFH LLC",
                     "JANE'S ADULT FAMILY HOME INC", "JANE SMITH DDS PLLC", "DOE  JANE LLC"):
            self.assertFalse(organization(name))
        self.assertEqual(decision("UNCERTAIN XYZ"), "unsure")
        for name in ("SEATTLE  CITY OF PLANNING & DEV", "ALASKA  STATE OF DEPT OF HEALTH",
                     "EDUCATIONAL SERVICE DIST  112", "LUMMI NATION", "DELTA DENTAL OF WASHINGTON",
                     "AMERICAN INSTITUTES FOR RESEARCH", "VOLUNTEERS OF AMERICA", "SNOHOMISH COUNTY PUD 1",
                     "OREGON HEALTH SCIENCES UNIV", "YAKIMA VALLEY FARM WORKER CLINIC"):
            self.assertTrue(organization(name), name)

    def test_million_dollar_review_covers_raw_and_grouped_names(self):
        groups = json.loads((SOURCES / "state_payments/vendor_aliases.json").read_text())
        names = {name for name, in self.db.execute("SELECT name FROM vendors WHERE total>=1000000 AND name<>?", (LABEL,))}
        names.update(g["display_name"] for g in groups)
        for name in names:
            outcome = classify(name)
            if outcome == "unsure" or (outcome == "organization" and GIVEN.intersection(re.findall("[A-Z]+", name.upper()))):
                self.assertIn(name, APPROVED, "Review new high-value vendor before publishing")

    def test_payment_labels_are_safe_before_export(self):
        for name, in self.db.execute("""
            SELECT name FROM vendors UNION
            SELECT category FROM figures WHERE measure_id='state_payments_vendor' UNION
            SELECT category FROM notes WHERE measure_id='state_payments_vendor'
        """):
            self.assertTrue(name == LABEL or organization(name), "Remove an unreviewed payment label")
        summary = read("manifest")["vendor_privacy"]
        self.assertGreater(summary["removed"], 1)
        self.assertEqual(summary["eligible_before_filter"], summary["retained"] + summary["removed"])

    def test_map(self):
        data = read("map")
        self.assertEqual(len(data["counties"]), 39)
        self.assertTrue(all(c["d"].startswith("M") for c in data["counties"]))
        self.assertEqual(len({c["geoid"] for c in data["cities"]}), 281)
        gazetteer = csv.reader(gazetteer_bytes().decode("latin1").splitlines(), delimiter="\t")
        positions = {row[1]: (float(row[10]), float(row[11])) for row in list(gazetteer)[1:]
                     if row[3].endswith((" town", " city"))}
        self.assertEqual({c["geoid"]: (c["latitude"], c["longitude"]) for c in data["cities"]}, positions)
        for city in data["cities"]:
            self.assertTrue(0 < city["x"] < 960 and 0 < city["y"] < 620)
        seattle = next(c for c in data["cities"] if c["slug"] == "seattle")
        self.assertEqual((seattle["x"], seattle["y"]), (288.2, 253.3))


if __name__ == "__main__":
    unittest.main()
