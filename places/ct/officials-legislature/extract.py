"""Rebuild entries.csv: who sits in Connecticut's Senate and House, from the General Assembly's two member lists.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request

LISTS = {"senate": "https://www.cga.ct.gov/asp/menu/slist.asp", "house": "https://www.cga.ct.gov/asp/menu/hlist.asp"}
SEATS = {"senate": 36, "house": 151}
# From the Wednesday after the first Monday in January to the same day two years later. Constitution, article 3, section 10:
# https://portal.ct.gov/sots/register-manual/section-i/constitution-of-the-state-of-connecticut
SINCE, UNTIL = "2025-01-08", "2027-01-06"
# Took the oath after a special election. Everyone else is on the roll of January 8, 2025 in the two journals of that day:
# https://www.cga.ct.gov/2025/jnl/h/pdf/2025HJL00108-R00-JNL.PDF and https://www.cga.ct.gov/2025/jnl/s/pdf/2025SJL00108-R00-JNL.PDF
LATER = {
    ("senate", 21): ("Perillo", "2025-02-28"),      # https://www.ctsenaterepublicans.com/2025/02/jason-perillo-sworn-in-as-a-state-senator-of-connecticuts-21st-district/
    ("house", 40): ("Gaiewski", "2025-02-28"),      # https://www.cga.ct.gov/2025/jnl/h/pdf/2025HJL00304-R00-JNL.PDF
    ("house", 113): ("Romano", "2025-04-25"),       # https://www.cga.ct.gov/2025/jnl/h/pdf/2025HJL00428-R00-JNL.PDF
    ("house", 25): ("Sanchez", "2026-01-13"),       # https://www.cga.ct.gov/2026/jnl/h/pdf/2026HJL00204-R00-JNL.PDF
    ("house", 139): ("Pemberton", "2026-01-21"),    # The same journal.
}
PARTY = {"D": "Democrat", "R": "Republican"}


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
    """"Harding, Stephen G., Jr." becomes "Stephen G. Harding, Jr."."""
    last, first, *rest = [" ".join(part.split()) for part in html.unescape(name).split(",")]
    return f"{first} {last}" + "".join(f", {part}" for part in rest)


def members(chamber):
    half, office = ("upper", "State Senator") if chamber == "senate" else ("lower", "State Representative")
    found = re.findall(r"<tr>\s*<td>S?(\d+) *</td>\s*<td>(?:<a [^>]*>)?([^<]+)(?:</a>)?</td>\s*<td><a href=\"([^\"]+)\">[^<]*</a></td>\s*<td[^>]*>(\w)</td>", page(LISTS[chamber]))
    if sorted(int(district) for district, *_ in found) != list(range(1, SEATS[chamber] + 1)):
        raise SystemExit(f"The {chamber} list doesn't have one name in each of {SEATS[chamber]} districts")
    for number, name, link, party in found:
        district, since = int(number), SINCE
        if (chamber, district) in LATER:
            last, since = LATER[chamber, district]
            if not name.startswith(last):
                raise SystemExit(f"{chamber} {district} is {name}, not {last}")
        yield [f"{half}-09{district:03}", "ct", "officials", since, UNTIL, f"{office}, District {district}. {PARTY[party]}.", turned(name), "done",
               re.sub("^http:", "https:", link.strip()), chamber, f"dist_code='{'S' * (chamber == 'senate')}{number}'"]


def main():
    rows = sorted(row for chamber in LISTS for row in members(chamber))
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *rows])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
