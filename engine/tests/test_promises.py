"""What the front pages say about the project, held against what is so. A number here comes from the folders, and a promise
that needs the owner's token, or somebody else's agent, says so."""

import csv
import re
import sqlite3
import sys
import unittest
from collections import Counter
from pathlib import Path

from engine import answers, source

ROOT = Path(__file__).resolve().parents[2]
PAGES = ("README.md", "AGENTS.md", "CONTRIBUTING.md", "docs/vision.md", "docs/owner.md", "skills/add-a-place/SKILL.md", "site/public/start.md",
         "site/src/pages/build.astro", "site/src/pages/send.astro", "site/src/pages/about.astro", "site/src/country/words.ts")
NEVER = {
    r"(?:map|site|page|pages|MCP|agents)[^.]{0,60}updates? by (?:themselves|itself)": "Publishing waits for a maintainer until the owner adds a token.",
    r"\bOne person decides\b": "Merging can be switched on for clear records.",
    r"Nothing merges by itself": "It can, once the owner writes `auto on`.",
    r"(?:it|and) works for somebody else\b": "Nobody knows whose agent will read.",
    r"second agent[^.]{0,40}\breads (?:it|every|the document) (?:cold|new|again)": "A record can go in before anybody has read it.",
    r"found and opened \[?\d+": "Not every file on the list could be opened.",
}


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

    def test_the_readme_counts_washington_as_it_is(self):
        text = (ROOT / "README.md").read_text(encoding="utf-8")
        answers = len(list((ROOT / "places/wa/answers").glob("*/page.md")))
        self.assertIn(f"[{answers} answered questions]", text)
        sources = len([p for p in (ROOT / "places/wa").rglob("source.json")])
        self.assertIn(f"{sources} local sources", text)

    def test_live_json_and_the_map_count_the_same_lights(self):
        """live.json once counted 20 places that have closed, and the map didn't."""
        sys.path.insert(0, str(ROOT / ".github" / "ci"))
        self.addCleanup(sys.path.remove, str(ROOT / ".github" / "ci"))
        import live
        with sqlite3.connect(f"file:{answers.HOMES['us'].db}?mode=ro", uri=True) as db:
            shown, = db.execute("SELECT count(*) FROM places p JOIN cards c ON c.id=p.id WHERE p.active=1 AND json_extract(c.json,'$.lit')>0").fetchone()
        self.assertEqual(sum(live.tally(source.folders()).values()), shown)


if __name__ == "__main__":
    unittest.main()
