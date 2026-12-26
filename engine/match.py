"""./civic match: which place each row of an official table is about.

In this order: the publisher's number, where somebody official printed it beside one we know. Then the name together with its
kind and its county. A name alone counts only when no second place, and no second row, has it. Everything else stays open, with
the likeliest places beside it.

The rows that are sure teach it the rest: which part of the table's own number is the county, which is the kind, and which is
the number a state gave a school district. A number that says another place than the name leaves the row open, too."""
from __future__ import annotations

import csv
import hashlib
import json
import re
import shlex
import sys
import tempfile
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from functools import lru_cache
from itertools import islice
from pathlib import Path

from engine import documents, next as hand, online, registry, source
from engine.online import joined, shown_name
from engine.rows import _orders

KINDS = ("county", "city", "town", "school", "district")
ENOUGH = 8           # Sure rows needed before a number is believed,
AGREE = .97          # and the share of them that has to say the same.
MOSTLY = .8          # Enough for a county, which every one of its rows says again. Some names belong to a place we don't have.

# How publishers shorten the words of a name. Their names and ours are both written out before they are compared.
SHORT = {
    "isd": "independent school district", "cisd": "consolidated independent school district", "csd": "community school district", "cusd": "community unified school district", "ccsd": "community consolidated school district",
    "chsd": "community high school district", "uhsd": "union high school district", "hsd": "high school district", "usd": "unified school district", "jusd": "joint unified school district", "sd": "school district", "jvsd": "joint vocational school district",
    "ccd": "community college district", "jr": "junior", "coll": "college", "elem": "elementary", "el": "elementary", "hs": "high school", "sch": "school", "schs": "schools", "schl": "school", "unif": "unified", "unit": "unified", "cons": "consolidated", "consol": "consolidated",
    "comm": "community", "cmty": "community", "jt": "joint", "un": "union", "reg": "regional", "regl": "regional", "cent": "central", "ctl": "central", "ind": "independent", "indep": "independent",
    "dist": "district", "distr": "district", "dst": "district", "co": "county", "cty": "county", "cnty": "county", "twp": "township", "twsp": "township", "tp": "township", "boro": "borough", "vlg": "village", "vil": "village", "vill": "village",
    "st": "saint", "ste": "sainte", "mt": "mount", "mtn": "mountain", "ft": "fort", "pt": "point", "spgs": "springs", "spg": "spring", "hts": "heights", "hgts": "heights", "jct": "junction", "lk": "lake", "vly": "valley", "gr": "grove", "bch": "beach",
    "n": "north", "s": "south", "e": "east", "w": "west", "no": "north", "so": "south", "nw": "northwest", "ne": "northeast", "sw": "southwest", "se": "southeast",
    "fpd": "fire protection district", "rfpd": "rural fire protection district", "swcd": "soil water conservation district", "rfd": "rural fire district", "est": "estate", "maint": "maintenance", "fd": "fire district", "prot": "protection", "protec": "protection", "pro": "protection", "pkd": "park district", "pk": "park", "lib": "library", "lbry": "library", "libr": "library", "cem": "cemetery", "san": "sanitary",
    "hosp": "hospital", "mosq": "mosquito", "abate": "abatement", "wtr": "water", "swr": "sewer", "drng": "drainage", "drn": "drainage", "ud": "utility district", "mud": "municipal utility district", "pud": "public utility district", "rud": "road utility district",
    "wcid": "water control and improvement district", "fwsd": "fresh water supply district", "mmd": "municipal management district", "lid": "levee improvement district", "util": "utility", "imp": "improvement", "impr": "improvement", "impt": "improvement", "improv": "improvement",
    "auth": "authority", "svc": "service", "svcs": "service", "serv": "service", "services": "service", "mun": "municipal", "muni": "municipal", "pub": "public", "rec": "recreation", "metro": "metropolitan", "conserv": "conservation", "irrig": "irrigation", "recl": "reclamation",
    "mgmt": "management", "ctr": "center", "gen": "general", "transp": "transportation", "emer": "emergency", "emerg": "emergency", "assn": "association", "servs": "service", "vets": "veterans", "amb": "ambulance", "arpt": "airport", "ltg": "lighting", "cnsv": "conservation", "abt": "abatement", "prev": "prevention", "mtd": "mass transit district", "jcd": "junior college district", "dd": "drainage district", "hd": "hospital district", "wid": "water improvement district", "wd": "water district", "wa": "water authority", "ra": "river authority", "sud": "special utility district", "fcd": "flood control district", "crd": "conservation and reclamation district", "wcd": "water conservation district", "gwcd": "groundwater conservation district", "dis": "district", "fst": "forest", "prsv": "preserve", "id": "improvement district", "msd": "municipal school district", "utilities": "utility", "val": "valley", "counties": "county", "healthcare": "health care", "jpa": "joint powers authority", "dept": "department", "sheriffs": "sheriff",
}
# The same letters are something else in another state.
ESD = {"tx": "emergency service district", "il": "elementary school district", "az": "elementary school district", "ca": "elementary school district", "or": "education service school district", "wa": "educational service school district"}
OF_COUNTY = r"^(\S+ .+?) ?of ([A-Z][\w .]+ County)$"
NUMBERS = {"i": "1", "ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7", "viii": "8", "ix": "9", "x": "10"}
LITTLE = {"the", "of", "and", "total", "totals"}
# Words that say what a place is, and not which one.
SAYS_KIND = {"county": {"county", "parish"}, "city": {"city", "village", "borough", "municipality", "town"}, "town": {"township", "town", "charter"}, "district": {"district", "number"},
             "school": {"school", "schools", "district", "public", "independent", "unified", "community", "consolidated", "central", "union", "joint", "area", "regional", "local", "city", "county", "elementary", "high", "exempted", "village", "corporation", "corp",
                        "department", "education", "system", "number", "cooperative", "enlarged", "free", "common", "township", "borough", "town", "reorganized", "r", "junior"}}
# Words of a special district's name that its own papers leave out half the time.
SOFT = {"protection", "public", "service", "community", "county", "special", "municipal", "township", "rural", "area", "maintenance", "joint"}
DOES = {"fire", "library", "park", "water", "sewer", "sanitary", "cemetery", "road", "highway", "hospital", "mosquito", "utility", "drainage", "levee", "improvement", "conservation", "irrigation", "airport", "transit", "port", "health", "housing", "authority", "ambulance", "emergency",
        "sanitation", "recreation", "metropolitan", "protection", "reclamation", "management"}
# Those that no town has in its name. Deer Park and Port Republic are cities.
ONLY_DISTRICTS = {"district", "authority", "cemetery", "mosquito", "sanitary", "irrigation", "drainage", "levee", "utility", "reclamation", "ambulance", "library", "agency", "commission", "protection", "vector", "extension"}
RUN_BY = "the name of the schools that a city or county runs"
LEFT_ALONE = ("another kind of place", "a total", "you said no")
NEXT_DOOR = 130      # Kilometers between the middles of two counties that one district can reach across.
TYPES = {"c": "city", "v": "city", "b": "city", "t": "town", "city": "city", "cities": "city", "village": "city", "villages": "city", "borough": "city", "municipality": "city", "town": "town", "towns": "town", "township": "town", "county": "county", "counties": "county", "parish": "county", "special": "district"}
POLICE = {"police", "department", "sheriff", "office", "bureau"}
# Of each group a name has one. An elementary district isn't the unified one that shares its name.
APART = ({"elementary", "high", "unified"}, {"city", "local", "exempted"}, {"city", "township", "village", "borough", "town"}, {"north", "south", "east", "west"}, {"college", "elementary", "unified", "high"})


