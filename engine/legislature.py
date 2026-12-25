"""Who sits in each state's legislature: what the check asks of a roster, and the sentence on the page of every place."""
from __future__ import annotations

import csv
import gzip
import io
import json
from collections import Counter, defaultdict
from functools import lru_cache

from engine import registry, source
from engine.facts import listed, named, said_day, share

NAME, LAND = "officials-legislature", "us/officials-legislative-districts"
HALVES = ("upper", "lower")
SEVERAL = {"Republican", "Democrat", "Independent", "Progressive"}
NO_PARTY = ("Not affiliated", "Unaffiliated", "Unenrolled", "No party")


@lru_cache(maxsize=1)
def chambers() -> dict:
    """By state and half, the chamber's name and its number of seats."""
    return json.loads((registry.FOLDER / "legislatures.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=None)
def districts(state: str) -> dict[str, frozenset]:
    """The Census numbers of a state's districts, from the national file."""
    held = defaultdict(set)
    path = source.PLACES / LAND / "figures" / f"{state}.csv.gz"
    if path.is_file():
        for row in csv.DictReader(io.StringIO(gzip.decompress(path.read_bytes()).decode("utf-8"))):
            held[row["measure"]].add(row["category"])
    return {half: frozenset(held[half]) for half in HALVES}


def counted(party: str, n: int) -> str:
    """28 "Republicans", 1 "Democrat", 4 "with no party". The same words as partyCount in the site's words.ts."""
    return ("with no party listed" if party == "Party not listed" else "with no party" if party.startswith(NO_PARTY) else party + "s" * (party in SEVERAL and n != 1))


def parse(id: str) -> tuple[str, str]:
    """upper-16014 and lower-50A-1-smith have a district. upper-72-at-large-smith belongs to everybody."""
    half, _, rest = id.partition("-")
    return half, "" if rest[2:3] == "-" else rest[:5]


def problems(state: str, rows: list[dict]):
    """What is wrong with a roster as (line, what, what to do)."""
    known, there, codes = chambers().get(state), districts(state), registry.place(state).geoid
    if not known:
        yield None, f"registry/legislatures.json doesn't have the chambers of {state}.", "Add each chamber's name and number of seats, from its own site."
        return
    seats, filled = Counter(), defaultdict(set)
    for row in rows:
        half, district = parse(row["id"])
        if half not in known or not row["id"].startswith(f"{half}-{codes}"):
            yield row.line, f'"{row["id"][:40]}" isn\'t a seat here.', f"Start with upper- or lower- and the Census number of the district, such as upper-{codes}001. docs/legislatures.md has them."
            continue
        if district and district not in there[half]:
            yield row.line, f"The Census Bureau has no district {district} in this chamber.", f"Look it up in {LAND}/figures/{state}.csv.gz."
        if not row["until"]:
            yield row.line, "Nothing says when this term ends.", "Put the day in until. The state's constitution or law has it."
        if ", " not in row["title"] or ". " not in row["title"] + " ":
            yield row.line, "The title doesn't say the office, the district and the party.", 'Write it as "State Senator, District 12. Republican."'
        if row["status"] == "done":
            seats[half] += 1
        filled[half].add(district)
    for half, chamber in known.items():
        if seats[half] != chamber["seats"]:
            yield None, f"The {chamber['name']} has {chamber['seats']} seats, and {seats[half]} are here.", "Every seat needs a row. For one that nobody holds, the text is Vacant."
        empty = sorted(there[half] - filled[half])
        if empty:
            yield None, f"Nobody is here for {len(empty)} of the districts of the {chamber['name']}, such as {', '.join(empty[:4])}.", "Read the roster again. A seat that nobody holds is Vacant."


class Seats:
    """The seats of every state that has a roster, and the districts of every place."""

    def __init__(self, db):
        self.held, self.asked, self.where = defaultdict(list), {}, defaultdict(lambda: defaultdict(list))
        for sid, retrieved, url, id, since, until, title, name in db.execute(
                """SELECT s.id,s.retrieved,s.url,e.id,e.date,e.until,e.title,e.text FROM entries e JOIN sources s ON s.pk=e.source
                   WHERE s.id LIKE ? AND e.status='done' ORDER BY e.id""", ("%/" + NAME,)):
            state = sid.split("/")[0]
            if sid != f"{state}/{NAME}":      # Only a state's own folder says who sits in its legislature.
                continue
            self.asked[state] = (retrieved, url, sid)
            if since <= retrieved < until:
                office, _, rest = title.partition(". ")
                self.held[(state, *parse(id))].append(dict(name=name, seat=office.partition(", ")[2].rstrip("."), party=rest.partition(". ")[0].rstrip("."), until=until))
        for place, measure, category, value, through, period in db.execute(
                """SELECT f.place,m.id,f.category,f.value,f.through,f.period FROM figures f JOIN measures m ON m.pk=f.measure
                   WHERE m.id IN (?,?) ORDER BY f.place,f.period,f.value DESC""", tuple(f"{LAND}/{half}" for half in HALVES)):
            self.where[place][measure.rsplit("/", 1)[1]].append((category, value, through, period))

    def _now(self, pk, half, today):
        """Where new lines came, people sit for the older ones until the day in `through`."""
        rows = [r for r in (self.where[pk][half] if pk in self.where else []) if not r[2] or r[2] > today]
        return [r for r in rows if r[3] == rows[0][3]]

    def of(self, place, pk) -> dict | None:
        """The fact for one place, or None when its state has no roster here."""
        state = place.state if "/" in place.id else place.id
        if state not in self.asked or place.kind in ("district", "country", "tribe"):
            return None
        today, url, sid = self.asked[state]
        said, ends = [], set()
        for half, chamber in chambers().get(state, {}).items():
            if place.id == state:
                seats = [s for key, held in self.held.items() if key[:2] == (state, half) for s in held]
                said.append(self._parties(chamber, seats))
            else:
                rows = self._now(pk, half, today)
                seats = [s for code, *_ in rows for s in self.held.get((state, half, code), ())]
                if seats:
                    said.append(self._sits(named(place.name), chamber, [(self.held.get((state, half, code), []), value) for code, value, *_ in rows]))
            ends |= {s["until"] for s in seats if s["name"] != "Vacant"}
        if not said or not ends:
            return None
        if any("split" in s for s in said):
            said.append("Land isn't people.")
        when = f"Those terms end on {said_day(min(ends))}." if len(ends) == 1 else f"The first of those terms ends on {said_day(min(ends))}."
        return dict(id="legislature", record="officials", question="Who represents it in the state legislature?" if place.id != state else "Who sits in the state legislature?",
                    say=" ".join([*said, f"As of {said_day(today)}.", when]), short="", label="", source=sid, by="the state's own list and the Census Bureau", url=url, through=min(ends), topic="legislature")

    @staticmethod
    def _parties(chamber, seats):
        times = Counter("empty" if s["name"] == "Vacant" else s["party"] for s in seats)
        named = [f"{n} {counted(party, n)}" for party, n in sorted(times.items(), key=lambda t: (t[0] == "empty", -t[1]))]
        return f"The {chamber['name']} has {chamber['seats']} seats" + (f": {listed(named)}." if len(times) > 1 else ".")

    @staticmethod
    def _sits(name, chamber, rows):
        def people(seats):
            names = [s["name"] for s in seats if s["name"] != "Vacant"]
            return listed(names + ["an empty seat"] * (len(names) < len(seats)))

        def district(seats):
            """The words that all seats of one district share: "District 14" of "District 14, Seat A"."""
            words = [s["seat"].split(", ") for s in seats]
            same = [w[0] for w in map(list, zip(*words)) if len(set(w)) == 1] if len(words) > 1 else words[0]
            return ", ".join(same) or words[0][0]

        known = [(seats, value) for seats, value in rows if seats]
        if len(rows) == 1:
            seats = known[0][0]
            if all(s["name"] == "Vacant" for s in seats):
                return f"In the {chamber['name']}, the seat for {name} ({district(seats)}) is empty."
            return f"In the {chamber['name']}, {people(seats)} {'represent' if len(seats) > 1 else 'represents'} {name} ({district(seats)})."
        whole = sum(value for _, value in rows)
        shown = [f"{district(seats)} ({people(seats)}) with {share(value, whole)}" + " of its land" * (not n) for n, (seats, value) in enumerate(known[:3])]
        if len(rows) > 3:
            shown.append(f"{len(rows) - 3} more")
        return f"In the {chamber['name']}, {name} is split between {len(rows)} districts: {listed(shown)}."
