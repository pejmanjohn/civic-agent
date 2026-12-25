"""Rebuild entries.csv and votes.csv.gz: the laws of this Congress, and how every member voted on them.

    python3 -I extract.py [cache folder] [folder to write to]

An entry named 119-21 is a law. One named house-2025-190 or senate-2025-372 is a recorded vote that passed or failed a bill.
There is one for every step of a law that had a recorded vote, and for the ten newest votes on any bill in each chamber.
People are matched by the number the vote's own file gives them, never by name.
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
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
CONGRESS, SESSION, YEAR, HOW_MANY = 119, 2, 2026, 10
HOUSE = "https://clerk.house.gov/evs/{}/roll{:03d}.xml"
SENATE = "https://www.senate.gov/legislative/LIS/roll_call_votes/vote{0}{1}/vote_{0}_{1}_{2:05d}"
SENATE_LIST = "https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{}_{}.xml"
LAWS = ("https://www.archives.gov/federal-register/laws/current.html", f"https://www.archives.gov/federal-register/laws/{CONGRESS}-first-session")
STATUS = "https://www.govinfo.gov/bulkdata/BILLSTATUS/{0}/{1}/BILLSTATUS-{0}{1}{2}.xml"
MEMBERS, EMPTY = "https://clerk.house.gov/xml/lists/MemberData.xml", "https://clerk.house.gov/Members/ViewVacancies"
FIELDS = "id,place,record,date,until,title,text,status,url,doc,where".split(",")
VOTE_FIELDS = "entry,member,name,place,seat,vote".split(",")
BILLS = {"H R": "H.R.", "S": "S.", "H J RES": "H.J.Res.", "S J RES": "S.J.Res."}
KINDS = {"H.R.": "hr", "S.": "s", "H.J.Res.": "hjres", "S.J.Res.": "sjres"}
# A chamber's own steps toward a law, in the codes of the bill's official history: passed it, agreed to the other
# chamber's changes, passed it over a veto.
STEPS = {"8000": "House", "19500": "House", "32000": "House", "17000": "Senate", "20500": "Senate", "34000": "Senate"}
SAID = {"Yea": "yes", "Aye": "yes", "Yes": "yes", "Nay": "no", "No": "no", "Present": "present", "Not Voting": "absent",
        "Present, Giving Live Pair": "present"}
AT_LARGE = "Congressional District (at Large)"      # As the Census Bureau writes it, so a vote and a town can meet.


def ask(url):
    """The Senate's site refuses quick repeats for a moment, so wait and try again."""
    for wait in (5, 15, 30, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=90) as answer:
                return answer.read()
        except OSError as error:
            if not wait or getattr(error, "code", 0) == 404:
                raise
            time.sleep(wait)


def fetch(url, keep=True):
    path = CACHE / re.sub(r"\W+", "-", url.split("//", 1)[1])
    if keep and path.exists():
        return path.read_bytes()
    raw = ask(url)
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.write_bytes(raw)
    return raw


def together(urls):
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(fetch, urls))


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


# Laws

def laws():
    """[(number, bill, title)] from the Federal Register's own list."""
    found = {}
    for url in LAWS:
        for row in re.findall(r"<tr.*?</tr>", fetch(url).decode("utf-8"), re.S):
            cells = [plain(c) for c in re.findall(r"<td.*?</td>", row, re.S)]
            if cells and (number := re.fullmatch(rf"({CONGRESS}-\d+)\*?", cells[0])):
                found[number[1]] = (cells[1].replace("J. Res.", "J.Res."), cells[2])
    if set(found) != {f"{CONGRESS}-{n}" for n in range(1, len(found) + 1)}:
        raise SystemExit(f"the list of laws has a gap: {len(found)} laws")
    return [(n, *found[n]) for n in found]


def same(a, b):
    return re.sub(r"\W+", "", a).lower() == re.sub(r"\W+", "", b).lower()


