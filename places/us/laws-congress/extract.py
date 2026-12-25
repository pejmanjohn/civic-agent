"""Rebuild entries.csv, votes.csv.gz, members.csv and words.csv.gz: every recorded vote of this Congress that decided something.

    python3 -I extract.py [cache folder] [folder to write to]

An entry named 119-21 is a law. One named house-2025-190 or senate-2025-372 is a recorded vote. Which roll calls belong to
which bill comes from the bills' official histories. How each member voted comes from the chamber's own file for that vote,
and people are matched by the number that file gives them, never by name.

The Clerk's site refuses everybody at your address for some minutes after about 200 quick requests. One a second works.
The Senate's refuses for longer: after 306, 92 and 69 files at one every 1.3, 2.5 and 5 seconds. One every 12 seconds was
fine for as long as we tried. So this asks for one file at a time, keeps each one, and stops when a site says no. Run it
again later and it goes on from there. A first run takes about two hours, most of it for the Senate.
"""
import csv
import gzip
import hashlib
import html
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from math import log
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
PAUSE = {"clerk.house.gov": 1.0, "www.senate.gov": 12.0}
HOUSE = "https://clerk.house.gov/evs/{}/roll{:03d}.xml"
SENATE = "https://www.senate.gov/legislative/LIS/roll_call_votes/vote{0}{1}/vote_{0}_{1}_{2:05d}"
SENATE_LIST = "https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{}_{}.xml"
LAWS = "https://www.archives.gov/federal-register/laws/"
STATUS = "https://www.govinfo.gov/bulkdata/BILLSTATUS/{0}/{1}/BILLSTATUS-{0}{2}.{3}"
MEMBERS, EMPTY = "https://clerk.house.gov/xml/lists/MemberData.xml", "https://clerk.house.gov/Members/ViewVacancies"
FIELDS = "id,place,record,date,until,title,text,status,url,doc,where".split(",")
KINDS = {"H.R.": "hr", "S.": "s", "H.J.Res.": "hjres", "S.J.Res.": "sjres", "H.Con.Res.": "hconres", "S.Con.Res.": "sconres", "H.Res.": "hres", "S.Res.": "sres"}
WRITTEN = {k.upper(): v for v, k in KINDS.items()}
CAN_BE_LAW = ("H.R.", "S.", "H.J.Res.", "S.J.Res.")
# A chamber's own steps toward a law, in the codes of the bill's official history: passed it, agreed to the other
# chamber's changes, passed it over a veto.
STEPS = {"8000": "House", "19500": "House", "32000": "House", "17000": "Senate", "20500": "Senate", "34000": "Senate"}
SAID = {"Yea": "yes", "Aye": "yes", "Yes": "yes", "Nay": "no", "No": "no", "Present": "present", "Not Voting": "absent",
        "Present, Giving Live Pair": "present", "Guilty": "yes", "Not Guilty": "no"}
AT_LARGE = "Congressional District (at Large)"      # As the Census Bureau writes it, so a vote and a town can meet.
# Resolutions that only set the order of business.
ROUTINE = re.compile(r"(?i)^(?:(?:an )?(?:executive resolution )?(?:providing for|relating to|authorizing) (?:the )?(?:further )?(?:en bloc )?consideration|waiving a requirement|electing )")
INSTEAD = re.compile(r"(?i)^(?:providing for (?:the concurrence by the House in|disposition of)|relating to consideration of) the Senate amendments?")
asked = {}


# Files

def ask(url):
    host = url.split("/")[2]
    for wait in (5, 20, 60, 0):
        time.sleep(max(0, asked.get(host, 0) + PAUSE.get(host, 0) - time.monotonic()))
        asked[host] = time.monotonic()
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0", "Accept-Encoding": "gzip"})
            with urllib.request.urlopen(request, timeout=300) as answer:
                raw = answer.read()
            return gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw
        except urllib.error.HTTPError as error:
            if error.code == 403:
                raise SystemExit(f"{host} is refusing requests for now. Wait ten minutes and run this again. What it sent so far is kept.") from None
            if error.code == 404 or not wait:
                raise
        except OSError:
            if not wait:
                raise
        time.sleep(wait)


def fetch(url, new=False):
    path = CACHE / (re.sub(r"[^\w.-]+", "_", url.split("//", 1)[1]) + ".gz")
    if path.exists() and not new:
        return gzip.decompress(path.read_bytes())
    raw = ask(url)
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.write_bytes(gzip.compress(raw, 1))
    return raw


def parse(raw):
    if b"<!ENTITY" in raw:
        raise SystemExit("this XML declares entities, which these files never do")
    return ElementTree.fromstring(raw)


def words(node, path):
    found = node.find(path)
    return " ".join("".join(found.itertext()).split()) if found is not None else ""


