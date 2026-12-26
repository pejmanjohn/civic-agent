"""Records go in by themselves, when the owner has written `auto on`. Off until then. Only what stands on lists A and B of "Today" goes in: the checks passed, the
website is official, nothing serious was flagged, and what has numbers was compared number by number and read again by a second agent picked by lot. `standing.by_itself` says it all. Votes, people in office, tribal nations, files for
1,000 places, anything with a script and everything with a doubt wait for the owner."""
import sys
import time
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import ledger
import live
import published
import standing
from engine import source
from engine.github import ROBOT
from ledger import stamp, when
from report import api

QUIET = timedelta(hours=1)         # Nothing goes in sooner after its last push.
MOST = 100                         # In one hour. The owner's number, kept by waiting long enough between two.
CALM, FAST = 60, 3600 // MOST      # Seconds between two. GitHub advises one merge a minute, and we go faster only when more are waiting than that allows.
TIME = 55 * 60
WRONG = 50                         # One in this many is too many.
LATELY = 500


def went_in(book):
    """What went in by itself since the owner last turned it on, the newest 500."""
    on = next((o["at"] for o in reversed(book["orders"]) if o.get("auto") and o.get("by") == "owner"), "")
    return [a for a in book["auto"] if a["at"] >= on][-LATELY:] if on else []


def wrong(book, weekly=None):
    """Which of those were corrected later, doubted by another agent, held by the owner, or lost a number that the document never had."""
    found = []
    held = {o["source"]: o["at"] for o in book["orders"] if o.get("held")}
    doubts = {d["source"]: d["read"] for d in book["done"] if d["pull"] is None and d["verdict"] not in standing.FINE}
    for a in went_in(book):
        name, day = a["source"], a["at"][:10]
        folder = source.PLACES / name
        s = live.opened(folder) if (folder / "corrections.csv").is_file() else None
        look = (weekly or {}).get("sources", {}).get(name, {})
        if s and any(c["date"] >= day for c in s.corrections):
            found.append((a, "corrected"))
        elif doubts.get(name, "") > a["at"]:
            found.append((a, "in doubt"))
        elif held.get(name, "") > a["at"]:
            found.append((a, "held by you"))
        elif look.get("gone") and not look.get("changed") and look.get("at", "") > a["at"]:
            found.append((a, "a number isn't in the document"))
    return found


def too_many(book, bad):
    return len(bad) * WRONG > len(went_in(book))


def candidates(pulls, book, at):
    """What may go in by itself now, in the order of the lists."""
    import today
    letters = ledger.switch(book)["auto"]
    found = today.sort(pulls, book, at.date())
    # A script is somebody's code, and it only ever runs in the closed container. A new one may go in when that container made the same tables from this very commit,
    # and a program that reads it found nothing odd: no modules, addresses or numbers that it has no reason to have. What isn't known counts against it.
    # Only with a new record. Whoever replaces the script of one that is in waits for the owner.
    # A renewal changes no script: it ran the one that is in main and was read when it went in.
    # When nothing but numbers and years changed, and a program showed that each sentence with a number or an order still holds, nobody has to read it.
    # One for a thousand places or more waits for the owner's `merge B`.
    renewed = lambda p: p.facts.get("renewal") and p.author_id == ROBOT and p.facts["script"] == 2
    settled = lambda p: renewed(p) and p.facts["renewal"] == 1
    judged = lambda p: p.facts["kind"] == "link" or settled(p) or any(r["known"] and r["words_count"] for r in p.reads)
    # A link and a line of the list hold no numbers. Everything else has to meet the owner's rule.
    proven = lambda p: p.new and p.facts["script"] == 1 and p.ran == "success" and p.made == p.sha and p.facts.get("odd", 1) == 0
    may = lambda p: p.facts["kind"] in ("link", "row") or not standing.by_itself(p.source, p.facts, p.reads, settled(p))
    fine = lambda p: when(p.pushed) <= at - QUIET and p.facts["places"] < 1000 and (not p.facts["script"] or renewed(p) or proven(p)) and judged(p) and may(p)
    return [(p, letter) for letter in letters for p, _ in today.order(found[letter], book, at) if fine(p)]


def orders(book):
    """How many orders the owner has written. One more than at the start means that this run stops, because the owner's word goes first."""
    return sum(o["by"] == "owner" for o in book["orders"])


