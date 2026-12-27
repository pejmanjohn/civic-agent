"""In which school districts the people of each town live: registry/evidence/town-districts.tsv, and registry/town-districts.json for the answers.

Land misleads. Burke County's schools have a seventh of Long View, North Carolina, and 735 of its people live there. Two other districts of Downers Grove, Illinois have
less than a twentieth of its land, and 1,405 people live in them. So this counts people: every block of the 2020 Census with its residents (PL 94-171), by its inner point
on the Census Bureau's maps of 2026 for towns and for school districts.

    python3 -I registry/town_districts.py <folder, outside the repository> [nc,az]

It fetches what isn't in the folder yet, about 1.5 GB for all states. A block counts when it has people and at least one home, or a dormitory, a prison or another place
where many live together. The Bureau changes small counts of people on purpose, so that nobody can be found, and it leaves the counts of homes as they are.

The list has every town with the federal numbers of its districts and their people, the most first: "nc/long-view<TAB>3702190:4353 3700480:735". The file for the answers
has the towns where people live in two districts or more, and all of North Carolina's in the counties that have several, with our own address of each: ["nc/burke-county", 735, "Burke County Schools"]. The name is there where a county, a
city or a town runs the schools, with the few names of system-names.json as the Bureau's map writes them. A district that has only the lower or only the upper grades says so in
the fourth part, and one that has no page here, such as the one of a military base, has an empty address, its name and its grades:
["", 1234, "San Rafael City High School District", "upper"]."""
import csv
import gzip
import io
import json
import re
import struct
import sys
import urllib.error
import urllib.request
import zipfile
from array import array
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from school_levels import level  # noqa: E402

UA = {"User-Agent": "civic-data-client/1.0"}
BLOCKS = "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/{name}/{state}2020.pl.zip"
MAPS = "https://www2.census.gov/geo/tiger/TIGER2026/{layer}/tl_2026_{fips}_{kind}.zip"
DISTRICTS, TOWNS = ("unsd", "elsd", "scsd"), ("place", "cousub")
# The Bureau's table of school spending has the numbers of these two towns of Martha's Vineyard the wrong way around. The Department of Education's directory and this map agree.
SWAPPED = {"2504650": "ma/oak-bluffs-town", "2509090": "ma/edgartown-town"}
COUNTIES_RUN = ("ak", "md", "nc", "tn", "va")
KINDS = set("school schools district unified elementary high union joint jt city county public k 12 junior senior uhsd usd consolidated independent no".split())
STRIPS = 64                                  # So many strips from south to north has the index of one area.


class Remote(io.RawIOBase):
    """A file on the web that is read in pieces. Of the redistricting files only the list of blocks is needed, a tenth of each."""

    def __init__(self, url):
        self.url, self.at = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA, method="HEAD"), timeout=60) as r:
            self.size = int(r.headers["Content-Length"])

    def seekable(self):
        return True

    def readable(self):
        return True

    def tell(self):
        return self.at

    def seek(self, n, whence=0):
        self.at = n + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, into):
        n = min(len(into), self.size - self.at)
        if n <= 0:
            return 0
        with urllib.request.urlopen(urllib.request.Request(self.url, headers={**UA, "Range": f"bytes={self.at}-{self.at + n - 1}"}), timeout=300) as r:
            body = r.read()
        if len(body) != n:
            raise OSError(f"{self.url} gave {len(body)} bytes of {n}")
        into[:n] = body
        self.at += n
        return n


def fetch(folder, state, fips, name):
    """The blocks and the maps of one state."""
    to = folder / f"{state}geo2020.zip"
    if not to.exists():
        with zipfile.ZipFile(io.BufferedReader(Remote(BLOCKS.format(name=name.replace(" ", "_"), state=state)), 1 << 20)) as z:
            info = next(i for i in z.infolist() if "geo2020" in i.filename)
            body = z.read(info)
        with zipfile.ZipFile(to.with_suffix(".part"), "w", zipfile.ZIP_DEFLATED, compresslevel=1) as z:
            z.writestr(Path(info.filename).name, body)
        to.with_suffix(".part").rename(to)
    for kind in DISTRICTS + TOWNS:
        to = folder / f"tl_2026_{fips}_{kind}.zip"
        if to.exists():
            continue
        try:
            with urllib.request.urlopen(urllib.request.Request(MAPS.format(layer=kind.upper(), fips=fips, kind=kind), headers=UA), timeout=300) as r:
                body = r.read()
        except urllib.error.HTTPError as error:
            if error.code != 404 or kind in ("unsd", "place", "cousub"):
                raise
            continue                         # Many states have no elementary or no high school districts.
        to.with_suffix(".part").write_bytes(body)
        to.with_suffix(".part").rename(to)