def plain(raw):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", raw)).split())


def human(day):
    d = datetime.strptime(day, "%Y-%m-%d")
    return f"{d:%B} {d.day}, {d.year}"


def same(a, b):
    return re.sub(r"\W+", "", a).lower() == re.sub(r"\W+", "", b).lower()


def undated(name):
    return re.sub(r",?(?: of)? \d{4}$", "", name.strip().rstrip("."))


# Bills

class Bill:
    """What the official history of a bill, resolution or law says."""

    def __init__(self, root):
        self.kind = WRITTEN[words(root, "type")]
        self.name = f"{self.kind} {words(root, 'number')}"
        self.congress = words(root, "congress")
        self.title = words(root, "title")
        self.titles = [(words(t, "titleType"), words(t, "title")) for t in root.findall("titles/item")]
        self.subjects = [words(s, "name") for s in root.findall("subjects/legislativeSubjects/item")]
        self.summary = plain(html.unescape(" ".join(words(s, "text") for s in root.findall("summaries/summary"))))
        self.url, self.law = words(root, "legislationUrl"), words(root, "laws/item/number")
        self.steps, self.rolls, self.signed, self.became = [], {}, False, ""
        for action in root.findall("actions/item"):
            code, day, said = words(action, "actionCode"), words(action, "actionDate"), words(action, "text")
            self.signed |= said == "Signed by President."
            if said.startswith("Became Public Law"):
                self.became = day
            rolls = [words(v, "url") for v in action.findall("recordedVotes/recordedVote")]
            for url in rolls:
                self.rolls.setdefault(url, said)
            if code in STEPS:
                if len(set(rolls)) > 1 or bool(rolls) != bool(re.search(r"(?i)roll no\.|record vote", said)):
                    raise SystemExit(f"{self.name}, {day}: {said}")
                self.steps.append((day, STEPS[code], rolls[0] if rolls else "", said))
        # The file lists the newest first, and some steps have no time.
        self.steps = sorted(reversed(self.steps), key=lambda s: s[0])
        self.amendments = {words(v, "url"): (words(m, "sponsors/item/lastName"), words(m, "purpose") or words(m, "description"))
                           for m in root.findall("amendments/amendment") for v in m.iter("recordedVote")}

    def short(self):
        """The names people use for a law."""
        return [t for kind in ("Popular Titles", "Short Titles as Enacted", "Short Titles from ENR (Enrolled) bill text") for k, t in self.titles if k == kind]

    def beside(self, name):
        """The other names this version of the bill had. A bill can be emptied and filled with something else: the first
        House vote on H.R. 6500 was about trade with Africa, and it became a funding law."""
        kinds = {k for k, t in self.titles if same(undated(t), undated(name)) and k.startswith("Short Title") and "portions" not in k}
        return [t for k, t in self.titles if k in kinds]

    def parts(self):
        """Acts that stand inside this one with a name of their own, as the CHIPS Act does in the Chips and Science Act."""
        kinds = ("Enrolled", "as Enacted", "Other Short Titles") if self.law else ("as Passed", "Other Short Titles")
        return list(dict.fromkeys(t for k, t in self.titles if "for portions of" in k and any(x in k for x in kinds)))[:80]

    def purpose(self, name):
        """The bill's own first line, if it still had this name when it was introduced."""
        first = [t for k, t in self.titles if k == "Short Title(s) as Introduced"]
        return next((t for k, t in self.titles if k.startswith("Official Title as Introduced")), "") if any(same(undated(name), undated(f)) for f in first) else ""


def read_bills(congress):
    """Every bill with a recorded vote or a public law, and the seat of everybody who sponsored any bill."""
    bills, seats = {}, {}
    for kind in KINDS.values():
        with zipfile.ZipFile(io.BytesIO(fetch(STATUS.format(congress, kind, f"-{kind}", "zip")))) as archive:
            for name in archive.namelist():
                raw = archive.read(name)
                root = parse(raw).find("bill")
                for who in (*root.findall("sponsors/item"), *root.findall("cosponsors/item")):
                    if words(who, "district"):
                        seats[words(who, "bioguideId")] = (words(who, "firstName") + " " + words(who, "lastName"), seat_of(words(who, "district")), words(who, "state").lower())
                if b"<recordedVote>" in raw or b"<laws>" in raw:
                    bill = Bill(root)
                    bills[bill.name] = bill
    return bills, seats


def seat_of(district):
    return f"Congressional District {int(district)}" if int(district) else AT_LARGE


