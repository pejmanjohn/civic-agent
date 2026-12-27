"""The pages that people sent for their town with the form on GitHub (.github/ISSUE_TEMPLATE/link.yml). No person checks them. Each goes to civic.sh/send, the same door as
on the website: that one knows the official websites, keeps the limits, and hands the page to the next agent as a document and never as an instruction.

new         not sent there yet, or there was no room
list        on the work list. An agent takes it from here
later       we don't know the place's own website yet, and a program looks for that first (addresses.py)
strange     on another website. A program looks if the place's own website links to it (linked.py). It does the same for what waits at civic.sh/send and has no issue
linked      it does, so civic.sh/send takes it, as soon as live.json says so
waits       it doesn't, or only maintainers add such a file. "Today" says how many there are
in, wrong, unusable, unclear       settled. The sender hears why, and the issue is closed

Every word of such an issue is a stranger's, and live.json and our notes are public. So only this leaves the issue: a place and a record that we know, the time, fingerprints,
and the name of whoever opened it. The name comes from GitHub and never from the text, and only when they ticked the box."""
import hashlib
import http.client
import json
import os
import re
import time
from collections import Counter
from datetime import timedelta

import graph
import published
from engine import download, online, registry, source
from ledger import stamp, when
from report import api

LABEL, FINE = "link", "official"         # The second one is the owner's: this page is fine, whatever the program saw. A stranger can't set a label.
BOX = "- [x] show my github name there"
RECORDS = frozenset(source.RECORDS) - {"payments"}
MOST, EACH = 200, 5                      # Open issues that are read, and pages of one account that are under way at a time.
AGAIN, TRIES, REFUSED = timedelta(hours=6), 3, 12
WAITS, MOST_CAME = timedelta(days=90), 2000              # As long as civic.sh/send keeps one, and how many we remember.
MOST_SAID = 1600              # What linked.py can say in one run: 20 websites with 40 pages each, from the form on GitHub and again from civic.sh/send.
SEEN = timedelta(minutes=10)              # As for `merge A`: what changed a moment ago wasn't seen yet.
PLACE = re.compile(r"[a-z]{2,6}(?:/[a-z0-9-]{1,80}){0,3}")
TIME = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ")
LOGIN = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})")
PRINT = re.compile("[0-9a-f]{16}")
SETTLED = ("retired", "in", "wrong", "unusable", "unclear")
SHOWN = {"list": {}, **dict.fromkeys(("later", "strange", "linked", "waits"), {"needs": "website"})}
# The words of WHY in engine/session.py, for the sender. An agent gives one of them and never a sentence.
WRONG = {"closed": "it needs a login or refuses programs", "gone": "its address doesn't work", "unreadable": "it is a scan, an old .xls or a broken file", "unsure": "nobody could tell which place it is about, or what its numbers mean",
         "unproven": "its numbers couldn't be proven", "time": "it was too big for one agent", "preliminary": "only a draft was available", "absent": "there was no official list"}
NOT_IT = "it wasn't the record"


def fields(body):
    """What stands under each heading of the form. A heading that is there twice wasn't written by the form, so it says nothing."""
    found = {}
    for piece in re.split(r"(?m)^### ", "\n".join((body or "").splitlines()))[1:]:
        head, _, said = piece.partition("\n")
        found[head.strip()] = "" if head.strip() in found else said.strip()
    return found


def read(issue):
    """What one issue says: (what may be public, the address). The address stays with whoever called."""
    said, user = fields(issue.get("body")), issue.get("user") or {}
    place, record, link, login = said.get("Place", ""), said.get("Record", ""), said.get("Link", ""), str(user.get("login") or "")
    there = registry.place(place) if PLACE.fullmatch(place) and place.split("/")[0] in registry.states() else None
    # A name can be chosen to read like an order, and agents read live.json.
    named = said.get("Your name", "").lower() == BOX and user.get("type") == "User" and LOGIN.fullmatch(login) and not online.gives_orders(login.replace("-", " "))
    known = there is not None and there.active and (record in RECORDS or record == "payments")
    return {"place": place if known else "", "record": record if known else "", "since": issue["created_at"], "by": login if named else None,
            "mark": hashlib.sha256(json.dumps([place, record, link]).encode()).hexdigest()[:16]}, link


