import json
import re
import unittest

from engine import check, online, read, registry, report, source, words
from engine.tests import test_counts

WATER = ["Cook", "9001", "Metropolitan Water Reclamation", "Water", 1, 727_500_000, 1]


class Words(test_counts.Counts):
    """The same forty school districts. A program counts who is first and who is missing, and an author writes."""

    def setUp(self):
        super().setUp()
        self.meta["leaves_out"] = "Taxes for debt."
        ranked = sorted(self.lines, key=lambda id: -self.lines[id][5])
        self.first, self.second, self.last = (registry.place(id).name for id in (*ranked[:2], ranked[-1]))
        self.most, self.next = (test_counts.counts._show(self.lines[id][5], "usd").replace(".0 ", " ") for id in ranked[:2])
        self.asks("Which school district billed the most?", f"{self.first}, with {self.most}.")

    def asks(self, asks, answers):
        self.meta["headline"] = {"asks": asks, "answers": answers}

    def shown(self):
        self.book()
        return words.show("il/taxes")

    def looked(self, open_=True):
        """What the checker says: [(level, rule, words)]"""
        s, said = self.book(), []
        with read.tempfile.TemporaryDirectory() as folder:
            papers = read.Papers(s, folder)
            papers.open(list(papers.docs))
            if not open_:
                papers.opened = {doc: (None, "") for doc in papers.docs}
            self.vouched = words.look_over(s, papers, lambda level, rule, line, says, *_: said.append((level, rule, says)))
        return said

    def test_who_is_first_and_who_is_next(self):
        shown = self.shown()
        self.assertIn(f"1. {self.first}: {self.most} in 2025. That is first of 40. Next is {self.second}, with {self.next}. Half of them are under ", shown)
        self.assertTrue(shown.endswith("Done. Every number holds, and nothing is missing that the count knows of. Read both aloud once."), shown[-300:])
        self.assertEqual(self.looked(), [])

    # Whoever did everything right doesn't have to write something false to get through.

    def much(self):
        return [(level, rule, says) for level, rule, says in self.looked() if "how much is missing" in says or rule == "words-much"]

    def test_a_sum_of_rates_says_nothing(self):
        """Four of seven senders were made to write "12% of the file is missing". Two of those percents were dollars for each student, added up."""
        self.meta["leaves_out"] = "Two districts outside the state."
        self.others = [["Cook", f"900{n}", f"Outside District {n}", "Unit", 1, 90_000_000, 1] for n in (1, 2)]
        self.assertIn("% of the file", " ".join(says for *_, says in self.much()))
        for about in ({"label": "Spending for each student"}, {"label": "Median household income"}, {"label": "Spending", "definition": "What was spent, divided by the number of students."}):
            self.meta["measures"]["billed"] = {**self.meta["measures"]["billed"], **about}
            self.assertEqual(self.much(), [], about)
            self.assertNotIn("% of the file", self.shown())
            self.assertNotIn("Together:", self.says("missing"))

    def test_a_place_that_the_file_prints_whole_and_in_parts_is_missing_once_or_not_at_all(self):
        self.meta["leaves_out"] = "Nothing that we know of."
        lines, first = dict(self.lines), max(self.lines, key=lambda k: self.lines[k][5])
        self.others = [["", "8001", "Lakes North", "Part", 1, lines[first][5] - 1_234_567, 1], ["", "8002", "Lakes South", "Part", 1, 1_234_567, 1]]
        self.lines = {first: lines[first], **lines}
        self.assertTrue(self.much())
        self.lines = {k: v for k, v in lines.items() if k != first} | {first: lines[first]}          # Its two parts stand right under it, and it is here whole.
        self.assertEqual(self.much(), [])
        self.lines = {k: v for k, v in lines.items() if k != first} | {first: lines[first]}
        a, b, c = [line[5] for line in list(self.lines.values())[-3:]]
        self.others = [["", "8003", "All of the Lakes", "Area", 1, a + b + c, 1]]          # The other way around: the parts are here, and the row under them is their sum.
        self.assertEqual(self.much(), [])
        self.others[0][5] += 1
        self.assertTrue(self.much())

    def test_a_namesake_is_told_apart_from_the_place_that_is_here(self):
        """The list of the largest named a town, and only a district in it was missing. Its author wrote that the town is."""
        name = next(iter(self.lines.values()))[2]
        self.others = [["Cook", "9001", name, "Library district", 1, 90_000_000, 1], ["Cook", "9002", "Forest Preserve", "Park", 1, 80_000_000, 1]]
        for said in (" ".join(says for *_, says in self.looked()), self.shown()):
            self.assertIn('(the file says "Library district")', said)
            self.assertEqual(said.count("(the file says"), said.count("(the file says \"Library district\")"))
        self.assertIn(f'"{name}" (the file says "Library district"), $90.0 million', self.says("missing"))

    def test_an_author_can_say_why_nothing_is_missing(self):
        self.others = [["Cook", "9001", "Forest Preserve", "Park", 1, 90_000_000, 1]]
        self.assertEqual([(level, rule) for level, rule, _ in self.much()], [("fix", "words")])
        self.why = "The forest preserve is a county office, and its money is in the county's row, too."
        (level, rule, says), = self.much()
        self.assertEqual((level, rule), ("look", "words-much"))
        self.assertIn(f'The author says why that isn\'t missing: "{self.why}"', says)
        self.assertNotIn("online-words-much", report.MILD)          # Somebody has to look whether it is so.
        s = read.load("il/taxes")
        self.assertIn(f'The author says why that isn\'t missing: "{self.why}" Is it so?', " ".join(read._already(s, {"kind": "missing", "says": "1 name"}, [])))
        self.why = "Because."
        self.assertEqual([level for level, *_ in self.much()], ["fix"])

    def test_it_changes_nothing(self):
        self.book()
        before = (source.PLACES / "il/taxes/source.json").read_bytes()
        words.show("il/taxes")
        self.assertEqual((source.PLACES / "il/taxes/source.json").read_bytes(), before)

    def test_a_larger_one_that_isnt_here(self):
        self.others = [WATER, ["Cook", "9002", "FOREST PRES", "Park", 1, 147_600_000, 1]]
        shown = self.shown()
        self.assertIn("2. ! Metropolitan Water Reclamation (Cook County) ($728 million) and Forest Pres (Cook County) ($148 million) have more in the official file, and no place here matches those names.", shown)
        self.assertIn("! 2 names in the official file are matched to no place, so their numbers aren't here, for 2025. Together: $875 million, ", shown)
        self.assertIn("The largest: Metropolitan Water Reclamation (Cook County) ($728 million); Forest Pres", shown)
        self.assertTrue(shown.endswith('Fix: "leaves_out" doesn\'t say how much is missing. See 4.\nNot said yet: 2.'), shown[-200:])
        self.assertEqual({(level, rule) for level, rule, _ in self.looked()}, {("look", "words-unsaid"), ("fix", "words")})
        self.asks("Which school district billed the most?", f"{self.first}, with {self.most}. Not counted here: the water reclamation district, which billed $728 million.")
        self.meta["leaves_out"] = "Two bodies that aren't schools, with $875 million together. One is the metropolitan water reclamation district."
        self.assertEqual(self.looked(), [])
        self.assertEqual(self.vouched, ["$728 million"])      # No figure here has it, and the count does.

    def test_no_sentence_is_refused_for_how_it_is_put(self):
        self.others = [[*WATER[:5], 1_000_000, 1]]
        for asks, answers in (("Who bills whom?", "Nobody knows."), ("Is it a lot?", "It depends."), ("How much?", f"{self.most}, and that is only one district.")):
            self.asks(asks, answers)
            self.assertNotIn("fix", {level for level, *_ in self.looked()}, answers)

    def test_a_number_that_nobody_counted_is_refused(self):
        self.asks("Which school district billed the most?", f"{self.first}, with $999 million.")
        self.assertEqual([(level, rule) for level, rule, _ in self.looked()], [("fix", "words")])
        self.assertIn('Fix: "$999 million" in the headline is in no figure here and in no count.', self.shown())
        self.assertEqual({level for level, *_ in self.looked(open_=False)}, {"look"})                          # Nobody could count again, so it waits for a look and isn't refused.
        self.asks("Which school district billed the most?", f"{self.first}, with {self.most}.")
        self.others = [[*WATER[:5], 1_000_000, 1]]
        self.meta["leaves_out"] = "About 300 districts we couldn't match, with $2.9 billion."
        self.assertEqual([says.split(" in ")[0] for level, _, says in self.looked() if level == "fix"], ['"300"', '"$2.9 billion"'])

    def test_a_headline_that_our_own_figures_speak_against(self):
        self.asks("Which school district billed the most?", f"{self.second}, with {self.next}.")
        self.assertEqual([(level, rule) for level, rule, _ in self.looked()], [("look", "words")])
        self.assertIn(f"{self.first} comes first in 2025, with {self.most}, and not {self.second}.", self.looked()[0][2])
        self.assertIn("Fix: the figures say something else. See 1.", self.shown())

    def test_another_places_number_stands_for_nothing(self):
        self.asks("How much did it bill?", f"{self.first} billed {self.next}.")
        self.looked()
        self.assertEqual(self.vouched, [])

    def test_only_a_document_that_the_count_needs_makes_it_lenient(self):
        self.asks("Which school district billed the most?", f"{self.first}, with $999 million.")
        s, said = self.book(), []
        s.proof["documents"].append({"id": "extra", "url": "https://tax.illinois.gov/gone.pdf", "sha256": "a" * 64})
        with read.tempfile.TemporaryDirectory() as folder:
            papers = read.Papers(s, folder)
            papers.open(["book"])
            papers.docs["extra"] = s.proof["documents"][-1]
            papers.opened["extra"] = (None, "")
            words.look_over(s, papers, lambda level, rule, *_: said.append((level, rule)))
        self.assertEqual(said, [("fix", "words"), ("look", "words-unopened")])

    def test_the_largest_city_is_not_the_first_by_its_rate(self):
        for asks, answers in ((f"What does {self.second} bill?", f"{self.next}. It is one of the largest cities."), ("What do districts spend the most on?", f"Schools. {self.second} gave {self.next}.")):
            self.asks(asks, answers)
            self.assertEqual([x for x in self.looked() if "comes first" in x[2]], [], asks)

    def test_an_answer_that_says_who_is_first_is_compared(self):
        for answers in (f"{self.second} bills the most, {self.next}.", f"{self.second}, with {self.next}, is first."):
            self.asks("How much do school districts bill?", answers)
            self.assertIn(f"{self.first} comes first", " ".join(says for _, _, says in self.looked()), answers)

    def test_a_number_out_of_the_document_may_stand_beside_the_counts_own(self):
        self.others = [WATER]
        self.meta["leaves_out"] = "One water district, with $728 million. The state's notes say $55 million of that is late."
        self.assertEqual([rule for _, rule, says in self.looked() if "$55 million" in says], ["words-uncounted"])
        self.assertNotIn("online-words-uncounted", report.MILD)                 # It isn't refused, and somebody has to look at it.
        self.meta["leaves_out"] = "A water district. The state's notes say $55 million of that is late."
        self.assertEqual([(level, rule) for level, rule, says in self.looked() if "$55 million" in says], [("fix", "words")])

    def test_covers_can_say_that_places_are_missing(self):
        """Texas says "247 of the 254 counties" there, and was told that nobody hears of the seven others. One number alone doesn't say of how many."""
        point = words.Point("7 of the 254 counties we know have no number here.", (("number", 7.0), ("number", 254.0), ("number", 247.0)))
        for covers, says in (("Rates of 1,080 cities and 247 of the 254 counties.", True), ("Rates of 247 counties.", False), ("Rates of 1,080 cities, 247 of the 312 districts.", False), ("", False)):
            self.assertEqual(words._in_covers(point, covers), says, covers)

    def test_several_counties_in_the_middle_of_a_sentence_hide_nothing(self):
        for text, hides in (("In a city that reaches into several counties, the total can differ.", False), ("FBI counts for some places differ.", False), ("Some water districts.", True), ("Debt, and many small towns.", True), ("Bodies, such as several fire districts.", True)):
            self.assertEqual(bool(words.VAGUE.search(text)), hides, text)

    def test_a_row_that_holds_two_cities_makes_no_claim(self):
        """Wisconsin numbers its cities anew in each county."""
        s = self.book()
        with read.tempfile.TemporaryDirectory() as folder:
            papers = read.Papers(s, folder)
            book = test_counts.counts.read(s, lambda doc: papers.path(doc)[0], papers.folder)
        figure = s.figures[0]
        self.assertTrue(words._ours(book, figure))
        next(r for r in book.rows if r.place == figure["place"]).values["billed"] *= 2
        self.assertFalse(words._ours(book, figure))

    def test_a_point_is_marked_until_it_is_said(self):
        self.others = [WATER]
        self.assertIn("2. ! Metropolitan Water", self.shown())
        self.asks("Which school district billed the most?", f"{self.first}, with {self.most}. The water reclamation district billed $728 million.")
        self.assertIn("2. (said) Metropolitan Water", self.shown())

    def test_a_sentence_that_nobody_would_say(self):
        self.asks("Which school district billed the most?", f"{self.first}: {self.most}; {self.second}: {self.next}.")
        self.assertIn("Say it aloud: nobody speaks in colons and semicolons.", self.shown())
        self.assertEqual(self.looked(), [])

    def test_a_word_that_hides_a_number(self):
        self.others = [["Cook", f"9{n:03}", f"Water District Number {n}", "Water", 1, 10_000 * n, 1] for n in range(1, 31)]
        self.meta["leaves_out"] = "Some water districts."
        self.assertIn('"Some water districts" hides a number. 30 names in the official file are matched to no place, so their numbers aren\'t here, for 2025. Together: $4.7 million', self.looked()[0][2])
        self.assertIn('Fix: "Some water districts" hides a number. See ', self.shown())
        self.meta["leaves_out"] = "30 water districts, some districts of which are small."
        self.assertEqual([x for x in self.looked() if x[0] == "fix"], [])

    def test_rules_years_and_names_are_no_counts(self):
        for text in ("Payments under $25,000.", "Classes of 10 or fewer.", "3 years of city taxes.", "9 kinds of districts.", "Fiscal years 2023 to 2025.", "Junior College 508, which has its own tax.", "Community High School District 218.", "Grades 3 to 8."):
            self.assertEqual(words._claims(text), [], text)
        self.assertEqual([c[0] for c in words._claims("1,044 of 6,028 governments, with $2.9 billion, and 12 other cities.")], ["1,044", "6,028", "$2.9 billion", "12"])

    def test_a_range_that_names_nobody(self):
        amounts = sorted(line[5] for line in self.lines.values())
        self.asks("How much does a school district bill?", f"From ${amounts[0]:,} to ${amounts[-1]:,}.")
        self.assertRegex(self.shown(), rf"1\. It runs from \$\S+(?: million)? in {re.escape(self.last)} to \$\S+ million in {re.escape(self.first)}, in 2025\. Half of the 40 are under ")

    def test_one_places_number_beside_an_earlier_year(self):
        one = next(iter(self.lines))
        self.extra = [[one, "billed", "", "tax_year", "2024", "1000000", "final", "", ""]]
        self.asks(f"How much did {registry.place(one).name} bill?", f"${self.lines[one][5]:,}.")
        self.assertRegex(self.shown(), rf"1\. {re.escape(registry.place(one).name)}: \$\S+ million in 2025; \$1 million in 2024\.")

    def test_nobody_who_may_be_a_person_is_named(self):
        self.others = [["Cook", "9001", "Mary Johnson", "", 1, 900_000_000, 1], ["Cook", "9002", "x|Mary|Johnson", "", 1, 800_000_000, 1]]
        shown = self.shown()
        self.assertNotIn("Johnson", shown + " ".join(says for *_, says in self.looked()))
        self.assertIn("2 names in the official file", shown)

    def test_a_record_without_an_official_table_is_never_refused(self):
        self.asks("Which school district billed the most?", f"{self.first}, with $999 million.")
        self.meta["leaves_out"] = "12 cities, with $5 million."
        book = self.book
        def without(**files):
            book(**files)
            self.proof.pop("replay")
            self.write("il/taxes", **files)
            return read.load("il/taxes")
        self.book = without
        self.assertEqual([(level, rule) for level, rule, _ in self.looked()], [("look", "words")])

    def test_the_checker_lets_a_counted_number_pass(self):
        self.others = [WATER]
        self.asks("Which school district billed the most?", f"{self.first}, with {self.most}. The water reclamation district billed $728 million.")
        self.book()
        result = check.check(source.PLACES / "il/taxes")
        self.assertEqual([f.rule for f in result.looks if "$728 million" in f.says], ["headline"])
        online.check(result)
        self.assertEqual([f.rule for f in result.looks if f.says.startswith('The headline says "$728 million"')], ["settled"])

    def test_abbreviations_are_written_out_and_a_sure_place_has_our_name(self):
        row = lambda **k: test_counts.counts.Row(**{"id": "1", "place": "", "period": "2025", **k})
        self.assertEqual(words.called(row(name="GREATER CHICAGO METRO SAN DIST")), "Greater Chicago Metropolitan Sanitary District")
        self.assertEqual(words.called(row(name="Jc 508", county="Cook")), "Junior College 508 (Cook County)")
        self.assertEqual(words.called(row(id="Special District|Consolidated Fire Protection District|Los Angeles", name="x")), "Consolidated Fire Protection District (Los Angeles County)")
        self.assertEqual(words.called(row(name="U 10", sure="il/schools/potomac")), "Potomac Community Unit School District 10")


