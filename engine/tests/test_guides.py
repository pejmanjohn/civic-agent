"""Every command a guide shows is one ./civic takes, and the first page stays short and plain."""
import io
import re
import shlex
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from engine import cli, session

ROOT = Path(__file__).resolve().parents[2]
HELPER_COSTS = re.compile("|".join(Path(__file__).with_name("helper-costs.txt").read_text(encoding="utf-8").splitlines()), re.I)
START, ADD, KEEP = "docs/start.md", "skills/add-a-place/SKILL.md", "skills/keep-going/SKILL.md"
GUIDES = (START, ADD, KEEP, "AGENTS.md", "README.md", "CONTRIBUTING.md", "docs/keep-going.md", "docs/table.md")
STANDS_FOR = {
    "<source or pull request>": "id/boise/budget", "<the letters you were given>": "a1b2c3","<place>/<record>": "id/boise/budget", "<place>": "id/boise", "<record>": "id/boise/budget", "<file>": "book.pdf", "<the token in take>": "k3v", "<pull request number>": "7", "…": ""}


def commands(text):
    """In a block, words after two spaces explain the command. In a sentence, it stands between backticks. The start page has blocks of indented lines."""
    blocks = re.findall(r"(?ms)^ *```\w*\n(.*?)^ *```", text) + re.findall(r"(?m)^ {4}(\./civic .+)", text) * ("```" not in text)
    lines = [re.split(r" {2,}|\s+#", line.strip())[0] for block in blocks for line in block.splitlines()]
    return [c for c in lines + re.findall(r"`(\./civic [^`]+)`", re.sub(r"(?ms)^ *```.*?^ *```", "", text)) if c.startswith("./civic ")]