class Areas:
    """The areas of one map, to ask in which one a point lies. In each of these maps no two areas overlap."""

    def __init__(self, path):
        self.ids, self.names, self.grades, self.boxes, self.strips, self.last = [], [], [], [], [], 0
        self.cells = defaultdict(list)
        with zipfile.ZipFile(path) as z:
            table, shapes = (z.read(next(n for n in z.namelist() if n.endswith(end))) for end in (".dbf", ".shp"))
        for row, (box, parts) in zip(self.rows(table), self.shapes(shapes)):
            if box is None or not row["ALAND"].strip("0"):
                continue
            n, (west, south, east, north) = len(self.ids), box
            self.ids.append(row["GEOID"])
            self.names.append(row["NAME"])
            self.grades.append(level(row["LOGRADE"], row["HIGRADE"]) if "LOGRADE" in row else "")
            self.boxes.append((west, south, east, north, STRIPS / ((north - south) or 1)))
            strips = [array("d") for _ in range(STRIPS + 1)]
            for xs, ys in parts:
                for x1, y1, x2, y2 in zip(xs, ys, xs[1:], ys[1:]):
                    if y1 == y2:
                        continue
                    low, high = (y1, y2) if y1 < y2 else (y2, y1)
                    slope = (x2 - x1) / (y2 - y1)
                    for s in range(int((low - south) * self.boxes[n][4]), min(STRIPS, int((high - south) * self.boxes[n][4])) + 1):
                        strips[s].extend((low, high, x1 - y1 * slope, slope))
            self.strips.append(strips)
            for a in range(int(west * 20) - 1, int(east * 20) + 1):
                for b in range(int(south * 20) - 1, int(north * 20) + 1):
                    self.cells[a, b].append(n)

    @staticmethod
    def rows(raw):
        count, head, length = struct.unpack("<IHH", raw[4:12])
        fields, at = [], 1
        for i in range(32, head - 1, 32):
            name, size = raw[i:i + 11].split(b"\0")[0].decode(), raw[i + 16]
            fields.append((name, at, at + size))
            at += size
        for i in range(count):
            row = raw[head + i * length:head + (i + 1) * length]
            yield {name: row[a:b].decode("utf-8", "replace").strip() for name, a, b in fields if name in ("GEOID", "NAME", "ALAND", "LOGRADE", "HIGRADE")}

    @staticmethod
    def shapes(raw):
        at = 100
        while at < len(raw):
            size = struct.unpack(">i", raw[at + 4:at + 8])[0] * 2
            body = raw[at + 8:at + 8 + size]
            at += 8 + size
            if struct.unpack("<i", body[:4])[0] != 5:
                yield None, []
                continue
            box, (parts, points) = struct.unpack("<4d", body[4:36]), struct.unpack("<2i", body[36:44])
            starts = [*struct.unpack(f"<{parts}i", body[44:44 + 4 * parts]), points]
            xy = array("d", body[44 + 4 * parts:44 + 4 * parts + 16 * points])
            yield box, [(xy[2 * a:2 * b:2], xy[2 * a + 1:2 * b:2]) for a, b in zip(starts, starts[1:])]

    def has(self, n, x, y):
        west, south, east, north, scale = self.boxes[n]
        if not (west <= x <= east and south <= y <= north):
            return False
        inside, edges = False, self.strips[n][int((y - south) * scale)]
        for i in range(0, len(edges), 4):
            if edges[i] <= y < edges[i + 1] and x < edges[i + 2] + y * edges[i + 3]:
                inside = not inside
        return inside

    def find(self, x, y):
        """The number of the area, or None. The next block is mostly in the same one."""
        if self.ids and self.has(self.last, x, y):
            return self.ids[self.last]
        for n in self.cells.get((int(x * 20) - (x < 0), int(y * 20)), ()):
            if n != self.last and self.has(n, x, y):
                self.last = n
                return self.ids[n]
        return None


