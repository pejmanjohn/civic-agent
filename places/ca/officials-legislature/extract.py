"""Rebuild entries.csv: who sits in California's Senate and Assembly, from each house's own member list.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request

SENATE = "https://www.senate.ca.gov/senators"
ASSEMBLY = "https://www.assembly.ca.gov/assemblymembers"
# Terms start on the first Monday in December after the election: https://www.senate.ca.gov/citizens-guide/faqs
# The Secretary of State's certified lists of candidates have every odd Senate district in 2024 and every even one in 2026.
ODD, EVEN, HOUSE = ("2024-12-02", "2028-12-04"), ("2026-12-07", "2030-12-02"), ("2026-12-07", "2028-12-04")
PARTY = {"D": "Democrat", "R": "Republican", "Democrat": "Democrat", "Republican": "Republican"}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def words(text):
    return " ".join(html.unescape(text).split())


def row(half, office, district, term, party, name, url, doc):
    if "Vacant" in name:
        return [f"{half}-06{district:03}-vacant", "ca", "officials", "", term[1], f"{office}, District {district}. The seat is empty.", "Vacant", "done", url, doc, "Vacant"]
    return [f"{half}-06{district:03}", "ca", "officials", *term, f"{office}, District {district}. {PARTY[party]}.", name, "done", url, doc, f"District {district:02}"]


def senators():
    for card in page(SENATE).split('<div class="page-members__member"')[1:]:
        district, party = re.match(r'[^>]*data-district="(\d+)" data-party="([^"]*)"', card).groups()
        name = words(re.search(r'<h3 class="member__name"[^>]*>([^<]+)</h3>', card)[1])
        url = re.search(r'<a class="member__link" href="([^"]+)" title="Homepage', card)[1]
        yield row("upper", "State Senator", int(district), ODD if int(district) % 2 else EVEN, party, name, url, "senate")


def assembly():
    for card in page(ASSEMBLY).split('<li class="members-list__member"')[1:]:
        district, party = re.search(r'data-district="(\d+)" data-party="([^"]*)"', card).groups()
        name = words(re.search(r'aria-label="View details for Assemblymember ([^"]+)"', card)[1])
        yield row("lower", "Assembly Member", int(district), HOUSE, party, name, f"{ASSEMBLY}/{district}", "assembly")


def main():
    rows = sorted([*senators(), *assembly()])
    if len(rows) != 120:
        raise SystemExit(f"{len(rows)} seats, not 120")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *rows])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
