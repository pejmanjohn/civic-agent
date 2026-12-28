"""A few hours of a busy day, in short. busy.py plays whole ones."""
import json
import unittest
from unittest.mock import patch

import busy
import keep


class Busy(unittest.TestCase):
    def test_a_quiet_morning_asks_little_and_everything_goes_in(self):
        day = busy.Day(40)
        said = day.play(30)
        self.assertEqual((said["refused by GitHub"], said["unsaid at the end"], said["sent"]), ({}, 0, 40))
        self.assertEqual(said["and after a quiet night"] + said["  of these, for the owner"] + said["  on lists A and B"], 40)
        self.assertEqual(said["and after a quiet night"], 0)

    def test_when_github_lets_us_say_very_little(self):
        """It refuses, we go quiet, and later everything is said. Nobody is answered twice."""
        with patch.object(busy, "COMMENTS", 5), patch.object(busy, "MINUTE", 10):
            day = busy.Day(60)
            said = day.play(36)
        self.assertGreater(said["refused by GitHub"].get("comments", 0) + said["refused by GitHub"].get("minute", 0), 0)
        self.assertEqual(said["unsaid at the end"], 0)
        pulls = keep.graph.from_plain
        waiting = keep.comments({"pulls": {int(n): pulls(p) for n, p in json.loads(day.files["live"]["keeper.json"])["pulls"].items()}})
        self.assertEqual(waiting, [])
