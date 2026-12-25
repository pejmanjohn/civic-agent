"""Makes figures.csv and notes.json from the State Police spreadsheets named in proof.json.

Each sheet is one county. An agency is a row with its ORI number, followed by rows of counts.
PLACES says which town each municipal police ORI number belongs to.
"""
import csv
import hashlib
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
# Column letter and our name for it. K is the printed total.
COLUMNS = {"K": "", "D": "Murder", "E": "Rape", "F": "Robbery", "G": "Serious assault (Assault)",
           "H": "Burglary", "I": "Theft (Larceny)", "J": "Car and vehicle theft (Auto Theft)"}

# Municipal police ORI number to the town's address after "nj/". Most pairs are the ones places/us/results-crime
# uses for the FBI's numbers. Seven more were matched here by the agency's name and county.
PLACES = {
    "NJ0010100": "absecon", "NJ0010200": "atlantic-city", "NJ0010300": "brigantine", "NJ0010700": "egg-harbor",
    "NJ0010800": "egg-harbor-township", "NJ0011100": "galloway-township",
    "NJ0011200": "hamilton-township-atlantic-county", "NJ0011300": "hammonton", "NJ0011400": "linwood",
    "NJ0011500": "longport", "NJ0011600": "margate", "NJ0011700": "mullica-township", "NJ0011800": "northfield",
    "NJ0011900": "pleasantville", "NJ0012100": "somers-point", "NJ0012200": "ventnor-city",
    "NJ0020100": "allendale", "NJ0020200": "alpine", "NJ0020300": "bergenfield", "NJ0020400": "bogota",
    "NJ0020500": "carlstadt", "NJ0020600": "cliffside-park", "NJ0020700": "closter", "NJ0020800": "cresskill",
    "NJ0020900": "demarest", "NJ0021000": "dumont", "NJ0021100": "elmwood-park", "NJ0021200": "east-rutherford",
    "NJ0021300": "edgewater", "NJ0021400": "emerson", "NJ0021500": "englewood", "NJ0021600": "englewood-cliffs",
    "NJ0021700": "fair-lawn", "NJ0021800": "fairview", "NJ0021900": "fort-lee", "NJ0022000": "franklin-lakes",
    "NJ0022100": "garfield", "NJ0022200": "glen-rock", "NJ0022300": "hackensack", "NJ0022400": "harrington-park",
    "NJ0022500": "hasbrouck-heights", "NJ0022600": "haworth", "NJ0022700": "hillsdale", "NJ0022800": "ho-ho-kus",
    "NJ0022900": "leonia", "NJ0023000": "little-ferry", "NJ0023100": "lodi", "NJ0023200": "lyndhurst-township",
    "NJ0023300": "mahwah-township", "NJ0023400": "maywood", "NJ0023500": "midland-park", "NJ0023600": "montvale",
    "NJ0023700": "moonachie", "NJ0023800": "new-milford", "NJ0023900": "north-arlington",
    "NJ0024000": "northvale", "NJ0024100": "norwood", "NJ0024200": "oakland", "NJ0024300": "old-tappan",
    "NJ0024400": "oradell", "NJ0024500": "palisades-park", "NJ0024600": "paramus", "NJ0024700": "park-ridge",
    "NJ0024800": "ramsey", "NJ0024900": "ridgefield", "NJ0025000": "ridgefield-park", "NJ0025100": "ridgewood",
    "NJ0025200": "river-edge", "NJ0025300": "river-vale-township", "NJ0025400": "rochelle-park-township",
    "NJ0025500": "rockleigh", "NJ0025600": "rutherford", "NJ0025700": "saddle-brook-township",
    "NJ0025800": "saddle-river", "NJ0025900": "south-hackensack-township", "NJ0026000": "teaneck-township",
    "NJ0026100": "tenafly", "NJ0026200": "teterboro", "NJ0026300": "upper-saddle-river", "NJ0026400": "waldwick",
    "NJ0026500": "wallington", "NJ0026600": "washington-township-bergen-county", "NJ0026700": "westwood",
    "NJ0026800": "woodcliff-lake", "NJ0026900": "wood-ridge", "NJ0027000": "wyckoff-township",
    "NJ0030200": "beverly", "NJ0030300": "bordentown", "NJ0030400": "bordentown-township",
    "NJ0030500": "burlington", "NJ0030600": "burlington-township", "NJ0030700": "chesterfield-township",
    "NJ0030800": "cinnaminson-township", "NJ0030900": "delanco-township", "NJ0031000": "delran-township",
    "NJ0031100": "eastampton-township", "NJ0031200": "edgewater-park-township", "NJ0031300": "evesham-township",
    "NJ0031500": "florence-township", "NJ0031700": "willingboro-township", "NJ0031800": "lumberton-township",
    "NJ0031900": "mansfield-township-burlington-county", "NJ0032000": "maple-shade-township",
    "NJ0032100": "medford-township", "NJ0032200": "medford-lakes", "NJ0032300": "moorestown-township",
    "NJ0032400": "mount-holly-township", "NJ0032500": "mount-laurel-township",
    "NJ0032600": "new-hanover-township", "NJ0032700": "north-hanover-township", "NJ0032800": "palmyra",
    "NJ0032900": "pemberton", "NJ0033000": "pemberton-township", "NJ0033100": "riverside-township",
    "NJ0033200": "riverton", "NJ0033500": "springfield-township-burlington-county",
    "NJ0033800": "westampton-township", "NJ0040100": "audubon", "NJ0040200": "audubon-park",
    "NJ0040300": "barrington", "NJ0040400": "bellmawr", "NJ0040500": "berlin", "NJ0040600": "berlin-township",
    "NJ0040700": "brooklawn", "NJ0040800": "camden", "NJ0040900": "chesilhurst", "NJ0041000": "clementon",
    "NJ0041100": "collingswood", "NJ0041200": "cherry-hill-township", "NJ0041300": "gibbsboro",
    "NJ0041400": "gloucester-city", "NJ0041500": "gloucester-township", "NJ0041600": "haddon-township",
    "NJ0041700": "haddonfield", "NJ0041800": "haddon-heights", "NJ0041900": "hi-nella",
    "NJ0042000": "laurel-springs", "NJ0042100": "lawnside", "NJ0042200": "lindenwold", "NJ0042300": "magnolia",
    "NJ0042400": "merchantville", "NJ0042500": "mount-ephraim", "NJ0042600": "oaklyn",
    "NJ0042700": "pennsauken-township", "NJ0042800": "pine-hill", "NJ0043000": "runnemede",
    "NJ0043100": "somerdale", "NJ0043200": "stratford", "NJ0043300": "tavistock",
    "NJ0043400": "voorhees-township", "NJ0043500": "waterford-township", "NJ0043600": "winslow-township",
    "NJ0043700": "woodlynne", "NJ0050100": "avalon", "NJ0050200": "cape-may", "NJ0050300": "cape-may-point",
    "NJ0050500": "lower-township", "NJ0050600": "middle-township", "NJ0050700": "north-wildwood",
    "NJ0050800": "ocean-city", "NJ0050900": "sea-isle", "NJ0051000": "stone-harbor", "NJ0051200": "west-cape-may",
    "NJ0051300": "west-wildwood", "NJ0051400": "wildwood", "NJ0051500": "wildwood-crest",
    "NJ0060100": "bridgeton", "NJ0061000": "millville", "NJ0061400": "vineland",
    "NJ0070100": "belleville-township", "NJ0070200": "bloomfield-township", "NJ0070300": "caldwell",
    "NJ0070400": "fairfield-township-essex-county", "NJ0070500": "cedar-grove-township",
    "NJ0070600": "east-orange", "NJ0070700": "essex-fells", "NJ0070800": "glen-ridge",
    "NJ0070900": "irvington-township", "NJ0071000": "livingston-township", "NJ0071100": "maplewood-township",
    "NJ0071200": "millburn-township", "NJ0071300": "montclair-township", "NJ0071500": "north-caldwell",
    "NJ0071600": "nutley-township", "NJ0071700": "orange-city-township", "NJ0071800": "roseland",
    "NJ0071900": "south-orange-village", "NJ0072000": "verona-township", "NJ0072100": "west-caldwell-township",
    "NJ0072200": "west-orange-township", "NJ0080100": "clayton", "NJ0080200": "deptford-township",
    "NJ0080300": "east-greenwich-township", "NJ0080400": "elk-township",
    "NJ0080500": "franklin-township-gloucester-county", "NJ0080600": "glassboro",
    "NJ0080700": "greenwich-township-gloucester-county", "NJ0080800": "harrison-township",
    "NJ0080900": "logan-township", "NJ0081000": "mantua-township",
    "NJ0081100": "monroe-township-gloucester-county", "NJ0081400": "paulsboro", "NJ0081500": "pitman",
    "NJ0081600": "south-harrison-township", "NJ0081700": "swedesboro",
    "NJ0081800": "washington-township-gloucester-county", "NJ0082000": "west-deptford-township",
    "NJ0082100": "westville", "NJ0082200": "woodbury", "NJ0082300": "woodbury-heights",
    "NJ0082400": "woolwich-township", "NJ0090100": "bayonne", "NJ0090200": "east-newark",
    "NJ0090300": "guttenberg", "NJ0090400": "harrison", "NJ0090500": "hoboken", "NJ0090600": "jersey-city",
    "NJ0090700": "kearny", "NJ0090800": "north-bergen-township", "NJ0090900": "secaucus",
    "NJ0091000": "union-city", "NJ0091100": "weehawken-township", "NJ0091200": "west-new-york",
    "NJ0100400": "califon", "NJ0100500": "clinton", "NJ0100600": "clinton-township",
    "NJ0100700": "delaware-township", "NJ0100900": "flemington",
    "NJ0101000": "franklin-township-hunterdon-county", "NJ0101100": "frenchtown", "NJ0101400": "high-bridge",
    "NJ0101500": "holland-township", "NJ0101700": "lambertville", "NJ0101900": "lebanon-township",
    "NJ0102100": "raritan-township", "NJ0102200": "readington-township", "NJ0102400": "tewksbury-township",
    "NJ0102600": "west-amwell-township", "NJ0110100": "east-windsor-township", "NJ0110200": "ewing-township",
    "NJ0110300": "hamilton-township-mercer-county", "NJ0110400": "hightstown", "NJ0110500": "hopewell",
    "NJ0110600": "hopewell-township-mercer-county", "NJ0110700": "lawrence-township-mercer-county",
    "NJ0110800": "pennington", "NJ0111000": "princeton", "NJ0111100": "trenton",
    "NJ0111200": "robbinsville-township", "NJ0111300": "west-windsor-township", "NJ0120100": "carteret",
    "NJ0120200": "cranbury-township", "NJ0120300": "dunellen", "NJ0120400": "east-brunswick-township",
    "NJ0120500": "edison-township", "NJ0120600": "helmetta", "NJ0120700": "highland-park",
    "NJ0120800": "jamesburg", "NJ0120900": "old-bridge-township", "NJ0121000": "metuchen",
    "NJ0121100": "middlesex", "NJ0121200": "milltown", "NJ0121300": "monroe-township-middlesex-county",
    "NJ0121400": "new-brunswick", "NJ0121500": "north-brunswick-township", "NJ0121600": "perth-amboy",
    "NJ0121700": "piscataway-township", "NJ0121800": "plainsboro-township", "NJ0121900": "sayreville",
    "NJ0122000": "south-amboy", "NJ0122100": "south-brunswick-township", "NJ0122200": "south-plainfield",
    "NJ0122300": "south-river", "NJ0122400": "spotswood", "NJ0122500": "woodbridge-township",
    "NJ0130100": "allenhurst", "NJ0130200": "allentown", "NJ0130300": "asbury-park",
    "NJ0130400": "colts-neck-township", "NJ0130500": "atlantic-highlands", "NJ0130600": "avon-by-the-sea",
    "NJ0130700": "belmar", "NJ0130800": "bradley-beach", "NJ0130900": "brielle", "NJ0131000": "deal",
    "NJ0131100": "eatontown", "NJ0131200": "englishtown", "NJ0131300": "fair-haven", "NJ0131500": "freehold",
    "NJ0131600": "freehold-township", "NJ0131700": "highlands", "NJ0131800": "holmdel-township",
    "NJ0131900": "howell-township", "NJ0132000": "interlaken", "NJ0132100": "keansburg", "NJ0132200": "keyport",
    "NJ0132300": "little-silver", "NJ0132400": "loch-arbour", "NJ0132500": "long-branch",
    "NJ0132600": "manalapan-township", "NJ0132700": "manasquan", "NJ0132800": "marlboro-township",
    "NJ0132900": "matawan", "NJ0133000": "aberdeen-township", "NJ0133100": "middletown-township",
    "NJ0133300": "monmouth-beach", "NJ0133400": "neptune-township", "NJ0133500": "neptune-city",
    "NJ0133600": "tinton-falls", "NJ0133700": "ocean-township-monmouth-county", "NJ0133800": "oceanport",
    "NJ0133900": "hazlet-township", "NJ0134000": "red-bank", "NJ0134200": "rumson", "NJ0134300": "sea-bright",
    "NJ0134400": "sea-girt", "NJ0134500": "shrewsbury", "NJ0134800": "spring-lake",
    "NJ0134900": "spring-lake-heights", "NJ0135000": "union-beach", "NJ0135200": "wall-township",
    "NJ0135300": "west-long-branch", "NJ0140100": "boonton", "NJ0140200": "boonton-township",
    "NJ0140300": "butler", "NJ0140400": "chatham", "NJ0140500": "chatham-township", "NJ0140600": "chester",
    "NJ0140700": "chester-township", "NJ0140800": "denville-township", "NJ0140900": "dover",
    "NJ0141000": "east-hanover-township", "NJ0141100": "florham-park", "NJ0141200": "hanover-township",
    "NJ0141300": "harding-township", "NJ0141400": "jefferson-township", "NJ0141500": "kinnelon",
    "NJ0141600": "lincoln-park", "NJ0141700": "madison", "NJ0141800": "mendham", "NJ0141900": "mendham-township",
    "NJ0142000": "mine-hill-township", "NJ0142100": "montville-township", "NJ0142200": "morris-township",
    "NJ0142300": "morris-plains", "NJ0142400": "morristown", "NJ0142500": "mountain-lakes",
    "NJ0142600": "mount-arlington", "NJ0142700": "mount-olive-township", "NJ0142800": "netcong",
    "NJ0142900": "parsippany-troy-hills-township", "NJ0143000": "long-hill-township",
    "NJ0143100": "pequannock-township", "NJ0143200": "randolph-township", "NJ0143300": "riverdale",
    "NJ0143400": "rockaway", "NJ0143500": "rockaway-township", "NJ0143600": "roxbury-township",
    "NJ0143800": "washington-township-morris-county", "NJ0143900": "wharton", "NJ0150200": "bay-head",
    "NJ0150300": "beach-haven", "NJ0150400": "beachwood", "NJ0150500": "berkeley-township",
    "NJ0150600": "brick-township", "NJ0150700": "toms-river-township", "NJ0150900": "harvey-cedars",
    "NJ0151000": "island-heights", "NJ0151100": "jackson-township", "NJ0151200": "lacey-township",
    "NJ0151300": "lakehurst", "NJ0151400": "lakewood-township", "NJ0151500": "lavallette",
    "NJ0151600": "little-egg-harbor-township", "NJ0151700": "long-beach-township",
    "NJ0151800": "manchester-township", "NJ0151900": "mantoloking", "NJ0152000": "ocean-township-ocean-county",
    "NJ0152100": "ocean-gate", "NJ0152200": "pine-beach", "NJ0152300": "plumsted-township",
    "NJ0152400": "point-pleasant", "NJ0152500": "point-pleasant-beach", "NJ0152600": "seaside-heights",
    "NJ0152700": "seaside-park", "NJ0152800": "ship-bottom", "NJ0152900": "south-toms-river",
    "NJ0153000": "stafford-township", "NJ0153100": "surf-city", "NJ0153200": "tuckerton",
    "NJ0153300": "barnegat-township", "NJ0160100": "bloomingdale", "NJ0160200": "clifton", "NJ0160300": "haledon",
    "NJ0160400": "hawthorne", "NJ0160500": "little-falls-township", "NJ0160600": "north-haledon",
    "NJ0160700": "passaic", "NJ0160800": "paterson", "NJ0160900": "pompton-lakes", "NJ0161000": "prospect-park",
    "NJ0161100": "ringwood", "NJ0161200": "totowa", "NJ0161300": "wanaque", "NJ0161400": "wayne-township",
    "NJ0161500": "west-milford-township", "NJ0161600": "woodland-park", "NJ0170200": "elmer",
    "NJ0170400": "lower-alloways-creek-township", "NJ0170500": "pennsville-township", "NJ0170800": "penns-grove",
    "NJ0171200": "salem", "NJ0171300": "carneys-point-township", "NJ0171500": "woodstown",
    "NJ0180100": "bedminster-township", "NJ0180200": "bernards-township", "NJ0180300": "bernardsville",
    "NJ0180400": "bound-brook", "NJ0180500": "branchburg-township", "NJ0180600": "bridgewater-township",
    "NJ0180700": "far-hills", "NJ0180800": "franklin-township-somerset-county",
    "NJ0180900": "green-brook-township", "NJ0181000": "hillsborough-township", "NJ0181100": "manville",
    "NJ0181300": "montgomery-township", "NJ0181400": "north-plainfield", "NJ0181500": "peapack-and-gladstone",
    "NJ0181600": "raritan", "NJ0181800": "somerville", "NJ0181900": "south-bound-brook",
    "NJ0182000": "warren-township", "NJ0182100": "watchung", "NJ0190200": "andover-township",
    "NJ0190400": "byram-township", "NJ0190600": "franklin", "NJ0190900": "hamburg",
    "NJ0191100": "hardyston-township", "NJ0191200": "hopatcong", "NJ0191500": "newton", "NJ0191600": "ogdensburg",
    "NJ0191800": "sparta-township", "NJ0191900": "stanhope", "NJ0192200": "vernon-township",
    "NJ0200100": "berkeley-heights-township", "NJ0200200": "clark-township", "NJ0200300": "cranford-township",
    "NJ0200400": "elizabeth", "NJ0200500": "fanwood", "NJ0200600": "garwood", "NJ0200700": "hillside-township",
    "NJ0200800": "kenilworth", "NJ0200900": "linden", "NJ0201000": "mountainside", "NJ0201100": "new-providence",
    "NJ0201200": "plainfield", "NJ0201300": "rahway", "NJ0201400": "roselle", "NJ0201500": "roselle-park",
    "NJ0201600": "scotch-plains-township", "NJ0201700": "springfield-township-union-county",
    "NJ0201800": "summit", "NJ0201900": "union-township-union-county", "NJ0202000": "westfield",
    "NJ0202100": "winfield-township", "NJ0210200": "alpha", "NJ0210300": "belvidere",
    "NJ0210400": "blairstown-township", "NJ0210700": "greenwich-township-warren-county",
    "NJ0210800": "hackettstown", "NJ0211200": "independence-township", "NJ0211500": "lopatcong-township",
    "NJ0211600": "mansfield-township-warren-county", "NJ0211700": "oxford-township", "NJ0211900": "phillipsburg",
    "NJ0212000": "pohatcong-township", "NJ0212100": "washington",
    "NJ0212200": "washington-township-warren-county", "NJNPD0000": "newark",
}