def history(bill):
    """The bill's names, each chamber's steps in order, and when and how it became law."""
    kind, _, number = bill.rpartition(" ")
    root = parse(fetch(STATUS.format(CONGRESS, KINDS[kind], number))).find("bill")
    names = [words(t, "title") for wanted in ("Popular Titles", "Short Titles as Enacted", "Short Titles from ENR (Enrolled) bill text")
             for t in root.find("titles") if words(t, "titleType") == wanted]
    steps, signed, became = [], False, ""
    for action in root.find("actions"):
        code, day, said = words(action, "actionCode"), words(action, "actionDate"), words(action, "text")
        signed |= said == "Signed by President."
        if said.startswith("Became Public Law"):
            became = day
        if code in STEPS:
            rolls = {words(v, "url") for v in action.iter("recordedVote")}
            if len(rolls) > 1 or bool(rolls) != bool(re.search(r"(?i)roll no\.|record vote", said)):
                raise SystemExit(f"{bill}, {day}: {said}")
            steps.append((day, words(action, "actionTime"), STEPS[code], rolls.pop() if rolls else "", said))
    # The file lists the newest first, and some steps have no time.
    steps = sorted(reversed(steps), key=lambda s: s[0])
    return dict(names=names, steps=steps, signed=signed, became=became, url=root.findtext("legislationUrl"), number=words(root, "laws/item/number"))


def without_roll(said):
    """How a chamber agreed when nobody's vote was written down."""
    if rule := re.search(r"pursuant to H\. ?Res\. ?(\d+)", said):
        return f"agreed to it through House Resolution {rule[1]}"
    for pattern, how in ((r"voice vote", "voice vote"), (r"unanimous consent", "unanimous consent"), (r"without objection", "nobody objected"),
                         (r"under the order of .*? having achieved 60 votes", "no separate roll call"), (r"passed", "no roll call")):
        if re.search(pattern, said, re.I):
            return how
    raise SystemExit(f"no way to say how this passed: {said}")


def called(official, names):
    """The everyday name first, then the official one: GENIUS Act, the Guiding and Establishing ... Act."""
    official = official.strip().rstrip(".")
    everyday = next((n.strip().rstrip(".") for n in names if not same(n, official)), "")
    if not everyday or same(everyday, re.sub(r" of \d{4}$", "", official)):
        return shorter(official)
    return f"{everyday}, {shorter(official)}" if re.match(r"(?:To|Providing|Making) ", official) else f"{everyday}, the {official}"


# Votes

def house_roll(year, number):
    """The roll call, or None when that number hasn't happened yet."""
    try:
        root = parse(fetch(HOUSE.format(year, number)))
        return root if root.find("vote-metadata") is not None else None
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def newest_house_roll():
    low, high = 1, 1024
    while high - low > 1:
        middle = (low + high) // 2
        low, high = (low, middle) if house_roll(YEAR, middle) is None else (middle, high)
    return low


def action(question, bill):
    q = question.lower()
    if re.search(r"objections of the president|overriding the veto", q):
        return f"Pass {bill} over the President's veto"
    if "conference report" in q:
        return f"Accept the final version of {bill} worked out by both chambers"
    if "concur" in q:
        ours = re.search(r"\b(senate|house)\b", q[q.index("concur"):])[1]
        return f"Accept the {ours.title()}'s changes to {bill}"
    if re.search(r"\bpass\b|passage|^on the joint resolution", q):
        return f"Pass {bill}"
    return ""


def shorter(name):
    """An official title the way a person would say it."""
    name = re.sub(r",? and for other purposes$", "", name.strip().rstrip("."))
    rule = re.search(r"disapprov\w+,? (?:under chapter 8 .*? )?(?:of )?the rule (?:issued|submitted) by the (.*?) relating to (.*)", name, re.I)
    if rule:
        return f"which would cancel a rule from the {rule[1]} on {rule[2]}".replace('"', "").replace("“", "").replace("”", "")
    name = re.sub(r"^(?:A bill|An act|An original bill) (?=to |making )", "", name, flags=re.I)
    name = re.sub(r"^A joint resolution ", "a resolution ", name)
    name = re.sub(r"^To ", "a bill to ", name[:1].upper() + name[1:]) if name[:3].lower() == "to " else name
    return re.sub(r"^making ", "a bill making ", name, flags=re.I)


