"""Synthetic data only. Import the real schema without running the build."""
import json
import sqlite3
import sys
from datetime import date as calendar
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine import councils, sets
from engine.build import SCHEMA
from engine.privacy import LABEL

# The real list of council systems grows all the time, and each new council would change what the tests are handed. This one has two that no program may read.
# A test that needs a council to confirm puts it in itself. Both modules read the list, so both get it.
councils.SYSTEMS = sets.SYSTEMS = Path(__file__).with_name("systems.tsv")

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
    ("wa/spokane", "Spokane", "city", "Spokane", ""),
    ("wa/spokane-county", "Spokane County", "county", "Spokane", ""),
    ("wa/king-county", "King County", "county", "King", ""),
    ("wa/seattle", "Seattle", "city", "King", "Runs an electric utility."),
    ("wa/tacoma", "Tacoma", "city", "Pierce", "Runs an electric utility."),
    ("wa/bellevue", "Bellevue", "city", "King", ""),
    ("wa/walla-walla", "Walla Walla", "city", "Walla Walla", ""),
    ("wa/schools/spokane", "Spokane Public Schools", "school", "Spokane", ""),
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
    db.execute("INSERT INTO figures VALUES (?,?,?,?,?,?,?,?)", row)


# A state's tax rules, and the sales tax of its cities. The dates are far away, so the tests hold in any year. The rates are this quarter's,
# because an older list only says what a rate was.
QUARTER = f"{calendar.today().year}-Q{(calendar.today().month + 2) // 3}"
db.execute("""INSERT INTO sources VALUES ('wa/taxes-rules','Tax rules','Test department','https://example.org/rules','2026-07-01','','Rules',
    'Your own bill. This isn''t tax advice. Your county assessor takes the forms.','')""")
db.execute("INSERT INTO sources VALUES ('wa/taxes-sales-rates','Sales tax','Test department','https://example.org/sales','2026-07-01','','Rates','Parts','')")
for key, date, until, title, text, status in (
    ("value-taxed", "2020-01-01", "", "All of the value", "Your home is taxed on its full value.", "done"),
    ("yearly-rise", "2020-01-01", "", "No limit on one home", "No limit protects one home.", "done"),
    ("own-home", "2020-01-01", "", "No break for everybody", "There is no break just for living there.", "done"),
    ("over-65", "2020-01-01", "2020-12-31", "A break at 61", "At 61 with a low income, part of the tax comes off.", "done"),
    ("over-65-delay", "2020-01-01", "", "Putting it off", "At 60 you can put the tax off.", "done"),
    ("coming-over-65", "2099-01-01", "", "A higher limit", "From 2099 the income limit is higher.", "planned"),
    ("sales-tax", "2020-01-01", "", "6.5%, and more locally", "The state charges 6.5%, and cities add more.", "done")):
    db.execute("INSERT INTO entries VALUES('wa/taxes-rules',?,'wa','taxes',?,?,?,?,?,'https://example.org/law','law','Section 1')", (key, date, until, title, text, status))
for key in ("total", "total_all_county"):
    db.execute("INSERT INTO measures VALUES (?,?,'levy','percent','Test rate.','wa/taxes-sales-rates')", ("wa/taxes-sales-rates/" + key, "Sales tax in total"))
for gov, measure, category, period, rate in (("wa/spokane", "total", "", QUARTER, 9.1), ("wa/spokane", "total", "", "2099-Q1", 9.3), ("wa/king-county", "total_all_county", "", QUARTER, 10.2),
                                             ("wa/tacoma", "total", "In Pierce County", QUARTER, 10.3), ("wa/tacoma", "total", "In King County", QUARTER, 10.1),
                                             ("wa/spokane-county", "total", "In the transit area", QUARTER, 8.9), ("wa/spokane-county", "total", "In the transit area", "2099-Q1", 9.0),
                                             ("wa/spokane-county", "total", "Outside the transit area", QUARTER, 8.1)):
    db.execute("INSERT INTO figures VALUES (?,?,?,'quarter',?,?,'final','')", (gov, "wa/taxes-sales-rates/" + measure, category, period, rate))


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
        if year == "2023" or gov != "wa/walla-walla":
            add(gov, "population", i * (9000 if year == "2023" else 10000), year)
add("wa/spokane", "spending", 1, "FY2024", "fiscal_year")
add("wa/spokane", "spending", 500000, "2025", status="partial")
add("wa/tacoma", "spending", 600000, "2025", status="partial")
db.execute("UPDATE figures SET data_through='2025-05' WHERE government_id='wa/tacoma' AND period='2025'")
for year in range(1990, 2023):
    add("wa/bellevue", "income", 50000, str(year))