def telling(bills):
    """The words that tell what a bill is about, from the summary and subjects the Library of Congress gives it. Nobody's
    title says "shutdown", and these summaries do. A word that few other bills have and this one repeats comes first."""
    said = {}
    for bill in bills.values():
        text = Counter(re.findall(r"[a-z]{3,}", bill.summary.lower()))
        for subject in bill.subjects if len(bill.subjects) <= 60 else ():
            text.update(2 * re.findall(r"[a-z]{3,}", subject.lower()))
        said[bill.name] = text
    seen = Counter(w for text in said.values() for w in text)
    return {name: sorted((w for w in text if (seen[w] > 1 or text[w] > 2) and seen[w] <= len(bills) / 8), key=lambda w: (-(1 + log(text[w])) * log(len(bills) / seen[w]), w))[:110]
            for name, text in said.items()}


# Words

def without_roll(said):
    """How a chamber agreed when nobody's vote was written down."""
    for pattern, how in ((r"voice vote", "voice vote"), (r"unanimous consent", "unanimous consent"), (r"without objection", "nobody objected"),
                         (r"under the order of .*? having achieved 60 votes", "no separate roll call"), (r"passed", "no roll call")):
        if re.search(pattern, said, re.I):
            return how
    raise SystemExit(f"no way to say how this passed: {said}")


def shorter(name):
    """An official title the way a person would say it."""
    name = re.sub(r",? and for other purposes$", "", name.strip().rstrip("."))
    rule = re.search(r"disapprov\w+,? (?:under chapter 8 .*? )?(?:of )?the rule (?:issued|submitted) by the (.*?) relating to (.*)", name, re.I)
    if rule:
        return f"which would cancel a rule from the {rule[1]} on {rule[2]}".replace('"', "").replace("“", "").replace("”", "")
    name = re.sub(r"^(?:A bill|An act|An original bill) (?=to |making )", "", name, flags=re.I)
    name = re.sub(r"^An? (?:original )?(?:joint |concurrent |executive )?resolution ", "a resolution ", name)
    name = re.sub(r"^To ", "a bill to ", name[:1].upper() + name[1:]) if name[:3].lower() == "to " else name
    name = re.sub(r"^making ", "a bill making ", name, flags=re.I)
    return name if is_name(name) else re.sub(r"^[A-Z](?=[a-z]+ing\b)", lambda m: m[0].lower(), name)


def is_name(text):
    return bool(re.search(r"\b(?:Act|Law|Resolution)\b", text)) and not re.match(r"(?i)(?:a |an )?(?:bill |act |joint resolution )?(?:to|making|providing|directing) ", text)


def called(official, names, purpose=""):
    """The everyday name first, then the official one: GENIUS Act, the Guiding and Establishing ... Act. If neither says
    what it does, the bill's own first line does: to provide for a responsible increase to the debt ceiling."""
    official = official.strip().rstrip(".")
    everyday = next((n.strip().rstrip(".") for n in sorted(names, key=len) if not same(undated(n), undated(official))), "")
    name = shorter(official)
    if everyday:
        name = f"{everyday}, {name}" if not is_name(official) else f"{everyday}, the {official}" if len(everyday) < len(official) else f"{official}, the {everyday}"
    if is_name(official) and purpose and not is_name(purpose):
        name += ", " + re.sub(r"^a bill (?=to |making )", "", shorter(purpose))
    return name


def titled(what, name):
    whole = f"{what}, {name}" if name else what
    return whole if len(whole) <= 200 else whole[:196].rsplit(" ", 1)[0].rstrip(",;") + " ..."


def result(vote):
    yes, no, present, absent = vote["count"]
    word = {"confirm": ("Confirmed", "Rejected"), "resolution": ("Adopted", "Failed"), "amendment": ("Adopted", "Failed"), "impeach": ("Convicted", "Acquitted")}.get(vote["kind"], ("Passed", "Failed"))
    if vote["kind"] in ("killed", "stopped", "aside"):
        word = ("Agreed to", "Failed")
    parts = [f"{word[0] if vote['passed'] else word[1]}, {yes} yes to {no} no."]
    if vote["share"] != "1/2":
        parts.append({"2/3": "It needed two thirds.", "3/5": "It needed three fifths."}[vote["share"]])
    if present:
        parts.append(f"{present} voted present.")
    if vote["tie"]:
        parts.append("The Vice President broke the tie.")
    parts.append(f"{absent} did not vote." if absent else "Nobody is listed as absent.")
    return " ".join(parts)


# Votes. Each has a kind: pass, confirm, treaty, resolution, impeach, amendment, killed (a motion that ended a measure),
# aside (one that ended an amendment) or stopped (a vote on procedure after which the chamber never voted on the bill).

def passing(question, bill):
    q = question.lower()
    if re.search(r"objections of the president|overriding the veto", q):
        return f"Pass {bill} over the President's veto"
    if "conference report" in q:
        return f"Accept the final version of {bill} worked out by both chambers"
    if "concur" in q:
        ours = re.search(r"\b(senate|house)\b", q[q.index("concur"):])[1]
        return f"Accept the {ours.title()}'s changes to {bill}"
    if part := re.search(r"on retaining (.*)", question, re.I):
        return f"Keep {part[1]} in {bill}"
    if re.search(r"\bpass\b|passage|^on the joint resolution", q):
        return f"Pass {bill}"
    return ""


