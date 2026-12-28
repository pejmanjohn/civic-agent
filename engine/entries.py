"""What one dated item says that its document can be asked about: a tally, who voted which way, a bill, a name."""
from __future__ import annotations

import re
from calendar import month_name
from dataclasses import dataclass, field

TALLY = re.compile(r"\b(\d{1,3})(?: yes| ayes?| yeas?)?(?: to |[-–])(\d{1,3})\b(?! (?:years?|days|months|percent)\b)")
SIDES = {
    "yes": r"ayes?|yeas?|yes|in favor|for",
    "no": r"nays?|noes|no|opposed|against",
    "abstained": r"abstain\w*|abstentions?|present(?: \(abstain\))?|recused?|recusals?",
    "absent": r"absent|excused|not voting",
}
SIDE = re.compile("|".join(rf"(?P<{name}>\b(?:{words}))" for name, words in SIDES.items()), re.I)
BILL = re.compile(r"\b(?:[HS]\. ?(?:J\. ?|Con\. ?)?(?:R\.|Res\.)? ?|[HS][BR] ?|(?:House |Senate )?Bill (?:No\. ?)?|Ordinance (?:No\. ?)?|"
                  r"Resolution (?:No\. ?)?|Measure |Proposition |Prop\. ?|Article )[A-Z]{0,3}-?\d[\w.-]*\b")
NUMBER = re.compile(r"(?<![\w.,-])\$?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{3,}(?:\.\d+)?)(?![\w,-]|\.\d| (?:thousand|million|billion)\b)")
NOBODY = re.compile(r"none|nobody|no one", re.I)
SENTENCE = re.compile(r"(?<=[.!?])\s+(?=[A-Z$])")
MONEY = r"\$(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)"
A_HOME = re.compile(MONEY + r" home\b|\btaxable value of " + MONEY)
RESULT = re.compile(r"\b(?:taxed on|counts as|that is|saves|pays)(?: about| up to| at most)? " + MONEY)
RATE = re.compile(MONEY + r" (?:for|of|on) (?:each|every) \$(100|1,000)\b")
UNIT = re.compile(r"\b(?:each|every) \$(100|1,000)\b")
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split()
SMALL = {"jr", "sr", "ii", "iii", "iv", "v"}


@dataclass
class Vote:
    yes: int
    no: int
    names: dict[str, list[str]] = field(default_factory=dict)      # who the entry puts on each side


def vote(text: str) -> Vote | None:
    """'Passed 7 to 5. Yes: Brevik, Lord. No: Ryan. Absent: Walker.'"""
    found = TALLY.search(BILL.sub(" ", text))
    if not found:
        return None
    names = {}
    for side, said in sections(text):
        listed = re.split(r"(?<!\bSt)(?<!\b[JS]r)(?<!\bDr)(?<!\b[A-Z])\.(?:\s|$)", said, maxsplit=1)[0]
        names[side] = [n.strip() for n in re.split(r",| and ", listed) if n.strip() and not NOBODY.fullmatch(n.strip())]
    return Vote(int(found[1]), int(found[2]), names)


def sections(text: str) -> list[tuple[str, str]]:
    """What follows each heading such as "Aye:" or "Absent:", up to the next one."""
    marks = [(m.lastgroup, m.start(), m.end()) for m in re.finditer(rf"(?:{SIDE.pattern})(?=\s*:)", text, re.I)]
    return [(side, text[end:start].lstrip(" :")) for (side, _, end), (_, start, _) in zip(marks, [*marks[1:], ("", len(text), 0)])]


AGENDA_ITEM = re.compile(r"^(?:on the agenda|agenda item)\b", re.I)
AGENDA_FILE = re.compile(r"(?:^|[-_./])agenda(?:$|[-_.\d])", re.I)
DECISION = re.compile(r"\b(?:passed|approved|adopted|enacted|carried|defeated|rejected|failed|voted|unanimously)\b", re.I)