add("wa/spokane", "budget", 1450000)
db.executemany("INSERT INTO notes VALUES (?,?,?,?,?,?)", [
    ("wa/tacoma", "spending", "", "2023", "likely_error", "Test filing may include a misplaced decimal."),
    ("wa/tacoma", "spending", "", "2023", "context", "This value is shown as reported."),
    ("wa/tacoma", "spending", "", "2024", "series_break", "Reporting changed in 2024."),
])
add("wa/schools/spokane", "education", 30000000, "2023-24", "school_year")
add("wa/schools/spokane", "students", 2500, "2023-24", "school_year")
add("wa/schools/spokane", "education", 31000000, "2024-25", "school_year")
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
# A made-up council. It met last week and meets again in twelve days, whatever day the tests run.
from datetime import date, timedelta
day = lambda n: (date.today() + timedelta(days=n)).isoformat()
here, page = "wa/walla-walla", "https://example.org/council"
for record in ("officials", "meetings", "laws"):
    db.execute("INSERT INTO sources VALUES (?,?,?,?,?,'','','','')", (f"{here}/{record}", record, "City of Walla Walla", page, day(0)))
db.executemany("INSERT INTO entries VALUES (?,?,?,?,?,?,?,?,?,?,'','')", [
    (f"{here}/officials", "member-1", here, "officials", "2024-01-01", day(400), "Mayor", "Ona Reyes", "done", page),
    (f"{here}/officials", "member-2", here, "officials", "2024-01-01", day(400)[:7], "Council member", "Mara Quill", "done", page),
    (f"{here}/meetings", "meeting-1", here, "meetings", day(-7), "", "City Council", "6:30 pm, City Hall. The council voted 5 times. One vote was split.", "done", page + "/1"),
    (f"{here}/meetings", "meeting-2", here, "meetings", day(12), "", "City Council", "6:30 pm, City Hall. The agenda isn't out yet.", "planned", page + "/2"),
    (f"{here}/laws", "item-1", here, "laws", day(-7), "", "Repair the public pool", "Passed, 6 to 1. This vote is from the clerk's notes. The city's list of votes says it failed, 3 to 4. No: Mara Quill.", "done", page + "/pool")])
db.executemany("INSERT INTO votes VALUES (?,'item-1',?,'Council member',?,?,?)", [
    (f"{here}/laws", here, "1", "Ona Reyes", "yes"), (f"{here}/laws", here, "2", "Mara Quill", "no")])
# A made-up legislature that never changes: two House positions in each district, an empty seat, and one term that is over.
db.execute("INSERT INTO sources VALUES ('wa/officials-legislature','Who sits here','Legislature','https://example.org/roster','2026-12-24','','Members','','')")
for key, until, title, name in [
    ("upper-53003", "2099-01-03", "State Senator, District 3. Democrat. In the Senate since 2025.", "Ana Upper"),
    ("lower-53003-1", "2099-01-03", "State Representative, District 3, Position 1. Democrat.", "Bo Lower"),
    ("lower-53003-2", "2099-01-03", "State Representative, District 3, Position 2. Republican.", "Cy Lower"),
    ("upper-53006", "2099-01-03", "State Senator, District 6. Republican.", "Di Upper"),
    ("lower-53006-1", "2099-01-03", "State Representative, District 6, Position 1. Republican.", "Ed Lower"),
    ("lower-53006-2", "2099-01-03", "State Representative, District 6, Position 2. Empty since October 3, 2026.", "Vacant"),
    ("upper-53016", "2026-12-01", "State Senator, District 16. Republican.", "Old Upper"),
    ("lower-53016-1", "2099-01-03", "State Representative, District 16, Position 1. Republican.", "Flo Lower")]:
    db.execute("INSERT INTO entries VALUES ('wa/officials-legislature',?,'wa','officials',?,?,?,?,'done','https://example.org/member','roster','row')",
               (key, "2026-10-03" if name == "Vacant" else "2025-01-13", until, title, name))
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