class Lines(test_counts.Lines):
    def test_a_line_that_the_author_names_keeps_its_numbers(self):
        """Naming a line made it vanish from the count, and then the program refused the amount it had just given."""
        for id in list(self.each)[:4]:
            self.each[id].update(L1=0, L2=0, L3=41_000_000)
        self.meta.pop("headline")
        s = self.book()
        def problems(text):
            s.meta["leaves_out"] = text
            with read.tempfile.TemporaryDirectory() as folder:
                papers = read.Papers(s, folder)
                papers.open(list(papers.docs))
                found = words.count(s, papers)
                return next(p for p in found.out if "a line of its own" in p.says), [p.kind for p in words.problems(s, found)]
        point, before = problems("Debt.")
        amount = re.search(r"it: (\$[\d.,]+(?: \w+)?) for (\d+) places", point.says)
        name = re.match(r'"([^"]+)"', point.says)[1]
        self.assertIn("unsaid", before)
        self.assertEqual(problems(f"{name}, a line of its own: {amount[1]} for {amount[2]} places."), (point, []))


for case in (Words, Lines):
    for name in [n for n in dir(test_counts.Lines) if n.startswith("test_")]:
        if name not in case.__dict__:
            setattr(case, name, None)


if __name__ == "__main__":
    unittest.main()
