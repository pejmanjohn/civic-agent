"""Rebuild entries.csv: who sits in Arkansas's Senate and House, from the General Assembly's member list and each member's page.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

SITE = "https://www.arkleg.state.ar.us"
# Terms run from the second Monday in January, when the legislature convenes. Bureau of Legislative Research, 2027 important dates:
# https://www.arkleg.state.ar.us/Home/FTPDocument?path=%2Fassembly%2F2027%2FDocuments%2FSession_Important_Dates_2027.pdf
HOUSE, IN_2022, IN_2024 = ("2025-01-13", "2027-01-11"), ("2023-01-09", "2027-01-11"), ("2025-01-13", "2029-01-08")
# Senate districts on the ballot in 2026, so last in 2022. State Board of Election Commissioners, page 32:
# https://sbec.arkansas.gov/wp-content/uploads/2025-Running-for-Public-Office-8-13-25-FINAL-small.pdf
UP_IN_2026 = {2, 7, 9, 10, 11, 13, 14, 15, 16, 21, 24, 27, 28, 30, 31, 32, 35}
# Won a special election in 2026. No official page says the day they took office.
LATER = {("Senate", 1): "Wilson", ("Senate", 26): "Simon", ("House", 8): "Armas", ("House", 44): "Teeter", ("House", 70): "Holladay"}
EMPTY = {("Senate", 18): ("2026-09-15", "September 15, 2026", "https://governor.arkansas.gov/news_post/sanders-calls-for-special-election-to-fill-vacancy-in-office-for-state-senator-for-district-18-2/")}
PARTY = {"R": "Republican", "D": "Democrat"}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def seat(chamber, district):
    half, office = ("upper", "State Senator") if chamber == "Senate" else ("lower", "State Representative")
    term = HOUSE if chamber == "House" else IN_2022 if district in UP_IN_2026 else IN_2024
    return f"{half}-05{district:03}", f"{office}, District {district}. ", term


def row(member):
    chamber, district, name, link = member
    own = page(SITE + link)
    if re.search(r">\s*(Resigned|Deceased)\s*<", own):
        return None
    party = PARTY[re.search(r"<title>[^<]*\((\w)\)", own)[1]]
    place, title, (since, until) = seat(chamber, district)
    if (chamber, district) in LATER:
        if not name.endswith(LATER[chamber, district]):
            raise SystemExit(f"{chamber} {district} is {name}, not {LATER[chamber, district]}")
        since = ""
    return [place, "ar", "officials", since, until, f"{title}{party}.", name, "done", SITE + link, "members", re.search(r"member=[^&]+", link)[0]]


def main():
    found = re.findall(r'(?s)role="gridcell">\s*(Senator|Representative)\s*<a href="(/Legislators/Detail\?member=[^"]+)">([^<]+)</a>.*?Chamber:</span>\s*(\w+).*?District:</span>\s*(\d+)',
                       page(SITE + "/Legislators/List"))
    members = [(chamber, int(district), " ".join(html.unescape(name).split()), html.unescape(link)) for _, link, name, chamber, district in found]
    with ThreadPoolExecutor(4) as pool:
        rows = [r for r in pool.map(row, members) if r]
    for (chamber, district), (since, said, link) in EMPTY.items():
        place, title, (_, until) = seat(chamber, district)
        rows.append([f"{place}-vacant", "ar", "officials", since, until, f"{title}Empty since {said}.", "Vacant", "done", link, "district-18", "vacancy in office for State Senator for District 18"])
    if len(rows) != 135 or len({r[0].removesuffix("-vacant") for r in rows}) != 135:
        raise SystemExit(f"{len(rows)} seats, not 135")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