import shutil
from engine import build, contradict
from engine.build import US_SCHEMA, directory, cards
us = path.parent / "us.db"
us.unlink(missing_ok=True)
db = sqlite3.connect(us)
db.executescript(US_SCHEMA)
db.execute("CREATE TABLE IF NOT EXISTS facts(place INTEGER PRIMARY KEY,json TEXT NOT NULL)")
places, ids = directory(db)
db.execute("INSERT INTO sources(pk,id,place,title,url,publisher) VALUES(1,'us/services',?,'Fixture','https://example.org','Test office')", (ids["us"],))
db.execute("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(1,'us/services/visits',1,'services','Visits','count','count')")
db.execute("INSERT INTO categories VALUES(1,'')")
db.execute("INSERT INTO periods VALUES(1,'fiscal_year','FY2024')")
db.execute("INSERT INTO periods VALUES(2,'fiscal_year','FY2023')")
db.execute("INSERT INTO editions VALUES(10,'final','2023-06-30','report')")
db.execute("INSERT INTO observations VALUES(?,1,1,2,5,10)", (ids["or/portland"],))
for place, value, status, through in [
    ("or/portland", 42, "final", "2024-06-30"),
    ("me/portland", 61, "final", "2024-12-31"),
    ("tx/marfa", 100, "estimated", "2024-12-31"),
]:
    edition = db.execute("INSERT INTO editions VALUES(NULL,?,?,'report')",(status,through)).lastrowid
    db.execute("INSERT INTO observations VALUES(?,1,1,1,?,?)", (ids[place], value, edition))
    db.execute("INSERT INTO coverage VALUES(?,'services',1,'none','FY2024','FY2024',1,'')", (ids[place],))

# Made-up numbers for real places, so that comparing has something to compare. Each city spends its own amount on police.
measures = [(2, "us/about-population/population", 3, "about", "Estimated population on July 1", "count", "people"),
            (3, "us/spending-governments/spending", 4, "spending", "Spending", "filed_actual", "usd"),
            (4, "us/services-schools/students", 5, "services", "Students enrolled", "count", "students"),
            (5, "us/spending-schools/current", 6, "spending", "Day-to-day spending per student", "filed_actual", "usd"),
            (6, "us/about-people-and-homes/median_rent", 7, "about", "Median monthly rent with utilities", "context", "usd"),
            (7, "us/results-crime/police_violent", 8, "results", "Violent crimes reported by local police", "count", "offenses"),
            (8, "us/spending-governments/estimated_share", 4, "spending", "Share Census estimated", "context", "percent"),
            (9, "us/services-schools/students_per_teacher", 5, "services", "Students for each teacher", "context", "ratio"),
            (10, "us/elections-run/registered", 9, "elections", "Registered voters", "count", "people"),
            (11, "us/elections-run/registered_active", 9, "elections", "Active registered voters", "count", "people"),
            (12, "us/results-drinking-water/health_violations", 13, "results", "Health violations in five years", "count", "count"),
            (13, "us/results-drinking-water/missed_tests", 13, "results", "Violations for missed or late tests in five years", "count", "count"),
            (14, "us/results-drinking-water/systems", 13, "results", "Community water systems", "count", "count"),
            (15, "us/results-drinking-water/systems_violating", 13, "results", "Water systems with a health violation in five years", "count", "count"),
            (16, "us/results-drinking-water/systems_unsure", 13, "results", "Water systems with no health violation that missed a test", "count", "count"),
            (17, "us/about-people-and-homes/property_tax", 7, "about", "Typical yearly property tax bill", "context", "usd"),
            (18, "us/about-people-and-homes/property_tax_limit", 7, "about", "Limit of the property tax bill", "context", "usd")]
for key, sid in [(13, "us/results-drinking-water"), (9, "us/elections-run"), (3, "us/about-population"), (4, "us/spending-governments"), (5, "us/services-schools"), (6, "us/spending-schools"),
                 (7, "us/about-people-and-homes"), (8, "us/results-crime")]:
    db.execute("INSERT INTO sources(pk,id,place,title,url,publisher) VALUES(?,?,?,'Fixture','https://example.org','Census Bureau')", (key, sid, ids["us"]))
db.executemany("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(?,?,?,?,?,?,?)", measures)
db.executemany("INSERT INTO categories VALUES(?,?)", [(2, "Police"), (3, "Electricity and gas"), (4, "Spending"), (5, "Parks and recreation"),
               (6, "Wake County Schools"), (7, "Buncombe County Schools"), (8, "Asheville City Schools"), (9, "At least")])
db.executemany("INSERT INTO periods VALUES(?,?,?)", [(3, "calendar_year", "2020"), (4, "calendar_year", "2022"), (5, "calendar_year", "2025"), (6, "fiscal_year", "FY2017"),
               (7, "fiscal_year", "FY2022"), (8, "school_year", "2015-16"), (9, "school_year", "2025-26"), (10, "school_year", "2023-24"), (11, "calendar_year", "2024"), (12, "month", "2026-09")])
