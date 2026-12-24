"""What cities' own reports, contracts and budgets say about their traffic cameras.

Cities report on their cameras in their own way, so there is no single file. Each line in FACTS is one number, the document
it comes from, and the words that must still be printed there. The run stops when a document no longer says it. Bothell prints
where drivers live only inside a picture, so its whole file has to stay the same.
"""
import hashlib
import html
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from contract import write_source

SID = HERE.name
WTSC = "https://wtsc.wa.gov/wp-content/uploads/dlm_uploads/"
DOCS = {
    "law": "https://app.leg.wa.gov/RCW/default.aspx?cite=46.63.220",
    "mukilteo": "https://mukilteowa.gov/DocumentCenter/View/13303/Automatic-Traffic-Camera-2025-Report-PDF",
    "mukilteo_contract": "https://mukilteowa.gov/DocumentCenter/View/13312/NovoaGlobal-Contract-PDF",
    "bellevue_contract": "https://bellevuewa.gov/sites/default/files/media/pdf_document/2026/executed-contract-verra-mobility-2026.pdf",
    "lynnwood": "https://d3n9y02raazwpg.cloudfront.net/lynnwoodwa/658c47e7-c5cb-11f0-a7da-005056a89546-e572619a-f03a-4693-9647-a53ccea2fa71-1792784607.pdf",
    "lake_forest_park": "https://cityoflfp.gov/433/Photo-Enforcement-Program",
    "park_budget": "https://mrsc.org/getmedia/ae948d0b-14c1-4d79-8a4b-2081e73cd562/l35bb2025-2026.pdf",
    "pasco": "https://www.pasco-wa.gov/DocumentCenter/View/71417",
    "auburn": "https://www.auburnwa.gov/UserFiles/Servers/Server_11470554/File/City%20Hall/Public%20Works/Transportation/Photo%20Enforcement/Auburn%202025%20Photo%20Enforcement%20Report%20-%20UPDATE.pdf",
    "seattle": "https://www.seattle.gov/documents/Departments/SDOT/VisionZero/ATSC/2024_2025_ATSC_Annual_Report.pdf",
    "seattle_review": "https://www.seattle.gov/documents/departments/sdot/visionzero/sdot-vision-zero-toptobottomreview-fullreport.pdf",
    "edgewood": "https://www.cityofedgewood.org/DocumentCenter/View/3476/2025-Annual-Report-email",
    "bothell": "https://www.bothellwa.gov/DocumentCenter/View/23250",
    "shoreline": "https://shoreline.granicus.com/MetaViewer.php?view_id=4&event_id=2347&meta_id=177536",
    "kenmore": WTSC + "2026/03/CMT_SDiD-Analysis-of-New-School-Zone-Speeding-Enforcement-Camera-Hours-in-Kenmore-WA.pdf",
    "edgewood_page": "https://www.cityofedgewood.org/273/School-Zone-Photo-Enforcement",
    "red_light_test": "https://www.seattle.gov/documents/Departments/Police/Publications/Red_Light_Study_07.pdf",
    "survey_2020": WTSC + "2020/11/Automated-Traffic-Enforcement-Systems-CJATSC-1.pdf",
    "work_zones": "https://wsp.wa.gov/wp-content/uploads/2026/12/WSP_Work-Zone-Speed-Safety-Camera-Program_2026.pdf",
}
SAME = {"bothell": "896751cc4d353cb77b1df75a96665722ec28d8c8306efe3553a8447c2f470e50"}
MEASURES = {
    "camera_fine_cap": ("The most a camera ticket can cost", "usd", "context", "The highest fine state law allows. It can double in a school zone or a crash prevention zone. Late fees are extra. The limit rises with inflation starting in 2029."),
    "camera_sign_days": ("Days a warning sign must be up before a camera starts", "index", "context", "The fewest days state law allows."),
    "camera_fee_month": ("What a city pays its camera company each month for one camera", "usd", "context", "List prices for a fixed speed camera in three cities' contracts or council papers. In Mukilteo and Bellevue the price goes up with the number of tickets. Mukilteo pays 25% less for school zone cameras."),
    "camera_fee_ticket": ("What a city pays its camera company for each extra ticket", "usd", "context", "Paid only for tickets above a number that starts over each month for each camera."),
    "camera_fee_year": ("What a city pays its camera company in a year", "usd", "context", "A flat price for every camera site together, as the city states it."),
    "camera_cost_share": ("Share of camera money used to run the cameras", "percent", "context", "As each city reports it. Cities do not all count the same costs."),
    "camera_tickets_local_share": ("Share of camera tickets that went to local cars", "percent", "context", "Mukilteo counts cars registered in the city. Bothell counts mailing addresses, which take in some homes outside the city."),
    "camera_one_ticket_share": ("Share of ticketed drivers who got only one", "percent", "context", "Seattle: no later ticket at any other camera in its system, or at the same location, as of its 2023 review. Edgewood: one ticket from 2022 to 2025."),
    "camera_budget": ("Camera fines a city plans to collect in two years", "usd", "enacted_budget", "From an adopted two-year budget. The new cameras' money can only be used for safer streets."),
    "camera_budget_later": ("Camera fines a city expects in later budgets", "usd", "forecast", "From the six-year forecast in the same budget."),
    "camera_zone_tickets": ("Tickets at one city's school zone cameras", "offenses", "count", "Lynnwood's cameras on 44th Avenue West, from a table by the City of Shoreline."),
    "camera_speeding_drop": ("Fall in driving over 30 mph after cameras began to run day and night", "percent", "context", "Near Kenmore Elementary School, where the limit is 30 mph outside school hours. From phone data, compared with similar roads."),
    "red_light_test": ("Seattle's first year of red-light cameras, compared with the four years before", "offenses", "count", "Four intersections that got cameras in 2006, and four similar ones that did not. Before is the yearly average for the four years before. After is the 12 months to July 2007. The city said the match was not close enough for a true scientific test."),
    "camera_city_tickets": ("Tickets from one city's cameras, by its own count", "offenses", "count", "Edgewood's first year. A state survey for 2019 leaves the city out."),
    "cities_using_cameras": ("Cities using traffic cameras", "index", "context", "Cities that told the state they were using cameras in 2019."),
    "work_zone_tickets": ("Tickets from the state's highway work zone cameras", "offenses", "count", "Mailed from January through October 2026, by the size of the fine."),
}
NEXT = r"[\s\S]{0,400}?"
# One table: injury crashes at test and control intersections, then people hurt at each.
TEST = r"Pre RLC\s+17\s+10\s+26\s+17\s+Post RLC\s+13\s+14\s+18\s+29"
# Measure, place, category, year or two-year budget, value, document, and the words that have to be there.
FACTS = [
    ("camera_fine_cap", "wa", "", "2026", 145, "law", r"may not exceed \$145, as adjusted for inflation"),
    ("camera_fine_cap", "wa", "School zones", "2026", 290, "law", r"may be doubled for a school speed zone infraction"),
    ("camera_sign_days", "wa", "", "2026", 30, "law", r"placing signs at least 30 days prior to activation of the camera"),
    ("camera_fee_month", "city:mukilteo", "Under 400 tickets", "2025", 3_999, "mukilteo_contract", rf"fixed speed photo enforcement shall{NEXT}\$3,999\.00 per system per month, with less than 400 Infractions"),
    ("camera_fee_month", "city:mukilteo", "400 to 800 tickets", "2025", 4_900, "mukilteo_contract", r"\$4,900\.00 per system per month, with between 400 and 800 Infractions"),
    ("camera_fee_month", "city:mukilteo", "Over 800 tickets", "2025", 5_700, "mukilteo_contract", r"\$5,700\.00 per system per month, with more than 800 Infractions"),
    ("camera_fee_month", "city:bellevue", "Up to 500 tickets", "2026", 4_250, "bellevue_contract", r"Fixed SSC Unit\s+\$4,250/ month for up to 500 citations"),
    ("camera_fee_month", "city:bellevue", "501 to 1,000 tickets", "2026", 4_750, "bellevue_contract", r"Fixed SSC Unit\s+\$4,750/ month for 501 to 1,000 citations"),
    ("camera_fee_ticket", "city:bellevue", "Over 1,000 tickets in a month", "2026", 5, "bellevue_contract", r"Processing fee \$ 5 per citation issued above 1,000 citations per system per month"),
    ("camera_fee_month", "city:lynnwood", "", "2026", 4_150, "lynnwood", r"monthly cost of \$4,150 for each camera"),
    ("camera_fee_ticket", "city:lynnwood", "Over 800 tickets in a month", "2026", 8, "lynnwood", r"\$8\.00 fee for each citation that exceeds 800 citations for a given camera within a\s+month"),
    ("camera_fee_year", "city:lake-forest-park", "", "2025", 822_000, "lake_forest_park", r"pay Verra Mobility a flat rate per site that totals \$822,000 per year"),
    ("camera_cost_share", "city:pasco", "", "2025", 86, "pasco", r"86% of the revenue generated covered program costs"),
    ("camera_cost_share", "city:auburn", "", "2025", 49, "auburn", r"Approximately 49% of revenues received from fines"),
    ("camera_cost_share", "city:seattle", "", "2024", 48.7, "seattle", r"Total\s+48\.7%\s+36\.7%"),
    ("camera_cost_share", "city:seattle", "", "2025", 36.7, "seattle", r"Total\s+48\.7%\s+36\.7%"),
    ("camera_tickets_local_share", "city:mukilteo", "", "2025", 13, "mukilteo", r"13% of\s+infractions were issued to vehicles registered to Mukilteo"),
    ("camera_tickets_local_share", "city:bothell", "", "2025", 25.1, "bothell", r"Violator Residency By Year"),
    ("camera_one_ticket_share", "city:seattle", "", "2023", 80, "seattle_review", r"80% of those who receive a\s+ticket never receive another ticket at any other camera"),
    ("camera_one_ticket_share", "city:seattle", "Same location", "2023", 95, "seattle_review", r"95% of those who receive a ticket at a\s+specific location never receive a second ticket at the same location"),
    ("camera_one_ticket_share", "city:edgewood", "", "2025", 82.4, "edgewood", r"82\.4% of violators have received only one citation"),
    ("camera_budget", "city:lake-forest-park", "Two cameras that run day and night", "2025-26", 8_000_000, "park_budget", rf"TRAFFIC SAFETY FUND\s+Traffic Safety Camera Fines[^\n]*\$\s+8,000,000"),
    ("camera_budget", "city:lake-forest-park", "Red-light and school zone cameras", "2025-26", 4_381_800, "park_budget", r"Traffic Safety Camera Fines\s+T\s+\$\s+3,840,000[^\n]*\$\s+4,381,800"),
    ("camera_budget_later", "city:lake-forest-park", "Two cameras that run day and night", "2027-28", 8_000_000, "park_budget", r"Traffic Safety Camera Fines\s+\$\s+8,000,000\s+\$\s+8,000,000\s+\$\s+8,000,000\s+\$\s+8,000,000\s+0\.00%"),
    ("camera_budget_later", "city:lake-forest-park", "Two cameras that run day and night", "2029-30", 8_000_000, "park_budget", r"Traffic Safety Camera Fines\s+\$\s+8,000,000\s+\$\s+8,000,000\s+\$\s+8,000,000\s+\$\s+8,000,000\s+0\.00%"),
    ("camera_zone_tickets", "city:lynnwood", "", "2013", 2_749, "shoreline", rf"18200-18800 BLK 44th Ave W Ticket{NEXT}2013\s+2749\s"),
    ("camera_zone_tickets", "city:lynnwood", "", "2024", 3_456, "shoreline", rf"18200-18800 BLK 44th Ave W Ticket[\s\S]{{0,900}}?2024\s+3456\s"),
    ("camera_speeding_drop", "city:kenmore", "", "2024", 30, "kenmore", r"above 30 mph was reduced by 30%\s+near the schools and the amount above 35 mph by 40% to 50%"),
    ("cities_using_cameras", "wa", "", "2019", 19, "survey_2020", r"19 jurisdictions currently using\s+automated enforcement"),
    ("camera_city_tickets", "city:edgewood", "", "2019", 2_555, "edgewood_page", r"2019\s+Edgemont[\s\S]{0,400}?Total\s+2555"),
    ("red_light_test", "city:seattle", "People hurt, with cameras, before", "2007", 26, "red_light_test", TEST),
    ("red_light_test", "city:seattle", "People hurt, with cameras, after", "2007", 18, "red_light_test", TEST),
    ("red_light_test", "city:seattle", "People hurt, no cameras, before", "2007", 17, "red_light_test", TEST),
    ("red_light_test", "city:seattle", "People hurt, no cameras, after", "2007", 29, "red_light_test", TEST),
    ("red_light_test", "city:seattle", "Crashes, with cameras, before", "2007", 33.75, "red_light_test", r"average\s+total of 33\.75"),
    ("red_light_test", "city:seattle", "Crashes, with cameras, after", "2007", 34, "red_light_test", r"were a total of 34 crashes"),
    ("work_zone_tickets", "wa", "", "2026", 110_459, "work_zones", r"110,459 mailed infractions consisted of"),
    ("work_zone_tickets", "wa", "No fine", "2026", 52_140, "work_zones", r"52,140 - \$0 infractions"),
    ("work_zone_tickets", "wa", "$125", "2026", 52_276, "work_zones", r"52,276 - \$125 infractions"),
    ("work_zone_tickets", "wa", "$248", "2026", 6_043, "work_zones", r"6,043 - \$248 infractions"),
]