def titled(what, name):
    whole = f"{what}, {name}"
    return whole if len(whole) <= 200 else whole[:196].rsplit(" ", 1)[0].rstrip(",;") + " ..."


def result(vote):
    yes, no, present, absent = vote["count"]
    parts = [f"{'Passed' if vote['passed'] else 'Failed'}, {yes} yes to {no} no."]
    if vote["share"] != "1/2":
        parts.append({"2/3": "It needed two thirds.", "3/5": "It needed three fifths."}[vote["share"]])
    if present:
        parts.append(f"{present} voted present.")
    if vote["tie"]:
        parts.append("The Vice President broke the tie.")
    parts.append(f"{absent} did not vote." if absent else "Nobody is listed as absent.")
    return " ".join(parts)


def house_vote(year, number):
    """One House roll call, or None when it isn't about passing a bill."""
    root = house_roll(year, number)
    m = root.find("vote-metadata")
    kind, _, digits = words(m, "legis-num").rpartition(" ")
    what = kind in BILLS and action(words(m, "vote-question"), f"{BILLS[kind]} {digits}")
    if not what:
        return None
    outcome = words(m, "vote-result")
    if outcome not in ("Passed", "Failed"):
        raise SystemExit(f"House roll {number}: {outcome}")
    people = [(r.find("legislator").get("name-id"), r.find("legislator").get("state").lower(), words(r, "legislator"), SAID[words(r, "vote")])
              for r in root.iter("recorded-vote")]
    return dict(id=f"house-{year}-{number}", chamber="House", bill=f"{BILLS[kind]} {digits}", what=what, name=words(m, "vote-desc"), passed=outcome == "Passed",
                date=datetime.strptime(words(m, "action-date"), "%d-%b-%Y").strftime("%Y-%m-%d"), share="2/3" if words(m, "vote-type").startswith("2/3") else "1/2",
                count=[int(words(m, f"vote-totals/totals-by-vote/{t}-total")) for t in ("yea", "nay", "present", "not-voting")],
                url=f"https://clerk.house.gov/Votes/{year}{number}", file=HOUSE.format(year, number), where="totals-by-vote", people=people, tie=False)


def senate_menu(session):
    """number -> (question, the vote's own title), newest first."""
    found = {}
    for v in parse(fetch(SENATE_LIST.format(CONGRESS, session))).iter("vote"):
        question, title = words(v, "question"), words(v, "title")
        if question == "On the Motion":
            question = title.split(";")[0] if title.lower().startswith("motion to concur") else ""
        found[int(words(v, "vote_number"))] = (question, title)
    return found


def senate_vote(session, number, menu):
    question, title = menu[number]
    if not re.match(r"On Passage|On the Joint Resolution|On the Conference Report|On Overriding|Motion to Concur", question, re.I):
        return None
    base = SENATE.format(CONGRESS, session, number)
    r = parse(fetch(base + ".xml"))
    outcome, bill = words(r, "vote_result"), re.sub(r"J\. ?Res\.", "J.Res.", words(r, "document/document_name"))
    good = bool(re.search(r"Passed|Agreed to|Overridden", outcome))
    if not good and not re.search(r"Rejected|Defeated|Sustained|Not (Agreed|Passed)", outcome):
        raise SystemExit(f"Senate vote {number}: {outcome}")
    day = datetime.strptime(",".join(words(r, "vote_date").split(",")[:2]), "%B %d, %Y").strftime("%Y-%m-%d")
    people = [(words(m, "lis_member_id"), words(m, "state").lower(), words(m, "first_name") + " " + words(m, "last_name"), SAID[words(m, "vote_cast")])
              for m in r.find("members")]
    # The vote's own title. The file's document title can be the bill's first one, from before it was rewritten.
    return dict(id=f"senate-{words(r, 'congress_year')}-{number}", chamber="Senate", bill=bill, what=action(question, bill), name=title.split(";", 1)[-1].strip(), passed=good, date=day,
                share=words(r, "majority_requirement"), count=[int(words(r, f"count/{t}") or 0) for t in ("yeas", "nays", "present", "absent")],
                url=base + ".htm", file=base + ".xml", where="count", people=people, tie=bool(words(r, "tie_breaker/by_whom")))