def sheets(data):
    book = zipfile.ZipFile(io.BytesIO(data))
    shared = [""]
    shared = ["".join(t.text or "" for t in item.iter(NS + "t"))
              for item in ET.fromstring(book.read("xl/sharedStrings.xml"))]
    targets = {r.get("Id"): r.get("Target") for r in ET.fromstring(book.read("xl/_rels/workbook.xml.rels"))}
    for sheet in ET.fromstring(book.read("xl/workbook.xml")).iter(NS + "sheet"):
        target = targets[sheet.get(REL)].lstrip("/")
        rows = []
        for row in ET.fromstring(book.read(target if target.startswith("xl/") else "xl/" + target)).iter(NS + "row"):
            cells = {}
            for c in row.findall(NS + "c"):
                v = c.find(NS + "v")
                text = v.text if v is not None else "".join(t.text or "" for t in c.iter(NS + "t"))
                if c.get("t") == "s":
                    text = shared[int(text)]
                if text:
                    cells[re.sub(r"\d", "", c.get("r"))] = text.strip()
            rows.append(cells)
        yield sheet.get("name"), rows


def read(data):
    """Agencies by ORI, and each county's printed total with what its agencies add up to."""
    agencies, counties = {}, {}
    for name, rows in sheets(data):
        who, county, here = None, False, {}
        for cells in rows:
            first, second = cells.get("A", ""), cells.get("B", "")
            if re.fullmatch(r"NJ\w{7}", first):
                who, county = first, False
            elif second.startswith("County Totals"):
                who, county = None, True
            elif second == "Number of Offenses":
                counts = {k: int(cells[k]) for k in COLUMNS}
                assert counts["K"] == sum(v for k, v in counts.items() if k != "K"), (name, who, counts)
                if county:
                    counties[name] = (counts, here)
                    county = False
                elif who:
                    # A block printed twice in a row is read once.
                    assert who not in agencies or agencies[who][0] == counts, who
                    agencies[who] = here[who] = (counts, cells["L"])
    return agencies, counties


