"""The numbers in a tax rule, beside the law's own words that the rule rests on.

A law says "seven and one-half per cent" and "on or before the thirty-first day of March". Our rule says 7.5% and March 31. A program can read both.

    quoted       the number stands in the words of proof.json that belong to this rule, with the same unit
    printed      it has three digits or more and stands on the page the rule points to. A short number, such as 65 or 10%, stands on nearly every page
                 and proves nothing there, so it has to be quoted
    worked out   a sum about an example home, or a percent that follows from others in the same rule. The law doesn't print it, and the sum is done again here
    left         nobody has compared it
"""
from __future__ import annotations

import re
from typing import NamedTuple

from engine import entries

MONTHS = {m: n for n, m in enumerate("january february march april may june july august september october november december".split(), 1)}
MONTHS |= {m: n for n, m in enumerate("enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split(), 1)}          # Puerto Rico's law
SHORT = {**{m[:3]: n for m, n in list(MONTHS.items())[:12]}, "sept": 9}
MONTH = rf"({'|'.join(MONTHS)}|(?:{'|'.join(SHORT)})\.)"
ORDINALS = ("first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth twenty-first twenty-second twenty-third "
            "twenty-fourth twenty-fifth twenty-sixth twenty-seventh twenty-eighth twenty-ninth thirtieth thirty-first").split()
NTH = {w: n for n, w in enumerate(ORDINALS, 1)}
DAY = rf"(\d{{1,2}})(?:st|nd|rd|th)?|({'|'.join(sorted(NTH, key=len, reverse=True))})"
A_DAY = re.compile(rf"\b{MONTH} (?:the )?(?:{DAY})\b(?!,?\d)|\b(?:{DAY}|(\d{{1,2}})ro)(?: day)? (?:of|de) {MONTH}(?!\w)", re.I)
ONES, TENS = {w: n for n, w in enumerate(entries.ONES)}, {w: n * 10 for n, w in enumerate(entries.TENS, 2)}
BIG = {"hundred": 100, "thousand": 1000, "million": 10**6, "billion": 10**9}
PARTS = {"half": 1 / 2, "third": 1 / 3, "quarter": 1 / 4, "fourth": 1 / 4, "fifth": 1 / 5, "sixth": 1 / 6, "eighth": 1 / 8, "tenth": 1 / 10, "twentieth": 1 / 20, "hundredth": 1 / 100}
SIGNS = dict(zip("¼½¾⅛⅜⅝⅞⅓⅔", (.25, .5, .75, .125, .375, .625, .875, 1 / 3, 2 / 3)))
WORD = "|".join([*ONES, *TENS, *BIG])
PART = rf"(?:{'|'.join(PARTS)})s?"
UNITS = (("percent", r"%|per ?cent(?:um)?\b|percentage points?\b|points?\b"), ("usd", r"dollars?\b|dólares\b"), ("cents", r"cents?\b|¢"), ("mills", r"mills?\b"), ("days", r"(?:calendar |business )?days?\b|días\b"),
         ("months", r"months?\b"), ("years", r"(?:consecutive )?years?\b|años\b"), ("acres", r"acres?\b"), ("feet", r"(?:square )?feet\b"))
UNIT = "|".join(f"(?P<{name}>{said})" for name, said in UNITS).replace(" ", "\\ ")
NUMBER = re.compile(rf"""(?<![\w.,$-])(?P<sign>\$\ ?)?(?:
      (?P<digits>\d{{1,3}}(?:,\d{{3}})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:[ -]?(?P<mark>[{''.join(SIGNS)}])|[ -](?P<top>\d)/(?P<under>\d)(?!\d))?(?:\ (?P<size>thousand|million|billion)\b)?
    | (?P<alone>[{''.join(SIGNS)}]) | (?P<words>(?!(?:{WORD})[ -]{PART}\b)(?:{WORD})\b(?:(?:[ -]|\ and\ )(?!(?:{WORD})[ -]{PART}\b)(?:{WORD})\b)*)(?:\ and\ (?P<extra>(?:(?:{WORD}|a)[ -])?{PART})\b)?
    | (?P<part>(?:(?:{WORD}|a)[ -]){PART})\b | (?P<half>half)\b
    )(?:\ ?[-]?\ ?(?:\([^)]{{0,14}}\)\ )?(?:of\ (?:one|1)\ )?(?:{UNIT}))?(?!\d|\.\d)""", re.X | re.I)
YEAR = re.compile(r"(?:19|20)\d\d")
CENTS = re.compile(r"(?<=dollars) and ((?:" + WORD + r")(?:[ -](?:" + WORD + r"))?) cents\b", re.I)
HUNDREDTHS = re.compile(r" (\d\d) hundredths ")
UP_TO = re.compile(r" (?:and|to|or) \d[\d.,]*(?:%| per ?cent)", re.I)
EACH = re.compile(r"(?:each|every|per|for|on|of) \$?$", re.I)
ROUND = 50_000          # An example home is worth a round sum.


class Said(NamedTuple):
    text: str          # as it is written
    value: object      # a number, or (month, day)
    unit: str          # percent, usd, cents, mills, days, months, years, acres, feet, year, day, part, or "" when nothing says it


def _count(words: str) -> float:
    """"one hundred forty thousand" is 140,000."""
    whole = some = 0
    for w in re.findall(r"[a-z]+", words.lower()):
        if w in ONES or w in TENS:
            some += ONES.get(w, 0) + TENS.get(w, 0)
        elif w == "hundred":
            some = (some or 1) * 100
        elif w in BIG:
            whole, some = whole + (some or 1) * BIG[w], 0
    return whole + some


def _part(words: str) -> float:
    many, _, part = re.sub(r"[ -]", " ", words.lower()).rpartition(" ")
    return (1 if many in ("", "a") else _count(many)) * PARTS[part if part in PARTS else part[:-1]]


def numbers(text: str) -> list[Said]:
    """Every number of a text in digits, in words or as a part, with its unit, and every day of the year."""
    text = re.sub(r"\s+", " ", text.replace("\u2019", "'").replace("\u2011", "-").replace("\u2013", "-"))
    text = re.sub(r"(?<=[a-z])\.(?=\d)", " .", text)          # "at a rate of.75 per cent"
    found = []

    def a_day(m):
        month, digits, nth, d2, nth2, d3, month2 = m.groups()
        name = (month or month2).lower()
        day = NTH[(nth or nth2).lower()] if nth or nth2 else int(digits or d2 or d3)
        if 1 <= day <= 31:
            found.append(Said(m[0], (MONTHS.get(name) or SHORT[name.rstrip(".")], day), "day"))
        return " " * len(m[0])
    text = A_DAY.sub(a_day, text)
    text = CENTS.sub(lambda m: f" {round(_count(m[1])):02} hundredths ", text)
    for m in NUMBER.finditer(text):
        unit = "usd" if m["sign"] else next((name for name, _ in UNITS if m[name]), "")
        if HUNDREDTHS.match(" " + text[m.start():m.end() + 14]):
            continue
        if m["digits"]:
            value = float(m["digits"].replace(",", "")) * BIG.get((m["size"] or "").lower(), 1) + SIGNS.get(m["mark"], 0) + (int(m["top"]) / int(m["under"]) if m["under"] and int(m["under"]) else 0)
            if not unit and not m["size"] and YEAR.fullmatch(m["digits"]):
                unit = "year"
        elif m["alone"]:
            value, unit = SIGNS[m["alone"]], unit or "part"
        elif m["words"]:
            value = _count(m["words"]) + (_part(m["extra"]) if m["extra"] else 0)
            if unit == "usd" and (more := HUNDREDTHS.match(text, m.end())):
                value += int(more[1]) / 100
            if not unit and value < 10:          # "one of the owners" is no number.
                continue
        else:
            value, unit = _part(m["part"] or m["half"]), unit or "part"
        if not unit and UP_TO.match(text, m.end()):          # "between 7.6 and 10.7 percent"
            unit = "percent"
        if unit == "cents":
            value, unit = value / 100, "usd"
        found.append(Said(m[0].strip(), value, unit))
    return found


def alike(ours: Said, theirs: Said) -> bool:
    """Is this the same number, of the same thing? A number without a unit, as in a table, can be either."""
    if "day" in (ours.unit, theirs.unit) or "year" in (ours.unit, theirs.unit):
        return ours.unit == theirs.unit and ours.value == theirs.value
    close = lambda a, b: abs(a - b) <= 1e-6 * max(1, abs(a))
    a, b, units = ours.value, theirs.value, {ours.unit, theirs.unit}
    if units == {"part", "percent"}:
        return close(a * 100 if ours.unit == "part" else a, b * 100 if theirs.unit == "part" else b)
    if ours.unit == "percent":
        if theirs.unit == "percent":
            return close(a, b) or close(100 + a, b)                                                         # "shall not exceed one hundred two and one-half per cent of last year's"
        return theirs.unit == "" and (close(a, b) and b != int(b) or close(a / 100, b) or close(1 + a / 100, b))      # .0825 in a table, or 1.027 in a formula. A bare 10 can be anything.
    if theirs.unit == "mills":
        return ours.unit in ("usd", "", "mills") and close(a, b)                                            # $5.75 for each $1,000 is 5.75 mills.
    if ours.unit == "" and theirs.unit in ("usd", "percent"):          # A fee of $65 says nothing about 65.
        return False
    return close(a, b) and (len(units) == 1 or "" in units and (b >= 10 or b != int(b)))


def said(row: dict) -> list[Said]:
    """What the title and the text of a rule say, each number once."""
    out, seen = [], set()
    text = f"{row['title']}. {row['text']}"
    for n in numbers(text):
        key = (n.value if isinstance(n.value, tuple) else round(n.value, 6), n.unit)
        if key not in seen:
            seen.add(key)
            out.append(n)
    units = {float(m[1].replace(",", "")) for m in entries.UNIT.finditer(text)}
    return [n for n in out if not (n.unit == "usd" and n.value in units)]          # "for each $1,000"


def digits(n: Said) -> str:
    return re.sub(r"[^\d.,]", "", n.text).strip(".,")


def long(n: Said) -> bool:
    return n.unit not in ("day", "year", "part") and len(re.sub(r"\D", "", n.text)) >= 3


def look(row: dict, quoted: str, printed) -> dict[str, list[Said]]:
    """Where each number of a rule stands. `quoted` is the law's words that belong to it, `printed` says whether the page has a long number."""
    theirs, found = numbers(quoted), {"quoted": [], "printed": [], "worked out": [], "left": []}
    sums = {float(n.replace(",", "")) for n in entries.worked_out(row["text"])[0]}
    everything = said(row)
    rest = []
    for n in everything:
        if any(alike(n, t) for t in theirs):
            found["quoted"].append(n)
        elif n.unit == "usd" and n.value in sums:
            found["worked out"].append(n)
        elif long(n) and printed(digits(n)):
            found["printed"].append(n)
        else:
            rest.append(n)
    known = found["quoted"] + found["printed"]
    for n in rest:
        found["worked out" if _follows(n, known, rest) else "left"].append(n)
    return found


def beside(n: Said, text: str) -> str:
    """The one sentence of a page that has this number, for whoever has to quote it. Nothing when several do."""
    has = [part for part in re.split(r"(?<=[.;:])\s+|\n\s*\n", text) if 12 < len(part) < 2000 and any(alike(n, t) for t in numbers(part))]
    return " ".join(has[0].split()) if len(has) == 1 else ""


def _follows(n: Said, known, rest) -> bool:
    """Our own sum, done again from numbers of the same rule that the law does print."""
    percents = [k.value for k in known if k.unit == "percent"]
    if n.unit == "percent":          # 45% comes off, so 55% is taxed. 7% and 2.75% are 9.75% together.
        sums = {round(a + b, 6) for i, a in enumerate(percents) for b in percents[i + 1:]} | {round(sum(percents), 6)} if len(percents) > 1 else set()
        return round(n.value, 6) in sums | {round(100 - p, 6) for p in percents}
    if n.unit != "usd":
        return False
    homes = {r.value for r in rest if r.unit == "usd" and r.value >= ROUND and r.value % 5000 == 0}          # Nobody prints these, so they can only be an example.
    shares = [p / 100 for p in percents] + [k.value for k in known if k.unit == "part"] + [k.value / size for k in known if k.unit == "usd" and k.value < 100 for size in (100, 1000)]
    results = {round(h * s, 2) for h in homes for s in shares}
    return round(n.value, 2) in results or n.value in homes and any(r is not n and r.unit == "usd" and round(r.value, 2) in {round(n.value * s, 2) for s in shares} for r in rest)
