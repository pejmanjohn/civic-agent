"""Rebuild entries.csv: who sits in Arizona's Senate and House, from the legislature's member roster.

    python3 -I extract.py

azleg.gov asks programs to wait 120 seconds between pages, so this reads one page and no more.
"""
import csv
import datetime
import html
import re
import time
import unicodedata
import urllib.request

ROSTER = "https://www.azleg.gov/MemberRoster/"
# Two years from the second Monday in January, when the legislature meets and members take the oath: https://www.azleg.gov/ars/41/01101.htm
SINCE, UNTIL = "2025-01-13", "2027-01-11"
# Appointed to an empty seat. No official page says which day they took the oath, so their first day stays blank.
APPOINTED = {
    ("Senate", "Kiana Sears"): "Appointed in March 2025.",             # https://www.maricopa.gov/m/newsflash/home/detail/3260
    ("House", "Cody Reim"): "Appointed on March 17, 2026.",            # https://www.maricopa.gov/m/newsflash/Home/Detail/3616
    ("House", "Sylvia Allen"): "Appointed on April 29, 2026.",         # https://www.azleg.gov/House/House-member/?legislature=57&session=130&legislator=2419
}
PARTY = {"Democratic": "Democrat", "Republican": "Republican"}


def page(url):
    for wait in (120, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=25) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def last_name(sorted_as, name):
    """The page also holds each name as "De Los SantosOscar". What comes before the first name is the last name."""
    last = next(sorted_as[:n] for n in range(len(sorted_as) - 1, 0, -1) if name.startswith(sorted_as[n:].split()[0]) and sorted_as[n:] in name)
    plain = unicodedata.normalize("NFKD", re.sub(r", [JS]r\.$", "", last))
    return re.sub(r"[^a-z]", "", plain.lower())


def main():
    rows, left = [], []
    for line in re.findall(r'(?s)<tr class="(?:odd)?">(.*?)</tr>', page(ROSTER)):
        sorted_as, link, name = (" ".join(html.unescape(part).split()) for part in re.search(r'<span style="display:none;">([^<]+)</span><a href="([^"]+)"[^>]*>([^<]+)<', line).groups())
        chamber = "Senate" if "/Senate/" in link else "House"
        district = int(re.search(r'title="District (\d+)"', line)[1])
        half, title = ("upper", f"State Senator, District {district}. ") if chamber == "Senate" else ("lower", f"State Representative, District {district}. ")
        gone = re.search(r"Resigned (?:on )?(\d+)/(\d+)/(\d+)", line)
        if "Resigned" in line:
            left.append((chamber, district, gone, half, title, link))
            continue
        party = PARTY[re.search(r'<span title="(\w+)">\w</span>', line)[1]]
        came = APPOINTED.get((chamber, name))
        rows.append([f"{half}-04{district:03}" + (f"-{last_name(sorted_as, name)}" if half == "lower" else ""), "az", "officials", "" if came else SINCE, UNTIL,
                     f"{title}{party}." + (f" {came}" if came else ""), name, "done", link, "roster", re.search(r"legislator=\d+", link)[0]])
    for chamber, district, gone, half, title, link in left:
        if sum(row[0].startswith(f"{half}-04{district:03}") for row in rows) == (1 if chamber == "Senate" else 2):
            continue
        month, date, year = map(int, gone.groups())
        since = datetime.date(2000 + year % 100, month, date)
        rows.append([f"{half}-04{district:03}-vacant", "az", "officials", since.isoformat(), UNTIL, f"{title}Empty since {since:%B} {since.day}, {since.year}.", "Vacant", "done",
                     link, "roster", gone[0]])
    if len(rows) != 90 or len({row[0] for row in rows}) != 90:
        raise SystemExit(f"{len(rows)} seats, not 90")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
