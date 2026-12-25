"""How many people have to read a record before it goes in, and what its reads say. The rules are in one place because three workflows ask."""

READER = ("waiting for a reader", "disputed", "two numbers")
KINDS = ("link", "none", "figures", "entries")
NUMBERS = ("figures", "places", "reads", "warnings", "changes", "script")


def facts(meta, record, entries, figures, places, warnings, changes, script, mark, tree, host):
    """What the report knows about a folder and the other workflows need. Nothing in it is a stranger's sentence."""
    kind = "entries" if entries else "figures" if figures else "none" if meta.get("none") else "link"
    named = kind == "entries" or record in ("officials", "meetings") and kind == "figures"
    return {"kind": kind, "figures": figures, "places": places, "reads": 0 if kind == "link" else 2 if named else 1,
            "warnings": warnings, "changes": changes, "script": script, "mark": mark, "tree": tree, "host": host}


def of(reads, source, tree):
    """The reads that still hold. `tree` is Git's own fingerprint of every file in the folder, so changing any of them means somebody reads again."""
    return [r for r in reads if r["source"] == source and r["tree"] == tree]


def on_words(reads):
    """The reads whose judgment of the words counts. A small model finds the numbers and misses most words that mislead."""
    return [r for r in reads if r.get("words_count", True)]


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
