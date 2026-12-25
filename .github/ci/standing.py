"""How often a record is read again before it goes in, and what its reads say. The rules are in one place because several workflows ask."""
import re

READER = ("waiting for a reader", "disputed", "two numbers")
KINDS = ("link", "none", "figures", "entries", "row")
NUMBERS = ("figures", "places", "reads", "warnings", "changes", "script")
WANTED = r"[a-z]{2}/[a-z]+(?:-[a-z-]+)?"              # A line of registry/wanted.
SHORT = ("reader", "reader_id", "author_id", "read", "verdict", "known", "words_count", "tree")


def facts(meta, record, entries, figures, places, warnings, changes, script, mark, tree, host, by=""):
    """What the report knows about a folder and the other workflows need. Nothing in it is a stranger's sentence."""
    kind = "entries" if entries else "figures" if figures else "none" if meta.get("none") else "link"
    named = kind == "entries" or record in ("officials", "meetings") and kind == "figures"
    return {"kind": kind, "figures": figures, "places": places, "reads": 0 if kind == "link" else 2 if named else 1,
            "warnings": warnings, "changes": changes, "script": script, "mark": mark, "tree": tree, "host": host, "by": by,
            "wanted": str(meta.get("wanted") or "") if re.fullmatch(WANTED, str(meta.get("wanted") or "")) else ""}


def line(warnings, mark, tree, host):
    """The same for one line of the list. It is read once, because every agent that takes the file acts on its words."""
    return {"kind": "row", "figures": 0, "places": 0, "reads": 1, "warnings": warnings, "changes": 0, "script": 0, "mark": mark, "tree": tree, "host": host, "by": "", "wanted": ""}


def of(reads, tree):
    """The reads that still hold, in short. `tree` is Git's own fingerprint of every file in the folder, so changing any of them means another agent reads again."""
    return tuple({k: r.get(k, True if k == "words_count" else None) for k in SHORT} for r in reads if r["tree"] == tree)


def on_words(reads):
    """The reads whose judgment of the words counts. A small model finds the numbers and misses most words that mislead."""
    return [r for r in reads if r["words_count"]]


def label(facts, reads):
    """The label that says what readers think, or "" when nothing is missing."""
    said = {r["verdict"] for r in reads}
    if "two numbers" in said:
        return "two numbers"
    if said & {"disputed", "words"}:
        return "disputed"
    reads = on_words(reads)
    readers = {r["reader_id"] for r in reads}
    enough = len(readers) >= facts["reads"] and (facts["reads"] < 2 or any(r["known"] for r in reads))
    return "" if enough else "waiting for a reader"


def labels(pull):
    """What GitHub should show on a pull request. Ours to decide, so what stands there is never asked."""
    if not pull.result:
        return set()
    more = label(pull.facts, pull.reads) if pull.facts and pull.result != "waiting on contributor" else ""
    return {pull.result, more} - {""}