def house_vote(url, bill, said, bills):
    """One House roll call, or None when it decided nothing."""
    year, number = map(int, re.search(r"/evs/(\d{4})/roll(\d+)\.xml", url).groups())
    routine, history, note = ROUTINE.match(bill.title), said.lower(), ""
    if url in bill.amendments and bill.kind in CAN_BE_LAW and not re.search(r"on passage|recommit|commit", history):
        kind = "amendment"
    elif bill.kind in CAN_BE_LAW:
        kind = "pass" if re.search(r"on passage|suspend the rules and pass|passed house|agree to the senate amend|concur|objections of the president|two-thirds of the members|on retaining", history) \
            and not re.search(r"recommit|motion to commit|previous question|instruct", history) else ""
    elif re.search(r"motion to (?:table|refer)", history) and "agreed to" in history and not routine:
        kind = "killed"
    elif re.search(r"agreeing to the resolution|suspend the rules and (?:agree|pass)|agree to the senate amend", history) and (not routine or INSTEAD.match(bill.title)):
        kind = "resolution"
    else:
        kind = ""
    if bill.kind in CAN_BE_LAW and "table motion to discharge" in history and "agreed to" in history:
        kind = "killed"
    if not kind:
        return None
    root = parse(fetch(url))
    m = root.find("vote-metadata")
    question, outcome = words(m, "vote-question"), words(m, "vote-result")
    if outcome not in ("Passed", "Failed", "Agreed to"):
        raise SystemExit(f"House roll {year}-{number}: {outcome}")
    name, about, instead = words(m, "vote-desc"), bill.name, INSTEAD.match(bill.title)
    if kind == "amendment":
        sponsor, purpose = bill.amendments[url]
        what = f"Adopt the {sponsor} amendment to {bill.name}"
        name = re.sub(r"^(?:An )?amendment (?:sought )?(?:numbered \d+ .*? )?(?:to )?(?=\w)", "to ", purpose.strip().rstrip("."), flags=re.I)
        name = re.sub(r"^to (requires|prohibits|adds|strikes|increases|reduces|provides|directs|modifies|makes|establishes|extends|clarifies|ensures|allows|removes|creates|limits|eliminates|expands|revises|authorizes|amends|inserts|restricts|sets|includes|exempts|changes|bars|states|transfers|bans|cuts|repeals|mandates|applies|replaces|lowers|raises|permits|expresses)\b", r"which \1", name)
        if not sponsor or not purpose:
            return None
    elif kind == "killed":
        what = f"Set aside {bill.name}, without a vote on it" if "table" in history else f"Send {bill.name} to a committee, instead of voting on it"
        name, note = shorter(bill.title), "A yes vote was to end it there."
    elif kind == "resolution":
        what, name = f"Adopt {bill.name}", shorter(bill.title)
        if instead and (target := re.search(r"\b(H\.R\.|S\.) (\d+)", bill.title)) and target[0] in bills:
            other, more = bills[target[0]], ", with more changes," if re.search(r"with (?:an )?amendments?", bill.title) else ""
            kind, about, what = "pass", other.name, f"Accept the Senate's changes to {other.name}{more} by adopting {bill.name}"
            name, note = called(other.title, [], other.purpose(other.title)), "The House voted on the bill by adopting this resolution."
    else:
        what = passing(question, bill.name)
        if re.search(r"disagree|conference$", question, re.I) and not what:      # Asking the Senate to talk decides nothing.
            return None
        if not what:
            raise SystemExit(f"House roll {year}-{number}: {question}")
        name = called(name if is_name(name) else bill.title if not is_name(bill.title) else name or bill.title, bill.beside(name), bill.purpose(name))
    people = [(r.find("legislator").get("name-id"), r.find("legislator").get("state").lower(), "", SAID[words(r, "vote")]) for r in root.iter("recorded-vote")]
    return dict(id=f"house-{year}-{number}", chamber="House", bill=about, kind=kind, what=what, name=name, listed=words(m, "vote-desc"), passed=outcome != "Failed", note=note, tie=False,
                date=datetime.strptime(words(m, "action-date"), "%d-%b-%Y").strftime("%Y-%m-%d"), share="2/3" if words(m, "vote-type").startswith("2/3") else "1/2",
                count=[int(words(m, f"vote-totals/totals-by-vote/{t}-total")) for t in ("yea", "nay", "present", "not-voting")],
                url=f"https://clerk.house.gov/Votes/{year}{number}", file=url, where="totals-by-vote", people=people)