@dataclass
class Row:
    code: str
    name: str
    county: str = ""
    kind: str = ""
    place: str = ""
    how: str = ""
    near: list = field(default_factory=list)
    was: str = ""            # The place it had before somebody said no.
    size: float = 0          # Its first number, when proof.json says which column that is. The largest open row is asked about first.


@dataclass
class _Read:
    """What a row's name says, once it is written out."""
    words: list
    county: str = ""         # a county named inside it, such as "Lake Local - Wood County"
    police: bool = False


def _tokens(text) -> list[str]:
    plain = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode().lower().replace("'", "")
    plain = re.sub(r"\b(\d+)-?j\b", r"\1", plain)            # 27J is district 27, in more than one county.
    plain = re.sub(r"(\d)-([a-z])\b", r"\1\2", re.sub(r"\bc ?& ?rd\b", "crd", plain)).replace("&", " and ")
    found = []
    for word in re.findall(r"[a-z]+|\d+[a-z]?(?![a-z0-9])|\d+", re.sub(r"\bnos?\b\.? ?(?=\d)|#", " ", plain)):
        found += SHORT[word].split() if word in SHORT else [word.lstrip("0") or "0"] if word[0].isdigit() else [word]
    if len(found) > 1 and found[-1] in NUMBERS:
        found[-1] = NUMBERS[found[-1]]
    return [_single(w) for w in found if w not in LITTLE] or found


def _single(word) -> str:
    """Park & Rec and Parks and Recreation are the same. Dallas loses its s on both sides, so nothing is lost."""
    return word[:-1] if len(word) > 4 and word[-1] == "s" and word[-2] not in "su" else word


def _key_of(words) -> str:
    """Written together, because Dubois is Du Bois and Lagrange is La Grange."""
    return _single("".join(words))


def _core(words, kind) -> tuple[str, ...]:
    """The words that say which one it is. A name made only of kind words keeps them all, such as Union City."""
    return tuple(w for w in words if w not in SAYS_KIND[kind]) or tuple(words)


def _loose(words) -> str:
    """Without the words that come and go. "Cons" can be consolidated or conservation."""
    return "".join(sorted("cons" if w in ("consolidated", "conservation") else w for w in words if w not in SOFT and w not in SAYS_KIND["district"]))


def _numbers(words) -> set[str]:
    return {w for w in words if w[0].isdigit()}


class _Places:
    """Every place of one state, found by the words of its name."""

    def __init__(self, state: str):
        self.state, self.of, self.words = state, {}, {}
        self.by_name, self.by_loose, self.by_word, self.by_number = defaultdict(set), defaultdict(set), defaultdict(set), defaultdict(set)
        for p in registry.places(state).values():
            if p.kind not in KINDS or p.active is False:
                continue
            self.of[p.id] = p
            self.words[p.id] = _tokens(re.sub(r"\([^)]*\)", " ", p.name))
            others = re.findall(r"\(([A-Za-z .'-]+)\)", p.name) + [m[1] for m in re.finditer(OF_COUNTY, p.name)]            # San Buenaventura (Ventura), Belmont FWSD 1 of Denton County
            for words in [self.words[p.id], *map(_tokens, others)]:
                core = _core(words, p.kind)
                named = [w for w in core if not w[0].isdigit()]
                for key in {_key_of(core)} | ({_key_of(named)} if p.kind == "school" else set()) - {""}:
                    self.by_name[p.kind, key].add(p.id)
                for word in core:
                    self.by_word[p.kind, word].add(p.id)
            for number in _numbers(self.words[p.id]):
                self.by_number[p.kind, number].add(p.id)
            if p.kind == "district":
                for some in (self.words[p.id], [w for w in self.words[p.id] if not w[0].isdigit()]):
                    self.by_loose[_loose(some)].add(p.id)
        self.counties = {"".join(_core(self.words[id], "county")): id for id, p in self.of.items() if p.kind == "county"}
        self.within = defaultdict(set)
        self.is_in = {id: set(p.counties) or ({id} if p.kind == "county" else set()) for id, p in self.of.items()}

        for id, counties in self.is_in.items():
            for county in ("", *counties):
                self.within[self.of[id].kind, county].add(id)

        # Where a city or a county runs the schools, they have no address of their own, and their numbers belong to it.
        self.runs = defaultdict(set)
        with (registry.FOLDER / "evidence" / "dependent-schools.tsv").open(encoding="utf-8", newline="") as stream:
            for row in csv.DictReader(stream, delimiter="\t"):
                # A county's community college or its charter for young people in custody isn't what a neighbor calls its schools.
                if row["parent"] in self.of and not re.search(r"\b(?:academy|charter|colleges?|coll|institute|technical)\b", row["name"], re.I):
                    self.runs[_key_of(_core(_tokens(row["name"]), "school"))].add(row["parent"])

    def county(self, text) -> str:
        return self.counties.get("".join(_core(_tokens(text), "county")), "") if re.search("[A-Za-z]", text) else ""


@lru_cache(maxsize=4)
def _places(state):
    return _Places(state)


def _read_name(row, world) -> _Read:
    """Take the row's own number and its county out of its name."""
    text = re.sub(r"(?i)\bESD\b", ESD.get(world.state, "ESD"), re.sub(r"\b([A-Z]*ISD)[a-z]\b", r"\1", row.name))              # Texas writes "Big Sandy ISDa" and "ISDb".
    text = re.sub(r"(\d)-1/2\b", r"\1-5", text)            # 143-1/2 is what others write as 143-5.
    text = re.sub(r"(?i)\bst(?=\.? (?:ltg|light))", "street", text)
    if len(row.code) > 2 and row.code in text and text != row.code:
        text = text.replace(row.code, " ")
    of = re.search(OF_COUNTY, text)
    if of and world.county(of[2]):
        return _Read(_tokens(of[1]), world.county(of[2]))
    text = re.sub(r"^\s*(?:[A-Z]{2,4} )?\d{2,}[A-Z]?\s*[-:]\s+(?=[A-Za-z.]{2})", "", text)            # "LEA 010 - Alamance-Burlington Schools"
    county, tail = "", re.search(r"(?:\s-\s|[\[(])\s*([A-Za-z .']{3,30}?)\s*[\])]?\s*$", re.sub(r"\(\s*\)", " ", text))
    if tail:
        county = world.county(tail[1])
        text = re.sub(r"\(\s*\)", " ", text)[:tail.start()] if county else text
    short = re.fullmatch(r"\s*([UEH]) (\d+[A-Z]?(?:-5)?)\s*", text)                       # Illinois writes "U 10" for a unit district.
    words = [{"U": "unified", "E": "elementary", "H": "high"}[short[1]], "school", *_tokens(short[2])] if short else _tokens(re.sub(r"[\[(][^\])]*[\])]", " ", text) or text) or _tokens(text)
    police = bool({"police", "sheriff"} & set(words))
    if police:
        words = [w for w in words if w not in POLICE] + ["county"] * ("sheriff" in words and "county" not in words)
    return _Read(words, county, police)


