"""Who sits in a state's legislature: the check of a roster, and the sentence for each place."""
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from engine import build, documents, legislature, online
from engine.source import Row

TWO = {"id": {"upper": {"name": "Idaho Senate", "seats": 2}, "lower": {"name": "Idaho House", "seats": 4}}}
THERE = {"upper": frozenset({"16001", "16002"}), "lower": frozenset({"16001", "16002"})}


def seat(id, name="Ana Lee", title="State Senator, District 1. Republican.", since="2025-01-01", until="2027-01-01", status="done"):
    row = Row(dict(id=id, place="id", record="officials", date=since, until=until, title=title, text=name, status=status, url="https://example.gov", doc="roster", where=""))
    row.file, row.line = "entries.csv", 2
    return row


FULL = [seat("upper-16001"), seat("upper-16002", "Vacant", "State Senator, District 2. Empty since May 1, 2026."),
        *(seat(f"lower-1600{d}-{s}", f"Person {d}{s}", f"State Representative, District {d}, Seat {s.upper()}. Democrat.") for d in (1, 2) for s in "ab")]


class Roster(unittest.TestCase):
    def says(self, rows):
        with mock.patch.object(legislature, "chambers", lambda: TWO), mock.patch.object(legislature, "districts", lambda state: THERE):
            return [says for _, says, _ in legislature.problems("id", rows)]

    def test_a_full_house_is_good(self):
        self.assertEqual(self.says(FULL), [])

    def test_a_seat_that_is_missing(self):
        self.assertEqual(self.says(FULL[:-1]), ["The Idaho House has 4 seats, and 3 are here."])
        self.assertIn("Nobody is here for 1 of the districts of the Idaho Senate, such as 16001.", self.says(FULL[1:]))

    def test_people_who_start_later_are_not_counted_twice(self):
        self.assertEqual(self.says([*FULL, seat("upper-16001-next", since="2027-01-01", until="2029-01-01", status="planned")]), [])

    def test_a_district_nobody_has(self):
        self.assertIn("The Census Bureau has no district 16009 in this chamber.", self.says([seat("upper-16009"), *FULL[1:]]))
        self.assertIn('"upper-41001" isn\'t a seat here.', self.says([seat("upper-41001"), *FULL[1:]]))

    def test_what_a_seat_has_to_say(self):
        self.assertIn("Nothing says when this term ends.", self.says([seat("upper-16001", until=""), *FULL[1:]]))
        self.assertIn("The title doesn't say the office, the district and the party.", self.says([seat("upper-16001", title="Senator"), *FULL[1:]]))

    def test_a_district_with_a_dash_in_its_number(self):
        self.assertEqual(legislature.parse("lower-50A-1-smith"), ("lower", "50A-1"))
        self.assertEqual(legislature.parse("upper-72-at-large-smith"), ("upper", ""))


class OnThePage(unittest.TestCase):
    """What check --online finds in a roster that is a web page."""

    def finds(self, page, **row):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "roster.html"
            path.write_text("<!doctype html><html><body>" + page)
            said, seen = [], {"looked": 0, "found": 0}
            online._seat(seat("lower-16001-a", **row), documents.text(path), lambda *a: said.append(a), seen)
        return not said

    def test_a_hidden_sort_key_is_not_part_of_the_name(self):
        row = "<td><span style='display:none'>LeeAna</span><a>Ana Lee</a></td>"
        self.assertTrue(self.finds(row))
        self.assertFalse(self.finds("<td><span style='display: none'>Ana Lee</span>Bo Diaz</td>"))

    def test_a_page_that_says_somebody_resigned(self):
        self.assertTrue(self.finds("<td>District 21</td><td>Resigned on 11/28/26</td>", name="Vacant"))
        self.assertFalse(self.finds("<td>District 21</td><td>Ana Lee</td>", name="Vacant"))


class Sentence(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript(build.US_SCHEMA)
        self.db.execute("INSERT INTO sources(pk,id,url,retrieved) VALUES (1,'id/officials-legislature','https://example.gov','2026-12-24')")
        self.db.executemany("INSERT INTO entries VALUES (1,?,1,'officials',?,?,?,?,'done','','','')", [(r["id"], r["date"], r["until"], r["title"], r["text"]) for r in FULL])
        self.db.executemany("INSERT INTO measures(pk,id) VALUES (?,?)", [(1, legislature.LAND + "/upper"), (2, legislature.LAND + "/lower")])
        self.db.executemany("INSERT INTO categories VALUES (?,?)", [(1, "16001"), (2, "16002")])
        self.db.executemany("INSERT INTO periods VALUES (?,'calendar_year',?)", [(1, "2024"), (2, "2026")])
        self.db.executemany("INSERT INTO editions VALUES (?,'final',?,'')", [(1, ""), (2, "2027-01-01")])

    def of(self, land, kind="city", id="id/riverton"):
        self.db.executemany("INSERT INTO observations VALUES (7,?,?,?,?,?)", [(measure, code, 2 if edition == 3 else 1, value, 1 if edition == 3 else edition) for measure, code, value, edition in land])
        with mock.patch.object(legislature, "chambers", lambda: TWO):
            fact = legislature.Seats(self.db).of(mock.Mock(id=id, state="id", kind=kind, **{"name": "x"}, ) if kind == "tribe" else Place(id, kind), 7)
        return fact and fact["say"]

    def test_one_district(self):
        self.assertEqual(self.of([(1, 1, 5, 1), (2, 1, 5, 1)]), "In the Idaho Senate, Ana Lee represents Riverton (District 1). In the Idaho House, Person 1a and Person 1b represent "
                         "Riverton (District 1). As of December 24, 2026. Those terms end on January 1, 2027.")

    def test_a_split_town_and_an_empty_seat(self):
        self.assertIn("Riverton is split between 2 districts: District 1 (Ana Lee) with 75% of its land and District 2 (an empty seat) with 25%.", self.of([(1, 1, 3, 1), (1, 2, 1, 1)]))

    def test_people_sit_for_the_older_lines_until_the_new_ones_start(self):
        said = self.of([(2, 1, 5, 2), (2, 2, 5, 3)])
        self.assertIn("Person 1a and Person 1b", said)
        self.assertNotIn("Person 2a", said)

    def test_a_whole_state(self):
        self.assertTrue(self.of([], "state", "id").startswith("The Idaho Senate has 2 seats: 1 Republican and 1 empty. The Idaho House has 4 seats."))

    def test_a_towns_folder_never_speaks_for_its_state(self):
        self.db.execute("INSERT INTO sources(pk,id,url,retrieved) VALUES (2,'id/riverton/officials-legislature','https://example.org','2026-12-24')")
        self.db.execute("INSERT INTO entries VALUES (2,'upper-16001',7,'officials','2025-01-01','2027-01-01','State Senator, District 1. Democrat.','An Impostor','done','','','')")
        self.assertNotIn("Impostor", self.of([(1, 1, 5, 1)]))

    def test_nothing_to_say(self):
        self.assertIsNone(self.of([]))


def Place(id, kind):
    place = mock.Mock(id=id, state="id", kind=kind)
    place.name = "Idaho" if kind == "state" else "Riverton"
    return place


if __name__ == "__main__":
    unittest.main()
