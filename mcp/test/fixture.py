"""Synthetic data only. Import the real schema without running the build."""
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
from build import SCHEMA
from contract import FIGURE_FIELDS, check_figure
from privacy import LABEL

path = Path(".local/fixture.db")
path.parent.mkdir(exist_ok=True)
path.unlink(missing_ok=True)
db = sqlite3.connect(path)
db.executescript(SCHEMA)
db.execute("""INSERT INTO sources VALUES ('fixture','Synthetic public accounts','Test office',
    'https://example.org/fixture','2026-07-01','2026-06','Synthetic figures',
    'Excludes federal spending. Test data only.','Annual')""")
govs = [
    ("wa", "Washington State", "state", "", ""),
    ("city:spokane", "Spokane", "city", "Spokane", ""),
    ("county:spokane", "Spokane County", "county", "Spokane", ""),
    ("county:king", "King County", "county", "King", ""),
    ("city:seattle", "Seattle", "city", "King", "Runs an electric utility."),
    ("city:tacoma", "Tacoma", "city", "Pierce", "Runs an electric utility."),
    ("city:bellevue", "Bellevue", "city", "King", ""),
    ("city:walla-walla", "Walla Walla", "city", "Walla Walla", ""),
    ("school:32081", "Spokane Public Schools", "school", "Spokane", ""),
]
db.executemany("INSERT INTO governments VALUES (?,?,?,?,?)", govs)
measures = [
    ("spending", "Total spending", "filed_actual", "usd"),
    ("capital", "Capital spending", "filed_actual", "usd"),
    ("income", "Revenue", "filed_actual", "usd"),
    ("population", "Resident population", "count", "people"),
    ("levy", "Property tax levy", "levy", "usd"),
    ("budget", "Operating budget", "enacted_budget", "usd"),
    ("outlook", "Revenue forecast", "forecast", "usd"),
    ("students", "Student enrollment", "count", "students"),
    ("education", "School expenditures", "filed_actual", "usd"),
    ("state_payments_vendor", "Named payments", "payment", "usd"),
]
for key, label, basis, unit in measures:
    db.execute("INSERT INTO measures VALUES (?,?,?,?,?,?)",
               (key, label, basis, unit, f"Test definition of {label}.", "fixture"))


def add(gov, measure, amount, period="2024", kind="calendar_year", category="", status="final"):
    row = (gov, measure, category, kind, period, amount, status, "2025-06" if status == "partial" else "")
    check_figure(dict(zip(FIGURE_FIELDS, row)))
    db.execute("INSERT INTO figures VALUES (?,?,?,?,?,?,?,?)", row)


for i, (gov, _, kind, *_) in enumerate(govs):
    if kind not in ("county", "city"):
        continue
    for year in ("2023", "2024"):
        add(gov, "spending", i * 1000000, year)
        add(gov, "capital", i * 50000, year)
        add(gov, "spending", i * 200000, year, category="Police" if kind == "city" else "Sheriff")
        add(gov, "spending", i * 150000, year, category="Fire protection")
        add(gov, "income", i * 900000, year)
        add(gov, "levy", i * 200000, year, "tax_year")
        if year == "2023" or gov != "city:walla-walla":
            add(gov, "population", i * (9000 if year == "2023" else 10000), year)
add("city:spokane", "spending", 1, "FY2024", "fiscal_year")
add("city:spokane", "spending", 500000, "2025", status="partial")
add("city:tacoma", "spending", 600000, "2025", status="partial")
db.execute("UPDATE figures SET data_through='2025-05' WHERE government_id='city:tacoma' AND period='2025'")
for year in range(1990, 2023):
    add("city:bellevue", "income", 50000, str(year))
add("city:spokane", "budget", 1450000)
db.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?)", [
    ("city:tacoma", "spending", "", "2023", "likely_error", "Test filing may include a misplaced decimal."),
    ("city:tacoma", "spending", "", "2023", "context", "This value is shown as reported."),
    ("city:tacoma", "spending", "", "2024", "series_break", "Reporting changed in 2024."),
])
add("school:32081", "education", 30000000, "2023-24", "school_year")
add("school:32081", "students", 2500, "2023-24", "school_year")
add("school:32081", "education", 31000000, "2024-25", "school_year")
add("wa", "budget", 80000000000, "2025-27", "biennium")
add("wa", "budget", 100000000, "2025-27", "biennium", "Washington State Patrol")
add("wa", "outlook", 78000000000, "2025-27", "biennium", status="provisional")
db.execute("INSERT INTO agencies VALUES (1,'405','Department of Transportation')")
db.execute("INSERT INTO payment_kinds VALUES (1,'Goods and services','Software')")
for n, name in enumerate(["Microsoft Corporation", "Acme Construction", "O'Brien, Inc."], 1):
    db.execute("INSERT INTO vendors VALUES (?,?,?)", (n, name, 1000 * n))
    db.execute("INSERT INTO payment_rows VALUES (2025,1,1,?,?,3)", (n, 1000 * n))
db.commit()
db.execute("INSERT INTO vendors VALUES (4,?,0)", (LABEL,))
db.execute("INSERT INTO payment_rows VALUES (2025,1,1,4,0,2)")
add("wa","state_payments_vendor",9,"FY2025","fiscal_year",LABEL)
db.execute("INSERT INTO notes VALUES ('wa','state_payments_vendor',?,'FY2025','context',?)", (LABEL,LABEL))
db.commit()
db.close()
folder = path.parent / "answers"
folder.mkdir(exist_ok=True)
(folder / "state-shortfall.json").write_text(json.dumps(dict(
    slug="state-shortfall", question="How big is the state budget shortfall?", answer="The gap is {gap}.",
    figures=dict(gap=dict(value=2000000000,display="$2 billion",unit="usd",period="2025 to 2027",
        source_id="fixture",sql="""SELECT (SELECT value FROM figures WHERE measure_id=? AND period=? AND category='')
            - (SELECT value FROM figures WHERE measure_id='outlook' AND period='2025-27')""",
        params=["budget","2025-27"])),
    body=[dict(text="The forecast leaves {gap} uncovered.")],leaves_out=["Reserves."],
    outside=[dict(title="Test",claim="Test",url="https://example.org/fixture")]
)))
