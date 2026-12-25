"""Make figures.csv from the California State Controller's own files. Which name is which place is in proof.json."""
import csv
import html
import io
import json
import re
import urllib.request
import zipfile

NAMES = {
    "Governmental Funds": "General services (Governmental Funds)",
    "Water Enterprise Fund": "Water (Water Enterprise Fund)",
    "Sewer Enterprise Fund": "Sewer (Sewer Enterprise Fund)",
    "Electric Enterprise Fund": "Electricity (Electric Enterprise Fund)",
    "Gas Enterprise Fund": "Gas (Gas Enterprise Fund)",
    "Solid Waste Enterprise Fund": "Garbage and recycling (Solid Waste Enterprise Fund)",
    "Hospital Enterprise Fund": "Hospitals and clinics (Hospital Enterprise Fund)",
    "Airport Enterprise Fund": "Airports (Airport Enterprise Fund)",
    "Harbor and Port Enterprise Fund": "Harbors and ports (Harbor and Port Enterprise Fund)",
    "Transit Enterprise Fund": "Buses and trains (Transit Enterprise Fund)",
    "Transportation": "Transportation programs (Transportation)",
    "Other Enterprise Fund": "Other services paid for by fees (Other Enterprise Fund)",
    "Internal Service Fund": "Services for its own departments (Internal Service Fund)",
    "Conduit Financing": "Borrowing on behalf of others (Conduit Financing)",
}


# How names were matched to places. The county is the same in every pair.
# 2,163 by script: the same words, once common short forms are written out.
# 297 by script: the same words, leaving out general ones such as public, rural, county, district, authority and service.
# 55 by hand, listed here with everything that differs. None of these rests on a rename or on two counties.
BY_HAND = {
    "ABAG Publicly Owned Energy Resources (ABAG Power)": "Pub, Res shortened",  # Abag Public Owned Energy Res (Abag Power), Alameda County
    "Bear Mountain Recreation and Park District": "Mt. shortened",  # Bear Mt. Recreation and Park District, Kern County
    "Belle Mill Cemetery District": "Mill, Mille",  # Belle Mille Cemetery District, Tehama County
    "Cal State L.A. Metrolink Station Authority": "L.A., La",  # Cal State La Metrolink Station Authority, Los Angeles County
    "California Enterprise Development Authority - CEDA": "own initials added",  # California Enterprise Development Authority, Sacramento County
    "Cemetery District No. 1": "county name added, same number",  # Kern County Cemetery District 1, Kern County
    "Cemetery District No. 2": "county name added, same number",  # Sierra County Cemetery District 2, Sierra County
    "Cemetery District No. 3": "county name added, same number",  # Sierra County Cemetery District 3, Sierra County
    "Cemetery District No. 5": "county name added, same number",  # Sierra Cemetery District 5, Sierra County
    "Citrus Pest Control District No. 2": "county name added, same number",  # Riverside County Citrus Pest Control District 2, Riverside County
    "City/County Association of Governments of San Mateo County": "Govts shortened",  # City/County Association of Govts of San Mateo County, San Mateo County
    "Coachella Valley Association of Governments": "Govts shortened",  # Coachella Valley Association of Govts, Riverside County
    "Colton/San Bernardino Regional Tertiary Treatment and Water Reclamation Authority": "Trtmnt, Rec shortened",  # Colton-San Bernardino Regional Tertiary Trtmnt & Water Recreation Authority, San Bernardino County
    "Dublin San Ramon Services District/East Bay Municipal Utility District Recycled Water Authority": "Serv, MUD shortened",  # Dublin San Ramon Serv District/East Bay MUD Recycled Water Authority, Alameda County
    "Eastside Water District": "Eastside, East Side",  # East Side Water District, Stanislaus County
    "Gasquet Community Services District": "Gasquet, Gasguet",  # Gasguet Community Services District, Del Norte County
    "HRC Community Services District": "HRC, H R C",  # H R C Community Services District, Del Norte County
    "Hot Spring Valley Irrigation District": "Spring, Springs; Irrigatn shortened",  # Hot Springs Valley Irrigatn District, Modoc County
    "Housing Authority Risk Retention Pool": "Authority, Authorities; Ret shortened",  # Housing Authorities Risk Ret Pool, Alameda County
    "Kaweah Delta Water Conservation District": "Kaweah, Keweah; Cons shortened",  # Keweah-Delta Water Cons District, Tulare County
    "Kings River East Groundwater Sustainability Agency": "Kings, King",  # King River East Groundwater Sustainability Agency, Tulare County
    "Kinneloa Irrigation District": "Kinneloa, Kinneola",  # Kinneola Irrigation District, Los Angeles County
    "L.A. Care Health Plan Joint Powers Authority": "L.A. shortened",  # Los Angeles Care Health Plan Joint Powers Authority, Los Angeles County
    "Lakeview Cemetery District": "Lakeview, Lake View",  # Lake View Cemetery District, Siskiyou County
    "Levee District No. 1 (Sutter)": "county name moved, same number",  # Sutter County Levee District 1, Sutter County
    "Levee District No. 2 (Glenn)": "county name moved, same number",  # Glenn County Levee District 2, Glenn County
    "Levee District No. 3 (Glenn)": "county name moved, same number",  # Glenn County Levee District 3, Glenn County
    "Levee District No. 9 (Sutter)": "county name moved, same number",  # Sutter County Levee District 9, Sutter County
    "Los Angeles Gateway Region Integrated Regional Water Management Authority": "La shortened",  # La Gateway Region Integrated Regional Water Management Authority, Los Angeles County
    "Los Angeles Regional Crime Laboratory Facility Authority": "La shortened",  # La Regional Crime Laboratory Facility Authority, Los Angeles County
    "M-S-R Public Power Agency": "M-S-R, Msr",  # Msr Public Power Agency, Stanislaus County
    "Marys Cemetery District": "Marys, Mary",  # Mary Cemetery District, Yolo County
    "McAllister Ranch Irrigation District": "McAllister, McCallister",  # McCallister Ranch Irrigation District, Kern County
    "Merced County Schools Insurance Group I": "Schools, School; I, 1",  # Merced County School Insurance Group 1, Merced County
    "Midpeninsula Regional Open Space District": "Midpeninsula, Mid-Peninsula",  # Mid-Peninsula Regional Open Space District, Santa Clara County
    "North West Kern Resource Conservation District": "North West, Northwest",  # Northwest Kern Resource Conservation District, Kern County
    "Redwood Valley - Calpella Fire District": "Val shortened",  # Redwood Val Calpella Fire District, Mendocino County
    "Resort Improvement District No. 1": "county name added, same number",  # Humboldt County Resort Improvement District 1, Humboldt County
    "San Dieguito River Valley Regional Open Space Park Joint Powers Authority": "Dieguito, Diequito; Jpa shortened",  # San Diequito River Valley Regional Open Space Park Jpa, San Diego County
    "San Joaquin County Resource Conservation District": "County, Country",  # San Joaquin Country Resource Conservation District, San Joaquin County
    "Sanger-Del Rey Cemetery District": "Rey, Ray",  # Sanger-Del Ray Cemetery District, Fresno County
    "Sanitary District No. 2 (Marin)": "county name moved, same number",  # Marin County Sanitary District 2, Marin County
    "Sanitary District No. 5 (Marin)": "county name moved, same number",  # Marin County Sanitary District 5, Marin County
    "Schell-Vista Fire Protection District": "Schell, Scheli",  # Scheli Vista Fire Protection District, Sonoma County
    "Self-Insurance Risk Management Authority II for Liability and Property Protection": "name cut off",  # Self-Insurance Risk Management Authority II for Liability and Pr, Los Angeles County
    "Sewerage Agency of Southern Marin": "Sewerage, Sewage; of",  # Sewage Agency Southern Marin, Marin County
    "South Fork Irrigation District": "South Fork, Southfork; Irrig shortened",  # Southfork Irrig District, Modoc County
    "Southeast Sacramento County Agricultural Water Authority": "Se shortened",  # Se Sacramento County Agricultural Water Authority, Sacramento County
    "Southern California Intergovernmental Training and Develop Center": "Ca shortened; Develop, Development",  # Southern Ca Intergovernmental Training-Development Center, San Diego County
    "Southern Delta Levee Protection and Channel Maintenance Authority": "last letter cut off",  # Southern Delta Levee Protection and Channel Maintenance Authorit, San Joaquin County
    "Southern Marin Emergency Medical-Paramedic System": "Medical, Medic",  # Southern Marin Emergency Medic Paramedic System, Marin County
    "Southern Peninsula Region Insurance Group": "Region, Regional",  # Southern Peninsula Regional Insurance Group, Santa Cruz County
    "West Cities Communications Center Joint Powers Authority (WESTCOMM)": "Comm, Ctr, Jpa shortened",  # West Cities Comm Ctr Jpa (Westcomm), Orange County
    "Western Municipal Water District": "Mun shortened; county name added",  # Western Mun Water District of Riverside, Riverside County
    "Yolo County Transportation District": "Transportation, Transporation",  # Yolo County Transporation District, Yolo County
}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "civic-data-client/1.0"}), timeout=180) as answer:
        return answer.read()