db.executemany("INSERT INTO editions VALUES(?,?,?,'report')", [(50, "final", ""), (51, "final", "2022-06-30"), (52, "estimated", "2022-06-30")])
made = []
for p in places:
    n, pk = p.population or 0, ids[p.id]
    if not p.active or p.id in ("or/portland", "me/portland", "tx/marfa"):
        continue
    if p.kind in ("city", "town", "county", "state") and n:
        each = 100 + pk % 400
        made += [(pk, 2, 1, 3, round(n * (0.9 + pk % 21 / 100)), 50), (pk, 2, 1, 4, n, 50), (pk, 2, 1, 11, n, 50), (pk, 2, 1, 5, n, 50)]
        # A tenth of the cities leave policing to somebody else, and one in fifty is mostly filled in by the Census Bureau.
        # These two by name, because a new place in registry/ moves every number after it.
        police = 0 if pk % 10 == 0 and p.id != "ky/louisville" or p.id in ("ak/sitka", "ny/kings-county") else each * n
        power = 900 * n if p.id == "or/eugene" else 0
        if p.kind == "state":
            continue
        made += [(pk, 3, 2, 7, police, 52 if pk % 50 == 1 else 51), (pk, 3, 2, 6, police * 0.8, 51), (pk, 3, 5, 7, 50 * n, 51), (pk, 3, 1, 7, 1500 * n + police + power, 51)]
        made += [(pk, 3, 3, 7, power, 51)] if power else []
        made += [(pk, 8, 4, 7, 90 if pk % 50 == 1 else 0, 51)]
        made += [(pk, 6, 1, 11, 700 + pk % 900, 50)]
        if p.kind == "city":
            made += [(pk, 7, 1, 11, round(n * (1 + pk % 9) / 1000), 50)]
    if p.kind == "school" and n:
        size = n // 6
        made += [(pk, 4, 1, 9, size, 50), (pk, 4, 1, 8, round(size * (0.8 + pk % 41 / 100)), 50), (pk, 5, 1, 10, 9000 + pk % 9000, 50)]
# North Carolina's counties keep their schools under the system's own name, and Buncombe County has two.
for place, category, size in [("nc/wake-county", 6, 160000), ("nc/buncombe-county", 7, 21000), ("nc/buncombe-county", 8, 4000)]:
    made += [(ids[place], 4, category, 9, size, 50), (ids[place], 4, category, 8, size * 0.9, 50), (ids[place], 9, category, 9, 15.2, 50), (ids[place], 5, category, 10, 11000, 50)]
# A county that runs only a few schools itself: 150 students of its own among 61,464 people.
made += [(ids["al/autauga-county"], 4, 1, 9, 150, 50), (ids["al/autauga-county"], 4, 1, 8, 200, 50), (ids["al/autauga-county"], 9, 1, 9, 6.1, 50), (ids["al/autauga-county"], 5, 1, 10, 21769, 50)]
# A clean health record at a system that missed 27 tests, and a county where two systems broke a rule and five missed a test.
made += [(ids["id/grangeville"], 12, 1, 12, 0, 50), (ids["id/grangeville"], 13, 1, 12, 27, 50)]
made += [(ids["id/ada-county"], key, 1, 12, n, 50) for key, n in [(14, 37), (15, 2), (16, 5)]]
# Only the EPA's map gives these two a system. Post Falls is large and mostly in its area, so the record says what the system did.
# Orofino's system has another name, and the EPA's list of cities served names it. The Navajo Nation has two systems.
db.executemany("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(?,?,13,'results',?,'count',?)", [
    (60, "us/results-drinking-water/may_serve", "People served by a system that may serve this place", "people"),
    (61, "us/results-drinking-water/may_serve_violations", "Health violations at a system that may serve this place", "count"),
    (62, "us/results-drinking-water/may_serve_open", "Health violations still open at a system that may serve this place", "count"),
    (63, "us/results-drinking-water/may_serve_missed", "Missed or late tests at a system that may serve this place", "count"),
    (64, "us/results-drinking-water/people_served", "People served by the water system", "people")])
db.executemany("INSERT INTO categories VALUES(?,?)", [(60, "Upper Valley Water District (ID9000001)"), (61, "Lower Valley Water (ID9000002)")])
made += [(ids["id/post-falls"], key, 60, 12, n, 50) for key, n in [(60, 61000), (61, 3), (62, 1), (63, 2)]]
made += [(ids["id/kellogg"], 60, 61, 12, 4100, 50)]
made += [(ids["id/orofino"], 12, 1, 12, 1, 50), (ids["id/orofino"], 13, 1, 12, 0, 50), (ids["id/orofino"], 64, 1, 12, 3300, 50)]
made += [(ids["tribes/navajo-nation"], key, 1, 12, n, 50) for key, n in [(14, 2), (15, 1), (16, 1)]]
db.execute("INSERT INTO notes VALUES(?,64,'','2026-09','context','Its name doesn''t say so, but EPA lists this place among those the system serves.')", (ids["id/orofino"],))
# Homeowners' bills. The survey stops counting at $10,000, so one county has no number and still comes first.
for p in places:
    if p.active and p.kind == "county" and p.state == "mi":
        made += [(ids[p.id], 18, 9, 11, 10000, 50) if p.id == "mi/oakland-county" else (ids[p.id], 17, 1, 11, 1500 + ids[p.id] % 3000, 50)]