def senate_menu(congress, session):
    """Every vote of the session as the Senate lists it, oldest first."""
    listed = parse(fetch(SENATE_LIST.format(congress, session), new=session == SESSIONS.get(congress)))
    return [dict(session=session, number=int(words(v, "vote_number")), issue=re.sub(r"(?<=\.) (?=[RCJ])", "", words(v, "issue")), result=words(v, "result"),
                 question=re.sub(r" [SH]\.Amdt\. \d+$", "", words(v, "question")), title=words(v, "title")) for v in listed.iter("vote")][::-1]


def senate_kind(v):
    """What a line of the Senate's list decided: its kind, what was asked, and the words after it."""
    q, title = v["question"], v["title"]
    subject = title.split(";", 1)[-1].strip()
    moved = re.match(r"(?:Motion to Waive.*? Re: |(?:(?P<by>[A-Z][\w' ()-]+?) )?Motion to Table )?(?P<who>[A-Z][A-Za-z' ()-]*?)? ?Amdt\. No\. (?P<number>\d+)", title)
    if title.startswith("Confirmation:"):
        name = title.split(":", 1)[1].strip()
        group = re.match(r"(?i)en bloc|executive calendar", name)
        return "confirm", "Confirm a group of nominees together" if group else f"Confirm {name}", name if group else ""
    if q == "On the Resolution of Ratification":
        return "treaty", "Approve a treaty", title
    if q.startswith("Guilty or Not Guilty"):
        return "impeach", "Convict on an article of impeachment", title
    if moved and not re.match(r"In the nature of|To improve|To change|No Statement", subject):
        who = (moved["who"] or "").strip()
        about = re.sub(r"^To ", "to ", subject.rstrip("."))
        if not who or not v["issue"] or same(subject, title):
            return "", "", ""
        if q == "On the Amendment":
            return "amendment", f"Adopt the {who} amendment to {v['issue']}", about
        if q == "On the Motion to Table":
            return "aside", f"Set aside the {who} amendment to {v['issue']}", about
        if title.startswith("Motion to Waive"):
            return "amendment", f"Waive a budget rule so the {who} amendment to {v['issue']} could be adopted", about
        return "", "", ""
    if q == "On the Motion" and title.lower().startswith("motion to concur"):
        return "pass", passing(title.split(";")[0], v["issue"]), subject
    if re.match(r"On Passage|On the Joint Resolution|On the Conference Report|On Overriding", q):
        return "pass", passing(q, v["issue"]), subject
    if q in ("On the Resolution", "On the Concurrent Resolution") and not ROUTINE.match(re.sub(r"^An? (?:original )?", "", subject)):
        return "resolution", f"Adopt {v['issue']}", subject
    return "", "", ""


def stopping(v):
    """What a vote on procedure asked, when it went the way that stops a bill."""
    q, lost = v["question"], v["result"] in ("Rejected", "Not Agreed to")
    if v["issue"].startswith("PN") or "Amdt" in v["title"]:
        return ""
    if q == "On the Motion to Discharge" and lost:
        return f"Take {v['issue']} out of committee"
    if q in ("On the Motion to Proceed", "On Cloture on the Motion to Proceed") and lost:
        return f"Start work on {v['issue']}"
    if q == "On the Cloture Motion" and lost:
        return f"End debate on {v['issue']}" if "Motion to Proceed" not in v["title"] else f"Start work on {v['issue']}"
    if q == "On the Point of Order" and v["result"] == "Well Taken":
        return f"Rule that {v['issue']} can't get a fast vote"
    if q == "On the Motion to Table" and v["result"] == "Agreed to":
        return f"Set aside {v['issue']}, without a vote on it"
    return ""


def senate_vote(congress, v, kind, what, name, bill):
    base = SENATE.format(congress, v["session"], v["number"])
    r = parse(fetch(base + ".xml"))
    outcome = words(r, "vote_result")
    good = bool(re.search(r"Passed|Agreed to|Overridden|Confirmed|Ratified|Well Taken|^Guilty", outcome)) and not outcome.startswith("Not")
    if not good and not re.search(r"Rejected|Defeated|Sustained|Not (?:Agreed|Passed|Guilty)|Failed", outcome):
        raise SystemExit(f"Senate vote {congress}-{v['session']}-{v['number']}: {outcome}")
    if kind in ("pass", "stopped") and bill:
        titles = [t for start in ("Short Title(s) as Passed Senate", "Short Title(s) as Reported to Senate", "Short Title(s) as Passed House", "Short Title(s) as Introduced") for k, t in bill.titles if k == start]
        named = next((t for t in titles if is_name(t)), "") or (bill.title if is_name(bill.title) and not bill.law else "")
        name = called(named, bill.beside(named), bill.purpose(named)) if named else shorter(name)
    elif kind in ("resolution", "stopped"):
        name = shorter(name)
    people = [(words(m, "lis_member_id"), words(m, "state").lower(), words(m, "first_name") + " " + words(m, "last_name"), SAID[words(m, "vote_cast")]) for m in r.find("members")]
    return dict(id=f"senate-{words(r, 'congress_year')}-{v['number']}", chamber="Senate", bill=v["issue"], kind=kind, what=what, name=name, listed="", passed=good,
                note={"aside": "A yes vote was to end it there.", "stopped": "This was a vote on procedure. It is the real one here, because the Senate never voted on passing it."}.get(kind, ""),
                date=datetime.strptime(",".join(words(r, "vote_date").split(",")[:2]), "%B %d, %Y").strftime("%Y-%m-%d"), share=words(r, "majority_requirement"),
                count=[int(words(r, f"count/{t}") or 0) for t in ("yeas", "nays", "present", "absent")], tie=bool(words(r, "tie_breaker/by_whom")),
                url=base + ".htm", file=base + ".xml", where="count", people=people)


