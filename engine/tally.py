"""What a program can count in the publisher's file and in a record, so that an agent only has to judge.

Each fact is one true sentence and the question it raises. Nothing here says that our words are wrong."""
from __future__ import annotations

import hashlib
import json
import re
from collections import Counter, defaultdict
from dataclasses import asdict, replace
from datetime import date
from decimal import Decimal
from pathlib import Path

from engine import check, compare, counts, documents, entries, match, minutes, online, privacy, proof, records, registry, source, sums
from engine.counts import KINDS, Fact

OTHER = r"(?!(?:but|except|most|some|nearly|almost|about|of|for|in|with|the|its|their|a|that|who|from|to|on|by|is|are)\b)"
CLAIMS = (r"(?<!nearly )(?<!almost )(?<!not )\b(?:every|each|all(?: of)?(?: the)?|the whole|the entire)\b(?:,? " + OTHER + r"[\w'’-]+){0,8}?,? (?:%s)\b"
          r"(?!,? (?:but|except)\b)(?: and " + OTHER + r"[\w'’-]+)?")
HAPPENED = re.compile(r"\b(?:spent|paid|cost|took in|collected|received|raised|earned)\b", re.I)
PLANNED = re.compile(r"\b(?:budget(?:ed|s)?|approved|adopted|plan(?:ned|s)?|proposed|certified|estimate[ds]?|forecast)\b", re.I)
HOLES = re.compile(r"\b(?:missing|some|not|no|only|except|left out|leave out|lacks?|starts? in|first|until|gaps?)\b", re.I)
PLACES = r"(?:districts?|counties|cities|towns?|townships|villages|places|governments|libraries|parishes|departments|systems|municipalities|states)"
NUMBERED = re.compile(rf"(?<![\d$.,-])(\d{{1,3}}(?:,\d{{3}})+|\d{{2,4}})((?: [a-z-]+){{0,3}}? {PLACES})\b", re.I)
VOTED = re.compile(r"\b(?:vote|voted|ayes?|yeas?|roll call|passed|failed|carried|adopted|approved)\b", re.I)
AMOUNT = re.compile(r"(?<![\d.,-])\(?\$? ?(\d{1,3}(?:,\d{3})+)(?:\.\d\d)?\b(?!,)")
WHOLE = re.compile(r"\b(?:total\w*|all funds|net budget|whole)\b", re.I)
MOST = 7
OFTEN = {"numbers": 2, "years": 2, "apart": 2, "named": 3}


def facts(s, papers, most=MOST) -> list[Fact]:
    """The most telling ones first. The same record and documents always give the same."""
    seen, best, kept = Counter(), [], _kept(s, papers)
    whole = {id(f): next((m for m in kept if _largest(f, m)), None) for f in kept if f.kind == "everyone"}      # Both name the same place. The one with the money stays, as high up as the other one was.
    kept = [replace(f, weight=max([f.weight, *(e.weight for e in kept if whole.get(id(e)) is f)])) for f in kept if not whole.get(id(f))]
    for fact in sorted(kept, key=lambda f: (-f.weight, f.kind, f.says)):
        told = any(set(fact.about) & set(f.about) for f in best if {f.kind, fact.kind} <= {"numbers", "years"})
        if not told and seen[fact.kind] < OFTEN.get(fact.kind, 1):
            seen[fact.kind] += 1
            best.append(fact)
    return best[:most]


def _largest(a, b) -> bool:
    """Both name the same place as the largest that is missing, one from the file and one from the list of all places."""
    if {a.kind, b.kind} != {"everyone", "missing"}:
        return False
    whole, file = (a.says, b.says) if a.kind == "everyone" else (b.says, a.says)
    return f"\"{whole.rpartition(': ')[2].split(',')[0].rstrip('.')}\"" in file


