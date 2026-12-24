"""Property tax rates for city services in two pairs of neighboring cities, whoever sends the bill.

Some cities pay for fire crews, libraries and parks from their own tax. In others a separate district adds its own.
The rates come from the Department of Revenue's list of every levy. Which districts cover each city comes from the
King County Assessor's rate book and a Spokane Valley council memo. Their printed rates are checked below.
"""
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent), str(HERE.parent / "school_finance")]
from agency_files import Workbook
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
PAGE = "https://dor.wa.gov/about/statistics-reports/data-statistics/local-taxing-district-levy-detail"
FILES = {"2024": "https://dor.wa.gov/sites/default/files/2025-02/All_County_Levy_Detail_2024.xlsx",
         "2025": "https://dor.wa.gov/sites/default/files/2025-10/All_County_Levy_Detail_2025.xlsx"}
COVERAGE = ["https://cdn.kingcounty.gov/-/media/king-county/depts/assessor/buildings-property/reports/levy-rate-info/taxing-districts-codes-and-levies/ratebook24.pdf",
            "https://spokanevalley.granicus.com/MetaViewer.php?view_id=3&event_id=1363&meta_id=102614"]
CITY, FIRE, LIBRARY, POOL = "The city", "Fire district", "Library district", "Pool district"
AMBULANCE = "The city's ambulance tax"
KING_LIBRARY = ("170500000", "170500041")
# The Department's code for each levy that homes in most of the city pay.
LEVIES = {
    "city:spokane": {CITY: ("320301000", "320301040", "320301041", "320301050"), AMBULANCE: ("321201080",)},
    "city:spokane-valley": {CITY: ("320301300",), FIRE: ("320700100", "320700170"), LIBRARY: ("320500000",)},
    "city:tukwila": {CITY: ("170302900", "170302940"), LIBRARY: KING_LIBRARY, POOL: ("170800600",)},
    "city:burien": {CITY: ("170303400",), FIRE: ("170700200", "170700240"), LIBRARY: KING_LIBRARY},
}
# The regional fire authority began taxing Tukwila in 2025.
FROM_2025 = {"city:tukwila": {FIRE: ("172806200",)}}
PRINTED = {
    ("city:burien", FIRE, "2024"): "1.64258", ("city:burien", CITY, "2024"): "0.83516", ("city:burien", LIBRARY, "2024"): "0.28875",
    ("city:tukwila", CITY, "2024"): "2.40193", ("city:tukwila", POOL, "2024"): "0.15248",
    ("city:spokane-valley", CITY, "2025"): "0.78701", ("city:spokane-valley", FIRE, "2025"): "2.49059", ("city:spokane-valley", LIBRARY, "2025"): "0.33404",
}


def main():
    with ThreadPoolExecutor(2) as pool:
        books = dict(zip(FILES, pool.map(fetch, FILES.values())))
    found = {}
    for year, body in books.items():
        book, rates = Workbook(body), defaultdict(list)
        for row in book.rows("Levy_Detail"):
            cells = [c for c in row if c not in (None, "")]
            if len(cells) > 3 and isinstance(cells[0], str) and len(cells[0]) == 9 and cells[0].isdigit():
                rates[cells[0]].append(Decimal(str(cells[3])))
        for city, bills in LEVIES.items():
            for who, codes in {**bills, **(FROM_2025.get(city, {}) if year == "2025" else {})}.items():
                for code in codes:
                    # A levy that has ended is missing from the file. Only the library's bond has.
                    check(f"{year} {code}", len(rates[code]), 0 if (year, code) == ("2025", "170500041") else 1)
                found[city, who, year] = sum((rates[code][0] for code in codes if rates[code]), Decimal(0))
    for key, printed in PRINTED.items():
        if abs(found[key] - Decimal(printed)) > Decimal("0.00002"):
            raise ValueError(f"{key}: {found[key]} is not the printed {printed}")
    rows = [dict(government_id=city, measure_id="city_service_tax_rate", category=who, period_type="tax_year", period=year, value=value, status="final", data_through="")
            for (city, who, year), value in found.items()]
    measures = [dict(
        id="city_service_tax_rate", source_id=SID, label="Property tax rate for city, fire, library and pool services", unit="usd_per_1000_av", basis="levy",
        definition="Dollars per $1,000 of assessed value, regular and voted levies together, in most of the city. A few areas have different districts. "
                   "Leaves out schools, the state, the county, hospitals, ports, transit, the King County ambulance levy and flat charges such as Puget Sound Fire's benefit charge. "
                   "Voted levies apply to a slightly smaller tax base.")]
    source = dict(
        id=SID, title="Property tax rates for city services", publisher="Washington State Department of Revenue", url=PAGE, files=FILES, coverage=COVERAGE,
        retrieved_at=date.today().isoformat(), data_through="2025", update_cadence="Yearly",
        covers="What the city and the fire, library and pool districts charge in Spokane, Spokane Valley, Tukwila and Burien, tax years 2024 and 2025.",
        leaves_out="Every other city. Charges that are not based on property value.")
    folder = contract.write_source(source, measures, rows, [], [])
    check("contract", contract.problems([contract.read_source(folder), contract.read_source(HERE.parent / "ofm_population")]), [])
    for key, value in sorted(found.items()):
        print(*key, value)


if __name__ == "__main__":
    main()
