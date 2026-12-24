"""What one dated item says that its document can be asked about: a tally, who voted which way, a bill, a name."""
from __future__ import annotations

import re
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
        listed = re.split(r"\.(?:\s|$)", said, maxsplit=1)[0]
        names[side] = [n.strip() for n in re.split(r",| and ", listed) if n.strip() and not NOBODY.fullmatch(n.strip())]
    return Vote(int(found[1]), int(found[2]), names)


def sections(text: str) -> list[tuple[str, str]]:
    """What follows each heading such as "Aye:" or "Absent:", up to the next one."""
    marks = [(m.lastgroup, m.start(), m.end()) for m in re.finditer(rf"(?:{SIDE.pattern})(?=\s*:)", text, re.I)]
    return [(side, text[end:start].lstrip(" :")) for (side, _, end), (_, start, _) in zip(marks, [*marks[1:], ("", len(text), 0)])]


def bills(title: str) -> list[str]:
    return [m[0].strip(" .") for m in BILL.finditer(title)]


def numbers(text: str) -> list[str]:
    """Printed numbers, without years, tallies or rounded ones such as 2.5 million."""
    return [n for n in NUMBER.findall(TALLY.sub(" ", text)) if not re.fullmatch(r"(?:19|20)\d\d", n)]


def page(where: str) -> int | None:
    found = re.search(r"\b(?:pages?|p\.) ?(\d{1,4})\b", where, re.I)
    return int(found[1]) if found else None


def name_words(name: str) -> list[str]:
    """The words of a name that every list prints. Initials, nicknames and Jr. come and go."""
    plain = re.sub(r"[\"“(][^\"”)]*[\"”)]", " ", name)
    return [w for w in re.findall(r"[^\W\d_]+", plain.lower()) if len(w) > 1 and w not in SMALL]
