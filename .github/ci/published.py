"""Tell everybody whose record just went on the map, also when many went on together. The label says who has heard, so running this again is safe."""
import sys
import time
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import ledger
import live
from engine import records, registry, report as sheet, show, source
from ledger import stamp
from report import PUBLISHED, comment, api, literal, table

TOLD = "on the map"
GOING_BACK = timedelta(days=30)
PAUSE = 1.5                 # GitHub allows 80 new things a minute, and each of these is two.


def ordinal(n):
    return f"{n:,}" + ("th" if n % 100 in (11, 12, 13) else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th"))


def headline(pull, item, added):
    return "is up to date" if not pull.new else "is on the map" if added and item.record != "about" else "has a new source"


def message(pull, everybody):
    """Our own words. The questions come from the folder, so they are quoted."""
    item = source.read(source.PLACES / pull.source)
    place = registry.place(item.place)
    name, added = live.named(place), bool(source.figure_files(item.folder) or item.entries)
    lines = [PUBLISHED, f"**{name} {headline(pull, item, added)}.** https://civic.sh/{item.place if pull.new else item.id}", ""]
    if not pull.new:
        return "\n".join([*lines, "The site and the MCP have your change. Thank you."])
    others = [f for f in source.folders(place.state) if f != item.folder]
    mine = sorted((p for p in everybody if p.source and p.new and p.author_id and live.TEST not in p.labels), key=lambda p: p.merged)
    first = list(dict.fromkeys(p.author_id for p in mine))
    if not others and place.state not in ("us", "tribes"):
        lines.append(f"This is the first record from {registry.place(place.state).name}.")
    elif pull.author_id in first and next(p for p in mine if p.author_id == pull.author_id).number == pull.number:
        lines.append(f"You are the {ordinal(first.index(pull.author_id) + 1)} person to add a record.")
    reached = live.lights(item.folder)
    if len(reached) > 1:
        lines.append(f"It covers {len(reached):,} places.")
    questions = sheet.answers(item)[:3] if added else []
    if questions:
        lines += ["", "Anyone's AI can now answer questions like these, at https://civic.sh/mcp:", "", table((), [[literal(q)] for q in questions])]
    if added:
        lines += ["To tell someone:", f"> I put {place.name}'s {records.NAMES[item.record].lower()} on civic.sh, checked against the official document. Is your town on? https://civic.sh/{item.place}", ""]
    squares = show.squares(place)
    left = [r for r, s in squares.items() if s.own != "loaded" and not s.inside and not s.elsewhere]
    if left:
        first_missing = next((s["record"] for s in records.first(place.kind, show.does(place)) if s["record"] in left), left[0])
        lines.append(f"{place.name} has {len(left)} square{'s' * (len(left) != 1)} to go. The most useful next is {records.NAMES[first_missing].lower()}.")
    lines += ["", "When next year's comes out, it goes in the same folder. Thank you."]
    return "\n".join(lines)


def announce(at=None):
    since = stamp((at or ledger.now()) - GOING_BACK)
    here = lambda commit: branch.git(".", "merge-base", "--is-ancestor", commit, "HEAD", ok=(0, 1, 128)).returncode == 0
    down = ledger.held(ledger.newest())
    new = [p for p in graph.merged(since) if p.source and p.source not in down and TOLD not in p.labels and p.merged >= since
           and (source.PLACES / p.source / "source.json").is_file() and here(p.commit)]
    everybody = graph.merged(talk=False) if new else []
    failed = []
    for pull in sorted(new, key=lambda p: p.merged):
        try:
            if not pull.on:
                # A comment of its own, because GitHub sends no email about one that is written over.
                comment(pull.number, message(pull, everybody), PUBLISHED)
            api(f"issues/{pull.number}/labels", "POST", {"labels": [TOLD]})
            time.sleep(PAUSE)
        except Exception as error:            # One that can't be written may not keep the others from hearing.
            failed.append(f"#{pull.number}: {type(error).__name__}")
    if failed:
        raise SystemExit("Not told: " + ", ".join(failed) + ". The next publish tries again.")


if __name__ == "__main__":
    announce()