def main():
    proof = json.loads((HERE / "proof.json").read_text())
    figures, state_police, short = [], {}, 0      # county and year: the State Police's crimes, and the county's
    for doc in proof["documents"]:
        year = doc["id"][-4:]
        request = urllib.request.Request(doc["url"], headers={"User-Agent": "civic-data-client/1.0"})
        with urllib.request.urlopen(request, timeout=120) as answer:
            data = answer.read()
        assert hashlib.sha256(data).hexdigest() == doc["sha256"], "The file changed: " + doc["url"]
        agencies, counties = read(data)
        found = []
        for ori, short_name in PLACES.items():
            place = "nj/" + short_name
            if ori in agencies:
                counts, months = agencies[ori]
                if months == "12":
                    found.append((place, "police", counts, doc["id"]))
                else:
                    short += 1
        for name, (counts, here) in counties.items():
            if name == "State Police":
                continue
            place = "nj/" + name.lower().replace(" ", "-") + "-county"
            if any(counts[k] != sum(c[0][k] for c in here.values()) for k in COLUMNS):
                print("left out, total is not the sum of its agencies:", place, year)
                continue
            troopers = {ori: row for ori, row in here.items() if "SP" in ori}
            if any(months != "12" for _, months in troopers.values()):
                continue      # In 2021 each county's total holds only five months of the State Police.
            found.append((place, "county", counts, doc["id"]))
            state_police[place, year] = sum(c["K"] for c, _ in troopers.values()) if troopers else None, counts["K"]
        for place, kind, counts, source in found:
            measure = "county_offenses" if kind == "county" else "police_offenses"
            for column, category in COLUMNS.items():
                figures.append([place, measure, category, "calendar_year", year, counts[column], "final", "", source])
    figures.sort(key=lambda r: (r[0], r[1], r[4], r[2]))
    with open(HERE / "figures.csv", "w", newline="") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow("place,measure,category,period_type,period,value,status,through,doc".split(","))
        writer.writerows(figures)
    notes = []
    for (place, year), (troopers, _) in sorted(state_police.items()):
        if year in ("2022", "2023") and troopers is None:
            before, total = state_police.get((place, "2020"), (None, 0))
            says = "This county total has no State Police numbers."
            if before is not None:
                says += f" In 2020 they were {before:,} of its {total:,} crimes. The 2019 and 2020 totals had them, so don't compare across that change."
            elif (place, "2020") in state_police:
                says += " Neither do the totals for 2019 and 2020."
            notes.append({"place": place, "measure": "county_offenses", "category": "", "period": year,
                          "kind": "other" if before is None else "moved", "note": says})
    # A town far below both the year before and the year after is kept as filed, with a warning.
    totals = {(r[0], r[4]): r[5] for r in figures if r[1] == "police_offenses" and not r[2]}
    for (place, year), value in sorted(totals.items()):
        near = [totals.get((place, str(int(year) + step))) for step in (-1, 1)]
        if all(n is not None and n >= 100 and value * 2 < n for n in near):
            notes.append({"place": place, "measure": "police_offenses", "category": "", "period": year, "kind": "as_filed",
                          "note": "Less than half of both the year before and the year after. It is what the State Police file shows."})
    for place, category, year in (("nj/jersey-city", "Burglary", "2021"), ("nj/lakewood-township", "Theft (Larceny)", "2021"),
                                  ("nj/lakewood-township", "Theft (Larceny)", "2022"), ("nj/toms-river-township", "", "2022")):
        notes.append({"place": place, "measure": "police_offenses", "category": category, "period": year, "kind": "as_filed",
                      "note": f"The 2021 count is far below the years around it{', so the rise to ' + year + ' looks larger than it was' if year > '2021' else ''}. It is what the State Police file shows."})
    (HERE / "notes.json").write_text(json.dumps(notes, indent=1) + "\n")
    print(len(figures), "figures,", len({r[0] for r in figures}), "places,", short, "short agency years left out,", len(notes), "notes")


if __name__ == "__main__":
    main()
