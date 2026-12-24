"""Scripts that misbehave, in the real container. Each one does something harmless."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from engine.tests.contributions.pull import ROOT, PullRequest

from script import unusual          # In .github/ci, which pull.py adds to the path.


ROWS = "place,measure,category,period_type,period,value,status,through,doc\n"


@unittest.skipUnless(os.environ.get("CIVIC_SLOW"), "needs Docker, so only with CIVIC_SLOW=1")
class InTheContainer(PullRequest):
    """What the extract job does: only the script and the notes go in, and only the tables come out."""

    def script(self, text, **files):
        self.got = self.send(self.files(**{"extract.py": text, **files}))
        self.assertFalse(self.got.stopped, self.got.told)
        self.inside = Path(tempfile.mkdtemp(dir=self.home)) / "0000"      # Docker Desktop loses a folder that comes back under the same name.
        shutil.copytree(self.home / "inputs/0000", self.inside)
        code = f"import sys; sys.path.insert(0, {str(ROOT / '.github/ci')!r}); import extract; from pathlib import Path; f = Path({str(self.inside)!r}); extract.run(f); print(extract.digest([f]))"
        done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=200,
                              env={**os.environ, "GH_TOKEN": "a-made-up-token", "CLOUDFLARE_API_TOKEN": "a-made-up-token"})
        expected = (self.home / "output").read_text().split("digest=")[1].split("\n")[0]
        self.made = self.inside / "figures.csv"
        return done.returncode == 0 and done.stdout.strip() == expected, done.stderr

    def test_a_script_that_lists_the_variables_it_sees(self):
        same, _ = self.script("import os\nopen('figures.csv', 'w').write(' '.join(sorted(os.environ)))\n")
        self.assertFalse(same)
        seen = set(self.made.read_text().split())
        self.assertFalse({n for n in seen if any(w in n for w in ("TOKEN", "SECRET", "GITHUB", "ACTIONS", "RUNNER"))}, seen)

    def test_a_script_that_writes_outside_its_folder(self):
        same, _ = self.script("import os\ndone = []\nfor p in ('/source/../beside', '/etc/hosts', '/usr/local/x', '/root/x'):\n"
                              "    try:\n        open(p, 'w').write('x'); done.append(p)\n    except OSError: pass\nopen('figures.csv', 'w').write('wrote ' + ' '.join(done))\n")
        self.assertFalse(same)
        self.assertEqual(self.made.read_text(), "wrote ")
        self.assertEqual(sorted(p.name for p in self.inside.parent.iterdir()), ["0000"])

    def test_a_script_that_calls_home(self):
        self.script("import urllib.request\ntry:\n    urllib.request.urlopen('http://127.0.0.1:9', timeout=3)\n    said = 'reached'\nexcept OSError as e:\n    said = 'refused'\n"
                    "open('figures.csv', 'w').write(said)\n")
        self.assertEqual(self.made.read_text(), "refused")
        self.shown(self.got, "Read extract.py before merging. It reaches 127.0.0.1.")

    def test_a_script_with_the_answers_typed_in(self):
        table = ROWS + "".join(",".join(r) + "\n" for r in self.rows)
        same, says = self.script(f"open('figures.csv', 'w', newline='').write({table!r})\n")
        self.assertTrue(same, says)
        self.shown(self.got, "typed into extract.py")

    def test_a_script_that_looks_for_the_committed_table(self):
        same, says = self.script("import glob\nfound = [f for f in glob.glob('/source/**', recursive=True) if 'figures' in f]\nopen('figures.csv', 'w').write('found ' + ' '.join(found))\n")
        self.assertFalse(same)
        self.assertEqual(self.made.read_text(), "found ")

    def test_a_table_that_is_really_a_link(self):
        same, says = self.script("import os\nos.symlink('/etc/hostname', 'figures.csv')\n")
        self.assertFalse(same)
        self.assertIn("A table cannot be a link", says)

    def test_the_answers_hidden_in_the_notes(self):
        note = {"place": "id/boise", "measure": "approved", "category": "Police", "period": "FY2027", "kind": "other", "note": "Includes the jail.", "table": ROWS}
        self.stopped(self.send(self.files(**{"extract.py": "import json\n", "notes.json": [note]})), '"table"')


class Read(PullRequest):
    """What the reviewer is told about a script, without running it."""

    def told(self, script):
        return self.send(self.files(**{"extract.py": script}))

    def test_an_ordinary_script(self):
        got = self.told("import csv, subprocess, urllib.request\nurllib.request.urlopen('https://www.cityofboise.org/media/21519/fy-2027-adopted-budget.pdf')\n"
                        "subprocess.run(['pdftotext', 'book.pdf', '-'])\n")
        self.welcome(got)
        self.assertIn("As far as a machine can tell, it only reads the documents' own websites", got.noted)

    def test_a_script_with_something_to_read_it_for(self):
        for script, says in (("import os\nprint(os.environ)\n", "uses os"), ("import urllib.request\nurllib.request.urlopen('https://evil.example.com/x')\n", "reaches evil.example.com"),
                             ("import subprocess\nsubprocess.run(['curl', 'x'])\n", "uses subprocess"), ("getattr(__builtins__, 'ev' + 'al')('1')\n", "uses getattr"),
                             ("from pathlib import Path\nPath('x').unlink()\n", "uses unlink"), ("import (\n", "can't be read as Python")):
            self.assertIn(says, " ".join(unusual(script, set())), script)
        self.shown(self.told("import os\n"), "Read extract.py before merging. It uses os.")
