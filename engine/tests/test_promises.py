"""What the front pages say about the project, held against what is so. A number here comes from the folders, and a promise
that needs the owner's token, or somebody else's agent, says so."""

import csv
import json
import re
import sqlite3
import sys
import unittest
from collections import Counter
from pathlib import Path

from engine import answers, source
from engine.tests import built

ROOT = Path(__file__).resolve().parents[2]
PAGES = ("README.md", "AGENTS.md", "CONTRIBUTING.md", "docs/vision.md", "docs/owner.md", "skills/add-a-place/SKILL.md", "docs/start.md",
         "site/src/pages/build.astro", "site/src/pages/send.astro", "site/src/pages/about.astro", "site/src/country/words.ts")
NEVER = {
    r"(?:map|site|page|pages|MCP|agents)[^.]{0,60}updates? by (?:themselves|itself)": "Publishing waits for a maintainer until the owner adds a token.",
    r"\bOne person decides\b": "Merging can be switched on for clear records.",
    r"Nothing merges by itself": "It can, once the owner writes `auto on`.",
    r"(?:it|and) works for somebody else\b": "Nobody knows whose agent will read.",
    r"second agent[^.]{0,40}\breads (?:it|every|the document) (?:cold|new|again)": "A record can go in before anybody has read it.",
    r"found and opened \[?\d+": "Not every file on the list could be opened.",
}

# One wrong number for each mistake in docs/made-twice.md, as it stood on December 25, 2026.
WRONG = (
    ("il/taxes-sales-rates", "il/orland-park", "total", "", "2027-Q1", "8.5"),
    ("mo/taxes-sales-rates", "mo/prathersville", "total", "", "2026-Q4", "5.975"),
    ("nj/budget", "nj/swedesboro", "levy", "", "FY2025", "3639231.61"),
    ("ny/taxes-schools", "ny/schools/elmont-union-free", "levy", "", "2023-24", "113949717"),
    ("tx/taxes-debt", "tx/districts/sienna-mud-5", "owed", "", "FY2025", "9375000"),
    ("wa/lawsuits-payouts", "wa", "lawsuit_payouts", "Corrections", "FY2022", "9578269"),
    ("wa/results-crime", "wa/okanogan-county", "crime_nibrs", "Property crime", "2023", "184"),
    ("wa/results-crime", "wa/pullman", "crime_nibrs", "Larceny", "2016", "153"),
    ("wa/results-other-offenses", "wa/pullman", "crime_other", "Fraud", "2016", "21"),
    ("wa/results-schools", "wa/schools/central-valley", "student_graduation", "", "2021-22", "5.7889822596"),
    ("wa/taxes-property", "wa/vancouver", "property_tax_own_rate", "", "2024", "4.25792"),
    ("wa/taxes-property-votes", "wa/king-county", "property_tax_by_approval", "Other increases voters approved, billed on their own line", "2025", "1145525892"),
    ("wa/taxes-sales-rates", "wa/snohomish-county", "total", "", "2026-Q4", "9.3"),
    ("us/about-federal-money", "tx", "loans", "Veterans' homes", "FY2025", "5174055596.40"),
    ("us/elections-run", "ct/east-hartford-town", "voted", "", "2024", "36318"),
    ("us/elections-run", "in", "mail_returned", "", "2024", "1607247"),
    ("us/results-crime", "ca/los-angeles", "police_property", "", "2024", "56335"),
    ("us/results-crime", "ca/oakland", "police_violent", "", "2023", "15490"),
    ("us/results-drinking-water", "az", "systems", "", "2026-09", "746"),
    ("us/results-drinking-water", "ok/duncan", "people_served", "", "2026-09", "6426"),
    ("us/spending-governments", "nc/boone", "spending", "", "FY2024", "5832000"),
    ("us/spending-schools", "ct/danbury", "debt", "", "2023-24", "0"),
    ("us/spending-schools", "in/schools/mitchell", "current", "", "2023-24", "36745"),
    ("us/spending-schools", "ne", "local", "", "2023-24", "1164342000"),
    ("us/spending-schools", "ny/schools/greenport-union-free", "debt", "", "2023-24", "4210000"),
    ("us/spending-schools", "tx/schools/ysleta", "debt", "", "2023-24", "33015000"),
    ("us/spending-who-spends-it", "fl/lee-county", "spent", "Special districts", "FY2022", "449037000"),
    ("us/taxes-who-gets-it", "mn/hennepin-county", "levied", "Special districts", "2026", "338824024"),
    ("us/taxes-who-gets-it", "tx/collingsworth-county", "levied", "Community college", "2024", "1256060"),
)
# These two stay in the Census Bureau's file as they are. The place's page said them as if they were so.
SAID = (("us/spending-governments", "tx/hereford", "$923 million"), ("us/spending-governments", "nj/old-bridge-township", "$203 million in property tax"))


def still_wrong(name, place, measure, category, period, value) -> bool:
    """The number stands there as before. Nobody knows the right one for Central Valley, so a note is its correction, Snohomish needs its second
    rate beside the first, and a county's total without its sheriff can stay when it isn't called final."""
    s = source.read(ROOT / "places" / name, figures=False)
    here = {r["category"]: r for r in source.rows(s.folder, s.meta) if (r["place"], r["measure"], r["period"]) == (place, measure, period)}
    noted = name == "wa/results-schools" and any((n.get("place"), n.get("measure"), n.get("period")) == (place, measure, period) for n in s.notes)
    beside = name == "wa/taxes-sales-rates" and len(here) > 1
    marked = name == "wa/results-crime" and category in here and here[category]["status"] != "final"
    return category in here and float(here[category]["value"]) == float(value) and not noted and not beside and not marked