def _kept(s, papers) -> list[Fact]:
    """All of them. A large table takes half a minute to go through, and three commands ask, so what was counted is kept."""
    from engine import read
    docs = [str(d.get("id")) for d in s.proof.get("documents") or [] if isinstance(d, dict)]
    papers.open(docs)
    have = [(d, str(p), p.stat().st_size, int(p.stat().st_mtime)) if (p := papers.path(d)[0]) else (d,) for d in docs]
    code = [Path(m.__file__).read_bytes() for m in (compare, counts, match, minutes, online, sums)] + [Path(__file__).read_bytes()]
    key = hashlib.sha256(json.dumps([read.mark(s.folder), have]).encode() + b"".join(code)).hexdigest()[:32]
    kept = source.CACHE / "counts" / (key + ".json")
    if kept.is_file():
        return [Fact(**f) for f in json.loads(kept.read_text(encoding="utf-8"))]
    record = Record(s)
    found = [*_everyone(record), *_years(record), *_numbers(record), *_totals(record), *_ends(record), *_votes(s, papers), *_minutes(s, papers), *_larger(s, papers), *_flips(record), *_pairs(record), *_kinds(s, papers), *_headline(record), *_entries(record), *_printed_day(s, papers),
             *counts.facts(s, lambda doc: papers.path(doc)[0], papers.folder, counts.book(s, papers))]
    fine = lambda f: not privacy.text_problem(f.says) or s.id.rpartition("/")[2].split("-")[0] in ("officials", "meetings", "laws", "elections")
    found = sorted((f if fine(f) else counts.quiet(f) for f in found if fine(f) or f.kind in {**counts.HUSHED, **counts.DOUBTS}), key=lambda f: (-f.weight, f.kind, f.says))
    if all(len(h) > 1 for h in have):
        try:
            kept.parent.mkdir(parents=True, exist_ok=True)
            kept.write_text(json.dumps([asdict(f) for f in found]), encoding="utf-8")
        except OSError:
            pass
    return found


# The record

class Record:
    def __init__(self, s):
        self.s = s
        self.many = len({r["place"] for r in s.figures}) > 1
        self.places = {r["place"] for r in s.figures}
        self.periods = sorted({r["period"] for r in s.figures})
        same = defaultdict(set)      # A budget has next year in it, and what was spent hasn't.
        kind = lambda r: (r["period_type"], s.measures.get(r["measure"], {}).get("basis") in ("enacted_budget", "proposed_budget", "forecast"))
        for r in s.figures:
            same[kind(r)].add(r["period"])
        self.of = {r["measure"]: sorted(same[kind(r)]) for r in s.figures}
        self.held = defaultdict(lambda: defaultdict(set))      # (measure, kind of place) or (measure, "names") -> period -> who
        for r in s.figures:
            who = r["place"] if self.many else r["category"]
            if who:
                self.held[r["measure"], _kind(r["place"]) if self.many else "names"][r["period"]].add(who)

    def label(self, measure):
        return re.split(r",(?!\d)", str(self.s.measures.get(measure, {}).get("label", measure)))[0].strip()      # "For each $1,000 of value" is one piece.

    def claim(self, nouns, measures=()):
        """Our own words that promise everything, such as "every city and town", when they are about these."""
        for text in (self.s.meta.get("covers"), self.s.meta.get("title"), *(self.s.measures.get(m, {}).get("definition") for m in measures)):
            hit = re.search(CLAIMS % nouns, str(text or ""), re.I)
            if hit and (text in (self.s.meta.get("covers"), self.s.meta.get("title")) or not hit[0].lower().startswith("each")):      # "Each government" in a definition promises nothing.
                return f"Our words say \"{hit[0]}\". "
        return ""


def _kind(id):
    place = registry.place(id)
    return place.kind if place else ""


NOUNS = {"school": r"(?:school )?districts?|school systems?|places?", "district": r"(?<!school )(?<!college )districts?|places?", "county": r"count(?:y|ies)|places?|governments?", "names": r"funds?|departments?|services?|programs?|items?",
         "city": r"cit(?:y|ies)|towns?|villages?|municipalit(?:y|ies)|places?|governments?", "town": r"towns?|townships?|places?|governments?", "state": r"states?"}