# Stacy, Minnesota took in land in 2023, and its residents of 2022 are counted inside its borders of today.
db.execute("INSERT INTO notes VALUES(?,2,'','2022','restated','The list of 2022 had 1,703 people here.')", (ids["mn/stacy"],))
# The police of these two serve other people than the city's, and the FBI counts them only for Anna.
for place, note in [("tx/anna", "The FBI puts 23,541 people in this department's area. Anna has 31,986."),
                    ("la/terrebonne", "This is the Houma police department. The parish sheriff reports separately.")]:
    db.executemany("INSERT INTO notes VALUES(?,7,'',?,'context',?)", [(ids[place], year, note) for year in ("2024", "2025")])
    made += [(ids[place], 7, 1, 5, 200, 50)]
# Murders have a count of their own, and Brooklyn has people of its own and a city that runs it.
db.execute("INSERT INTO categories VALUES(30,'Murder')")
made += [(ids["id/grangeville"], 7, 30, 11, 2, 50)]
made += [(ids["ca/orange-county"], 10, 1, 11, 2190802, 50), (ids["ca/orange-county"], 11, 1, 11, 1902064, 50)]
# A year of police pay in Louisville comes to more than its police spending. In Lexington it fits.
db.execute("INSERT INTO sources(pk,id,place,title,url,publisher) VALUES(19,'us/services-government-jobs',?,'Fixture','https://example.org','Census Bureau')", (ids["us"],))
db.executemany("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(?,?,19,'services',?,'count',?)",
               [(30, "us/services-government-jobs/payroll", "March payroll", "usd"), (31, "us/services-government-jobs/employees", "Employees", "people"),
                (32, "us/services-government-jobs/full_time", "Full-time", "people"), (33, "us/services-government-jobs/fte", "Full-time jobs", "fte")])
db.execute("INSERT INTO periods VALUES(30,'month','2022-03')")
db.execute("INSERT INTO periods VALUES(31,'month','2025-03')")
spent = {row[0]: row[4] for row in made if row[1:4] == (3, 2, 7)}
made += [(ids[place], 30, 2, 30, round(spent[ids[place]] / months), 50) for place, months in (("ky/louisville", 8), ("ky/lexington", 20))]
# One person is Marfa's police, so the database has no pay for it, and none for its parks, because the rest would tell. Anna's is
# from before the rule (src/alone.ts).
db.execute("INSERT INTO categories VALUES(31,'Parks and libraries')")
made += [(ids["tx/marfa"], 31, 1, 30, 14, 50), (ids["tx/marfa"], 30, 1, 30, 41300, 50), (ids["tx/marfa"], 31, 2, 30, 1, 50), (ids["tx/marfa"], 31, 31, 30, 3, 50),
         (ids["tx/anna"], 31, 1, 30, 1, 50), (ids["tx/anna"], 30, 1, 30, 4321, 50), (ids["tx/anna"], 31, 2, 30, 1, 50), (ids["tx/anna"], 30, 2, 30, 4321, 50),
         (ids["tx/anna"], 31, 2, 31, 3, 50), (ids["tx/anna"], 30, 2, 31, 12700, 50)]
# Owensboro paid more in interest than it still owed. Portland's schools in Oregon did, in the real file. In Bowling Green it fits.
db.execute("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(40,'us/spending-governments/debt',4,'taxes','Debt at year end','filed_actual','usd')")
db.execute("INSERT INTO categories VALUES(40,'Interest on debt')")
made += [(ids["ky/owensboro"], 40, 1, 7, 2_000_000, 51), (ids["ky/owensboro"], 3, 40, 7, 3_000_000, 51),
         (ids["ky/bowling-green"], 40, 1, 7, 90_000_000, 51), (ids["ky/bowling-green"], 3, 40, 7, 3_000_000, 51)]
