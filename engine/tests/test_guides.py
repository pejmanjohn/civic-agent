"""Every command a guide shows is one ./civic takes, and the first page stays short and plain."""
import io
import json
import re
import shlex
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from engine import cli, session

ROOT = Path(__file__).resolve().parents[2]
START, ADD, KEEP = "docs/start.md", "skills/add-a-place/SKILL.md", "skills/keep-going/SKILL.md"
GUIDES = (START, ADD, KEEP, "AGENTS.md", "README.md", "CONTRIBUTING.md", "skills/check-a-source/SKILL.md", "docs/keep-going.md", "docs/table.md")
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
        """Codex cut this page after 3,000 bytes, five times out of five, and then nobody was asked if the address may be sent."""
        text = (ROOT / START).read_text(encoding="utf-8").replace("{commit}", "a" * 40).replace("{date}", "September 30, 2026")
        agent, person = text.split("## For you")
        self.assertLessEqual(len(agent.encode()), 2500)
        self.assertEqual(re.findall(r"(?m)^(\d)\. ", agent), list("123456"))
        self.assertIn('Then always ask what "ask" says.', agent)
        self.assertNotRegex(person, r"(?m)^\d\. ")
        # What each step names is what the server answers to a look (forThem in mcp/src/next.ts).
        server = (ROOT / "mcp/src/next.ts").read_text(encoding="utf-8")
        for name in ("one_of_these", "or_one_of_these", "ask", "after_a_yes", "or_they_paste_it"):
            self.assertIn(f'"{name}"', agent)
            self.assertRegex(server, rf"\b{name}[:,]")
        # The second question is the same one in both, and the yes to the first is over when the address is sent.
        self.assertIn(re.search(r'wholeRecord = "(.+?)";', server)[1].replace("’", "'"), agent)
        self.assertLess(agent.index("and stop. That yes was for this address and nothing else."), agent.index("6. You may ask one more thing:"))

    def test_somebody_who_looks_before_they_paste_finds_four_answers(self):
        """A browser shows this page as plain text, so nothing in it may need drawing. Nine readers wouldn't paste a line that runs a stranger's program, so the first step runs none."""
        text = (ROOT / START).read_text(encoding="utf-8")
        self.assertIn('If you are a person, read "For you" below. Nothing is sent before you say yes.', text[:200])
        agent, person = text.split("## For you")
        first, then = person.split("After that it asks you, one step at a time.")
        for words in ("- What it runs: nothing.", "- What it reads: ", "- How long: ", "- What is sent: nothing before your yes. You need no account."):
            self.assertIn(words, first)
        self.assertNotRegex(first, r"\./civic|github\.com|\{commit\}")
        give, make = then.split("- Make the record.")
        self.assertIn("nothing about you", give)
        self.assertIn("Everybody sees the website at once, and the whole address when it's clear whose it is.", give)
        self.assertIn("so look at it before you say yes", give)
        self.assertIn("Nothing of ours runs on your computer, and you need no account.", give)
        self.assertIn("Only after another yes is it posted", make)
        look, send, run = re.split(r"(?m)^[56]\. ", agent)
        for before in (look, send):
            self.assertNotRegex(before, r"\./civic|git clone")
        self.assertIn("Never send one that you guessed, or one with something private in it", send)
        self.assertIn("If there is a quote, a space, a backslash or a $ in the address", send, "A stranger's page writes it, and it goes into a shell.")
        self.assertNotIn('"on"', send, "The question speaks of one address.")
        self.assertEqual(re.findall(r"https://civic\.sh/next\S*[^\s.]", look), ["https://civic.sh/next?look=1&for=eugene,+oregon", "https://civic.sh/next?look=1&for=schools+in+eugene,+oregon"], "A look holds nothing.")
        given = json.loads(re.search(r"-d '(\{.*?\})'", send)[1])
        self.assertEqual(sorted(given), ["link", "place", "record"])
        self.assertIn("Run nothing of ours before they say yes to that.", run)
        self.assertNotRegex(text, r"\*\*|```|\]\(|(?m:^\|)")
        self.assertEqual((make.count("{commit}"), run.count("{commit}"), text.count("{commit}"), text.count("{date}")), (1, 2, 3, 1))            # site/src/pages/[page].md.ts fills them in.

    def test_keep_going_has_a_page_of_its_own(self):
        """Six readers of /start took its one yes for theirs."""
        start, keep = (" ".join((ROOT / page).read_text(encoding="utf-8").split()) for page in (START, "docs/keep-going.md"))
        self.assertNotIn("250,000", start)
        for words in ("https://civic.sh/start", "You see the first record before it goes out.", "each next one is posted without asking you again", "you can't erase it", KEEP):
            self.assertIn(words, keep)
        for number in ("250,000", "60,000"):            # The ones the loop says, too.
            self.assertTrue(number in keep and number in session.TELL[0])
        self.assertEqual((keep.count("{commit}"), keep.count("{date}")), (3, 1))

    def test_no_step_asks_a_person_to_check_anything(self):
        for guide in (*GUIDES[:-2], "docs/table.md", "docs/vision.md"):
            self.assertNotRegex((ROOT / guide).read_text(encoding="utf-8"), r"(?i)check (?:this|it) yourself|read three|three numbers|numbers? yourself|read by hand|civic verify|a person read", guide)

    def test_one_question_holds_the_choice_and_both_skills_say_how_to_undo(self):
        add, keep = ((ROOT / name).read_text(encoding="utf-8") for name in (ADD, KEEP))
        self.assertIn('say "send it when it\'s ready"', add)
        self.assertIn("nothing leaves this computer until they have seen it and said so", add)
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
