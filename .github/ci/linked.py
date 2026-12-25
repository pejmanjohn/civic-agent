"""Somebody sent a page on a website that nobody can place, with the form on GitHub. Does the place's own website link to it? Then it is as good as the place's own word.

python3 -I .github/ci/linked.py asked pages.json                  with a token that can only read: which issues wait for this, and their addresses as data
python3 -I .github/ci/linked.py look pages.json addresses.json    without a token: open each place's own front page, and add what it says to the file for keep.py

The address itself is never opened here. The link has to lead to exactly that page, or to a website whose name is the place's. A town links to its newspaper and to
Facebook, too, and a name that only looks like the town's is linked by nobody."""
import json
import os
import re
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT), str(ROOT / "registry")]
import ledger
import links
import websites
from engine import check, download, registry, renew
from ledger import stamp, when

MOST, PAUSE = 20, timedelta(hours=20)              # Pages in one run, and how long one that didn't open rests.


def due(notes, issues, down, at):
    """The strange ones that wait for a look: [{"print", "place", "site", "link"}]. The address comes from the issue, and is still the one that the writer saw."""
    held, found = notes.get("links", {}).get("held", {}), []
    for issue in reversed(issues):
        one, (said, link) = held.get(str(issue["number"])), links.read(issue)
        if one and one["state"] == "strange" and one["mark"] == said["mark"] and (not one.get("looked") or when(one["looked"]) < at - PAUSE):
            found.append({"print": one["mark"], "place": one["place"], "site": links.vouches(notes, one["place"], down), "link": link})
    return found[:MOST]


def named(host, place):
    """Is one part of this name the place's own, such as cityofgardenaca in cityofgardenaca.nextrequest.com? A town links to its chamber and its hospital, too, and theirs say more."""
    state, name = registry.place(place.state), websites._core(place.name)
    plain = lambda text: re.sub("[^a-z]", "", text.lower())
    before, after = ("", "cityof", "townof", "villageof", "countyof", "boroughof", "townshipof", "city", "town", "ci", "co", place.state), ("", place.state, plain(state.name), "city", "town", "village", "county", "gov")
    return len(name) > 3 and any(plain(part) == f"{a}{name}{b}{c}" for part in host.split(".")[:-1] for a in before for b in after for c in ("", place.state))


def same(address):
    """An address without what makes no difference to where it leads."""
    return re.sub(r"^https?://(?:www\.)?|/$", "", urldefrag(address)[0])


def speaks(site, link, place):
    """linked, not-linked, or not-opened when another day may tell more."""
    host = check._host(link)
    # civic.sh/send never takes a page on a website where anybody can have one.
    if download.address_problem(link) or not site or check._is_shared(host):
        return "not-linked"
    found = websites.look(site)
    if found["state"] in (websites.SILENT, websites.ERROR, websites.NO_ANSWER):
        return "not-opened"
    was, is_now = check._host(site), check._host(found["url"])
    # Many towns moved, most often to a .gov. A name that isn't official can also have been sold, and then it speaks for nobody.
    moved = was != is_now
    if found["state"] != websites.OPENS or not found.get("safe") or moved and not (websites._official(was, place.state) or websites._official(is_now, place.state)):
        return "not-linked"
    if not moved and not websites._official(is_now, place.state) and websites.verdict(websites.marks(place, found))[0] != websites.OWN:              # Or sold, with a new page under the old name.
        return "not-linked"
    if moved and (host == is_now or host.endswith("." + is_now)) and not check._is_shared(is_now):              # It is the town's own website, and our list has the old one.
        return "linked"
    if host in found["links"] and named(host, place):
        return "linked"
    if host in found["links"] and found["url"].startswith("https://"):
        with tempfile.TemporaryDirectory() as folder:
            return "linked" if same(link) in {same(url) for url, _ in renew.links(found["url"], Path(folder))} else "not-linked"
    return "not-linked"


def look(todo):
    def one(asked):
        try:
            return {"print": asked["print"], "site": asked["site"], "state": speaks(asked["site"], asked["link"], registry.place(asked["place"]))}
        except Exception as error:              # One odd page must not end the round.
            print(f"One place's website couldn't be read: {type(error).__name__}")
            return {"print": asked["print"], "site": asked["site"], "state": "not-opened"}
    with ThreadPoolExecutor(6) as pool:
        return list(pool.map(one, todo[:MOST]))


def main(part, pages, out=None):
    at = ledger.now()
    if part == "asked":
        import keep
        notes = keep.newest()
        waits = any(one["state"] == "strange" for one in notes.get("links", {}).get("held", {}).values())
        found = due(notes, links.opened(), ledger.held(ledger.newest(at)), at) if waits else []
        print(f"{len(found)} pages wait for a look at the place's own website.")
        if found:
            Path(pages).write_text(json.dumps(found), encoding="utf-8")
        return
    found = look(json.loads(Path(pages).read_text(encoding="utf-8"))) if Path(pages).is_file() else []
    if found:
        held = json.loads(Path(out).read_text(encoding="utf-8")) if Path(out).is_file() else {"at": stamp(at), "websites": []}
        Path(out).write_text(json.dumps({**held, "pages": found}), encoding="utf-8")
        print(", ".join(f"{sum(one['state'] == state for one in found)} {state}" for state in ("linked", "not-linked", "not-opened")) + ".")
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as output:
            print("found=yes", file=output)


if __name__ == "__main__":
    main(*sys.argv[1:])
