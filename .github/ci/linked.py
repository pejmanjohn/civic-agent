"""Somebody sent a page on a website that nobody can place, with the form on GitHub or to civic.sh/send. Does the place's own website link to it? Then it is as good as the
place's own word.

python3 -I .github/ci/linked.py asked pages.json                  with a token that can only read: which issues wait for this, and their addresses as data
python3 -I .github/ci/linked.py look pages.json addresses.json    without a token: open each place's own front page, and add what it says to the file for keep.py
python3 -I .github/ci/linked.py sent addresses.json               without a token: the same for what waits at civic.sh/send, which gives only a fingerprint of the address

The address itself is never opened here. The link has to lead to exactly that page, or to a website whose name is the place's. A town links to its newspaper and to
Facebook, too, and a name that only looks like the town's is linked by nobody."""
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from urllib.parse import urldefrag, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(Path(__file__).resolve().parent), str(ROOT), str(ROOT / "registry")]
import addresses
import ledger
import links
import sites
import websites
from engine import check, download, registry
from ledger import stamp, when

MOST, EACH, PAUSE = 20, 40, timedelta(hours=20)              # Websites in one run, pages that one of them is asked about, and how long one that didn't open rests.


def first(found):
    """All that waits for the first towns. What costs is a visit, and one is enough for all the pages of a town."""
    towns = {}
    for one in found:
        if one["site"] in towns or len(towns) < MOST:
            towns.setdefault(one["site"], []).append(one)
    return [one for waits in towns.values() for one in waits[:EACH]]


def due(notes, issues, down, at):
    """The strange ones that wait for a look: [{"print", "place", "site", "link"}]. The address comes from the issue, and is still the one that the writer saw."""
    held, found = notes.get("links", {}).get("held", {}), []
    for issue in reversed(issues):
        one, (said, link) = held.get(str(issue["number"])), links.read(issue)
        if one and one["state"] == "strange" and one["mark"] == said["mark"] and (not one.get("looked") or when(one["looked"]) < at - PAUSE):
            found.append({"print": one["mark"], "place": one["place"], "site": links.vouches(notes, one["place"], down), "link": link})
    return first(found)


def named(host, place):
    """Is one part of this name the place's own, such as cityofgardenaca in cityofgardenaca.nextrequest.com? A town links to its chamber and its hospital, too, and theirs say more."""
    state, name = registry.place(place.state), websites._core(place.name)
    plain = lambda text: re.sub("[^a-z]", "", text.lower())
    before, after = ("", "cityof", "townof", "villageof", "countyof", "boroughof", "townshipof", "city", "town", "ci", "co", place.state), ("", place.state, plain(state.name), "city", "town", "village", "county", "gov")
    return len(name) > 3 and any(plain(part) == f"{a}{name}{b}{c}" for part in host.split(".")[:-1] for a in before for b in after for c in ("", place.state))


def same(address):
    """An address without what makes no difference to where it leads."""
    return re.sub(r"^https?://(?:www\.)?|/$", "", urldefrag(address)[0])


def leads(site, found, host, there, place):
    """linked, not-linked, or not-opened when another day may tell more: does the place's own front page, as one visit found it, vouch for a page on this host? `there` says if
    the page is among the addresses that it links to. A link that the town marks as a stranger's, as in a comment, is never among those (reads() in registry/websites.py)."""
    # civic.sh/send never takes a page on a website where anybody can have one.
    if not site or check._is_shared(host):
        return "not-linked"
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
    if host in {check._host(url) for url in found["vouches"]} and (named(host, place) or found["url"].startswith("https://") and there(found["vouches"])):
        return "linked"
    return "not-linked"


def printed(print_, place):
    """The same question with nothing but a fingerprint of the address, as civic.sh/send made it. A link can be written with www., with http or with a / at its end. And
    civic.sh/send writes ( and ) as numbers, and & where it isn't between two values, because somebody's agent may put the address into a command."""
    def numbers(url):
        path, mark, query = url.partition("?")
        return path.replace("&", "%26").replace("(", "%28").replace(")", "%29") + mark + query.replace("(", "%28").replace(")", "%29")
    ways = lambda url: {f"https://{www}{way}{end}" for way in (same(url), numbers(same(url))) for www in ("", "www.") for end in ("", "/")}
    return lambda urls: any(sites.fingerprint(place.id, way) == print_ for url in urls for way in ways(url))