def _typed_kind(row) -> str:
    """The kind of place that the row's type column says in so many words."""
    typed = set(_tokens(row.kind)) | set(row.kind.lower().split())
    return "school" if typed & {"school", "schools", "college"} else next((TYPES[w] for w in [row.kind.strip().lower(), *sorted(typed)] if w in TYPES), "")


def _worded_kind(words) -> str:
    """The kind that the name itself says."""
    has = set(words)
    if has & {"school", "schools", "unified", "college"}:
        return "school"
    if has & ONLY_DISTRICTS or len(has & DOES) > 1 or len(words) > 1 and words[-1] in ("road", "fire", "sewer", "hospital", "recreation"):
        return "district"
    return {"county": "county", "parish": "county", "township": "town", "village": "city", "borough": "city"}.get(words[-1] if words else "", "")


def _fits(mine, theirs) -> bool:
    """Two names that share their own words can still say different things: an elementary and a unified district, or two numbers."""
    mine, theirs = set(mine), set(theirs)
    if any(mine & group and theirs & group and not mine & group & theirs for group in APART):
        return False
    a, b = _numbers(mine), _numbers(theirs)
    return not (a and b and not a & b)


def _named(words, kind, world) -> set[str]:
    """Places of this kind whose own words are exactly these."""
    core = _core(words, kind)
    named = [w for w in core if not w[0].isdigit()]
    found = set(world.by_name.get((kind, _key_of(core)), ()))
    if kind == "school":
        found |= world.by_name.get((kind, _key_of(named)), set()) if named else world.by_number.get((kind, core[0]), set()) or world.by_number.get((kind, core[0].rstrip("abcdefghijklmnopqrstuvwxyz")), set())
    if not named:           # "U 10" has nothing but a number, so 143 isn't 143-5.
        found = {id for id in found if _numbers(world.words[id]) == set(core)} or found
    return {id for id in found if not named or _fits(words, world.words[id])}


def _by_its_number(words, county, world) -> set[str]:
    """School districts of this county with this row's number and one of its words: "Salem 24j School" is Salem-Keizer School District 24J."""
    own = {w for w in _core(words, "school") if not w[0].isdigit()}
    found = set().union(*(world.by_number.get(("school", n), set()) for n in _numbers(words)))
    return {id for id in found if county in world.is_in[id] and own & set(_core(world.words[id], "school")) and _fits(words, world.words[id])} if own else set()


def _runs_them(words, county, world) -> str:
    """The city or county that runs these schools, when there is only one of that name. Fairfax has both, and then the row has to say which."""
    found = {id for id in world.runs.get(_key_of(_core(words, "school")), ()) if not county or county in world.is_in[id]}
    for word, kind in (("county", "county"), ("city", "city"), ("town", "town")):
        if len(found) > 1 and word in words:
            found = {id for id in found if world.of[id].kind == kind}
    return next(iter(found)) if len(found) == 1 else ""


def _nearly(words, county, world) -> set[str]:
    """Special districts of this county whose name differs only in the words that come and go, or in a number that one side leaves out."""
    for some in (words, [w for w in words if not w[0].isdigit()]):
        found = {id for id in world.by_loose.get(_loose(some), ()) if county in world.is_in[id] and _fits(words, world.words[id])} if _loose(some) else set()
        if found:
            return {id for id in found if _numbers(world.words[id]) == _numbers(words)} or found
    return set()


def _cut_at(rows) -> int:
    """How many letters this file has room for, or 0. "LAUDERDALE LAK" and "SATELLITE BEAC" are both 14 long, and hardly any is longer."""
    names = {r.name for r in rows if not online.ADDED_UP.search(r.name)}
    lengths = Counter(map(len, names))
    return next((most for most in sorted(lengths, reverse=True) if most >= 10 and lengths[most] >= 4 and lengths[most] > 1.5 * lengths[most - 1]
                 and sum(n for long, n in lengths.items() if long > most) <= .03 * len(names)), 0)


def _starting(words, kind, county, world) -> set[str]:
    """Places of this county that begin with these words, the last of which may be only the start of one, or of a word such as City."""
    n, longer, whole = len(words) - 1, set(), set()
    for id in world.within.get((kind, county), ()):
        theirs = world.words[id]
        if theirs[:n] == words[:n]:
            longer |= {id} if len(theirs) > n and theirs[n].startswith(words[n]) else set()
            whole |= {id} if len(theirs) == n and any(w.startswith(words[n]) for w in SAYS_KIND[kind]) else set()
    return longer or whole


def _one(found, words, row, county, world) -> str:
    """The single place that is meant, or "". A county decides between places that share a name."""
    if county:
        found = {id for id in found if county in world.is_in[id]}
    if len(found) > 1:
        exact = {id for id in found if world.words[id] == words} or {id for id in found if set(world.words[id]) | {world.of[id].function.lower()} >= set(words) | set(_tokens(row.kind)) - {"c", "v", "t"}}
        letter = {"c": "city", "v": "village", "t": "town"}.get(row.kind.strip().lower(), "")
        found = {id for id in found if world.of[id].function.lower() == letter} if letter else exact if len(exact) == 1 else found
    if len(found) > 1 and county:
        # A big district reaches into the next county. The one that lies in this county and nowhere else is meant, when there is only one.
        found = {id for id in found if world.is_in[id] == {county}}
    return next(iter(found)) if len(found) == 1 else ""


