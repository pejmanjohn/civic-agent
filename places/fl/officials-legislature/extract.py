"""Rebuild entries.csv: who sits in Florida's Senate and House, from each chamber's own member list.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request

SENATE = "https://www.flsenate.gov"
HOUSE = "https://www.flhouse.gov"
# Members take office upon election. Odd districts elect senators in 2024 and 2028, even ones in 2026 and 2030. Constitution, article 3, section 15.
TERMS = {1: ("2024-11-05", "2028-11-07"), 0: ("2026-11-03", "2030-11-05")}
# Elected in between. The senator's own page, such as /Senators/2026-2028/S11, says the day under Legislative Service.
LATER = {11: "2025-12-09", 15: "2025-09-02", 19: "2025-06-10"}
# When a seat became empty, from the list of the term before: https://www.flsenate.gov/Senators/2024-2026
EMPTY = {39: ("2026-08-25", "Empty since August 25, 2026.")}
PARTY = {"Republican": "Republican", "Democrat": "Democrat", "No Party Affiliation": "No party affiliation"}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def turned(name):
    """"Massullo, Ralph E., Jr." becomes "Ralph E. Massullo, Jr."."""
    last, first, *rest = [" ".join(part.split()) for part in html.unescape(name).split(",")]
    return f"{first} {last}" + "".join(f", {part}" for part in rest)


def day(printed):
    month, date, year = printed.split("/")
    return f"20{year}-{month}-{date}"


def senators():
    found = re.findall(r'(?s)<a class="senatorLink" href="([^"]+)">\s*<img[^>]*>([^<]+)</a>.*?<td class="middle">(\d+)</td>\s*<td class="middle">([^<]*)</td>', page(SENATE + "/Senators"))
    for link, name, district, party in found:
        district = int(district)
        since, until = TERMS[district % 2]
        office = f"State Senator, District {district}. "
        if name.strip() == "Vacant":
            day_left, said = EMPTY.get(district, ("", "The seat is empty."))
            yield [f"upper-12{district:03}-vacant", "fl", "officials", day_left, until, office + said, "Vacant", "done", SENATE + link, "senate", "Vacant"]
        else:
            yield [f"upper-12{district:03}", "fl", "officials", LATER.get(district, since), until, f"{office}{PARTY[party.strip()]}.", turned(name), "done",
                   SENATE + link, "senate", link]


def representatives():
    for card in re.findall(r'(?s)<div class="team-box">(.*?)Sponsored Bills</a>', page(HOUSE + "/representatives")):
        link, member = re.search(r'href="(/Sections/Representatives/details\.aspx\?MemberId=(\d+)[^"]*)"', card).groups()
        party, district = re.search(r"<p>([^<&]+) &mdash;.*?District: (\d+)<", card).groups()
        since, until = re.search(r"(\d\d/\d\d/\d\d)\s*-\s*(\d\d/\d\d/\d\d)", card).groups()
        yield [f"lower-12{int(district):03}", "fl", "officials", day(since), day(until), f"State Representative, District {district}. {PARTY[party.strip()]}.",
               turned(re.search(r"<h5>(.*?)</h5>", card, re.S)[1]), "done", HOUSE + html.unescape(link), "house", f"MemberId={member}"]


def main():
    rows = sorted([*senators(), *representatives()])
    if len(rows) != 160:
        raise SystemExit(f"{len(rows)} seats, not 160")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *rows])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