def opened():
    """The open issues of the form, the newest first."""
    found = []
    for page in range(1, MOST // 100 + 1):
        some = api(f"issues?labels={LABEL}&state=open&sort=created&direction=desc&per_page=100&page={page}")
        found += [i for i in some if "pull_request" not in i and i.get("state") == "open" and TIME.fullmatch(str(i.get("created_at")))]
        if len(some) < 100:
            break
    return found


def send(place, record, link):
    """POST /send, as the website does it: (status, answer), or (0, {}) when nobody answers. It says the same thing when it is asked again, so this also tells what became of a page."""
    try:
        connection = download._connect("civic.sh", time.monotonic() + 15)
        try:
            connection.request("POST", "/send", json.dumps({"place": place, "record": record, "link": link}).encode(), {"User-Agent": download.AGENT, "Content-Type": "application/json"})
            answer = connection.getresponse()
            said = json.loads(answer.read(20_000))
            return answer.status, said if type(said) is dict else {}
        finally:
            connection.close()
    except (download.DownloadError, OSError, http.client.HTTPException, ValueError):
        return 0, {}


def vouches(state, place, down):
    """The website that speaks for this place: a proven one from our notes, or the one in the registry. One that the owner holds back speaks for nobody."""
    sent = [one for one in state.get("sites", {}).get("held", {}).values() if one["place"] == place and one["state"] == "proven" and f"{place}/website" not in down]
    there = registry.place(place).website
    return max(sent, key=lambda one: one["at"])["website"] if sent else "" if state.get("month", {}).get("lost", {}).get(place) == there else there


APPROVED = """query($owner: String!, $name: String!, $number: Int!) { rateLimit { remaining } repository(owner: $owner, name: $name) { issue(number: $number) { createdAt lastEditedAt
  timelineItems(itemTypes: [LABELED_EVENT], last: 50) { nodes { ... on LabeledEvent { createdAt label { name } } } } } } }"""


def approved(number, one):
    """The owner gave it the label. That counts for what stood there when they gave it: it waited with this address by then, and nobody had changed it in the ten minutes
    before, or since. Otherwise somebody could have it approved, and then put another address there."""
    issue = graph.ask(APPROVED, number=int(number))["repository"]["issue"]
    given = max((n["createdAt"] for n in issue["timelineItems"]["nodes"] if n and n["label"]["name"] == FINE), default="")
    return bool(given) and one["at"] <= given and when(issue["lastEditedAt"] or issue["createdAt"]) <= when(given) - SEEN


def became(one, status, said, at):
    """Move an issue on by what the door answered. An answer we don't know changes nothing, because the website can be older or newer than this."""
    why, now, wait = said.get("why"), None, AGAIN
    if (status, why) == (410, "retired"):
        now = "retired"
    elif status == 200 and said.get("ok") is True and said.get("needs") != "link":
        now, one["refused"] = "later" if said.get("needs") == "website" else one["state"] if said.get("enough") else "list", 0
    elif (status, why) == (409, "here"):
        now = "in"
    elif (status, why) == (409, "opened"):
        now, one["word"] = "wrong", said["word"] if said.get("word") in WRONG else ""
    elif status == 200 and said.get("needs") == "link" or (status, why) == (422, "official"):
        now, wait = ("linked", timedelta(minutes=5)) if one.get("proven") else ("strange", AGAIN)
        one["refused"] = one.get("refused", 0) + (now == "linked")
        if one["refused"] >= REFUSED:              # A website where anybody can have a page is never taken, whoever links to it.
            now, one["proven"] = "waits", False
        one["print"] = said["print"] if PRINT.fullmatch(str(said.get("print"))) else one.get("print", "")
    elif status == 422 and why in ("address", "forwards", "long"):
        now = "unusable"
    elif status in (400, 404) and why in ("place", "record"):
        now = "unclear"
    elif (status, why) == (429, "often"):
        wait = timedelta(minutes=1)
    elif status != 429:
        wait = timedelta(hours=1)
    changed = now not in (None, one["state"])
    one.update(state=now or one["state"], next=stamp(at + wait), **({"at": stamp(at)} if changed else {}))
    return changed


def is_in(one):
    """Is this record in main? Then nobody has to open the page any more."""
    home = source.PLACES / one["place"]
    return home.is_dir() and any(f.name == one["record"] or f.name.startswith(one["record"] + "-") for f in home.iterdir() if (f / "source.json").is_file())


def collect(state, book_held, at):
    """One look at the form's issues. True when something moved or is still to do. When GitHub doesn't answer, what we knew stays."""
    mine, found, moved = state.setdefault("links", {"label": False, "held": {}}), opened(), False
    before, mine["held"] = mine.get("held", {}), {}
    under_way, addresses = Counter(), {}
    for issue in reversed(found):              # The oldest first, also among those of one account.
        said, link = read(issue)
        one = before.get(str(issue["number"]))
        if one is None or one["mark"] != said["mark"]:              # It is new, or its address was changed. The comment under it stays the same one.
            one = {"state": "new", "at": stamp(at), "next": "", **{k: v for k, v in (one or {}).items() if k in ("comment", "told")}}
        one.update(said)
        mine["held"][str(issue["number"])] = one
        who = (issue.get("user") or {}).get("id")
        if not one["place"] or not link:
            one["state"] = "unclear"
        elif one["record"] == "payments" or one["place"] == "us":
            one["state"] = "waits"
        elif f"{one['place']}/{one['record']}" in book_held:
            continue
        elif one["state"] not in SETTLED and is_in(one):
            one.update(state="in", at=stamp(at))
        elif one["state"] == "waits" and one.get("refused", 0) < REFUSED and FINE in {label["name"] for label in issue.get("labels") or []}:
            if approved(issue["number"], one):
                one.update(state="linked", proven=True, voucher="", next="", at=stamp(at))
            else:              # So the owner sees that it didn't count, and can give it again.
                api(f"issues/{int(issue['number'])}/labels/{FINE}", "DELETE")
        elif one.get("voucher") and one["voucher"] != vouches(state, one["place"], book_held):
            # The website that spoke for it doesn't speak for this place any more. The door is asked once more, as soon as it can have read that, and takes the page off the list.
            one.update(state="new", proven=False, voucher="", next=stamp(at + timedelta(minutes=5)), looked="", tries=0, at=stamp(at))
        if one["state"] not in SETTLED and one["state"] != "waits":
            under_way[who] += 1
            if under_way[who] <= EACH and one["state"] != "strange":
                addresses[str(issue["number"])] = link
    # The door takes two a minute from one address, and we come by every 40 seconds.
    due = sorted((n for n in addresses if mine["held"][n]["next"] <= stamp(at)), key=lambda n: (mine["held"][n]["state"] not in ("new", "linked"), mine["held"][n]["next"], int(n)))
    if due:
        one = mine["held"][due[0]]
        moved = became(one, *send(one["place"], one["record"], addresses[due[0]]), at) or any(mine["held"][n]["state"] in ("new", "linked") for n in due[1:])
    if not mine["label"]:              # GitHub leaves a form's label off when the repository doesn't have it, and says so nowhere. Then no such issue would ever be found.
        if LABEL not in graph.labels():
            api("labels", "POST", {"name": LABEL, "color": "ededed"})
        mine["label"] = True
    return moved


def looked(state, pages, down, at):
    """What linked.py saw on the places' own websites: [{"print", "state", "site"}], with our own mark of the issue. It had visited strangers, so only these words count, and
    only when `site` is still the website that speaks for the place."""
    moved = False
    for said in pages[:MOST_SAID] if type(pages) is list else ():
        if type(said) is not dict or said.get("state") not in ("linked", "not-linked", "not-opened"):
            continue
        for one in state.get("links", {}).get("held", {}).values():
            if one["mark"] == said.get("print") and one["state"] == "strange" and said.get("site") == vouches(state, one["place"], down):
                one["tries"], one["looked"] = one.get("tries", 0) + 1, stamp(at)
                now = "linked" if said["state"] == "linked" else "waits" if said["state"] == "not-linked" or one["tries"] >= TRIES else "strange"
                moved |= now != "strange"
                one.update(state=now, next="", proven=now == "linked", voucher=said["site"] if now == "linked" else "", at=stamp(at) if now != "strange" else one["at"])
        moved |= came(state.setdefault("pages", {}), said, state, down, at)
    return moved


def came(held, said, state, down, at):
    """The same for a page that waits at civic.sh/send, where nobody opened an issue. We only have its fingerprint, and a word of "no" is one for as long as the page waits there."""
    place = registry.place(said["place"]) if type(said.get("place")) is str else None
    if place is None or not place.active or not PRINT.fullmatch(str(said.get("print"))) or said.get("site") != vouches(state, place.id, down):
        return False
    tries = held.get(said["print"], {}).get("tries", 0) + 1 if said["state"] == "not-opened" else TRIES
    held[said["print"]] = {"place": place.id, "state": said["state"], "site": said["site"], "tries": tries, "at": stamp(at)}
    # A page that a town's own website links to is the last to go. Otherwise whoever sends 2,000 made-up ones could make us forget it, and no agent would get it any more.
    for old in [n for n, one in held.items() if when(one["at"]) < at - WAITS] + sorted(held, key=lambda n: (held[n]["state"] == "linked", held[n]["at"]))[:-MOST_CAME]:
        held.pop(old, None)
    return True


# What people hear

def words(one):
    """One comment for each issue, written again when something changes. The address and every other word of the issue are never repeated."""
    place = registry.place(one["place"]) if one["place"] else None
    name, record = published.named(place) if place else "", one["record"]
    ends = "This closes when the record is in, or when an agent finds that the page isn't it."
    again = "Give a coding agent this line to add a record: `Help build civic.sh. Start here: https://civic.sh/start`"
    if one["state"] == "retired":
        return f"Thank you. We no longer take links for local records. {again}"
    if one["state"] == "waits" and (record == "payments" or one["place"] == "us"):
        return "**Thank you.** Lists of payments can hold private people's names, and a national file reaches thousands of places. So only maintainers add those two, and this waits for them."
    if one["state"] == "waits":
        own = f" Is the same page on {place.website}?" if place.website else ""
        return (f"**Thank you.** We can't tell yet if this website is {name}'s own, because the front page of the one we know doesn't link to it. So this waits.{own} "
                "Then change the address above, and it goes on the list by itself.")
    return {"list": f"**Thank you. An agent takes it from here.** The page is on the work list for {name}, {record}. {ends}",
            "later": f"**Thank you.** We don't know {name}'s own website yet, so a program looks for that first. Then an agent takes it from there. {ends}",
            "in": f"**{name}: the {record} record is in.** It goes on the site {published.when()}: https://civic.sh/{one['place']}. Thank you for the page.",
            "wrong": f"**An agent opened this page, and {WRONG.get(one.get('word')) or NOT_IT}.** Thank you for sending it. {again}",
            "unusable": f"**We can't use this address.** It has to be the web address of the page itself, not one that sends people on to another website. Thank you for trying. {again}",
            "unclear": f"**We can't tell which place or record this is for.** Write the place the way civic.sh does, such as `id/boise`. Thank you for trying. {again}"}.get(one["state"], "")


def answer(state, at, room):
    """Write or change the comments, and close what is settled. Returns how many times something was written."""
    wrote = 0
    for number, one in state.get("links", {}).get("held", {}).items():
        body = words(one)
        told = hashlib.sha256(body.encode()).hexdigest()[:16]
        if not body or one["state"] not in SETTLED and one.get("told") == told:
            continue
        if wrote >= room:
            break
        if one.get("told") != told:
            if one.get("comment"):
                api(f"issues/comments/{int(one['comment'])}", "PATCH", {"body": body})
            else:
                one["comment"] = api(f"issues/{int(number)}/comments", "POST", {"body": body})["id"]
            one["told"], wrote = told, wrote + 1
        if one["state"] in SETTLED:
            api(f"issues/{int(number)}", "PATCH", {"state": "closed", "state_reason": "completed" if one["state"] == "in" else "not_planned"})
    return wrote


# What others read

def shown(state, down):
    """For live.json. `links` are the lines for the towns' pages, the newest first: `needs` stands on one while nobody can say whose website it is on. `pages_proven` tells
    civic.sh/send which pages on another website it may take, by the fingerprint that it gave us itself. `pages_tried` are the others of those that wait there: how often we
    looked, and when last."""
    held = [one for one in state.get("links", {}).get("held", {}).values() if f"{one['place']}/{one['record']}" not in down]
    lines = [{**{k: one[k] for k in ("place", "record", "since", "by")}, **SHOWN[one["state"]]} for one in held if one["state"] in SHOWN and one["record"] in RECORDS and one["place"] != "us"]
    sent = state.get("pages", {})
    proven = {one["print"] for one in held if one.get("proven") and one.get("print")} | {n for n, one in sent.items() if one["state"] == "linked" and one["site"] == vouches(state, one["place"], down)}
    return {"links": sorted(lines, key=lambda one: one["since"], reverse=True)[:MOST], "pages_proven": sorted(proven),
            "pages_tried": {n: [one["tries"], one["at"]] for n, one in sorted(sent.items()) if one["state"] != "linked"}}


def waiting(state):
    """The numbers of the issues that wait for the owner, the oldest first."""
    held = state.get("links", {}).get("held", {})
    return sorted((int(n) for n, one in held.items() if one["state"] == "waits"), key=lambda n: held[str(n)]["since"])


def line(state, at):
    """For "Today", and only when something waits."""
    numbers = waiting(state)
    if not numbers:
        return []
    age = at - when(state["links"]["held"][str(numbers[0])]["since"])
    many, long = len(numbers), f"{age.days} day{'s' * (age.days != 1)}" if age.days else "less than a day"
    return ["", f"**{many} page{'s' * (many != 1)} that people sent wait{'s' * (many == 1)}**, because no program could tell whose website {'they are' if many != 1 else 'it is'} on, or only you add such a file. The oldest has waited {long}: "
            + ", ".join(f"#{n}" for n in numbers[:20]) + (f" and {many - 20} more" if many > 20 else "") + f". Is one fine? Give it the label `{FINE}`, and an agent takes it. If not, close it.", ""]
