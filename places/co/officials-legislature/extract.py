"""Rebuild entries.csv: who sits in Colorado's Senate and House, from the General Assembly's member list and its two lists of swearing-in days.

    python3 -I extract.py          needs pdftotext
"""
import csv
import html
import re
import subprocess
import time
import urllib.request

SITE = "https://leg.colorado.gov"
FILES = "https://content.leg.colorado.gov/sites/default/files/"
SWORN = {"Senator": FILES + "2026-senate-term-limits-updated-0326-accessible.pdf", "Representative": FILES + "2026-house-term-limits-updated-0204-accessible.pdf"}
# Terms run from the first day of the session after the election. That is January 11 in 2027: https://leg.colorado.gov/
# In 2029 it is January 10 at the latest, the second Wednesday: Constitution, article 5, section 7.
HOUSE = ("2025-01-08", "2027-01-11")
SENATE = {"2026": ("2023-01-09", "2027-01-11"), "2028": ("2025-01-08", "2029-01-10")}      # By the year of the district's next election.
PARTY = {"Democrat": "Democrat", "Republican": "Republican"}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read()
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def sworn(url):
    """{last name, district: (next election, day)} from lines such as "Bright, Scott   13   2028   01/08/25"."""
    text = subprocess.run(["pdftotext", "-layout", "-", "-"], input=page(url), capture_output=True, check=True).stdout.decode()
    lines = re.findall(r"(?m)^\s*(\S[^,\n]*), \S.*?\s(\d+)\s+(?:(20\d\d)\s+)?(\d\d)/(\d\d)/(\d\d)\b", text)
    return {(last, int(district)): (year, f"20{y}-{m}-{d}") for last, district, year, m, d, y in lines}


def main():
    days = {office: sworn(url) for office, url in SWORN.items()}
    rows = []
    for line in re.findall(r"(?s)<tr class='mb-0'>(.*?)</tr>", page(SITE + "/legislators").decode()):
        office, name, district, party = (" ".join(html.unescape(re.sub(r"<[^>]+>", " ", re.search(rf'(?s)data-label="{label}"[^>]*>(.*?)</t[dh]>', line)[1])).split())
                                         for label in ("Title", "Name", "District", "Party"))
        if re.search(r" resigned (as of )?\d", name):
            continue
        last, first = name.split(", ", 1)
        district, link = int(district), re.search(r'href="(/legislators/[^"]+)"', line)[1]
        year, day = days[office].get((last, district), ("", ""))
        if office == "Senator":
            since, until = SENATE[year]
        else:
            since, until = HOUSE
        # Somebody who isn't on the list came in after it was made, and no official page says when.
        rows.append([f"{'upper' if office == 'Senator' else 'lower'}-08{district:03}", "co", "officials", max(since, day) if day else "", until,
                     f"State {office}, District {district}. {PARTY[party]}.", f"{first} {last}", "done", SITE + link, "members", link])
    if len(rows) != 100 or len({row[0] for row in rows}) != 100:
        raise SystemExit(f"{len(rows)} seats, not 100")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