# The file of 2022 has only part of what Boone, North Carolina spent, and Hereford, Texas has its debt from the state's own list.
db.execute("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(41,'us/spending-governments/not_whole',4,'spending','Spending in a year that doesn''t look whole','filed_actual','usd')")
db.execute("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(42,'us/spending-governments/revenue',4,'taxes','Money in','filed_actual','usd')")
db.executemany("INSERT INTO categories VALUES(?,?)", [(41, "Spent, probably only a part"), (42, "Taken in"), (43, "Property tax"), (44, "Fire")])
made = [row for row in made if not (row[0] == ids["nc/boone"] and row[1] in (3, 8) and row[3] == 7)]
db.execute("INSERT INTO editions VALUES(53,'final','2017-06-30','report')")
made += [(ids["nc/boone"], 41, 41, 7, 5_832_000, 51), (ids["nc/boone"], 41, 42, 7, 7_888_000, 51), (ids["nc/boone"], 3, 1, 6, 24_552_000, 53)]
made += [(ids["tx/hereford"], 40, 1, 7, 923_000_000, 51), (ids["tx/hereford"], 42, 1, 7, 30_000_000, 51), (ids["tx/hereford"], 42, 43, 7, 2_600_000, 51), (ids["tx/hereford"], 3, 44, 7, 1_400_000, 51)]
# Brunswick, Maine has more people on its voter list than residents, and Topsham doesn't.
made += [(ids["me/brunswick-town"], 10, 1, 11, 23376, 50), (ids["me/brunswick-town"], 11, 1, 11, 18807, 50), (ids["me/topsham-town"], 10, 1, 11, 7000, 50)]
db.executemany("INSERT INTO observations VALUES(?,?,?,?,?,?)", made)
for category in ("", "Police"):
    db.execute("INSERT INTO notes VALUES(?,3,?,'FY2022','series_break','From 2022 the Census Bureau counts payments into its own pension fund as spending.')", (ids["us"], category))
db.execute("INSERT INTO notes VALUES(?,3,'','FY2022','partial','Only about the total for the country.')", (ids["us"],))
db.execute("INSERT INTO notes VALUES(?,3,'','FY2022','likely_error','Probably too high. The city''s own audit says less.')", (ids["wi/appleton"],))
# This country is made up and small. Saying so here lets the loader take one row where a real build needs
# thousands (src/needs.ts), and keeps the publisher from ever publishing it.
db.execute("CREATE TABLE test_country(why TEXT)")
db.execute("INSERT INTO test_country VALUES('Made by mcp/test/fixture.py. Never published.')")
# The server needs notes of these two kinds to be there at all (src/needs.ts). A year that no test asks about.
db.execute("INSERT INTO notes VALUES(?,3,'','FY1999','jumps','The total of this year is far from the years beside it.')", (ids["nd/fargo"],))
db.execute("INSERT INTO notes VALUES(?,3,'Police','FY1999','contradicts','The city''s own report has another number.')", (ids["nd/fargo"],))
# Tulsa's number is a mistake in the source, so nobody is set beside it.
db.execute("INSERT INTO notes VALUES(?,3,'Police','FY2022','likely_error','A misplaced decimal.')", (ids["ok/tulsa"],))
contradict.write(db)
# The build marks a year whose file doesn't fit the one before. See `jumps` in engine/facts.py.
db.execute("INSERT INTO notes VALUES(?,3,'','FY2022','jumps','The two files don''t fit together here.')", (ids["ks/topeka"],))
db.execute("CREATE INDEX ranking ON observations(measure,period,category,value,place)")
for key, day, status in [("a", "2024-06-02", "done"), ("b", "2024-06-03", "cancelled")]:
    db.execute("INSERT INTO entries VALUES(1,?,?,'meetings',?,'','Budget hearing','<b>Notice</b>',?,'https://example.org','agenda','page 1')",
               (key, ids["tx/marfa"], day, status))
# A made-up Congress that never ends, so the tests don't depend on the day.
for key, sid in [(20, "us/officials-congress"), (21, "us/laws-congress"), (22, "us/officials-house-districts")]:
    db.execute("INSERT INTO sources(pk,id,place,title,url,publisher,retrieved) VALUES(?,?,?,'Fixture','https://example.org','Clerk','2026-12-24')", (key, sid, ids["us"]))
db.execute("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(20,'us/officials-house-districts/land',22,'officials','Square meters of land','count','count')")
db.executemany("INSERT INTO categories VALUES(?,?)", [(20, "Congressional District 13"), (21, "Congressional District 15")])
db.execute("INSERT INTO periods VALUES(20,'biennium','2025-27')")
db.execute("INSERT INTO editions VALUES(60,'final','2099-01-03','places-119')")
db.executemany("INSERT INTO observations VALUES(?,20,?,20,?,60)", [(ids["il/medora"], 20, 980516), (ids["il/medora"], 21, 3953)])
db.execute("INSERT INTO coverage VALUES(?,'officials',22,'none','2025-27','2025-27',1,'')", (ids["il/medora"],))
# State legislative districts. Spokane is split, and Walla Walla has one. In Bellevue people still sit for the older lines.
db.execute("INSERT INTO sources(pk,id,place,title,url,publisher,retrieved) VALUES(23,'us/officials-legislative-districts',?,'Fixture','https://example.org','Census','2026-12-24')", (ids["us"],))
db.executemany("INSERT INTO measures(pk,id,source,record,label,basis,unit) VALUES(?,?,23,'officials','Square meters of land','count','count')",
               [(23, "us/officials-legislative-districts/upper"), (24, "us/officials-legislative-districts/lower")])
