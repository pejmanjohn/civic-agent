import csv
import json
import runpy
import unittest
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
build = runpy.run_path(str(ROOT / "build.py"))


def read(path, delimiter=","):
    with path.open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f, delimiter=delimiter))


class Registry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = {p.stem: read(p) for p in ROOT.glob("*.csv") if p.name != "changes.csv"}
        cls.rows = [r for rows in cls.files.values() for r in rows]
        cls.ids = {r["id"]: r for r in cls.rows}

    def test_wanted_statewide_files(self):
        records = {p.stem for p in (ROOT.parent / "records").glob("*.json")} - {"questions", "topics", "first"}
        for path in (ROOT / "wanted").glob("*.csv"):
            rows = read(path)
            self.assertEqual(len({r["source"] for r in rows}), len(rows), path)
            for r in rows:
                self.assertRegex(r["source"], rf"^{path.stem}/{r['record']}(-[a-z-]+)?$")
                self.assertIn(r["record"], records)
                self.assertTrue(r["title"] and r["publisher"] and r["url"].startswith("https://"), r["source"])
                self.assertTrue(set(r["covers"].split("|")) <= {"city", "town", "county", "school", "district", "state"}, r["source"])
                self.assertIn(r["access"], {"open", "asks not to", "refused", "sign-in"})
                self.assertRegex(r["places"], r"^\d*$")
                self.assertNotRegex(",".join(r.values()), r"AKIA|ASIA|X-Amz-|Signature=", "a signed link expires, so point to its page")

    def test_websites_name_one_government(self):
        shared = set((ROOT / "shared-hosts.txt").read_text().split())
        self.assertTrue(build["BY_SUBDOMAIN"] <= shared and "*.facebook.com" in shared)
        listed = Counter(build["bare"](urlsplit(r["website"]).hostname) for r in self.rows if r["website"])
        self.assertFalse([host for host in listed if build["platform"](host)])
        self.assertFalse([host for host, n in listed.items() if n > 3 and host not in shared])
        for bad in ("https://sites.google.com/view/marfa", "https://m.facebook.com/marfa", "https://en.wikipedia.org/wiki/Marfa", "https://weebly.com/marfa", "https://city.gov@evil.com", "https://evil.com\\.city.gov", "javascript:alert(1)"):
            self.assertEqual(build["site"](bad), "")
        self.assertEqual(build["site"]("https://townofalma.wordpress.com"), "https://townofalma.wordpress.com")
        self.assertEqual(build["site"]("www.cityofboise.org"), "https://www.cityofboise.org")

    def test_routes(self):
        self.assertEqual(len(self.files), 58)
        self.assertEqual(len(self.rows), len(self.ids))
        for st, rows in self.files.items():
            self.assertEqual(list(rows[0]), build["FIELDS"])
            ids = [x["id"] for x in rows]
            self.assertEqual(ids, sorted(ids))
            for key in ids:
                self.assertRegex(key, r"^[a-z0-9]+(?:[-/][a-z0-9]+)*$")
                parts = key.split("/")
                self.assertEqual(parts[0], st)
                self.assertNotIn(parts[-1], build["RESERVED"] | build["RECORDS"])
                self.assertNotIn(parts[-1].split("-")[0], build["RECORDS"])
                if len(parts) == 3:
                    self.assertEqual(parts[1], self.ids[key]["kind"] + "s")
        for attr in ("census_id", "nces_id"):
            values = [r[attr] for r in self.rows if r[attr]]
            self.assertEqual(len(set(values)), len(values))
        self.assertEqual(len(self.files["tribes"]), 575)
        self.assertEqual(len(self.files["pr"]), 79)
        self.assertEqual(self.ids["us"]["kind"], "country")
        for key in ("as", "gu", "mp", "pr", "vi"):
            self.assertEqual(self.ids[key]["kind"], "state")

    def test_table_two(self):
        counts = Counter()
        for r in self.rows:
            if r["census_id"] and (r["kind"] != "state" or r["id"] == "dc"):
                for group in (r["id"].split("/")[0], "us"):
                    counts[group, "city" if r["id"] == "dc" else r["kind"]] += 1
                    counts[group, "all"] += 1
        expected = {(r["state"], k): int(r[k]) for r in read(ROOT / "evidence/counts.tsv", "\t")
                    if r["year"] == "2026" for k in ("county", "city", "town", "district", "school", "all")}
        self.assertEqual(len(expected), 312)
        for k, value in expected.items():
            self.assertEqual(counts[k], value, k)
        self.assertEqual(sum(r["active"] == "N" and bool(r["census_id"]) for r in self.rows), 419)

    def test_coverage(self):
        for r in self.rows:
            for county in filter(None, r["county"].split("|")):
                self.assertEqual(self.ids[county]["kind"], "county")
                self.assertNotEqual(county, r["id"])
                self.assertEqual(county[:3], r["id"][:3])
            self.assertTrue(r["name"].strip())
            if r["population"]:
                self.assertTrue(r["population"].isdigit() and r["population_year"].isdigit(), r["id"])
            if r["website"]:
                self.assertRegex(r["website"], r"^https?://")
            if r["lat"] or r["lon"]:
                self.assertLessEqual(abs(float(r["lat"])), 90)
                self.assertLessEqual(abs(float(r["lon"])), 180)

    def test_function_topics(self):
        mapping = read(ROOT / "functions.tsv", "\t")
        topics = json.loads((ROOT.parent / "records/topics.json").read_text(encoding="utf8"))
        functions = {r["function"] for r in self.rows if r["kind"] in ("school", "district")}
        self.assertCountEqual(functions, [r["function"] for r in mapping])
        self.assertTrue(all(r["topic"] in topics for r in mapping))

    def test_washington(self):
        old = read(ROOT / "evidence/washington.tsv", "\t")
        self.assertEqual(len(old), 2386)
        aliases = [x["aka"] for x in self.files["wa"] if x["aka"]]
        self.assertCountEqual(aliases, [r["id"] for r in old])
        self.assertEqual(len(set(aliases)), 2386)
        review = read(ROOT / "evidence/washington-review.tsv", "\t")
        self.assertCountEqual([x["aka"] for x in review],
                              [r["aka"] for r in self.files["wa"] if r["aka"] and
                               (not r["census_id"] or r["active"] == "N")])
        for key, alias in {"wa": "wa", "wa/index": "city:index", "wa/spokane": "city:spokane",
                           "wa/king-county": "county:king", "wa/schools/seattle": "school:17001",
                           "wa/schools/spokane": "school:32081"}.items():
            self.assertEqual(self.ids[key]["aka"], alias)
        self.assertEqual(self.ids["wa/schools/seattle"]["nces_id"], "5307710")
        self.assertEqual(self.ids["wa/schools/seattle"]["name"], "Seattle Public Schools")
        self.assertEqual(self.ids["wa/auburn"]["county"], "wa/king-county|wa/pierce-county")
        self.assertEqual(self.ids["wa/districts/port-of-seattle"]["county"], "wa/king-county")
        self.assertNotIn("wa/schools/west-valley", self.ids)
        for x in self.files["wa"]:
            if x["aka"] in ("special:1258", "special:2564", "special:1291", "special:2508"):
                self.assertFalse(x["census_id"])
            if not x["census_id"]:
                self.assertTrue(x["aka"] and x["function"])

    def test_special_geographies(self):
        for key, geo in {"md/baltimore": "2404000", "mo/st-louis": "2965000", "ca/san-francisco": "0667000",
                         "co/denver": "0820000", "tn/nashville": "4752004", "hi/honolulu": "15003",
                         "ny/new-york": "3651000", "in/indianapolis": "1836000", "ak/anchorage": "0203000",
                         "nv/carson-city": "3209700", "la/new-orleans": "2255000"}.items():
            self.assertEqual(self.ids[key]["kind"], "city")
            self.assertEqual(self.ids[key]["geoid"], geo)
            self.assertFalse(self.ids[key]["county"])
        for key in ("md/baltimore-county", "mo/st-louis-county", "va/fairfax-county",
                    "la/calcasieu-parish", "ak/north-slope-borough"):
            self.assertEqual(self.ids[key]["kind"], "county")
        self.assertEqual(sum(x["kind"] == "city" and not x["county"] for x in self.files["va"]), 38)
        self.assertEqual(self.ids["dc"]["geoid"], "11")
        self.assertEqual(self.ids["dc"]["kind"], "state")
        self.assertFalse(any(x["kind"] == "school" for x in self.files["hi"]))
        self.assertFalse(self.ids["ct/pomfret-town"]["geoid"])
        self.assertEqual(self.ids["ct/west-hartford-town"]["geoid"][:5], "09110")
        self.assertEqual(self.ids["ma/concord-town"]["kind"], "town")
        self.assertEqual(self.ids["mi/ann-arbor-township"]["name"], "Ann Arbor Charter Township")
        self.assertEqual(self.ids["mo/st-louis"]["name"], "St. Louis")

    def test_separate_rosters(self):
        current = {r["census_id"] for r in self.rows if r["census_id"]}
        prior = {r["census_id"] for r in read(ROOT / "evidence/prior-only.tsv", "\t")}
        schools = {r["census_id"]: r["parent"] for r in read(ROOT / "evidence/dependent-schools.tsv", "\t")}
        self.assertEqual(len(prior), 615)
        self.assertFalse(prior & current)
        self.assertEqual(len(schools), 1323)
        self.assertFalse(current & schools.keys())
        self.assertTrue(set(schools.values()) <= self.ids.keys())
        self.assertEqual(schools["228096"], "hi")
        self.assertEqual(schools["109543"], "ny/new-york")
        self.assertEqual(schools["160328"], "md/baltimore")

    def test_newcomer_cannot_take_an_address(self):
        before = [{"id": "wa/schools/seattle", "census_id": "183396"}]
        after = [dict(before[0], id="wa/schools/seattle-1"), dict(before[0], census_id="999999")]
        build["retain"](after, before, [])
        self.assertEqual(after[0]["id"], before[0]["id"])
        self.assertEqual(after[1]["id"], "wa/schools/seattle-999999")
        with self.assertRaises(ValueError):
            build["retain"](after[1:], before, [])


if __name__ == "__main__":
    unittest.main()