def june(book):
    """The districts whose fiscal year ends June 30, from the first sheet of the Controller's raw data."""
    with zipfile.ZipFile(io.BytesIO(book)) as z:
        plain = lambda s: html.unescape(re.sub("<[^>]+>", "", s))
        shared = [plain(m) for m in re.findall(r"(?s)<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode())]
        sheet = z.read("xl/worksheets/sheet1.xml").decode()
    found = set()
    for row in re.findall(r"(?s)<row .*?</row>", sheet):
        cells = {}
        for column, kind, inside in re.findall(r'(?s)<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', row):
            value = re.search(r"<v>(.*?)</v>", inside or "")
            if value:
                cells[column] = shared[int(value[1])] if 't="s"' in kind else value[1]
        if cells.get("H", "").zfill(4) == "0630":
            found.add(cells.get("A"))
    return found


def main():
    with open("proof.json", encoding="utf-8") as stream:
        proof = json.load(stream)
    urls = {d["id"]: d["url"] for d in proof["documents"]}
    places = proof["replay"][0]["places"]
    ends = {"2024": june(get(urls["raw-2024"])), "2025": june(get(urls["raw-2025"]))}
    rows = []
    for measure, name, year in (("spending", "entityname", "fiscalyear"), ("income", "entity_name", "fiscal_year")):
        for doc in (f"{measure}-totals", f"{measure}-by-fund"):
            for r in json.loads(get(urls[doc])):
                if r[name] in places and r.get("value") is not None:
                    category = NAMES[r["category"]] if "category" in r else ""
                    through = f"{r[year]}-06-30" if r[name] in ends[r[year]] else ""
                    rows.append((places[r[name]], measure, category, "fiscal_year", f"FY{r[year]}", r["value"], "final", through, doc))
    with open("figures.csv", "w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        out.writerows(sorted(rows))


if __name__ == "__main__":
    main()
