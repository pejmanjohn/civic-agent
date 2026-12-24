"""story.md must reject what would put a wrong or confusing slide in front of a reader."""

import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import answers as A  # noqa: E402
from story import read_story  # noqa: E402


def money(value):
    return A.Figure(value, "usd", "June 2025", "test", "")


FIGURES = {
    "high": money(6e9), "start": money(5e9), "gap": money(3e9), "moved": money(1e9), "end": money(3e9), "short": money(2e9),
    "days_high": A.Figure(79, "count", "2022", "test", ""), "days_low": A.Figure(4, "count", "2027", "test", ""),
    "care": A.Figure(45, "percent", "2025", "test", ""), "schools": A.Figure(27, "percent", "2025", "test", ""),
}
CHARTS = {
    "left": A.Chart("columns", "Left each June", "usd", [A.Series("Left", [A.Point("2022", 6e9), A.Point("2025", 3e9), A.Point("2028", -2e9)])], ["test"]),
    "both": A.Chart("columns", "In and out", "usd", [A.Series(name, [A.Point("2022", a), A.Point("2025", b)]) for name, a, b in (("In", 5e9, 6e9), ("Out", 4e9, 8e9))], ["test"], noun="Year"),
    "one": A.Chart("columns", "In", "usd", [A.Series("In", [A.Point("2022", 5e9), A.Point("2025", 6e9)])], ["test"]),
    "growth": A.Chart("bars", "Growth", "percent", [A.Series("Growth", [A.Point("Spending", 59), A.Point("Inflation", 35)])], ["test"]),
}
STORY = """Source: state budget records
Teaser: From {high} to {short} short.
Picture: 2

## Why is there a deficit?
[cover: left]
Label: Left each June

## It had a lot of money.
[level: high]
From: 2022
Ground: paper
Label: left in June

## Then it ran a deficit.
[columns: left]
Label: Left each June
Mark: below zero

## Then more went out than came in.
[gap: both]
Label: Blue is the deficit
Mark: 2022, 2025

## It still had money.
[steps]
Ask: What was left?
? Nothing: Not quite.
* Billions: Yes.
? Less than nothing: Not yet.
- {start}: At first
- less {gap}: The deficit
- plus {moved}: Moved in
- {end}: At the end

## Was it inflation? Only partly.
[bars: growth]
Label: Growth
Mark: Spending
Against: Inflation
Rest: more than inflation

## Where did it go?
[dollar]
Label: Of each extra dollar
- {care}: Care
- {schools}: Schools
- rest: Everything else

## It would last {days_low} days.
[count: days_low of days_high]
Ground: ink
Ask: How long would it last?
Label: One square is one day
Unit: days
Key: left / gone

## It would run out.
[short: short of high]
From: left
Label: short

## Spending outgrew taxes.
[answer]
Lawmakers need a plan.
"""


