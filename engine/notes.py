"""What a clerk's note says of a vote: how many, whether it passed, and which members. Nothing else of a note leaves this file, not even in an error, because a note also names whoever came to speak."""
from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field

LONGEST = 400_000


@dataclass(frozen=True)
class Vote:
    """One vote in a note. Numbers, a yes or no, and the numbers of members and of the amendment. There is no place here for a word of the note."""
    yes: int = 0
    no: int = 0
    passed: bool | None = None                                      # None when the note doesn't say.
    sides: dict[str, tuple[int, ...]] = field(default_factory=dict)  # side -> members. Only a side whose names are all in the council's list.
    whole: bool = False         # Every side is there.
    read: bool = True           # False: people voted here, and we can't tell how.
    voice: bool = False         # A voice vote. Nobody was counted.
    own: bool = False           # The clerk wrote the item's own action beside it.
    change: bool = False        # It was on an amendment.
    number: str = ""            # The number of that amendment: "23" or "8A". Digits and at most one letter, so no word can stand here.
    turned: bool = False        # The clerk explains that a yes to this motion was a no to the item.


SIDE = {"yes": ("yes", "yea", "yeas", "aye", "ayes", "in favor", "for"), "no": ("no", "noes", "nay", "nays", "against", "opposed"), "abstained": ("abstain", "abstained", "abstaining", "abstention", "abstentions"),
        "recused": ("recuse", "recused", "recusal", "conflict"), "absent": ("absent", "excused", "not present", "away"), "not counted": ("non-voting", "not voting", "present")}
LABEL = {word: side for side, words in SIDE.items() for word in words}
WORDS = "|".join(sorted(LABEL, key=len, reverse=True))
RESULT = {**dict.fromkeys(("carried", "carries", "passed", "passes", "prevailed", "approved", "adopted"), True), **dict.fromkeys(("failed", "fails", "defeated", "lost"), False)}
ENDED = "|".join(RESULT)
HEAD = re.compile(rf"(?<![\w-])({WORDS}) ?: ?(?:(\d{{1,2}})(?!\d)|(none)\b) ?[-–—]? ?", re.I)           # "Yes: 6 - "
TALLY = r"(\d{1,2}) ?[-–—] ?(\d{1,2})(?: ?[-–—] ?(\d{1,2}))?(?![\d-])"
COUNTS = (          # The ways a clerk writes a count without a list of who. The numbers are the groups with the result (0 when it doesn't say), the yes, the no and those who abstained.
    (re.compile(rf"\bvote:\s*{TALLY}\s*(?:motion )?({ENDED})\b", re.I), (4, 1, 2, 3)),
    (re.compile(rf"\bmotion (?:was )?({ENDED}) {TALLY}", re.I), (1, 2, 3, 4)),
    (re.compile(rf"\(({ENDED}) {TALLY}\)", re.I), (1, 2, 3, 4)),
    (re.compile(rf"\bthe vote (passes|passed|fails|failed) {TALLY}", re.I), (1, 2, 3, 4)),
    (re.compile(rf"\bcouncil,? (by) a vote of {TALLY}", re.I), (0, 2, 3, 4)),            # What it says of a closed session.
    (re.compile(rf"\bthe vote was as follows:\s*(unanimously )?{TALLY}", re.I), (0, 2, 3, 4)))
VOICE = re.compile(rf"\bmotion (?:to amend )?({ENDED}) by (?:a )?(?:unanimous )?(?:voice vote|unanimous consent)\b", re.I)
AFTER = re.compile(rf"\s*(?:[^\n()]{{0,40}}\((those opposed being )?([^()]{{1,300}})\)|({WORDS}) ?[-–—] ?)", re.I)         # "(those opposed being ...)", "(Hart - not in favor)", "No - Hart"
SAID_OF_THEM = ((re.compile(r"\bnot in favor\b|\bopposed\b|\bagainst\b|\bvoted no\b", re.I), "no"), (re.compile(r"\babstain", re.I), "abstained"), (re.compile(r"\brecus", re.I), "recused"))
CHANGE = re.compile(r"\b(?:motion|moved|seconded|carried,?|voted) (?:\w+ ){0,4}to amend\b|\bmoved (?:the|an|this) (?:\w+ ){0,3}amendment\b|\bvote was taken on amendment\b|\bamendment (?:no\. ?)?\w{1,4}\b[^\n]{0,80}$", re.I)
NUMBER = re.compile(r"\bvote was taken (?:on|to \w+) Amendment (?:No\. ?)?(\d{1,3}[A-Z]?)\.\s*$")          # Right before the count, so it is the number of this vote's amendment and of no other.
TURNED = re.compile(r"\byes\W{0,3} votes? .{0,60}\bno\W{0,3} votes?\b", re.I)
SKIP = re.compile(r"(?:[\s,;.&()]+|and\b|(?:city |town |county )?council ?(?:members?|man|woman|or|ors|lors?)\b|councill?ors?\b|members?\b|commissioners?\b|supervisors?\b|trustees?\b|alder(?:man|woman|person|men)?\b|ald\b|mayor\b|vice\b|deputy\b|pro ?-?tem(?:pore)?\b|president\b|(?:vice-)?chair(?:man|woman|person)?\b|the honorable\b)+", re.I)