def count(job):
    """{town: {district: people}} of one state, by federal numbers, and the names of the districts."""
    folder, state, fips, wanted = job
    maps = {kind: Areas(path) for kind in DISTRICTS + TOWNS if (path := folder / f"tl_2026_{fips}_{kind}.zip").exists()}
    people, blocks, nowhere = defaultdict(Counter), 0, 0
    with zipfile.ZipFile(folder / f"{state}geo2020.zip") as z, z.open(z.namelist()[0]) as f:
        for line in f:
            if line[8:11] != b"750":         # Everything larger than a block.
                continue
            *_, live, homes, y, x, _, _, _ = line.rstrip(b"\r\n").split(b"|")
            live, homes = int(live), int(homes)
            # Where many people and no home are, it is a dormitory, a prison or a home for old people.
            if not live or not homes and live < 10:
                continue
            x, y = float(x), float(y)
            towns = [(kind, id) for kind in TOWNS if (id := maps[kind].find(x, y)) and (kind, id) in wanted]
            if not towns:
                continue
            blocks += 1
            theirs = [id for kind in DISTRICTS if kind in maps and (id := maps[kind].find(x, y)) and not id.endswith("99997")]
            nowhere += live if not theirs else 0
            for town in towns:
                people[town][""] += live
                for id in theirs:
                    people[town][id] += live
    names = {id: (name, grades) for kind in DISTRICTS if kind in maps for id, name, grades in zip(maps[kind].ids, maps[kind].names, maps[kind].grades)}
    return state, {town: dict(parts) for town, parts in people.items()}, names, blocks, nowhere


def plain(name):
    """Hickory City Schools and Hickory Public Schools are one, and so are Mt Airy and Mount Airy."""
    words = re.sub(r"[^a-z]+", " ", re.sub(r"\bmt\b", "mount", name.lower())).split()
    return " ".join(w for w in words if w not in ("city", "county", "public", "school", "schools", "system", "district"))


def whole(name):
    """"Rutherford County School District in Murfreesboro" and "Alhambra Unified School District (9-12)" are parts of a district on the same map."""
    return re.sub(r" ?\([^)]*\)| in [A-Z].*$| for [A-Z].*$", "", name).lower()


def core(name):
    """Billings Public Schools is Billings Elementary and Billings High on the map."""
    words = re.sub(r"[^a-z0-9]+", " ", whole(name)).split()
    return " ".join(w for w in words if w not in KINDS)


def joined(state, names, districts, runs, unnumbered, counties):
    """{number on the map: our address} for the districts that the map cuts in two, and for those whose number our lists don't have. A name has to fit exactly one."""
    ours, found = lambda lea: districts.get(lea) or runs.get(lea), {}
    same, without = defaultdict(set), defaultdict(set)
    for lea, (name, _) in names.items():
        if ours(lea):
            same[name.lower()].add(ours(lea))
    for id, name in unnumbered:
        if id.startswith(state + "/"):
            without[core(name)].add(id)
    for lea, (name, _) in names.items():
        if ours(lea) or lea.endswith("99997"):
            continue
        county = f"{state}/{re.sub(' (?:school district|public schools|schools)$', '', whole(name)).replace(' ', '-')}"
        for fit in (same[whole(name)] if whole(name) != name.lower() else (), without[core(name)], {county} & counties):
            if len(fit) == 1:
                found[lea] = next(iter(fit))
                break
    return found