def _nouns(kind):
    return NOUNS.get(kind, r"places?|governments?")


def _runs(pairs, noun="") -> str:
    """[(2016, 12), (2017, 39), (2018, 39)] is "12 in 2016 and 39 from 2017 to 2018"."""
    runs = []
    for period, count in pairs:
        if runs and runs[-1][2] == count:
            runs[-1][1] = period
        else:
            runs.append([period, period, count])
    said = [f"{'none' if count == 0 else f'{count:,}'}{f' {noun}' if noun and n == 0 else ''} {f'in {a}' if a == b else f'from {a} to {b}'}" for n, (a, b, count) in enumerate(runs)]
    return said[0] if len(said) == 1 else f"{', '.join(said[:-1])} and {said[-1]}"


def _join(names, most=4):
    names = list(dict.fromkeys(names))
    return ", ".join(names[:most]) + (f" and {len(names) - most:,} more" if len(names) > most else "")


def _everyone(record):
    """Where we promise every one of them: how many there are, and the largest that the record hasn't got."""
    state = record.s.place
    if not record.many or state not in registry.states():
        return
    for kind in sorted({k for _, k in record.held} - {"state", ""}):
        claim = record.claim(_nouns(kind), [m for m, k in record.held if k == kind])
        here = {who for (m, k), by in record.held.items() if k == kind for some in by.values() for who in some}
        none = {"Post-Secondary", "Non-Operating"} - {registry.place(id).function for id in here if registry.place(id)}      # A college isn't missing from a list of school districts.
        known = {p.id: p for p in registry.places(state).values() if p.kind == kind and p.active and p.function not in none}
        gone = sorted((p for id, p in known.items() if id not in here), key=lambda p: -(p.population or 0))
        said = {counts._stem(w) for w in match._tokens(counts._said(record.s))}
        gone = [p for p in gone if not counts._told(p.name, said)]
        many = len(gone) > 0.01 * len(known) or (gone[0].population or 0) > 50_000 if gone else False
        if claim and len(here) > 0.3 * len(known) and many or gone and len(here) > 0.9 * len(known) and record.many:
            yield Fact("everyone", f"{claim}We know {len(known):,} {KINDS.get(kind, 'places')} in {registry.place(state).name}, and the record has {len(here & set(known)):,}. The largest that aren't in it: {', '.join(p.name for p in gone[:3])}.",
                       "Do our words say that some are missing, and which?", (4.6 if claim and many else 3.2) + (gone[0].population or 0) / 1e7, (), "Name them in \"leaves_out\", or say how many.")


def _entries(record):
    """How many votes, meetings or people our words speak of, and how many are here."""
    s, votes = record.s, sum(bool(entries.vote(e["text"])) for e in record.s.entries)
    if not s.entries:
        return
    split = sum(bool((v := entries.vote(e["text"])) and v.no) for e in s.entries)
    for text in (s.meta.get("headline") or {}).get("answers"), s.meta.get("covers"), s.meta.get("title"):
        for m in re.finditer(r"\b(\d[\d,]*|" + "|".join(entries.ONES[1:]) + r")((?: [a-z]+)?) (votes?|decisions?|meetings?|members?|people|seats?|items?)\b", str(text or ""), re.I):
            said = int(m[1].replace(",", "")) if m[1][0].isdigit() else entries.ONES.index(m[1].lower())
            here = {len(s.entries), *({votes, split} if m[3].lower().startswith(("vote", "decision", "item")) else ())}
            if 0 < min(abs(said - n) for n in here) <= max(2, 0.1 * said):
                yield Fact("numbers", f"Our words say \"{m[0]}\". The record holds {len(s.entries):,}" + (f", of which {votes:,} say how the vote went and {split:,} were split" if votes else "") + ".", "Which is right?", 5, (), "Count again.")
                return