GROUP = re.compile(r"\\'([0-9a-f]{2})|\\u(-?\d{1,6}) ?\??|\\([a-z]{1,32})(-?\d{1,10})? ?|\\(.)|([{}])|([^\\{}]+)", re.I | re.S)
SILENT = frozenset("fonttbl colortbl stylesheet info pict themedata colorschememapping datastore listtable listoverridetable rsidtbl generator header footer object".split())
BREAK = frozenset(("par", "line", "row", "cell", "sect", "page"))


def _plain(note: str) -> str:
    """The text of a note, which comes as RTF."""
    if "{\\rtf" in note[:40]:
        out, quiet, stack = [], False, []
        for m in GROUP.finditer(note):
            code, letter, word, _, mark, brace, text = m.groups()
            if brace == "{":
                stack.append(quiet)
            elif brace:
                quiet = stack.pop() if stack else False
            elif word and word.lower() in SILENT or mark == "*":
                quiet = True
            elif not quiet:
                out.append(bytes.fromhex(code).decode("cp1252", "replace") if code else chr(int(letter) % 65536) if letter else "\n" if word and word.lower() in BREAK else " " if word == "tab" else mark if mark and mark in "\\{}-" else re.sub(r"[\r\n]", "", text) if text else "")
        note = "".join(out)
    else:
        note = re.sub(r"<[^<>]{0,300}>", " ", note)
    return "\n".join(line for part in unicodedata.normalize("NFKC", note[:2 * LONGEST]).split("\n") if (line := " ".join(part.split())))


def _bare(text: str) -> str:
    """For comparing names: no accents, one kind of apostrophe. As long as the text it was made from."""
    return "".join((unicodedata.normalize("NFKD", c)[:1] or c).lower() if c.isalpha() else "'" if c in "’‘`´ʼ" else c for c in text)


def _ways(name: str) -> list[tuple[str, bool]]:
    """How a clerk can write a member: "Donna L. Oudkerk", "D. Oudkerk", "Oudkerk, Donna" or "Oudkerk". The second part says that it is the last name alone."""
    words = re.sub(r",? (?:jr|sr|ii|iii|iv)\.?$", "", _bare(name)).split()
    if len(words) < 2:
        return [(re.escape(words[0]), True)] if words else []
    first, ways = re.escape(words[0]), []
    for n in range(1, len(words)):
        last = r"\s".join(re.escape(w) for w in words[n:])
        if len(words[n]) < 3 or words[n].endswith("."):         # An initial begins no last name.
            continue
        ways += [(rf"(?:{first}|{first[:1]}\.?)(?:\s[\w.'-]+)?\s{last}", False), (rf"{last},?\s{first}(?:\s\w\.?(?!\w))?", False), (last, True)]
    return ways


class _Members:
    """Finds the members in a list of names. A last name that two of them share is nobody's, and somebody in office comes before somebody who was."""
    def __init__(self, members: Iterable, former: Iterable = ()):
        self.ways = []
        for group in (members, former):
            found = {}
            for m in group:
                for name in {m.name, m.printed}:
                    for way, alone in _ways(name):
                        found.setdefault(way, (alone, set()))[1].add(m.id)
            self.ways += [(re.compile(rf"{way}(?:,? (?:jr|sr|ii|iii|iv)\b\.?)?(?![\w'-])"), next(iter(ids))) for way, (_, ids) in sorted(found.items(), key=lambda w: (w[1][0], -len(w[0]))) if len(ids) == 1]

    def read(self, text: str, most: int) -> tuple[tuple[int, ...], int]:
        """The members named from the start of this text on, at most so many, and where the list ends. The first name that isn't theirs ends it."""
        bare, at, found = _bare(text), 0, []
        while len(found) < most:
            if skip := SKIP.match(bare, at):
                at = skip.end()
            hit = next(((m, id) for way, id in self.ways if (m := way.match(bare, at))), None)
            if not hit or hit[1] in found:
                break
            found.append(hit[1])
            at = hit[0].end()
        return tuple(found), at


def read(note: str, members: Iterable, former: Iterable = (), action: str = "") -> tuple[Vote, ...]:
    """The votes in a clerk's note, in the order of the note. `members` are those in office on the day of the meeting, and `action` is what the city filed the item under.
    A city's list can end a term while its votes go on. So `former` are looked for too, and council.rows() only takes them when they voted that day by the city's own list."""
    if not note:
        return ()
    try:
        return tuple(_votes(_plain(note[:LONGEST]), _Members(list(members), list(former)), _bare(action).strip(" .")))
    except Exception:           # Its message could hold the note. This stands for a vote that we can't read, and says nothing else.
        return (Vote(read=False),)