def newest():
    menu, found = senate_menu(SESSION), []
    for number in menu:
        if len(found) < HOW_MANY and (vote := senate_vote(SESSION, number, menu)):
            found.append(vote)
    number, wanted = newest_house_roll(), len(found) + HOW_MANY
    while len(found) < wanted:
        if vote := house_vote(YEAR, number):
            found.append(vote)
        number -= 1
    return found


def from_address(url):
    """The vote a bill's history points to."""
    if m := re.search(r"/evs/(\d{4})/roll(\d+)\.xml", url):
        return house_vote(int(m[1]), int(m[2]))
    m = re.search(rf"vote_{CONGRESS}_(\d)_(\d+)\.xml", url)
    return senate_vote(int(m[1]), int(m[2]), senate_menu(int(m[1])))


# People

def seats():
    """number -> (full name, seat). The Clerk's list has who serves now, and the list of empty seats has who left."""
    found = {}
    for m in parse(fetch(MEMBERS)).iter("member"):
        info, code = m.find("member-info"), m.findtext("statedistrict")
        if words(info, "lastname"):
            found[words(info, "bioguideID")] = (words(info, "official-name"), f"Congressional District {int(code[2:])}" if code[2:] != "00" else AT_LARGE)
    # Under each district, everyone who held or won its seat in this Congress, with a link to their number.
    for part in re.split(r'<p class="border_bottom"[^>]*>', fetch(EMPTY).decode("utf-8"))[1:]:
        district = re.match(r"[^<]*?(\d+)(?:st|nd|rd|th) District", html.unescape(part))
        for number, name in re.findall(r'href="/members/([A-Z]\d{6})".*?alt="Photo of Rep\. ([^"]+)"', part, re.S):
            found.setdefault(number, (html.unescape(name), f"Congressional District {district[1]}"))
    return found