def says(book, bad, at):
    """For "Today": is it on, and what did it do."""
    switch, lately = ledger.switch(book), [a for a in book["auto"] if when(a["at"]) > at - timedelta(days=1)]
    names = " and ".join({"A": "links", "B": "records with numbers"}[l] for l in switch["auto"])
    lines = [f"**Going in by themselves: {names}.** To stop: \x60auto off\x60" if names else
             f"**It turned itself off** on {when(switch['at']):%B} {when(switch['at']).day}. {switch['why']} To turn it on again: \x60auto on\x60" if switch["by"] == "itself" else
             "**Nothing goes in by itself.** To let lists A and B go in, once a second agent has read them: \x60auto on\x60"]
    if lately:
        lines += ["", f"<details><summary>{len(lately)} went in by themselves in the last day.</summary>", "",
                  *(f"- [{a['source']}](https://civic.sh/{a['source']}) #{a['pull']}" for a in reversed(lately[-100:])), "", "</details>"]
    if bad:
        lines += ["", f"Of {len(went_in(book)):,} that went in by themselves, {len(bad)} had something wrong:", "", *(f"- [{a['source']}](https://civic.sh/{a['source']}), {why}" for a, why in bad[:20])]
    return [*lines, ""]


def turn_off(book, bad, at):
    import merge
    import today
    why = f"{len(bad)} of the {len(went_in(book)):,} that went in by themselves had something wrong, and 1 in {WRONG} is the limit."
    branch.add(ledger.NAME, "It turned itself off", lambda folder: ledger.write(folder, "orders.jsonl", {"auto": "", "at": stamp(at), "by": "itself", "why": why}))
    issue = today.own_issue(today.MARK, "Today")
    merge.answer(issue["number"], f"**Records no longer go in by themselves.** {why}\n\n" + "\n".join(f"- [{a['source']}](https://civic.sh/{a['source']}), {what}" for a, what in bad[:20])
                 + "\n\nThey are on your lists again. When you have looked, `auto on` starts it again and counts from zero.")


def ripen(tip, book, before, at):
    """Nothing may go in yet. When something may within the hour, wait for it, because nothing else might wake us then. False when there is no such thing, or
    when the owner wrote an order."""
    import keep
    until = min((when(p.pushed) + QUIET for p, _ in candidates(list(keep.newest()["pulls"].values()), book, at + QUIET)), default=at)
    while ledger.now() < until:
        time.sleep(60)
        if branch.tip(ledger.NAME) != tip:
            tip, book = branch.tip(ledger.NAME), ledger.newest(ledger.now())
            if orders(book) > before:
                return False
    return until > at


def main(at=None, patient=True):
    import keep
    import merge
    import today
    at = at or ledger.now()
    tip, book = branch.tip(ledger.NAME), ledger.newest(at)              # In this order, or an order written between the two would be missed.
    if not ledger.switch(book)["auto"]:
        return None
    try:
        weekly = today.last_week()
    except Exception:                    # Without the weekly file the other three signs still count.
        weekly = None
    bad = wrong(book, weekly)
    if bad and too_many(book, bad):
        turn_off(book, bad, at)
        return today.main(at)
    before = orders(book)
    ready = candidates(list(keep.newest()["pulls"].values()), book, at)[:MOST]
    if not ready and patient and ripen(tip, book, before, at):
        return main(patient=False)
    began = time.monotonic()
    now, wait, done = merge.look([p for p, _ in ready]), FAST if len(ready) > TIME // CALM else CALM, []
    for p, letter in ready:
        if time.monotonic() - began > TIME:
            break
        if branch.tip(ledger.NAME) != tip:
            tip, book = branch.tip(ledger.NAME), ledger.newest(at)
        if orders(book) > before or not ledger.switch(book)["auto"]:
            print("The owner wrote something. This stops here.")
            break
        if p.source in ledger.held(book):
            continue
        try:
            merge.one(p, letter, now, "by itself. " + ("Read again by a second agent, picked by lot." if p.reads else "A program brought it up to date with the script its author left." if p.facts.get("renewal") else "The page opened."))
        except merge.Skip as why:
            print(f"#{p.number}: {why}")
            wait = min(300, wait * 2) if why.busy else wait
            continue
        line = {"source": p.source, "pull": p.number, "sha": p.sha, "at": stamp(ledger.now())}
        branch.add(ledger.NAME, "One went in by itself", lambda folder: ledger.write(folder, "auto.jsonl", line))
        done.append(p.number)
        time.sleep(wait)
    if done:
        published.start()
    return today.main(ledger.now(), gone=done)


if __name__ == "__main__":
    ledger.calmly(main)