def _votes(text: str, members: _Members, action: str) -> list[Vote]:
    found = sorted([*_rolls(text, members), *_counts(text, members), *_voices(text)], key=lambda f: (f[0], -f[1]))
    votes, end = [], 0
    for start, stop, vote in found:
        if start < end:         # "Approved 5-1 by the following vote", and then the list itself.
            continue
        before = text[max(end, start - 4000):start]
        beside = _bare(before[-600:] + text[start:stop + 60])
        votes.append(Vote(**{**vars(vote), "own": bool(action) and bool(re.search(rf"\b{re.escape(action)}\b", beside)), "change": bool(CHANGE.search(before)), "number": n[1] if (n := NUMBER.search(before[-120:])) else "", "turned": bool(TURNED.search(before[-400:]))}))
        end = stop
    return votes


def _sides(counted: dict[str, int], named: dict[str, tuple[int, ...]], listed: bool, members: _Members) -> tuple[dict, bool]:
    """The sides whose names are all in our list, and whether that is everybody. Somebody on two sides makes the whole list worthless."""
    sides = {side: ids for side, ids in named.items() if side != "not counted" and len(ids) == counted.get(side)}
    everybody = [id for ids in sides.values() for id in ids]
    if len(everybody) != len(set(everybody)):
        return {}, False
    return sides, listed and all(side in sides for side, n in counted.items() if n and side != "not counted")


def _rolls(text: str, members: _Members):
    """A list with a number for each side: "Yes: 5 - Hart, Lee ... No: 1 - Moss"."""
    heads, n = list(HEAD.finditer(text)), 0
    while n < len(heads):
        roll, counted, named = [heads[n]], {}, {}
        side = LABEL[heads[n][1].lower()]
        while True:
            head = roll[-1]
            following = heads[n + len(roll)] if n + len(roll) < len(heads) else None
            many = int(head[2] or 0)
            until = min(following.start() if following else len(text), head.end() + 60 * many + 40)
            ids, at = members.read(text[head.end():until], many)
            counted[side], named[side] = many, ids
            stop = head.end() + at
            if not following or following.start() - head.end() > 60 * many + 40:
                break
            side = LABEL[following[1].lower()]
            if side in counted or re.search(r"\b(?:motion|vote)\b", text[stop:following.start()], re.I):
                break
            roll.append(following)
        n += len(roll)
        if "yes" not in counted and "no" not in counted or not {"yes", "no"} & {LABEL[roll[0][1].lower()]}:
            continue
        start, lead = roll[0].start(), text[max(0, roll[0].start() - 160):roll[0].start()]
        said = list(re.finditer(rf"\b({ENDED})\b(?: {TALLY})?(?= by (?:the|a) following\b[^\n]{{0,40}}\bvote\b[^\n]{{0,3}}\s*$)", lead, re.I))
        yes, no = counted.get("yes", 0), counted.get("no", 0)
        # "For: 5, against: 2" can also count who came to speak. Without a word of a vote before it, it takes members on each side.
        if not said and not all(named[side] for side in ("yes", "no") if counted.get(side)):
            continue
        result = RESULT[said[-1][1].lower()] if said else True if yes and not no else None
        differs = said and said[-1][2] and {int(said[-1][2]), int(said[-1][3])} != {yes, no}
        sides, whole = _sides(counted, named, True, members)
        # The tally before the list belongs to it, so that it isn't read as a vote of its own.
        yield start - (len(lead) - said[-1].start() if said else 0), stop, Vote(yes, no, result, sides, whole, not differs and yes + no > 0)


def _counts(text: str, members: _Members):
    """A count alone, with at most the names of those who weren't for it."""
    for pattern, (result, *order) in COUNTS:
        for m in pattern.finditer(text):
            yes, no, abstained = (int(m[g] or 0) for g in order)
            passed = RESULT[m[result].lower()] if result else True if yes and not no else None
            counted, named, stop = {"yes": yes, "no": no, "abstained": abstained}, {}, m.end()
            for _ in range(4):
                after = AFTER.match(text, stop)
                if not after:
                    break
                if after[2]:            # In brackets.
                    side = "no" if after[1] else next((side for pattern_, side in SAID_OF_THEM if pattern_.search(after[2])), "")
                    if not side:
                        break
                    ids, _ = members.read(re.sub(r"^\s*(?:abstained|opposed|not in favor|recused) ?[-–—:]? ?", "", after[2], flags=re.I), counted.get(side) or 20)
                    stop = after.end()
                else:
                    side = LABEL[after[3].lower()]
                    ids, at = members.read(text[after.end():after.end() + 60 * (counted.get(side) or 20)], counted.get(side) or 20)
                    if not ids:
                        break
                    stop = after.end() + at
                if side not in ("yes", "not counted"):
                    counted[side], named[side] = counted.get(side) or len(ids), ids
            told = named.get("no")
            # "Failed 4-3" can have the larger number first. Then only the names can say which side it was.
            sure = passed is not False or yes <= no or told is not None and len(told) == no
            sides, _ = _sides(counted, named, False, members)
            yield m.start(), stop, Vote(yes, no, passed, sides, False, sure and yes + no > 0)


def _voices(text: str):
    for m in VOICE.finditer(text):
        yield m.start(), m.end(), Vote(passed=RESULT[m[1].lower()], voice=True)
