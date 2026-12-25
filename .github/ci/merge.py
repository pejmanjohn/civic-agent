"""The owner's words on "Today". Anybody else's do nothing.
merge A            merge B except 214, 215        what stands on that list, at the commit that stood there
hold id/boise/budget     release id/boise/budget  keep one record off the site and out of the lists, and let it go again
auto on            auto on B            auto off  let lists A and B, or one of them, go in by themselves. hold alone is the same as auto off"""
import json
import os
import re
import subprocess
import sys
import time
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import keep
import ledger
import standing
import today
from engine import source
from ledger import stamp, when
from report import api

# The issue is written again when something happens, maybe while the owner is reading it. What joined a list just now wasn't seen yet.
SEEN = timedelta(minutes=10)
ASKED = re.compile(r"\s*merge\s+([abc])(?:\s+except\s+((?:#?\d+[\s,]*(?:and\s+)?)+))?\s*\.?\s*", re.I)
DOWN = re.compile(r"\s*(hold|release)\s+(?:https://civic\.sh/|places/)?([a-z0-9-]+(?:/[a-z0-9-]+){1,4})/?\s*", re.I)
AUTO = re.compile(r"\s*(?:auto\s+(on|off)(?:\s+(a|b|a\s+and\s+b))?|(hold|stop))\s*\.?\s*", re.I)


class Skip(Exception):
    """Why one pull request stays where it is. `busy` when GitHub was the reason."""
    busy = False


def allowed(event):
    """The owner of the repository, on our own issue. Being a collaborator isn't enough."""
    who, owner, issue = event["comment"]["user"], event["repository"]["owner"], event["issue"]
    return (event["action"] == "created" and who["type"] == "User" and who["id"] == owner["id"] and event["comment"]["author_association"] == "OWNER"
            and issue["state"] == "open" and issue["user"]["login"] == "github-actions[bot]" and (issue["body"] or "").startswith(today.MARK) and "pull_request" not in issue)


def look(pulls):
    """What GitHub says about them this moment."""
    return {n: v for some in (pulls[i:i + 50] for i in range(0, len(pulls), 50)) for n, v in graph.heads([p.number for p in some]).items()}


def one(p, letter, now, how):
    """Merge one. GitHub itself refuses when the commit isn't the one we name, and when the required check isn't green."""
    said, want = now.get(p.number), standing.labels(p)
    if not said or said["state"] != "OPEN" or said["isDraft"] or said["baseRefName"] != "main":
        raise Skip("it is in already, or was closed or taken back")
    if said["headRefOid"] != p.sha or p.facts.get("sha") != p.sha:
        raise Skip("its author changed it, and the newest commit isn't checked yet")
    if want & {*standing.READER, "waiting on contributor"} or not want & ({"ready"} if letter != "C" else {"ready", "look closely"}):
        raise Skip("something was flagged after it was listed")
    # Our own words, because a title or a message in the branch is a stranger's, and what goes into main stays.
    words = {"sha": p.sha, "merge_method": "squash", "commit_title": f"{'Correct' if letter == 'C' else 'Add'} {p.source} (#{p.number})", "commit_message": f"It went in {how}"}
    for wait in (2, 5, 10, 0):
        try:
            return api(f"pulls/{p.number}/merge", "PUT", words)
        except subprocess.CalledProcessError as error:
            told = json.loads(error.output or b"{}")
            # GitHub needs a moment to look at main again after each merge.
            if wait and str(told.get("status")) in ("405", "409") and "odified" in str(told.get("message")):
                time.sleep(wait)
                continue
            why = Skip("GitHub says it can't be merged. Open it to see why")
            why.busy = str(told.get("status")) not in ("405", "409", "422")
            raise why from None
    return None


def answer(number, body):
    api(f"issues/{number}/comments", "POST", {"body": body})


def merge(event, letter, but, at):
    listed = today.lists_in(event["issue"]["body"]).get(letter, {})
    if not listed:
        return f"There is nothing on list {letter} right now.", []
    pulls, done, left, ready = keep.newest()["pulls"], [], {}, []
    for number, (sha, since) in listed.items():
        p = pulls.get(int(number))
        if number in but:
            left[number] = "you said except"
        elif when(since) > at - SEEN:
            left[number] = "it came onto the list in the last ten minutes, so you may not have seen it. Write it again to take it too"
        elif not p:
            left[number] = "it is in already, or was closed"
        elif p.sha != sha:
            left[number] = "its author changed it after it was listed"
        else:
            ready.append(p)
    now = look(ready)
    for p in ready:
        try:
            one(p, letter, now, f"when the owner wrote \"merge {letter}\".")
            done.append(p.number)
        except Skip as why:
            left[str(p.number)] = str(why)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            left[str(p.number)] = "GitHub didn't answer. Try again"
        time.sleep(1)
    lines = [f"**{len(done)} merged.** " + ("They go on the map together with the next publish, and everybody who sent one hears about it." if done else "")]
    lines += ["", ", ".join(f"#{n}" for n in done)] * bool(done)
    lines += ["", f"**{len(left)} left where they were**", ""] * bool(left) + [f"- #{n}: {why}." for n, why in left.items()]
    return "\n".join(lines), done


