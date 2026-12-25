"""How often a record is read again before it goes in, and what its reads say. The rules are in one place because several workflows ask."""
import re

READER = ("waiting for a reader", "disputed", "two numbers")
KINDS = ("link", "none", "figures", "entries", "row")
NUMBERS = ("figures", "places", "reads", "warnings", "changes", "script", "whole", "compared", "differ", "cleared")
FINE = ("agrees", "remarks")       # A reader flagged nothing, or only what a neighbor would miss. Everything that neighbor believes is still true.
VOTES, OFFICE = {"laws", "meetings", "elections"}, {"officials"}
WANTED = r"[a-z]{2}/[a-z]+(?:-[a-z-]+)?"              # A line of registry/wanted.
SHORT = ("reader", "reader_id", "author_id", "read", "verdict", "known", "words_count", "tree", "left")


def facts(meta, record, entries, figures, places, warnings, changes, script, mark, tree, host, by="", numbers=None, cleared=0):
    """What the report knows about a folder and the other workflows need. Nothing in it is a stranger's sentence."""
    kind = "entries" if entries else "figures" if figures else "none" if meta.get("none") else "link"
    named = kind == "entries" or record in ("officials", "meetings") and kind == "figures"
    return {"kind": kind, "figures": figures, "places": places, "reads": 0 if kind == "link" else 2 if named else 1,
            "warnings": warnings, "changes": changes, "script": script, "mark": mark, "tree": tree, "host": host, "by": by,
            "whole": (numbers or {}).get("all", 0), "compared": (numbers or {}).get("compared", 0), "differ": (numbers or {}).get("differ", 0), "cleared": cleared, "named": (numbers or {}).get("named", 0), "left": (numbers or {}).get("left", 0),
            "wanted": str(meta.get("wanted") or "") if re.fullmatch(WANTED, str(meta.get("wanted") or "")) else ""}


def line(warnings, mark, tree, host):
    """The same for one line of the list. It is read once, because every agent that takes the file acts on its words."""
    return {"kind": "row", "figures": 0, "places": 0, "reads": 1, "warnings": warnings, "changes": 0, "script": 0, "mark": mark, "tree": tree, "host": host, "by": "", "wanted": "",
            "whole": 0, "compared": 0, "differ": 0, "cleared": 0}


def of(reads, tree):
    """The reads that still hold, in short. `tree` is Git's own fingerprint of every file in the folder, so changing any of them means another agent reads again."""
    return tuple({k: r.get(k, True if k == "words_count" else None) for k in SHORT if k != "left" or r.get(k)} for r in reads if r["tree"] == tree)


def on_words(reads):
    """The reads whose judgment of the words counts. A small model finds the numbers and misses most words that mislead."""
    return [r for r in reads if r["words_count"]]


def by_itself(source, facts, reads, settled=False):
    """The owner's switch in one place: why this record can't go in by itself, or "" when it can. A program compared every number in it, found each the same, and saw the name of its place and group in the printed line,
    one reader whose judgment counts found nothing serious, and it is no vote, no person in office and nothing where a private person can be named.
    `settled` is a renewal in which only numbers, periods and dates are new, and every sentence with a number or an order in it was shown to hold again (engine/still.py). Then only the reader isn't asked for again.
    What isn't known counts against it. The switch is off until the owner writes `auto on`, and lists, quiet hours and scripts have their own rules in auto.py."""
    record = source.rpartition("/")[2].split("-")[0]
    if record in VOTES:
        return "It is about a vote."
    if record in OFFICE:
        return "It names people in office."
    if record == "payments" or facts.get("cleared", 1):
        return "It could name a private person."
    whole, compared = facts.get("whole", 0), facts.get("compared", 0)
    if not whole or compared < whole:
        return f"No program has compared {whole - compared:,} of its {whole:,} numbers with the document." if whole else "No program has compared its numbers with the document."
    if facts.get("differ", 1):
        return "A number is different in the document."
    # "Compared" means copied right. The author chose the line, and it can be a neighbor's. A few places without their name in the row are shown to every reader, and one whose judgment counts has said that each is right.
    if facts.get("named", 0) < whole and not (facts.get("left") and any((r.get("left") or 0) >= facts["left"] for r in on_words(reads))):
        return f"{whole - facts.get('named', 0):,} of its {whole:,} numbers stand in a line without the name that we give them."
    if not on_words(reads) and not settled:
        return "No second agent has judged its words."
    if any(r["verdict"] not in FINE for r in reads):
        return "A reader found something serious."
    return ""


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
