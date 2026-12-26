"""Takes The Capitals out of the middle of a council's title, and leaves the names. A name in small letters can't be found any more, so this comes after the check for private names.
In doubt a capital stays: "The Tower Company" may be a company, and "a Policy Restricting the use" is just how a clerk writes."""
from __future__ import annotations

import re

from engine import plain, privacy

# Everyday words that are somebody's last name too, or that the word lists don't have.
MORE = frozenset("council grant succession electorate stipend rhetoric relief disconnection mosque mosques".split())
TO_DO = frozenset("fund improve coordinate appropriate develop support maintain operate purchase construct request submit build serve reduce replace update utilize conduct perform procure advertise secure".split())
# "The Project Labor Agreement" is the name of one. "A project labor agreement" is a kind.
NAMED = frozenset("act agency agenda agreement appeals association authority board budget bureau code commission committee conference corporation council court department district division fund government office plan program project series service services system tax trust".split())
OFFICERS = re.compile(r"(?:(?:city|county|town|village|vice|deputy|assistant|police|fire|traffic|interim|acting) )+(?:mayor|manager|clerk|attorney|engineer|director|chief|treasurer|solicitor|administrator)(?:'s)?")
COMPANY = frozenset("association bank church college company corporation enterprises foundation group hospital institute partners society trust university".split())
STREETS = frozenset("airport avenue beach boulevard bridge building center court creek drive hall heights highway island lake lane library park parkway place plaza river road school square station street trail way".split())
OFFICES = frozenset("board bureau commission committee department division office".split())
KINDS = frozenset("facilities parks funds programs studies agreements amendments applications appropriations bids bonds boundaries charges conditions contracts fees grants improvements leases licenses payments permits plans policies projects rates recommendations repairs requirements rules services taxes".split())
NUMBERS = r"(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)"
CAP = r"[A-Z]\w*(?:-\w+|'[A-RT-Za-rt-z]\w*)*(?:'(?= [A-Z]))?"
RUN = re.compile(rf"{CAP}(?:'s\b|(?:(?: (?:(?:of|and|&) (?:the )?)?| ?/ ?){CAP})*(?:'s\b)?)")          # A possessive ends a run: what the mayor's is stands after "the Mayor's".
SMALL = frozenset("the and for from with into its not are any all has per over under between that this through upon than within located are was who which".split())


def ordinary(word: str) -> bool:
    """A council's everyday word, and nobody's name, no place and no short form."""
    parts = [p for p in re.split(r"-", re.sub(r"'s?$", "", word)) if p]
    return all(p.lower() in MORE or p.lower() in SMALL or len(p) > 1 and not p.isupper() and p.lower() in plain.everyday() and p.upper() not in privacy.SURNAMES and p.upper() not in privacy.GIVEN and p.lower() not in plain.PROPER or p.lower() == "a" for p in parts)


def _goes(run: str, before: str, after: str, every: bool, name_before: bool) -> bool:
    """May this run of capitals become small? `every` says that the clerk writes all words with a capital, `name_before` that the word right before belongs to a name."""
    real = [w for w in re.findall(r"[A-Za-z][\w'-]*", run) if w[0].isupper()]
    low = [re.sub(r"'s?$", "", w).lower() for w in real]
    many, last = len(real) > 1, low[-1]
    if not all(ordinary(w) for w in real) or before.count('"') % 2 or name_before:
        return False
    if before.endswith("to ") and (re.match(r" (?:an?|the|\$)", after) or not many and (last in plain.VERBS.values() or last in TO_DO) or every and (low[0] in TO_DO or low[0] in plain.VERBS.values())):          # "to Form and Incorporate a District"
        return True
    numbered = re.match(r" (?:[Nn]o\.? ?|[Nn]umber )?(?!(?:19|20)\d\d [A-Za-z])(?:[\d#]|[A-Z]{1,4}\b(?!'))", after) or many and re.fullmatch(NUMBERS, last)          # Chapter 9, Phase II, Title Nine
    short_form = re.match(r" ?\((?:the )?\"?[A-Z&-]{2,}\"?\)", after)
    if numbered or short_form or re.search(r"\b(?:Inc|Ltd|Corp|Co|Local|Nos?)$", run) or re.match(r",? (?:Inc|LLC|LLP|LP|Ltd|Corp|Co|PLLC)\b", after) or re.search(r"(?:\(|\) |\b[A-Z]\. ?|\bThe )$", before):
        return False
    if many and low[0] in OFFICES or set(low) & COMPANY or "act" in low or " & " in run and not every or re.match(r"(?:City|Town|Village|County|State) of ", run):
        return False
    if re.search(r"rules on $", before):
        return True
    led = re.search(r"\b(an?|the|its|any|all|each|this|[\w-]+'s?|\d[\w,.-]*) (?:[a-z]+ )?$", before, re.I)
    led = led[1].lower() if led else ""
    if last in STREETS and led not in ("a", "an") and (many or re.match(r"\d+(?:st|nd|rd|th)$", led)):
        return False
    beside = re.search(rf"\b(?:in|at|near|on|with|from|by|between|to{'' if every else '|and'}) $", before)
    if led in ("a", "an", "the") and OFFICERS.fullmatch(run.lower()):
        return True
    if led in ("a", "an", "any", "each"):
        return every or not re.match(r",(?: and)? [A-Z]|:", after)
    if led[:1].isdigit() and not many:
        return last in ("budget", "levy", "rates", "fees", "schedule", "meetings", "report")
    if many and (last in NAMED or low[0] in NAMED) and led:
        return False
    if every:
        return not beside and not led[:1].isdigit() and not (led == "the" and re.match(r" (?:on|for|of) [A-Z]", after))
    if many:
        return not led and not beside and last in KINDS
    listed = re.match(r",(?: and| or)? [A-Z]| (?:on|for|of) [A-Z]", after) or re.search(r"[A-Z]\w+,(?: and| or)? $", before)          # "the Termination, Settlement, and Release Agreement"
    return bool(led) and not listed or last in KINDS and not beside and bool(re.search(r"\b[a-z]{4,} $", before) or before[:1].isupper() and before[:-1].lower() in plain.VERBS.values())


