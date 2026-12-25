"""Towns, House districts, members and votes."""
import csv
import gzip
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from engine import build, check, facts, online, source

HOUSE = """<?xml version="1.0"?><rollcall-vote><vote-metadata><legis-num>H R 1</legis-num><vote-totals><totals-by-vote>
<yea-total>2</yea-total><nay-total>1</nay-total></totals-by-vote></vote-totals></vote-metadata><vote-data>
<recorded-vote><legislator name-id="M001211" party="R" state="IL">Miller (IL)</legislator><vote>Aye</vote></recorded-vote>
<recorded-vote><legislator name-id="M001222" party="R" state="OH">Miller (OH)</legislator><vote>Yea</vote></recorded-vote>
<recorded-vote><legislator name-id="B001315" party="D" state="IL">Budzinski</legislator><vote>No</vote></recorded-vote>
<recorded-vote><legislator name-id="G000596" party="R" state="GA">Greene</legislator><vote>Present</vote></recorded-vote>
<recorded-vote><legislator name-id="G000551" party="D" state="AZ">Grijalva</legislator><vote>Not Voting</vote></recorded-vote>
</vote-data></rollcall-vote>"""
SENATE = """<?xml version="1.0"?><roll_call_vote><members><member><member_full>Hern (R-OK)</member_full><last_name>Hern</last_name>
<vote_cast>Yea</vote_cast><lis_member_id>S442</lis_member_id></member><member><last_name>Lankford</last_name>
<vote_cast>Nay</vote_cast><lis_member_id>S378</lis_member_id></member></members></roll_call_vote>"""
MEMBERS = [("M001211", "Mary E. Miller", "il", "Congressional District 15"), ("M001222", "Max L. Miller", "oh", "Congressional District 7"),
           ("B001315", "Nikki Budzinski", "il", "Congressional District 13"), ("G000596", "Marjorie Taylor Greene", "ga", "Congressional District 14"),
           ("G000551", "Raúl M. Grijalva", "az", "Congressional District 7")]
SIDES = {"yes": "M001211 M001222", "no": "B001315", "present": "G000596", "absent": "G000551"}


class Folder(unittest.TestCase):
    """places/us/laws-congress with one vote in it."""

    def setUp(self):
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.places = Path(held.name).resolve()
        self.folder = self.places / "us/laws-congress"
        self.folder.mkdir(parents=True)
        for patch in (mock.patch.object(source, "PLACES", self.places), mock.patch.object(check, "is_published", lambda folder: False)):
            patch.start()
            self.addCleanup(patch.stop)
        (self.folder / "source.json").write_text(json.dumps(dict(
            title="Votes", publisher="Clerk of the U.S. House", url="https://clerk.house.gov/Votes", records=["laws"], covers="One vote.",
            leaves_out="All others.", retrieved="2026-12-24", license="public record")))
        (self.folder / "proof.json").write_text(json.dumps(dict(documents=[dict(id="house-190", url="https://clerk.house.gov/evs/2025/roll190.xml", sha256="0" * 64)])))
        with (self.folder / "entries.csv").open("w") as f:
            w = csv.DictWriter(f, source.ENTRY_FIELDS)
            w.writeheader()
            w.writerow(dict(id="house-2025-190", place="us", record="laws", date="2025-07-03", title="House: Pass H.R. 1, One Act", text="Passed, 2 yes to 1 no.",
                            status="done", url="https://clerk.house.gov/Votes/2025190", doc="house-190", where="totals-by-vote"))

    def write(self, sides=SIDES, entry="house-2025-190", members=MEMBERS, period="2025-27"):
        with gzip.open(self.folder / "votes.csv.gz", "wt") as f:
            csv.writer(f).writerows([source.VOTE_FIELDS, *([entry, *side] for side in sides.items())])
        with (self.folder / "members.csv").open("w") as f:
            csv.writer(f).writerows([source.MEMBER_FIELDS, *([*m, period] for m in members)])
        return " ".join(f.says for f in check.check(self.folder).fixes if f.rule == "votes")

    def test_votes_that_add_up_pass(self):
        self.assertEqual(self.write(), "")

    def test_a_vote_that_changed_sides_is_refused(self):
        self.assertEqual(self.write({**SIDES, "yes": "M001211 M001222 B001315", "no": ""}), "house-2025-190 says 2 yes to 1 no, and the lines add up to 3 to 0.")

    def test_somebody_twice_an_unknown_vote_and_an_unknown_entry_are_refused(self):
        self.assertIn("G000551 is on the vote house-2025-190 twice", self.write({**SIDES, "present": "G000596 G000551"}))
        self.assertIn('"maybe" isn\'t a vote', self.write({**SIDES, "maybe": "Z000001"}))
        self.assertIn("isn't an entry here", self.write(entry="house-2025-1"))

    def test_a_number_nobody_has_in_that_congress_is_refused(self):
        self.assertIn("G000551 voted on house-2025-190 and isn't in members.csv", self.write(members=MEMBERS[:-1]))
        self.assertIn("isn't in members.csv for that term", self.write(period="2023-25"))
        self.assertIn("needs the member's official number", self.write(members=[*MEMBERS, ("", "Nobody", "il", "Senate")]))

    def test_every_vote_is_read_again_by_number(self):
        paper = self.places / "roll190.xml"
        paper.write_text(HOUSE)

        def wrong(sides):
            self.write(sides)
            said = []
            online._votes(source.read(self.folder), {"house-190": paper}, lambda level, rule, line, says, *_: said.append((level, says)), {"looked": 0, "found": 0})
            return said
        self.assertEqual(wrong(SIDES), [])
        # A swap between two people keeps every total right.
        self.assertEqual(wrong({**SIDES, "yes": "B001315 M001222", "no": "M001211"}),
                         [("fix", "house-2025-190: 2 votes differ from the official list, such as B001315, yes here and no there.")])
        self.assertIn("missing here", wrong({**SIDES, "absent": ""})[0][1])


