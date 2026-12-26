"""The official websites that people sent for their town, and what our program saw when it opened them. addresses.yml opens them and holds no token. This takes its
file the way it takes a stranger's, because that job had just visited strangers. live.json then says which place has a proven one, and the page shows it from then on.

A name that isn't proven is a stranger's word, and live.json is public. So only a fingerprint of it stands there, and the Worker knows which one it belongs to."""
import csv
import hashlib
import os
import re
import zipfile
from datetime import timedelta
from pathlib import Path

import branch
import ledger
import links
from engine import download, online, registry
from ledger import stamp, when
from published import named
from report import api, link, literal, table

FLOW = ".github/workflows/addresses.yml"
CHECKED = Path("registry/websites/checked.csv")
STATES = ("proven", "not-proven", "not-opened")
HOME = re.compile(r"https://((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9])/")
FORGET = timedelta(days=7)               # The Worker has forgotten the link by then. When it comes again, it is opened again.
KEPT = timedelta(days=365)               # An address that main replaced stays named for a year. No publish takes that long to bring the new one.
MOST, MOST_SHOWN, TRIES = 200, 3000, 3   # Lines of one file, lines of live.json, and how often one that doesn't open is tried.


def fingerprint(place, host, on=""):
    """The same as fingerprint() in mcp/src/links.ts. With another page that links to it, the same address is a new question."""
    return hashlib.sha256(f"{place} {host} {on}".strip().encode()).hexdigest()[:16]


def fine(website):
    """A front page and nothing more. After a redirect it is the page that chose this name, and agents read live.json."""
    host = HOME.fullmatch(website) if type(website) is str and len(website) < 200 else None
    return bool(host) and not download.address_problem(website) and not online.gives_orders(re.sub(r"[-.]+", " ", host[1]))


def take(found, held, at):
    """Lay the lines of one file over what we know. True when it said something new. A line that can't be right is left out, so one odd page never hides the others."""
    if type(found) is not dict or set(found) - {"pages"} != {"at", "websites"} or type(found["websites"]) is not list or len(found["websites"]) > MOST:
        raise ValueError("The file with the websites has another shape.")
    new = False
    for one in found["websites"]:
        if type(one) is not dict or type(one.get("place")) is not str or not re.fullmatch("[0-9a-f]{16}", str(one.get("print"))) or one.get("state") not in STATES:
            continue
        place, before = registry.place(one["place"]), held.get(one["print"], {})
        if place is None or not place.active:
            continue
        state = "not-proven" if one["state"] == "proven" and not fine(one.get("website")) else one["state"]
        if state == "not-opened" and before.get("state", state) != state:              # A site that is down today says nothing against yesterday.
            continue
        held[one["print"]] = {"place": place.id, "website": one["website"] if state == "proven" else "", "state": state, "at": stamp(at), "tries": before.get("tries", 0) + (state == "not-opened")}
        new = True
    return new


def ours(run, flow=FLOW):
    """GitHub names a run by its file and its branch, and somebody's copy can have both. Neither of these two events can come from a pull request."""
    return run["event"] in ("schedule", "workflow_dispatch") and run["path"].partition("@")[0] == flow and run["head_branch"] == "main" and str(run["head_repository"]["id"]) == os.environ["GITHUB_REPOSITORY_ID"]


def collect(state, book, at, opened):
    """Take in what the runs since the last time left. `opened` opens one stored file. True when there was something new."""
    mine, new = state.setdefault("sites", {"runs": [], "held": {}}), False
    if Path(FLOW).is_file():
        for run in reversed(api("actions/workflows/addresses.yml/runs?branch=main&status=completed&per_page=20")["workflow_runs"]):
            if run["id"] in mine["runs"] or not ours(run):
                continue
            for item in api(f"actions/runs/{run['id']}/artifacts?name=addresses")["artifacts"][:1]:
                try:
                    if not item["expired"] and item["size_in_bytes"] < 200_000:
                        found, then = opened(item["id"], "addresses.json"), when(run["created_at"])              # When it was opened, and not when we came by.
                        new |= take(found, mine["held"], then) | links.looked(state, found.get("pages"), set(ledger.held(book)), then)
                except (ValueError, KeyError, TypeError, zipfile.BadZipFile) as error:
                    print(f"A file with websites was left out: {type(error).__name__}.")
            mine["runs"] = [*mine["runs"], run["id"]][-100:]
    settle(mine["held"], book, at)
    return new


def settle(held, book, at):
    """Forget what nobody needs any more. A proven one stays until the site was published with a registry that has it, and a later look at that place wins over it."""
    rows = {}
    if CHECKED.is_file():
        with CHECKED.open(encoding="utf-8", newline="") as stream:
            rows = {r["place"]: r for r in csv.DictReader(stream)}
    for key, one in list(held.items()):
        place, row = registry.place(one["place"]), rows.get(one["place"], {})
        if place is None or not place.active or one["state"] != "proven" and when(one["at"]) < at - FORGET:
            del held[key]
        elif one["state"] == "proven" and place.website.rstrip("/") == one["website"].rstrip("/"):
            one.setdefault("home", stamp(at))
            if any(when(line["at"]) > when(one["home"]) for line in book["on"]):
                del held[key]
        elif one["state"] == "proven" and row.get("checked", "") > one["at"][:10] and row["website"].rstrip("/") != one["website"].rstrip("/"):
            del held[key]