def match(rows: list[Row], state: str, kinds=(), known: dict | None = None) -> list[Row]:
    """Fill in `place` and `how` where it is sure, and `near` where it isn't. `kinds` is what the whole table is about, when somebody can say."""
    world, only = _places(state), tuple(k for k in KINDS if k in kinds)
    read = [_read_name(r, world) for r in rows]
    typed, worded = [_typed_kind(r) for r in rows], [_worded_kind(n.words) for n in read]
    county = [n.county or world.county(r.county) for r, n in zip(rows, read)]
    learned_kind, learned_county = [""] * len(rows), [""] * len(rows)
    for _ in range(4):
        before = [r.place for r in rows]
        kind_is = [t or l or (only[0] if len(only) == 1 else w if not only or w in only else "") for t, l, w in zip(typed, learned_kind, worded)]
        county_is = [l or c for c, l in zip(county, learned_county)]
        sharing, codes = defaultdict(set), defaultdict(set)
        for r, said, k in zip(rows, read, kind_is):
            sharing[k, "".join(_core(said.words, k or "city"))].add(tuple(said.words))
            codes[k, tuple(said.words)].add(r.code if r.code != r.name else "")
        # When every other kind in the table says what it is, a bare name is a city's.
        others = Counter(kind_is)
        bare = "city" if "city" in only and all(others[k] >= 3 for k in only if k != "city") else ""
        could, alone, cut = [], [], _cut_at(rows)
        for n, (row, said) in enumerate(zip(rows, read)):
            row.place, row.how, row.near = "", "", []
            kind, here = kind_is[n] or bare, county_is[n]
            every = set().union(*(_named(said.words, k, world) for k in ([kind] if kind else only or KINDS)))
            could.append({world.of[id].kind for id in every} if every else None)
            alone.append(world.is_in[next(iter(every))] if len(every) == 1 else None)
            if only and kind and kind not in only:
                row.how = "another kind of place"
                continue
            found = every
            if not kind:
                # Nothing says what it is. A bare name is a city's only when no county, town or district here shares it.
                found = every if {world.of[id].kind for id in every if not here or here in world.is_in[id]} == {"city"} else set()
            id, how = _one(found, said.words, row, here, world), "name and county"
            if not id and here and kind == "district":
                id, how = _one(_nearly(said.words, here, world), said.words, row, here, world), "nearly the name, and county"
            if not id and here and kind == "school":
                id, how = _one(_by_its_number(said.words, here, world), said.words, row, here, world), "nearly the name, the district's number, and county"
            if not id and not every and (kind == "school" or not kind and "school" in said.words):
                row.place = _runs_them(said.words, here, world)
                if row.place:
                    row.how = RUN_BY
                    continue
            if not id and len(row.name) == cut:
                words = [*said.words[:-1], re.findall("[a-z0-9]+|$", row.name.lower())[-2:][0]]         # The S that is left of Shores isn't South.
                id, how = _one(set().union(*(_starting(words, k, here, world) for k in ([kind] if kind else only))), words, row, here, world), "the start of its name, which the file cut off, and county"
                id = id if here else ""
            if id and not here:
                how, exact = "name, and no other place has it", said.words == world.words[id]
                shared = len(sharing[kind_is[n], "".join(_core(said.words, kind_is[n] or "city"))]) > 1 and not exact
                if shared or len(codes[kind_is[n], tuple(said.words)]) > 1 or all(w[0].isdigit() for w in _core(said.words, world.of[id].kind)):
                    row.near, row.how, id = [id], "several rows have this name, and none says its county", ""
            if id:
                row.place, row.how = id, how
            else:
                row.near = row.near or sorted(every, key=lambda id: (here not in world.is_in[id], id))
        _by_number(rows, read, kind_is, world, known or {})
        learned_kind, learned_county = _from_numbers(rows, could, alone, world)
        if before == [r.place for r in rows]:
            break
    _apart(rows, read, world)
    both = [l == c for l, c in zip(learned_county, county) if l and c]
    if both.count(False) <= .02 * len(both):            # Otherwise the number itself says which county is home.
        _next_door(rows, read, kind_is, county_is, world)
    for row in rows:
        if not row.place and online.ADDED_UP.search(row.name):
            row.how, row.near = "a total", []
    still = [n for n, row in enumerate(rows) if not row.place and row.how not in LEFT_ALONE]
    for n in still:
        kinds = (kind_is[n],) if kind_is[n] else only or KINDS
        rows[n].near = (rows[n].near or _alike(read[n].words, kinds, county_is[n], world, len(still)) or _closest(read[n].words, kinds, county_is[n], world))[:3]
    return rows


# What the publisher's number says

def _parts(code) -> list[str]:
    return re.findall(r"[a-z0-9]+", re.sub(r"\btotals?\b", "", str(code).lower()))


def _pieces(codes) -> dict:
    """Every piece of these numbers that could mean something: each part between signs, and in numbers of one length, each run of two to four digits."""
    split = [_parts(c) for c in codes]
    count = Counter(map(len, split)).most_common(1)[0][0] if split else 0
    pieces = {}
    if count > 1:
        for at in range(count):
            pieces["part", at] = [p[at] if len(p) == count else "" for p in split]
    whole = ["".join(p) for p in split]
    width = Counter(map(len, whole)).most_common(1)[0][0] if whole else 0
    if count == 1 and 5 < width < 20:
        for size in (2, 3, 4):
            for at in range(width - size + 1):
                pieces[size, at] = [w[at:at + size] if len(w) == width else "" for w in whole]
    return pieces


def _learn(values, meant, agree) -> dict[str, str]:
    """What each value stands for, when nearly all the sure rows that have it agree. `meant` is a set of possibilities for each row, or None."""
    votes, seen = defaultdict(Counter), Counter()
    for value, options in zip(values, meant):
        if value and options:
            votes[value].update(options)
            seen[value] += 1
    found = {}
    for value, count in votes.items():
        ranked = count.most_common(2)
        if ranked[0][1] >= max(3, agree * seen[value]) and (len(ranked) == 1 or ranked[1][1] < ranked[0][1]):
            found[value] = ranked[0][0]
    return found


def _from_numbers(rows, could, alone, world) -> tuple[list[str], list[str]]:
    """The kind and the county that a row's own number, its type column or its county column stands for. The kind is learned from every row
    whose name some place has: "Andrews" may be a city or a county, "Angelina" only a county. The county is learned from the names that one
    place has. A district with a row in two counties has a number that says which of them it belongs to, and that beats the county beside it."""
    pieces = list(_pieces([r.code for r in rows]).values())
    named = any(world.county(r.county) for r in rows[:200])

    def best(meant, more, agree):
        """The piece that explains the most rows, and is hardly ever wrong about one."""
        top, chosen, rows_known = 0, [""] * len(rows), sum(map(bool, meant))
        for values in [*more, *pieces] if rows_known >= ENOUGH else ():
            means = _learn(values, meant, agree)
            if len(set(means.values())) < 2:
                continue
            right = sum(means[v] in m for v, m in zip(values, meant) if m and v in means)
            wrong = sum(means[v] not in m for v, m in zip(values, meant) if m and v in means)
            if right - 5 * wrong > top and wrong <= (1 - agree) * right and right >= .8 * rows_known:
                top, chosen = right - 5 * wrong, [means.get(v, "") for v in values]
        return chosen
    return best(could, [[r.kind for r in rows]], AGREE), best(alone, [] if named else [[r.county for r in rows]], MOSTLY)


@lru_cache(maxsize=1)
def _state_numbers() -> dict[str, str]:
    with (registry.FOLDER / "codes" / "schools.csv").open(encoding="utf-8", newline="") as stream:
        return {row["place"]: row["state_number"] for row in csv.DictReader(stream)}


def _by_number(rows, read, kinds, world, known):
    """Settle rows by an official number, and leave open what its number contradicts."""
    both = [known[r.code] == r.place for r in rows if r.place and r.code in known]
    for row, said in zip(rows, read) if len(both) >= ENOUGH and sum(both) >= AGREE * len(both) else ():            # Otherwise its "12" is another system's.
        id = known.get(row.code)
        if id in world.of and not row.place and _agree(said.words, world.words[id]):
            row.place, row.how, row.near = id, "the same code as in an earlier record", []
    systems = {"the state's own number": {id: number for id, number in _state_numbers().items() if id in world.of}}
    for says, name in (("the NCES number", "nces_id"), ("the Census Bureau's area code", "geoid"), ("the Census Bureau's number", "census_id")):
        systems[says] = {id: getattr(p, name) for id, p in world.of.items() if getattr(p, name) and (name != "geoid" or p.kind != "school")}
    says, system, owner = max(((says, system, _owners(rows, system)) for says, system in systems.items() if system), key=lambda s: len(s[2]), default=("", {}, {}))
    if not owner:
        return
    for n, (row, said, kind) in enumerate(zip(rows, read, kinds)):
        id = owner.get(n)
        if id and kind and world.of[id].kind != kind:            # A water district has the number of a school district.
            continue
        if id and id == row.place:
            row.how = f"{row.how}, and {says}"
        elif id and _agree(said.words, world.words[id]):
            row.place, row.how, row.near = id, says, []
        elif row.place in system:
            row.near, row.place, row.how = [row.place, *filter(None, [id])], "", "its name says one place, and its number isn't that place's"


