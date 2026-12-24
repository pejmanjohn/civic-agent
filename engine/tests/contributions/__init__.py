"""Bad and honest contributions, sent through what a real pull request goes through.

One test here is one file, and four files run side by side. To run one alone:
python3 -m unittest engine.tests.contributions.test_words"""
import subprocess
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent


class SideBySide(unittest.TestCase):
    files = sorted(p.stem for p in HERE.glob("test_*.py"))

    @classmethod
    def setUpClass(cls):
        pool = ThreadPoolExecutor(4)
        cls.addClassCleanup(pool.shutdown)
        cls.done = {name: pool.submit(subprocess.run, [sys.executable, "-m", "unittest", f"engine.tests.contributions.{name}"], cwd=HERE.parents[2],
                                      stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=900) for name in cls.files}


def _file(name):
    def test(self):
        done = self.done[name].result()
        self.assertEqual(done.returncode, 0, "\n" + done.stdout)
    return test


for _name in SideBySide.files:
    setattr(SideBySide, _name, _file(_name))


def load_tests(loader, standard, pattern):
    return unittest.TestSuite(SideBySide(name) for name in SideBySide.files)
