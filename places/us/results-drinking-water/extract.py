"""Run with python3 -I extract.py [download directory outside the repository].

Three things in EPA's files say which system serves a city, and this is their order:
1. The name. A public system called "City of Riverton Water Dept", in Riverton's county, for about as many people as live there.
2. EPA's column of cities served.
3. EPA's map. It has a system when the area covers a quarter of the city or more, on the Census Bureau's map of the city.
The map alone isn't enough: a neighbor's area often reaches into a city that has a system of its own. It needs a second sign: the column,
the city's name in the system's name, or the system's office in the city. Where cities have a system in the column and none of their own
name, the map and the office agree with the column in 507 of 519, and the map alone in 822 of 879. So a system that only the map gives
a city goes into a measure of its own, may_serve. The same goes for two that contradict each other. What such a system did is told only
in a city or town of 10,000 or more, where the map has more than half of the place in one area and no second one half as large. There the
map agrees with the names in 1,825 of 1,843 cities. It is told about the system, in measures of its own, and never as the city's.

Every system also counts toward the county EPA lists for it, by county code, and toward its state and the country. One on tribal land
stands in the state and county where it is, and counts for its tribe.

A violation counts when it was in effect at any time in the five years, whenever it began. Each health violation is also a
dated item in entries.csv, together with the others of the same rule at the same system."""
import csv
import gzip
import hashlib
import io
import json
import math
import re
import shutil
import sys
import time
import unicodedata
import zipfile
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
REGISTRY = HERE.parents[2] / "registry"
BASE = "https://echo.epa.gov/files/echodownloads/"
SEARCH = "SDWA_system_search_download.zip"
AREAS = "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0"
CITIES = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/"
PERIOD = "2026-09"
START, END = date(2021, 10, 1), date(2026, 9, 30)
FIELDS = "place measure category period_type period value status through doc".split()
ENTRY = "id place record date until title text status url doc where".split()
PAGE = "https://echo.epa.gov/detailed-facility-report?fid={}&sys=SDWIS"
TYPE = r" (Charter Township|Township|Village|Borough|Town|City)$"
# Endings that leave a system's name meaning only "this city's water".
WATER = set("""water waters wtr wat sewer sewerage sewage swr wastewater sanitary san public pub works work wks waterworks ww wwb wwsb wsb ssb ub utility utilities util utils
    utlty municipal municipality muni munic mun general department departme departm depart dept dep dpt de board bd commission commissioners comm authority authorit auth aut
    au trust corporation corp company co inc association assn assoc users division div district dist dis bureau joint area townwide improvement culinary domestic system systems
    sys supply supp service services distribution plant treatment wtp facility central main community combined consolidated cons management operations light lights power
    electric gas fire pro fpa pws pwa pwd dpw dpu bpu pw mua pua jma ma mwra cpw sb eb gb wd wds wsd mwd cwd wid psd ud ws wsc w s of the a and no""".split())
# In New York and New England a city or a village has a water department. The district of that name is the town's around it.
DISTRICT = set("district dist dis wd wds wsd psd sanitary san".split())
# What a place calls itself, in the words of a system's name. New York's systems say (V) and (T).
KINDS = {"city": "city", "town": "town", "tn": "town", "t": "town", "village": "village", "v": "village", "boro": "borough", "borough": "borough", "township": "township",
         "twp": "township", "charter": "township", "c": "city"}
