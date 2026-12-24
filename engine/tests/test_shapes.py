"""Put the wrong kind of value in every field, one at a time. The answer is always a sentence, never a crash."""
import copy
import unittest

from engine import check, online, report
from engine.tests.sample import HAS_PDF, META, PAGE, PROOF, Case, pdf

WRONG = ([], {"a": 1}, 7, None, "", "\x00", True)


def fields(data, path=()):
    items = data.items() if isinstance(data, dict) else enumerate(data) if isinstance(data, list) else ()
    for key, value in items:
        yield (*path, key)
        yield from fields(value, (*path, key))


def put(data, path, value):
    data = copy.deepcopy(data)
    spot = data
    for key in path[:-1]:
        spot = spot[key]
    spot[path[-1]] = value
    return data


class Shapes(Case):
    def go(self, name, whole, part):
        for path in fields(whole):
            for wrong in part:
                with self.subTest(field=path, value=wrong):
                    result = self.check(**{name: put(whole, path, wrong)})
                    self.assertFalse([f for f in result.fixes if f.rule == "crash"])
                    if result.source:
                        online.check(result)
                        report.text(report.data(result, None))

    def test_source_json(self):
        self.go("source.json", {**META, "not_private": {"x": "y"}, "beside": "x", "see": "id", "none": "x"}, WRONG[:4])

    def test_source_json_with_empty_and_odd_text(self):
        self.go("source.json", META, WRONG[4:])

    def test_proof_json(self):
        self.go("proof.json", {**PROOF, "totals": PROOF["totals"][:1], "checks": PROOF["checks"][:1], "replay": {"doc": "book", "id_column": "a", "columns": {"approved": "b"}}}, WRONG[:4])

    def test_notes_json(self):
        note = {"place": "id/boise", "measure": "approved", "category": "Police", "period": "FY2027", "kind": "moved", "note": "Jail moved in."}
        self.go("notes.json", [note], WRONG)

    def test_a_whole_file_of_the_wrong_kind(self):
        for file in ("source.json", "proof.json", "notes.json"):
            for text in ("", "[]", "{}", "7", "null", '"x"', "[" * 5000, "\ufeff{}", "{\"a\":1,\"a\":2}"):
                with self.subTest(file=file, text=text[:9]):
                    self.check(**{file: text})


if __name__ == "__main__":
    unittest.main()
