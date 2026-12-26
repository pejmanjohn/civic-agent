"""Run a folder's tests in parts, a few at a time: python3 scripts/side_by_side.py <folder> [at a time]

Every test runs once. It fails when a part fails, and when fewer tests ran than there are."""
import os
import re
import subprocess
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

folder, workers = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 4
sys.path[:0] = [folder, os.getcwd()]


def flat(suite):
    for test in suite:
        if isinstance(test, unittest.TestSuite):
            yield from flat(test)
        else:
            yield test


groups = {}            # What a class prepares once for all its tests isn't prepared again in every part.
for test in flat(unittest.defaultTestLoader.discover(folder)):
    once = type(test).setUpClass.__func__ is not unittest.TestCase.setUpClass.__func__
    groups.setdefault(type(test) if once else test.id(), []).append(test.id())
parts = [[] for _ in range(workers * 2)]
for names in sorted(groups.values(), key=len, reverse=True):
    min(parts, key=len).extend(names)


def run(names):
    path = os.pathsep.join([folder, os.getcwd(), *filter(None, [os.environ.get("PYTHONPATH")])])
    return subprocess.run([sys.executable, "-m", "unittest", *names], env={**os.environ, "PYTHONPATH": path}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace")


with ThreadPoolExecutor(workers) as pool:
    done = list(pool.map(run, filter(None, parts)))
there, ran = sum(map(len, parts)), sum(int(n) for d in done for n in re.findall(r"^Ran (\d+) tests? in ", d.stdout, re.M))
for d in done:
    if d.returncode:
        print(d.stdout)
skipped = sum(int(n) for d in done for n in re.findall(r"^(?:OK|FAILED) \(.*?skipped=(\d+)", d.stdout, re.M))
print(f"{folder}: {ran} of {there} tests ran, {skipped} of them skipped, {sum(d.returncode != 0 for d in done)} of {len(done)} parts failed.")
sys.exit(ran != there or any(d.returncode for d in done))