ELSEWHERE = set("north south east west upper lower new n e w".split())      # South San Gabriel isn't San Gabriel.
SHORT = {"saint": "st", "fort": "ft", "mount": "mt"}
MILITARY = re.compile(r"\b(FT|FORT|AFB|BASE|BARRACKS|ARMY|NAVAL|NAVY|MARINE|USAF)\b")
# Places of their own that can carry a town's name, and that a town's homes don't get their water from.
APART = re.compile(r"\b(CORRECTION\w*|PRISON|PENITENTIARY|UNIV\w*|COLLEGE$|ACADEMY|SCHOOLS?|HOSPITAL|NAS|AIRPORT|CASINO|RESORT|MHP|MHC|MOBILE|APARTMENTS?|ESTATES|CAMPGROUND)\b", re.I)
# EPA's codes for a test of the water that wasn't done or wasn't reported on time.
TESTS = set("03 04 19 23 24 25 26 27 30 31 32 34 36 38 51 52 53 56 3A 3B 3C 3D 3E 3F 4B 4J 4K".split())
# Its codes for everything else that isn't a health rule, in plain words.
NOTICES = {
    **dict.fromkeys("06 65 75 76 77".split(), "Telling customers about a problem, late or not at all"),
    **dict.fromkeys("71 72".split(), "The yearly water report, late, missing or incomplete"),
    "66": "Telling people the lead test results of their own tap, late or not at all",
    "4H": "Telling people that their pipe is or may be lead, late or not at all",
    **dict.fromkeys("05 73 4D 4E 4F".split(), "Telling the state or another water system, late or not at all"),
    "4G": "Reports to the state on lead pipes, late or missing",
    **dict.fromkeys("08 09 10 20 28 29 33 35 39 4A 4C 5A 5B".split(), "Plans, records and other reports, late or missing"),
}
BYPRODUCT, CHEMICAL, DISINFECTANT = "a byproduct of disinfecting the water", "an industrial chemical", "used to kill germs"
# Limits on a substance, by EPA's contaminant code: its name, and what it is where the name doesn't say. From EPA's list of limits.
SUBSTANCES = {
    "2950": ("trihalomethanes", BYPRODUCT), "2456": ("haloacetic acids", BYPRODUCT), "1009": ("chlorite", BYPRODUCT), "1011": ("bromate", BYPRODUCT),
    "0999": ("chlorine", DISINFECTANT), "1006": ("chloramine", DISINFECTANT), "1008": ("chlorine dioxide", DISINFECTANT),
    "1005": ("arsenic", ""), "1040": ("nitrate", ""), "1041": ("nitrite", ""), "1038": ("nitrate and nitrite", ""), "1025": ("fluoride", ""),
    "1045": ("selenium", ""), "1094": ("asbestos", ""), "1075": ("beryllium", ""), "1074": ("antimony", ""), "1085": ("thallium", ""),
    "1020": ("chromium", ""), "1010": ("barium", ""), "1024": ("cyanide", ""),
    "4010": ("radium", "a radioactive metal"), "4006": ("uranium", "a radioactive metal"), "4000": ("alpha particles", "a kind of radiation"),
    "2977": ("1,1-dichloroethylene", CHEMICAL), "2380": ("cis-1,2-dichloroethylene", CHEMICAL), "2982": ("carbon tetrachloride", CHEMICAL),
    "2987": ("tetrachloroethylene", CHEMICAL), "2984": ("trichloroethylene", CHEMICAL), "2964": ("dichloromethane", CHEMICAL),
    "2980": ("1,2-dichloroethane", CHEMICAL), "2946": ("ethylene dibromide", CHEMICAL), "2039": ("di(2-ethylhexyl) phthalate", CHEMICAL),
    "2990": ("benzene", CHEMICAL), "2992": ("ethylbenzene", CHEMICAL), "2976": ("vinyl chloride", CHEMICAL),
    "2050": ("atrazine", "a weed killer"), "2010": ("lindane", "an insecticide"),
}
# How we know that a system serves a place, where its name doesn't say it.
SIGNS = {
    "list": "Its name doesn't say so, but EPA lists this place among those the system serves.",
    "office": "Its name doesn't say so, but EPA's map has this place in the system's area, and its office is here.",
    "apart": "EPA lists this place among those the system serves, but its map shows another system here.",
}
DEFECT = "a defect that could let contamination in, not fixed by the deadline"
UNFILTERED = "water served without the filter it needs"
# The other health rules, by EPA's violation code and rule code. The words follow 40 CFR part 141.
RULES = {
    ("1A", "111"): "signs of E. coli in the water, or missed follow-up tests for it",
    ("45", "140"): DEFECT, ("45", "122"): DEFECT, ("45", "123"): DEFECT,
    ("48", "140"): "contamination at the source of the water, not dealt with by the deadline",
    ("2E", "351"): "a list of lead pipes that was late, unfinished or not public",
    ("12", "210"): "no qualified operator in charge",
    ("41", "121"): "water from a river, lake or similar source, not filtered or disinfected well enough",
    ("41", "123"): "not enough treatment against the parasite Cryptosporidium",
    ("41", "140"): "not enough treatment against viruses in water from the ground",
    ("42", "121"): UNFILTERED, ("42", "123"): UNFILTERED, ("42", "140"): UNFILTERED,
    ("43", "122"): "water too cloudy after filtering, over the most that is ever allowed",
    ("44", "122"): "water too cloudy after filtering, too often in a month",
    ("46", "210"): "too little natural material taken out before disinfecting, which can leave more byproducts",
    ("47", "122"): "treated water kept in an open reservoir", ("47", "123"): "treated water kept in an open reservoir",
    ("37", "122"): "a change in treatment without the state's approval", ("37", "123"): "a change in treatment without the state's approval",
    ("33", "123"): "a report on the treatment it needs, late or not sent",
    ("2A", "111"): "a required search for the cause of bacteria, late or not done",
    ("2B", "111"): "a required in-depth search for the cause of bacteria, late or not done",
    ("2C", "111"): "a problem found in a search for the cause of bacteria, not fixed in time",
    ("2D", "111"): "steps required before opening for the season, not done",
    ("57", "350"): "a study or plan to control lead and copper, late or not done",
    ("58", "350"): "treatment to control lead and copper, not in place on time",
    ("59", "350"): "water not kept at the levels that stop pipes from releasing lead and copper",
    ("63", "350"): "more lead or copper at the source than the state allows",
    ("64", "350"): "too few lead pipes replaced on schedule",
    ("65", "350"): "people not told in time about high lead and how to avoid it",
    ("07", "320"): "a limit on a chemical used to treat the water, not met",
}
# Words that don't tell one tribe from another. What is left has to be the same in EPA's list and in ours.
ANY_TRIBE = set("""the of and in indians indian tribe tribes nation band community reservation colony rancheria pueblo california nevada arizona new mexico washington montana
    south north dakota wisconsin minnesota michigan oregon idaho utah colorado wyoming nebraska kansas oklahoma iowa texas florida mississippi alabama carolina york maine
    connecticut massachusetts alaska louisiana confederated""".split())
# The tribes that EPA calls by an older or a longer name, by its code. The Resighini Rancheria isn't in our list.
TRIBES = {
    "007": "saint-regis-mohawk-tribe", "021": "seminole-tribe-of-florida", "103": "kalispel-indian-community-of-the-kalispel-reservation",
    "105": "confederated-tribes-of-the-chehalis-reservation", "113": "port-gamble-sklallam-tribe", "122": "swinomish-indian-tribal-community",
    "203": "confederated-salish-and-kootenai-tribes-of-the-flathead-reservation", "281": "northern-arapaho-tribe-of-the-wind-river-reservation",
    "282": "eastern-shoshone-tribe-of-the-wind-river-reservation", "344": "oglala-sioux-tribe", "345": "rosebud-sioux-tribe-of-the-rosebud-indian-reservation",
    "347": "sisseton-wahpeton-oyate-of-the-lake-traverse-reservation", "433": "oneida-nation", "481": "nottawaseppi-huron-band-of-the-potawatomi",
    "490": "sac-fox-tribe-of-the-mississippi-in-iowa", "506": "big-sandy-rancheria-of-western-mono-indians-of-california",
    "527": "manchester-band-of-pomo-indians-of-the-manchester-rancheria", "530": "big-pine-paiute-tribe-of-the-owens-valley",
    "539": "redwood-valley-or-little-river-band-of-pomo-indians-of-the-redwood-valley-rancheria-california", "541": "yocha-dehe-wintun-nation",
    "549": "bishop-paiute-tribe", "556": "", "564": "tolowa-dee-ni-nation", "565": "wiyot-tribe", "576": "la-jolla-band-of-luiseno-indians",
    "578": "los-coyotes-band-of-cahuilla-and-cupeno-indians", "582": "morongo-band-of-mission-indians", "583": "pala-band-of-mission-indians",
    "585": "pauma-band-of-luiseno-mission-indians-of-the-pauma-yuima-reservation", "586": "pechanga-band-of-indians", "587": "rincon-band-of-luiseno-indians",
    "590": "santa-rosa-band-of-cahuilla-indians", "592": "iipay-nation-of-santa-ysabel", "594": "sycuan-band-of-the-kumeyaay-nation",
    "595": "torres-martinez-desert-cahuilla-indians", "612": "ak-chin-indian-community", "636": "habematolel-pomo-of-upper-lake",
    "660": "yerington-paiute-tribe-of-the-yerington-colony-campbell-ranch", "687": "ute-indian-tribe-of-the-uintah-ouray-reservation", "714": "ohkay-owingeh",
    "813": "ponca-tribe-of-indians-of-oklahoma", "823": "kickapoo-tribe-of-oklahoma", "824": "sac-fox-nation", "830": "alabama-coushatta-tribe-of-texas",
    "860": "iowa-tribe-of-kansas-and-nebraska", "861": "kickapoo-tribe-of-indians-of-the-kickapoo-reservation-in-kansas",
    "863": "sac-fox-nation-of-missouri-in-kansas-and-nebraska", "907": "the-choctaw-nation-of-oklahoma", "980": "mississippi-band-of-choctaw-indians",
}
# Short forms in the names of systems, written out. EPA prints all names in capitals.
LONG = dict(AUTH="Authority", AUT="Authority", DIST="District", DEPT="Department", DEP="Department", TWP="Township", BORO="Borough", ASSOC="Association", ASSN="Association",
            WTR="Water", MUN="Municipal", MUNI="Municipal", REG="Regional", AMER="American", SYS="System", SYST="System", COMM="Commission", VLG="Village", MTN="Mountain", ELEC="Electric",
            PWSD="PWSD", MUD="MUD", SUD="SUD", PUD="PUD", OF="of", AND="and", THE="the", IN="in", ON="on", AT="at", FOR="for", BY="by", OR="or", DE="de", VEOLIA="Veolia", CAL="Cal")
