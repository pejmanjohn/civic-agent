"""Rebuild entries.csv: who sits on the Council of the District of Columbia, from the Council's own list and each member's page.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

LIST = "https://dccouncil.gov/councilmembers/"
PARTY = {"Democratic Party": "Democrat", "Independent": "Independent", None: "Party not listed"}
# The one member whose page has no term. Sworn in on November 9: https://dccouncil.gov/jamal-holtz-to-be-sworn-in-as-at-large-councilmember/
# An appointed member sits until a special election: https://code.dccouncil.gov/us/dc/council/code/sections/1-204.01
# It is on April 6, 2027: https://www.dcboe.org/elections/at-large_member_of_the_council_special_election
FILLING_IN = {"Jamal Holtz": ("2026-11-09", "2027-04-06", " Fills in until the special election on April 6, 2027.")}


def page(url):
    for wait in (3, 10, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=40) as answer:
                return answer.read().decode("utf-8")
        except OSError:
            if not wait:
                raise
            time.sleep(wait)


def lines(text):
    text = re.sub(r"(?s)<(script|style)\b.*?</\1>", "", text)
    return [line for line in (" ".join(html.unescape(part).split()) for part in re.split(r"<[^>]+>", text)) if line]


def day(printed):
    month, date, year = printed.split("/")
    return f"{year}-{month}-{date}"


def row(link):
    said = lines(page(link))
    at = next(n for n, line in enumerate(said) if re.fullmatch(r"(?i)chairman|councilmember • .+", line))
    office, name = said[at], said[at + 1]
    after = dict(zip(said, said[1:]))
    party = PARTY[after.get("Political Affiliation")]
    if name in FILLING_IN:
        since, until, more = FILLING_IN[name]
    else:
        since, until = map(day, after["Term"].split(" - "))
        years = re.search(r"(\d{4})\s*(?:-|to)\s*present$", after["Time on Council"], re.I)
        more = f" On the Council since {years[1]}." if since.endswith("-01-02") else ""
    last = re.sub(r",? (Sr|Jr)\.$", "", name).split()[-1].lower()
    if office.lower() == "chairman":
        seat, title = "upper-11-chair", "Chairman of the Council, At-Large"
    elif office.endswith("At-Large"):
        seat, title = f"upper-11-at-large-{last}", "Councilmember, At-Large"
    else:
        ward = int(re.search(r"Ward (\d)$", office)[1])
        seat, title = f"upper-1100{ward}", f"Councilmember, Ward {ward}"
    return [seat, "dc", "officials", since, until, f"{title}. {party}.{more}", name, "done", link, "council", link.rstrip("/").rsplit("/", 1)[1]]


def main():
    links = sorted(set(re.findall(r'href="(https://dccouncil\.gov/council/[^"/]+/)"', page(LIST))))
    with ThreadPoolExecutor(4) as pool:
        rows = sorted(pool.map(row, links))
    if len(rows) != 13:
        raise SystemExit(f"{len(rows)} members, not 13")
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *rows])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