def down(word, name, at):
    """Keep a record off the site and out of the lists, or let it go again. The folder in main stays as it is."""
    held, there = word.lower() == "hold", (source.PLACES / name / "source.json").is_file()
    if not there and name not in {p.source for p in keep.newest()["pulls"].values()} and held:
        return f"There is no record at \x60{name}\x60, and nobody is sending one. Copy its address from civic.sh, such as \x60id/boise/budget\x60.", False
    if held and there and name.startswith("wa/"):
        return (f"Nothing changed. Washington's own pages are written from its records by name, so leaving \x60{name}\x60 out would stop the whole site from publishing, "
                "and it would stay up. \"Hide a record\" in docs/owner.md says how to block its page this minute. Then correct the folder."), False

    def change(folder):
        if (name in ledger.held(ledger.load(folder))) == held:
            return False
        ledger.write(folder, "orders.jsonl", {"source": name, "held": held, "at": stamp(at), "by": "owner"})
        return True

    if not branch.add(ledger.NAME, "The owner holds a record back" if held else "The owner let a record go on", change):
        return f"\x60{name}\x60 is {'held' if held else 'not held'} already.", False
    if not there:
        return f"\x60{name}\x60 " + ("stays out until you write \x60release " + name + "\x60." if held else "is back on its way in."), False
    return (f"\x60{name}\x60 {'comes off the site and out of the MCP' if held else 'comes back'} with the publish that starts now."
            + (" To hide it this minute, see \"Hide a record\" in docs/owner.md." if held else "")), True


def auto(on, which, at):
    """The switch, in one line."""
    letters = {"": "AB", "a": "A", "b": "B"}.get((which or "").lower(), "AB") if on else ""
    branch.add(ledger.NAME, "The owner turned it " + ("on" if on else "off"), lambda folder: ledger.write(folder, "orders.jsonl", {"auto": letters, "at": stamp(at), "by": "owner", "why": ""}))
    if not on:
        return "**Off.** From now on nothing goes in by itself. Lists A and B wait for your \x60merge\x60."
    what = {"A": "- Links: the page opened, and it is on the publisher's own official website. **No second agent reads these.** For records with numbers only, write \x60auto on B\x60.",
            "B": "- Records with numbers: a machine found them on the page, a second agent picked by lot read them again, and nothing was flagged."}
    return "\n".join(["**On.** Each hour these go in by themselves, at most 100, and none sooner than an hour after its last push:", "", *(what[l] for l in letters), "",
                      "Votes, people in office, tribal nations, files for 1,000 places and more, corrections, anything with a script, and everything with a doubt still wait for you. "
                      "If more than 1 in 50 turns out wrong, it turns itself off and tells you here. To stop it at once: \x60auto off\x60"])


def main(part):
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    if not allowed(event):
        return
    said, at, number = event["comment"]["body"] or "", when(event["comment"]["created_at"]), event["issue"]["number"]
    asked, other, switch = ASKED.fullmatch(said), DOWN.fullmatch(said), AUTO.fullmatch(said)
    if part == "hear" and (asked or other or switch):
        # This part never waits, so `auto off` and `hold` count while something is still being merged.
        api(f"issues/comments/{event['comment']['id']}/reactions", "POST", {"content": "eyes"})
        if asked:
            branch.add(ledger.NAME, "The owner is merging", lambda folder: ledger.write(folder, "orders.jsonl", {"merge": asked[1].upper(), "at": stamp(at), "by": "owner"}))
            with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                print("merge=yes", file=output)
            return
        text, publish = down(other[1], other[2].lower(), at) if other else (auto((switch[1] or "").lower() == "on", switch[2], at), False)
        if publish:
            api("actions/workflows/publish.yml/dispatches", "POST", {"ref": "main"})
        answer(number, text)
        today.main()
    if part == "merge" and asked:
        text, done = merge(event, asked[1].upper(), set(re.findall(r"\d+", asked[2] or "")), at)
        if done:
            # A merge made with a workflow's own token starts nothing by itself, so this is the one publish for all of them.
            api("actions/workflows/publish.yml/dispatches", "POST", {"ref": "main"})
        answer(number, text)
        today.main(gone=done)


if __name__ == "__main__":
    main(sys.argv[1])