def easy(text: str) -> str:
    """The same title without Capitals In The Middle. Only for a title in which no private name was found."""
    first = re.match(r"\W*[\w'./$&-]+", text)
    if not first:
        return text
    head, rest = first[0], text[first.end():]
    rest = re.sub(r"(?<=[\w,;)] )(?:And|Of|For|To|In|On|By|With|An|Or|At|From|(?<!Pass )Through)(?= )|(?<=[ ](?:of|to|in|by) )A(?= )", lambda m: m[0].lower() if rest[:m.start()].count('"') % 2 == 0 else m[0], rest)
    words = [m[1] for m in re.finditer(r"(?<![\w'-])([A-Za-z][a-z'-]{3,})", re.sub(r'"[^"]*"', "", rest)) if m[1] not in SMALL]
    verbs = {m[1] for m in re.finditer(r"(?:\band|;) ([a-z]+)", rest)} & set(plain.VERBS.values())          # Ours, from "and Authorizing".
    every = sum(w[0].isupper() for w in words) >= 4 and all(w[0].isupper() or w in verbs for w in words)          # The Clerk Writes Everything Like This, so a capital says nothing.
    ing = re.compile("|".join(plain.VERBS), re.I)
    named_head = head[:1].isupper() and not ordinary(head) and head.lower() not in plain.VERBS.values()
    out, at, kept, went, name_ends = [], 0, 0, 0, len(head) if named_head else -1
    for m in RUN.finditer(rest):
        out.append(rest[at:m.start()])
        at, pieces = m.end(), [m[0]]
        if every:           # "a Policy Restricting the use" and "Form and Incorporate": a verb is no part of a name.
            pieces = [p for p in re.split(rf"(\b(?:{ing.pattern})\b)", m[0], flags=re.I) if p]
        for piece in pieces:
            lead, core, tail = re.match(r"((?:\s|(?:of|and|the|&) )*)(.*?)((?: (?:of|and|the|&))*\s*)$", piece, re.S).groups()
            before = head + "".join(out) + lead
            if not core:
                out.append(piece)
                continue
            beside = name_ends >= 0 and before[name_ends:] == " "
            if len(pieces) > 1 and ing.fullmatch(core) or _goes(core, before, tail + rest[at:] if piece is pieces[-1] else " and", every, beside):
                core, went = core.lower(), went + 1
            else:
                kept += any(not ordinary(w) and not w.isupper() for w in re.findall(r"[A-Z][\w'-]*", core)) and not re.search(r"\d", core) and len(core.split()) == 1 and not re.search(r"(?:\b(?:with|by|from|at|in|on|of|to|and)|&|,) $", before)
                if len(core.split()) > 1:
                    name_ends = len(before) + len(core)
            out.append(lead + core + tail)
    done = head + "".join(out) + rest[at:]
    if every and kept >= 2 and kept * 2 > went:          # Half of it small and half of it not is worse than what the clerk wrote.
        return text
    return re.sub(r"(?<=[a-z,;] )The (?=[A-Z])", "the ", done)