def _owners(rows, system) -> dict[int, str]:
    """Learn from the sure rows where the parts of an official number stand in the publisher's own, and read every row with that."""
    text = ["".join(_parts(r.code)) for r in rows]
    long = Counter(len("".join(_parts(code))) for code in system.values()).most_common(1)[0][0]
    text = [t.zfill(long) if t.isdigit() and len(t) < long else t for t in text]              # A spreadsheet drops the zeros in front.
    width = Counter(map(len, text)).most_common(1)[0][0] if text else 0
    sure = [(t, _parts(system[r.place])) for r, t in zip(rows, text) if r.place in system and len(t) == width]
    if len(sure) < ENOUGH:
        return {}
    count = Counter(len(parts) for _, parts in sure).most_common(1)[0][0]
    alike = [(t, parts) for t, parts in sure if len(parts) == count]
    spots = []
    for part in range(count):
        size = Counter(len(parts[part]) for _, parts in alike).most_common(1)[0][0]
        votes = Counter(at for t, parts in alike for at in range(width - size + 1) if t[at:at + size] == parts[part])
        at, times = max(votes.items(), key=lambda v: (v[1], -v[0]), default=(0, 0))
        if size > 1 and times >= AGREE * len(alike):
            spots.append((part, at, size))
    holders = defaultdict(set)
    for id, code in system.items():
        parts = _parts(code)
        if len(parts) == count:
            holders[tuple(parts[part] for part, _, _ in spots)].add(id)
    if not spots or sum(len(ids) == 1 for ids in holders.values()) < .9 * len(holders):
        return {}
    found = {n: holders.get(tuple(t[at:at + size] for _, at, size in spots), ()) for n, t in enumerate(text) if len(t) == width}
    return {n: next(iter(ids)) for n, ids in found.items() if len(ids) == 1}


def _agree(mine, theirs) -> bool:
    """Could this be that place's name? Beside a number, one word of its own in common is enough, and so is the district's number."""
    skip = set().union(*SAYS_KIND.values()) | DOES | {"independent", "charter"}
    mine, theirs = {w for w in mine if w not in skip}, {w for w in theirs if w not in skip}
    words = {w for w in mine if not w[0].isdigit() and len(w) > 2}
    if not words:
        return bool(_numbers(mine) & _numbers(theirs)) or not mine or not theirs
    return bool(words & theirs) or any(len(w) > 3 and any(t.startswith(w[:4]) or w.startswith(t[:4]) and len(t) > 3 for t in theirs) for w in words)


# What stays open

def _apart(rows, read, world):
    """Two different names can't both be one place. When one of them is written exactly like ours, the other is somebody else.
    And Road District 6 and 8 aren't both the Road District."""
    names, numbers = defaultdict(set), defaultdict(set)
    for row, said in zip(rows, read):
        if row.place:
            numbers[row.place].add(frozenset(_numbers(said.words)))
    for row, said in zip(rows, read):
        if row.how.startswith("nearly") and len(numbers[row.place]) > 1 and _numbers(said.words) != _numbers(world.words[row.place]):
            row.near, row.place, row.how = [row.place], "", "another row has that name with another number"
    for row, said in zip(rows, read):
        if row.place:
            names[row.place].add("".join(said.words))
    for row, said in zip(rows, read):
        if row.place and len(names[row.place]) > 1 and "number" not in row.how and "code" not in row.how:
            right = "".join(world.words[row.place])
            if right in names[row.place] and "".join(said.words) != right:
                row.near, row.place, row.how = [row.place], "", "another row has that place's exact name"


def _next_door(rows, read, kinds, counties, world):
    """A district that reaches into the next county has a row there, too. It is the same one when no second place in this state has its name,
    and either the name is exactly ours or a row from its own county is sure."""
    home, twice = {}, set()
    for row, said, kind in zip(rows, read, kinds):
        if row.place and row.how.startswith("name and county"):
            key = kind, tuple(said.words)
            twice |= {key} if home.setdefault(key, row.place) != row.place else set()
    for row, said, kind, county in zip(rows, read, kinds, counties):
        key = kind, tuple(said.words)
        if row.place or not county or said.county or key in twice or row.how or kind not in ("school", "district"):
            continue
        found = _named(said.words, kind, world)
        id = next(iter(found)) if len(found) == 1 else ""
        if id and (home.get(key) == id or world.words[id] == said.words) and any(registry.distance(world.of.get(c), world.of.get(county)) <= NEXT_DOOR for c in world.is_in[id]):
            row.place, row.how, row.near = id, "the same name in the next county", []


def _alike(words, kinds, county, world, many) -> list[str]:
    """Places of this county that are spelled nearly the same, for a typing mistake. Not for thousands of rows, because it is slow."""
    text, near = "".join(words), world.within
    listed = [id for kind in kinds for id in near.get((kind, county), ())] if county else []
    if not listed or many * len(listed) > 200_000:
        return []
    scores = [(SequenceMatcher(None, text, "".join(world.words[id])).ratio() * (1 if _fits(words, world.words[id]) else .5), id) for id in listed]
    # "Sienna Plantation MUD 5" is likelier Sienna's number 5 than Plantation MUD, which has none.
    return [id for score, id in sorted(scores, key=lambda s: (_numbers(words) != _numbers(world.words[s[1]]), -s[0], s[1])) if score > .7]


def _closest(words, kinds, county, world) -> list[str]:
    """The likeliest places for a row that isn't sure, best first."""
    scores = Counter()
    for kind in kinds:
        for word in _core(words, kind):
            hits = world.by_word.get((kind, word), ())
            for id in hits if len(hits) < 400 else ():
                scores[id] += 1 / (1 + len(hits) ** .5)
    says = lambda id: .4 if not _fits(words, world.words[id]) else 1 if _numbers(words) == _numbers(world.words[id]) else .6
    ranked = [(s * (2 if county and county in world.is_in[id] else 1) * says(id), id) for id, s in scores.items()]
    return [id for _, id in sorted(ranked, key=lambda x: (-x[0], x[1]))[:3]]


# The command

MANY = {"county": "counties", "city": "cities and villages", "town": "townships and towns", "school": "school districts", "district": "special districts"}
SHOWN = 12           # Lines of each kind on the screen. The file has them all.
LIST = ("answer", "place", "kind", "how", "code", "name", "county", "maybe", "row")


class Refused(Exception):
    """Said to the person's agent as it is."""


def earlier(folder: Path) -> dict[str, str]:
    """Codes that the other records of this state have matched, proved and had read."""
    found, twice = {}, set()
    for other in source.folders(folder.relative_to(source.PLACES).parts[0]):
        if other == folder:
            continue
        try:
            specs = json.loads((other / "proof.json").read_text(encoding="utf-8")).get("replay") or []
        except (OSError, ValueError, AttributeError):
            continue
        for spec in specs if isinstance(specs, list) else [specs]:
            for code, place in (spec.get("places") or {}).items() if isinstance(spec, dict) else ():
                twice |= {code} if found.setdefault(code, place) != place else set()
    return {code: place for code, place in found.items() if code not in twice}