# San Francisco's boundary is mostly ocean, and Honolulu's three largest systems have no map. Terrebonne is a whole parish, mostly marsh
# and the Gulf, and these are the only two community systems that EPA lists there.
KNOWN = {"ca/san-francisco": ["CA3810011"], "hi/honolulu": ["HI0000331", "HI0000335"], "la/terrebonne": ["LA1109001", "LA1109002"]}


def download(cache, filename, remote):
    path = cache / filename
    if not path.exists():
        temp = path.with_suffix(".part")
        req = Request(BASE + remote, headers={"User-Agent": "civic-data-client/1.0"})
        with urlopen(req, timeout=180) as response, temp.open("wb") as out:
            shutil.copyfileobj(response, out)
        with zipfile.ZipFile(temp):
            temp.replace(path)
    return path


def ask(url, **query):
    """An answer from a government map server, which sometimes needs asking twice."""
    query = dict(query, outSR=4326, maxAllowableOffset=0.002, geometryPrecision=4, f="json") if "where" in query else dict(query, f="json")
    for wait in (2, 8, 0):
        try:
            with urlopen(Request(url + "?" + urlencode(query), headers={"User-Agent": "civic-data-client/1.0"}), timeout=90) as response:
                answer = json.load(response)
            if "error" not in answer:
                return answer
        except OSError:
            if not wait:
                raise
        time.sleep(wait)
    raise ValueError("The map server did not answer: " + url)


def maps(cache, registry):
    """The outline of every service area and of every city and town, a few hundred feet exact."""
    path = cache / "water-areas.json"
    if not path.exists():
        count = ask(AREAS + "/query", where="1=1", returnCountOnly="true")["count"]
        def page(start):
            return ask(AREAS + "/query", where="1=1", outFields="PWSID", orderByFields="OBJECTID", resultRecordCount=2000, resultOffset=start)["features"]
        with ThreadPoolExecutor(4) as pool:
            found = [f for part in pool.map(page, range(0, count, 2000)) for f in part]
        if len(found) != count:
            raise ValueError("Some service areas are missing")
        edited = date.fromtimestamp(ask(AREAS)["editingInfo"]["dataLastEditDate"] / 1000).isoformat()
        path.write_text(json.dumps(dict(edited=edited, areas=[(f["attributes"]["PWSID"], f["geometry"]["rings"]) for f in found if f.get("geometry", {}).get("rings")])))
    water = json.loads(path.read_text())
    path = cache / "city-outlines.json"
    if not path.exists():
        states = sorted({r["geoid"][:2] for r in registry.values() if r["kind"] in ("city", "town") and r["geoid"]})
        def layer(job):
            state, number = job
            answer = ask(CITIES + f"{number}/query", where=f"STATE='{state}'", outFields="GEOID", returnGeometry="true")
            if answer.get("exceededTransferLimit"):
                raise ValueError("Ask for this state in parts")
            return {f["attributes"]["GEOID"]: f["geometry"]["rings"] for f in answer["features"] if f.get("geometry", {}).get("rings")}
        # Incorporated places, county subdivisions and consolidated cities.
        with ThreadPoolExecutor(4) as pool:
            outlines = {k: v for part in pool.map(layer, [(s, n) for s in states for n in (4, 1, 3)]) for k, v in part.items()}
        path.write_text(json.dumps(outlines))
    return water, json.loads(path.read_text())


def edges(rings):
    return [(a[0], a[1], b[0], b[1]) for ring in rings for a, b in zip(ring, ring[1:]) if a[1] != b[1]]


def inside(lines, y):
    """The stretches of one east-west line that are inside a shape."""
    x = sorted(ax + (y - ay) * (bx - ax) / (by - ay) for ax, ay, bx, by in lines if (ay > y) != (by > y))
    return list(zip(x[::2], x[1::2]))


def shared(a, b):
    total, i, j = 0, 0, 0
    while i < len(a) and j < len(b):
        total += max(0, min(a[i][1], b[j][1]) - max(a[i][0], b[j][0]))
        if a[i][1] < b[j][1]:
            i += 1
        else:
            j += 1
    return total


def box(rings):
    xs, ys = [p[0] for r in rings for p in r], [p[1] for r in rings for p in r]
    return min(xs), min(ys), max(xs), max(ys)


def covered(water, outlines, registry, active):
    """For each place, the part of it that each system's area covers, measured along twelve lines."""
    grid, shapes, lines = defaultdict(list), [], {}
    def squares(b):
        return ((x, y) for x in range(math.floor(b[0]*5), math.floor(b[2]*5) + 1) for y in range(math.floor(b[1]*5), math.floor(b[3]*5) + 1))
    for number, (pid, rings) in enumerate(water["areas"]):
        shapes.append((pid, box(rings), rings))
        for square in squares(shapes[-1][1]):
            grid[square].append(number)
    result = {}
    for place, r in registry.items():
        rings = outlines.get(r["geoid"]) if r["kind"] in ("city", "town") else None
        if not rings:
            continue
        b, own = box(rings), edges(rings)
        rows = [(y, inside(own, y)) for y in (b[1] + (b[3]-b[1]) * (k + 0.5) / 12 for k in range(12))]
        total = sum(q - p for _, row in rows for p, q in row)
        found = Counter()
        for n in {n for square in squares(b) for n in grid.get(square, ())}:
            pid, c, area = shapes[n]
            if pid not in active or active[pid]["state"] != place[:2].upper() or c[0] >= b[2] or c[2] <= b[0] or c[1] >= b[3] or c[3] <= b[1]:
                continue
            if n not in lines:
                lines[n] = edges(area)
            part = sum(shared(row, inside(lines[n], y)) for y, row in rows if c[1] <= y <= c[3])
            if total and part / total >= 0.03:
                found[pid] = max(found[pid], part / total)
        result[place] = found
    return result


