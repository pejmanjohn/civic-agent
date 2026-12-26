"""The websites that people sent. A stranger chose each name, so the job that opens them holds no token, and no unproven name leaves it."""
import inspect
import io
import json
import os
import re
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import timedelta
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1]), str(HERE.parents[1] / "registry")]
import addresses
import websites
from engine import download, registry
from ledger import now, stamp

AT = now()
MARFA = {"place": "tx/marfa", "host": "www.cityofmarfa.example"}


class Addresses(unittest.TestCase):
    def run_it(self, sent, live=None, says=None, pages=None):
        """What the job writes, prints and opens. `says` is what registry/websites.py finds."""
        opened, asked = [], []

        def ask(url):
            asked.append(url)
            if url == addresses.LIVE:
                if live is None:
                    raise download.CouldNotOpen("silence")
                return live
            return (pages or {}).get(url, {"websites": sent, "after": None})

        def visit(path, out):
            todo, self.lost, self.names = (json.loads(Path(path).read_text())[key] for key in ("websites", "lost", "names"))
            opened.extend(o["host"] for o in todo)
            return [dict(place=o["place"], host=o["host"], on=o.get("on", ""), website="", proof="", why_not="x", state="not-proven") | (says or {}).get(o["host"], {}) for o in todo]
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(addresses, "ask", ask), mock.patch.object(websites, "sent", visit), \
                mock.patch.dict(os.environ, {"GITHUB_OUTPUT": str(Path(folder) / "output")}), redirect_stdout(io.StringIO()) as said:
            addresses.main(str(Path(folder) / "addresses.json"))
            wrote = Path(folder) / "addresses.json"
            found = json.loads(wrote.read_text()) if wrote.exists() else None
            wakes = (Path(folder) / "output").exists()
        return found, said.getvalue(), opened, wakes

    def test_only_a_proven_one_leaves_with_its_name(self):
        shop = {"place": "tx/marfa", "host": "john-smith-is-a-thief.example"}
        found, said, opened, wakes = self.run_it([MARFA, shop], live={}, says={MARFA["host"]: {"website": "https://www.cityofmarfa.example/", "state": "proven"}})
        self.assertEqual([(w["place"], w["website"], w["state"]) for w in found["websites"]], [("tx/marfa", "https://www.cityofmarfa.example/", "proven"), ("tx/marfa", "", "not-proven")])
        self.assertEqual(found["websites"][1]["print"], addresses.fingerprint("tx/marfa", shop["host"]))
        self.assertNotIn("smith", json.dumps(found) + said)
        self.assertTrue(wakes)
        self.assertIn("1 proven, 1 not-proven, 0 not-opened", said)

    def test_the_fingerprint_is_the_one_the_worker_makes(self):
        source = (HERE.parents[1] / "mcp/src/links.ts").read_text(encoding="utf-8")
        self.assertRegex(source, r'digest\("SHA-256", new TextEncoder\(\)\.encode\(`\$\{place\} \$\{host\} \$\{on\}`\.trim\(\)\)\)')
        self.assertEqual(addresses.fingerprint("tx/marfa", "www.cityofmarfa.example"), "%s" % __import__("hashlib").sha256(b"tx/marfa www.cityofmarfa.example").hexdigest()[:16])

    def test_the_places_that_lost_their_address_are_passed_on(self):
        for said, right in ((["ri/bristol-town", 3], ["ri/bristol-town"]), (None, []), ("x", [])):
            self.run_it([MARFA], live={"websites_lost": said, "names_lost": said})
            self.assertEqual((self.lost, self.names), (right, right))

    def test_an_address_that_main_has_put_right_isnt_passed_on_as_lost(self):
        """live.json names the place until the site has the new one, too. Here main counts, and the name that it has now may speak for its towns."""
        ours, other = registry.place("ri/bristol-town").website, "https://bets.example/"
        for sites, right in (([ours], ["ri/bristol-town"]), ([other], []), ([other, ours], ["ri/bristol-town"])):
            self.run_it([MARFA], live={"websites_lost": ["ri/bristol-town", "ri/nowhere-at-all"], "websites_lost_prints": [addresses.fingerprint("ri/bristol-town", site) for site in sites]})
            self.assertEqual(self.lost, right, sites)

    def test_nothing_is_opened_twice(self):
        print_ = addresses.fingerprint(**MARFA)
        self.assertEqual(self.run_it([MARFA], live={"websites": [{"place": "tx/marfa", "print": print_, "website": ""}]})[0::2], (None, []))
        for tried, again in (([1, stamp(AT - timedelta(hours=3))], False), ([1, stamp(AT - timedelta(hours=25))], True), ([3, stamp(AT - timedelta(days=5))], False)):
            self.assertEqual(bool(self.run_it([MARFA], live={"websites_tried": {print_: tried}})[2]), again, tried)
        self.assertEqual(self.run_it([MARFA, MARFA], live={})[2], [MARFA["host"]])
        # Sent again with a page that links to it, it is a new question.
        self.assertEqual(self.run_it([{**MARFA, "on": "https://www.co.presidio.tx.us/cities"}], live={"websites": [{"print": print_}]})[2], [MARFA["host"]])

    def test_without_the_list_of_what_is_decided_nothing_is_opened(self):
        found, said, opened, wakes = self.run_it([MARFA], live=None)
        self.assertEqual((found, opened, wakes), (None, [], False))
        self.assertIn("Nothing was opened", said)

    def test_when_nothing_waits_nobody_is_woken(self):
        self.assertEqual(self.run_it([], live={})[0::3], (None, False))

    def test_a_full_list_takes_its_turns(self):
        many = [{"place": "tx/marfa", "host": f"a{n}.example"} for n in range(300)]
        self.assertEqual(len(self.run_it(many, live={})[2]), addresses.MOST)
        # Those that were looked at don't stand in front of the next.
        done = {"websites": [{"print": addresses.fingerprint(**one)} for one in many[:200]]}
        pages = {addresses.SENT: {"websites": many[:200], "after": "5.tx/marfa"}, addresses.SENT + "?after=5.tx/marfa": {"websites": many[200:], "after": None}}
        self.assertEqual(self.run_it([], live=done, pages=pages)[2][0], "a200.example")

    def test_what_isnt_a_name_or_a_place_is_left_out(self):
        odd = [{"place": "tx/marfa", "host": h} for h in ("a b.example", "127.0.0.1", "x", "a.example/../b", "a.example:22", "-a.example", 5, None)] + [{"place": "tx/nowhere-at-all", "host": "a.example"}, {"host": "a.example"}, "x"]
        self.assertEqual(self.run_it(odd, live={})[2], [])
        with mock.patch.object(addresses, "ask", lambda url: {"websites": [{**MARFA, "on": "https://127.0.0.1/x"}, {**MARFA, "on": "https://www.co.presidio.tx.us/cities"}], "after": "../../etc"}):
            self.assertEqual([o.get("on") for o in addresses.waiting()], [None, "https://www.co.presidio.tx.us/cities"])

    def test_the_workflow(self):
        text = (HERE.parents[0] / "workflows/addresses.yml").read_text(encoding="utf-8")
        opens, wakes = text[text.index("  open:"):text.index("  # Never reads that file.")], text[text.index("  wake:"):]
        self.assertNotRegex(opens, r"token|: write")
        self.assertEqual(re.findall(r"(?m)^      (\w+): write", wakes), ["actions"])
        self.assertNotRegex(wakes, r"checkout|download-artifact|addresses\.json")
        self.assertNotIn("publish", re.sub(r"(?m)#.*$", "", text))
        rounds = -(-addresses.MOST // inspect.signature(websites.sent).parameters["workers"].default)
        self.assertLess(rounds * websites.EACH / 60, int(re.search(r"timeout-minutes: (\d+)", opens)[1]) / 2, "Slow sites can't keep the job from writing down what it saw.")


if __name__ == "__main__":
    unittest.main()
