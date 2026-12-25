"""Rebuild entries.csv: who holds each seat in Congress, from the House Clerk's and the Senate's own lists.

    python3 extract.py [cache folder] [folder to write to]

Two of the lists are only published as PDFs, so this needs pdftotext. "where" holds the person's official numbers:
the one the Senate uses in its votes, and the one the House and everybody else uses. us/laws-congress joins votes by them.
"""
import csv
import hashlib
import html
import json
import re
import subprocess
import sys
import time
import unicodedata
import urllib.request
from datetime import datetime
from pathlib import Path
from xml.etree import ElementTree

HERE = Path(__file__).resolve().parent
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / HERE.name
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE
DOCS = {
    "house": "https://clerk.house.gov/xml/lists/MemberData.xml",
    "house-terms": "https://clerk.house.gov/member_info/Terms_of_Service.pdf",
    "house-empty": "https://clerk.house.gov/Members/ViewVacancies",
    "senate": "https://www.senate.gov/general/contact_information/senators_cfm.xml",
    "senate-today": "https://www.senate.gov/legislative/LIS_MEMBER/cvc_member_data.xml",
    "senate-terms": "https://www.senate.gov/artandhistory/history/resources/pdf/chronlist.pdf",
}
FIELDS = "id,place,record,date,until,title,text,status,url,doc,where".split(",")
PARTY = {"D": "Democrat", "R": "Republican", "I": "Independent", "ID": "Independent"}
# The Constitution and the Senate's class pages set these. Classes I, II and III.
SENATE_TERM = {"Class I": ("2025-01-03", "2031-01-03", 2030), "Class II": ("2021-01-03", "2027-01-03", 2032),
               "Class III": ("2023-01-03", "2029-01-03", 2028)}
HOUSE_ENDS, HOUSE_NEXT = "2027-01-03", 2028
# Puerto Rico's Resident Commissioner serves four years. 48 U.S.C. 891.
FOUR_YEARS = {"PR": "2029-01-03"}
# The history list prints an end date for a senator whom the Senate's three current lists all show in office.
SLIPS = {("sullivan", "AK", "January 3, 2023")}
DELEGATES = {"DC", "AS", "GU", "MP", "VI"}
MONTH = "January|February|March|April|May|June|July|August|September|October|November|December"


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


def fetch(doc):
    url = DOCS[doc]
    path = CACHE / (doc + "." + (url.rsplit(".", 1)[1] if url[-4] == "." else "html"))
    if not path.exists():
        CACHE.mkdir(mode=0o700, parents=True, exist_ok=True)
        path.write_bytes(ask(url))
    return path


def parse(doc):
    raw = fetch(doc).read_bytes()
    if b"<!ENTITY" in raw:
        raise SystemExit("this XML declares entities, which these files never do")
    return ElementTree.fromstring(raw)


def pdf_lines(doc):
    text = subprocess.run(["pdftotext", "-layout", str(fetch(doc)), "-"], check=True, capture_output=True).stdout
    return text.decode("utf-8").splitlines()


def key(name):
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]+", " ", name).split()


def iso(text):
    return datetime.strptime(text, "%B %d, %Y").strftime("%Y-%m-%d")


def house_terms():
    """One row per member: the words around the name, state, whether they served once before, and when this stretch began."""
    lines, rows = pdf_lines("house-terms"), []
    pattern = re.compile(rf"^(.*?)\s(\d+)\s+([A-Z]{{2}})\s+(?:Democrat|Republican|Independent)\s+(.*?)\s*((?:{MONTH}) \d+, \d{{4}})$")
    for i, line in enumerate(lines):
        m = pattern.match(line.rstrip())
        if not m:
            continue
        name, _, state, congresses, began = m.groups()
        around = [lines[j].rstrip() if 0 <= j < len(lines) and not pattern.match(lines[j].rstrip()) else "" for j in (i - 1, i + 1)]
        served = r"\d+(?:st|nd|rd|th)\b.*"
        if re.search(served + r"\bto$", around[0]):
            congresses = re.search(served, around[0])[0] + " " + congresses
        if re.search(r"\bto$", congresses.strip()):
            congresses += " " + re.search(served, around[1])[0]
        near = [re.sub(served, "", a) for a in around]
        rows.append({"name": key(name), "near": key(" ".join(near)), "state": state, "twice": ";" in congresses, "began": iso(began)})
    return rows


def facts(office, party, where, began, before, election):
    return f"{office}. {PARTY[party]}. In the {where} since {began[:4]}{before}. Next regular election November {election}."


def seat(state, district, code):
    if state in DELEGATES:
        return "Delegate to the U.S. House"
    if state == "PR":
        return "Resident Commissioner, U.S. House"
    return "U.S. Representative, " + ("whole state" if code.endswith("00") else f"{district} District")