db.executemany("INSERT INTO categories VALUES(?,?)", [(23, "53003"), (24, "53006"), (25, "53016")])
old, new = (db.execute("SELECT pk FROM periods WHERE period_type='calendar_year' AND period=?", (year,)).fetchone() or
            (db.execute("INSERT INTO periods VALUES(NULL,'calendar_year',?)", (year,)).lastrowid,) for year in ("2024", "2026"))
db.executemany("INSERT INTO editions VALUES(?,'final',?,'places')", [(63, ""), (64, "2099-01-01")])
for place, category, period, land, edition in [
        ("wa/spokane", 23, old, 900, 63), ("wa/spokane", 24, old, 100, 63), ("wa/walla-walla", 25, old, 10, 63), ("wa/bellevue", 23, old, 7, 64), ("wa/bellevue", 24, new, 7, 63)]:
    db.executemany("INSERT INTO observations VALUES(?,?,?,?,?,?)", [(ids[place], measure, category, *period, land, edition) for measure in (23, 24)])
members = [("house-il-13", "Nikki Budzinski", "B001315", 13, "no"), ("house-il-15", "Mary E. Miller", "M001211", 15, "yes")]
for seat, name, number, district, vote in members:
    db.execute("INSERT INTO entries VALUES(20,?,?,'officials','2025-01-03','2099-01-03','U.S. Representative',?,'done','https://example.org','house',?)", (seat, ids["il"], name, number))
    db.execute("INSERT INTO votes VALUES(21,'house-2025-190',?,?)", (vote, number))
    db.execute("INSERT INTO members VALUES(21,?,'2025-27',?,?,?)", (number, name, ids["il"], f"Congressional District {district}"))
for key, day, title, text, url in [
    ("119-21", "2025-07-04", "Became law: H.R. 1, One Big Beautiful Bill Act", "Signed by the President on July 4, 2025.", "https://www.congress.gov/1"),
    ("house-2025-190", "2025-07-03", "House: Accept the Senate's changes to H.R. 1, One Big Beautiful Bill Act", "Passed, 218 yes to 214 no.", "https://clerk.house.gov/Votes/2025190")]:
    db.execute("INSERT INTO entries VALUES(21,?,?,'laws',?,'',?,?,'done',?,'x','x')", (key, ids["us"], day, title, text, url))
db.execute("INSERT INTO facts VALUES(?,?)", (ids["il/medora"], json.dumps([dict(id="congress", record="officials", topic="congress", question="Who represents it in Congress?",
    say="Medora is in the 13th (Nikki Budzinski).", short="13th", label="", source="us/officials-house-districts", by="Clerk", url="https://example.org", through="2099-01-03")])))
db.execute("INSERT INTO facts VALUES(?,?)", (ids["or/bend"], json.dumps([
    dict(id="opening", rule="people", record="about", question="What stands out about Bend?", say="Bend has 9% more people than in 2020.", beside="Among 40 cities of similar size, the middle one grew 2%.",
         short="9% more", label="people than in 2020", source="us/about-population", by="Census Bureau", url="https://example.org", through="2025-07-01", unknown="What the change means for its budget.", add="budget"),
    dict(id="police", record="spending", question="What does it spend on police?", say="Bend spent $300 on police for each resident.", short="$300", label="for each resident", source="us/spending-governments",
         by="Census Bureau", url="https://example.org", through="2022-06-30")])))
db.execute("INSERT INTO facts VALUES(?,?)", (ids["tx/marfa"], json.dumps([dict(
    id="visits", record="services", question="How many visits were reported?", say="The test office estimated 100 visits in 2024.",
    through="2024-12-31", short="100", label="visits in 2024", source="us/services", by="Test office", url="https://example.org"
)])))
db.execute("INSERT INTO facts VALUES(?,?)", (ids["tx/hereford"], json.dumps([dict(id="debt", record="taxes", question="What does the city owe?",
    say="Hereford owed $2.8 million in bonds and similar long-term debt at the end of August 2025, or $188 for each resident, by the state's own count.", short="$2.8 million",
    label="owed at the end of August 2025", source="tx/taxes-debt", by="Texas Bond Review Board", url="https://example.org", through="2025-08-31")])))
db.execute("INSERT INTO facts VALUES(?,?)", (ids["ny/kings-county"], json.dumps([dict(
    id="run-by", record="about", question="Who runs things here?", say="New York City does, for all five of its counties.", through="2024-06-30", short="New York City",
    label="runs the government here", source="us/spending-governments", by="Census Bureau", url="https://example.org")])))