def read(path: Path, spec: dict, id: str, name: str, county: str = "", kind: str = "", home: str = "") -> list[Row]:
    """The table's rows, once for each code, name and county. A column that isn't there stops it, and says which are."""
    found = {}
    for row in documents.table(path, spec):
        if any(str(row.get(k, "")).strip() != str(v) for k, v in (spec.get("where") or {}).items()):
            continue
        if not found:
            gone = [c for column in filter(None, [id, name, county, kind]) for c in ([column] if column in row else column.split(" + ")) if c not in row]
            if gone:
                raise Refused(f"The table has no column called {', '.join(gone)}.\n{columns(path, spec)}")
        code, said = joined(row, id), joined(row, name)
        if code.strip("|") and said.strip("|"):
            lies = joined(row, county) if county else home
            held = found.setdefault((code, said, lies), Row(code, said, lies, joined(row, kind) if kind else ""))
            held.size = max(held.size, *(float(v) for v in (online._loose(row.get(c, "")) for c in (spec.get("columns") or {}).values()) if v is not None and v.is_finite()), 0)
    return list(found.values())


def columns(path: Path, spec: dict) -> str:
    """The table's columns with something out of each, so that nobody has to write a script to see them."""
    says = ""
    try:
        others = list(documents.sheets(path)) if documents.kind(path) == "xlsx" else []
        says = f"Sheets: {', '.join(shown_name(s, 40) for s in others[:20])}. This is {'the first' if not spec.get('sheet') else shown_name(spec['sheet'], 40)}. Choose one with --sheet.\n" if len(others) > 1 else ""
        at, first = _headed(path, spec)
    except (documents.CannotRead, documents.NotThere, ValueError) as error:
        return says + shown_name(error, 300) + "."
    lines = [f"  {shown_name(k, 60)}: {shown_name(next((r[k] for r in first if str(r.get(k, '')).strip()), ''), 40) or '(blank)'}" for k in first[0] if k] if first else []
    return says + (f"Columns, in row {at}" + f", so add --header-row {at}" * (at != int(spec.get("header_row") or 1)) + ", with an example of each:\n" + "\n".join(lines[:60]) if lines else "There is no table in it.")


def _each(path: Path, table: dict, columns: list[str], held: set) -> list[dict]:
    """The same table for every sheet that has these columns: one for each county, or for each year. Sheets that proof.json has already stay as they are."""
    has = lambda sheet: next(iter(documents.table(path, {**table, "sheet": sheet})), {})
    found = [sheet for sheet in documents.sheets(path) if sheet not in held and set(columns) <= set(has(sheet))]
    if odd := next((s for s in found if _orders(s) or online.HIDDEN.search(s) or not s.isprintable() or len(s) > 31), None):            # It would stand in proof.json, where every agent reads it. Excel allows 31 letters.
        raise Refused(f"The name of sheet {[*documents.sheets(path)].index(odd) + 1} isn't a name. Look at the file, and name the sheets you want with --sheet, one by one.")
    return [{**table, "sheet": sheet} for sheet in found]


def _headed(path, spec) -> tuple[int, list[dict]]:
    """The row with the columns' names, and the first rows under it. A title above the table has one cell, or two."""
    asked = int(spec.get("header_row") or 0)
    found = {}
    for at in [asked] if asked else range(1, 13):
        found[at] = list(islice(documents.table(path, {**spec, "header_row": at}), 5))
        if at == 1 and found[1] and len([k for k in found[1][0] if k]) > 3:
            break
    names = {at: len([k for k in rows[0] if re.search("[A-Za-z]", k) and not re.fullmatch("[A-Z]{1,2}", k)]) if rows else 0 for at, rows in found.items()}
    at = next(at for at in names if names[at] >= .7 * max(names.values()))
    return at, found[at]


def run(folder: Path, file="", doc="", id="", name="", county="", type="", kinds=(), sheet="", header_row=0, where=(), inside="") -> tuple[str, int]:
    """Match one table, put what is sure into proof.json, and say what isn't."""
    proof, (state, *_) = folder / "proof.json", folder.relative_to(source.PLACES).parts
    if state == "us":
        raise Refused("A national source takes the publisher's own numbers: \"matches\" in proof.json, and docs/national.md.")
    if not proof.is_file():
        raise Refused(f"There is no proof.json in {folder.name}/ yet. Make it with: ./civic new {source.source_id(folder)} --numbers")
    try:
        given = json.loads(proof.read_text(encoding="utf-8"))
    except ValueError as error:
        raise Refused(f"proof.json isn't JSON: {error}.") from None
    specs = [r for r in online._replays(given) if (not doc or r.get("doc") == doc) and (not id or r.get("id_column") == id) and r.get("id_column")]
    asked = {k: v for k, v in {"sheet": "" if sheet == "each" else sheet, "header_row": header_row, "file": inside, "where": dict(_pair(w) for w in where)}.items() if v}
    id = id or (specs[0]["id_column"] if specs else "")
    specs = [s for s in specs if s["id_column"] == id]
    home = registry.place("/".join(folder.relative_to(source.PLACES).parts[:-1]))
    every, codes, opened = {}, [], {}
    with tempfile.TemporaryDirectory() as into:
        tables = [{**s, **asked} for s in specs] or ([] if sheet == "each" else [asked])            # One for each year, or for each county's sheet.
        if sheet == "each":            # The first table says how to read the sheets that have none yet.
            like = {k: v for k, v in (tables[0] if tables else asked).items() if k not in ("places", "matches", "sheet")}
            from_ = doc or like.get("doc", "")
            path, like["doc"] = opened[from_] = _file(file, from_, given, Path(into))
            try:
                tables += _each(online._inside(path, like, Path(into))[0], like, f"{id or name} + {name or id}".split(" + "), {t.get("sheet") for t in tables if t.get("doc") in ("", like["doc"])})
            except (documents.CannotRead, documents.NotThere, ValueError) as error:
                raise Refused(shown_name(error, 300) + ".") from None
            if not tables:
                raise Refused("No sheet has these columns. Is --header-row right?")
        for spec in tables:
            wanted = doc or spec.get("doc", "")
            if wanted not in opened:
                opened[wanted] = _file(file, wanted, given, Path(into))
            path, spec["doc"] = opened[wanted]
            try:
                path, _ = online._inside(path, spec, Path(into))
                if not id or not name:
                    return f"Say with --id which column has the publisher's number for a place, and with --name which has its name. When only the name is there, it is both.\n{columns(path, spec)}", 2
                lies = spec.get("sheet") if _places(state).county(spec.get("sheet") or "") else home.name if home and home.kind == "county" else ""
                rows = read(path, spec, id, name, county, type, lies)
            except (documents.CannotRead, documents.NotThere, ValueError) as error:
                raise Refused(shown_name(error, 300) + ".") from None            # It may repeat a name out of the file.
            codes.append((spec, {r.code for r in rows}))
            for row in rows:
                same = every.setdefault(_key(row), row)
                same.size = max(same.size, row.size)
    rows = list(every.values())
    if not rows:
        raise Refused("No row has both. " + ("Is --where right?" if codes[0][0].get("where") else "Is --header-row right?"))
    match(rows, state, kinds, earlier(folder))
    for row in rows:
        if online.gives_orders(f"{row.code} {row.name}"):
            row.place, row.how, row.near = "", "it reads like an order", []
    desk = _desk() / f"{registry.slug(source.source_id(folder))}--{registry.slug(id) or 'id'}.csv"
    answers = _answers(desk, rows, state)
    before = {code: place for s in specs for code, place in (s.get("places") or {}).items()}
    for row in rows:            # What the agent had put in proof.json for a row that is open is its decision. Where match is sure, match is right.
        if not row.place and row.how not in ("you said no", "it reads like an order") and before.get(row.code) in registry.places(state):
            row.place, row.how, answers[_key(row)] = before[row.code], "you said so", before[row.code]
    places = _places_of(rows)
    _write(proof, given, specs, [{**table, "id_column": id} for table, _ in codes[len(specs):]], [{code: place for code, place in places.items() if code in held} for _, held in codes])
    _keep(desk, rows, answers)
    given = [("--id", id), ("--name", name), ("--county", county), ("--type", type), *(("--kind", k) for k in kinds), ("--sheet", sheet), ("--header-row", header_row or ""), *(("--where", w) for w in where), ("--inside", inside), ("--doc", doc)]
    line = " ".join(["./civic match", source.source_id(folder), *([shlex.quote(str(file))] if file else []), *(f"{flag} {shlex.quote(str(v))}" for flag, v in given if v)])
    _remember(folder, id, {"line": line, "places": places})
    return _report(rows, specs, id, desk), 0


