"""Sums that show a whole column to be wrong. When one mistake is made the same way in every row, no row looks odd beside its neighbors,
and the author's proof agrees with the author. Dividing, adding up and counting the file again don't."""
from __future__ import annotations

import re
from collections import Counter, defaultdict
from decimal import Decimal
from itertools import combinations

from engine import documents, match, online, privacy, records, registry
from engine.counts import KINDS, Fact, _apart_words, _exact, _is_rate, _kind, _named_or_quiet, _of, _place, _show

ENOUGH = 20            # Rows. With fewer, two numbers fit a third by chance.
SOME = 60              # Rows of one kind that are added up. When a whole block is wrong, the first sixty show it, and a state's file has 50,000 of them.
MOSTLY = 0.66          # Of the rows. A share that fits less often is worked out in another way, and our words say how.
TIMES = {"percent": (100,), "usd_per_1000_av": (1000,)}
TOTAL = re.compile(r"\b(?:sub|grand )?totals?\b", re.I)
WHOLE = re.compile(r"\b(?:total|all|whole|both|combined|together|overall|sum|every)\b", re.I)
COMPLETE = re.compile(r"\b(?:reported|reporting|full year|months?|quarters?|complete|completeness|incomplete|partial|coverage|reporting status|report status|data status|status|quality|response|imputed|estimated|preliminary|provisional|final|suppressed|suppression)\b", re.I)
NOT_WHOLE = re.compile(r"\b(?:incomplete|partial(?:ly)?|not (?:complete|final|reported|available)|preliminary|provisional|estimated?|imputed|missing|suppressed|unreported|non-?response|insufficient|low quality|unaudited|pending)\b", re.I)
PROMISES = re.compile(r"\b(?:all (?:of them |of these |the \w+ )?(?:were|was|are|is) (?:complete|final|reported)|complete(?:ly)?|in full|nothing is missing|every \w+ reported|full year)\b", re.I)
EXTREME = re.compile(r"\b(?:first|last|most|least|top|leads?|more than any|less than any|ahead of|(?:fast|slow|long|short|low|high|larg|small|bigg|few|old|young|cheap|great|strong|weak|rich|poor|heavi|safe|busi)est)\b", re.I)
YEAR = re.compile(r"(?<!\d)(20\d\d)(?:\s?[-–/]\s?(?:20)?(\d\d)(?!\d))?(?!\d)")


def facts(record, book) -> list[Fact]:
    return [*_shares(record), *_parts(record), *_whole_group(record), *_incomplete(record, book), *_ahead(record, book), *_older(record), *book.members]


def _held(s):
    """Every number of one place, one group and one period, side by side."""
    held = defaultdict(dict)
    for r in s.figures:
        if r["value"] not in ("", None):
            held[r["place"], r["category"], r["period"]][r["measure"]] = Decimal(r["value"])
    return held


def _where(who) -> str:
    place, category, period = who
    return ", ".join(filter(None, (_place(place), f"\"{category}\"" if category else "", period)))