def rows(archive, table):
    with archive.open("SDWA_" + table + ".csv") as source:
        yield from csv.DictReader(io.TextIOWrapper(source, encoding="latin1", newline=""))


def words(name):
    """'ST. MARY'S (GA0390002)' is st, marys. A number in brackets is only the system's."""
    name = re.sub(r"\([^)]*\d[^)]*\)?", " ", unicodedata.normalize("NFKD", name.lower()))
    return [SHORT.get(w, w) for w in re.sub(r"[^a-z0-9]+", " ", re.sub("[\u0300-\u036f'’`.]", "", name)).split()]


def names(r):
    """'Carson City' is Carson City or Carson. 'Town of Hempstead' is only Hempstead."""
    whole = re.sub(r"^(Town|City|Village|Borough) of | \(.*\)$", "", r["name"])
    return list(dict.fromkeys("".join(words(n)) for n in (whole, re.sub(TYPE, "", whole))))


def kind(r):
    """A city, a village, a borough, a town or a township."""
    return next((k for k in ("township", "village", "borough", "town") if k in (r["function"] or "").lower()), "city")


def written(name, common):
    """'NOVI, CITY OF' is City of Novi, and 'PASSAIC VALLEY WTR COMM' Passaic Valley Water Commission. A short word that no place in our list has,
    such as EPCOR, stays as it is."""
    def word(w):
        plain = "Mc" + w[2:].capitalize() if re.match("MC[A-Z]{3}", w) else w.capitalize()
        known = common[w.capitalize()] > common[w] + 3 * (len(w) == 3) and (len(w) > 2 or w in ("CO", "ST", "FT", "MT", "EL", "LA", "LE", "DU"))
        return LONG.get(w) or (plain if re.search("[AEIOUY]", w) and (known or len(w) > 6 or plain.startswith("Mc")) else w)
    # EPA cuts a name after 40 letters. A dot would end the sentence that the name stands in.
    name = re.sub(r"\.(?=[A-Z]{2})", " ", re.sub(r" *(?:\([A-Z]{2}\d+\)?|\([^)]*$)", "", name)).replace(".", "")
    name = " ".join(name.split())
    name = re.sub(r"^(.+?),? ((?:THE .+ )?(?:CITY|TOWN|VILLAGE|VLG|BOROUGH|TOWNSHIP) OF)$", r"\2 \1", name)
    said = re.sub(r"[A-Z]+(?![a-z])", lambda m: word(m[0]), name)
    return said[0].upper() + said[1:]


def spoken_for(name):
    """Every name that the words of a system's name can hold, and what is left of them beside it."""
    said = words(name)
    for i in range(len(said)):
        for j in range(i + 1, min(len(said), i + 6) + 1):
            yield "".join(said[i:j]), said[:i] + said[j:], said[:i][-1:], said[j:j + 1]


def systems(archive, omitted):
    active = {}
    for r in rows(archive, "PUB_WATER_SYSTEMS"):
        if r["SUBMISSIONYEARQUARTER"] != "2026Q3":
            raise ValueError("Review the new EPA release and five-year window")
        if (r["PWS_ACTIVITY_CODE"], r["PWS_TYPE_CODE"]) != ("A", "CWS"):
            continue
        people = r["POPULATION_SERVED_COUNT"]
        if r["SUBMISSION_STATUS_CODE"] != "Y":
            omitted.writerow([r["PWSID"], "", "its state no longer reports it"])
            continue
        if not people.isdigit() or int(people) <= 0:
            omitted.writerow([r["PWSID"], "", "sells only to other systems, or no count of people"])
            continue
        active[r["PWSID"]] = dict(name=r["PWS_NAME"], people=int(people), owner=r["OWNER_TYPE_CODE"], seat="".join(words(r["CITY_NAME"])) if r["STATE_CODE"] in ("", r["PWSID"][:2]) else "", watched=r["PRIMACY_TYPE"], state=r["PWSID"][:2],
                                  served=set(), tribe="", cities=set(), counties=set())
    for r in rows(archive, "GEOGRAPHIC_AREAS"):
        s = active.get(r["PWSID"])
        if s and r["AREA_TYPE_CODE"] == "CN":
            # Shannon County, South Dakota, is Oglala Lakota County since 2015. EPA still has the old number.
            s["counties"].add("102" if (s["state"], r["ANSI_ENTITY_CODE"]) == ("SD", "113") else r["ANSI_ENTITY_CODE"])
        elif s and r["AREA_TYPE_CODE"] == "TR":
            s["tribe"] = r["TRIBAL_CODE"]
        elif s and r["AREA_TYPE_CODE"] == "CT":
            s["served"].add(r["STATE_SERVED"])
            for part in re.split("[,/;]", re.sub(r"-\d.*|\((?![TVC]\)).*", "", r["CITY_SERVED"])):
                said = words(part)
                said = said[2:] + said[:1] if said[1:2] == ["of"] else said
                s["cities"].add(("".join(said), ""))
                if len(said) > 1 and said[-1] in KINDS:
                    s["cities"].add(("".join(said[:-1]), KINDS[said[-1]]))
    return active


def stands(rings, parts):
    """The county that holds the most of an area, measured along twelve lines through the towns and townships of the counties."""
    b, own, held = box(rings), edges(rings), Counter()
    near = [(geoid, edges(outline)) for geoid, c, outline in parts if c[0] < b[2] and c[2] > b[0] and c[1] < b[3] and c[3] > b[1]]
    for y in (b[1] + (b[3] - b[1]) * (k + 0.5) / 12 for k in range(12)):
        row = inside(own, y)
        for geoid, lines in near:
            held[geoid[:5]] += shared(row, inside(lines, y))
    return max(held, key=held.get) if any(held.values()) else ""


def settle(active, water, outlines, states):
    """The state and county of the systems on tribal land. Their numbers begin with EPA's region or with NN, for the Navajo Nation, and not
    with a state. In the west, digits 3 and 4 are the state's census number, and they agree with the state EPA names for the place it serves
    in 341 of 342. Where a system has neither, it is the state of the office. Where EPA lists no county, the map says which one it is."""
    codes = {geoid: state for state, geoid in states.items()}
    parts = [(geoid, box(rings), rings) for geoid, rings in outlines.items() if len(geoid) == 10]
    drawn = {pid: stands(rings, parts) for pid, rings in water["areas"] if active.get(pid, {}).get("watched") == "Tribal"}
    for pid, s in active.items():
        if s["watched"] != "Tribal":
            continue
        served, there = s["served"] & set(states), drawn.get(pid, "")
        s["state"] = next(iter(served)) if len(served) == 1 else codes[pid[2:4]] if pid[:2] in ("08", "09", "10", "NN") else s["office"]
        if not s["counties"] and there[:2] == states[s["state"]]:
            s["counties"].add(there[2:])