class StoryTest(unittest.TestCase):
    def read(self, text):
        def fail(line, reason):
            raise A.AnswerError(f"story.md:{line}: {reason}")

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "story.md"
            path.write_text(text, encoding="utf-8")
            figures = {**FIGURES, "end": FIGURES["end"]}
            return read_story(path, figures, CHARTS, fail)

    def rejects(self, expected, old, new):
        self.assertEqual(STORY.count(old), 1, f"the test story has no single {old!r}")
        with self.assertRaisesRegex(A.AnswerError, expected):
            self.read(STORY.replace(old, new))

    def test_a_good_story_is_read(self):
        story, prose = self.read(STORY)
        self.assertEqual([s["show"] for s in story["slides"]],
                         ["cover", "level", "columns", "gap", "steps", "bars", "dollar", "count", "short", "answer"])
        self.assertEqual(story["picture"], 1)
        self.assertEqual(story["slides"][2]["mark"], ["2028"])
        # The ground stays until the story turns.
        self.assertEqual([s["ground"] for s in story["slides"]], ["ink", *["paper"] * 6, *["ink"] * 3])
        self.assertIn((STORY.splitlines().index("? Nothing: Not quite.") + 1, "Not quite."), prose)

    def test_a_story_uses_only_what_its_page_has(self):
        self.rejects("name a figure of this page", "[level: high]", "[level: higher]")
        self.rejects("name a chart of this page", "[cover: left]", "[cover: right]")
        self.rejects("Use labels from the chart", "Mark: Spending", "Mark: Taxes")
        self.rejects("Write each row", "- {care}: Care", "- {cares}: Care")

    def test_sums_have_to_come_out(self):
        self.rejects("do not add up", "- plus {moved}: Moved in\n", "- plus {start}: Moved in\n")
        self.rejects("from the largest to the smallest", "- {care}: Care\n- {schools}: Schools", "- {schools}: Schools\n- {care}: Care")
        self.rejects("two figures in the same unit", "[short: short of high]", "[short: short of days_high]")
        self.rejects("up to 120 squares", "[count: days_low of days_high]", "[count: days_high of days_low]")

    def test_a_slide_makes_sense_by_itself(self):
        self.rejects("needs Label", "From: 2022\nGround: paper\nLabel: left in June", "From: 2022\nGround: paper")
        self.rejects("needs Rest", "Rest: more than inflation\n", "")
        self.rejects("Say what to look at", "[answer]\n", "")
        self.rejects("needs a sentence", "Lawmakers need a plan.\n", "")

    def test_two_years_are_compared_in_two_amounts(self):
        self.rejects("two series over the same years", "[gap: both]", "[gap: one]")
        self.rejects("takes the years to compare", "Mark: 2022, 2025", "Mark: 2025")
        self.rejects("Use labels from the chart", "Mark: 2022, 2025", "Mark: 2022, 2031")

    def test_a_guess_can_be_answered(self):
        self.rejects("one of them right", "? Nothing: Not quite.", "* Nothing: Not quite.")
        self.rejects("Offer three guesses", "? Less than nothing: Not yet.\n", "")
        self.rejects("never on two slides in a row", "## Where did it go?\n[dollar]", "## Where did it go?\n[dollar]\nAsk: Which got the most?")
        self.rejects("at most twice", "## Was it inflation? Only partly.", "## What got the most?\n[level: high]\nLabel: x\n\n## Which?\n[dollar]\nLabel: x\nAsk: Which?\n- {care}: Care\n- {schools}: Schools\n- rest: Else\n\n## Was it inflation? Only partly.")

    def test_squares_can_be_money(self):
        count = "[count: days_low of days_high]\nGround: ink\nAsk: How long would it last?\nLabel: One square is one day\nUnit: days"
        money = count.replace("days_low of days_high", "gap of high").replace("Unit: days", "Unit: $100 million")
        for show, each in ((money, 1e8), (money.replace("[count: gap of high]", "[grow: high from gap]"), 1e8), (money.replace("$100 million", "$1 billion"), 1e9)):
            story, _ = self.read(STORY.replace(count, show))
            self.assertEqual(story["slides"][7]["each"], each)
        self.rejects("what one square stands for", count, money.replace("Unit: $100 million", "Unit: days"))
        self.rejects("up to 120 squares", count, money.replace("$100 million", "$10 million"))
        self.rejects("an amount that got bigger", count, money.replace("[count: gap of high]", "[grow: gap from high]"))

    def test_the_story_opens_and_ends_the_same_way(self):
        self.rejects("opens with", "[cover: left]", "[columns: left]\nMark: 2028")
        self.rejects("Picture: is the number", "Picture: 2", "Picture: 12")
        self.rejects("Start with one line each", "Teaser: From {high} to {short} short.\n", "Teasing: x\n")

    def test_the_rules_of_the_page_reach_its_story(self):
        """A real page is built with one line of its story changed."""
        real, db = A.ANSWERS / "why-washington-has-a-deficit", A.Database()
        with tempfile.TemporaryDirectory() as folder:
            page = Path(folder) / real.name
            shutil.copytree(real, page, ignore=shutil.ignore_patterns("__pycache__"))
            self.assertTrue(A.build_answer(page, db).story["slides"])
            story = (page / "story.md").read_text(encoding="utf-8")
            for bad, why in (("It was $7 billion.", "typed number"), ("It was {nothing_like_it}.", "no figure called"), ("It fell \u2014 fast.", "long dash")):
                (page / "story.md").write_text(story.replace("Many services", bad + " Many services", 1), encoding="utf-8")
                with self.assertRaisesRegex(A.AnswerError, f"story.md:\\d+: .*{why}"):
                    A.build_answer(page, db)


if __name__ == "__main__":
    unittest.main()