def _printed_day(s, papers):
    """A day in our words that the document doesn't print, beside one that it does and that is a day or two off."""
    ours = {d for f in ("covers", "leaves_out", "title") for d in compare.dates_in(str(s.meta.get(f) or ""))} - {s.meta.get("retrieved")}
    for day in sorted(ours):
        printed = {d for name in list(papers.docs)[:4] for text in papers.pages(papers.path(name)[0])[:400] for d in compare.dates_in(text)} if papers.docs else set()
        near = sorted((abs((date.fromisoformat(day) - date.fromisoformat(d)).days), d) for d in printed if d[5:] != "02-29" and d[5:] not in ("02-30", "02-31", "04-31", "06-31", "09-31", "11-31"))
        if day not in printed and near and near[0][0] <= 3:
            yield Fact("days", f"Our words say {day}. The document never prints that day, and it prints {near[0][1]}.", "Which day is it?", 4.6, (), "Copy the day from the document.")
            return


def _headline(record):
    """A headline about a year that isn't the newest one here."""
    s = record.s
    said = " ".join(str(v) for v in (s.meta.get("headline") or {}).values())
    years = [int(y) for y in re.findall(r"\b20\d\d\b", said)] + [int("20" + y) for y in re.findall(r"\b20\d\d[-–](\d\d)\b", said)]
    newest = max((str(e["date"]) for e in s.entries if e.get("date")), default="") or max((r["period"] for r in s.figures), default="")
    last = max((int(y) for y in re.findall(r"20\d\d", newest)), default=0)
    if years and last > max(years) + ("FY" in newest or "-" in newest and not s.entries):
        yield Fact("headline", f"The headline speaks of {max(years)}, and the newest thing in this record is from {newest}.", "Why isn't the headline about the newest one?", 3.9, (), "Write the headline about the newest one, or say why not.")


def _years(record):
    """Measures that aren't there for every place in every year."""
    alike = defaultdict(list)
    for (measure, kind), periods in record.held.items():
        here = record.of[measure]
        if len(here) < 2:
            continue
        if kind == "state":      # Only the years that other places have for the same thing.
            here = sorted({p for (m, k), by in record.held.items() if m == measure and k != "state" for p in by})
            if here and any(p not in periods for p in here):
                alike[kind, tuple(here), tuple(int(p in periods) or -int(p not in here) for p in here)].append(measure)
            continue
        counts = tuple(len(periods.get(p, ())) for p in here)
        if max(counts) != min(counts):
            alike[kind, tuple(here), counts].append(measure)
    for (kind, here, counts), measures in alike.items():
        who = "names" if kind == "names" else KINDS.get(kind, "places")
        about = _join([f"\"{record.label(m)}\"" for m in measures], 3)
        spread = 1 - min(counts) / max(counts)
        if spread < 0.02 and min(counts):
            continue
        if kind == "names":
            gone = [n for m in measures[:1] for n in sorted(set().union(*record.held[m, kind].values())) if any(n not in record.held[m, kind].get(p, ()) for p in here)]
            says = f"{record.claim(_nouns('names'), measures)}{about} lists {_runs(zip(here, counts), 'names')}. Not in every year: {_join(gone, 6)}."
        elif kind == "state":
            says = f"For {'the country' if record.s.place == 'us' else 'the state'}, {about} has nothing for {_join([p for p, c in zip(here, counts) if c == 0], 6)}, though other places have it."
        else:
            says = f"{record.claim(_nouns(kind), measures)}The record's {about} has {who}: {_runs(zip(here, counts))}."
        yield Fact("names" if kind == "names" else "years", says, "Do our words say which years are thin or missing?", 3 + spread + bool(record.claim(_nouns(kind), measures)), tuple(measures))