def every_vote(congress, bills, everything):
    """The votes that decided something. Older Congresses keep only the ones that passed or failed a bill, and impeachments."""
    votes, menu = [], [v for s in range(1, SESSIONS.get(congress, 2) + 1) for v in senate_menu(congress, s)]
    kinds = [senate_kind(v) for v in menu]
    voted = {v["issue"] for v, k in zip(menu, kinds) if k[0] in ("pass", "resolution")}
    ended = {v["issue"]: i for i, v in enumerate(menu) if stopping(v)}
    for i, (v, (kind, what, name)) in enumerate(zip(menu, kinds)):
        bill = bills.get(v["issue"])
        if not kind and everything and ended.get(v["issue"]) == i and v["issue"] not in voted:
            done = bill and any(step[1] == "Senate" for step in bill.steps)
            if v["issue"].split(" ")[0] in KINDS and not ROUTINE.match(bill.title if bill else "") and not done:
                kind, what, name = "stopped", stopping(v), bill.title if bill else v["title"].split(";", 1)[-1].strip()
        if kind in ("pass", "impeach") or kind and everything:
            votes.append(senate_vote(congress, v, kind, what, name, bill))
    rolls = {}
    for bill in bills.values():
        for url in {**bill.amendments, **bill.rolls}:
            if "clerk.house.gov" in url:
                # The same roll call can stand in the history of the bill and of the resolution that took it up.
                rolls.setdefault(url.replace("http:", "https:"), []).append(bill)
    for url, about in sorted(rolls.items()):
        for bill in about:
            said = bill.rolls.get(url, "")
            if everything or bill.kind in CAN_BE_LAW and url not in bill.amendments or "impeaching" in bill.title.lower() or INSTEAD.match(bill.title):
                if vote := house_vote(url, bill, said, bills):
                    votes.append(vote)
                    break
    return votes


# Laws

def laws(congress):
    """[(number, bill, title)] from the Federal Register's own list."""
    found = {}
    for url in (LAWS + "current.html", f"{LAWS}{congress}-first-session"):
        for row in re.findall(r"<tr.*?</tr>", fetch(url).decode("utf-8"), re.S):
            cells = [plain(c) for c in re.findall(r"<td.*?</td>", row, re.S)]
            if cells and (number := re.fullmatch(rf"({congress}-\d+)\*?", cells[0])):
                found[number[1]] = (cells[1].replace("J. Res.", "J.Res."), cells[2])
    if set(found) != {f"{congress}-{n}" for n in range(1, len(found) + 1)}:
        raise SystemExit(f"the list of laws has a gap: {len(found)} laws")
    return [(n, *found[n]) for n in found]


def follow(bill, title, bills, by_file, everything):
    """Go through a law's steps in both chambers. A chamber's last vote was on the final version, so it gets the law's name.
    The ones before keep the name the bill had that day. Gives back the steps, each with its vote."""
    whole = called(title, bill.short(), bill.purpose(title))
    veto = any("over veto" in s[3] for s in bill.steps)
    last, steps = {step[1]: step for step in bill.steps}, []
    for step in bill.steps:
        day, chamber, roll, said = step
        final, through = last[chamber] is step, ""
        if rule := re.search(r"pursuant to H\. ?Res\. ?(\d+)", said):
            through = f"H.Res. {rule[1]}"
            adopted = bills.get(through)
            roll = next((u for u, s in adopted.rolls.items() if re.search(r"(?i)agreeing to the resolution|rules and agree", s)), "") if adopted else ""
        vote = by_file.get(roll.replace("http:", "https:")) if roll else None
        if roll and not vote and everything:
            raise SystemExit(f"{bill.law} {bill.name}: nothing kept for {roll}")
        if vote:
            own = vote["listed"]
            vote.update(law=bill.law, final=final, vetoed=veto and not final)
            if through:
                vote["name"] = whole
            elif final:
                vote["name"] = whole
                if chamber == "House" and "Act" in own and not any(same(undated(own), undated(n)) for n in [title, *bill.short()]):
                    vote["note"] = f"The Clerk lists it as {own}." if len(own) <= 80 else "The Clerk lists it under its first title."
        steps.append((day, chamber, vote, said, final, through))
    return whole, veto, steps