class RollCall(unittest.TestCase):
    def test_both_chambers_lists_are_read(self):
        with tempfile.TemporaryDirectory() as folder:
            for text, expected in ((HOUSE, {"M001211": "yes", "M001222": "yes", "B001315": "no", "G000596": "present", "G000551": "absent"}),
                                   (SENATE, {"S442": "yes", "S378": "no"})):
                path = Path(folder) / "list.xml"
                path.write_text(text)
                self.assertEqual(online._roll_call(path), expected)


class Gently(unittest.TestCase):
    """A website that says no isn't asked again, and nobody asks it quickly."""

    def test_the_first_refusal_is_the_last_request(self):
        docs = [{"url": f"https://clerk.house.gov/evs/2025/roll{n}.xml"} for n in range(online.MANY + 5)] + [{"url": "https://www.congress.gov/1"}]
        asked = []

        def open_one(doc):
            asked.append(doc["url"])
            return (None, "look", "The checker couldn't open this. clerk.house.gov answered with error 403", "") if len(asked) == 3 else ("file", None, "", "")
        opened = online._gently(docs, open_one, pause=0)
        found = [opened(d) for d in docs]
        self.assertEqual(asked, [d["url"] for d in docs[:3]] + ["https://www.congress.gov/1"])
        self.assertIn("asked us to stop", found[50][2])
        self.assertEqual(found[-1][0], "file")