def main():
    listed = laws()
    together([*LAWS, MEMBERS, EMPTY, *(SENATE_LIST.format(CONGRESS, s) for s in range(1, SESSION + 1)),
              *(STATUS.format(CONGRESS, KINDS[b.rpartition(" ")[0]], b.rpartition(" ")[2]) for _, b, _ in listed)])
    past = {number: history(bill) for number, bill, _ in listed}
    together({s[3] for h in past.values() for s in h["steps"] if s[3]})
    votes, rows, documents = {}, [], {}
    for number, bill, title in listed:
        h = past[number]
        if h["number"] != number:
            raise SystemExit(f"{bill} is Public Law {h['number']} in its own history, and {number} in the list")
        name = called(title, h["names"])
        text = [("Signed by the President" if h["signed"] else "Became law") + f" on {human(h['became'])}."]
        last = {chamber: step for step in h["steps"] for chamber in [step[2]]}
        veto = any("over veto" in s[4] for s in h["steps"])
        if veto:
            text = [f"Congress passed it over the President's veto on {human(h['became'])}."]
        silent = []
        for day, _, chamber, roll, said in h["steps"]:
            final = last[chamber][:4] == (day, _, chamber, roll) and last[chamber][4] == said
            vote = from_address(roll) if roll else None
            if roll and (not vote or not vote["passed"] or vote["bill"] != bill):
                raise SystemExit(f"{number} {bill}: {roll} isn't a vote that passed it")
            if vote:
                vote.update(law=number, final=final, name=name if final else shorter(vote["name"]),
                            vetoed=veto and not final,
                            listed=vote["name"] if final and chamber == "House" and not any(same(vote["name"], n) for n in [title, *h["names"]]) and "Act" in vote["name"] else "")
                votes[vote["id"]] = vote
            if final and vote:
                text.append(f"{chamber}: {vote['count'][0]} yes to {vote['count'][1]} no on {human(day)}{', and the Vice President broke the tie' if vote['tie'] else ''}.")
            elif final:
                silent.append(chamber)
                text.append(f"{chamber}: no recorded vote ({without_roll(said)}, {human(day)}).")
        early = [v for v in votes.values() if v.get("law") == number and not v["final"] and v["chamber"] in silent]
        if early:
            text.append(f"The {early[-1]['chamber']} did record a vote on an earlier version.")
        elif silent:
            text.append("Nobody's vote is on record." if len(silent) == 2 else f"How each member of the {silent[0]} voted on it isn't on record.")
        rows.append([number, "us", "laws", h["became"], "", titled(f"{'Became law over a veto' if veto else 'Became law'}: {bill}", name), " ".join(text),
                     "done", h["url"], f"law-{number}", "actions"])
        kind, _, digits = bill.rpartition(" ")
        documents[f"law-{number}"] = {"url": STATUS.format(CONGRESS, KINDS[kind], digits), "changes": "whenever something is added to the bill's history"}
    for vote in newest():
        votes.setdefault(vote["id"], dict(vote, name=shorter(vote["name"])))
    for v in votes.values():
        text = [result(v)]
        if v.get("law"):
            text.append(f"This was before the President's veto. It became Public Law {v['law']}." if v["vetoed"] else
                        f"It became Public Law {v['law']}." if v["final"] else f"This was an earlier version of Public Law {v['law']}.")
        if v.get("listed"):
            text.append(f"The Clerk lists it as {v['listed']}." if len(v["listed"]) <= 90 else "The Clerk lists it under its first title.")
        documents[v["id"]] = {"url": v["file"], "sha256": hashlib.sha256(fetch(v["file"])).hexdigest()}
        rows.append([v["id"], "us", "laws", v["date"], "", titled(f"{v['chamber']}: {v['what']}", v["name"]), " ".join(text), "done", v["url"], v["id"], v["where"]])
    rows.sort(key=lambda r: (r[3], r[0]), reverse=True)
    who, cast = seats(), []
    for r in rows:
        if v := votes.get(r[0]):
            tally = defaultdict(int)
            for number, state, name, vote in v["people"]:
                tally[vote] += 1
                full, seat = who[number] if v["chamber"] == "House" else (name, "Senate")
                cast.append([v["id"], number, full, state, seat, vote])
            if [tally[k] for k in ("yes", "no", "present", "absent")] != v["count"] and not (v["chamber"] == "Senate" and tally["yes"] + 1 == v["count"][0] and tally["yes"] == tally["no"]):
                raise SystemExit(f"{v['id']}: the list has {dict(tally)}, and the file counts {v['count']}")
    with open(OUT / "entries.csv", "w", encoding="utf-8", newline="") as f:
        csv.writer(f, lineterminator="\n").writerows([FIELDS, *rows])
    text = io.StringIO()
    csv.writer(text, lineterminator="\n").writerows([VOTE_FIELDS, *cast])
    (OUT / "votes.csv.gz").write_bytes(gzip.compress(text.getvalue().encode(), 9, mtime=0))
    order = [{"id": r[9], **documents[r[9]]} for r in rows]
    (OUT / "proof.json").write_text(json.dumps({"documents": order}, indent=1) + "\n", encoding="utf-8")
    none = sum("Nobody's vote is on record" in r[6] for r in rows)
    print(f"{len(listed)} laws, {none} with no recorded vote in either chamber. {len(votes)} votes, {len(cast):,} lines, {rows[-1][3]} to {rows[0][3]}")


if __name__ == "__main__":
    main()