def agenda_problem(row, doc):
    """A meeting may have taken place even if we know only what was on its agenda."""
    if row["record"] not in ("meetings", "laws") or row["status"] == "cancelled":
        return False
    marked = AGENDA_ITEM.match(row["title"]) or AGENDA_ITEM.match(row["text"])
    if not marked and row["record"] == "laws":
        marked = any(AGENDA_FILE.search(part) for part in (row["doc"], (doc.get("url") or "").partition("?")[0].split("/")[-1]))
    return marked and (row["status"] != "planned" or not row["text"].endswith("Nothing is decided yet.")
                       or vote(row["text"]) or DECISION.search(row["text"]) or re.search(r"\b(?:motion|resolution|ordinance) (?:was )?(?:approved|passed|adopted)\b", row["title"], re.I))


def bills(title: str) -> list[str]:
    return [m[0].strip(" .") for m in BILL.finditer(title)]


def numbers(text: str) -> list[str]:
    """Printed numbers, without years, tallies or rounded ones such as 2.5 million."""
    return [n for n in NUMBER.findall(TALLY.sub(" ", text)) if not re.fullmatch(r"(?:19|20)\d\d", n)]


def worked_out(text: str) -> tuple[set[str], list[str]]:
    """The sums in a sentence about an example home, such as "A $200,000 home is taxed on $120,000." No law holds those numbers, so
    they can't be looked for. They have to follow from a percent or an amount in the same rule. The second list holds those that don't."""
    skip, odd = {m[1] for m in UNIT.finditer(text)}, []
    value = lambda digits: float(digits.replace(",", ""))
    shares = [float(m[1]) / 100 for m in re.finditer(r"(\d+(?:\.\d+)?)(?:%| percent)", text)] + [1 / 2 if "half" in text else 1]
    rates = [value(m[1]) / value(m[2]) for m in RATE.finditer(text)]
    for sentence in SENTENCE.split(text):
        home = A_HOME.search(sentence)
        if not home:
            continue
        said, results = home[1] or home[2], list(RESULT.finditer(sentence, home.end()))
        worth, mine = value(said), {said, *(r[1] for r in results)}
        amounts = [value(m[1]) for m in re.finditer(MONEY, text) if m[1] not in mine]
        taxed = {worth * s for s in shares} | {worth * (1 - s) for s in shares} | {worth - a for a in amounts} | {worth - sum(amounts)}
        skip.add(said)
        for found in results:
            skip.add(found[1])
            if any(abs(value(found[1]) - f) <= 1 for f in taxed | {t * r for t in taxed for r in rates}):
                taxed |= {value(found[1])}      # The tax on it can come next.
            else:
                odd.append(found[0])
    return skip, odd


def spelled(number: str) -> str:
    """140,000 the way a law writes it: one hundred forty thousand."""
    whole = number.replace(",", "")
    return _words(int(whole)) if whole.isdigit() and len(whole) < 10 else number


def _words(n: int) -> str:
    for size, name in ((1_000_000, "million"), (1_000, "thousand"), (100, "hundred")):
        if n >= size:
            return f"{_words(n // size)} {name}" + (f" {_words(n % size)}" if n % size else "")
    return ONES[n] if n < 20 else TENS[n // 10 - 2] + (f" {ONES[n % 10]}" if n % 10 else "")


def page(where: str) -> int | None:
    found = re.search(r"\b(?:pages?|p\.) ?(\d{1,4})\b", where, re.I)
    return int(found[1]) if found else None


TERM_MONTH = re.compile(r"(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])")


def term_end(until):
    return f"{month_name[int(until[5:])]} {until[:4]}" if TERM_MONTH.fullmatch(until) else until


def span(row):
    return " ".join(filter(None, (row["date"], "until " + term_end(row["until"]) if row.get("until") else "")))


def roster_title(title):
    """The office without a note about the end of the term."""
    return title.partition(". ")[0].partition(", Still listed")[0].rstrip(".")


def roster_name(text: str) -> str:
    """Some records put the printed term after the name. Keep the note out of roster comparisons and links."""
    return re.split(r"\. (?:Term (?:expires|ends|ended)|The (?:city['’]s )?page still lists)\b", text, maxsplit=1, flags=re.I)[0]


def name_words(name: str) -> list[str]:
    """The words of a name that every list prints. Initials, nicknames and Jr. come and go."""
    plain = re.sub(r"[\"“(][^\"”)]*[\"”)]", " ", name)
    return [w for w in re.findall(r"[^\W\d_]+", plain.lower()) if len(w) > 1 and w not in SMALL]
