"""Look up governments in registry/<state>.csv."""
from __future__ import annotations

import csv
import json
import math
import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

FOLDER = Path(__file__).resolve().parent.parent / "registry"


@dataclass(frozen=True)
class Place:
    id: str
    name: str
    kind: str
    state: str
    counties: tuple[str, ...]
    population: int | None
    lat: float | None
    lon: float | None
    website: str
    census_id: str
    geoid: str
    nces_id: str
    function: str
    active: bool
    aka: tuple[str, ...]
    population_year: str = ""


# New York City's five counties have people and no government of their own. The Census Bureau calls them "substantially
# consolidated with the city". So every record of theirs is the city's, and nobody is asked to look for their budget.
RUN_BY = dict.fromkeys(("ny/bronx-county", "ny/kings-county", "ny/new-york-county", "ny/queens-county", "ny/richmond-county"), "ny/new-york")


LINK_KINDS = {"county": {"county", "parish", "borough"}, "city": {"city", "town", "village", "borough"}, "town": {"town", "township"}}
KIND_WORDS = set.union(*LINK_KINDS.values())
LINK_WORDS = set("city town village county parish borough township municipality of the official website site web home page visit go to s www com org net gov us external link links opens open in a new tab window click here view more info".split())


def link_names(label, town):
    """Do the words of a link name this place and nothing else? "City of Marfa, Texas" does. "Marfa Chamber" and "Stay in Marfa" don't."""
    state = place(town.state)
    words, name = re.findall("[a-z]+", label.lower()), re.findall("[a-z]+", town.name.lower())
    mentioned = (set(words) - set(name)) & KIND_WORDS
    if town.kind in LINK_KINDS and not mentioned <= LINK_KINDS[town.kind]:
        return False
    rest = [w for w in words if w not in name and w not in LINK_WORDS and w not in {*re.findall("[a-z]+", state.name.lower()), town.state}]
    own = [w for w in name if w not in LINK_WORDS] or name            # Some towns are called City or County.
    return not rest and all(w in words for w in own) and len("".join(own)) > 2


def own_site(place: Place) -> str:
    """The government's own website, or "" when the list only has its page in somebody else's directory."""
    host = lambda url: re.sub(r"^https?://(?:www\.)?|[/?#].*$", "", url.lower())
    state = places(place.state).get(place.state)
    listed = "directo" in place.website.lower() or (state and state.id != place.id and state.website and host(state.website) == host(place.website))
    return "" if listed else place.website


@lru_cache(maxsize=1)
def unsure() -> frozenset[str]:
    """The places whose address no program can vouch for: the website refuses programs, or says too little. Pages say "website" there, and not "own website"."""
    path = FOLDER / "websites" / "unsure.csv"
    return frozenset(line.partition(",")[0] for line in path.read_text(encoding="utf-8").splitlines()[1:]) if path.is_file() else frozenset()


def distance(a, b) -> float:
    """Kilometers between the middles of two places. Far away when nobody knows where one of them is."""
    if not a or not b or not a.lat or not b.lat:
        return 9e9
    y, x = float(a.lat) - float(b.lat), (float(a.lon) - float(b.lon)) * math.cos(math.radians(float(a.lat)))
    return math.hypot(x, y) * 111


def slug(text: str) -> str:
    plain = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain.replace("'", "").replace("&", " and ")).strip("-")


def states() -> list[str]:
    """Every file in the registry: 50 states, dc, the territories, tribes and us."""
    return list(_states(FOLDER, FOLDER.stat().st_mtime_ns if FOLDER.is_dir() else 0))


@lru_cache(maxsize=4)
def _states(folder, changed):
    """Read again when a file came or went. One check asks for this for every row."""
    return sorted(p.stem for p in folder.glob("*.csv") if p.stem != "changes")


def place(id: str) -> Place | None:
    return places(id.split("/")[0]).get(id)


@lru_cache(maxsize=None)
def places(state: str) -> dict[str, Place]:
    return {row["id"]: _place(row) for row in _rows(state)}


@lru_cache(maxsize=None)
def _old_ids(state):
    return {old: p.id for p in places(state).values() for old in p.aka if old != p.id}


def was(old_id: str) -> str | None:
    """The address a government has now, from an id or address it had before."""
    return _old_ids(old_id.split("/")[0] if "/" in old_id else "wa").get(old_id)


def inside(place_id: str) -> list[Place]:
    """The governments in a county, or the others in the same county as this one. Largest first."""
    here = place(place_id)
    if here is None or here.kind in ("state", "country", "tribe"):
        return []
    around = set(here.counties) or {place_id}
    found = [p for p in places(here.state).values()
             if p.id != place_id and p.active and (p.id in around or around.intersection(p.counties) or _shares_name(here, p))]
    return sorted(found, key=lambda p: (-(p.population or 0), p.id))


def _shares_name(a, b):
    """San Francisco has no county government, so nothing but the name ties its schools and its housing authority to it."""
    if a.counties or b.counties or "county" in (a.kind, b.kind):
        return False
    one, two = slug(a.name), slug(b.name)
    return any(re.search(rf"(?:^|-of-){re.escape(core)}(?:-|$)", whole) for core, whole in ((_core(one), two), (_core(two), one)) if len(core) > 2)