water = lambda n: dict(id="water", record="results", question="Did the drinking water meet health rules?", say=f"The EPA lists {n} health violations.", through="2026-09-30",
                       short=n, label="health violations", source="us/results-drinking-water", by="EPA", url="https://example.org")
crime = dict(id="crime", record="results", question="How much crime is reported?", say="Police reported 3 violent crimes.", through="2024-12-31", short="3", label="violent crimes",
             source="us/results-crime", by="FBI", url="https://example.org")
db.execute("INSERT INTO facts VALUES(?,?)", (ids["id/grangeville"], json.dumps([crime, water("no")])))
# The engine names Louisville's largest part although police is in doubt there. For Owensboro it names none.
db.execute("INSERT INTO facts VALUES(?,?)", (ids["ky/louisville"], json.dumps([dict(id="biggest", record="spending", question="Where did the most money go?", say="Most went to roads.",
    through="2022-06-30", short="40%", label="of spending went to roads", source="us/spending-governments", by="Census Bureau", url="https://example.org")])))
# One lit square outside Washington, so there is something to read again.
db.execute("INSERT INTO sources(pk,id,place,title,url,publisher) VALUES(2,'id/boise/budget',?,'Boise’s budget','https://example.org/budget','City')", (ids["id/boise"],))
db.execute("INSERT INTO coverage VALUES(?,'budget',2,'loaded','FY2027','FY2027',0,'')", (ids["id/boise"],))
db.executemany("INSERT INTO cards VALUES (?,?)", cards(db, places, {}))
build.BUILD = path.parent / "assets"
shutil.copytree("placeholder", build.BUILD, dirs_exist_ok=True)
build.write_cards(db)
# The template for everybody who decides at an address, and the school districts that a link may name.
(build.BUILD / "_who.html").write_text('<!doctype html><title>x</title><meta name="description" content="x"><div data-place="top"></div><div data-place="list"></div><div data-place="foot"></div>')
(build.BUILD / "near").mkdir(exist_ok=True)
(build.BUILD / "near/schools-oh.json").write_text(json.dumps({"columbus": ["columbus-city", "worthington-city"], "toledo": ["toledo-city"]}))
# Two districts over the same homes, and a city where some homes are in one and others in two.
(build.BUILD / "near/schools-il.json").write_text(json.dumps({"mendota": ["mendota", "mendota-township"]}))
(build.BUILD / "near/schools-az.json").write_text(json.dumps({"tempe": ["tempe-union", "tempe", "kyrene", "mesa", "scottsdale"]}))
# Two of the Worker's own files, which nobody may fetch, and one of the explorer's and one behind the lights, which every browser does.
for name in ("zz/00.json", "scenes/zz/00.json", "explore/zz.json", "scenes/numbers/zz.json"):
    (build.BUILD / "homes" / name).parent.mkdir(parents=True, exist_ok=True)
    (build.BUILD / "homes" / name).write_text('{"v": "test"}')
db.commit()
db.close()

from engine import wanted

wanted.write(path.parent)
# One answer about the country, replayed like the real ones, with its line about each place.
country = path.parent / "answers/us/is-my-town-shrinking.json"
country.parent.mkdir(parents=True, exist_ok=True)
lines = {"or/bend": "Bend had **9%** more people in July 2025 than in 2020."}
country.write_text(json.dumps(dict(
    slug="us/is-my-town-shrinking", question="Is my town growing or shrinking?", answer="{all} people lived in Bend.",
    figures=dict(all=dict(value=dict((p.id, p.population) for p in places)["or/bend"], display="Many", unit="count", period="July 2025", source_id="us/about-population",
        sql="SELECT value FROM f WHERE id = ? AND measure = 'about-population/population' AND period = '2025'", params=["or/bend"])),
    body=[dict(text="Made up. " * 60) for _ in range(60)], charts={}, leaves_out=["Why people moved."], outside=[], not_found=["Who left."],
    places=dict(town=dict(id="us/is-my-town-shrinking", kinds=["city"], held=dict([("or", ["or/adair-village", "or/coos-county"])]), states=dict([("or", dict(name="Oregon", say="In Oregon, **40%** got smaller."))]))))))
for part, rows in enumerate([[dict(id=k, say=v) for k, v in lines.items()], []]):
    line = path.parent / f"assets/data/your-place/us/is-my-town-shrinking/or-{part}.json"
    line.parent.mkdir(parents=True, exist_ok=True)
    line.write_text(json.dumps(dict(rows=rows)))
import os, subprocess
subprocess.run(["node", "scripts/national.mjs"], check=True, env=dict(os.environ, MCP_BUILD=".local"))
