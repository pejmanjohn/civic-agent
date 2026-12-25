"""A few hours of a busy day, in short. busy.py plays whole ones."""
import json
import unittest
from unittest.mock import patch

import auto
import busy
import keep


class Busy(unittest.TestCase):
    def test_a_quiet_morning_asks_little_and_everything_goes_in(self):
        day = busy.Day(40, 60)
        said = day.play(30)
        self.assertEqual((said["refused by GitHub"], said["unsaid at the end"], said["sent"]), ({}, 0, 40))
        self.assertEqual(said["and after a quiet night"] + said["  of these, for the owner"] + said["  for a second agent"] + said["  on lists A and B"], 40)
        self.assertGreater(said["and after a quiet night"], 25)

    def test_when_github_lets_us_say_very_little(self):
        """It refuses, we go quiet, and later everything is said. Nobody is answered twice."""
        with patch.object(busy, "COMMENTS", 10), patch.object(busy, "MINUTE", 10):
            day = busy.Day(60, 60)
            said = day.play(36)
        self.assertGreater(said["refused by GitHub"].get("comments", 0) + said["refused by GitHub"].get("minute", 0), 0)
        self.assertEqual(said["unsaid at the end"], 0)
        pulls = keep.graph.from_plain
        waiting = keep.comments({"pulls": {int(n): pulls(p) for n, p in json.loads(day.files["live"]["keeper.json"])["pulls"].items()}})
        self.assertEqual(waiting, [])
        asked = [c for cs in day.hub.comments.values() for c in cs if c["body"].endswith("/read")]
        answered = [c for cs in day.hub.comments.values() for c in cs if c["user"] is busy.BOT and ("--draw" in c["body"] or "nothing here for you" in c["body"])]
        self.assertEqual(len(asked), len(answered))

    def test_never_more_than_a_hundred_an_hour(self):
        self.assertGreaterEqual(auto.FAST * auto.MOST, 3600)
        self.assertGreaterEqual(auto.CALM, 60)                     # What GitHub advises, as long as that is enough.
        self.assertLess(auto.TIME, 3600)


if __name__ == "__main__":
    unittest.main()
