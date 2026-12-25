"""Makes entries.csv again from Colorado's list of special districts.

Run inside this folder: python3 -I extract.py
Which state id is which place was matched once by name, one to one. Those pairs are kept in entries.csv, so this reads them there.
"""
import csv
import json
import urllib.request

proof = json.load(open("proof.json", encoding="utf-8"))["documents"][0]
PAGE = "https://data.colorado.gov/d/7rar-v5z8"
FIELDS = ["id", "place", "record", "date", "until", "title", "text", "status", "url", "doc", "where"]


def clean(words):
    return " ".join((words or "").split())


def entry(row, place):
    """One district, or None if the state gives no exact day, or doesn't list it as active."""
    day = (row.get("date_forme") or "")[:10]
    if not day or day.endswith("-01-01") or row.get("lgstatus_i") != "1.0" or row.get("date_disso"):
        return None
    lgid, name = row["lgid"], clean(row["name"])
    text = [f"Colorado's id for this district is {lgid}."]
    town, state = clean(row.get("mail_city")), clean(row.get("mail_state"))
    if town and state:
        text.append(f"Its mailing address is in {town}, {state}.")
    return {"id": lgid, "place": place, "record": "services", "date": day, "until": "", "title": f"{name} was formed",
            "text": " ".join(text), "status": "done", "url": PAGE, "doc": proof["id"], "where": f"lgid {lgid}, date_forme"}


def write(rows, places):
    made = [e for row in rows if row.get("lgid") in places and (e := entry(row, places[row["lgid"]]))]
    made.sort(key=lambda e: e["id"])
    with open("entries.csv", "w", encoding="utf-8", newline="") as out:
        table = csv.DictWriter(out, FIELDS, lineterminator="\n")
        table.writeheader()
        table.writerows(made)
    return made


if __name__ == "__main__":
    with open("entries.csv", encoding="utf-8", newline="") as kept:
        pairs = {row["id"]: row["place"] for row in csv.DictReader(kept)}
    with urllib.request.urlopen(proof["url"], timeout=120) as answer:
        write(json.load(answer), pairs)
