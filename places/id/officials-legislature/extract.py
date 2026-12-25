"""Rebuild entries.csv: who sits in Idaho's Senate and House, from the legislature's own member lists.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

SITE = "https://legislature.idaho.gov/"
LISTS = {"senate": SITE + "senate/senate-membership/", "house": SITE + "house/house-membership/"}
# Two years from December 1 after the election. Constitution, article 3, section 3. Move both when new members are in.
SINCE, UNTIL = "2026-12-01", "2028-12-01"
PARTY = {"R": "Republican", "D": "Democrat"}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=30) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def words(text):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())


def members(chamber):
    for card in re.findall(rf'(?s)<div class="legislator {chamber} stack">.*?Member Page</a>', page(LISTS[chamber])):
        url, name = re.search(r'<a class="gold" href="([^"]+)">(.*?)</a>', card).groups()
        seat = re.search(r"Seat ([AB])\s*<", card)
        yield chamber, int(re.search(r"District (\d+)", card)[1]), seat[1] if seat else "", words(name), url


def row(member):
    chamber, district, seat, name, url = member
    own = page(url)
    party = PARTY[re.search(r"<h1[^>]*>[^<]*\((\w)\)\s*</h1>", own)[1]]
    term = words(re.search(r"<p>(\d+<sup>\w+</sup>) term</p>", own)[1]).replace(" ", "")
    office = "State Senator" if chamber == "senate" else "State Representative"
    half = "upper" if chamber == "senate" else "lower"
    return [f"{half}-16{district:03}" + (f"-{seat.lower()}" if seat else ""), "id", "officials", SINCE, UNTIL,
            f"{office}, District {district}{', Seat ' + seat if seat else ''}. {party}. {term} term.",
            name, "done", url, chamber, url.rstrip("/").rsplit("/", 1)[1]]


def main():
    with ThreadPoolExecutor(4) as pool:
        rows = sorted(pool.map(row, [m for chamber in LISTS for m in members(chamber)]))
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *rows])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