@lru_cache(maxsize=1)
def nicknames() -> dict[str, tuple[str, ...]]:
    """Other names people use, such as HISD, from registry/nicknames.tsv."""
    path = FOLDER / "nicknames.tsv"
    found = {}
    if path.is_file():
        with path.open(encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream, delimiter="\t"):
                if row.get("name") and place(row.get("place") or ""):
                    found.setdefault(slug(row["name"]), []).append(row["place"])
    return {name: tuple(ids) for name, ids in found.items()}


@lru_cache(maxsize=1)
def zips() -> dict[str, tuple[tuple[str, ...], bool]]:
    """The places each ZIP code area touches, the likeliest first and counties last, and whether nearly all of it is in one town.
    A ZIP code is a set of mail routes. The Census Bureau draws areas that come close. See zips.py in registry/."""
    path = FOLDER / "zips" / "areas.csv"
    if not path.is_file():
        return {}
    with path.open(encoding="utf-8", newline="") as stream:
        return {r["zip"]: (tuple(r["places"].split("|")), r["alone"] == "Y") for r in csv.DictReader(stream)}


@lru_cache(maxsize=1)
def _rows_of(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream, delimiter="\t"))


@lru_cache(maxsize=1)
def _school_pairs(folder):
    """The district lists used to draw a town’s school building, including districts that share it."""
    pairs = {(r["place"], r["schools"]) for r in _rows_of(folder / "main-schools.tsv")}
    pairs.update((r["town"], r["town"][:2] + "/schools/" + d)
                 for r in _rows_of(folder / "evidence/town-schools.tsv") for d in r["schools"].split())
    districts = json.loads((folder / "town-districts.json").read_text(encoding="utf-8"))
    pairs.update((town, d) for town, all_districts in districts.items() for d, *_ in all_districts)
    # A city can become one with its county and keep the district of the old name.
    pairs.update((r["place"], r["place"][:2] + "/schools/" + slug(r["county"]))
                 for r in _rows_of(folder / "evidence/joined-counties.tsv"))
    return pairs


def school_keeper(town, school):
    """The site can name one other keeper. Check that relationship here before accepting any of its folders."""
    here, other = place(town), place(school) if isinstance(school, str) else None
    if not here or not other or not other.active or here.state != other.state or here.kind not in ("city", "town", "county"):
        return False
    return ((town, school) in _school_pairs(FOLDER) or school in here.counties
            or (other.kind == "school" and (town in other.counties or school == f"{here.state}/schools/{town.split('/')[-1]}"))
            or (other.kind == "town" and school == town + "-town" and here.name == other.name))


@lru_cache(maxsize=1)
def _joined_names(folder):
    """Only names that might be split at an in or for, with or without the state."""
    names = {}
    for state in states():
        rows = _rows(state)
        for row in rows:
            if re.search(" (in|for) ", row["name"], re.I):
                name = slug(row["name"])
                keys = {name, f"{name}-{state}"}
                if rows[0]["id"] == state:
                    keys.add(name + "-" + slug(rows[0]["name"]))
                for key in keys:
                    names.setdefault(key, []).append(row)
    return names


def whole_names(text: str) -> list[Place]:
    if not re.search(" (in|for) ", text, re.I):
        return []
    return [_place(row) for row in _joined_names(FOLDER).get(slug(text), ())]


def find(text: str, limit: int = 8) -> list[Place]:
    """The governments a person might mean, best first."""
    exact = _by_id(text.strip().lower().strip("/"))
    if exact:
        return [exact]
    # Fuzzy matching drops “The”, but Washington has both “The Coalition for Clean Water”
    # and “Coalition for Clean Water”. Keep a unique whole name intact through lookup.
    whole = whole_names(text)
    if len(whole) == 1 and whole[0].active:
        return whole[:limit]
    code = re.fullmatch(r"\s*(\d{5})(?:-\d{4})?\s*", text)
    if code:
        touched, alone = zips().get(code[1], ((), False))
        return [p for p in map(place, touched[:1] if alone else touched[:limit]) if p]
    said = slug(text)
    if said in nicknames():
        return [place(id) for id in nicknames()[said]][:limit]
    said = ALSO_CALLED.get(said, said)
    names = {slug(_rows(s)[0]["name"]): s for s in states() if s not in ("us", "tribes") and _rows(s)}
    readings = [(said, "")]
    for name, st in [*names.items(), *((s, s) for s in names.values())]:
        if said in (name, st, f"state-of-{name}", f"{name}-state"):
            readings.append((st, st))
        elif said.endswith("-" + name) or said.endswith("-" + st):
            readings.append((said[:-len(name if said.endswith("-" + name) else st) - 1], st))
        elif said.startswith(name + "-") and said[len(name) + 1:] not in KINDS:
            readings.append((said[len(name) + 1:], st))
    best = {}
    # A county that a city runs has no row, so the city answers to its name.
    for row in _rows_of(FOLDER / "evidence" / "joined-counties.tsv"):
        for words, state in readings:
            if words == slug(row["county"]) and state in ("", row["place"][:2]):
                best[row["place"]] = (150 if state else 100, next(r for r in _rows(row["place"][:2]) if r["id"] == row["place"]))
    for words, state in readings:
        words = re.sub(r"^(?:the-)?(?:(?:city|town|village|borough|township|municipality)-of-)?", "", words)
        kind = next((k for ending, k in KINDS.items() if words.endswith("-" + ending)), "")
        for st in [state] if state else states():
            for row in _rows(st):
                if state and row["id"] == state != words:
                    continue
                score = _score(words, kind, row, st)
                if score and state:
                    score += 50
                if score > best.get(row["id"], (0,))[0]:
                    best[row["id"]] = (score, row)
    ranked = sorted(best.values(), key=lambda b: (-b[0], RANK.get(b[1]["kind"], 9),
                                                  -int(b[1]["population"] or 0), b[1]["id"]))
    if ranked and ranked[0][0] >= 90:
        ranked = [b for b in ranked if b[0] >= 60]
    return [_place(row) for _, row in ranked[:limit]]


