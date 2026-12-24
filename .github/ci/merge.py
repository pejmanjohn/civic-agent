"""The owner's words on "Today": `merge A`, `merge B except 214`, `hold id/boise/budget`, `release id/boise/budget`. Anybody else's do nothing.
Only what stood on the list is merged, and only at the commit that stood there."""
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
import ledger
import standing
import today
from engine import source
from ledger import stamp, when
from report import MARK, api, facts_in, pages

# The issue is written again each hour, maybe while the owner is reading it. What joined a list just now wasn't seen yet.
SEEN = timedelta(minutes=10)
ASKED = re.compile(r"\s*merge\s+([abc])(?:\s+except\s+((?:#?\d+[\s,]*(?:and\s+)?)+))?\s*\.?\s*", re.I)
DOWN = re.compile(r"\s*(hold|release)\s+(?:https://civic\.sh/|places/)?([a-z0-9-]+(?:/[a-z0-9-]+){1,4})/?\s*", re.I)


class Skip(Exception):
    """Why one pull request stays where it is."""


def allowed(event):
    """The owner of the repository, on our own issue. Being a collaborator isn't enough."""
    who, owner, issue = event["comment"]["user"], event["repository"]["owner"], event["issue"]
    return (event["action"] == "created" and who["type"] == "User" and who["id"] == owner["id"] and event["comment"]["author_association"] == "OWNER"
            and issue["state"] == "open" and issue["user"]["login"] == "github-actions[bot]" and (issue["body"] or "").startswith(today.MARK) and "pull_request" not in issue)


def one(number, sha, letter):
    """Merge one, after asking GitHub about it again. GitHub itself refuses when the commit isn't the one we name."""
    pr = api(f"pulls/{number}")
    labels = {l["name"] for l in pr["labels"]}
    if pr["merged"]:
        raise Skip("it is in already")
    if pr["state"] != "open" or pr["draft"] or pr["base"]["ref"] != "main":
        raise Skip("it was closed or taken back")
    if pr["head"]["sha"] != sha:
        raise Skip("its author changed it after it was listed")
    if labels & {*standing.READER, "waiting on contributor"} or not labels & ({"ready"} if letter != "C" else {"ready", "look closely"}):
        raise Skip("its label changed after it was listed")
    said = next((facts_in(c["body"]) for c in pages(f"issues/{number}/comments") if c["user"]["login"] == "github-actions[bot]" and c["body"].startswith(MARK)), {})
    if said.get("sha") != sha:
        raise Skip("the checks for its newest commit aren't done")
    # Our own words, because a title or a message in the branch is a stranger's, and what goes into main stays.
    words = {"sha": sha, "merge_method": "squash", "commit_title": f"{'Correct' if letter == 'C' else 'Add'} {said['source']} (#{number})",
             "commit_message": f"Merged by the owner with \"merge {letter}\"."}
    for wait in (2, 5, 10, 0):
        try:
            api(f"pulls/{number}/merge", "PUT", words)
            return said["source"]
        except subprocess.CalledProcessError as error:
            told = json.loads(error.output or b"{}")
            # GitHub needs a moment to look at main again after each merge.
            if wait and str(told.get("status")) in ("405", "409") and "odified" in str(told.get("message")):
                time.sleep(wait)
                continue
            raise Skip("GitHub says it can't be merged. Open it to see why") from None


def merge(event, letter, but, at):
    listed = today.lists_in(event["issue"]["body"]).get(letter, {})
    done, left = {}, {}
    for number, (sha, since) in listed.items():
        if number in but:
            left[number] = "you said except"
            continue
        if when(since) > at - SEEN:
            left[number] = "it came onto the list in the last ten minutes, so you may not have seen it. Write it again to take it too"
            continue
        try:
            done[number] = one(int(number), sha, letter)
        except Skip as why:
            left[number] = str(why)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            left[number] = "GitHub didn't answer. Try again"
        time.sleep(1)
    if not listed:
        return f"There is nothing on list {letter} right now.", False
    lines = [f"**{len(done)} merged.** " + ("They go on the map together, in about an hour. Everybody who sent one hears about it then." if done else "")]
    lines += ["", ", ".join(f"#{n}" for n in done)] * bool(done)
    lines += ["", f"**{len(left)} left where they were**", ""] * bool(left) + [f"- #{n}: {why}." for n, why in left.items()]
    return "\n".join(lines), bool(done)


def down(event, word, name, at):
    """Take a published record off the site, or bring it back. The folder in main stays as it is."""
    held = word.lower() == "hold"
    if not (source.PLACES / name / "source.json").is_file():
        return f"There is no record at \x60{name}\x60. Copy its address from civic.sh, such as \x60id/boise/budget\x60.", False

    if held and name.startswith("wa/"):
        return (f"Nothing changed. Washington's own pages are written from its records by name, so leaving \x60{name}\x60 out would stop the whole site from publishing, "
                "and it would stay up. \"Hide a record\" in docs/owner.md says how to block its page this minute. Then correct the folder."), False

    def change(folder):
        if (name in ledger.held(ledger.load(folder))) == held:
            return False
        ledger.write(folder, "holds.jsonl", {"source": name, "held": held, "at": stamp(at)})
        return True

    if not branch.add(ledger.NAME, "The owner took a record down" if held else "The owner brought a record back", change):
        return f"\x60{name}\x60 is {'down' if held else 'up'} already.", False
    return (f"\x60{name}\x60 {'comes off the site and out of the MCP' if held else 'comes back'} with the publish that starts now. That takes about an hour."
            + (" To hide it this minute, see \"Hide a record\" in docs/owner.md." if held else "")), True


def main():
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    if not allowed(event):
        return
    said, at = event["comment"]["body"] or "", when(event["comment"]["created_at"])
    asked, other = ASKED.fullmatch(said), DOWN.fullmatch(said)
    if not asked and not other:
        return
    api(f"issues/comments/{event['comment']['id']}/reactions", "POST", {"content": "eyes"})
    if asked:
        answer, publish = merge(event, asked[1].upper(), set(re.findall(r"\d+", asked[2] or "")), at)
    else:
        answer, publish = down(event, other[1], other[2].lower(), at)
    if publish:
        # A merge made with a workflow's own token starts nothing by itself, so this is the one publish for all of them.
        api("actions/workflows/publish.yml/dispatches", "POST", {"ref": "main"})
    api(f"issues/{event['issue']['number']}/comments", "POST", {"body": answer})
    if publish:
        today.main()


if __name__ == "__main__":
    main()