def _numbers(record):
    """A number of places in our words, beside the count for each year."""
    texts = [record.s.meta.get(k) for k in ("covers", "title", "leaves_out")] + [m.get("definition") for m in record.s.measures.values()]
    counts, together = {}, defaultdict(lambda: defaultdict(set))
    for (measure, kind), periods in record.held.items():
        if kind not in ("names", "state"):
            counts[measure, kind] = ({p: len(who) for p, who in periods.items()}, len(set().union(*periods.values())))
            for p, who in periods.items() if kind in ("city", "town") else ():      # Some of the 351 towns of Massachusetts are cities, and the list of towns has them, too.
                together[measure][p] |= who
    both = {n for by in together.values() for n in (len(set().union(*by.values())), *map(len, by.values()))}
    for text in filter(None, texts[:2] + texts[3:]):
        for hit in NUMBERED.finditer(text):
            n, noun = int(hit[1].replace(",", "")), hit[2].strip()
            if 1900 <= n <= 2100 and "," not in hit[1] or n in both and re.search(r"\b(?:towns?|townships?|cit(?:y|ies)|villages?|municipalit(?:y|ies))\b", noun, re.I):
                continue
            same = [(m, k, by, all_) for (m, k), (by, all_) in counts.items() if re.search(rf"\b(?:{_nouns(k)})\b", noun, re.I)]
            whole = next((c for c in same if c[3] == n), None)
            if whole and min(whole[2].get(p, 0) for p in record.of[whole[0]]) < 0.96 * n:
                m, _, by, _ = min((c for c in same if c[3] == n), key=lambda c: min(c[2].get(p, 0) for p in record.of[c[0]]))
                yield Fact("numbers", f"Our words say \"{hit[0]}\". That is all the years together. \"{record.label(m)}\" has {_runs([(p, by.get(p, 0)) for p in record.of[m]])}.",
                           "Would a neighbor think each year has that many?", 5, (m,))
            elif same and not whole and not any(n in by.values() for _, _, by, _ in same) and n > 10 and any(0.5 < n / c[3] < 2 for c in same):
                near = min(same, key=lambda c: abs(c[3] - n))
                yield Fact("numbers", f"Our words say \"{hit[0]}\". The record holds {near[3]:,} for \"{record.label(near[0])}\".", "Which is right?", 5, (near[0],))


def _totals(record):
    """The state's own number beside the sum of the places here."""
    s, own, parts = record.s, defaultdict(dict), defaultdict(lambda: defaultdict(list))
    if not record.many:
        return
    for r in s.figures:
        unit = s.measures.get(r["measure"], {}).get("unit")
        if r["category"] or unit in records.CANNOT_ADD or unit not in ("usd", "people", "students", "fte", "count", "offenses", "households"):
            continue
        if r["place"] == s.place:
            own[r["measure"]][r["period"]] = Decimal(r["value"])
        else:
            parts[r["measure"], _kind(r["place"])][r["period"]].append(Decimal(r["value"]))
    for measure, by in own.items():
        unit, best = s.measures[measure].get("unit"), None
        for (other, kind), held in parts.items():
            shared = [p for p in by if p in held and by[p]]
            if s.measures[other].get("unit") != unit or not shared:
                continue
            gaps = {p: 1 - float(sum(held[p]) / by[p]) for p in shared}
            middle = sorted(abs(g) for g in gaps.values())[len(gaps) // 2]
            if middle < 0.35 and (best is None or middle < best[0]):
                best = middle, other, kind, gaps, held
        if not best:
            continue
        _, other, kind, gaps, held = best
        off = {p: g for p, g in gaps.items() if abs(g) > 0.0002}
        if off and len(off) < len(gaps):
            p = max(off, key=lambda p: abs(off[p]))
            more = by[p] - sum(held[p])
            yield Fact("totals", f"In {p} the state's \"{record.label(measure)}\" is {_say(abs(more), unit)} {'more' if more > 0 else 'less'} than the {KINDS.get(kind, 'places')} here add up to. In {_join(sorted(set(gaps) - set(off)), 6)} they match.",
                       "Do our words say what makes that year different?", 5)
        elif off:
            p = max(off)
            yield Fact("totals", f"In {p} the state's own number is {_say(by[p], unit)}. The {len(held[p]):,} {KINDS.get(kind, 'places')} here add up to {_say(sum(held[p]), unit)}, {100 - off[p] * 100:.0f}% of it.",
                       "Do our words say what the state's number has that the list hasn't?", 2.5)


def _say(value, unit):
    return proof.money(value, "usd" if unit == "usd" else "")


def _ends(record):
    s = record.s
    kinds = {r["period_type"] for r in s.figures} & {"fiscal_year", "tax_year", "biennium"}
    if not kinds or not record.many or any(r["through"] for r in s.figures):
        return
    if s.meta.get("year_ends"):
        month, day = (int(x) for x in s.meta["year_ends"].split("-"))
        name = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month]
        yield Fact("ends", f"The record says every place's year ends on {name} {day}.", "Does the document, or a place in it, give another date?", 2)
    elif "fiscal_year" in kinds or any("budget" in str(t).lower() for t in (s.meta.get("covers"), *(m.get("definition") for m in s.measures.values()))):
        yield Fact("ends", "No figure here says on what day its year ends.", "Can places have different year ends, and do our words say so?", 3)


