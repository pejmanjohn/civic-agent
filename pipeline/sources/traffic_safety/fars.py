"""Aggregate the national FARS accident files by crash county, independent of state revisions."""
import csv
import io
import zipfile
from collections import Counter

URL = "https://static.nhtsa.gov/nhtsa/downloads/FARS/{0}/National/FARS{0}NationalCSV.zip"


def fatalities(data):
    with zipfile.ZipFile(io.BytesIO(data)) as book:
        [name] = [n for n in book.namelist() if n.split("/")[-1].lower() == "accident.csv"]
        rows = csv.reader(io.TextIOWrapper(book.open(name), encoding="latin1", newline=""))
        header = [h.strip('ï»¿" ').upper() for h in next(rows)]
        state, county, deaths = map(header.index, ("STATE", "COUNTY", "FATALS"))
        totals = Counter()
        for row in rows:
            if row and row[state] == "53":
                totals[int(row[county])] += int(row[deaths])
        return totals
