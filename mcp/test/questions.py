"""Score place resolution and evidence through the local MCP, against a separate SQLite reader."""
import csv
from functools import cache
import json
import os
from pathlib import Path
import sqlite3
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
BUILD = Path(os.environ.get("MCP_BUILD", ROOT / "build"))
db = sqlite3.connect(f"file:{BUILD}/us.db?mode=ro", uri=True)
url = os.environ.get("TEST_URL", "http://127.0.0.1:8797/mcp")


@cache
def state_db(code):
    return sqlite3.connect(f"file:{BUILD}/{code}.db?mode=ro", uri=True)


def call(tool, number, **arguments):
    body = dict(jsonrpc="2.0", id=number, method="tools/call", params=dict(name=tool, arguments=arguments))
    # Each tool comes from an address of its own, so that two calls for a question stay under what one visitor may ask.
    address = os.environ.get("TEST_ADDRESS")
    if address and tool == "place":
        address = address.rpartition(".")[0] + ".250"
    headers = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
               "User-Agent": "civic-data-client/1.0", "MCP-Protocol-Version": "2025-06-18", **({"CF-Connecting-IP": address} if address else {})}
    req = urllib.request.Request(url, json.dumps(body).encode(), headers)
    with urllib.request.urlopen(req, timeout=8) as response:
        text = response.read().decode()
    if text.startswith("event:") or text.startswith("data:"):
        text = next(line[5:] for line in text.splitlines() if line.startswith("data:"))
    result = json.loads(text)["result"]
    raw = result["content"][0]["text"]
    if result.get("isError"):
        raise ValueError(raw)
    assert len(raw.encode()) <= 20000
    return json.loads(raw)


def matches(pk, figures):
    for f in figures:
        match = db.execute("""SELECT f.value,s.url,f.status,f.through FROM figures f
             JOIN measures m ON m.pk=f.measure JOIN sources s ON s.pk=m.source
             WHERE f.place=? AND m.id=? AND f.category=? AND f.period_type=? AND f.period=?""",
             (pk, f["measure_id"], f["category"], f["period_type"], f["period"])).fetchone()
        assert (f["value"], f["url"], f["status"], f["through"]) == match, "national evidence"


def check(row, data, number):
    """The first reply has the place and the figure. What else we hold for the place, and what we don't, is in `place`."""
    expected = row["place"].split("|")
    place = data["place"]["id"]
    if len(expected) > 1:
        choices = {place, *(p["id"] for p in data.get("alternatives", []))}
        assert set(expected) <= choices and data.get("clarify"), f"ambiguous: {choices}"
    else:
        assert place == expected[0], f"expected {expected[0]}, got {place}"
    if not place.startswith("wa/") and place != "wa":
        assert not data.get("answer"), "wrong state answer"
    for f in data.get("figures", []):
        assert f["government_id"] == place, "wrong place"
    for i, report in enumerate(data.get("reported", [])):
        key = data["figures"][i]
        source = state_db(place.split("/")[0])
        original = source.execute("""
            SELECT f.measure_id,f.period,f.category,f.value,m.unit,f.status,s.publisher,s.url
            FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id
            WHERE f.government_id=:government_id AND f.measure_id=:measure_id
              AND f.category=:category AND f.period_type=:period_type AND f.period=:period
        """, key).fetchone()
        fields = ("measure_id", "period", "category", "value", "unit", "status", "publisher", "url")
        # Washington's report card has a file for each year. The link goes to that one.
        if key["measure_id"].startswith("wa/results-schools/"):
            fields = fields[:-1]
        assert tuple(report[k] for k in fields) == original[:len(fields)], "local evidence"
    pk, card = db.execute("SELECT p.pk,c.json FROM places p JOIN cards c ON c.id=p.id WHERE p.id=?", (place,)).fetchone()
    card = json.loads(card)
    matches(pk, data.get("national", []))
    data = call("place", number, place=place)
    assert data["place"]["website"] == card["website"], "website"
    record = row["record"]
    square = card["about"] if record == "about" else card["squares"][record]
    assert data["about"] == card["about"]
    for key, item in card["squares"].items():
        expected = "in" if item.get("own") == "loaded" else "not_in"
        assert key in data["squares"][expected], "coverage"
        assert (key in data["national_records"]) == item.get("national", False), "national coverage"
        if expected == "in":
            assert data["filed_through"][key] == item["last_period"], "missing local period"
    if square.get("own") == "link":
        assert any(x["record"] == record and x["url"] for x in data["official_links"]), "no official link"
    found = db.execute("SELECT json FROM facts WHERE place=?", (pk,)).fetchone()
    facts = {f["id"]: f for f in json.loads(found[0])} if found else {}
    for returned in data["facts"]:
        original = facts[returned["id"]]
        assert all(original[key] == value for key, value in returned.items()), "incorrect national fact"
    if not any(str(y) in row["question"] for y in range(1900, 2100)):
        if facts:
            assert data["facts"], "missing checked national facts"
        elif db.execute("SELECT 1 FROM figures WHERE place=? AND category='' LIMIT 1", (pk,)).fetchone():
            assert data["national"], "no national evidence"
    matches(pk, data["national"])
    assert all(item["status"] == "found by machine, not checked" for item in data["leads"])


if __name__ == "__main__":
    with (ROOT / "evals/questions.csv").open() as file:
        rows = list(csv.DictReader(file))
    groups = sys.argv[1:] or ["landscape", "outside"]
    failed = 0
    for index, group in enumerate(groups):
        if index:
            time.sleep(61)
        subset = [r for r in rows if r["set"] == group]
        assert len(subset) == {"landscape": 100, "outside": 40}[group]
        passed = matched = 0
        for i, row in enumerate(subset, 1):
            if not os.environ.get("TEST_ADDRESS") and i % 50 == 0:
                time.sleep(61)
            q = (row["context"] + ": " if row["context"] else "") + row["question"]
            try:
                data = call("find_data", i, query=q)
                matched += data.get("record") == row["record"]
                check(row, data, i)
                passed += 1
            except Exception as error:
                print(i, q, str(error)[:150], flush=True)
        print(group, "place and evidence", passed, "/", len(subset),
              "record type", matched, "/", len(subset), flush=True)
        failed += len(subset) - passed
    sys.exit(bool(failed))