class Guides(unittest.TestCase):
    def test_every_command_shown_is_one_it_takes(self):
        seen = 0
        for guide in GUIDES:
            for shown in commands((ROOT / guide).read_text(encoding="utf-8")):
                command = shown
                for words, real in STANDS_FOR.items():
                    command = command.replace(words, real)
                if len(command.split()) == 2 or command.startswith("./civic build"):        # Only its name.
                    self.assertIn(f"\n    {command.split()[1]} ", cli.parser().format_help(), guide)
                    continue
                with self.subTest(guide=guide, command=shown), redirect_stderr(io.StringIO()) as why:
                    try:
                        cli.parser().parse_args(shlex.split(command)[1:])
                    except SystemExit:
                        self.fail(why.getvalue())
                seen += 1
        self.assertGreater(seen, 30)

    def test_each_place_box_has_its_own_name(self):
        owner = {}
        for page in sorted(ROOT.glob("places/*/answers/*/page.md")):
            for name in re.findall(r"(?m)^\[place: ([^\]]+)\]$", page.read_text(encoding="utf-8")):
                self.assertEqual(owner.setdefault(name, page.parent.name), page.parent.name, f"[place: {name}] is in two stories. Give this one its own name.")
        self.assertGreater(len(owner), 5)

    def test_the_first_page_is_short_and_takes_no_side(self):
        self.assertLessEqual(len((ROOT / START).read_text(encoding="utf-8").splitlines()), 42)
        for guide in (START, ADD, KEEP, "docs/keep-going.md", "AGENTS.md"):
            text = (ROOT / guide).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"(?i)[\u2013\u2014]|accountab|transparen|watchdog|taxpayer|democra|turn on your town", guide)

    def test_an_agent_that_reads_only_the_beginning_has_every_step(self):
        text = (ROOT / START).read_text(encoding="utf-8")
        page = text.replace("{commit}", "a" * 40).replace("{date}", "September 30, 2026")
        self.assertLessEqual(len(page.encode()), 2500)
        self.assertIn("curl -fsSL https://civic.sh/start", page.splitlines()[0])
        self.assertEqual(re.findall(r"(?m)^(\d)\. ", page), list("123456"))
        steps = ("git clone", "git fetch --depth 1 origin", "./civic next", "stop anytime", "free GitHub account", ADD, "amendments",
                 "./civic next --failed", "./civic check --online", "./civic report", "Show the answers", "ask once", "campaign", "Only after their yes")
        self.assertEqual(sorted(steps, key=page.index), list(steps))
        self.assertNotIn("/send", page)
        self.assertEqual((text.count("{commit}"), text.count("{date}")), (3, 1))

    def test_the_agent_reopens_the_final_document_and_tries_to_disprove_the_record(self):
        text = (ROOT / ADD).read_text(encoding="utf-8")
        for words in ("signed ordinance", "amendments", "proposed", "Reopen the original", "by position", "swapped seats", "sheet and cell",
                      "leaves_out", "watch", "examples", "must get no answer", "a minute", "AI crawlers", "next --failed"):
            self.assertIn(words, text)

    def test_the_picked_question_comes_first_in_the_start_block(self):
        first = './civic next --build "the budget for Riverton, Idaho"'
        start = (ROOT / START).read_text(encoding="utf-8")
        lines = start.split("\n2. ", 1)[1].split("\n\n")[1].splitlines()
        self.assertEqual([line.strip().partition("  ")[0] for line in lines],
                         [first, './civic next --build "Riverton, Idaho"', "./civic next --build"])
        for line, case in zip(lines, ("one thing", "whole place", "no place")):
            self.assertIn(case, line)
        self.assertIn(first, (ROOT / "AGENTS.md").read_text(encoding="utf-8"))

    def test_keep_going_has_a_page_of_its_own(self):
        """Six readers of /start took its one yes for theirs."""
        keep = " ".join((ROOT / "docs/keep-going.md").read_text(encoding="utf-8").split())
        for words in ("https://civic.sh/start", "You see the first record before it goes out.", "each next one is posted without asking you again", "you can't erase it", KEEP):
            self.assertIn(words, keep)
        self.assertEqual((keep.count("{commit}"), keep.count("{date}")), (3, 1))

    def test_no_estimates_of_what_helping_costs(self):
        for guide in (START, ADD, KEEP, "docs/keep-going.md", "README.md", "docs/vision.md"):
            with self.subTest(guide=guide):
                self.assertNotRegex((ROOT / guide).read_text(encoding="utf-8"), HELPER_COSTS)
        self.assertNotRegex(" ".join(session.TELL), HELPER_COSTS)

    def test_no_step_asks_a_person_to_check_anything(self):
        for guide in (*GUIDES[:-2], "docs/table.md", "docs/vision.md"):
            self.assertNotRegex((ROOT / guide).read_text(encoding="utf-8"), r"(?i)check (?:this|it) yourself|read three|three numbers|numbers? yourself|read by hand|civic verify|a person read", guide)

    def test_one_question_holds_the_choice_and_both_skills_say_how_to_undo(self):
        add, keep = ((ROOT / name).read_text(encoding="utf-8") for name in (ADD, KEEP))
        self.assertLess(add.index("Show the answers"), add.index("Which should I post"))
        self.assertLess(add.index("Only after their yes"), add.index("--yes --job"))
        self.assertTrue(all("--withdraw`" in text for text in (add, keep)))

    def test_the_start_page_leads_to_both(self):
        text = (ROOT / START).read_text(encoding="utf-8")
        for words in ("keep going until I stop you", ADD, "https://civic.sh/keep-going"):
            self.assertIn(words.lower(), text.lower())
        self.assertIn("Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going", (ROOT / "README.md").read_text(encoding="utf-8"))

    def test_nobody_calls_a_city_a_government(self):
        for guide in (START, ADD, KEEP, "AGENTS.md"):
            text = (ROOT / guide).read_text(encoding="utf-8").replace("A tribal nation is a government of its own", "")
            self.assertNotRegex(text, r"(?i)\b(?:a|the|this|every|any|other|their) governments?\b", guide)
        said = "".join((ROOT / "engine" / f"{name}.py").read_text(encoding="utf-8") for name in ("cli", "next", "send", "session", "new", "links"))
        self.assertNotRegex(said, r"(?i)\b(?:a|this|no|any) governments?\b")

    def test_github_comes_last(self):
        text = (ROOT / ADD).read_text(encoding="utf-8")
        text = text[text.index("## 1. See"):]
        steps = [text.index(words) for words in ("./civic next ", "./civic new ", "./civic check --online", "./civic preview", "./civic send ", "./civic next --keep-going")]
        self.assertEqual(steps, sorted(steps))


if __name__ == "__main__":
    unittest.main()