def _flips(record):
    """Two of our numbers that nearly always stand one way, such as less collected than billed, and where they don't."""
    s, held, most = record.s, defaultdict(dict), None
    for r in s.figures:
        if not r["category"]:
            held[r["place"], r["period"]][r["measure"]] = Decimal(r["value"])
    names = [m for m, x in s.measures.items() if x.get("unit") not in ("percent", "context", None)]
    for a in names:
        for b in names:
            both = [(k, v[a], v[b]) for k, v in held.items() if a in v and b in v and v[a] != v[b]] if a != b and s.measures[a]["unit"] == s.measures[b]["unit"] else []
            over = [x for x in both if x[1] > x[2]]
            if over and len(both) > 4 and len(over) <= max(1, 0.05 * len(both)) and sorted(x[1] / x[2] if x[2] else 0 for x in both)[len(both) // 2] > 0.7 and (most is None or len(over) < len(most[2])):
                most = a, b, over, len(both)
    if most:
        a, b, over, count = most
        (place, period), more, less = max(over, key=lambda x: x[1] - x[2])
        where = f"{registry.place(place).name}, {period}" if record.many and registry.place(place) else period
        unit = s.measures[a]["unit"]
        yield Fact("flips", f"\"{record.label(a)}\" is less than \"{record.label(b)}\" {count - len(over):,} times of {count:,}. Not in {where}: {_say(more, unit)} and {_say(less, unit)}.", "Can that be right? If it is a mistake, that is \"false\". If it is right and our words don't say why, \"misses\".", 4.4)


def _votes(s, papers):
    """Counts of votes that the minutes print near one of ours, and the record doesn't have."""
    for doc in dict.fromkeys(e["doc"] for e in s.entries if entries.vote(e["text"])):
        ours = [(v, entries.page(e["where"]) or 0) for e in s.entries if e["doc"] == doc and (v := entries.vote(e["text"]))]
        most, path, others = max(v.yes + v.no for v, _ in ours), papers.path(doc)[0], []
        for n, text in enumerate(papers.pages(path) if path else (), 1):
            for hit in entries.TALLY.finditer(text):
                line = text[text.rfind("\n", 0, hit.start()) + 1:hit.end()]
                count = int(hit[1]), int(hit[2])
                if not VOTED.search(line) or not 0.5 * most <= sum(count) <= most + 1 or any((v.yes, v.no) == count for v, _ in ours) or min(abs(n - page) for _, page in ours) > 1:
                    continue
                before = text[max(0, hit.start() - 900):hit.start()]
                motion = (re.findall(r"(?is)\b(?:motion:|moved)\s+(.{20,160})", before) or [before[-120:]])[-1]
                shown = _nobody(motion, 110)
                others.append(f"{count[0]} to {count[1]} on page {n}" + f", \"{shown}\"" * bool(shown))
        if others:
            yield Fact("votes", f"{_short(doc)} prints other votes beside these, and the record hasn't got them: {'; '.join(list(dict.fromkeys(others))[:3])}.", "Is one of them the final vote on something here? Do our words say how it ended?", 4)


def _minutes(s, papers):
    """How often the council voted, counted in its own minutes."""
    pages_of = lambda doc: papers.pages(path) if (path := papers.path(doc)[0]) else ()
    for miss in minutes.compared(s, pages_of):
        other = minutes.not_ours(s, miss)
        shown = [", ".join(filter(None, (f"page {b.page}", b.tally, (said := _nobody(b.says, 90)) and f"\"{said}\""))) for b in (other if len(other) < len(miss.blocks) else miss.blocks)[:4]]
        yield Fact("minutes", f"In the minutes of {miss.day} a program counts {len(miss.blocks)} votes, and the record says {miss.ours}. {'Not in the record' if len(other) < len(miss.blocks) else 'The first ones'}: {'; '.join(shown)}.",
                   "Count them in the minutes of that day. Which number is right?", 5.3, (), "Count the votes in the minutes, and correct the number. If some are left out on purpose, say which.")


def _larger(s, papers):
    """A bigger total that the same book prints, such as one with other funds in it."""
    parts, whole = defaultdict(Decimal), {}
    for r in s.figures:
        if s.measures.get(r["measure"], {}).get("unit") == "usd" and s.measures[r["measure"]].get("record") in ("budget", "spending") and not s.measures[r["measure"]].get("lists"):
            key = r["period"], r["measure"], r["doc"], r["place"]
            if r["category"]:
                parts[key] += abs(Decimal(r["value"]))
            else:
                whole[key] = abs(Decimal(r["value"]))
    ours = {**parts, **whole}
    if not ours or len({key[3] for key in ours}) > 1:
        return
    (period, measure, doc, _), most = max(ours.items(), key=lambda x: (x[0][0], x[1]))
    path = papers.path(doc)[0]
    if not path or documents.kind(path) != "pdf":
        return
    most, times, where = most / papers.scale({"doc": doc, "measure": measure}), Counter(), {}
    for n, text in enumerate(papers.pages(path), 1):
        for line in text.split("\n"):
            for amount in {int(a.replace(",", "")) for a in AMOUNT.findall(line)}:
                if most * Decimal("1.02") < amount < most * 15:
                    times[amount] += 1
                    label = " ".join(re.split(r"\s{3,}", AMOUNT.split(line.strip())[0].strip())[0].split())
                    if WHOLE.search(label):
                        where.setdefault(amount, (label, n))
    best = [a for a in sorted(where, key=lambda a: (-times[a], -a))[:2] if times[a] > max(times[b] for b in where) / 2]      # Last year's total is printed less often than this year's.
    shown = [f"{_say(a, 'usd')}, \"{_short(where[a][0], 60)}\" on page {where[a][1]}" for a in best]
    if shown:
        yield Fact("larger", f"Our largest total for {period} is {_say(most, 'usd')}. The same book prints bigger ones: {' and '.join(shown)}.",
                   "Do our words say what those hold that ours doesn't?", 4.5)


def _pairs(record):
    """Two lines of ours that can't both be the whole story."""
    s = record.s
    lines = [(k, str(s.meta[k])) for k in ("title", "covers", "leaves_out") if s.meta.get(k)] + [("definition", f"{m.get('label', '')}: {m.get('definition', '')}") for m in s.measures.values()]
    lines += [("note", str(n["note"])) for n in s.notes[:40] if n.get("note")]
    sentences = [(k, x.strip()) for k, text in lines for x in re.split(r"(?<=[.;]) ", text) if x.strip()]
    kinds = sorted({k for _, k in record.held})
    for k, one in sentences:
        for kind in kinds:
            hit = re.search(CLAIMS % _nouns(kind), one, re.I)
            other = next((x for j, x in sentences if hit and x != one and j in ("covers", "leaves_out") and not re.search(CLAIMS % _nouns(kind), x, re.I) and HOLES.search(x) and re.search(rf"\b(?:{_nouns(kind)})\b", x, re.I)), None)
            if other and k != "note":
                yield Fact("pairs", f"One line of ours says \"{_short(hit[0], 80)}\". Another says \"{_short(other, 170)}\"", "Which one is right? Would a neighbor who read only the first be wrong?", 3.5)
                return
    seen = {}
    for k, x in sentences:
        for hit in NUMBERED.finditer(x):
            n, noun = int(hit[1].replace(",", "")), hit[2].split()[-1].lower().rstrip("s")
            if 1900 <= n <= 2100 or n < 5:
                continue
            if noun in seen and seen[noun][0] != n and seen[noun][1] != x and 0.4 < n / seen[noun][0] < 2.5:
                yield Fact("pairs", f"One line of ours says \"{_short(seen[noun][2], 60)}\". Another says \"{_short(hit[0], 60)}\", in \"{_short(x, 150)}\"", "Which one is right, or what is the difference?", 4)
                return
            seen.setdefault(noun, (n, x, hit[0]))


def _kinds(s, papers):
    """Words such as "spent" over numbers that the document calls adopted, and the other way around."""
    for name, m in s.measures.items():
        heads, looked = set(), 0
        for c in [*(s.proof.get("checks") or []), *(s.proof.get("totals") or [])]:
            about = {**(c.get("adds_up") or {}), **c}
            if about.get("measure") == name and len(heads) < 6 and (looked := looked + 1) < 12:
                heads.add(" ".join(filter(None, (str(c.get("column") or ""), papers.heading(c)))))
        for spec in online._replays(s.proof)[:20]:
            heads |= {str(column) for target, column in (spec.get("columns") or {}).items() if target.partition("/")[0] == name}
        theirs = {k for head in heads for k, words in online.KINDS.items() if words.search(head)}
        ours = f"{m.get('label', '')}. {m.get('definition', '')}"
        said, plan = HAPPENED.search(ours), PLANNED.search(ours)
        head = next((h for h in sorted(heads) if any(words.search(h) for words in online.KINDS.values())), "")
        if said and not plan and theirs and "happened" not in theirs:
            yield Fact("kinds", f"Our words say \"{_short(said[0])}\", in \"{_short(ours, 110)}\" The document's heading over these numbers says \"{_short(head, 80)}\".", "Is this money that was really spent or taken in, or only planned?", 6)
        elif theirs == {"proposed"} and not re.search(r"propos|request|recommend", f"{ours} {s.meta.get('title')}", re.I):
            yield Fact("kinds", f"The document's heading over \"{_short(m.get('label', name), 60)}\" says \"{_short(head, 80)}\". Our words don't.", "Would a neighbor think it was decided?", 6)


# The publisher's file

def ids(spec, s) -> dict:
    """The publisher's id for each place. A list the author wrote is all of them, unless the proof also says how to match the rest."""
    return spec["places"] if spec.get("places") and not spec.get("matches") else online._ids(spec, s)


def period_of(spec, row) -> str:
    return spec.get("period") or str(spec.get("period_as", "{}")).replace("{}", row.get(spec.get("period_column", ""), ""))


def _short(name, most=48):
    text = " ".join(check.HIDDEN.sub("", str(name)).split())
    return "(words meant for a program)" if check.TO_A_MACHINE.search(text) else text if len(text) <= most else text[:most - 1] + "…"


def _nobody(text, most):
    """The words as they will be shown, or "" when they may name a private person. Checked after cleaning, whole and cut."""
    whole = _short(text, 10_000)
    return "" if privacy.text_problem(whole) or privacy.text_problem(_short(whole, most)) else _short(whole, most)


def beside(s, papers) -> list[str]:
    """The headings of the other columns, so nobody has to open the file to see them."""
    for spec in online._replays(s.proof)[-1:]:
        path = papers.path(str(spec.get("doc")))[0]
        if not path:
            continue
        try:
            path, _ = online._inside(path, spec, papers.folder)
            first = next(documents.table(path, spec), {})
        except (documents.CannotRead, documents.NotThere, ValueError, KeyError, IndexError):
            continue
        used = {*str(spec.get("id_column")).split(" + "), spec.get("id_column"), *(spec.get("columns") or {}).values()}
        return [_short(c, 40) for c in first if c and c not in used][:14]
    return []