def signs(active, share, registry, towns):
    """What EPA's words say about each place: the systems called after it, those with its name in theirs, those whose column of cities served
    has it, and those with their office there."""
    county = {r["id"]: r["geoid"][2:] for r in registry.values() if r["kind"] == "county"}
    same = defaultdict(list)
    for r in towns:
        r["called"], r["type"] = names(r), kind(r)
        r["in"] = {county[c] for c in r["county"].split("|") if c in county} or ({r["geoid"][2:5]} if len(r["geoid"]) == 10 else set())
        for name in r["called"]:
            same[r["id"][:2].upper(), name].append(r)

    def near(r, pid):
        return not r["in"] or not active[pid]["counties"] or bool(r["in"] & active[pid]["counties"]) or share.get(r["id"], {}).get(pid, 0) >= 0.1

    def whose(state, name, types, pid):
        """The place that a name means, with words beside it such as village or township. A bare one is the city's before it is the township's."""
        types = types - {"city"} if "township" in types else types
        found = [r for r in same[state, name] if near(r, pid)]
        found = [r for r in found if r["type"] in types] or [r for r in found if not types or ("township" in types) == (r["type"] == "township")]
        claim = {r["id"]: (r["called"][0] == name, r["kind"] == "city") for r in found}
        return [r["id"] for r in found if claim[r["id"]] == max(claim.values())] if active[pid]["counties"] or len(found) < 2 else []

    counties = {(r["id"][:2].upper(), "".join(words(r["name"]))) for r in registry.values() if r["kind"] == "county"}
    # A system is called after a place when nothing else is in its name but words for a water office. It names a place when there is more.
    after, naming, column, seat = defaultdict(dict), defaultdict(set), defaultdict(set), defaultdict(set)
    for pid, s in active.items():
        found = []
        for name, left, before, then in spoken_for(s["name"]):
            of_the_county = then in (["co"], ["county"], ["cnty"], ["parish"]) and {(s["state"], name + "county"), (s["state"], name + "parish")} & counties
            if (s["state"], name) in same and not of_the_county and not ELSEWHERE & set(before):
                types, rest = {KINDS[w] for w in left if w in KINDS}, [w for w in left if w not in WATER and w not in KINDS and not w.isdigit()]
                if not types and DISTRICT & set(left) and any(r["type"] == "town" and near(r, pid) for r in same[s["state"], name]):
                    types = {"town"}
                found.append((name, types, rest))
        whole = {place: types for name, types, rest in found if "".join(rest) in ("", name) for place in whose(s["state"], name, types, pid)}
        for place, types in whole.items():
            after[place][pid] = types
        for name, types, rest in found:
            if not whole and s["watched"] != "Tribal" and not APART.search(" ".join(rest)):
                for place in whose(s["state"], name, types, pid):
                    naming[place].add(pid)
        for place in whose(s["state"], s["seat"], set(), pid) if s["watched"] != "Tribal" else ():
            seat[place].add(pid)
        for name, type_ in s["cities"]:
            for place in whose(s["state"], name, {type_} - {""}, pid):
                column[place].add(pid)
    return after, naming, column, seat


def match(active, share, registry, omitted):
    """The systems of each city and town: those that its own name or two signs give it, and those that only the map does."""
    towns = [r for r in registry.values() if r["kind"] in ("city", "town")]
    after, naming, column, seat = signs(active, share, registry, towns)
    sure, maybe, mostly, sign, how = {}, {}, {}, {}, Counter()
    for r in towns:
        place, lived = r["id"], int(r["population"] or 0)
        if place in KNOWN:
            sure[place] = KNOWN[place]
            continue
        enough, about = (lambda pid: active[pid]["people"] >= 0.3 * lived > 0), (lambda pid: 0.3 * lived <= active[pid]["people"] <= 4 * lived)
        exact, loose = after[place], naming[place]
        fit = lambda pid: pid in active and (pid in exact or pid in loose or not APART.search(active[pid]["name"]) and not MILITARY.search(active[pid]["name"]))
        area, listed = {pid: v for pid, v in share.get(place, {}).items() if fit(pid)}, set(filter(fit, column[place]))
        # EPA's map can cover a place whose people the system can't be serving, because there are too few of them.
        drawn = {pid: v for pid, v in area.items() if v >= 0.25 and active[pid]["people"] >= 0.4 * v * lived}
        backed = lambda pid: pid in listed or area.get(pid, 0) >= 0.03
        named = {pid for pid in exact if about(pid) and lived and active[pid]["watched"] != "Tribal" and (active[pid]["owner"] != "P" or r["type"] in exact[pid])}
        own = named or {pid for pid in exact if enough(pid) and backed(pid)} or {pid for pid in loose if about(pid) and lived and backed(pid)}
        if len(own) > 1:
            own = {pid for pid in own if r["type"] in exact.get(pid, ()) or area.get(pid, 0) >= 0.03} or own
        size, ways = r["type"] if r["kind"] == "town" else "city", (named, listed, set(drawn))
        how[size, "".join(letter for letter, way in zip("NCM", ways) if way) or "none"] += 1
        for letters, i, j in ("NC", 0, 1), ("NM", 0, 2), ("CM", 1, 2):
            how[size, letters + " agree"] += bool(ways[i] & ways[j])
        how[size, "NCM agree"] += bool(named & listed & set(drawn))
        # The map of the city's own system can be missing or far too small, so its people say how much of the city it has, too.
        chosen = {pid: max(area.get(pid, 0), min(1, active[pid]["people"] / lived)) for pid in own}
        # A rural district often has its office in a town that has a system of its own.
        twice = {pid: v for pid, v in drawn.items() if pid in listed or pid in loose or pid in exact or not own and pid in seat[place]} or {
            pid: v for pid, v in area.items() if not own and v >= 0.1 and lived and about(pid) and (pid in listed or pid in loose)}
        for pid, part in sorted(twice.items(), key=lambda f: (-f[1], f[0])):
            # Two maps of the same ground: the city's own system is right. In Pittsburgh both have its name, and each has a part of its own.
            taken = sum(area[p] if pid in loose and p in drawn else v for p, v in chosen.items())
            if pid not in chosen and own and taken + part > 1.1:
                omitted.writerow([pid, place, "another system's area covers the same part of the city"])
            else:
                chosen.setdefault(pid, part)
        alone = {pid for pid in listed | set(exact) if not chosen and lived and about(pid) and active[pid]["watched"] != "Tribal"
                 and (active[pid]["owner"] != "P" or pid in loose or pid in exact)}
        only = {pid: v for pid, v in drawn.items() if pid not in chosen and pid not in twice}
        if alone and only:
            only.update(dict.fromkeys(alone, 1))
        elif alone:
            chosen = dict.fromkeys(alone, 1)
        elif chosen:
            only = {pid: v for pid, v in only.items() if sum(chosen.values()) + v <= 1.1}
        if chosen:
            sure[place] = sorted(chosen, key=lambda pid: (pid not in own, -chosen[pid], pid))
            sign.update({(place, pid): "list" if pid in listed else "office" for pid in chosen if pid not in exact and pid not in loose})
        if only:
            maybe[place] = sorted(only, key=lambda pid: (-only[pid], pid))
            sign.update({(place, pid): "list" for pid in alone & set(only)})
            first, second = sorted([*only.values(), 0], reverse=True)[:2]
            if not chosen and not alone and r["type"] != "township" and lived >= 10000 and first >= 0.5 and second <= first / 2:
                mostly[place] = maybe[place][0]
        if not chosen and not only:
            omitted.writerow(["", place, "none of the three ways gives it a system"])
    return sure, maybe, mostly, sign, how