def shown(state, book):
    """For live.json. `websites` is decided: addresses.py never opens those again, and a town's page takes the newest one with an address. `websites_tried` didn't open:
    how often, and when last. After the third time that is an answer, too, so no page says "we're checking" for ever.
    `websites_held` are the towns where the owner wants none that somebody sent, whoever said it is theirs. The Worker settles a .gov name of the federal list alone, and
    it never comes by here."""
    down, held = set(ledger.held(book)), sorted(state.get("sites", {}).get("held", {}).items(), key=lambda i: i[1]["at"], reverse=True)[:MOST_SHOWN]
    waits = lambda one: one["state"] == "not-opened" and one["tries"] < TRIES
    return {"websites": [{"place": one["place"], "print": key, "website": "" if f"{one['place']}/website" in down else one["website"], "at": one["at"]} for key, one in held if not waits(one)],
            "websites_tried": {key: [one["tries"], one["at"]] for key, one in held if waits(one)},
            "websites_held": sorted(name.removesuffix("/website") for name in down if name.endswith("/website"))}


def order(away, name, at):
    """The owner's word: show no website that somebody sent for this town, or show it again. It needs no publish, because the page asks live.json. It holds for every
    active place, also when nothing came by here, because the Worker settles some alone."""
    place = registry.place(name.rpartition("/")[0])
    if place is None or not place.active:
        return f"Nothing changed. There is no place at `{name.rpartition('/')[0]}`. Copy its address from civic.sh, such as `hold id/boise/website`."

    def change(folder):
        if (name in ledger.held(ledger.load(folder))) == away:
            return False
        ledger.write(folder, "orders.jsonl", {"source": name, "held": away, "at": stamp(at), "by": "owner"})
        return True

    if not branch.add(ledger.NAME, "The owner holds a website back" if away else "The owner let a website go on", change):
        return f"Websites that somebody sent for {named(place)} are {'held' if away else 'not held'} already."
    api("actions/workflows/keep.yml/dispatches", "POST", {"ref": "main"})
    if not away:
        return f"The page of {named(place)} may show a website that somebody sent again, in a few minutes."
    return (f"The page of {named(place)} shows no website that somebody sent, in a few minutes and until you write `release {name}`. "
            "One from the registry stays. It is corrected in `registry/websites/checked.csv`.")


def from_the_month(state, at):
    """The websites that the monthly round found dead, for sale or in somebody else's hands. Every look asks if there is a newer round, which is one small request, and opens only
    that one. A website that somebody sent, and that was proven before the round began, is proven no more."""
    from today import MONTHLY, last_month
    before = state["month"]
    newest = [run for run in api("actions/workflows/monthly.yml/runs?branch=main&status=success&per_page=20")["workflow_runs"] if ours(run, MONTHLY)][:1]
    if not newest or newest[0]["id"] == before.get("run"):
        return
    found = last_month(newest)
    names = set(before.get("names", []))
    state["month"] = {"run": newest[0]["id"], "lost": {place: said["site"] for place, said in found["dead"].items()} if found else before.get("lost", {}), "was": replaced(before, at)}
    host = lambda one: HOME.fullmatch(one["website"])[1].removeprefix("www.")
    held = [one for one in state.get("sites", {}).get("held", {}).values() if found and one["state"] == "proven" and one["at"] < found["at"]]
    names |= {host(one) for one in held if one["website"] == found.get("sent", {}).get(one["place"])}
    for one in held:
        parts = host(one).split(".")
        if any(".".join(parts[i:]) in names for i in range(len(parts) - 1)):              # Also a name under it.
            one.update(state="not-proven", website="", at=stamp(at))
    state["month"]["names"] = sorted(names)              # For good: an old link to one still stands, and whoever has it now can write the town's name on a page.


def replaced(month, at):
    """[[place, address, when]] of the lost ones that main has another address for by now, or none. No later round opens them again, and the site can have them until the next publish."""
    known = {(place, site): then for place, site, then in month.get("was", [])}
    known = {**{(place, site): stamp(at) for place, site in month.get("lost", {}).items()}, **known}
    return [[place, site, then] for (place, site), then in sorted(known.items()) if when(then) > at - KEPT and (there := registry.place(place)) and there.website != site]


def lost(state):
    """For live.json: the places whose address leads nowhere, or to a stranger, and which address that is, by its fingerprint. The site takes its addresses from its own database, so
    each one stays here also when main has the right one already. The Worker hides it from this minute on, and shows the right one as soon as a publish brings it."""
    month = state.get("month", {})
    found = {(place, site) for place, site in month.get("lost", {}).items() if registry.place(place)}
    found |= {(place, site) for place, site, _ in month.get("was", []) if (there := registry.place(place)) and there.website != site}              # Or main has it back.
    return {"websites_lost": sorted({place for place, _ in found}), "websites_lost_prints": sorted(fingerprint(*one) for one in found)}


def proven(live_file):
    return {one["place"]: one["website"] for one in reversed(live_file.get("websites") or []) if one["website"]}


def lines(live_file):
    """For the owner. Nothing here needs them, unless one is wrong."""
    found = proven(live_file)
    if not found:
        return []
    some = sorted(found.items(), key=lambda i: (-(registry.place(i[0]).population or 0), i[0]))
    return [f"<details><summary>{len(found):,} official website{'s' * (len(found) != 1)} that people sent, shown already.</summary>", "",
            f"Our program opened each one, and an official website speaks for it. Is one wrong? Write \x60hold {some[0][0]}/website\x60, and it is gone within minutes. The next monthly round opens them again.", "",
            table((), [[literal(id, 120), link(site)] for id, site in some[:40]]), "</details>"]
