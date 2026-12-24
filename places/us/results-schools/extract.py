"""National public school results. Run python3 -I extract.py [cache-directory]."""
import json
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "spending-schools"))
from schools import STATES, file, registry, save, sheet

registry()
tests = "AL,AK,AZ,AR,CA,CO,CT,DE,FL,GA,HI,ID,IL,IN,IA,KS,KY,LA,ME,MD,MA,MI,MN,MS,MO,MT,NE,NV,NH,NJ,NM,NY,NC,ND,OH,OK,OR,PA,RI,SC,SD,TN,TX,UT,VT,VA,WA,WV,WI,WY,DC,NP"
figures, checks, totals = [], [], []
measures = {}
replay = []
for subject, scale in (("mathematics", "MRPCM"), ("reading", "RRPCM")):
    for grade in (4, 8):
        name = "math" if subject == "mathematics" else subject
        key = f"{name}{grade}"
        doc = key + "se"
        label = f"Grade {grade} {name}"
        measures[key] = dict(record="results", label=label + " score", unit="index", basis="context",
                             definition="Average public school score from 0 to 500 on the national test. Compare only the same grade and subject.")
        measures[key + "_margin"] = dict(record="results", label=label + " margin of error", unit="index", basis="context",
                                          definition="Add and subtract this many points for an approximate 95% confidence interval. It is 1.96 times the standard error.")
        url = ("https://www.nationsreportcard.gov/Dataservice/GetAdhocData.aspx?type=data"
               f"&subject={subject}&grade={grade}&subscale={scale}&variable=TOTAL&jurisdiction={tests}"
               "&stattype=MN:MN&Year=2015R3,2019R3,2024R3&ShowDetails=true&QCData=true")
        response = json.loads(file(doc, url).read_bytes())
        assert response["status"] == 200 and len(response["result"]) == 156
        replay.append(dict(doc=doc, id_column="jurisdiction", matches="id", period_column="year",
                           places={k: "us" if k == "NP" else k.lower() for k in tests.split(",")},
                           where={"isStatDisplayable": 1, "errorFlag": 0}, columns={key: "value"}))
        for row in response["result"]:
            if not row["isStatDisplayable"] or row["errorFlag"] or row.get("stdError") is None:
                continue
            code = row["jurisdiction"]
            place = "us" if code == "NP" else code.lower()
            period = str(row["year"])
            for measure, value in [(key, row["value"]), (key + "_margin", round(1.96 * row["stdError"], 4))]:
                figures.append((place, measure, "", "calendar_year", period, value, "final", "", doc))
            if (place, period) in {("wa", "2024"), ("ak", "2015"), ("ca", "2019"), ("dc", "2024")}:
                prefix = list(row)[:list(row).index("jurisdiction") + 1]
                checks.append(dict(place=place, measure=key, category="", period=period, doc=doc,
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
          covers="State graduation rates for 2017-18 and 2021-22 from the Digest of Education Statistics, table 219.46. National and state reading and math scores for 2015, 2019 and 2024.",
          leaves_out="No district rates, hidden ranges or missing reports. Earlier diplomas counted differently. Puerto Rico has graduation rates only. Tests sample students. Margins show sampling uncertainty. Small score gaps may be due to chance.",
          measures=measures), figures, totals, checks, replay)