def check(actual, expected, label):
    if actual != expected:
        raise ValueError(f"{label}: {actual} vs {expected}")


def read(name):
    with urlopen(Request(DOCS[name], headers={"User-Agent": "civic-data-client/1.0"}), timeout=55) as response:
        raw = response.read()
    if name in SAME:
        check(hashlib.sha256(raw).hexdigest(), SAME[name], f"{name}: the file changed. Look at it again")
    if raw.startswith(b"%PDF"):
        return subprocess.run(["pdftotext", "-layout", "-", "-"], input=raw, capture_output=True, check=True).stdout.decode()
    return re.sub(r"[ \t\xa0]+", " ", html.unescape(re.sub(r"<[^>]+>", " ", raw.decode(errors="replace"))))


def main():
    # One document at a time from each site.
    sites = {}
    for name, url in DOCS.items():
        sites.setdefault(urlsplit(url).netloc, []).append(name)
    with ThreadPoolExecutor(max_workers=6) as pool:
        texts = {name: text for some in pool.map(lambda names: [(n, read(n)) for n in names], sites.values()) for name, text in some}
    lost = [f"{doc}: {place} {mid} {value}" for mid, place, _, _, value, doc, words in FACTS if not re.search(words, texts[doc])]
    check(lost, [], "documents that no longer say it")
    value = {(mid, place, category, period): v for mid, place, category, period, v, *_ in FACTS}
    zones = lambda name: value["work_zone_tickets", "wa", name, "2026"]
    check(zones("No fine") + zones("$125") + zones("$248"), zones(""), "work zone tickets")
    check(value["camera_fine_cap", "wa", "School zones", "2026"], 2 * value["camera_fine_cap", "wa", "", "2026"], "a doubled fine")
    figures = [dict(government_id=place, measure_id=mid, category=category, period_type="biennium" if "-" in period else "calendar_year", period=period, value=v,
                    status="partial" if mid == "work_zone_tickets" else "final", data_through="2026-10-31" if mid == "work_zone_tickets" else "") for mid, place, category, period, v, *_ in FACTS]
    write_source(
        dict(id=SID, title="City camera reports, contracts and budgets", publisher="Washington cities and state agencies", url="https://wtsc.wa.gov/safe-driving/patient-driving/ase/",
             retrieved_at=date.today().isoformat(), data_through="2026-10-31", update_cadence="Yearly for most city reports",
             covers="What ten cities say their cameras cost and bring in, what they pay the camera companies, who gets the tickets and how often, plus the state's limit on fines and its work zone cameras.",
             leaves_out="Cities whose reports we could not open or that do not say. Cities count these things in their own ways, so they are not a statewide total."),
        [dict(id=k, label=a, basis=b, unit=u, definition=d, source_id=SID) for k, (a, u, b, d) in MEASURES.items()], figures)
    print(len(figures), "figures from", len(DOCS), "documents")


if __name__ == "__main__":
    main()