def _shares(record):
    """A count, a second count, and their share. Where a hidden number was added up as nothing, the three stop fitting."""
    s, held = record.s, _held(record.s)
    rates = [m for m in s.measures if _is_rate(s, m)]
    counts = [m for m in s.measures if m not in rates]
    for rate in rates if len(counts) > 1 else ():
        rows = [(who, v) for who, v in held.items() if rate in v and v[rate] and sum(m in v for m in counts) > 1]
        if len(rows) < ENOUGH or len({v[rate] for _, v in rows}) < 10:
            continue
        near = Decimal(1).scaleb(-max(len(str(v[rate]).partition(".")[2].rstrip("0")) for _, v in rows))
        some, best = rows[::max(1, len(rows) // 300)], None
        for a in counts:
            for b in counts:
                for times in TIMES.get(_of(s, rate).get("unit"), (1, 100, 1000, 10_000, 100_000)) if a != b else ():
                    for rest in (False, True) if times == 100 else (False,):          # The share of the others, too.
                        both = [v for _, v in some if v.get(b) and a in v]
                        if len(both) < ENOUGH // 2:
                            continue
                        fits = sum(_near(_share(v[a], v[b], times, rest), v[rate], near) for v in both) / len(both)
                        if fits >= MOSTLY and (best is None or fits > best[0]):
                            best = fits, a, b, times, rest
        if not best:
            continue
        _, a, b, times, rest = best
        three = [(who, v, _share(v[a], v[b], times, rest)) for who, v in rows if v.get(b) and a in v]
        off = [(abs(says - v[rate]), who, v, says) for who, v, says in three if not _near(says, v[rate], near)]
        if len(three) < ENOUGH or len(off) > (1 - MOSTLY) * len(three) or not off:
            continue
        _, who, v, says = max(off, key=lambda o: (o[0], o[1]))
        unit = _of(s, rate).get("unit")
        kinds, all_ = (Counter(_kind(x[at][0]) for x in those) for those, at in ((off, 1), (three, 0)))
        whole = max((k for k in kinds if k and kinds[k] > 0.9 * all_[k] and len(all_) > 1), key=lambda k: kinds[k], default="")          # A kind of place whose share is worked out in another way.
        mostly = f", {kinds[whole]:,} of them {KINDS.get(whole, 'places')}, and that is nearly all of those" if whole else ""
        many = len(off) > max(3, 0.03 * len(three))          # One or two are the publisher's own, most of the time.
        yield Fact("share" if many else "parts", f"\"{record.label(a)}\" divided by \"{record.label(b)}\" gives \"{record.label(rate)}\" in {len(three) - len(off):,} of {len(three):,} rows here{' (the rest of 100%)' * rest}, and in {len(off):,} it doesn't{mostly}. The furthest off is {_where(who)}: "
                   f"{_show(v[a], _of(s, a).get('unit'))} and {_show(v[b], _of(s, b).get('unit'))} make {_exact(float(says), unit)}, and we say {_exact(float(v[rate]), unit)}.",
                   "Which of the three is wrong there, or do our words say why they don't fit? A hidden number that was added up as nothing looks like this.",
                   5.9 if many else 4.3, (a, b, rate), "Open one of those rows. Take each number as the publisher prints it for the whole place, and never add up units of which some are hidden.")


def _near(says, ours, near) -> bool:
    return abs(says - ours) <= max(2 * near, abs(ours) / 200)


def _share(a, b, times, rest):
    share = times * a / b
    return 100 - share if rest else share


def _parts(record):
    """A measure that is the sum of others. Then all of them count the same thing, whatever unit we gave one of them."""
    s, held, told = record.s, _held(record.s), set()
    for whole in s.measures if len(s.measures) > 2 else ():
        if _is_rate(s, whole):
            continue
        rows = [(who, v) for who, v in held.items() if v.get(whole)]
        others = [m for m in s.measures if m != whole and sum(m in v for _, v in rows) >= 0.8 * len(rows) and any(v.get(m) for _, v in rows)]
        if len(rows) < ENOUGH or len(others) < 2:
            continue
        best = None
        for parts in _groups(whole, others, rows):
            full = [(who, v) for who, v in rows if all(m in v for m in parts)]
            off = [(who, v) for who, v in full if sum(v[m] for m in parts) != v[whole]]
            if len(full) >= ENOUGH and len(off) <= 0.2 * len(full) and all(sum(bool(v[m]) for _, v in full) >= 0.05 * len(full) for m in parts) and (best is None or (len(off), -len(parts)) < best[0]):
                best = (len(off), -len(parts)), parts, full, off
        if not best or frozenset((whole, *best[1])) in told:
            continue
        _, parts, full, off = best
        told.add(frozenset((whole, *parts)))
        unit = lambda m: u if (u := _of(s, m).get("unit")) in records.UNITS else "unknown"
        units = Counter(map(unit, (whole, *parts)))
        names = " and ".join(filter(None, (", ".join(f"\"{record.label(m)}\"" for m in parts[:-1]), f"\"{record.label(parts[-1])}\"")))
        fits = f"\"{record.label(whole)}\" is {names} added up in {len(full) - len(off):,} of {len(full):,} rows here"
        if len(units) > 1:
            says = " and ".join(f"\"{record.label(m)}\" is in \"{unit(m)}\"" for m in (whole, *parts) if unit(m) != units.most_common(1)[0][0])
            yield Fact("unit", f"{fits}, so all of them count in one unit. But we say that {says}, and the others in \"{units.most_common(1)[0][0]}\".",
                       "Which unit does the document give for it? Then what do our words say that it counts?", 5.9, tuple((whole, *parts)), "Read the heading of that column again, and correct \"unit\" and \"definition\".")
        elif off:
            who, v = max(off, key=lambda o: (abs(sum(o[1][m] for m in parts) - o[1][whole]), o[0]))
            yield Fact("parts" if len(off) <= max(3, 0.03 * len(full)) else "wholes", f"{fits}, and in {len(off):,} it isn't. The furthest off is {_where(who)}: the parts make {_show(sum(v[m] for m in parts), unit(whole))}, and the whole is {_show(v[whole], unit(whole))}.",
                       "Is one of these from another row, or do our words say what else is in the whole?", 4.6, tuple((whole, *parts)), "Open that row. If the publisher prints it that way, say so in a note.")


def _groups(whole, others, rows):
    """The sets of measures that add up to the whole in three rows picked for having the most parts. With many measures only the largest sets are tried."""
    test = sorted(rows, key=lambda r: (-sum(bool(r[1].get(m)) for m in others), r[0]))[:40:13] or rows[:1]
    sizes = range(2, len(others) + 1) if len(others) <= 12 else range(len(others) - 2, len(others) + 1)
    for size in sizes:
        for parts in combinations(others, size):
            if sum(sum(v.get(m, 0) for m in parts) == v[whole] for _, v in test) > len(test) // 2:
                yield parts


def _whole_group(record):
    """A group that holds the sum of all the others beside it, in nearly every place, and whose name doesn't say so."""
    s, hits, of = record.s, defaultdict(list), Counter()
    for (place, measure, period), rows in _figures(s).items():
        parts = {r["category"]: Decimal(r["value"]) for r in rows if r["category"] and r["value"] not in ("", None)}
        if len(parts) < 3 or _is_rate(s, measure):
            continue
        for c in parts:
            of[measure, c] += 1
        most = max(parts, key=lambda c: (parts[c], c))
        rest = [v for c, v in parts.items() if c != most]
        if sum(map(bool, rest)) > 1 and sum(rest) == parts[most] and parts[most] >= 10:
            hits[measure, most].append((place, period, parts[most], len(rest)))
    for (measure, category), some in sorted(hits.items(), key=lambda h: (-len(h[1]), h[0])):
        if len(some) < ENOUGH or len(some) < 0.6 * of[measure, category] or WHOLE.search(category):
            continue
        place, period, value, count = max(some, key=lambda x: (x[2], x[:2]))
        yield Fact("member", f"In {len(some):,} of {of[measure, category]:,} rows, our \"{category}\" of \"{record.label(measure)}\" is exactly all its other groups added up. In {_place(place)}, {period}, it is {_show(value, _of(s, measure).get('unit'))}, and so are the other {count} together.",
                   "Is it one group, or the whole?", 5.9, (measure,), "Look at that line in the document. If it is the sum, it isn't one of the groups.")
        return


def members(s, path, specs, taken) -> list[Fact]:
    """A row that says "total" and holds the sum of the others in its group, while we take it for one of them.
    `taken` has the rows of that kind that the record uses: (spec, id, period) -> the place."""
    found, those = {}, defaultdict(list)
    if not taken:
        return []
    columns = {c for spec in specs for c in spec["columns"].values()}
    rows = [{k: str(v).strip() for k, v in row.items() if k} for _, row in zip(range(200_000), documents.table(path, specs[0]))]
    number = {c: [online._loose(row.get(c, "")) for row in rows] for c in columns}
    sums = [any(TOTAL.search(v) for v in row.values() if v) for row in rows]
    by = defaultdict(list)          # A column and what it says -> the rows
    texts = sorted({c for row in rows[:50] for c, v in row.items() if re.search(r"[^\W\d_]{2}", v)})
    for n, row in enumerate(rows):
        for c in texts:
            if row.get(c):
                by[c, row[c]].append(n)
    for n, row in enumerate(rows):
        for k, spec in enumerate(specs) if sums[n] else ():
            where = {str(c): str(v) for c, v in (spec.get("where") or {}).items()}
            if any(row.get(c, "") != v for c, v in where.items()):
                continue
            said, period = online.joined(row, spec["id_column"]), _period(spec, row)
            place = taken.get((k, said, period))
            if not place:
                continue
            sort, sorts = row.get(str(spec.get("category_column")), ""), spec.get("categories")
            if not isinstance(sorts, dict) or sort in sorts:
                those[k, sort].append((n, place, period))
    for (k, sort), some in those.items():
        spec, sorts = specs[k], specs[k].get("categories")
        for n, place, period in some[::max(1, -(-len(some) // SOME))]:          # From all of them, or sixty clean ones at the top would hide the rest.
            row = rows[n]
            for target, column in spec["columns"].items():
                measure, _, category = target.partition("/")
                category = (sorts or {}).get(sort, "") if isinstance(sorts, dict) else sort if spec.get("category_column") else category
                group = _group(rows, number[column], sums, by, n, spec, period)
                if group and _one_of_them(s, spec, rows, group, row, place, measure, category, period):
                    found.setdefault((k, measure, category), []).append((place, period, row, column, group))
    facts = []
    for (k, measure, category), hits in sorted(found.items(), key=lambda f: (-len(f[1]), f[0]))[:2]:
        place, period, row, column, group = hits[0]
        words = next(v for v in row.values() if TOTAL.search(v))
        names = _told_apart([rows[g] for g in group], row)
        called = f"\"{category}\" of {_place(place)}" if category else _place(place)
        facts.append(_named_or_quiet([words, *names], "member", f"The row that the record takes for {called}, {period}, says \"{online.shown_name(words, 60)}\" in the official file. Its number, {_show(number[column][rows.index(row)], _of(s, measure).get('unit'))}, is that of {len(group)} other rows added up"
                                     + (": " + ", ".join(f"\"{online.shown_name(x, 40)}\"" for x in names[:4]) if names else "") + "." + (f" {'At least ' if any(len(some) > SOME for (j, _), some in those.items() if j == k) else ''}{len(hits) - 1:,} more rows are like that." if len(hits) > 1 else ""),
                                     "Is it the whole group, and not one of them?", 5.9, (measure,), "Take the row of the one you mean, or say in our words that it is all of them together."))
    return facts


def _period(spec, row):
    from engine import tally
    return tally.period_of(spec, row)


def _group(rows, numbers, sums, by, n, spec, period):
    """The rows whose numbers add up to this one: right above it, right below it, or all that share a word with it."""
    whole = numbers[n]
    if whole is None or not whole.is_finite() or not whole:
        return None

    def fit(those):
        some = [numbers[m] for m in those if numbers[m] is not None and numbers[m].is_finite()]
        return sum(map(bool, some)) > 1 and abs(sum(some) - whole) <= (len(some) if abs(whole) > 1000 * len(some) else 0)
    above, below = [], []
    for m in range(n - 1, max(-1, n - 2000), -1):
        if sums[m]:
            break
        above.append(m)
    for m in range(n + 1, min(len(rows), n + 2000)):
        if sums[m]:
            break
        below.append(m)
    if fit(above) or fit(below):
        return above[::-1] if fit(above) else below
    same = {str(c): str(v) for c, v in (spec.get("where") or {}).items() if not TOTAL.search(str(v))}
    for c in {*str(spec["id_column"]).split(" + "), *(c for c, v in rows[n].items() if (c, v) in by and not TOTAL.search(v))}:
        those = by.get((c, rows[n].get(c, "")), ())
        if 2 < len(those) <= 2000:
            those = [m for m in those if m != n and not sums[m] and all(rows[m].get(k, "") == v for k, v in same.items()) and _period(spec, rows[m]) == period]
            if fit(those):
                return those
    return None


def _told_apart(group, row) -> list[str]:
    """What the rows of a group are called: the column in which nearly every one says something else."""
    for c in group[0]:
        said = [g.get(c, "") for g in group]
        if len(set(said)) >= 0.9 * len(said) and all(re.search(r"[^\W\d_]{2}", x) for x in said):
            return said
    return []


def _one_of_them(s, spec, rows, group, row, place, measure, category, period) -> bool:
    """A county's total is the county's, and a city's own total in two counties is the city's. It is wrong when the place or the group we name is one of those that were added up."""
    names = _told_apart([rows[g] for g in group], row)
    if category:
        if WHOLE.search(category):
            return False
        sorts, column = spec.get("categories") if isinstance(spec.get("categories"), dict) else {}, str(spec.get("category_column"))
        others = {sorts.get(rows[g].get(column, "")) for g in group} - {None, "", category}          # Others of its group that the record takes, too.
        have = {r["category"] for r in _figures(s).get((place, measure, period), ())}
        return bool(others & have) or category.lower() in {x.lower() for x in names}
    mine = {online.joined(rows[g], spec["id_column"]) for g in group}
    if place == s.place or not names or mine == {re.sub(r"\W*\btotal$", "", online.joined(row, spec["id_column"]), flags=re.I)}:          # The funds of one number belong to whoever has it.
        return False
    said = set(match._tokens(registry.place(place).name)) if registry.place(place) else set()
    full = lambda text: len(said & set(match._tokens(text))) / len(said) if said else 0          # "Town of Addison" isn't the Addison Central School District.
    fit = [full(x) for x in names]
    return 0 < sum(f >= 1 for f in fit) <= max(1, len(fit) // 2)


def _figures(s):
    if not hasattr(s, "_by_row"):
        by = defaultdict(list)
        for r in s.figures:
            by[r["place"], r["measure"], r["period"]].append(r)
        s._by_row = by
    return s._by_row


def _incomplete(record, book):
    """The file says itself how complete each row is, and our words say something else, or nothing."""
    s = record.s
    said = " ".join(str(x) for x in (s.meta.get("covers"), s.meta.get("leaves_out"), *(m.get("definition") for m in s.measures.values()), *(n.get("note") for n in s.notes[:60]), *((s.meta.get("headline") or {}).values())) if x)
    promise = PROMISES.search(said)
    for column, held in sorted(book.complete.items()):
        counts = Counter(v for values in held.values() for v in values if v)
        total = sum(counts.values())
        shares = {k: float(x) for k in counts if (x := online._loose(k)) is not None and x.is_finite()}
        heading = _apart_words(column)
        less = Counter({k: n for k, n in counts.items() if NOT_WHOLE.search(k) or re.search(r"\bcomplete|\bfull|\breported\b", heading, re.I) and k.lower() in ("no", "n", "false", "f")})
        if len(shares) == len(counts) and re.search(r"complet|coverage|response|report(?:ed|ing)|full|\bmonths|\bquarters", heading, re.I) and 1 < len(counts) and max(shares.values()) in (1, 4, 12, 100):
            less = Counter({k: n for k, n in counts.items() if shares[k] < max(shares.values())})
        low = sum(less.values())
        if total < ENOUGH or not low or low == total and not promise or not promise and _names_it(said, less, column):
            continue
        if privacy.text_problem(column):
            continue
        most = "; ".join(f"\"{online.shown_name(k, 40)}\" {n:,} times" for k, n in less.most_common(3) if not privacy.text_problem(k)) or "its words may name a person, so they aren't printed here"
        yield Fact("complete", f"The official file has a column \"{online.shown_name(column, 40)}\", and for {low:,} of the {total:,} rows that this record uses it doesn't say complete: {most}." + (f" Our words say \"{promise[0]}\"." if promise else " Our words don't mention it."),
                   "Would a neighbor think that nothing is missing from those numbers?", 5.8 if promise else 4.4, (), "Say in \"covers\" how many rows aren't complete, or leave them out.")
        return


def _names_it(said, less, column) -> bool:
    words = lambda text: {w for w in match._tokens(text) if len(w) > 4}
    return any(words(k) & words(said) for k in less) or bool(NOT_WHOLE.search(said))


def _ahead(record, book):
    """Who the headline calls first, fastest or lowest, beside the names in the file that match no place here. For the most money or people `missing` says it already."""
    s = record.s
    answers = str((s.meta.get("headline") or {}).get("answers") or "")
    if not EXTREME.search(answers) or not record.many or any(m.get("record") == "payments" for m in s.measures.values()):
        return
    words = f" {' '.join(match._tokens(answers))} "
    printed = {Decimal(n.replace(",", "")) for n in re.findall(r"\d[\d,]*(?:\.\d+)?", answers) if n.strip(",")}
    for measure in s.measures:
        ours = defaultdict(list)
        for r in s.figures:
            if r["measure"] == measure and not r["category"] and r["place"] != s.place and r["value"]:
                ours[r["period"]].append((Decimal(r["value"]), r["place"]))
        if not ours or not _is_rate(s, measure) and _of(s, measure).get("unit") not in records.CANNOT_ADD and online.FIRST_IS.search(answers) and not re.search(r"\b(?:least|lowest|fewest|smallest)\b", answers, re.I):
            continue
        period = max(ours)
        named = [(v, id) for v, id in ours[period] if any(_rounds(v, p) for p in printed) and _is_named(id, words)]
        those = sorted(v for v, id in ours[period] if named and registry.place(id).kind == registry.place(named[0][1]).kind)
        for value, id in named:
            if len(those) < 10 or value not in (those[0], those[-1]):
                continue
            top = value == those[-1]
            out = [r for r in book.rows if r.period == period and not r.place and r.sure not in record.places and r.values.get(measure) and not online.ADDED_UP.search(f"{r.id} {r.name}") and (r.values[measure] > value if top else r.values[measure] < value)]
            if not out:
                continue
            out.sort(key=lambda r: (-r.values[measure] if top else r.values[measure], r.name))
            unit = _of(s, measure).get("unit")
            show = lambda v: _exact(float(v), unit)
            yield _named_or_quiet([r.name for r in out[:3]], "ahead", f"The headline names {_place(id)} with {show(value)}, the {'highest' if top else 'lowest'} \"{record.label(measure)}\" here for {period}. {len(out):,} name{'s' * (len(out) != 1)} in the official file match{'es' * (len(out) == 1)} no place here and {'stand' if len(out) != 1 else 'stands'} ahead of it: "
                                  + "; ".join(f"\"{r.name}\", {show(r.values[measure])}" for r in out[:3]) + ".", "Does the headline say whom its order leaves out?", 5.8, (measure,), "Match them, or say in the headline which places it compares.")
            return


def _is_named(id, words) -> bool:
    place = registry.place(id)
    short = [w for w in match._core(match._tokens(place.name), place.kind) if not w.isdigit()] if place and place.kind in match.SAYS_KIND else match._tokens(place.name) if place else []
    return bool(short) and f" {' '.join(short)} " in words


def _rounds(value, printed) -> bool:
    places = len(str(printed).partition(".")[2])
    return round(value, places) == printed or value == printed


def _older(record):
    """One year of the file for most places, and another year for a few."""
    s, seen = record.s, defaultdict(lambda: defaultdict(set))
    have = {(r["place"], r["measure"], r["category"], r["period"]) for r in s.figures}
    from engine import tally
    for spec in online._replays(s.proof)[:600]:
        if not spec.get("period") or not isinstance(spec.get("columns"), dict) or not spec.get("id_column"):
            continue
        slots = {("where", str(k)): str(v) for k, v in (spec.get("where") or {}).items()} | {(k,): str(spec[k]) for k in ("sheet", "file") if spec.get(k)}
        places = set(tally.ids(spec, s).values())
        for target, column in spec["columns"].items():
            measure, _, category = target.partition("/")
            here = {p for p in places if (p, measure, category, spec["period"]) in have}
            for slot, text in {**slots, ("column",): str(column)}.items():
                years = YEAR.findall(text)
                if here and len(years) == 1:
                    first, second = years[0]
                    seen[measure, category, spec["period"], str(spec.get("doc")), slot][int(first[:2] + second) if second else int(first)] |= here
    for (measure, _, period, _, slot), years in sorted(seen.items(), key=lambda x: str(x[0])):
        if len(years) < 2:
            continue
        usual = max(years, key=lambda y: (len(years[y]), y))
        few = {p for y, places in years.items() if y != usual for p in places} - years[usual]
        if few and len(few) < len(years[usual]):
            year = next(y for y, places in years.items() if y != usual and places & few)
            what = f"where \"{online.shown_name(slot[1], 40)}\" is" if slot[0] == "where" else f"from the {slot[0]} for"
            yield Fact("older", f"For {period}, \"{record.label(measure)}\" comes from the rows {what} {usual} for {len(years[usual]):,} places, and {what} {year} for {len(few):,}, such as {_place(min(few))}.",
                       "Do our words or a note say that these are from another year?", 5.6, (measure,), "Take the same year for all of them, or say in a note whose number is older.")
            return