ALSO_CALLED = {"nyc": "new-york-ny", "new-york-city": "new-york-ny", "la": "los-angeles-ca", "sf": "san-francisco-ca",
               "washington-dc": "dc", "usa": "us", "united-states": "us", "philly": "philadelphia-pa"}
KINDS = {"school-district": "school", "public-schools": "school", "schools": "school", **dict.fromkeys(("isd", "usd", "cisd", "cusd", "sd"), "school"), "county": "county",
         "parish": "county", "township": "town", "town": "town", "district": "district", "city": "city"}
RANK = {"state": 0, "country": 0, "city": 1, "county": 1, "town": 2, "tribe": 2, "school": 3, "district": 4}
SHORT = {"saint": "st", "mount": "mt", "fort": "ft"}


def _by_id(text):
    if re.fullmatch(r"[a-z]+(/[a-z0-9-]+)+|[a-z]{2}", text) and (FOLDER / f"{text.split('/')[0]}.csv").is_file():
        return place(text) or place(was(text) or "")
    return place(was(text) or "") if ":" in text else None


def _short(words):
    return "-".join(SHORT.get(w, w) for w in words.split("-"))


def _score(words, kind, row, st):
    if not words:
        return 0
    if words == st == row["id"]:
        return 110
    address = row["id"].rsplit("/", 1)[-1]
    first = words.split("-", 1)[0]
    if first[:2] not in address and first[:1] not in row["name"][:1].lower():
        return 0
    want, address, name = _short(words), _short(address), _short(slug(row["name"]))
    if want in (address, name):
        score = 100
    elif kind and kind == row["kind"] and _bare(want) in (_bare(address), _bare(name)):
        score = 95
    elif kind == row["kind"] == "school" and _core(want) in (_core(address), _core(name)):
        score = 92
    elif _bare(name) == want or _bare(address) == want:
        score = 80
    elif name.startswith(want + "-") or address.startswith(want + "-"):
        score = 60
    elif set(want.split("-")) <= set(name.split("-")) | set(address.split("-")):
        score = 40
    elif len(want) > 3 and name.startswith(want):
        score = 20
    else:
        return 0
    return score - (0 if row["active"] != "N" else 30)


def short_name(name: str) -> str:
    """'Town of Fort Davis' and 'Ft Davis ISD' both start with 'ftdavis'."""
    words = re.sub(r"^(?:city|town|village|county)-of-", "", slug(name))
    return re.sub("[^a-z]", "", _short(_core(words)))


def _core(name):
    """'houston-isd' and 'houston-independent-school-district' are both 'houston'."""
    return re.sub(r"(?:-(?:independent|unified|consolidated|community|public|city|county|town|central|union|elementary|area|regional|local|"
                  r"schools?|district|corporation|system|isd|usd|cisd|cusd|sd|housing|authority|\d+))+$", "", name)


def _bare(name):
    return re.sub(r"(?:-(?:school-district|public-schools|schools|county|parish|borough|township|town|city|district))+$",
                  "", name)


@lru_cache(maxsize=None)
def _rows(state):
    path = FOLDER / f"{state}.csv"
    if not re.fullmatch(r"[a-z]+", state) or not path.is_file():
        return []
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def _place(row):
    return Place(
        id=row["id"], name=row["name"], kind=row["kind"], state=row["id"].split("/")[0],
        counties=tuple(filter(None, row["county"].split("|"))),
        population=int(row["population"]) if row["population"] else None,
        lat=float(row["lat"]) if row["lat"] else None, lon=float(row["lon"]) if row["lon"] else None,
        website=row["website"], census_id=row["census_id"], geoid=row["geoid"], nces_id=row["nces_id"],
        function=row["function"], active=row["active"] != "N", aka=tuple(filter(None, row["aka"].split("|"))),
        population_year=row.get("population_year", ""),
    )
