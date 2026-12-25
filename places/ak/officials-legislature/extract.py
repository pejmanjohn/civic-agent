"""Rebuild entries.csv: who sits in Alaska's Senate and House, from the legislature's own data and member lists.

    python3 -I extract.py
"""
import csv
import datetime
import html
import json
import re
import time
import urllib.request

DATA = "https://www.akleg.gov/publicservice/basis/members?session=34&json=true"
LISTS = {"S": "https://akleg.gov/senate.php", "H": "https://akleg.gov/house.php"}
MEMBER = "https://www.akleg.gov/basis/Member/Detail/34?code="
BALLOT = "https://www.elections.alaska.gov/candidates/?election=24genr"
# Terms begin on the third Tuesday in January: https://www.akleg.gov/basis/statutes.asp?media=print&secStart=24.05.080&secEnd=24.05.090
# Senators serve four years. The ones who weren't on the ballot in 2024 were in 2022.
IN_2024, IN_2022, HOUSE = ("2025-01-21", "2029-01-16"), ("2023-01-17", "2027-01-19"), ("2025-01-21", "2027-01-19")
PARTY = {"Republican": "Republican", "Democrat": "Democrat", "Independent": "Independent", "Not Affiliated": "Not affiliated with a party"}


def page(url):
    headers = {"User-Agent": "civic-data-client/1.0", "X-Alaska-Legislature-Basis-Version": "1.4"}
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=40) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def listed(url):
    """Name and party of each member as the list prints them, by the three letters the legislature gives a person."""
    found = {}
    for part in re.split(r"(?i)Member/Detail/34\?code=", page(url))[1:]:
        name = re.search(r'class="name"[^>]*>\s*([^<]+?)\s*<', part)
        party = re.search(r"Party:\s*(?:<[^>]+>\s*)+([^<]+?)\s*<", part)
        if name and party:
            found.setdefault(part[:3].lower(), (html.unescape(name[1]), PARTY[html.unescape(party[1])]))
    return found


def main():
    voted = set(re.findall(r"SENATE DISTRICT ([A-T])\b", page(BALLOT)))
    people = {**listed(LISTS["S"]), **listed(LISTS["H"])}
    rows = []
    for member in json.loads(page(DATA))["Basis"]["Members"]:
        code, district = member["Code"].lower(), member["District"].strip()
        oath = re.search(r"Oath Taken (\w+ \d+, \d{4})", member["Comment"])
        # One member is there twice, under an old and a new name. The lists have only the new one.
        if not member["IsActive"] or code not in people:
            continue
        senator = member["Chamber"] == "S"
        since, until = (IN_2024 if district in voted else IN_2022) if senator else HOUSE
        if oath:
            since = datetime.datetime.strptime(oath[1], "%B %d, %Y").date().isoformat()
        seat, title = (f"upper-0200{district}", "State Senator") if senator else (f"lower-02{int(district):03}", "State Representative")
        name, party = people[code]
        rows.append([seat, "ak", "officials", since, until, f"{title}, District {district}. {party}.", name, "done", MEMBER + code,
                     "senate" if senator else "house", f"code={code}"])
    if len(rows) != 60 or len({row[0] for row in rows}) != 60:
        raise SystemExit(f"{len(rows)} seats, not 60")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