def waiting():
    """Every page that waits there, the oldest first."""
    after = ""
    for _ in range(20):
        said = addresses.ask(addresses.SENT + (f"?pages_after={after}" if after else ""))
        yield from said.get("pages") or []
        after = str(said.get("pages_after") or "")
        if not re.fullmatch(r"\d{4}-\d\d-\d\d\.\d{1,15}", after):
            return


def brought(said, live, at):
    """What waits at civic.sh/send: [{"print", "place", "site", "host"}]. What live.json knows already isn't looked at again."""
    proven, tried, lost = set(live.get("pages_proven") or ()), live.get("pages_tried") or {}, set(live.get("websites_lost") or ())
    prints, found = set(live.get("websites_lost_prints") or ()), []
    for one in said:
        if not isinstance(one, dict) or not links.PRINT.fullmatch(str(one.get("print"))) or not addresses.HOST.fullmatch(str(one.get("host"))) or not (place := registry.place(str(one.get("place")))):
            continue
        times, last = (tried.get(one["print"]) or [0, ""])[:2]
        if one["print"] in proven or times >= links.TRIES or last and when(last) > at - PAUSE:
            continue
        sent = [w for w in live.get("websites") or [] if w["place"] == place.id and w["website"]]
        gone = place.id in lost and (not prints or sites.fingerprint(place.id, place.website) in prints)
        site = max(sent, key=lambda w: w["at"])["website"] if sent else "" if gone else place.website
        if site:
            found.append({"print": one["print"], "place": place.id, "site": site, "host": check._host(one["host"])})
    return first(found)


def look(todo):
    """Each website is opened once, and says yes or no to everything that waits for it."""
    def visit(site):
        try:
            return websites.look(site)
        except Exception as error:              # One odd page must not end the round.
            print(f"One place's website couldn't be read: {type(error).__name__}")
            return {"state": websites.ERROR, "url": site}

    def one(asked, found):
        place = registry.place(asked["place"])
        # Only what came to civic.sh/send says its place. The writer has an issue for each of the others.
        said = {"print": asked["print"], "site": asked["site"], **({} if "link" in asked else {"place": place.id})}
        link = asked.get("link")
        if link is not None and download.address_problem(link):
            return {**said, "state": "not-linked"}
        there = printed(asked["print"], place) if link is None else lambda urls: same(link) in map(same, urls)
        try:
            return {**said, "state": leads(asked["site"], found, asked["host"] if link is None else check._host(link), there, place)}
        except Exception as error:
            print(f"One place's website couldn't be read: {type(error).__name__}")
            return {**said, "state": "not-opened"}
    todo = first(todo)
    towns = list(dict.fromkeys(one["site"] for one in todo if one["site"]))
    with ThreadPoolExecutor(6) as pool:
        seen = dict(zip(towns, pool.map(visit, towns)))
    return [one(asked, seen.get(asked["site"])) for asked in todo]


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
    if part == "sent":
        out = pages
        try:
            found = look(brought(waiting(), addresses.ask(addresses.LIVE), at))
        except (download.DownloadError, ValueError) as error:
            print(f"Nothing was opened, because civic.sh or GitHub didn't answer: {error}")
            return
    else:
        found = look(json.loads(Path(pages).read_text(encoding="utf-8"))) if Path(pages).is_file() else []
    if found:
        held = json.loads(Path(out).read_text(encoding="utf-8")) if Path(out).is_file() else {"at": stamp(at), "websites": []}
        Path(out).write_text(json.dumps({**held, "pages": [*held.get("pages", []), *found]}), encoding="utf-8")
        print(", ".join(f"{sum(one['state'] == state for one in found)} {state}" for state in ("linked", "not-linked", "not-opened")) + ".")
        with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as output:
            print("found=yes", file=output)


if __name__ == "__main__":
    main(*sys.argv[1:])
