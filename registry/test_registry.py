import csv
import json
import re
import runpy
import unittest
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
build = runpy.run_path(str(ROOT / "build.py"))


def read(path, delimiter=","):
    with path.open(encoding="utf8", newline="") as f:
        return list(csv.DictReader(f, delimiter=delimiter, restval=""))


class Registry(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = {p.stem: read(p) for p in ROOT.glob("*.csv") if p.name != "changes.csv"}
        cls.rows = [r for rows in cls.files.values() for r in rows]
        cls.ids = {r["id"]: r for r in cls.rows}

    def test_every_meeting_system_belongs_to_a_place_and_says_yes_or_no(self):
        with (ROOT / "systems.tsv").open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream, delimiter="\t"))
        known = {row["id"] for rows_ in self.files.values() for row in rows_}
        self.assertEqual([r["place"] for r in rows if r["place"] not in known], [])
        self.assertEqual({r["may_read"] for r in rows} - {"yes", "no", "ask", "unknown", "ended"}, set())
        ended = [r for r in rows if r["may_read"] == "ended"]
        self.assertEqual([r["place"] for r in ended if not re.search(r"; (?:its newest meeting was in [A-Z][a-z]+ 20\d\d|it has no meeting)$", r["how"])], [])
        self.assertEqual([r["place"] for r in rows if not r["how"] or not r["page"].startswith("https://") or not r["checked"]], [])
        self.assertEqual([r["place"] for r in rows if r["system"] == "legistar" and r["may_read"] == "yes" and not re.fullmatch(r"\d+:[^|]+(\|\d+:[^|]+)*", r["bodies"])], [])
        twice = [k for k, n in Counter((r["place"], r["system"]) for r in rows).items() if n > 1]
        self.assertEqual(twice, [])
        for system in ("legistar", "agendacenter"):      # Two places on one council would each show the other's votes.
            pages = [r["page"] for r in rows if r["system"] == system]
            self.assertEqual(len(pages), len(set(pages)), system)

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
                self.assertIn(r["access"], {"open", "asks not to", "refused", "sign-in", "none"})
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
        self.assertEqual(sum(r["active"] == "N" and bool(r["census_id"]) for r in self.rows), 437)

    def test_every_place_is_on_the_map(self):
        """A city, town or county has a position in its own state, or stands in positions.tsv with the reason it has none. The build holds
        each one against the real outline of the state. Here is only the box around it."""
        boxes = {r["state"]: [float(r[k]) for k in ("west", "south", "east", "north")] for r in read(ROOT / "evidence/state-boxes.tsv", "\t")}
        moved = {r["census_id"]: r["position"] for r in read(ROOT / "evidence/positions.tsv", "\t")}
        for r in self.rows:
            if r["kind"] not in ("city", "town", "county"):
                continue
            if not r["lat"]:
                self.assertRegex(moved.get(r["census_id"], ""), "^no position: .", r["id"])
                continue
            west, south, east, north = boxes[r["id"].split("/")[0]]
            lon = float(r["lon"])
            self.assertTrue(west <= (lon - 360 if lon > east else lon) <= east and south <= float(r["lat"]) <= north, r["id"])

    def test_a_joined_city_is_whole(self):
        """The Census Bureau maps a city that joined with its county as a "balance", without the towns inside it. Its number and its
        residents here are the whole city's, as in the other national lists."""
        joined = [r for r in read(ROOT / "evidence/positions.tsv", "\t") if "without the towns" in r["position"]]
        rows = {r["census_id"]: r for r in self.rows if r["census_id"]}
        self.assertEqual({rows[r["census_id"]]["id"]: rows[r["census_id"]]["geoid"] for r in joined},
                         {"ct/milford": "0947500", "ga/athens": "1303436", "ga/augusta": "1304200", "in/indianapolis": "1836000", "ks/greeley-county": "2028410",
                          "ky/louisville": "2148003", "mt/butte-silver-bow": "3011390", "tn/nashville": "4752004"})
        self.assertEqual((self.ids["in/indianapolis"]["population"], self.ids["la/terrebonne"]["population"]), ("908776", "104115"))

    def test_a_county_that_a_city_runs(self):
        """It has no row, so the city answers to its name. The two national records that add up counties know the same ones."""
        rows = read(ROOT / "evidence/joined-counties.tsv", "\t")
        for r in rows:
            self.assertEqual(self.ids[r["place"]]["kind"], "city")
            self.assertNotIn(r["geoid"], {x["geoid"] for x in self.files[r["place"][:2]] if x["kind"] == "county"})
        ours = {(r["geoid"], r["place"]) for r in rows}
        for source in ("about-federal-money", "elections-run"):
            theirs = set(re.findall(r'"(\d{5})": "([a-z/-]+)"', (ROOT.parent / "places/us" / source / "extract.py").read_text(encoding="utf8")))
            # Alaska's boroughs, D.C., and two that have the county's name themselves.
            self.assertEqual({p for p in theirs - ours if p[1][:2] not in ("ak", "ny", "dc")}, {("13307", "ga/webster-county"), ("20071", "ks/greeley-county")}, source)
            self.assertEqual(ours - theirs, {("15003", "hi/honolulu")}, source)

    def test_named_places(self):
        """Bethesda and the Las Vegas Strip have no government of their own. Each says who runs its ground, and none is a place here."""
        rows = read(ROOT / "evidence/named-places.tsv", "\t")
        self.assertEqual(len(rows), 12849)
        self.assertEqual(len({r["geoid"] for r in rows}), len(rows))
        boxes = {r["state"]: [float(r[k]) for k in ("west", "south", "east", "north")] for r in read(ROOT / "evidence/state-boxes.tsv", "\t")}
        bare = runpy.run_path(str(ROOT / "named_places.py"))["bare"]
        ours, numbers = {}, set()
        for r in self.rows:
            if r["active"] != "N" and r["kind"] in ("city", "town"):
                ours.setdefault((r["id"][:2], bare(r["name"])), set()).add(r["id"])
                numbers.add(r["geoid"])
        for r in rows:
            says = f"{r['name']}, {r['state']}"
            self.assertNotIn(r["geoid"], numbers, says)
            self.assertEqual(r["geoid"][:2], self.ids[r["state"]]["geoid"], says)
            self.assertEqual(r["name"], r["name"].strip(), says)
            self.assertNotRegex(r["name"], r" (CDP|comunidad|zona urbana)$")
            for column, kinds in (("county", ("county", "city")), ("town", ("town",)), ("same_name", ("city", "town"))):
                for id in filter(None, r[column].split("|")):
                    self.assertIn(self.ids[id]["kind"], kinds, says)
                    self.assertEqual((self.ids[id]["active"], id[:2]), ("Y", r["state"]), says)
            # Alaska's unorganized borough has neither. Connecticut, Rhode Island and most of Massachusetts have only towns.
            self.assertTrue(r["county"] or r["town"] or r["state"] == "ak", says)
            self.assertTrue(r["town"] or r["state"] not in ("ct", "me", "ma", "nh", "ri", "vt"), says)
            # A city or town of that name comes first, so the finder has to know.
            self.assertEqual(set(filter(None, r["same_name"].split("|"))), ours.get((r["state"], bare(r["name"])), set()), says)
            west, south, east, north = boxes[r["state"]]
            lon = float(r["lon"])
            self.assertTrue(west <= (lon - 360 if lon > east else lon) <= east and south <= float(r["lat"]) <= north, says)
        self.assertLess(sum(not r["residents"] for r in rows), 60)
        self.assertTrue(all(r["residents"].isdigit() for r in rows if r["residents"]))
        known = {(r["name"], r["state"]): r for r in rows}
        for name, state, county, town in (("Bethesda", "md", "md/montgomery-county", ""), ("Paradise", "nv", "nv/clark-county", ""), ("The Woodlands", "tx", "tx/montgomery-county|tx/harris-county", ""),
                                          ("Levittown", "ny", "ny/nassau-county", "ny/hempstead-town"), ("Storrs", "ct", "", "ct/mansfield-town"), ("Pearl City", "hi", "hi/honolulu", "")):
            self.assertEqual((known[name, state]["county"], known[name, state]["town"]), (county, town), name)
        self.assertEqual(known["Paradise", "ca"]["same_name"], "ca/paradise")

    def test_a_town_gets_the_district_where_its_people_live(self):
        held = {r["place"]: (r["schools"].split("|"), r["others"]) for r in read(ROOT / "main-schools.tsv", "\t")}
        # The same number as another district of the county: Reavis Township's 220, Joliet's 204, Waverly's 6 and Naperville's 203.
        self.assertEqual(held["il/barrington"], (["il/schools/barrington"], ""))
        self.assertEqual(held["il/staunton"][0], ["il/schools/staunton"])
        self.assertEqual(held["il/elwood"][0], ["il/schools/elwood", "il/schools/joliet-township"])
        self.assertEqual(held["il/bolingbrook"][1], "corner")
        self.assertEqual(held["il/virden"][1], "stranger")
        # The district of Muskegon Heights is on no list of governments, and its neighbor's has a hundredth of the city.
        self.assertNotIn("mi/muskegon-heights", held)
        # Nine tenths of the land were Wabash County's, and two thirds of the people live in the city's.
        self.assertEqual(held["in/noble-township-wabash-county"], (["in/schools/wabash-city"], "most"))
        self.assertEqual(held["il/aurora"][1], "corner")
        # The army runs schools on its bases, and Fort Bragg in California is a town.
        self.assertEqual([held[t][0] for t in ("ga/columbus", "az/sierra-vista", "ca/fort-bragg")], [["ga/schools/muscogee-county"], ["az/schools/sierra-vista"], ["ca/schools/fort-bragg"]])
        for town, (schools, others) in held.items():
            self.assertTrue(schools and all(self.ids[s]["active"] == "Y" for s in schools) and len(set(schools)) == len(schools) <= 2, town)
            self.assertIn(others, ("", "Y", "most", "or", "corner", "stranger"), town)
            self.assertTrue(others != "or" or len(schools) == 2, town)

    def test_a_place_that_ended(self):
        for r in read(ROOT / "changes.csv"):
            if r["action"] in ("merge", "end"):
                self.assertEqual(self.ids[r["id"]]["active"], "N", r["id"])
            if r["successor"]:
                self.assertEqual(self.ids[r["successor"]]["active"], "Y", r["id"])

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
        self.assertEqual(self.ids["ct/pomfret-town"]["geoid"], "0915061030")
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

    def test_every_open_school_district_is_here_or_says_why_not(self):
        """Held against the newest list of the National Center for Education Statistics, which build.py writes out. Blytheville and three
        more in Arkansas were once missing, because the Census Bureau files a district that a state took over under the state."""
        ours = {r["nces_id"]: r["id"] for r in self.rows if r["nces_id"]}
        listed = read(ROOT / "evidence/open-districts.tsv", "\t")
        self.assertGreater(len(listed), 13_000)
        reasons = {"run by its city", "run by its county", "run by its town", "shares one board with the district beside it",
                   "no area on the Census Bureau's school map", "the only one, run by the state or territory", "runs no school"}
        for r in listed:
            if r["why_not_here"]:
                self.assertIn(r["why_not_here"], reasons, r)
                self.assertNotIn(r["nces_id"], ours, r)
            else:
                self.assertIn(r["nces_id"], ours)
        for lea, place in {"0503320": "ar/schools/blytheville", "0507680": "ar/schools/helena-west-helena", "0509360": "ar/schools/lee-county",
                           "0509510": "ar/schools/marvell", "3402640": "nj/schools/camden-city", "4400900": "ri/schools/providence"}.items():
            self.assertEqual(ours[lea], place)
        # A district that its county or town runs is on that government's page, whatever the federal list calls it.
        self.assertFalse({"tn/schools/anderson-county", "me/schools/richmond", "ma/schools/warwick"} & self.ids.keys())

    def test_people_live_in_the_districts_of_a_town(self):
        towns = json.loads((ROOT / "town-districts.json").read_text(encoding="utf-8"))
        every = {r["town"]: r for r in read(ROOT / "evidence/town-districts.tsv", "\t")}
        self.assertGreater(len(every), 35_000)
        for town, parts in towns.items():
            self.assertIn(self.ids[town]["kind"], ("city", "town"), town)
            people = [p[1] for p in parts]
            self.assertEqual((people, min(people) > 0), (sorted(people, reverse=True), True), town)
            self.assertEqual(sum(people), sum(int(d.split(":")[1]) for d in every[town]["districts"].split()), town)
            self.assertEqual(len({(p[0], *p[2:]) for p in parts}), len(parts), town)
            for id, _, *rest in parts:                       # An address of ours, or else a name and its grades.
                self.assertTrue(self.ids[id]["active"] != "N" if id else rest[0] and rest[1] in ("lower", "upper", "all"), (town, id, rest))
        for town, r in every.items():
            if len(r["districts"].split()) > 1:
                self.assertIn(town, towns)
        # Counted by an outside reader from the same blocks: these were missing on our pages, because they have little of the land.
        self.assertIn(["nc/burke-county", 735, "Burke County Schools"], towns["nc/long-view"])
        self.assertLessEqual({"il/schools/lisle", "il/schools/westmont"}, {p[0] for p in towns["il/downers-grove"]})
        self.assertEqual(towns["az/parker"][0][0], "az/schools/parker")
        self.assertEqual({t: towns[t][0][2] for t in ("nc/halifax", "nc/carrboro", "nc/enfield")}, {"nc/halifax": "Weldon City Schools", "nc/carrboro": "Chapel Hill-Carrboro City Schools", "nc/enfield": "Halifax County Schools"})
        self.assertIn(["ma/edgartown-town", 5168, "", "lower"], towns["ma/edgartown-town"])

    def test_years_of_crime_that_lack_months(self):
        """The Worker reads the small file, and the list with the reasons is the one that people change."""
        crimes = runpy.run_path(str(ROOT / "crime_told.py"))
        self.assertEqual(crimes["made"](), (ROOT / "crime-months.json").read_text(encoding="utf-8"))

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
