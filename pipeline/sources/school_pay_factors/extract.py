"""How much the state adds to its share of school salaries in each district, from the Legislature's LEAP Document 3."""
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "school_finance")]
from agency_files import Workbook
from state_operating_budget.fiscal import check, contract, fetch

SID, YEAR = HERE.name, "2025-26"
PAGE = "https://fiscal.wa.gov/statebudgets/K12RegionalizationFactors"
DOCUMENT = "https://fiscal.wa.gov/leapdocs/2024C3.xlsx"
# Section 503 of the 2025-27 budget sets salaries for 2025-26 and 2026-27 with the document dated March 3, 2024.
BUDGET = "https://lawfilesext.leg.wa.gov/biennium/2025-26/Htm/Bills/Session%20Laws/Senate/5167-S.SL.htm"
STAFF = {"Teachers and other certificated staff": 0, "Principals, aides, drivers and other staff": 1}


def main():
    with ThreadPoolExecutor(2) as pool:
        book, law = pool.map(fetch, (DOCUMENT, BUDGET))
    law = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", law.decode("utf-8", "replace")))
    check("the budget still points at this document", bool(re.search(
        r"LEAP Document 3\W* means the school district regionalization factors.{0,300}March 3, 2024", law)), True)
    book = Workbook(book)
    rows = [r for sheet in book.sheets for r in book.rows(sheet)]
    heads = next(r for r in rows if r and [c for c in r if c == YEAR or (isinstance(c, str) and c.strip() == YEAR)])
    columns = [i for i, c in enumerate(heads) if isinstance(c, str) and c.strip() == YEAR]
    check("two columns for the year", len(columns), 2)
    known = {g["id"] for g in contract.read_source(HERE.parent / "school_finance")["governments"]}
    found = {}
    for r in rows:
        words = " ".join(str(int(c)) if isinstance(c, float) else c.strip() for c in r[:columns[0]] if c is not None and not (isinstance(c, float) and 0 < c < 2))
        code = re.match(r"(\d{1,2}) ?(\d{3})\b", words)
        if code and len(r) > columns[1] and all(isinstance(r[i], float) for i in columns):
            found["school:" + code[1].zfill(2) + code[2]] = [r[i] for i in columns]
    check("printed factors", [found[g] for g in ("school:17001", "school:39007", "school:27010", "school:04222")], [[1.18, 1.18], [1, 1], [1.12, 1.12], [1.04, 1]])
    if len(found) < 315 or any(not 1 <= v <= 1.3 for pair in found.values() for v in pair):
        raise ValueError((len(found), "the document changed"))
    figures = [dict(government_id=gov, measure_id="school_state_pay_add_on", category=name, period_type="school_year", period=YEAR,
                    value=round(100 * (pair[i] - 1), 2), status="final", data_through="")
               for gov, pair in found.items() if gov in known for name, i in STAFF.items()]
    contract.write_source(dict(
        id=SID, title="K-12 regionalization factors, LEAP Document 3", publisher="Washington Legislature (LEAP)", url=PAGE,
        files=dict(factors=DOCUMENT, budget=BUDGET), retrieved_at=date.today().isoformat(), data_through=YEAR, update_cadence="With the state budget",
        covers="How much the state adds to its share of school salaries in each district in 2025-26.",
        leaves_out="What districts pay. Each one bargains with its own staff and can add local money. " f"Entries with no match in school_finance: {len(set(found) - known)}."),
        [dict(id="school_state_pay_add_on", source_id=SID, label="Extra the state adds to school salaries", unit="percent", basis="enacted_budget",
              definition="The regionalization factor, as a percent added to the statewide salary the state pays for. It depends mostly on home values in "
                         "the district and within 15 miles. For certificated staff it can include 4 points for a staff with above-average experience and degrees.")],
        figures)
    print(len(found), "districts,", len(figures), "figures, no match:", sorted(set(found) - known))


if __name__ == "__main__":
    main()
