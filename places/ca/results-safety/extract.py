"""Makes figures.csv from the state's file. Run: python3 -I extract.py

proof.json says which agency belongs to which government. The statewide rows add up every agency in the file,
and proof.json checks each of them against the state's printed report."""
import csv
import hashlib
import io
import json
from collections import defaultdict
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
PROOF = json.loads((HERE / "proof.json").read_text())
FIELDS = "place measure category period_type period value status through doc".split()
STATE_YEARS = [str(y) for y in range(2020, 2026)]

# Agencies the state's yearly reports and its read-me name as sending less than a full year, and the last day each count covers.
# The cities policed by the San Bernardino (2023) and San Diego (2024, 2025) sheriffs are here too.
# The state doesn't name those cities. The county documents in proof.json do.
SHORT = {
    ("ca/adelanto", "2023"): "2023-12-31",
    ("ca/apple-valley", "2023"): "2023-12-31",
    ("ca/big-bear-lake", "2023"): "2023-12-31",
    ("ca/brawley", "2023"): "2023-11-30",
    ("ca/cathedral", "2023"): "2023-12-31",
    ("ca/chino-hills", "2023"): "2023-12-31",
    ("ca/costa-mesa", "2023"): "2023-12-31",
    ("ca/del-norte-county", "2023"): "2023-12-31",
    ("ca/garden-grove", "2023"): "2023-12-31",
    ("ca/grand-terrace", "2023"): "2023-12-31",
    ("ca/hesperia", "2023"): "2023-12-31",
    ("ca/highland", "2023"): "2023-12-31",
    ("ca/imperial", "2023"): "2023-12-31",
    ("ca/lakeport", "2023"): "2023-01-31",
    ("ca/loma-linda", "2023"): "2023-12-31",
    ("ca/lompoc", "2023"): "2023-12-31",
    ("ca/montebello", "2023"): "2023-10-31",
    ("ca/morgan-hill", "2023"): "2023-12-31",
    ("ca/needles", "2023"): "2023-12-31",
    ("ca/orange", "2023"): "2023-12-31",
    ("ca/rancho-cucamonga", "2023"): "2023-12-31",
    ("ca/redding", "2023"): "2023-12-31",
    ("ca/san-bernardino-county", "2023"): "2023-12-31",
    ("ca/san-jose", "2023"): "2023-10-31",
    ("ca/santa-cruz", "2023"): "2023-12-31",
    ("ca/schools/chaffey-community-college", "2023"): "2023-12-31",
    ("ca/shasta-county", "2023"): "2023-12-31",
    ("ca/solano-county", "2023"): "2023-01-31",
    ("ca/twentynine-palms", "2023"): "2023-12-31",
    ("ca/victorville", "2023"): "2023-12-31",
    ("ca/west-sacramento", "2023"): "2023-12-31",
    ("ca/westminster", "2023"): "2023-12-31",
    ("ca/willits", "2023"): "2023-12-31",
    ("ca/yreka", "2023"): "2023-12-31",
    ("ca/yuba-county", "2023"): "2023-12-31",
    ("ca/yucaipa", "2023"): "2023-12-31",
    ("ca/yucca-valley", "2023"): "2023-12-31",
    ("ca/brawley", "2024"): "2024-12-31",
    ("ca/del-mar", "2024"): "2024-12-31",
    ("ca/encinitas", "2024"): "2024-12-31",
    ("ca/imperial-beach", "2024"): "2024-12-31",
    ("ca/lemon-grove", "2024"): "2024-12-31",
    ("ca/lodi", "2024"): "2024-12-31",
    ("ca/plumas-county", "2024"): "2024-12-31",
    ("ca/poway", "2024"): "2024-12-31",
    ("ca/redding", "2024"): "2024-11-30",
    ("ca/san-diego-county", "2024"): "2024-12-31",
    ("ca/san-marcos", "2024"): "2024-12-31",
    ("ca/santee", "2024"): "2024-12-31",
    ("ca/solana-beach", "2024"): "2024-12-31",
    ("ca/vista", "2024"): "2024-12-31",
    ("ca/wasco", "2024"): "2024-12-31",
    ("ca/biggs", "2025"): "2025-12-31",
    ("ca/del-mar", "2025"): "2025-12-31",
    ("ca/encinitas", "2025"): "2025-12-31",
    ("ca/fresno-county", "2025"): "2025-12-31",
    ("ca/huron", "2025"): "2025-12-31",
    ("ca/imperial-beach", "2025"): "2025-12-31",
    ("ca/lemon-grove", "2025"): "2025-12-31",
    ("ca/poway", "2025"): "2025-12-31",
    ("ca/san-diego-county", "2025"): "2025-12-31",
    ("ca/san-marcos", "2025"): "2025-12-31",
    ("ca/santee", "2025"): "2025-12-31",
    ("ca/schools/palomar-community-college", "2025"): "2025-12-31",
    ("ca/solana-beach", "2025"): "2025-12-31",
    ("ca/vista", "2025"): "2025-12-31",
}


def main():
    doc = next(d for d in PROOF["documents"] if d["id"] == "file")
    with urlopen(Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"}), timeout=900) as answer:
        data = answer.read()
    if hashlib.sha256(data).hexdigest() != doc["sha256"]:
        raise SystemExit("The state's file has changed. Look at it before using this.")
    rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
    sums = defaultdict(int)
    for spec in PROOF["replay"]:
        for row in rows:
            place = spec["places"].get(row["NCICCode"])
            if row["Year"] == spec["period"] and place:
                for target, column in spec["columns"].items():
                    sums[place, *target.partition("/")[::2], row["Year"], "file"] += int(row[column])
    for row in rows:
        if row["Year"] in STATE_YEARS:
            for target, column in PROOF["replay"][0]["columns"].items():
                measure, _, category = target.partition("/")
                sums["ca", measure.replace("police_", "state_"), category, row["Year"], "report-2025"] += int(row[column])
    with (HERE / "figures.csv").open("w", newline="") as out:
        table = csv.writer(out, lineterminator="\n")
        table.writerow(FIELDS)
        for (place, measure, category, year, source), value in sorted(sums.items()):
            through = SHORT.get((place, year), "")
            table.writerow([place, measure, category, "calendar_year", year, value, "partial" if through else "final", through, source])


main()
