"""Rebuild entries.csv: the ten newest recorded votes in each chamber that decided a bill.

    python3 extract.py [cache folder] [folder to write to]
"""
import csv
import hashlib
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
CONGRESS, SESSION, YEAR, HOW_MANY = 119, 2, 2026, 10
HOUSE = f"https://clerk.house.gov/evs/{YEAR}/roll{{:03d}}.xml"
SENATE = f"https://www.senate.gov/legislative/LIS/roll_call_votes/vote{CONGRESS}{SESSION}/vote_{CONGRESS}_{SESSION}_{{:05d}}"
SENATE_LIST = f"https://www.senate.gov/legislative/LIS/roll_call_lists/vote_menu_{CONGRESS}_{SESSION}.xml"
FIELDS = "id,place,record,date,until,title,text,status,url,doc,where".split(",")
BILLS = {"H R": "H.R.", "S": "S.", "H J RES": "H.J.Res.", "S J RES": "S.J.Res."}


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
    path = CACHE / url.rsplit("/", 1)[1]
    if keep and path.exists():
        return path.read_bytes()
    raw = ask(url)
    CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
    path.write_bytes(raw)
    return raw


def parse(raw):
    if b"<!ENTITY" in raw:
        raise SystemExit("this XML declares entities, which these files never do")
    return ElementTree.fromstring(raw)


def words(node, path):
    found = node.find(path)
    return " ".join("".join(found.itertext()).split()) if found is not None else ""


def house_roll(number):
    """The roll call, or None when that number hasn't happened yet."""
    try:
        root = parse(fetch(HOUSE.format(number)))
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise
    return root.find("vote-metadata")


def newest_house_roll():
    low, high = 1, 1024
    while high - low > 1:
        middle = (low + high) // 2
        if house_roll(middle) is None:
            (CACHE / f"roll{middle:03d}.xml").unlink(missing_ok=True)
            high = middle
        else:
            low = middle
    return low


def action(question, bill):
    q = question.lower()
    if "objections of the president" in q or "overriding the veto" in q:
        return f"Pass {bill} over the President's veto"
    if "conference report" in q:
        return f"Accept the final version of {bill} worked out by both chambers"
    if "concur" in q:
        other = "Senate" if "senate amendment" in q and "house amendment" not in q else "House"
        return f"Accept the {other}'s changes to {bill}"
    if "pass" in q or "joint resolution" in q:
        return f"Pass {bill}"
    return ""


def titled(what, name):
    """What was voted on, then the bill's own name or official title, in at most 200 characters."""
    name = re.sub(r",? and for other purposes$", "", name.strip().rstrip("."))
    rule = re.search(r"congressional disapproval under chapter 8 .*? of the rule (?:issued|submitted) by the (.*?) relating to (.*)", name)
    if rule:
        name = f"which would cancel a rule from the {rule[1]} on {rule[2]}".replace('"', "")
    else:
        name = re.sub(r"^(?:A bill|An act|An original bill) (?=to |making )", "", name, flags=re.I)
        name = re.sub(r"^A joint resolution ", "a resolution ", name)
        name = re.sub(r"^To ", "a bill to ", name[:1].upper() + name[1:]) if name[:3].lower() == "to " else name
        name = re.sub(r"^making ", "a bill making ", name)
    whole = f"{what}, {name}"
    return whole if len(whole) <= 200 else whole[:196].rsplit(" ", 1)[0].rstrip(",;") + " ..."


def result(yes, no, present, absent, passed, share):
    parts = [f"{'Passed' if passed else 'Failed'}, {yes} yes to {no} no."]
    if share != "1/2":
        parts.append({"2/3": "It needed two thirds.", "3/5": "It needed three fifths."}[share])
    if present:
        parts.append(f"{present} voted present.")
    parts.append(f"{absent} did not vote." if absent else "Everyone voted.")
    return " ".join(parts)


def house():
    number, rows = newest_house_roll(), []
    while len(rows) < HOW_MANY:
        m = house_roll(number)
        kind, _, digits = words(m, "legis-num").rpartition(" ")
        if kind in BILLS:
            what = action(words(m, "vote-question"), f"{BILLS[kind]} {digits}")
            if what:
                votes = [int(words(m, f"vote-totals/totals-by-vote/{t}-total")) for t in ("yea", "nay", "present", "not-voting")]
                outcome = words(m, "vote-result")
                if outcome not in ("Passed", "Failed"):
                    raise SystemExit(f"House roll {number}: {outcome}")
                rows.append([f"house-{YEAR}-{number}", "us", "laws", datetime.strptime(words(m, "action-date"), "%d-%b-%Y").strftime("%Y-%m-%d"), "",
                             titled(f"House: {what}", words(m, "vote-desc")),
                             result(*votes, outcome == "Passed", "2/3" if words(m, "vote-type").startswith("2/3") else "1/2"),
                             "done", f"https://clerk.house.gov/Votes/{YEAR}{number}", f"house-{number}", "totals-by-vote"])
        number -= 1
    return rows


def senate():
    rows = []
    listed = parse(fetch(SENATE_LIST, keep=False)).iter("vote")
    for v in listed:
        question, title = words(v, "question"), words(v, "title")
        if question == "On the Motion":
            question = title.split(";")[0] if title.lower().startswith("motion to concur") else ""
        if not re.match(r"On Passage|On the Joint Resolution|On the Conference Report|On Overriding|Motion to Concur", question, re.I):
            continue
        number = int(words(v, "vote_number"))
        r = parse(fetch(SENATE.format(number) + ".xml"))
        bill = words(r, "document/document_name").replace("H.J. Res.", "H.J.Res.")
        votes = [int(words(r, f"count/{t}") or 0) for t in ("yeas", "nays", "present", "absent")]
        outcome = words(r, "vote_result")
        good = bool(re.search(r"Passed|Agreed to|Overridden", outcome))
        if not good and not re.search(r"Rejected|Defeated|Sustained|Not (Agreed|Passed)", outcome):
            raise SystemExit(f"Senate vote {number}: {outcome}")
        # The vote's own title. The file's document title can be the bill's first one, from before it was rewritten.
        name = title.split(";", 1)[1].strip()
        day = datetime.strptime(",".join(words(r, "vote_date").split(",")[:2]), "%B %d, %Y").strftime("%Y-%m-%d")
        rows.append([f"senate-{YEAR}-{number}", "us", "laws", day, "", titled(f"Senate: {action(question, bill)}", name),
                     result(*votes, good, words(r, "majority_requirement")), "done",
                     SENATE.format(number) + ".htm", f"senate-{number}", "count"])
        if len(rows) == HOW_MANY:
            break
    return rows


def main():
    with ThreadPoolExecutor(2) as pool:
        both = [job.result() for job in (pool.submit(house), pool.submit(senate))]
    rows = sorted(both[0] + both[1], key=lambda r: (r[3], r[0]), reverse=True)
    with open(OUT / "entries.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(rows)
    documents = []
    for r in rows:
        number = int(r[0].rsplit("-", 1)[1])
        url = HOUSE.format(number) if r[0].startswith("house") else SENATE.format(number) + ".xml"
        documents.append({"id": r[9], "url": url, "sha256": hashlib.sha256(fetch(url)).hexdigest()})
    (OUT / "proof.json").write_text(json.dumps({"documents": documents}, indent=1) + "\n", encoding="utf-8")
    print(len(rows), "votes from", rows[-1][3], "to", rows[0][3])


if __name__ == "__main__":
    main()
