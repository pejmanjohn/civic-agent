"""Open the websites that people sent to civic.sh/send, and leave one small file that says which of them are the town's own.

python3 -I .github/ci/addresses.py addresses.json

It holds no token. What is decided already comes from the public file live.json, so nothing is opened twice. A website that didn't open gets
another try the next day, and three in all. A stranger chose every one of these names, so one that isn't proven leaves here only as a
fingerprint, and never as a word."""
import json
import os
import re
import sys
import tempfile
import time
from datetime import timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT), str(ROOT / "registry")]
import websites
from engine import download, github, registry
from ledger import now, stamp, when
from sites import fingerprint

SENT = "https://civic.sh/send/websites.json"
LIVE = f"https://raw.githubusercontent.com/{github.REPO}/live/live.json"
MOST, TRIES = 40, 3
HOST = re.compile(r"(?=.{4,120}$)(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]")


def ask(url):
    with tempfile.TemporaryDirectory() as folder:
        said = json.loads(download.fetch(url, Path(folder), limit=5_000_000, seconds=30).path.read_text(encoding="utf-8"))
    return said if isinstance(said, dict) else {}


def waiting():
    """Everything that people sent and that waits, the oldest first."""
    after = ""
    for _ in range(20):
        said = ask(SENT + (f"?after={after}" if after else ""))
        for one in said.get("websites") or []:
            if isinstance(one, dict) and isinstance(one.get("place"), str) and isinstance(one.get("host"), str) and HOST.fullmatch(one["host"]) and registry.place(one["place"]):
                yield {"place": one["place"], "host": one["host"], **({"on": one["on"]} if isinstance(one.get("on"), str) and not download.address_problem(one["on"]) else {})}
        after = str(said.get("after") or "")
        if not re.fullmatch(r"\d{1,15}\.[a-z0-9/-]{1,120}", after):
            return


def due(sent, live, at):
    """What to open now. `websites` in live.json is decided, and `websites_tried` says how often one didn't open and when last."""
    decided = {w.get("print") for w in live.get("websites") or [] if isinstance(w, dict)}
    tried = live.get("websites_tried") if isinstance(live.get("websites_tried"), dict) else {}
    seen = set()
    for one in sent:
        print_ = fingerprint(**one)
        times, last = (tried.get(print_) or [0, ""])[:2]
        if print_ in decided | seen or times >= TRIES or last and when(last) > at - timedelta(hours=20):
            continue
        seen.add(print_)
        yield one


def look(todo, live):
    """One line for each. `proven` has the address, and the others have none. live.json says which places lost the address in the registry, and which names that people sent were lost."""
    said = lambda key: [one for one in live.get(key) or () if isinstance(one, str)] if isinstance(live.get(key), list) else []
    if not todo:
        return []
    prints = said("websites_lost_prints")
    # The site shows the old address until the next publish. What is opened here comes from main, which can have the right one already.
    lost = [i for i in said("websites_lost") if not prints or (there := registry.place(i)) and fingerprint(i, there.website) in prints]
    with tempfile.TemporaryDirectory() as folder:
        given, out = Path(folder) / "sent.json", Path(folder) / "out.json"
        given.write_text(json.dumps({"websites": todo, "lost": lost, "names": said("names_lost")}), encoding="utf-8")
        found = websites.sent(given, out)
    return [{"place": o["place"], "print": fingerprint(o["place"], o["host"], o["on"]), "website": o["website"], "state": o["state"]} for o in found]


def main(out):
    at = now()
    try:
        sent, live = list(waiting()), ask(LIVE)
    except (download.DownloadError, ValueError) as error:
        # Without live.json nobody knows what was opened already, and opening it all again would knock on strangers' doors.
        print(f"Nothing was opened, because civic.sh or GitHub didn't answer: {error}")
        return
    todo = []
    for one in due(sent, live, at):
        todo.append(one)
        if len(todo) == MOST:
            break
    began, found = time.monotonic(), look(todo, live)
    count = {state: sum(o["state"] == state for o in found) for state in ("proven", "not-proven", "not-opened")}
    print(f"{len(sent)} wait, {len(found)} opened in {time.monotonic() - began:.0f} seconds: " + ", ".join(f"{n} {state}" for state, n in count.items()) + ".")
    if found:
        Path(out).write_text(json.dumps({"at": stamp(at), "websites": found}), encoding="utf-8")
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as output:
            print("found=yes", file=output)


if __name__ == "__main__":
    main(sys.argv[1])