def nations(archive, active, registry):
    """The place of each tribe in our list, by EPA's code."""
    def left(name):
        return frozenset(words(re.sub(r"\(.*?\)", "", name).replace("’", "'"))) - ANY_TRIBE
    ours = defaultdict(list)
    for r in registry.values():
        if r["kind"] == "tribe":
            ours[left(r["name"])].append(r["id"])
    called = {r["VALUE_CODE"]: r["VALUE_DESCRIPTION"] for r in rows(archive, "REF_CODE_VALUES") if r["VALUE_TYPE"] == "TRIBAL_CODE"}
    result = {}
    for code in sorted({s["tribe"] for s in active.values()} - {""}):
        found = [f"tribes/{TRIBES[code]}"] * bool(TRIBES[code]) if code in TRIBES else ours[left(called[code])]
        if code not in TRIBES and len(found) != 1 or not set(found) <= set(registry):
            raise ValueError(f"Which tribe is {code}, {called[code]}?")
        result.update({code: place for place in found})
    return result


def left_out(active, counted):
    """Every group of systems that the count of the country leaves out: by who watches over them, who owns them and what their number begins with.
    In September 2026 it had none of the 746 on tribal land, and nothing said so."""
    held, seen = Counter(), Counter()
    for pid, s in active.items():
        for group in ("watched", s["watched"]), ("owner", s["owner"]), ("number", pid[:2]):
            held[group] += 1
            seen[group] += pid in counted
    return sorted((group, n - seen[group], n) for group, n in held.items() if seen[group] < n)


def another_ones(active, sure, registry):
    """The cities and towns whose own system, by its whole name, its county and its size, isn't among those they get. Reads the names on its own,
    in the plainest way, so that a mistake in match() can't hide itself."""
    county = {r["id"]: r["geoid"][2:] for r in registry.values() if r["kind"] == "county"}
    called = defaultdict(list)
    for pid, s in active.items():
        if s["watched"] != "Tribal" and s["owner"] != "P":
            plain = re.sub(r"\([^)]*\d.*|\b(?:CITY|TOWN|VILLAGE) OF\b|\b(?:THE|OF|PUBLIC|MUNICIPAL|MUNI|WATER|WORKS|WATERWORKS|UTILIT(?:Y|IES)|AUTHORITY|PWA|PWS|DEPT|DEPARTMENT|SYSTEM|SUPPLY|BOARD)\b", " ", s["name"].upper())
            called[s["state"], re.sub("[^A-Z]+", " ", plain).strip()].append(pid)
    bare = Counter((r["id"][:2], r["name"].upper().removeprefix("TOWN OF ")) for r in registry.values() if r["kind"] in ("city", "town"))
    wrong = []
    for r in registry.values():
        lived = int(r["population"] or 0)
        if r["kind"] != "city" or not lived or bare[r["id"][:2], r["name"].upper()] > 1 or r["id"] in KNOWN:
            continue
        own = [pid for pid in called[r["id"][:2].upper(), re.sub("[^A-Z]+", " ", r["name"].upper()).strip()]
               if {county.get(c) for c in r["county"].split("|")} & active[pid]["counties"] and lived / 2 <= active[pid]["people"] <= 2 * lived]
        if len(own) == 1 and own[0] not in sure.get(r["id"], ()):
            wrong.append((r["id"], own[0]))
    return wrong


def day(text):
    month, date_, year = map(int, text.split("/"))
    return date(year, month, date_)


def violations(archive, active):
    """Each system's violations that were in effect in the five years, by EPA's own number."""
    events = defaultdict(dict)
    with archive.open("SDWA_VIOLATIONS_ENFORCEMENT.csv") as f:
        data = csv.reader(io.TextIOWrapper(f, encoding="latin1", newline=""))
        header = next(data)
        pi, vi, bi, ei, ci, gi, hi, ti, ri, si = [header.index(k) for k in (
            "PWSID", "VIOLATION_ID", "NON_COMPL_PER_BEGIN_DATE", "NON_COMPL_PER_END_DATE", "VIOLATION_CODE", "VIOLATION_CATEGORY_CODE",
            "IS_HEALTH_BASED_IND", "CONTAMINANT_CODE", "RULE_CODE", "VIOLATION_STATUS")]
        for row in data:
            # Rows with no violation in them only record an enforcement action.
            if row[pi] not in active or not (row[hi] or row[vi] or row[bi]):
                continue
            began, ended = day(row[bi]), None if row[ei] == "--->" else day(row[ei])
            # EPA sometimes says a violation ended before it began. It still lists it.
            if began > END or ended and max(began, ended) < START:
                continue
            key, code, status = row[vi], row[ci], row[si]
            health = row[hi] == "Y"
            kind = "health" if health else "test" if code in TESTS else NOTICES.get(code, "")
            if not key or not kind or health != (row[gi] in ("MCL", "MRDL", "TT")) or status not in {"Resolved", "Addressed", "Unaddressed", "Archived"}:
                raise ValueError(f"Review violation {key} of {row[pi]}, code {code}")
            found = [kind, code, row[ri], row[ti], began.isoformat(), ended and ended.isoformat(), status]
            if events[row[pi]].setdefault(key, found) != found:
                raise ValueError("Two versions of a violation of " + row[pi])
    return events


def broke(code, rule, substance):
    """What was wrong, in plain words."""
    if (code, rule) in RULES:
        return RULES[code, rule]
    name, what = SUBSTANCES[substance]
    return f"{name} above the limit" + f" ({what})" * bool(what)


def spoken(iso):
    d = date.fromisoformat(iso)
    return f"{d:%B} {d.day}, {d.year}"


