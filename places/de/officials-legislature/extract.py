"""Rebuild entries.csv: who sits in Delaware's Senate and House, from the General Assembly's own lists by district.

    python3 -I extract.py
"""
import csv
import html
import re
import time
import urllib.request

SITE = "https://legis.delaware.gov/Chambers/"
BALLOT = "https://elections.delaware.gov/candidates/candidatelist/genl_fcddt_2024.html"
# Terms begin on the day after the election: https://delcode.delaware.gov/constitution/constitution-03.html, section 3(e).
# Senators serve four years. The ones who weren't on the ballot in 2024 were in 2026.
IN_2024, IN_2026, HOUSE = ("2024-11-06", "2028-11-08"), ("2026-11-04", "2030-11-06"), ("2026-11-04", "2028-11-08")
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


def words(text):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", text)).split())


def members(url, seats):
    found = re.findall(r"""(?s)<a href="([^"]+)" data-districtnumber='(\d+)' class="district-item">(.*?)<span>\((\w)\)</span>""", page(url))
    if sorted(int(district) for _, district, _, _ in found) != list(range(1, seats + 1)):
        raise SystemExit(f"{url} doesn't have one name in each of {seats} districts")
    return [(int(district), words(name), PARTY[party], link) for link, district, name, party in found]


def main():
    voted = {int(d) for d in re.findall(r"(?i)senat\w* district (\d+)", words(page(BALLOT)))}
    rows = []
    for district, name, party, link in members(SITE + "Senate/SenateDistrict", 21):
        term = IN_2024 if district in voted else IN_2026
        rows.append([f"upper-10{district:03}", "de", "officials", *term, f"State Senator, District {district}. {party}.", name, "done", link, "senate", f"District {district}:"])
    for district, name, party, link in members(SITE + "House/District", 41):
        rows.append([f"lower-10{district:03}", "de", "officials", *HOUSE, f"State Representative, District {district}. {party}.", name, "done", link, "house", f"District {district}:"])
    with open("entries.csv", "w", encoding="utf-8", newline="") as file:
        csv.writer(file, lineterminator="\n").writerows(["id,place,record,date,until,title,text,status,url,doc,where".split(","), *sorted(rows)])
    print(len(rows), "seats")


if __name__ == "__main__":
    main()