def law_rows(congress, bills, votes):
    """One entry for each law, and what each vote on it has to say about that."""
    by_file, rows, documents = {v["file"]: v for v in votes}, [], {}
    for number, name, title in laws(congress):
        bill = bills[name]
        if bill.law != number:
            raise SystemExit(f"{name} is Public Law {bill.law} in its own history, and {number} in the list")
        whole, veto, steps = follow(bill, title, bills, by_file, True)
        text = [("Signed by the President" if bill.signed else "Became law") + f" on {human(bill.became)}."]
        if veto:
            text = [f"Congress passed it over the President's veto on {human(bill.became)}."]
        silent = []
        for day, chamber, vote, said, final, through in steps:
            if final and vote:
                text.append(f"{chamber}: {vote['count'][0]} yes to {vote['count'][1]} no on {human(day)}{', by adopting ' + through if through else ''}{', and the Vice President broke the tie' if vote['tie'] else ''}.")
            elif final:
                silent.append(chamber)
                text.append(f"{chamber}: no recorded vote ({f'agreed to it through {through}' if through else without_roll(said)}, {human(day)}).")
        early = [v for v in votes if v.get("law") == number and not v["final"] and v["chamber"] in silent]
        if early:
            text.append(f"The {early[-1]['chamber']} did record a vote on an earlier version.")
        elif silent:
            text.append("Nobody's vote is on record." if len(silent) == 2 else f"How each member of the {silent[0]} voted on it isn't on record.")
        rows.append([number, "us", "laws", bill.became, "", titled(f"{'Became law over a veto' if veto else 'Became law'}: {name}", whole), " ".join(text), "done", bill.url, f"law-{number}", "actions"])
        kind, _, digits = name.rpartition(" ")
        documents[f"law-{number}"] = {"url": STATUS.format(congress, KINDS[kind], KINDS[kind] + digits, "xml"), "changes": "whenever something is added to the bill's history"}
    return rows, documents


# People

def serving():
    """number -> (full name, seat). The Clerk's list has who serves now, and the list of empty seats has who left."""
    found = {}
    for m in parse(fetch(MEMBERS, new=True)).iter("member"):
        info, code = m.find("member-info"), m.findtext("statedistrict")
        if words(info, "lastname"):
            found[words(info, "bioguideID")] = (words(info, "official-name"), seat_of(code[2:]), code[:2].lower())
    # Under each district, everyone who held or won its seat in this Congress, with a link to their number.
    for part in re.split(r'<p class="border_bottom"[^>]*>', fetch(EMPTY, new=True).decode("utf-8"))[1:]:
        district = re.match(r"[^<]*?(\d+)(?:st|nd|rd|th) District", html.unescape(part))
        for number, name in re.findall(r'href="/members/([A-Z]\d{6})".*?alt="Photo of Rep\. ([^"]+)"', part, re.S):
            found.setdefault(number, (html.unescape(name), f"Congressional District {district[1]}", ""))
    return found


def seat_left(number, state, vote, seats):
    """Somebody who came late and never sponsored a bill has the one seat of the state that nobody else on the list holds."""
    others = {seats[n][1] for n, home, _, _ in vote["people"] if home == state and n in seats}
    left = {seat for _, seat, home in seats.values() if home == state} - others
    if len(left) != 1:
        raise SystemExit(f"{vote['id']}: nothing says which district {number} had. It could be {sorted(left)}")
    return names_of(vote["file"])[number], left.pop(), state


def names_of(url):
    return {r.get("name-id"): "".join(r.itertext()) for r in parse(fetch(url)).iter("legislator")}