class Replay(unittest.TestCase):
    def test_a_column_can_hold_the_category(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "table.txt"
            path.write_text("CODE|NAME|DISTRICT|LAND\n1748138|Medora village|Congressional District 13|980516\n1748138|Medora village|Congressional District 15|3953\n")
            spec = dict(doc="t", id_column="CODE", matches="geoid", kind="city", period="2025-27", category_column="DISTRICT", columns={"land": "LAND"})
            result = mock.Mock()
            result.source.place, result.source.id = "us", "us/officials-house-districts"
            held = online._replay(spec, path, Path(folder), result, lambda *a, **k: self.fail(a), [{}], set())
        self.assertEqual({k: int(v) for k, v in held.items()}, {("il/medora", "land", "Congressional District 13", "2025-27"): 980516,
                                                                ("il/medora", "land", "Congressional District 15", "2025-27"): 3953})


class Sentences(unittest.TestCase):
    """What a town's page says under People in office."""

    @classmethod
    def setUpClass(cls):
        db = sqlite3.connect(":memory:")
        db.executescript(build.US_SCHEMA)
        for pk, id, name, kind in ((1, "il", "Illinois", "state"), (2, "il/medora", "Medora", "city"), (3, "ut", "Utah", "state"), (4, "ut/salt-lake-city", "Salt Lake City", "city"),
                                   (5, "ut/ogden", "Ogden", "city"), (6, "wy", "Wyoming", "state"), (7, "wy/cheyenne", "Cheyenne", "city"), (8, "pr", "Puerto Rico", "state"), (9, "pr/ponce", "Ponce", "city")):
            db.execute("INSERT INTO places(pk,id,name,kind,state,active) VALUES (?,?,?,?,?,1)", (pk, id, name, kind, id[:2]))
        db.executescript("""INSERT INTO sources(pk,id,publisher,url,retrieved) VALUES (1,'us/officials-congress','Clerk','https://clerk.house.gov','2026-12-24'),
            (2,'us/officials-house-districts','U.S. Census Bureau','https://www.census.gov','2026-12-24');
            INSERT INTO measures(pk,id,source) VALUES (1,'us/officials-house-districts/land',2);
            INSERT INTO periods VALUES (1,'biennium','2025-27'),(2,'biennium','2027-29'),(3,'biennium','2023-25');
            INSERT INTO editions VALUES (1,'final','2027-01-03','x'),(2,'final','2029-01-03','x'),(3,'final','2025-01-03','x');""")
        names = {n: i for i, n in enumerate(("13", "15", "1", "2", "3"), 1)}
        db.executemany("INSERT INTO categories VALUES (?,?)", [(i, "Congressional District " + n) for n, i in names.items()] + [(9, "Congressional District (at Large)")])
        land = {2: ([("15", 3953), ("13", 980516)],) * 2, 4: ([("1", 33), ("2", 67)], [("1", 100)]), 5: ([("1", 100)], [("1", 100)])}
        for place, both in land.items():
            for period, parts in enumerate(both, 1):
                db.executemany("INSERT INTO observations VALUES (?,1,?,?,?,?)", [(place, names[d], period, v, period) for d, v in parts])
        # The map of a Congress that has ended is for looking up old votes. No page may say it.
        db.execute("INSERT INTO observations VALUES (2,1,5,3,100,3)")
        for place in (7, 9):
            db.executemany("INSERT INTO observations VALUES (?,1,9,?,100,?)", [(place, 1, 1), (place, 2, 2)])
        db.executemany("INSERT INTO entries(source,id,text) VALUES (1,?,?)", [
            ("house-il-13", "Nikki Budzinski"), ("house-il-15", "Mary E. Miller"), ("senate-il-class-ii", "A. One"), ("senate-il-class-iii", "B. Two"),
            ("house-ut-01", "Blake D. Moore"), ("house-ut-02", "Vacant"), ("senate-ut-class-i", "C. Three"), ("senate-ut-class-iii", "D. Four"),
            ("house-wy-00", "E. Five"), ("senate-wy-class-i", "F. Six"), ("senate-wy-class-ii", "G. Seven"), ("house-pr-00", "H. Eight")])
        cls.made = facts.Facts(db)

    def say(self, place):
        fact = self.made.congress(self.made.by_id[place])
        self.assertEqual((fact["id"], fact["record"]), ("congress", "officials"))
        return fact["say"]

    def test_a_split_town_names_every_district_the_largest_first(self):
        self.assertEqual(self.say("il/medora"), "Medora is split between 2 U.S. House districts: the 13th (Nikki Budzinski) with 99.6% of its land and "
                         "the 15th (Mary E. Miller) with 0.4%. Land isn't people. Those terms end on January 3, 2027. As of December 24, 2026, Illinois's senators are A. One and B. Two.")

    def test_a_town_in_a_new_district_hears_both_with_the_day_it_changes(self):
        said = self.say("ut/salt-lake-city")
        self.assertIn("Salt Lake City is split between 2 U.S. House districts: the 2nd (empty seat) with 67% of its land and the 1st (Blake D. Moore) with 33%.", said)
        self.assertTrue(said.endswith("Utah drew new districts. From January 3, 2027, Salt Lake City is in the 1st."), said)

    def test_a_town_that_stays_in_a_state_with_new_districts_hears_that_too(self):
        self.assertTrue(self.say("ut/ogden").endswith("Utah drew new districts for the next Congress, and Ogden stays where it is."))
        self.assertNotIn("new districts", self.say("il/medora"))

    def test_a_state_with_one_district_and_a_territory(self):
        self.assertEqual(self.say("wy/cheyenne"), "As of December 24, 2026, E. Five represents all of Wyoming in the U.S. House. Wyoming's senators are F. Six and G. Seven.")
        self.assertEqual(self.say("pr/ponce"), "As of December 24, 2026, H. Eight speaks for Puerto Rico in the U.S. House, and can't vote when it passes a bill.")

    def test_a_split_never_rounds_to_all_or_nothing(self):
        self.assertEqual([facts.share(v, 100000) for v in (99999, 1, 88000, 12345)], ["over 99.9%", "under 0.1%", "88%", "12.3%"])


if __name__ == "__main__":
    unittest.main()
