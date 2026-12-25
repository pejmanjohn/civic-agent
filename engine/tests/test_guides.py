"""Every command a guide shows is one ./civic takes, and the first page stays short and plain."""
import io
import re
import shlex
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from engine import cli

ROOT = Path(__file__).resolve().parents[2]
START, ADD, KEEP = "site/public/start.md", "skills/add-a-place/SKILL.md", "skills/keep-going/SKILL.md"
GUIDES = (START, ADD, KEEP, "AGENTS.md", "README.md", "CONTRIBUTING.md", "skills/check-a-source/SKILL.md")
STANDS_FOR = {
    "<source or pull request>": "id/boise/budget", "<the letters you were given>": "a1b2c3","<place>/<record>": "id/boise/budget", "<place>": "id/boise", "<record>": "id/boise/budget", "<file>": "book.pdf", "<the token in take>": "k3v", "<pull request number>": "7", "…": ""}


def commands(text):
    """In a block, words after two spaces explain the command. In a sentence, it stands between backticks."""
    blocks = re.findall(r"(?ms)^ *```\w*\n(.*?)^ *```", text)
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
        self.assertLessEqual(len((ROOT / START).read_text(encoding="utf-8").splitlines()), 35)
        for guide in (START, ADD, KEEP, "AGENTS.md"):
            text = (ROOT / guide).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"(?i)[\u2013\u2014]|accountab|transparen|watchdog|taxpayer|democra|turn on your town", guide)

    def test_no_step_asks_a_person_to_check_anything(self):
        for guide in (*GUIDES[:-1], "docs/vision.md"):
            self.assertNotRegex((ROOT / guide).read_text(encoding="utf-8"), r"(?i)check (?:this|it) yourself|read three|three numbers|numbers? yourself|read by hand|civic verify|a person read", guide)

    def test_one_question_holds_the_choice_and_both_skills_say_how_to_undo(self):
        add, keep = ((ROOT / name).read_text(encoding="utf-8") for name in (ADD, KEEP))
        self.assertIn("Shall I send it when it's ready, or show you first and wait?", add)
        self.assertIn("nothing leaves this computer until they have seen it and said so", add)
        self.assertTrue(all("--withdraw`" in text for text in (add, keep)))

    def test_the_start_page_leads_to_both(self):
        text = (ROOT / START).read_text(encoding="utf-8")
        for words in ("Help me add my town's public records", "keep going until I stop you", ADD, KEEP):
            self.assertIn(words.lower(), text.lower())
        self.assertIn("Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/start", (ROOT / "README.md").read_text(encoding="utf-8"))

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