def spells(held):
    """The dates of violations of one rule. Ones that follow each other without a gap are said together."""
    runs = []
    for _, _, _, _, began, ended, _ in sorted(held, key=lambda v: (v[4], v[5] or "9999")):
        ended = ended and max(began, ended)
        last = runs[-1] if runs else None
        if last and (last[1] is None or date.fromisoformat(began) <= date.fromisoformat(last[1]) + timedelta(1)):
            last[1] = None if ended is None or last[1] is None else max(last[1], ended)
        else:
            runs.append([began, ended])
    return runs


def dated(runs):
    said = [f"since {spoken(a)}, with no end date" if b is None else f"on {spoken(a)}" if a == b else f"from {spoken(a)} to {spoken(b)}" for a, b in runs]
    if len(said) > 4:
        said = [*said[:2], f"{len(said) - 3} more times", said[-1]]
    return said[0] if len(said) == 1 else ", ".join(said[:-1]) + " and " + said[-1]


def fixed(held):
    count = Counter("open" if v[6] in ("Addressed", "Unaddressed") else v[6] for v in held)
    if len(count) == 1:
        it, are = ("it", "is") if len(held) == 1 else ("all of them", "are")
        return {"open": f"EPA still lists {it} as open.", "Resolved": f"EPA marks {it} resolved.",
                "Archived": f"EPA has archived {it} and doesn't say if {'it was' if len(held) == 1 else 'they were'} fixed."}[next(iter(count))]
    said = [f"{count[k]} {one if count[k] == 1 else more}" for k, one, more in (
        ("open", "is still open", "are still open"), ("Resolved", "is resolved", "are resolved"),
        ("Archived", "is archived, so EPA doesn't say if it was fixed", "are archived, so EPA doesn't say if they were fixed")) if count[k]]
    return ", ".join(said[:-1]) + " and " + said[-1] + "."


def items(place, pid, events, shared, several):
    """A dated item for each health rule a system broke."""
    kinds = defaultdict(list)
    for v in events.values():
        if v[0] == "health":
            kinds[broke(*v[1:4])].append(v)
    for words, held in kinds.items():
        runs = spells(held)
        _, code, rule, substance = held[0][:4]
        text = f"{'One violation' if len(held) == 1 else f'{len(held)} violations'}, {dated(runs)}. {fixed(held)}" + " EPA gives an end date before the start." * any(v[5] and v[5] < v[4] for v in held) + (f" Water system {pid}." if several else "")
        yield [f"{pid}-{code}-{substance}" + (f"-{place.split('/')[-1]}" if shared else ""), place, "results", min(v[4] for v in held),
               "" if any(v[5] is None for v in held) else max(max(v[4:6]) for v in held), words[0].upper() + words[1:], text, "done", PAGE.format(pid), "sdwis",
               f"SDWA_VIOLATIONS_ENFORCEMENT.csv, system {pid}, code {code}"]