def house():
    terms, rows = house_terms(), []
    empty = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", fetch("house-empty").read_text(encoding="utf-8"))))
    for m in parse("house").iter("member"):
        info = m.find("member-info")
        get = lambda tag: " ".join((info.findtext(tag) or "").split())
        code, state = m.findtext("statedistrict"), info.find("state").get("postal-code")
        base = [f"house-{state.lower()}-{code[2:]}", state.lower(), "officials"]
        title = seat(state, get("district"), code)
        if not get("lastname"):
            name = info.findtext("state/state-fullname")
            left = re.search(rf"{name} – {get('district')} District .*?(?:Resigned|Passed Away) ((?:{MONTH}) \d+, \d{{4}})", empty)
            if not left:
                raise SystemExit(f"no date for the empty seat {code}")
            rows.append(base + [iso(left[1]), HOUSE_ENDS, f"{title}. Empty since {human(iso(left[1]))}.", "Vacant",
                                "done", DOCS["house-empty"], "house-empty", f"{name} {get('district')} District"])
            continue
        last, first = key(get("lastname")), key(get("firstname"))
        same = [t for t in terms if t["state"] == state and last[-1] in t["name"] + t["near"] and first[0] in t["name"] + t["near"]]
        exact = [t for t in same if last[-1] in t["name"] and first[0] in t["name"]]
        found = exact or same
        if len(found) != 1:
            raise SystemExit(f"{code} {get('official-name')}: {len(found)} rows in the terms list")
        t = found[0]
        terms.remove(t)
        rows.append(base + [datetime.strptime(info.find("sworn-date").get("date"), "%Y%m%d").strftime("%Y-%m-%d"), FOUR_YEARS.get(state, HOUSE_ENDS),
                            facts(title, get("party"), "House", t["began"], ", and once before" if t["twice"] else "", HOUSE_NEXT),
                            get("official-name"), "done", f"https://clerk.house.gov/members/{get('bioguideID')}", "house", get("bioguideID")])
    if terms:
        raise SystemExit(f"in the terms list but not the member list: {terms}")
    return rows


def human(day):
    d = datetime.strptime(day, "%Y-%m-%d")
    return f"{d:%B} {d.day}, {d.year}"


def senate_service():
    """(last name words, state) -> every stretch of service, as (start, end). End is blank for people serving now."""
    out, year, day = {}, None, None
    for line in pdf_lines("senate-terms"):
        y = re.search(r"\* \* \*\s*(\d{4})\s*\* \* \*", line)
        if y:
            year = y[1]
            continue
        m = re.match(rf"^\s*(?:({MONTH}) (\d+)\s+)?([^\d(]+?)(?: \d+)? \(([^()]*)-([A-Z]{{2}})\)(?:\s*\d+)?(?:\s+((?:{MONTH}) \d+, ?\d{{4}}))?\s*$", line)
        if m and year and int(year) >= 1970:
            if m[1]:
                day = f"{m[1]} {m[2]}"
            who = (" ".join(key(m[3].split(",")[0])), m[5])
            ended = "" if (*who, m[6]) in SLIPS else m[6] or ""
            out.setdefault(who, []).append((iso(f"{day}, {year}"), ended, key(m[3])))
    return out


def senate():
    service, rows = senate_service(), []
    today = {}
    for m in parse("senate-today").iter("senator"):
        part = lambda tag: " ".join((m.findtext(tag) or "").split())
        today[part("bioguideId")] = (part("name/first") + " " + part("name/last"), m.get("lis_member_id"), part("state"), part("party"))
    for m in parse("senate").iter("member"):
        get = lambda tag: " ".join((m.findtext(tag) or "").split())
        state, last, first = get("state"), get("last_name"), get("first_name")
        stretches = [s for s in service.get((" ".join(key(last)), state), [])]
        now = [s for s in stretches if not s[1]]
        if len(now) != 1:
            raise SystemExit(f"{first} {last} {state}: {len(now)} current rows in the Senate's list")
        began = now[0][0]
        before = [f", and before that from {s[0][:4]} to {s[1][-4:]}" for s in stretches if s[1] and set(key(first)) & set(s[2])]
        start, end, election = SENATE_TERM[get("class")]
        name, number, *same = today.pop(get("bioguide_id"))
        if same != [state, get("party")]:
            raise SystemExit(f"the Senate's two lists differ on {first} {last}: {same}")
        rows.append([f"senate-{state.lower()}-class-{get('class').split()[1].lower()}", state.lower(), "officials", max(start, began), end,
                     facts("U.S. Senator", get("party"), "Senate", began, "".join(before), election),
                     name, "done", get("website"), "senate-today", f"{number} {get('bioguide_id')}"])
    if today:
        raise SystemExit(f"in the Senate's daily list only: {today}")
    return rows


def main():
    rows = sorted(house() + senate(), key=lambda r: (r[1], r[0].startswith("house"), r[0]))
    states = {}
    for r in rows:
        if r[0].startswith("senate"):
            states[r[1]] = states.get(r[1], 0) + 1
    if len(states) != 50 or set(states.values()) != {2} or len(rows) != 541 or len({r[0] for r in rows}) != 541:
        raise SystemExit(f"expected 100 senators and 441 House seats, got {len(rows)} in {len(states)} states")
    with open(OUT / "entries.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(FIELDS)
        w.writerows(rows)
    documents = [{"id": d, "url": u, "sha256": hashlib.sha256(fetch(d).read_bytes()).hexdigest()} for d, u in DOCS.items()]
    (OUT / "proof.json").write_text(json.dumps({"documents": documents}, indent=1) + "\n", encoding="utf-8")
    print(len(rows), "seats,", sum(". Empty since " in r[5] for r in rows), "empty")


if __name__ == "__main__":
    main()