def main(folder, only):
    states, towns, districts, counties, all_ = {}, {}, {}, set(), []
    for path in sorted(HERE.glob("??.csv")):
        for r in csv.DictReader(path.open(encoding="utf-8")):
            if r["kind"] == "state" and r["geoid"]:
                states[r["id"]] = r["geoid"], r["name"]
            if r["active"] == "N":
                continue
            if r["kind"] in ("city", "town") and r["geoid"]:
                towns["place" if r["kind"] == "city" else "cousub", r["geoid"]] = r["id"]
            elif r["kind"] == "county":
                counties.add(r["id"])
            elif r["kind"] == "school":
                if r["nces_id"]:
                    districts[r["nces_id"]] = r["id"]
                if r["function"] in ("Elementary and Secondary", "Elementary Only", "Secondary Only"):
                    all_.append((r["id"], r["name"], r["nces_id"]))
    fips = {id: (code, name) for id, (code, name) in states.items() if (not only or id in only) and id not in ("pr", "gu", "vi", "as", "mp")}
    folder.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda s: fetch(folder, s, *fips[s]), fips))
    runs = {r["nces_id"]: r["system"] for r in csv.DictReader((HERE / "evidence" / "school-systems.tsv").open(encoding="utf-8"), delimiter="\t")} | SWAPPED
    said = json.loads((HERE / "system-names.json").read_text(encoding="utf-8"))
    systems = defaultdict(set)               # What the files of us/services-schools call the systems of a county, a city or a town.
    for path in (HERE.parent / "places/us/services-schools/figures").glob("??.csv.gz"):
        with gzip.open(path, "rt", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                if r["measure"] == "students" and "/schools/" not in r["place"]:
                    if r["category"]:
                        systems[r["place"]].add(r["category"])
    jobs = [(folder, s, code, {k for k in towns if k[1].startswith(code)}) for s, (code, _) in sorted(fips.items(), key=lambda x: -(folder / f"{x[0]}geo2020.zip").stat().st_size)]
    held, names, parts_of, blocks, nowhere = {}, {}, {}, 0, 0
    with ProcessPoolExecutor(4) as pool:
        for state, people, theirs, n, lost in pool.map(count, jobs):
            held.update({towns[t]: parts for t, parts in people.items()})
            names.update(theirs)
            parts_of.update(joined(state, theirs, districts, runs, [(id, name) for id, name, lea in all_ if lea not in theirs], counties if state in COUNTIES_RUN else set()))
            blocks, nowhere = blocks + n, nowhere + lost
    small = {}
    with (HERE / "evidence" / "town-districts.tsv").open("w", encoding="utf-8") as out:
        out.write("town\tpeople\tdistricts\n")
        for town, parts in sorted(held.items()):
            order = sorted(((n, lea) for lea, n in parts.items() if lea), key=lambda p: (-p[0], p[1]))
            out.write(f"{town}\t{parts['']}\t{' '.join(f'{lea}:{n}' for n, lea in order)}\n")
            # A town of North Carolina in a county with several systems is here in any case, because nothing else says which one it has.
            if len(order) < 2 and len(systems[runs.get(order[0][1], "")] if order else ()) < 2:
                continue
            small[town] = []
            for n, lea in order:
                (name, grades), place = names[lea], districts.get(lea) or runs.get(lea) or parts_of.get(lea, "")
                part = "" if grades == "all" else grades
                if "/schools/" in place or not place:
                    small[town].append([place, n, name, grades] if not place else [place, n, "", part] if part else [place, n])
                    continue
                theirs = systems.get(place, set())
                own = [s for s in theirs if plain(s) == plain(name)] or (list(theirs) if len(theirs) == 1 else [])
                if theirs and len(own) != 1:
                    raise SystemExit(f"Nobody can say which system of {place} is {name}: {sorted(theirs)}")
                title = re.sub(r" School$", " Schools", own[0]) if own else ""
                title = said.get(title, title)
                small[town].append([place, n, title, part] if part else [place, n, title] if title else [place, n])
            # The map can cut one district into two that we have as one, with the same grades.
            rows = {}
            for row in small[town]:
                key = (row[0], *row[2:])
                rows[key] = [row[0], rows.get(key, row[:1] + [0])[1] + row[1], *row[2:]]
            small[town] = sorted(rows.values(), key=lambda r: -r[1])
    text = ",\n".join(f"{json.dumps(town)}: {json.dumps(parts, ensure_ascii=False, separators=(',', ':'))}" for town, parts in small.items())
    (HERE / "town-districts.json").write_text(f"{{\n{text}\n}}\n", encoding="utf-8")
    print(f"{len(held):,} towns from {blocks:,} blocks with people, {sum(len(s) > 1 for s in small.values()):,} where people live in more than one district, {nowhere:,} people in none. Joined by name:",
          {f"{names[lea][0]} ({lea})": id for lea, id in sorted(parts_of.items())}, "Without a page here:",
          sorted({f"{names[lea][0]} ({lea})" for parts in held.values() for lea in parts if lea and lea not in districts and lea not in runs and lea not in parts_of}))


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2].split(",") if len(sys.argv) > 2 else [])