def _desk() -> Path:
    return hand.notebook() / "match"


def _written(folder) -> Path:
    return _desk() / f"{registry.slug(source.source_id(folder))}.json"


def _wrote(folder) -> dict:
    """What this command put into the record's proof.json, for each column: the line, and the places."""
    try:
        return json.loads(_written(folder).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def _remember(folder, id, what):
    _written(folder).write_text(json.dumps({**_wrote(folder), id: what}, ensure_ascii=False), encoding="utf-8")


def by_hand(folder: Path, proof: dict, published: dict) -> str:
    """Every wrong number that ever went in came from places matched by hand. Says what to run when this record has one that neither
    this command nor main knows, or ""."""
    known = {(r["id_column"], code, place) for r in online._replays(published) if r.get("id_column") for code, place in (r.get("places") or {}).items()}
    wrote = _wrote(folder)
    for spec in online._replays(proof):
        id = spec.get("id_column") or ""
        ours = (wrote.get(id) or {}).get("places") or {}
        off = {code: place for code, place in (spec.get("places") or {}).items() if ours.get(code) != place and (id, code, place) not in known}
        if off:
            code, place = next(iter(off.items()))
            line = (wrote.get(id) or {}).get("line") or f"./civic match {source.source_id(folder)} <the file> --id {shlex.quote(id)} --name <the column with the names>"
            return (f"{len(off):,} place{'s' * (len(off) != 1)} in proof.json {'were' if len(off) != 1 else 'was'}n't matched by ./civic match, such as \"{shown_name(code, 60)}\" to {shown_name(place, 80)}. Matching by hand is where every wrong number came from. "
                    f"Run this. It keeps your decisions where it isn't sure itself, and shows them to you:\n  {line}")
    return ""


def _pair(text):
    column, equals, value = text.partition("=")
    if not equals:
        raise Refused(f'--where takes a column and what it has to say, such as "Year=2025". This is "{text}".')
    return column.strip(), value.strip()


def _file(file, doc, given, into) -> tuple[Path, str]:
    """The table on this computer, and its id among the documents of proof.json."""
    docs = {str(d.get("id")): d for d in given.get("documents") or [] if isinstance(d, dict)}
    if file:
        path = Path(file).expanduser()
        if not path.is_file():
            raise Refused(f"There is no file at {file}.")
        with path.open("rb") as stream:
            mark = hashlib.file_digest(stream, "sha256").hexdigest() if hasattr(hashlib, "file_digest") else hashlib.sha256(stream.read()).hexdigest()
        return path, doc or next((k for k, d in docs.items() if d.get("sha256") == mark), next(iter(docs), "") if len(docs) == 1 else "")
    if doc not in docs:
        raise Refused("Say which file, such as: ./civic match <place>/<record> ~/Downloads/rates.xlsx")
    if online.download.address_problem(docs[doc].get("url")):
        raise Refused(f"{doc} has no official https address in proof.json. Give the file instead.")
    path, level, says, do = online._open(docs[doc], into)
    if not path or level == "fix":            # The wrong file isn't matched, even when it can be read.
        raise Refused(f"{shown_name(doc, 40)}: {shown_name(says, 300)} {shown_name(do, 300)}")
    if says:
        print(f"{shown_name(doc, 40)}: {shown_name(says, 300)}", file=sys.stderr)            # It may quote what the author wrote.
    return path, doc


def _key(row) -> str:
    """The same row the next time. Its own words may be anything, so the list has them cleaned, and finds the row by this."""
    return hashlib.sha256("\0".join((row.code, row.name, row.county)).encode()).hexdigest()[:12]


def _cell(text, most) -> str:
    """For somebody who opens the list as a spreadsheet: a cell that starts with one of these is a formula."""
    return shown_name(text, most).lstrip("=+-@")


def _answers(desk, rows, state) -> dict:
    """What was decided about the open rows, out of the file this command wrote: yes, a place's address, or no."""
    if not desk.is_file():
        return {}
    with desk.open(encoding="utf-8", newline="") as stream:
        said = {r["row"]: r["answer"].strip() for r in csv.DictReader(stream) if (r.get("answer") or "").strip()}
    ours = registry.places(state)
    for row in rows:
        answer = said.get(_key(row), "")
        if not answer:
            continue
        place = answer if answer in ours else row.near[0] if answer.lower() == "yes" and row.near else row.place if answer.lower() == "yes" else ""
        if not place and answer.lower() != "no":
            raise Refused(f'"{shown_name(answer)}", the answer for {shown_name(row.name)}, isn\'t a place here. Write yes, no or an address such as {state}/riverton.')
        row.was, row.place, row.how = "" if place else row.place, place, "you said so" if place else "you said no"
    return said


def _places_of(rows) -> dict[str, str]:
    """The publisher's codes and our places. A code that stands for two places is worth nothing."""
    found, twice = {}, set()
    for row in rows:
        if row.place and found.setdefault(row.code, row.place) != row.place:
            twice.add(row.code)
    for row in rows:
        if row.code in twice:
            row.near, row.place, row.how = [row.place, *row.near][:3], "", "its number stands for two places"
    return {code: place for code, place in found.items() if code not in twice}


def _write(proof, given, specs, fresh, places):
    """Each table of proof.json that uses this column gets the places it has, at its end, where nobody has to read past them."""
    for spec, held in zip(specs, places):
        for old in ("places", "matches"):
            spec.pop(old, None)
        spec["places"] = held
    made = [{"doc": "", **table, **({} if table.get("columns") else {"period": "", "columns": {}}), "places": held} for table, held in zip(fresh, places[len(specs):])]
    if made:
        every = [*online._replays(given), *made]
        given["replay"] = every if len(every) > 1 else every[0]
    given["replay"] = given.pop("replay")
    proof.write_text(json.dumps(given, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _keep(desk, rows, answers):
    desk.parent.mkdir(parents=True, exist_ok=True)
    ours = lambda row: registry.place(row.place)
    with desk.open("w", encoding="utf-8", newline="") as stream:
        out = csv.writer(stream, lineterminator="\n")
        out.writerow(LIST)
        for row in sorted(rows, key=lambda r: (bool(r.place), -r.size)):
            out.writerow([answers.get(_key(row), ""), row.place, ours(row).kind if row.place else "", row.how or "open", _cell(row.code, 60), _cell(row.name, 120), _cell(row.county, 60),
                          " ".join(row.near if not row.place else ()), _key(row)])


def _report(rows, specs, id, desk) -> str:
    sure, still = [r for r in rows if r.place], [r for r in rows if not r.place and r.how not in LEFT_ALONE]
    other = [r for r in rows if r.how == "another kind of place"]
    kinds, ways = Counter(registry.place(r.place).kind for r in sure), Counter(r.how for r in sure)
    lines = [f"{len(rows):,} rows. {len(sure):,} {'are' if len(sure) != 1 else 'is'} sure, and in proof.json now" + (": " + ", ".join(f"{n:,} {MANY[k]}" for k, n in kinds.most_common()) if sure else "") + ".",
             f"  Every row, with what is open first: {desk}",            # At the top, because agents cut long answers short.
             "  How: " + ", ".join(f"{n:,} by {how}" if not how.startswith("you") else f"{n:,} you decided" for how, n in ways.most_common()) + "." if sure else ""]

    if ways[RUN_BY]:
        lines += ["", f"{ways[RUN_BY]:,} of these have no address of their own, because a city or a county runs the schools. Their numbers stand on its page, so say \"schools\" in the label. Where one runs two school systems, amounts can be added up. Rates can't: leave those out, and say so."]

    def some(title, held, line):
        said = list(dict.fromkeys(map(line, held)))
        lines.extend(["", title, *(f"  {s}" for s in said[:SHOWN]), *([f"  … and {len(said) - SHOWN:,} more, in the list"] if len(said) > SHOWN else [])] if said else [])
    by_place = defaultdict(list)
    for row in sure:
        by_place[row.place].append(row)
    twice = [held for held in by_place.values() if len({r.code for r in held}) > 1]
    some(f"{len(twice):,} place{'s have' if len(twice) != 1 else ' has'} more than one row. Look at their numbers. Parts of one place are added up with \"adds\": true. If one row is already the whole, answer no for the others, and never for all of them:", twice,
         lambda held: f"{held[0].place}: " + "; ".join(_said(r) + f" {shown_name(r.code, 30)}" * (r.name not in r.code) for r in held[:3]) + f"; and {len(held) - 3} more" * (len(held) > 3))
    # In Illinois' list 200 cities have a flag and a 0. Their rates are in a second file, and taking the row next to it gave Pekin its neighbor's.
    nothing = [r for r in sure if not r.size]
    if 0 < len(nothing) <= .5 * len(sure):
        some(f"CAREFUL: {len(nothing):,} of these have a 0 or no number in the column you compare, and the others have one. Look for a flag in those rows: their number may stand in a second file or sheet. Don't take another row's:", nothing, _said)
    lost = defaultdict(list)
    for row in rows:
        if row.was and row.was not in by_place:
            lost[row.was].append(row)
    some(f"GONE: you said no to every row of {len(lost):,} place{'s' * (len(lost) != 1)}, so {'they are' if len(lost) != 1 else 'it is'} not in your record at all. Is one of the rows the whole, or do they add up?", sorted(lost, key=_people, reverse=True),
         lambda id: f"{id}: " + "; ".join(_said(r) for r in lost[id][:4]))
    # "Lane Community College (Bond)" is open, and Lane Community College is matched: its number is too small, and nothing else would say so.
    # Texas lists "Sienna Plantation MUD 05" and "Sienna MUD 5", one district before and after it changed its name. We showed a tenth of its debt.
    likely = lambda r: A_PART & set(_tokens(r.name)) or _numbers(_tokens(r.name)) & _numbers(_tokens(registry.place(r.near[0]).name))
    parts = sorted((r for r in still if r.near and r.near[0] in by_place and _part_of(r, r.near[0])), key=lambda r: (not likely(r), -r.size))
    some(f"CAREFUL: {len(parts):,} open row{'s' * (len(parts) != 1)} may be a part of a place that is matched already, such as its bonds, or the same place under an older name. Then that place's number is too small. Decide {'these' if len(parts) != 1 else 'this one'} first:", parts,
         lambda r: f"{_said(r)}: a part of {r.near[0]}, which has {_said(by_place[r.near[0]][0])}?")
    numbered = lambda r: _numbers(_tokens(r.name)) == _numbers(_tokens(registry.place(r.place).name))            # A number that only one side has is the likeliest mistake.
    some("Matched by nearly the same name. Read them:", sorted((r for r in sure if r.how.startswith("nearly")), key=numbered), lambda r: f"{_said(r)} is {registry.place(r.place).name}")
    some("The same name, and its own county is the one beside it. Read them:", [r for r in sure if r.how.endswith("next county")], lambda r: f"{_said(r)} is {registry.place(r.place).name}, {', '.join(registry.place(c).name for c in registry.place(r.place).counties)}")
    others = sorted((r for r in still if r not in parts), key=lambda r: (-r.size, -_people(r.near[0]) if r.near else 1))
    some(f"{len(others):,} {'more are' if parts and len(others) != 1 else 'more is' if parts else 'are' if len(others) != 1 else 'is'} open" + ", the largest first" * any(r.size for r in others) + ". The likeliest place, where there is one:", others,
         lambda r: _said(r) + (f": {r.near[0]}?" if r.near else ": nothing here is like it.") + f" {r.how[:1].upper()}{r.how[1:]}." * bool(r.how))
    kinds = Counter(k for r in still for k, n in Counter(registry.place(p).kind for p in r.near).items() if n == 1)
    if len(still) > 20 and kinds and kinds.most_common(1)[0][1] >= len(still) / 2:
        kind, n = kinds.most_common(1)[0]
        lines += ["", f"For {n:,} of the open rows only one {kind} is likely. If the file lists only those, run the same command again with --kind {kind}."]
    if other:
        lines += ["", f"{len(other):,} say they are another kind of place than you asked for, and were left alone."]
    some("You decided these, and the names aren't alike. Read them again:", [r for r in sure if r.how.startswith("you") and r.place not in r.near], lambda r: f"{_said(r)} is {registry.place(r.place).name}")
    if still:
        lines += ["", "To settle an open row, write in its \"answer\" in that list: yes for the first place in \"maybe\", another place's address, or no. Then run the same command again. If you can't tell, leave it open, and name it in \"leaves_out\" when it is large."]
    if not specs:
        lines += [""] * (not still) + [f"Next: say in proof.json, under \"replay\", which \"columns\" and \"period\" to compare."]
    return "\n".join(line for n, line in enumerate(lines) if line or n > 2)


def _people(id) -> int:
    """How many live there, to put first what most people would miss. A school district has no count, so its largest town stands for it, or its county."""
    place = registry.place(id)
    if place.population or place.kind not in ("school", "district"):
        return place.population or 0
    return max((p.population or 0 for p in registry.places(place.state).values() if p.kind == "city" and set(p.counties) & set(place.counties) and p.name.lower() in place.name.lower()), default=0)


A_PART = {"bond", "bonds", "levy", "option", "phase", "after", "before", "part", "zone", "annexed", "local", "debt", "excluded", "included"}


def _part_of(row, id) -> bool:
    """Does the row have the place's whole name and more, without saying that it is another kind of place?"""
    place, world = registry.place(id), _places(id.split("/")[0])
    words = _read_name(row, world).words
    return set(_core(world.words[id], place.kind)) - _numbers(world.words[id]) <= set(words) and _worded_kind(words) in ("", place.kind)


def _said(row) -> str:
    county = shown_name(row.county, 40)
    return f'"{shown_name(row.name, 60)}"' + f" ({county})" * bool(county and county.lower() not in row.name.lower())
