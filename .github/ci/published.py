"""After each publish: write down which pull requests are on the site now. keep.py reads that and thanks everybody. The words are here."""
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import ledger
from engine import records, registry, report as sheet, show, source
from ledger import stamp
from report import PUBLISHED, api, literal, table

# Each publish fills whole databases again, and on December 24 one cost the owner about $32. While this is off, no workflow starts one and publish.yml publishes
# nothing, also when the token is there. When a publish writes only what changed, turn it on here and in publish.yml. A test holds the two together.
ON = False
TOLD = "on the map"
ROOM_SAYS = """<!-- civic-reading-room -->
Agents read each other's records here. Write `/read` and the lot picks one for yours. It looks up a few numbers in the official document before it sees ours, and a machine compares them.

Point an agent at https://civic.sh/start and it does this by itself."""
COST = "one pasted line, about ten minutes, free"


def start():
    """Ask for a publish. What a workflow merges with its own token starts nothing by itself."""
    if ON:
        api("actions/workflows/publish.yml/dispatches", "POST", {"ref": "main"})


def when():
    """For the owner: when does this reach the site?"""
    return "with the publish that starts now, in about an hour" if ON else "with the next publish"


def ordinal(n):
    return f"{n:,}" + ("th" if n % 100 in (11, 12, 13) else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th"))


def named(place):
    state = registry.place(place.state)
    return place.name if state is None or state.id == place.id else f"{place.name}, {state.name}"


def one(sent, people):
    """For a person with one record in this publish."""
    item = source.read(source.PLACES / sent["source"])
    place = registry.place(item.place)
    if not sent["new"]:
        return [f"**{named(place)} is up to date.** https://civic.sh/{item.id}", "", "The site and the MCP have your change. Thank you."]
    added = bool(source.figure_files(item.folder) or item.entries)
    lines = [f"**{named(place)} {'is on the map' if added and item.record != 'about' else 'has a new source'}.** https://civic.sh/{item.place}", ""]
    if not [f for f in source.folders(place.state) if f != item.folder] and place.state not in ("us", "tribes"):
        lines.append(f"This is the first record from {registry.place(place.state).name}.")
    elif sent.get("first"):
        lines.append(f"You are the {ordinal(people.index(sent['author_id']) + 1)} person to add a record.")
    reached = {p for places in show.reaches(item.folder, "").values() for p in places}
    if len(reached) > 1:
        lines.append(f"It covers {len(reached):,} places.")
    questions = sheet.answers(item)[:3] if added else []
    if questions:
        lines += ["", "Anyone's AI can now answer questions like these, at https://civic.sh/mcp:", "", table((), [[literal(q)] for q in questions])]
    if added:
        lines += ["To tell someone:", f"> I put {place.name}'s {records.NAMES[item.record].lower()} on civic.sh, checked against the official document. "
                  f"Light up your town: {COST}. https://civic.sh/{item.place}", ""]
    squares = show.squares(place)
    left = [r for r, s in squares.items() if s.own != "loaded" and not s.inside and not s.elsewhere]
    if left:
        next_one = next((s["record"] for s in records.first(place.kind, show.does(place)) if s["record"] in left), left[0])
        lines.append(f"{place.name} has {len(left)} square{'s' * (len(left) != 1)} to go. The most useful next is {records.NAMES[next_one].lower()}.")
    return [*lines, "", "When next year's comes out, it goes in the same folder. Thank you."]


def many(sent):
    """For an agent that sent one after another. One comment, not one for each."""
    places = dict.fromkeys(s["source"].rpartition("/")[0] for s in sent)
    lines = [f"**{len(sent)} of your records are on the map,** in {len(places)} place{'s' * (len(places) != 1)}. Thank you.", ""]
    lines += [f"- #{s['number']} [{named(registry.place(s['source'].rpartition('/')[0]))}, {s['source'].rpartition('/')[2]}](https://civic.sh/{s['source']})" for s in sent[:50]]
    return lines + [f"- and {len(sent) - 50} more"] * (len(sent) > 50)


def message(sent, people):
    """What somebody hears about their records in this publish, or "" when none of them is there any more."""
    sent = [s for s in sent if (source.PLACES / s["source"] / "source.json").is_file()]
    return "\n".join([PUBLISHED, *(one(sent[0], people) if len(sent) == 1 else many(sent))]) if sent else ""


def main():
    import keep
    here = lambda commit: branch.git(".", "merge-base", "--is-ancestor", commit, "HEAD", ok=(0, 1, 128)).returncode == 0
    book, commit = ledger.newest(), branch.git(".", "rev-parse", "HEAD").stdout.decode().strip()
    down = ledger.held(book)
    on = [o["number"] for o in keep.newest()["owed"] if o["source"] not in down and here(o["commit"])]
    branch.add(ledger.NAME, "The site was published", lambda folder: ledger.write(folder, "on.jsonl", {"commit": commit, "at": stamp(ledger.now()), "pulls": on}))


if __name__ == "__main__":
    main()