def far_away(name) -> bool:
    """A large national file that isn't on this computer. Nobody has to download it for a test."""
    files = source.read(ROOT / "places" / name, figures=False).meta.get("files")
    return bool(files) and not source.cache_path(files).is_file()


def on_the_page(place, words) -> bool:
    """Does the place's page say it, in the database that the build made?"""
    with sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True) as db:
        return any(words in text for text, in db.execute("SELECT f.json FROM facts f JOIN places p ON p.pk=f.place WHERE p.id=?", (place,)))


class PromiseTest(unittest.TestCase):
    def test_no_page_promises_what_does_not_happen(self):
        for page in PAGES:
            text = " ".join((ROOT / page).read_text(encoding="utf-8").split())
            for promise, why in NEVER.items():
                self.assertNotRegex(text, promise, f"{page}: {why}")

    def test_what_the_readme_says_of_the_statewide_files_holds(self):
        """Round words, because an exact count would stop everybody who adds a file to the list."""
        access = Counter(r["access"] for f in (ROOT / "registry" / "wanted").glob("*.csv") for r in csv.DictReader(f.open(encoding="utf-8")))
        text = (ROOT / "README.md").read_text(encoding="utf-8")
        for said in ("[more than 500 statewide files]", "Most are open to anyone.", "A few dozen refuse programs or want a sign-in"):
            self.assertIn(said, text)
        total, closed = sum(access.values()), access["refused"] + access["asks not to"] + access["sign-in"]
        self.assertGreater(total, 500)
        self.assertGreater(access["open"], total / 2)
        self.assertTrue(24 <= closed < 100, closed)

    def test_the_front_pages_say_how_much_the_checks_miss_as_the_site_does(self):
        """The README once said 98 in 100, from simple mistakes, while the site's About page said that a hard test missed 6 of 21."""
        tests = json.loads((ROOT / "site/src/country/tested.json").read_text(encoding="utf-8"))
        hard, simple = tests["hard"][0], tests["simple"]
        for page in ("README.md", "CONTRIBUTING.md"):
            text = (ROOT / page).read_text(encoding="utf-8")
            self.assertIn(f"caught {hard['found']} of {hard['serious']} serious ones and missed {hard['serious'] - hard['found']}", text, page)
        self.assertNotIn(" in 100", (ROOT / "README.md").read_text(encoding="utf-8"), "The easy test alone sounds better than we are.")
        self.assertIn(f"of {simple['planted']} that we planted, the checks flagged {round(100 * (simple['refused'] + simple['warned']) / simple['planted'])} in 100", text)

    def test_the_page_calls_a_mistake_corrected_only_when_the_wrong_number_is_gone(self):
        again = json.loads((ROOT / "site/src/country/tested.json").read_text(encoding="utf-8"))["again"]
        self.assertEqual((again["mistakes"], again["wrong"]), (len(WRONG) + len(SAID), len({w[0] for w in (*WRONG, *SAID)})))
        hidden = [w for w in WRONG if far_away(w[0])]
        left = [w for w in WRONG if w not in hidden and still_wrong(*w)]
        built_here = answers.DB.with_name("us.db").is_file()
        left += [w for w in SAID if built_here and on_the_page(*w[1:])]
        unknown = [*hidden, *(() if built_here else SAID)]          # Whoever has no build can't see what the pages say. The build on GitHub does.
        most = again["mistakes"] - len(left)
        self.assertTrue(most - len(unknown) <= again["corrected"] <= most,
                        f"{most - len(unknown)}{f' to {most}' * bool(unknown)} are corrected. Write the number after \"corrected\" in site/src/country/tested.json. These still stand: " + "; ".join(" ".join(w) for w in left)
                        + ("" if not unknown else ". Not seen from here: " + "; ".join(" ".join(w) for w in unknown)))

    def test_every_page_tells_the_second_tables_alike(self):
        again = json.loads((ROOT / "site/src/country/tested.json").read_text(encoding="utf-8"))["again"]
        said = {"docs/made-twice.md": (f"**{again['wrong']} of the {again['tables']} had a serious mistake.**", f"{again['mistakes']} in all", f"only {again['shown']} of them", f"{again['numbers']:,} numbers"),
                "README.md": (f"{again['tables']} of our own tables", f"{again['wrong']} had a serious mistake"),
                "CONTRIBUTING.md": (f"{again['tables']} of our own tables", f"{again['wrong']} had a serious mistake")}
        for page, words in said.items():
            for word in words:
                self.assertIn(word, (ROOT / page).read_text(encoding="utf-8"), page)

    def test_the_readme_counts_washington_as_it_is(self):
        text = (ROOT / "README.md").read_text(encoding="utf-8")
        answers = len(list((ROOT / "places/wa/answers").glob("*/page.md")))
        self.assertIn(f"[{answers} answered questions]", text)
        sources = len([p for p in (ROOT / "places/wa").rglob("source.json")])
        # A record that somebody adds changes no other file, so the README names no exact count.
        self.assertGreater(sources, int(re.search(r"over (\d+) local sources", text)[1]))

    @built.whole("us")
    def test_live_json_and_the_map_count_the_same_lights(self):
        """live.json once counted 20 places that have closed, and the map didn't."""
        sys.path.insert(0, str(ROOT / ".github" / "ci"))
        self.addCleanup(sys.path.remove, str(ROOT / ".github" / "ci"))
        import live
        with sqlite3.connect(f"file:{answers.DB.with_name('us.db')}?mode=ro", uri=True) as db:
            shown, = db.execute("SELECT count(*) FROM places p JOIN cards c ON c.id=p.id WHERE p.active=1 AND json_extract(c.json,'$.lit')>0").fetchone()
        self.assertEqual(sum(live.tally(source.folders()).values()), shown)


if __name__ == "__main__":
    unittest.main()
