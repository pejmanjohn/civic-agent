"""National public school results. Run python3 -I extract.py [cache-directory]."""
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "spending-schools"))
from schools import DOCS, STATES, file, registry, save, sheet

registry()
tests = "AL,AK,AZ,AR,CA,CO,CT,DE,FL,GA,HI,ID,IL,IN,IA,KS,KY,LA,ME,MD,MA,MI,MN,MS,MO,MT,NE,NV,NH,NJ,NM,NY,NC,ND,OH,OK,OR,PA,RI,SC,SD,TN,TX,UT,VT,VA,WA,WV,WI,WY,DC,PR,NP"
figures, checks, totals = [], [], []
measures = {}
replay = []
# Until 2000 some samples left out students who needed accommodations, such as more time. NCES marks those years with a footnote.
LEFT_OUT = "Without accommodations"
YEARS = {"mathematics": "1990R2,1992R2,1996R2,1996R3,2000R2,2000R3", ("reading", 4): "1992R2,1994R2,1998R2,1998R3,2000R2,2000R3,2002R3",
         ("reading", 8): "1992R2,1994R2,1998R2,1998R3,2002R3"}
SINCE = ",2003R3,2005R3,2007R3,2009R3,2011R3,2013R3,2015R3,2017R3,2019R3,2022R3,2024R3"
for subject, scale in (("mathematics", "MRPCM"), ("reading", "RRPCM")):
    for grade in (4, 8):
        name = "math" if subject == "mathematics" else subject
        key = f"{name}{grade}"
        doc = key + "se"
        label = f"Grade {grade} {name}"
        measures[key] = dict(record="results", label=label + " score", unit="index", basis="context",
                             definition="Average public school score from 0 to 500 on the national test. Compare only the same grade and subject. Years to 2000 that left out students who needed extra help are kept apart.")
        measures[key + "_margin"] = dict(record="results", label=label + " margin of error", unit="index", basis="context",
                                          definition="Add and subtract this many points for an approximate 95% confidence interval. It is 1.96 times the standard error.")
        url = ("https://www.nationsreportcard.gov/Dataservice/GetAdhocData.aspx?type=data"
               f"&subject={subject}&grade={grade}&subscale={scale}&variable=TOTAL&jurisdiction={tests}"
               f"&stattype=MN:MN&Year={YEARS.get(subject) or YEARS[subject, grade]}{SINCE}&ShowDetails=true&QCData=true")
        response = json.loads(file(doc, url).read_bytes())
        del DOCS[-1]["sha256"]
        DOCS[-1]["changes"] = "Every answer says how long it took. The scores change only when NCES corrects them."
        assert response["status"] == 200 and len(response["result"]) == 53 * url.split("Year=")[1].split("&")[0].count("R")
        for sample, flag, category in (("R3", 0, ""), ("R2", 8, "/" + LEFT_OUT)):
            replay.append(dict(doc=doc, id_column="jurisdiction", matches="id", period_column="year",
                               places={k: "us" if k == "NP" else k.lower() for k in tests.split(",")},
                               where={"sample": sample, "isStatDisplayable": 1, "errorFlag": flag}, columns={key + category: "value"}))
        for row in response["result"]:
            if not row["isStatDisplayable"] or row["errorFlag"] != {"R3": 0, "R2": 8}[row["sample"]] or row.get("stdError") is None:
                continue
            assert ("&#185;" in row["yearSampleLabel"]) == (row["sample"] == "R2")
            category = LEFT_OUT if row["sample"] == "R2" else ""
            code = row["jurisdiction"]
            place = "us" if code == "NP" else code.lower()
            period = str(row["year"])
            for measure, value in [(key, row["value"]), (key + "_margin", round(1.96 * row["stdError"], 4))]:
                figures.append((place, measure, category, "calendar_year", period, value, "final", "", doc))
            if (place, period) in {("wa", "2024"), ("ak", "2015"), ("ca", "2019"), ("dc", "2024"), ("us", "1998"), ("us", "2000"), ("ms", "1992"), ("tx", "2003"), ("oh", "2022"), ("ny", "1996")}:
                prefix = list(row)[:list(row).index("jurisdiction") + 1]
                checks.append(dict(place=place, measure=key, category=category, period=period, doc=doc,
                                   row=" | ".join(str(row[k]) for k in prefix), column="value", as_printed=str(row["value"])))

book = file("gradbook", "https://nces.ed.gov/programs/digest/d23/tables/xls/tabn219.46.xlsx")
measures["graduation"] = dict(record="results", label="Graduated in four years", unit="percent", basis="context",
                              definition="Share of first-time ninth graders who earned a regular or qualifying alternate diploma within four years. The group changes for transfers, moves abroad and deaths.")
for i, row in sheet(book):
    if i not in (*range(8, 59), 61):
        continue
    name = row["A"].split("\\")[0].strip()
    place = STATES[name]
    for column, period in (("J", "2017-18"), ("P", "2021-22")):
        value = row.get(column, "")
        if not re.fullmatch(r"\d+(\.\d+)?", value):
            continue
        rate = round(float(value), 1)
        figures.append((place, "graduation", "", "school_year", period, rate, "final", "", "gradbook"))
        where = dict(doc="gradbook", sheet="Digest 2023 Table 219.46", cell=f"{column}{i}", as_printed=str(rate))
        target = dict(place=place, measure="graduation", period=period)
        if place in ("wa", "pr", "hi", "ak", "ct", "tx"):
            checks.append(dict(**target, category="", **where))
        if place in ("wa", "hi") and column == "P":
            totals.append(dict(says=f"{name}, graduation rate for all students", adds_up=target, **where))

save(dict(title="Public school graduation and national test scores",
          publisher="National Center for Education Statistics", records=["results"],
          url="https://www.nationsreportcard.gov/api_documentation.aspx",
          updates="Graduation rates yearly. Tests usually every two years.", next="2027-03-31",
          covers="State graduation rates for 2017-18 and 2021-22 from the Digest of Education Statistics, table 219.46. National and state reading and math scores for every year a state could take the test, 1990 to 2024. Not every state took part before 2003.",
          leaves_out="No district rates, hidden ranges or missing reports. Earlier diplomas counted differently. Puerto Rico takes only the math test. Tests sample students. Small score gaps may be due to chance.",
          measures=measures), figures, totals, checks, replay)