def say_who(out, rows):
    """Tell the checker about the names it would ask about. Each is somebody the Senate voted on in public, or stands in the
    official title or purpose of something Congress voted on."""
    sys.path.insert(0, str(HERE.parents[2]))
    from engine import privacy
    meta = json.loads((out / "source.json").read_text(encoding="utf-8"))
    known = {}
    for row in rows:
        title = row[5]
        while privacy.text_problem(title, frozenset(known)):
            nominee = re.match(r"Senate: Confirm ([^,]+(?:, (?:Jr|Sr|I+V?)\.?)?), (?:of [^,]+, )?(.*)", title)
            key, why = (nominee[1], f"Nominated {nominee[2]}. The Senate voted on it in public.") if nominee else (title, f"In the official words of what Congress voted on, {row[0]}")
            if key in known:
                raise SystemExit(f"{row[0]}: the checker still asks about {title}")
            known[key] = why
    meta["not_private"] = dict(sorted(known.items()))
    (out / "source.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main(congresses, out, everything):
    rows, votes, people, documents, about = [], [], {}, {}, []
    for congress in congresses:
        bills, seats = read_bills(congress)
        if everything:
            seats |= serving()
        held = every_vote(congress, bills, everything)
        if everything:
            law, papers = law_rows(congress, bills, held)
            rows += law
            documents |= papers
        else:
            by_file = {v["file"]: v for v in held}
            for bill in bills.values():
                if bill.law:
                    follow(bill, bill.title, bills, by_file, False)
        period = f"{2 * int(congress) + 1787}-{(2 * int(congress) + 1789) % 100}"
        own = {v["bill"] for v in held}
        about += [[name, period, "; ".join(bills[name].parts()), " ".join(found)] for name, found in sorted(telling(bills).items()) if name in own and (found or bills[name].parts())]
        for v in held:
            text = [result(v)]
            if v.get("law"):
                text.append(f"This was before the President's veto. It became Public Law {v['law']}." if v["vetoed"] else
                            f"It became Public Law {v['law']}." if v["final"] else f"This was an earlier version of Public Law {v['law']}.")
            elif (bill := bills.get(v["bill"])) and bill.law and v["kind"] == "pass":
                text.append(f"The bill became Public Law {bill.law}.")
            if v["note"]:
                text.append(v["note"])
            documents[v["id"]] = {"url": v["file"], "sha256": hashlib.sha256(fetch(v["file"])).hexdigest()}
            rows.append([v["id"], "us", "laws", v["date"], "", titled(f"{v['chamber']}: {v['what']}", v["name"]), " ".join(text), "done", v["url"], v["id"], v["where"]])
            tally = Counter(p[3] for p in v["people"])
            if [tally[k] for k in ("yes", "no", "present", "absent")] != v["count"]:
                raise SystemExit(f"{v['id']}: the list has {dict(tally)}, and the file counts {v['count']}")
            for number, state, name, _ in v["people"]:
                if (period, number) in people:
                    continue
                if v["chamber"] == "House" and number not in seats:
                    seats[number] = seat_left(number, state, v, seats)
                full, seat, home = seats[number] if v["chamber"] == "House" else (name, "Senate", state)
                state = home if state == "xx" else state      # The Clerk prints XX for the delegates, who vote on amendments.
                state = {"aq": "as", "cq": "mp"}.get(state, state)      # Its own codes for American Samoa and the Northern Marianas.
                if full.isupper():      # Some older bill histories print a name in capitals. The vote's own list doesn't.
                    last, _, first = names_of(v["file"])[number].partition(", ")
                    full = f"{first or full.split()[0].title()} {re.sub(r' .[A-Z]{2}.$', '', last)}"
                people[period, number] = [number, full, state, seat, period]
        votes += held
    rows.sort(key=lambda r: (r[3], r[0]), reverse=True)
    if len({r[0] for r in rows}) != len(rows):
        raise SystemExit("an id is there twice")
    by_id = {v["id"]: v for v in votes}
    with open(out / "entries.csv", "w", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows([FIELDS, *rows])
    with open(out / "members.csv", "w", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows([["member", "name", "place", "seat", "period"], *sorted(people.values(), key=lambda p: (p[4], p[2], p[3], p[0]))])
    sides = [[v["id"], said, " ".join(side)] for r in rows for v in [by_id.get(r[0])] if v for said in ("yes", "no", "present", "absent")
             if (side := sorted(p[0] for p in v["people"] if p[3] == said))]
    for name, table in (("votes", [["entry", "vote", "members"], *sides]), ("words", [["bill", "period", "parts", "words"], *about])):
        text = io.StringIO()
        csv.writer(text, lineterminator="\n").writerows(table)
        (out / f"{name}.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    (out / "proof.json").write_text(json.dumps({"documents": [{"id": r[9], **documents[r[9]]} for r in rows]}, indent=1) + "\n", encoding="utf-8")
    if (out / "source.json").exists():
        say_who(out, rows)
    print(f"{len(rows):,} entries, {len(votes):,} votes, {sum(len(v['people']) for v in votes):,} single votes, {rows[-1][3]} to {rows[0][3]}")
    print(dict(Counter((v["chamber"] + " " + v["kind"]) for v in votes)))


# The newest session of a Congress that is still sitting. Its lists are fetched again on every run.
SESSIONS = {"119": 2}

if __name__ == "__main__":
    main(["119"], Path(sys.argv[2]) if len(sys.argv) > 2 else HERE, True)
