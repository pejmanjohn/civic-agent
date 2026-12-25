"""A command inside the fence can write on the desk, and the next one runs outside of it. So whatever is written or read there never goes through a link.
fence.no_links() looks first. This is the second lock, for a link that is put there in the moment after that look."""
import re
import unittest
from pathlib import Path
from unittest import mock

from engine import next as hand, read
from engine.tests.sample import Case

ENGINE = Path(read.__file__).parent
PLAIN = re.compile(r"\((?:DESK|(?:hand\.)?desk\(\)) / [^()]*\)\.(?:write_text|write_bytes|read_text|read_bytes|open)\(|open\((?:DESK|(?:hand\.)?desk\(\)) /")


class Desk(Case):
    def setUp(self):
        super().setUp()
        self.desk, self.mine = self.home / "desk", self.home / "zshrc"
        self.desk.mkdir()
        self.mine.write_text("mine\n")
        self.enterContext(mock.patch.object(read, "DESK", self.desk))

    def test_nothing_on_the_desk_is_written_or_read_the_plain_way(self):
        """Two branches met here once. One made these writes safe, the other added a new one the old way, and Git saw no conflict."""
        self.assertTrue(PLAIN.search('(DESK / "read.md").write_text(comment)'))
        found = [f"{path.name}:{n}" for path in sorted(ENGINE.glob("*.py")) for n, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1) if PLAIN.search(line)]
        self.assertEqual(found, [], "Use write() and read() of engine/next.py for what is on the desk.")

    def test_a_link_on_the_desk_leads_nowhere(self):
        for name in ("read.json", "read.md", ".gitignore"):
            with self.subTest(name=name):
                (self.desk / name).unlink(missing_ok=True)
                (self.desk / name).symlink_to(self.mine)
                with self.assertRaises(OSError):
                    read._put("read.json", {"stage": "done"}) if name != "read.md" else hand.write(self.desk / name, "x")
                with self.assertRaises(OSError):
                    hand.read(self.desk / name)
                self.assertEqual(self.mine.read_text(), "mine\n")
                (self.desk / name).unlink()
        read._put("read.json", {"stage": "done"})
        self.assertEqual((read._desk("read.json"), (self.desk / ".gitignore").read_text()), ({"stage": "done"}, "*\n"))


if __name__ == "__main__":
    unittest.main()