def compare(cache, active):
    """EPA's other download has to give the same people and the same county for every system."""
    path = download(cache, "search.zip", SEARCH)
    seen = 0
    with zipfile.ZipFile(path) as z:
        for r in rows(z, "SYSTEM_SEARCH"):
            s = active.get(r["PWSID"])
            if s:
                seen += 1
                if int(r["POPULATION_SERVED_COUNT"]) != s["people"]:
                    raise ValueError("Review EPA population for " + r["PWSID"])
                s["office"] = r["STATE_CODE"]
    if seen != len(active):
        raise ValueError("Review EPA system search")
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(cache):
    registry, states, common = {}, {}, Counter()
    for path in [*sorted(REGISTRY.glob("??.csv")), REGISTRY / "tribes.csv"]:
        with path.open() as stream:
            for r in csv.DictReader(stream):
                common.update(re.findall("[A-Za-z]+", r["name"]))
                if r["active"] == "Y" and r["kind"] in ("state", "county", "city", "town", "tribe") and path.stem != "us":
                    registry[r["id"]] = r
                    if r["kind"] == "state":
                        states[path.stem.upper()] = r["geoid"]
    water, outlines = maps(cache, registry)
    path = download(cache, "water.zip", "SDWA_latest_downloads.zip")
    with zipfile.ZipFile(path) as archive, (cache / "water-exclusions.csv").open("w", newline="") as f:
        omitted = csv.writer(f)
        omitted.writerow(["PWSID", "place", "reason"])
        active = systems(archive, omitted)
        search_digest = compare(cache, active)
        settle(active, water, outlines, states)
        tribes = nations(archive, active, registry)
        kept = cache / "water-violations.json"
        if kept.exists():
            events = json.loads(kept.read_text())
        else:
            events = violations(archive, active)
            kept.write_text(json.dumps(events))
        matched, maybe, mostly, sign, how = match(active, covered(water, outlines, registry, active), registry, omitted)
    if wrong := another_ones(active, matched, registry):
        raise ValueError(f"{len(wrong)} cities show another system than their own, such as {wrong[0]}")
    figures, pairs, notes, entries = [], {}, [], []
    def add(place, measure, category, value, status, doc):
        figures.append((place, measure, category, "month", PERIOD, value, status, END.isoformat(), doc))
    serves = Counter(pid for pids in matched.values() for pid in pids)
    for place, pids in sorted(matched.items()):
        others = Counter()
        for pid in pids:
            category = "Water system " + pid if len(pids) > 1 else ""
            held = Counter(v[6] for v in events.get(pid, {}).values() if v[0] == "health")
            kinds = Counter(v[0] for v in events.get(pid, {}).values())
            notices = Counter({k: n for k, n in kinds.items() if k not in ("health", "test")})
            others += notices
            # Both files print it. The checker reads "search" for a system that serves one place.
            add(place, "people_served", category, active[pid]["people"], "estimated", "search" if serves[pid] == 1 and not category else "sdwis")
            if (place, pid) in sign:
                notes.append(dict(place=place, measure="people_served", category=category, period=PERIOD, kind="other", note=SIGNS[sign[place, pid]]))
            add(place, "health_violations", category, held.total(), "final", "sdwis")
            add(place, "missed_tests", category, kinds["test"], "final", "sdwis")
            add(place, "other_violations", category, notices.total(), "final", "sdwis")
            if not held["Archived"]:
                add(place, "still_open", category, held["Addressed"] + held["Unaddressed"], "final", "sdwis")
            else:
                notes.append(dict(place=place, measure="health_violations", category=category, period=PERIOD, kind="other",
                                  note=f"EPA has archived {held['Archived']:,} of these {held.total():,} and doesn't say whether {'it was' if held['Archived'] == 1 else 'they were'} fixed."))
            if kinds["test"] and not held:
                notes.append(dict(place=place, measure="health_violations", category=category, period=PERIOD, kind="other",
                                  note=f"The system also has {kinds['test']:,} violation{'s' * (kinds['test'] != 1)} for missed or late tests in these years, so zero can't show that the water met every limit."))
            entries += items(place, pid, events.get(pid, {}), serves[pid] > 1, len(pids) > 1)
            if not category and serves[pid] == 1:
                pairs.setdefault(pid, []).append(place)
        for kind, n in others.items():
            add(place, "other_violations", kind, n, "final", "sdwis")
    # A system that may serve a place, by name. What it did is told only where the map has most of a large place in its area.
    for place, pids in sorted(maybe.items()):
        for pid in pids:
            category = f"{written(active[pid]['name'], common)} ({pid})"
            add(place, "may_serve", category, active[pid]["people"], "estimated", "sdwis")
            if (place, pid) in sign:
                notes.append(dict(place=place, measure="may_serve", category=category, period=PERIOD, kind="other", note=SIGNS["apart"]))
            if mostly.get(place) != pid:
                continue
            held = Counter(v[6] if v[0] == "health" else v[0] for v in events.get(pid, {}).values())
            add(place, "may_serve_violations", category, sum(held[k] for k in ("Resolved", "Addressed", "Unaddressed", "Archived")), "final", "sdwis")
            add(place, "may_serve_missed", category, held["test"], "final", "sdwis")
            if not held["Archived"]:
                add(place, "may_serve_open", category, held["Addressed"] + held["Unaddressed"], "final", "sdwis")
    # Every system, by the county and the tribe EPA lists, then by state and for the country.
    counts = defaultdict(Counter)
    by_code = {r["geoid"]: r["id"] for r in registry.values() if r["kind"] == "county"}
    counted, on_tribal_land = set(), Counter()
    for pid, s in active.items():
        if s["state"] not in states:
            continue
        counted.add(pid)
        held = [v for v in events.get(pid, {}).values() if v[0] == "health"]
        missed = any(v[0] == "test" for v in events.get(pid, {}).values())
        counties = {by_code[states[s["state"]] + c] for c in s["counties"] if states[s["state"]] + c in by_code}
        where = counties | {s["state"].lower(), "us"} | ({tribes[s["tribe"]]} if s["tribe"] in tribes else set())
        if s["watched"] == "Tribal":
            on_tribal_land.update(systems=1, people=s["people"], in_a_county=bool(counties), of_a_tribe=s["tribe"] in tribes, broke=bool(held))
        for place in where:
            counts[place].update(systems=1, systems_violating=int(bool(held)), systems_open=int(any("ddressed" in v[6] for v in held)),
                                 systems_unsure=int(missed and not held))
    if missing := left_out(active, counted):
        raise ValueError(f"The count of the country leaves out {missing}")
    for place, c in counts.items():
        for measure in ("systems", "systems_violating", "systems_open", "systems_unsure"):
            add(place, measure, "", c[measure], "final", "sdwis")
    totals, checks, seen = [], [], set()
    only = {pid: places[0] for pid, places in pairs.items() if len(places) == 1}
    for pid, place in sorted(only.items(), key=lambda p: -active[p[0]]["people"]):
        if pid[:2] in seen:
            continue
        seen.add(pid[:2])
        ref = dict(place=place, measure="people_served", period=PERIOD, category="")
        printed = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", row=pid, column="POPULATION_SERVED_COUNT", as_printed=str(active[pid]["people"]))
        if len(totals) < 2:
            totals.append(dict(says="Total people served by " + pid, adds_up=ref, **printed))
        elif len(checks) < 24:
            checks.append(dict(**ref, **printed))
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    documents = [dict(id="sdwis", url=BASE + "SDWA_latest_downloads.zip", sha256=digest),
                 dict(id="search", url=BASE + SEARCH, sha256=search_digest),
                 dict(id="areas", url=AREAS, official="EPA's own map of service areas. Its page on public water system service areas links to it.",
                      official_url="https://www.epa.gov/ground-water-and-drinking-water/public-water-system-service-areas",
                      changes=f"EPA edits the map from time to time. This is the version of {water['edited']}."),
                 dict(id="outlines", url=CITIES + "4", changes="The Census Bureau's current city boundaries. It updates them every year.")]
    replay = dict(doc="search", file="SDWA_SYSTEM_SEARCH.csv", id_column="PWSID", matches="id", places=dict(sorted(only.items())),
                  where={"PWS_TYPE_CODE": "CWS", "PWS_ACTIVITY_CODE": "A"}, period=PERIOD, columns={"people_served": "POPULATION_SERVED_COUNT"})
    (HERE / "proof.json").write_text(json.dumps(dict(documents=documents, totals=totals, checks=checks, replay=replay), indent=1) + "\n")
    by_state = defaultdict(list)
    for row in sorted(figures):
        by_state[row[0].split("/")[0]].append(row)
    (HERE / "figures").mkdir(exist_ok=True)
    for st, lines in by_state.items():
        output = io.StringIO()
        writer = csv.writer(output, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(lines)
        (HERE / "figures" / (st + ".csv.gz")).write_bytes(gzip.compress(output.getvalue().encode(), mtime=0))
    (HERE / "notes.json").write_text("[\n" + ",\n".join(json.dumps(n) for n in notes) + "\n]\n")
    with (HERE / "entries.csv").open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(ENTRY)
        writer.writerows(sorted(entries, key=lambda e: (e[1], e[3], e[0])))
    (cache / "water-matched.json").write_text(json.dumps([matched, maybe, mostly]))
    big = [r for r in registry.values() if r["kind"] == "city" and int(r["population"] or 0) >= 10000 and r["id"][:3] != "pr/"]
    # How often the three ways have a system in common. N is a public system called after the place, C the cities served and M the map.
    for size in ("city", "town", "township"):
        ways = Counter({ways: n for (kind_, ways), n in how.items() if kind_ == size})
        both = {pair: sum(n for w, n in ways.items() if "agree" not in w and set(pair) <= set(w)) for pair in ("NC", "NM", "CM", "NCM")}
        print(size, {pair: f"{ways[pair + ' agree']} of {n}" for pair, n in both.items()}, "only the map:", ways["M"])
    print(len(active), "systems,", dict(on_tribal_land), "on tribal land.", len(matched), "places with a system,", len(maybe), "with one that may serve them,", len(mostly), "of them large,",
          len(notes), "notes,", len(entries), "dated items.", sum(r["id"] in matched for r in big), "of", len(big), "cities of 10,000 or more")


if __name__ == "__main__":
    cache = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / ".cache" / "civic" / "downloads" / "results-drinking-water"
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    build(cache)
