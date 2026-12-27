"""Turns what a city's meeting system says into the same folders as every other record: officials, meetings and laws."""
from __future__ import annotations

import csv
import io
import json
import re
import time
import unicodedata
import urllib.request
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from engine import download, easy, motion, notes, plain, privacy, registry, source

RECORDS = ("officials", "meetings", "laws")
BACK, AHEAD, AGAIN = 60, 60, 45        # Days: on the first run, to look ahead, and to look back each day.
MOST_AGENDA = 40
A_LIST = 5          # This many items with the same people against are one vote on a list, not that many pieces of news.


AGENT = "civic-data-client/1.0"


class Stopped(Exception):
    """This city can't be read safely today. What we have stays as it is."""


class _SameSite(urllib.request.HTTPRedirectHandler):
    """We read the rules of one website, so we go to no other one."""
    def redirect_request(self, request, fp, code, message, headers, new):
        bare = lambda address: (urlsplit(address).hostname or "").removeprefix("www.")
        if download.address_problem(new) or bare(new) != bare(request.full_url):
            raise Stopped("the site sends us to another website")
        return super().redirect_request(request, fp, code, message, headers, new)


_OPENER = urllib.request.build_opener(_SameSite)


def ask(address: str, accept: str, seconds: float):
    """Open an official address the way every reader here does: with a plain name, and never sent on to somebody else's website."""
    if problem := download.address_problem(address):
        raise Stopped(f"the address {problem}")
    return _OPENER.open(urllib.request.Request(address, headers={"User-Agent": AGENT, "Accept": accept}), timeout=seconds)


def slowly(answer, most: int, seconds: float) -> bytes:
    """An answer that drips in could hold up every other city, so there is a time limit on the whole of it."""
    end, parts, size = time.monotonic() + seconds, [], 0
    while part := answer.read1(65536):       # read1 comes back after one piece, so a trickle can't outlast the limit.
        parts.append(part)
        size += len(part)
        if size > most or time.monotonic() > end:
            raise Stopped("the answer is too long, or too slow")
    return b"".join(parts)


@dataclass
class Member:
    id: int
    name: str
    printed: str
    seat: str
    start: str
    until: str
    where: str = ""         # "District 3", when the city keeps it apart from the title.
    own: bool = True        # From the list of the council itself, and not from one of its work sessions.


@dataclass
class Meeting:
    id: int
    body: str
    council: bool
    date: str
    time: str
    room: str
    note: str
    agenda_out: bool | None     # None when the city's page didn't say.
    url: str
    read: bool = False      # The minutes are final, so the city's page shows its votes.
    held: bool = False      # We already have it as it is now.
    built: bool = False     # The site's agenda tool made its page, which can be empty until somebody writes on it.


@dataclass
class Item:
    id: int
    meeting: int
    date: str
    title: str
    kind: str
    action: str
    flag: str
    consent: bool
    file: str
    tally: str
    url: str
    matter: bool
    words: str = ""         # What the clerk wrote about the motion. Never printed whole, because it can name anybody.
    order: int = 0          # Its line in the minutes. The numbers of the items don't follow the evening.
    number: str = ""        # Its number on the agenda.
    name: str = ""          # A short name some cities give the matter, beside the title.
    votes: list[tuple[int, str, str]] = field(default_factory=list)
    written: tuple[notes.Vote, ...] = ()        # The votes in the clerk's note about it. The note itself is never kept.
    noted: notes.Vote | None = None             # Set when this line is one of those votes, and not one on the city's list. See settled().
    nth: int = 0                                # Which of them, when it came before the item's own vote.
    on_list: bool = False                       # Its votes are those on a whole list, by the service's own numbers.
    change: str = ""                            # The number of the amendment that this vote was on, from the note: "23".
    differs: str = ""                           # What the other of the two says, when the list and the note count one vote in two ways.


@dataclass
class Council:
    members: list[Member]
    meetings: list[Meeting]
    items: list[Item]
    asked: int = 0
    since: str = ""         # The first day that was asked about.
    motions: tuple[int, int] = (0, 0)       # In all past meetings of the answer, also those that we hold: how many motions, and how many of them we can't read.
    by_member: set[int] = field(default_factory=set)        # Items whose votes were gathered member by member. See legistar._votes().
    unsure: str = ""        # The last day of something of the council's that we left out, because it may be an agenda and may not.


# How a vote is written. "Absent" is filed as a no in some cities and as a yes in others, so only the word counts.
SIDES = {**dict.fromkeys(("aye", "ayes", "yes", "yea", "yeas", "yeah", "affirmative", "in favor", "for", "voting aye", "voting yes", "approve", "approved", "y"), "yes"),
         **dict.fromkeys(("no", "noes", "nay", "nays", "negative", "against", "opposed", "voting nay", "voting no", "oppose", "n"), "no"),
         **dict.fromkeys(("abstain", "abstained", "abstaining", "abstention", "present"), "abstained"), **dict.fromkeys(("recused", "recuse", "conflict", "recusal", "disqualified"), "recused"),
         **dict.fromkeys(("absent", "excused", "not present", "out", "did not vote", "out of room", "not voting", "absent/excused", "away", "absent excused", "excused absence", "absent(nv)", "", "null"), "absent"),
         **dict.fromkeys(("non-voting", "non voting", "nonvoting", "presiding", "vacant", "mayor", "n/a", "chair"), "not counted"), **dict.fromkeys(("voice vote", "voice"), "voice")}

SAYS = {                    # When the motion passed, and when it failed. "Passed" alone is only said of the item itself.
    "override": ("The council overrode the veto", "The council didn't override the veto"),
    "sustain": ("The veto stands", "A try to let the veto stand failed"),
    "deny": ("Turned down", "A try to turn it down failed"),
    "withdraw": ("Taken off the agenda", "A try to take it off the agenda failed"),
    "again": ("The council agreed to vote on it again", "A try to vote on it again failed"),
    "refer": ("Sent to a committee or a later meeting", "A try to send it back failed"),
    "first": ("Passed a first vote. It needs another one", "Failed on its first vote"),
    "introduce": ("Introduced. The vote that counts comes later", "A try to introduce it failed"),
    "second": ("Passed on its second reading", "Failed on its second reading"),
    "final": ("Passed on its final reading", "Failed on its final reading"),
    "never": ("Put off with no new date", "A try to put it off failed"),
    "later": ("Put off", "A try to put it off failed"),
    "change": ("Changed before the final vote", "A try to change it failed"),
    "changed": ("Passed with changes", "Failed"),
    "receive": ("Received, with nothing decided", "A try to receive it failed"),
    "shelve": ("Put on file without passing it", "A try to put it on file failed"),
    "confirm": ("Confirmed", "Not confirmed"),
    "pass": ("Passed", "Failed"),
}
MOTIONS = re.compile(        # Votes about the meeting, not about the matter.
    r"^\W*(?:adjourn|recess|excus|reconven|roll ?call|convene|open(?:ed)?\b|clos(?:e|ed|ing)\b|enter into|(?:to )?waiv|dispense|suspen|call (?:for )?the|relieve|took out of order|take out of order|move to consider|extend)|"
    r"\b(?:rules? (?:be )?suspended|suspend\w* the rule|suspension(?! of mgo)|off (?:the )?table|closed session|executive session|adjourned|previous question|public hearing set|reconvene|(?:open|clos)\w* .{0,20}hearing|"
    r"hearing (?:closed|opened|held)|waive .{0,40}(?:reading|requirement|rule)s?|emergency clause|consent agenda|agenda be)\b|^emergency$", re.I)
PROCEDURE = re.compile(
    r"^\W*(?:motion (?:to |for )?)?(?:the )?(?:adjourn|recess|reconven|roll ?call|call to order|excus|clos(?:e|ed|ing) (?:the )?(?:session|public hearing|meeting)|executive (?:\(closed\) )?session|open (?:the )?public hearing|"
    r"(?:approval|adoption|approve|adopt|accept\w*)?(?: of)?(?: the)? ?(?:meeting |regular |city council |council )*(?:agenda|minutes|order of business|consent (?:agenda|calendar|items?|section))|"
    r"suspen\w+ (?:of )?(?:the )?rules|waiv\w+ (?:of )?(?:the )?(?:full |further |2nd |second |first )*(?:reading|rules)|consent\b|minutes\b|public comment|pledge|invocation|extend the meeting|omnibus|reorder|take .{0,30}out of order|"
    r"motion to hear|welcome to|enter(?:ing)? into (?:a |an )?(?:closed|executive)|(?:call|motion|request) for (?:an? )?(?:closed|executive) session|new business\b.{0,40}$|old business|unfinished business.{0,20}$|amend(?:ing)? (?:the )?agenda|e?xcused? absen|certif\w+ (?:of )?(?:the )?(?:closed|executive)|consideration of motion to use omnibus|agenda\b|items? removed|untimely|reading (?:of|and approval))|\bminutes (?:of|from|for|held)\b|^\W*.{0,80}\bminutes\W*$|(?:session|meeting) minutes\b|approv\w+ (?:of )?(?:the )?.{0,60}\bminutes\b", re.I)
EVERYDAY = re.compile(
    r"\b(?:proclam|recogni[sz]|commend|honou?r(?:ing|ary)|congratulat|condolenc|memorial (?:resolution|adjourn)|in memory|sorrow|\bbirthday|retirement of|payment of (?:bills|claims)|(?:pay|appropriat)\w* .{0,40}claims|audited claims|referral calendar|introduction (?:and|&) referral|bills and claims|warrants?\b.{0,20}(?:list|register)|check register|"
    r"accounts payable|claims (?:list|docket)|disbursement|monthly report|quarterly report|receive and file|informational|licen[cs]e|special event|block party|raffle|noise permit|tag day|banner|"
    r"tax (?:refund|abatement|correction|roll|foreclos)|refunds?\b|surplus|plat\b|replat|surety|easement|encroachment|travel|donation|personnel (?:matters|report)|appoint|nominat|confirm(?:ing|ation)? .{0,40}(?:board|commission|committee)|"
    r"special assessment|weed|nuisance abatement|sidewalk assessment|set(?:ting)? (?:a |the )?(?:date|public hearing)|call(?:ing)? for (?:a )?public hearing|notice of)", re.I)
EVERYDAY_KINDS = re.compile(r"\b(?:minutes|proclam|licen|claim|appoint|communication|present|ceremon|honorary|informational|closed|executive|e-session|personnel|report of|transmittal|recogni|consent|memorial|donation|surety|petition|commendation)", re.I)
TESTS = re.compile(r"\b(?:test|testing|demo|training|template|sample|do not use|dummy)\b(?! (?:score|result|kit|site|well|lane|drive|road|scor))", re.I)
NOT_SEATED = re.compile(r"deputy(?! mayor)|clerk|attorney|manager|non-?\s?voting|appointee|secretary|staff|administrator|student|youth|counsel\b|liaison|director|treasurer|auditor|ex.?officio|parliamentarian|advis", re.I)
ONCE = re.compile(r"\b(?:cancel\w*|postponed|rescheduled|no meeting|not be held)\b", re.I)

# What we say of a title that may name somebody. A label has to be right for every title it fits, so each pattern is narrow, and a title that fits none is only called what it is: a resolution.
CASES = tuple((re.compile(p, re.I), says) for p, says in (
    (r"\b(?:re-?)?appoint|nominat", "An appointment"), (r"\bclaims?\b|\bsettle|lawsuit|litigation|\bvs?\.\s|workers'? comp|plaintiff", "A claim or a lawsuit"),
    (r"rezon|zoning|zone change|variance|(?:special|conditional) use|land use|site plan|planned (?:unit )?development|\bPUD\b|comprehensive plan|annexation|subdivision|\bplat\b", "A case about how land may be used"),
    (r"\blicen[cs]es?\b|\bpermits?\b(?! (?:the|a|an|for the city) )|liquor|alcohol", "A license or permit"), (r"\bappeals?\b", "An appeal"),
    (r"correction order|nuisance|demoli|\babate|\bcondemned|condemnation|code enforcement|unsafe building|vacant building", "A case about a property"),
    (r"easement|right-of-way|\bdeeds?\b|\bparcels?\b|\bleases?\b|\breal (?:property|estate)\b|\b(?:purchase|sale|sell|buy|acquire|acquisition|convey|conveyance|donation|transfer) (?:of )?(?:[\w-]+ ){0,4}(?:land|property|properties|lots?|buildings?|homes?|houses?)\b", "A land or property deal"),
    (r"\bemployment|at-will|salary|salaries|compensation|(?<!for )\bhir(?:e|ing)\b|\bretire(?:ment|d)?\b", "A job or a person's pay"), (r"\btax(?:es)?\b|special assessment", "Something about taxes"), (r"\bcontracts?\b|\bagreements?\b", "A contract"),
    (r"\bhonou?r(?:s|ing)\b|\bhonorary|\bcommend|\brecogni[sz]|\bin memor(?:y|iam)|\bmemorial (?:resolution|adjourn)|\bmemorializ|condol|congrat|sorrow", "Honoring a person")))

# Where a private person is most likely to be named. These are wide on purpose: they only decide how strictly a title is read.
CASE = re.compile(r"\b(?:re-?)?appoint|nominat|to (?:serve|the board)|\bclaims?\b|settle|lawsuit|litigation|\bvs?\.\s|workers'? comp|plaintiff|rezon|zoning|zone change|variance|(?:special|conditional) use|land use|site plan|planned (?:unit )?development|\bPUD\b|"
                  r"comprehensive plan|annex|subdivi|\bplat\b|licen[cs]e|permit|liquor|alcohol|appeal|correction order|nuisance|demoli|abate|condemn|code enforcement|unsafe|vacant building|easement|right-of-way|acqui|purchase|sale of|convey|deed|\bparcel|lease|"
                  r"at-will|salary|compensation|employ|\bhir(?:e|ing)|retire|applica(?:nt|tion)|petition|owner|request (?:of|by)|on behalf", re.I)
PERSONAL = re.compile(CASE.pattern.replace("purchase|", "").replace("applica(?:nt|tion)", "applicant") + r"|fee title|real property|property (?:at|of|located|known)|land from|proclai?m|congratul|honou?r(?:s|ing|ary)?\b|commend|recogni[sz]|condol|sorrow|award (?:to|for)|in memor|"
                      r"birthday|appreciation|resign|citation|swear|sworn|badge|travel|\bpage for|introduc\w* the|confirm|farewell|anniversar", re.I)
BODY = re.compile(r"\bto (?:the |serve on the |fill .{0,30}on the )?((?:[A-Z][\w'&.-]+,? (?:(?:and|of|for|the|on|&) )*){0,8}(?:Board|Commission|Committee|Authority|Council|Agency|Task Force|Corporation|Trustees|District)(?: of [A-Z]\w+)?)")
CAPITAL = r"(?:(?:Mc|Mac|De|Di|La|Le|Van|O')[A-Z][a-z]+(?:-[A-Z][a-z]+)*|[A-Z][a-z]+(?:['-][A-Z]?[a-z]+)*(?![A-Za-z])|[A-Z]\.|[A-Z](?= [A-Z][a-z]))"
NAME = re.compile(rf"\b{CAPITAL}(?:,? (?:{CAPITAL}|(?:de|la|del|van|von|der|bin|III?)\b|[JS]r\b\.?)){{1,4}}")
LEGAL = re.compile(r"[ ,]*(?:inc|llc|l\.l\.c|llp|lp|corp|ltd)\b", re.I)
STREET = re.compile(r"AVE|AVENUE|RD|BLVD|BOULEVARD|PARKWAY|PKWY|HIGHWAY|HWY|SCHOOL|LIBRARY|ELEMENTARY")
SOMEBODY = re.compile(r"\b(?:with|by|against|favor of|(?:claims?|appeal|application|request|behalf|petition|lawsuit|case|matter|estate|(?:re)?appointment) of|(?:re)?appoint(?:ing)?|applicant|owner|petitioner|claimant|nominee|from|vs?\.?|pay|to)\W*$|\($", re.I)      # What comes before Mr. Hill, and seldom before a hill.
PARTNER = re.compile(r"\b(?:[Ww]ith|[Bb]y|[Ff]rom|[Tt]o) (?=([A-Z][a-z]+)(?: [A-Z]\.?)? ([A-Z][a-z]+(?:-[A-Z][a-z]+)?))")
COMPANY = re.compile(r"\b(?:Inc|LLC|L\.L\.C|LLP|LP|Ltd|Corp|Corporation|Company|Co|Associates|Partners|Partnership|Group|Services|Solutions|Systems|Construction|Engineering|Consulting|Contracting|Holdings|Properties|Investments|Enterprises|"
                     r"Industries|International|Technologies|Foundation|Trust|Bank|Church|Ministries|Homes|Builders|Development|Developers|Realty|Architects|Design|Electric|Paving|Trucking|Supply|Center|Club|School|University|College|"
                     r"Hospital|Clinic|Association|Society|Institute|Alliance|Coalition|Council|Commission|Committee|Department|Division|Office|Authority|District|Agency|Bureau|Board|Court|Union|Local|County|City|State|Town|Village)\b")
NUMBER_ON_STREET = re.compile(r"\b\d{1,6}(?:-\d+)?(?: ?&? ?\d{1,6})?(?: ?1/2)? (?=(?:[NSEW]\.? |North |South |East |West )?(?:\d+(?:st|nd|rd|th)|[A-Z][\w.']+)(?: [A-Z][\w.']+){0,3} (?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Boulevard|Way|Ct|Court|Pl|Place|Ter|Terrace|Cir|Circle|Pkwy|Hwy|Trail|Loop)\b)", re.I)
ONLY_A_CASE = re.compile(r"^(?:[A-Z]{1,5}[-/ ]?){1,3}\d{2,4}[-–]\d+[\w-]*(?: [A-Z][\w.&'-]*)+$")        # "PRS 26-1234 Dana Roe": a number and whoever asked.
THEIRS = re.compile(r"(?:'s)?(?: [\w'&-]+){0,5} (?:claims?|lawsuit|case|matter|settlement|appeal|application|petition|appointment|estate|litigation)\b", re.I)
A_PLACE = re.compile(r"\b(?:at|in|near|on|along|through|around|behind|for the|of the|the) $", re.I)
MONEY = re.compile(r"\$\d[\d,]*(?:\.\d+)?(?: (?:million|billion))?")


CURLED = re.compile(r"[’‘`´ʼ]")


def unblocked(text: str) -> str:
    """O’BRIEN is O'Brien and MARY RAO is Mary Rao, wherever a name is looked for. LLC and UPMC stay what they are."""
    text = CURLED.sub("'", text)
    found = list(re.finditer(r"[A-Za-z][A-Za-z']*(?:-[A-Za-z']+)*", text))
    strange = [m[0][0].isupper() and m[0].lower() not in plain.placed() and not LEGAL.fullmatch(m[0]) and not COMPANY.fullmatch(m[0].title()) for m in found]
    named = [m[0] in privacy.GIVEN or m[0] in privacy.SURNAMES or len(m[0]) > 4 for m in found]
    out, end = [], 0
    for n, m in enumerate(found):
        beside = any(0 <= k < len(found) and strange[k] and (named[k] or not found[k][0].isupper()) for k in (n - 1, n + 1))
        block = len(m[0]) > 1 and m[0].isupper() and not LEGAL.fullmatch(m[0]) and (named[n] or beside)
        out += [text[end:m.start()], m[0].title() if block else m[0]]
        end = m.end()
    return "".join(out) + text[end:]


@lru_cache(maxsize=1)
def _towns() -> frozenset[str]:
    """Names of places with two words or more, such as Rancho Cucamonga. The ones that a person could have are left out."""
    names = {row["name"].upper() for state in registry.states() for row in registry._rows(state)}
    return frozenset(n for n in names if " " in n and not (n.split()[0] in privacy.GIVEN and n.split()[-1] in privacy.SURNAMES))


WHERE = re.compile(r"\b(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Blvd|Boulevard|Way|Ct|Court|Pl|Place|Ter|Terrace|Cir|Circle|Pkwy|Parkway|Hwy|Highway|Trail|Loop|Pike|Parks?|Creek|Lake|River|Subdivision|Addition|Plaza|Square|Heights|"
                   r"Station|Expressway|Neighborhoods?|Bridge|Island|Beach|Townships?|Airport|Dam|Nursery|Apartments|Library|Museum|Code|Ordinances?|Act|Plan|Program|Project|Fund|Department|Laws|Title|Chapter|Article|Section|Charter|Map|Area|Zone|Overlay|Corridor|Residence|Stadium|Amphitheat(?:er|re)|Gardens?|Mall|Zoo|Forest|Pier|Landing)\b")
SITS = re.compile(r"\b(?:Board|Commission|Committee|Council|Court|Agency|Authority|Department|Office|Division|Library|Museum|Academy|School|Center|Hospital)\b")
TITLED = re.compile(r"\b(?:Mr|Mrs|Ms|Miss|Dr|Judge|Officer|Sergeant|Sgt|Lieutenant|Lt|Captain|Capt|Detective|Firefighter|Deputy|Reverend|Rev|Pastor|Professor|Coach)\.? (?!and\b|of\b)[A-Z][a-z']+(?! ?(?:" + WHERE.pattern[5:-3] + r")\b)")
ELECTED = r"(?:Mayor|Council ?(?:[Mm]ember|man|woman|or|president)|Alder(?:man|woman|person)|Commissioner|Supervisor|Trustee|Governor|Senator|Judge|Justice|Sheriff)"         # In a claim or an appeal, a president or a representative can be anybody's.
ALONE = re.compile(r"\b([A-Z][a-z]+)(?:'s?)? (?:[Pp]roperty|[Vv]ariance|[Aa]ppeal|[Cc]laim|[Ee]state|[Rr]esidence|[Aa]nnexation|[Rr]ezoning|[Ll]awsuit|[Ss]ettlement|[Mm]atter|[Cc]ase|[Hh]ome)\b|"
                   r"\b(?:[Aa]ppeal|[Cc]laim|[Rr]equest|[Aa]pplication|[Ee]state|[Hh]ome|[Mm]atter) of ([A-Z][a-z]+)(?![\w'-]| [A-Z&])")          # "the Roe variance", "claim of Roe"
FAMOUS = re.compile(r"(?:Dr\.? )?Martin Luther King,?(?: Jr\b\.?)?|(?:Edward|Edmund) Byrne|Paul Coverdell|Rosa Parks|C[eé]sar Ch[aá]vez")          # Streets and federal grants in every city.
NICKNAME = re.compile(r" ?[\"'(“][A-Z][a-z]+[\"')”] (?=[A-Z][a-z])")          # Judith "Judy" Rios


def unknown(text: str, public: frozenset[str], alike: bool = False) -> bool:
    """Is there a run of capitals that we can't place? Not a company, not a place, nobody in office, and at least one word that councils don't use. Where a private person may be named, that is enough to say less.
    With `alike` it also has to look like a person: two unknown words beside each other, or a first name before one."""
    text, lasts = NICKNAME.sub(" ", unblocked(FAMOUS.sub("City", text))), {p.split()[-1] for p in public}
    for m in NAME.finditer(text):
        for part in re.finditer(r"[^,]+", m[0]):            # "Dana Roe, Representative" and "Oaks, Dana Roe" are runs too, and the name is a part of them.
            words, start, after = part[0].split(), m.start() + part.start(), text[m.start() + part.end():]
            if len(words) < 2 or LEGAL.match(after) or " ".join(words).upper() in _towns():
                continue
            known = COMPANY.search(part[0]) or WHERE.search(part[0]) or re.match(rf"(?:(?: | ?& |-)[A-Z][\w.'-]*){{0,2}} (?:& )?(?:{COMPANY.pattern}|{WHERE.pattern})", after)
            if known and (alike or not SITS.search(f"{part[0]}{after[:60]}")):
                continue
            if known:           # "Appointment Dana Roe Library Board": what stands before the board can still be a person.
                words = SITS.split(part[0])[0].split()
                if len(words) < 2:
                    continue
            bare = [w.strip(".,'").upper() for w in words]
            if f"{bare[0]} {bare[-1]}" in public:
                continue
            strange = [any(p.lower() not in plain.placed() for p in re.sub(r"'s?$|[.,]", "", w).split("-") if len(p) > 1 and not re.fullmatch("[IVX]+", p)) for w in words]
            named = bare[0] in privacy.GIVEN and any(w in privacy.SURNAMES for w in bare[1:])
            office = privacy.OFFICE if alike else ELECTED
            if re.search(rf"\b{office}\W*$", text[:start]) or re.search(rf"\b{office} (?=[A-Z])", part[0]):          # Mayor Dana Roe
                continue
            if not alike and not known and (named or any(strange)):
                return True
            pair = lambda a, b: strange[a] and strange[b] or bare[a] in privacy.GIVEN and (strange[b] or bare[b] in privacy.SURNAMES)          # Neighbors, with at most an initial between them.
            whole = [n for n, w in enumerate(bare) if len(w) > 1]
            if (alike or known) and any(pair(a, b) for a, b in zip(whole, whole[1:])) and not lasts & set(bare) and not re.match(rf",? (?:the |acting |interim |as )*{privacy.OFFICE}", after, re.I):
                return True
    return not alike and (any(m[0].split()[-1].upper() not in lasts for m in TITLED.finditer(text)) or any((m[1] or m[2]).lower() not in plain.placed() for m in ALONE.finditer(text)))


def quoted(words: str, public: frozenset[str] = frozenset()) -> str:
    """The clerk's own words for a motion, when they are short, plain and name nobody private. A motion that is cut could say the opposite, so it is all or nothing."""
    text = CURLED.sub("'", re.sub(r"[\"“”]+", "'", plain.UNSEEN.sub("", words))).strip(" :;,.")
    text = re.sub(r"(\$[\d,]+)\.00\b", r"\1", text)
    if not re.fullmatch(r"[A-Za-z0-9 ,/()'’&$%#:–-]{1,130}", text) or re.search(r"\d+ ?(?:to|-|–) ?\d+", text) and re.search(r"\b\d+ to \d+\b", text) or privacy.text_problem(text):
        return ""
    return "" if private_name(text, public, True) or private_name(unblocked(text), public, True) or private_name(text.title(), public, False) or unknown(text, public) else text          # A quote needs no name, so one that we can't place is enough.


def moved(item: Item) -> motion.Motion:
    """What the vote was on, from the clerk's words. The agenda says when it is only a first reading."""
    found = motion.read(item.action, item.words, " ".join(item.title.split()), item.date, item.file, item.number)
    if found.kind == "receive" and re.search(r"\b(?:ordinance|resolution|bill)\b", item.kind, re.I):       # A report is received. A bill that is only filed is over, and it never passed.
        return replace(found, kind="shelve")
    return replace(found, kind="first") if found.kind == "pass" and motion.first_reading(item.title) else found


def outcome(item: Item, public: frozenset[str] = frozenset()) -> tuple[bool | None, str]:
    """Did the motion pass, and what did that do? The item itself passes or fails only when the motion was to approve it."""
    passed = True if item.flag.startswith("pass") else False if item.flag.startswith("fail") else None
    found = moved(item)
    if found.kind == "part":
        return passed, f"One {'appointment' if re.search('appoint', item.title, re.I) else 'part of it'} {'passed' if passed else 'failed'}"
    if found.kind == "later" and passed and found.until:
        far = date.fromisoformat(found.until) - date.fromisoformat(item.date) > timedelta(300)
        return passed, f"Put off to {told(found.until).partition(', ')[2]}" + (f", {found.until[:4]}" if far else "")
    if found.kind in SAYS:
        return passed, SAYS[found.kind][0 if passed else 1]
    words = quoted(found.words or item.action, public)
    if words.startswith(("to ", "that ")):
        return passed, f'A motion "{words}" {"passed" if passed else "failed"}'
    if words:
        return passed, f'The city wrote "{words}"' if passed else f'A motion the city wrote down as "{words}" failed'
    if item.noted:
        return passed, "A vote about it" if passed is None else f"A motion about it {'passed' if passed else 'failed'}"
    return passed, f"A motion about it {'passed' if passed else 'failed'}. The city's page has its words"


ENDED = re.compile(r"\b(carried|passed|prevailed|was adopted|adopted unanimously|defeated|failed|lost|died)\b", re.I)


def contradicted(item: Item, counted: int) -> bool:
    """The clerk wrote that it failed, and filed it as passed. "The motion carried by the following vote" stands under every vote in some cities, so a failed vote with a count isn't one."""
    said = [w.lower() for w in ENDED.findall(item.words)]
    failed = said and said[-1] in ("defeated", "failed", "lost", "died")
    return bool(said and (failed and item.flag.startswith("pass") or not failed and item.flag.startswith("fail") and not counted))


def count(item: Item) -> tuple[dict[str, list], list[str]]:
    """side -> [(member, name)], and the words nobody has explained to us yet."""
    found, strange = defaultdict(list), []
    for member, name, word in item.votes:
        side = SIDES.get(word.strip().lower())
        if side:
            found[side].append((member, name))
        else:
            strange.append(word)
    return found, strange


BUDGET = re.compile(r"(?:Communication from the Mayor (?:relating to|regarding) )?(the (?:proposed )?\d{4} (?:proposed )?(?:operating |capital )?budget)\.?$", re.I)


def settled(items: list[Item]) -> list[Item]:
    """Every vote once, from the city's list of votes and from the clerks' notes. A vote that only a note has becomes a line of its own.
    Where the two count one vote in two ways, neither is taken silently: the line says what the other one says. Of an item passed on a list, the city's list has the vote on the whole of it, so there the note is right about the item."""
    out, items = [], list(items)
    for n, (above, item) in enumerate(zip(items, items[1:]), 1):          # Deltona writes "carried by the following vote:" under the item, and the vote itself on a line without a name.
        if (item.written and item.meeting == above.meeting and not (item.title.strip() or item.matter or item.flag or above.written or above.flag) and re.search(r"\bby the following (?:\w+ ){0,3}vote\W*$", above.words, re.I)
                and (went := ENDED.findall(above.words))):
            last = replace(item.written[-1], own=True, passed=went[-1].lower() not in ("defeated", "failed", "lost", "died"))
            items[n - 1], items[n] = replace(above, written=(*item.written[:-1], last)), replace(item, written=())
    for item in items:
        votes = [v for v in item.written if not v.voice]
        if not votes:
            out.append(item)
            continue
        last, before = votes[-1], votes[:-1]
        found, _ = count(item)
        yes, no, passed = len(found["yes"]), len(found["no"]), item.flag.startswith("pass")
        listed = bool(item.flag and yes + no)
        mine = last.read and (last.passed in (None, passed) and (last.yes, last.no) == (yes, no) and not (last.change and motion.act(item.action) in motion.ON_THE_ITEM)
                              or last.turned and last.passed is not passed and (last.no, last.yes) == (yes, no))
        if listed and mine:
            own = item
        elif listed and item.on_list and not last.change:         # An item that was pulled off the list keeps its mark, and has votes of its own there.
            went = "" if last.passed in (None, passed) else "it passed, " if passed else "it failed, "
            own = replace(item, noted=last, flag=_flag(last), differs=f"The city's list of votes says {went}{yes} to {no}.")
        elif listed and last.own:
            own = replace(item, differs=f"The clerk's notes say {last.yes} to {last.no}." if last.read else "The clerk's notes count it another way.")
        elif item.flag and not (last.own and last.passed in (None, passed)):         # The list has a result of its own, and this is a vote on something else.
            own, before = item, votes
        else:
            own = replace(item, noted=last, flag=_flag(last), **({} if last.own else {"action": "", "words": ""}))
        numbered = last.number if own.noted is last or listed and mine else ""
        out += [replace(item, noted=v, flag=_flag(v), action="", words="", nth=n, change=v.number) for n, v in enumerate(before, 1)] + [replace(own, change=numbered)]
    return out


def _flag(vote: notes.Vote) -> str:
    return "pass" if vote.passed else "fail" if vote.passed is False else "not said"


def procedural(item: Item) -> bool:
    text = item.title.strip()
    return bool(PROCEDURE.search(text[:160]) or not item.matter and not item.kind and len(text) < 40 or MOTIONS.search(item.action) and not (motion.DID.search(item.action) and motion.act(item.action)))


def everyday(item: Item) -> bool:
    """Something a council passes by the dozen, with nobody against."""
    return bool(item.consent or re.search(r"consent", item.action, re.I) or EVERYDAY_KINDS.search(item.kind) or EVERYDAY.search(item.title[:260]))


# People's names

def private_name(text: str, public: frozenset[str], case: bool) -> bool:
    """Does this seem to name somebody who isn't in office? In a case about one person any unknown name counts. Elsewhere it has to look like a name."""
    text = CURLED.sub("'", text)
    for found in PARTNER.finditer(text):         # In a title printed in capitals the words before a name look like part of it.
        first, last, after = found[1].upper(), found[2].upper(), text[found.end(2):found.end(2) + 40]
        if first in privacy.GIVEN and first not in _places() and not {first.lower(), last.lower()} & plain.words() and not COMPANY.match(last.title()) and not COMPANY.match(after.lstrip(" ,&")) and not LEGAL.match(after) and not STREET.fullmatch(last) \
                and f"{first} {last}" not in public and not re.match(rf"(?: [A-Z][\w.]*){{0,2}} {privacy.NAMED_AFTER}\b", after):
            return True
    # "Dana Roe, Representative" is one run of capitals, and the name ends at the comma.
    runs = [(m.start(), whole) for m in NAME.finditer(text) for whole in {m[0], m[0].partition(",")[0]} if " " in whole]
    for start, whole in runs:
        parts, after = whole.split(), text[start + len(whole):start + len(whole) + 90]
        # "Settlement with Plaintiff David Hill": the name can start at any of these, and one is enough.
        starts = [text[:start + sum(len(p) + 1 for p in parts[:n])][-40:] for n in range(len(parts) - 1)]
        if any(re.search(rf"{privacy.OFFICE}\W*$", before) for before in starts):      # Council Member David Benton
            continue
        if any(_person(parts[n:], before, after, public, case) for n, before in enumerate(starts)):
            return True
    return False


def _person(parts, before, after, public, case) -> bool:
    whole, words = " ".join(parts), [w.strip(".,'").upper() for w in parts]
    if words[0] in privacy.GIVEN and re.match(r",? (?:d/?b/?a|doing business as|Esq|M\.?D\b|Ph\.?D|D\.?D\.?S)\b", after, re.I):
        return True
    if f"{words[0]} {words[-1]}" in public or LEGAL.match(after) or COMPANY.search(whole) or COMPANY.match(after.lstrip(" ,&")) or re.match(r"[ ,]*(?:&|and) (?:Sons|Associates|Company)", after):
        return False
    if re.match(rf",? (?:the |acting |interim |as )*{privacy.OFFICE}", after, re.I) and not re.match(r",? (?:the |as )*representative\b", after, re.I):       # "Appeal of Dana Roe, representative": of an owner, not of a district.
        return False
    if re.match(rf"(?:'s)?(?: [A-Z][\w.]*){{0,2}} {privacy.NAMED_AFTER}\b", after) or STREET.fullmatch(words[-1]):
        return False
    given, family = any(w in privacy.GIVEN for w in words[:2]), words[-1] in privacy.SURNAMES
    if re.fullmatch(privacy.NAMED_AFTER, parts[-1]):
        return words[0] in privacy.GIVEN and words[0] not in _places() and bool(SOMEBODY.search(before) or THEIRS.match(after) or case and not A_PLACE.search(before))
    ordinary = sum(w.lower() in plain.words() for w in words)
    if given and family and ordinary < len(words):
        return True
    if ordinary:
        return False
    if case and (given or family) or given and words[0] not in _places() and re.search(r"\b(?:with|by|from|to|and|favor of|LLC,|LLC and) $", before, re.I):      # "A contract with Mary Holloway-Finch"
        return True
    if case and not before.strip() and re.match(r"(?:,? (?:and|&) [A-Z][\w.' -]{2,40})?\. [A-Z]", after):        # "Dana Roe and Sam Poe. Ordinance rezoning a property"
        return True
    return case and bool(re.search(r"(?:applicant|owner|petitioner|claimant|appeal of|application of|request of|request by|claim of|favor of|payable to|estate of|pay(?:ing)?|hir(?:e|ing)|employ(?:ing)?|reimburs(?:e|ing)|v\.|vs\.|on behalf of|appointee\(?s?\)?|appoint(?:ment of|ing)?|by|with)\W*$|\($", before, re.I))


@lru_cache(maxsize=1)
def _places() -> frozenset[str]:
    """Places that are also first names, such as Madison and Austin."""
    return frozenset(p.name.split()[0].upper() for state in registry.states() for p in registry.places(state).values() if p.kind in ("city", "county", "state") and (p.population or 0) > 20000)


def said(item: Item, public: frozenset[str], here: str = "") -> tuple[str, bool]:
    """The title a resident reads, and whether a name was left out of it. `here` is the place, whose own name is nobody's."""
    short, own = False, plain.UNSEEN.sub("", f"{item.kind} {item.title}")         # What the city wrote decides whether this is a case about a person, whichever title is shown.
    if item.name and not plain.subject(plain.title(item.title)) and plain.subject(item.name) and not re.search(r"appoint", f"{item.kind} {item.title[:60]}", re.I):
        short, item = True, replace(item, title=item.name)           # Cook County prints "Chief Procurement Officer to enter into and execute contract", and says in a few words beside it for what.
    item = replace(item, title=plain.UNSEEN.sub("", item.title), kind=plain.UNSEEN.sub("", item.kind))      # A letter nobody can see mustn't hide the word "claim".
    case = bool(CASE.search(own[:600]) or CASE.search(item.title[:600]))
    text = plain.title(item.title, here)
    if ONLY_A_CASE.match(text):
        text = ""
    if len(re.findall(r"[A-Za-z]{3,}", text)) < 2 or re.fullmatch(r"[\W\d]*", text):
        text = ""
    if text and not somebody(text, public, here, own, short and case) and not private_name(_ours(_shouted(item.title), here), public, case):
        return easy.easy(text), False          # The filter sees a name by its capitals, so they go last.
    kind = item.kind.lower() if re.fullmatch(r"(?:ordinance|resolution|motion|amendment|communication|petition|bill|contract|report|item|)", item.kind, re.I) else ""
    # What it is stands at the beginning. "Permitted wells", far down, don't make a lease a permit. A wrong word here is worse than none.
    for part in (text, f"{item.kind if len(item.kind) < 40 else ''} {plain._calm(' '.join(own[len(item.kind):].split()))}"[:170]):
        found = min(((m.start(), n, says) for n, (pattern, says) in enumerate(CASES) if (m := pattern.search(part))), default=None)
        if found:
            break
    says = found[2] if found else (item.kind.capitalize() if item.kind and not kind else f"A{'n' * ((kind or 'item')[0] in 'aeiou')} {kind or 'item'}") + ". The city's page has its title"
    body = BODY.search(plain._calm(item.title)) if says == "An appointment" else None
    if body and not privacy.text_problem(body[1]):
        return f"{says} to the {body[1]}", True
    money = MONEY.search(text) if says in ("A claim or a lawsuit", "A contract", "A land or property deal") else None
    return says + (f", {money[0].removesuffix('.00')}" if money else ""), True


def _shouted(printed):
    """The first lines of a title in block letters, as a name would be written."""
    text = re.sub(r"\s+", " ", printed[:240])
    return text.title() if sum(c.isupper() for c in text) > .6 * max(1, sum(c.isalpha() for c in text)) else ""


# From facts to rows

SEAT = r"(?:(?:council )?(?:district|ward|precinct|position|seat|place) ?(?:no\.? ?)?\d{1,2}[a-z]?|at[- ]large)"


def district(extra: str) -> str:
    """'Representing Ward 2, Position 2' is Ward 2, Position 2. The field can hold anything else about a person, so only this is ever taken from it."""
    found = re.fullmatch(rf"(?:representing )?({SEAT}(?:, ?{SEAT})?)", " ".join(extra.split()), re.I)
    return re.sub(r"(?<=[a-z])(?=\d)", " ", found[1]) if found else ""


def seat(member: Member, body: str) -> str:
    """'3rd District' becomes 'Council member, 3rd District'."""
    printed = member.seat
    if member.where and not re.search(r"\d|at.large", printed):
        return f"{seat(replace(member, where=''), body)}, {member.where}"
    member_of = "Commissioner" if re.search("commission", body, re.I) else "Supervisor" if re.search("supervisor", body, re.I) else "Council member"
    where = re.search(r"(?:\b(?:district|ward|place|position|seat|precinct|at.large)\b.{0,12}|\b\d+(?:st|nd|rd|th) (?:district|ward|precinct)\b)", printed, re.I)
    if not printed or re.fullmatch(r"(?:member|voting member|mr\.?|ms\.?|mrs\.?|ald\.?|dr\.?|hon\.?|council ?(?:member|person|man|woman)|councill?or|alder(?:man|woman|person)?|city councill?or)", printed, re.I):
        return "Alder" if re.match("alder", printed, re.I) else member_of
    if where and where[0].strip() == printed:
        return f"{member_of}, {printed}"
    return re.sub(r"\s+", " ", re.sub(r"\bCouncil(?:man|woman|person)\b|\bCouncilmember\b", "Council member", printed)).strip()


def in_office(members: list[Member], day: str) -> dict[int, Member]:
    """One seat for each person on that day. Some are listed twice, once as mayor and once as a member. The title can come from any of the council's bodies. The day the term ends comes from the council's own list where that has one."""
    found, term = {}, {}
    for m in sorted(members, key=lambda m: (m.start, len(m.seat))):
        if m.start <= day <= (m.until or "9999") and not NOT_SEATED.search(m.seat):
            if m.id not in found or re.search(r"\d|mayor|president|chair|ward|district", m.seat, re.I):
                found[m.id] = m
            if m.own:
                term[m.id] = m
    return {id: replace(m, until=term[id].until) if id in term else m for id, m in found.items()}


def clock(printed: str) -> str:
    found = re.match(r"\s*(\d{1,2}):?(\d\d)? ?([ap])\.?m", printed, re.I)
    return f"{int(found[1])}{':' + found[2] if found[2] and found[2] != '00' else ''} {found[3].lower()}m" if found else ""


HOW = r"(?:in[- ]person|hybrid(?: (?:format|meeting))?|virtual(?:ly)?|online|remote(?:ly)?|electronic|only|zoom|webex|(?:microsoft )?teams|and|or|via|by|on|at)"          # How to be there, and not where.
FIRST_HOW, LAST_HOW = re.compile(rf"\W*\b{HOW}\b[\s,;:&/–-]*", re.I), re.compile(rf"[\s,;:&(/–-]*\b{HOW}[\s,;:&(/–-]*$", re.I)
CALL_IN = re.compile(r"https?:|www\.|\.(?:us|com|gov|org|net)\b|zoom|webex|teams|dial|phone|call[- ]in|pass(?:code|word)|\bpwd\b|\bpin\b|access code|(?:meeting|webinar|conference) id|\bid\b\W*\d|\(?\d{3}\)?[-. ]?\d{3,4}[-. ]?\d{4}|\*|"
                     r"\bor (?:join|via|by)\b|virtual|live ?stream|\bnotice\b", re.I)          # Nobody's way into a call is a room.
A_ROOM = re.compile(r"\b(?:room|rm|hall|chambers?|cent(?:er|re)|building|bldg|floor|suite|library|school|courthouse|auditorium|street|st|avenue|ave|road|rd|blvd|boulevard|way|drive|dr)\b", re.I)


def room(printed: str) -> str:
    text, platform = printed[:400], False
    while text and (how := FIRST_HOW.match(text)):
        platform |= bool(CALL_IN.search(how[0]))
        text = text[how.end():]
    text = CALL_IN.split(text, maxsplit=1)[0].strip(" ,;-(")
    if platform and not A_ROOM.search(text):          # "Zoom 123 456" is no place.
        return ""
    text = re.sub(r",? (?:and|or|&) (?:microsoft|google|online|remote\w*|hybrid)\b.*$", "", text, flags=re.I)
    while text and (how := LAST_HOW.search(text)):
        text = text[:how.start()]
    text = text.rstrip(" ,;:&(/–-\n\t")
    if re.match(r"(?:item|members? of the public|meeting|agenda|the public|see |please|cancel|tb[ad])\b", text, re.I):
        return ""
    text = text if len(text) <= 110 else text[:110].rsplit(",", 1)[0]
    return "" if privacy.text_problem(text) or len(text) < 4 else text


def tidy(name: str) -> str:
    """COMMON COUNCIL is Common Council."""
    name = name if not name.isupper() else " ".join(w.capitalize() if len(w) > 3 or w in ("CITY", "TOWN") else w.lower() for w in name.split())
    return name[:1].upper() + name[1:]


def sides(votes: dict[str, list], names: dict[int, str], room: int) -> str:
    """'No: Hart. Absent: Lee.' Whoever isn't listed voted yes. Last names when the list is long, and no list at all when even that is cut short."""
    last = {m: re.sub(r",? (?:Jr|Sr|II|III|IV)\.?$", "", n).split()[-1] for m, n in names.items()}
    twice = {n for n, times in Counter(last.values()).items() if times > 1}
    for short in (False, True):
        said = []
        for side, label in (("no", "No"), ("abstained", "Abstained"), ("recused", "Recused"), ("absent", "Absent")):
            people = [last[m] if short and m in last and last[m] not in twice else names.get(m, n) for m, n in votes.get(side, ())]
            if people:
                said.append(f"{label}: {', '.join(people)}".rstrip(".") + ".")
        if len(" ".join(said)) <= room:
            return " ".join(said)
    return "The names are in the city's list of the vote."


@dataclass
class Rows:
    officials: list[dict]
    meetings: list[dict]
    laws: list[dict]
    votes: list[dict]
    left_out: Counter


def voting(council: Council) -> list[Member]:
    """Fresno's list says a term ended in October, and the same person voted until December. The votes count. Only the list says who is in office today."""
    voted = {}
    for item in council.items:
        for m, _, word in item.votes:
            if SIDES.get(word.strip().lower()) != "not counted":
                voted[m] = max(item.date, voted.get(m, ""))
    ends = {}
    for m in council.members:
        ends[m.id] = max(m.until, ends.get(m.id, ""))
    return [replace(m, until=max(m.until, voted.get(m.id, ""))) if m.until == ends[m.id] else m for m in council.members]


def regulars(council: Council) -> dict[int, dict[int, str]]:
    """meeting -> the people on at least half of its roll calls. Louisville's list is years behind, and its roll calls aren't."""
    calls, on = Counter(), defaultdict(Counter)
    names = {}
    for item in council.items:
        there = [(m, name) for m, name, word in item.votes if SIDES.get(word.strip().lower()) in ("yes", "no", "abstained", "recused")]
        calls[item.meeting] += bool(there)
        for m, name in there:
            on[item.meeting][m] += 1
            names[m] = name
    return {meeting: {m: names[m] for m, n in people.items() if n >= max(3, calls[meeting] / 2)} for meeting, people in on.items()}


def rows(place, council: Council, body: str, doc: str, today: date, seats: int = 0, ours: bool = False) -> Rows:
    """Every guard is here. A vote that can't be right is left out and counted, and too many of them stop the city."""
    now, out, day = in_office(council.members, today.isoformat()), Counter(), today.isoformat()
    apart = sum(bool(re.search(r"mayor|president", m.seat, re.I)) for m in now.values())      # Some cities don't count a mayor who presides.
    if seats >= 3 and len(now) - min(apart, 1) > seats:
        now = {}
        out["a list with more members than seats"] += 1
    council = replace(council, members=voting(council))
    present, known = regulars(council), {m.id for m in council.members}
    newest = max((m for m in council.meetings if m.id in present), key=lambda m: m.date, default=None)
    if now and newest and set(present[newest.id]) - known:
        now = {}
        out["a list of members that misses people who vote"] += 1
    if not 3 <= len(now) <= 60:
        now = {}
        out["no list of members"] += 1
    public = public_names(m.name for m in council.members)
    far = (today + timedelta(days=365 * 7)).isoformat()
    if any(re.search(r"council president|^president|^chair", m.seat, re.I) for m in now.values()):     # Such a council has its mayor somewhere else. Seattle's list calls its newest member one.
        now = {id: replace(m, seat="") if re.fullmatch("mayor", m.seat, re.I) else m for id, m in now.items()}
    officials = [dict(id=f"member-{m.id}", place=place.id, record="officials", date=m.start, until="" if m.until > far else m.until, title=seat(m, body), text=m.name,
                      status="done", url=f"{doc}", doc="members", where=f"person {m.id}") for m in sorted(now.values(), key=lambda m: (_order(f"{m.seat} {m.where}".strip()), m.name.split()[-1]))]
    decided, laws, votes, unread = defaultdict(Counter), [], [], 0
    council.items.sort(key=lambda i: (i.date, i.meeting, i.order, i.id))
    items = settled(council.items)
    above = _above(items, public, place.name)
    when = {m.id: m for m in council.meetings}
    checked = 0
    lists, ends = Counter(_against(item) for item in items), _ends(items)
    for item in items:
        meeting = when[item.meeting]
        if TESTS.search(item.title[:80]) or not item.title.strip() and not (item.flag and meeting.read):
            out["a test or an empty row"] += bool(item.flag)
            continue
        row = dict(id=f"item-{item.id}", place=place.id, record="laws", date=item.date, until="", url=item.url, doc="items", where=f"meeting {item.meeting}, item {item.id}, line {item.order}" + (", clerk's notes" if item.noted else ""))
        if item.nth:
            row["id"] += f"-{item.nth}"
        if not meeting.read:
            if item.matter and not procedural(item) and not everyday(item) and decided[meeting.id]["agenda"] < MOST_AGENDA:
                title, _ = said(item, public, place.name)
                decided[meeting.id]["agenda"] += 1
                laws.append({**row, "title": title, "text": f"On the agenda of the {tidy(meeting.body)}. Nothing is decided yet.", "status": "planned"})
            elif item.matter:
                decided[meeting.id]["other"] += 1
            continue
        if not item.flag:
            decided[meeting.id]["named"] += motion.act(item.action) in (*motion.ON_THE_ITEM, "deny") and bool(motion.DID.search(item.action)) or bool(re.search(r"\bfailed\b", item.action, re.I)) or any(v.voice for v in item.written)
            continue
        found, strange = count(item)
        yes, no = len(found["yes"]), len(found["no"])
        then, whole = in_office(council.members, item.date), True
        if item.noted:          # Only names that are in the list of members on that day. A side with any other name in it is left without its names.
            found, strange = defaultdict(list, {side: [(m, then[m].name) for m in ids] for side, ids in item.noted.sides.items() if set(ids) <= then.keys()}), []
            yes, no, whole = item.noted.yes, item.noted.no, item.noted.whole and len(found) == len(item.noted.sides)
        if then:        # In Oklahoma County a commissioner's deputy may vote in their place. The county lists them, so the vote counts, under the deputy's own title.
            voted = {m for side in ("yes", "no", "abstained", "recused") for m, _ in found[side]}
            found["absent"] = [(m, name) for m, name in found["absent"] if m in then or m not in known]
            then |= {m.id: m for m in council.members if m.id in voted and m.id not in then and m.start <= item.date <= (m.until or "9999")}
            then |= {m: Member(m, name, name, "", item.date, item.date) for m, name in present.get(item.meeting, {}).items() if m not in then and m not in known}
        passed, says = outcome(item, public)
        checked += 1
        unread += motion.strange(item.words)
        problem = ("a vote in the clerk's notes that we can't read" if item.noted and not item.noted.read else "a result that we don't know" if passed is None and not item.noted else "a result that the clerk's own words deny" if not item.noted and contradicted(item, yes + no) else "a word for a vote that we don't know" if strange else "somebody who wasn't in office" if then and any(m not in then for side in ("yes", "no", "abstained", "recused") for m, _ in found[side])
                   else "too few votes to decide anything" if then and 0 < yes + no and yes + no + len(found["abstained"]) + len(found["recused"]) < len(then) / 2 else "more votes than seats" if then and yes + no > len(then) else "the count and the result don't fit" if passed and no > yes
                   else "the city's own count differs" if (t := re.fullmatch(r"\s*(\d+)\s*[-:to ]+\s*(\d+)\s*", item.tally)) and yes + no and (int(t[1]), int(t[2])) != (yes, no) else "")
        if problem:
            out[problem] += 1
            decided[meeting.id]["odd"] += 1
            decided[meeting.id]["notes"] += bool(item.noted)
            continue
        split = no > 0 or passed is False
        counted = "split" if yes and no else "all" if yes + no else "unlisted"
        together = no and _listed(item) and lists[_against(item)] >= A_LIST
        decided[meeting.id]["listed" if together else counted] += 1
        decided[meeting.id]["notes"] += bool(item.noted)
        if together:
            decided[meeting.id]["list"] = f"{yes} to {no}"
        about_the_meeting = procedural(item) or not item.title.strip() or moved(item).kind == "meeting"
        if together or not split and (about_the_meeting or everyday(item) and not item.nth) or not yes + no and about_the_meeting:
            continue
        budget = BUDGET.match(" ".join(item.title.split())) if item.change else None          # Milwaukee has 71 votes on changes to one budget, all under one title.
        title, hidden = (f"Change {item.change} to {budget[1]}", False) if budget else said(item, public, place.name) if item.title.strip() else (f'{NAMELESS}{above[item.id]}"' if above.get(item.id) else "A vote that the city's list gives no name", False)
        out["a name left out of a title"] += hidden
        names = {m: p.name for m, p in then.items()}
        if yes + no:
            text = f"{says}, {yes} to {no}." if "." not in says else f"{says.replace('. ', f', {yes} to {no}. ', 1)}."
            told_ = "" if not item.noted else "This vote is from the clerk's notes. " if passed is not None else "This vote is from the clerk's notes, and they don't say what it decided. "
            told_ += f"{item.differs} " if item.differs else ""
            if no and not found["no"]:
                told_ += "They don't let us say who voted no. "
            text += " " + told_ + sides(found, names, 298 - len(text) - len(told_) - (60 if passed is False and yes > no else 0))
        elif found["voice"]:
            text = f"{says}. It was a voice vote, so nobody's vote was written down."
        else:
            text = f"{says}. The city's record doesn't say how each member voted."
        if passed is False and yes > no:
            text += " More voted yes, and the city's record says it failed."
        later = "" if budget or moved(item).kind in ("change", "part") else ends.get((item.meeting, item.url), {}).get((item.id, item.nth), "")
        if later and len(text) + len(later) < 296:         # "A try to put it off failed" isn't the end of it.
            head, count_, tail = re.match(r"(.*?(?:, \d+ to \d+\.|\.))( ?)(.*)$", text, re.S).groups()
            text = SOON.sub(later, text) if SOON.search(text) and "first vote" not in later else f"{head} {later} {tail}"
        laws.append({**row, "title": title, "text": text.strip(), "status": "done"})
        if split and yes + no and whole:
            votes += [dict(entry=row["id"], member=str(m), name=then[m].name if m in then else n, place=place.id, seat=seat(then.get(m) or Member(m, n, n, "", item.date, item.date), body), vote=side)
                      for side in ("yes", "no", "abstained", "recused", "absent") for m, n in found[side]]
    _number(laws)
    wrong = sum(v for k, v in out.items() if k not in ("a test or an empty row", "a name left out of a title", "no list of members", "a list of members that misses people who vote", "a list with more members than seats"))
    if checked >= 10 and wrong > checked / 5:
        raise Stopped(f"{wrong} of {checked} votes don't add up: " + ", ".join(f"{v} with {k}" for k, v in out.most_common(3)))
    every, unread = council.motions if council.motions[0] else (checked, unread)
    if unread >= 3 and unread > every / (2 if ours else 5):         # A new city can write its motions in a way of its own. Then somebody has to read them first. One whose votes we have was read, so a few odd evenings don't stop it. When most of them are odd, it has changed its way.
        raise Stopped(f"we can't read what {unread} of {every} motions were about")
    meetings = [_meeting(place, m, decided[m.id], day, doc) for m in council.meetings if (m.council and not (m.date < day and _off(m)) or m.date > day) and not TESTS.search(f"{m.body} {m.note}")]
    return Rows(officials, meetings, laws, votes, out)


THEN = {**dict.fromkeys(("pass", "changed", "final"), "It passed later in the meeting."), "second": "It passed its second reading later in the meeting.", "first": "It passed a first vote later in the meeting.",
        "confirm": "It was confirmed later in the meeting.", "deny": "It was turned down later in the meeting.", "later": "It was put off later in the meeting.", "never": "It was put off later in the meeting.",
        "refer": "It was sent on later in the meeting.", "withdraw": "It was taken off the agenda later in the meeting.", "receive": "It was received later in the meeting.",
        "shelve": "It was put on file later in the meeting, without passing."}


def _ends(items: list[Item]) -> dict[tuple, dict[tuple[int, int], str]]:
    """What became of each matter in the same meeting, for the votes on it that came before. The last vote on the item itself is its result."""
    found, same = {}, defaultdict(list)
    for item in items:
        if item.matter and item.flag:
            same[item.meeting, item.url].append(item)
    for key, votes in same.items():
        if len(votes) < 2:
            continue
        for n, item in enumerate(reversed(votes)):
            kind, passed = moved(item).kind, item.flag.startswith("pass")
            if kind in motion.ON_THE_ITEM or passed and kind in THEN:
                found[key] = {(v.id, v.nth): THEN[kind] if passed else "It failed later in the meeting." for v in votes[:len(votes) - 1 - n]}
                break
    return found


def _above(items: list[Item], public: frozenset[str], here: str) -> dict[int, str]:
    """For a vote without a name: the last item before it in the minutes that has one."""
    found, last = {}, {}
    for item in items:
        if item.title.strip():
            last[item.meeting] = item
        elif item.meeting in last:
            found[item.id] = plain._closed(" ".join(said(last[item.meeting], public, here)[0].split()[:12]))
    return found


def _number(laws):
    """One budget can be changed fourteen times in one evening, under one title. They are counted in the order of the minutes."""
    same = defaultdict(list)
    for row in laws:
        if row["status"] == "done":
            same[row["where"].partition(",")[0], row["url"], row["title"]].append(row)
    for group in same.values():
        for n, row in enumerate(group, 1):
            if len(group) > 1:
                row["title"] += f" (vote {n} of {len(group)} that day)"


def _listed(item):
    return not item.noted and bool(item.consent or re.search(r"consent", f"{item.action} {item.kind}", re.I))


def _against(item):
    """The meeting, and who was against, for an item that was passed in a list."""
    return (item.meeting, frozenset(m for m, _, word in item.votes if SIDES.get(word.strip().lower()) == "no")) if _listed(item) else None


TITLES = re.compile(r"^(?:(?:the )?(?:hon(?:orable|\.)?|council ?(?:member|man|woman|person)|councill?or|city councill?or|alder(?:man|woman|person)?|ald\.|commissioner|supervisor|trustee|(?:vice |deputy )?mayor(?: pro ?-?tem(?:pore)?)?|(?:council |vice )?president|(?:vice[ -])?chair(?:man|woman|person)?|mr\.|ms\.|mrs\.|dr\.) )+", re.I)


def person(printed: str) -> str:
    """'Council Member Donna L. Oudkerk (D-5)' is Donna L. Oudkerk."""
    return TITLES.sub("", re.sub(r"\s*\([^()]*\)\s*$", "", printed)).strip() or printed


def _order(printed):
    number = re.search(r"\d+", printed)
    return (0 if re.match(r"mayor|chair|president|county judge", printed, re.I) else 1 if re.search(r"mayor|chair|president", printed, re.I) else 2, int(number[0]) if number else 99)


def _off(m: Meeting) -> bool:
    return bool(ONCE.search(f"{m.note} {m.body} {m.room[:60]}"))


def _meeting(place, m: Meeting, decided: Counter, today: str, calendar: str) -> dict:
    cancelled = _off(m)
    at, where = clock(m.time), room(m.room)
    if ONLINE.search(m.room):
        where = f"{where}, and online" if where else "online"
    text = f"{at[:1].upper() + at[1:]}{', ' + where if where and at else where}. " if at or where else ""
    if cancelled:
        text += "The city says this meeting won't take place as planned."
    elif m.read and not (decided["split"] or decided["all"] or decided["listed"] or decided["odd"]) and decided["unlisted"] + decided["named"]:
        total = decided["unlisted"] + decided["named"]
        text += f"The council decided {total} thing{'s' * (total != 1)}. The city's record doesn't say how each member voted."
    elif m.read and (decided["split"] or decided["all"] or decided["listed"] or decided["odd"]):
        total = decided["split"] + decided["all"] + decided["listed"] + decided["odd"]
        text += f"The council voted {total} time{'s' * (total != 1)}. " + (("" if decided["listed"] else "No vote was split.") if not decided["split"] else "One vote was split." if decided["split"] == 1 else f"{decided['split']} votes were split.")
        text = f"{text.strip()} A list of {decided['listed']} items passed together, {decided['list']}." if decided["listed"] else text
        if decided["odd"] == total:
            text = text.replace("No vote was split.", "How isn't here, because the city's own record of it doesn't add up.")
        elif decided["odd"]:
            text = text.replace("No vote was split.", "None that we can read was split.") + f" {'One vote is' if decided['odd'] == 1 else str(decided['odd']) + ' votes are'} left out here, because the city's own record of {'it' if decided['odd'] == 1 else 'them'} doesn't add up."
        if more := decided["unlisted"] + decided["named"]:
            text += f" {more} more thing{'s were' if more != 1 else ' was'} decided without a count of {'their' if more != 1 else 'its'} own."
        if noted := decided.get("notes"):
            text += (" That vote is" if total == 1 else " All of these votes are") + " from the clerk's notes." if noted == total else f" {'One of these votes is' if noted == 1 else f'{noted} of these votes are'} from the clerk's notes."
    elif m.read and m.date < today and not m.held:
        text += "The city's online list is final, and it shows no votes."
    elif m.date >= today:
        listed = decided["agenda"] + decided["other"]
        text += (f"The agenda is out{f', with {listed} items' if listed > 1 else ''}." if m.agenda_out else "The agenda isn't out yet." if m.agenda_out is False else "We couldn't see whether the agenda is out.")
    else:
        text += "The minutes aren't final yet."
    return dict(id=f"meeting-{m.id}", place=place.id, record="meetings", date=m.date, until="", title=tidy(m.body)[:120], text=text.strip(),
                status="cancelled" if cancelled else "done" if m.date < today else "planned", url=calendar if cancelled else m.url, doc="meetings", where=f"meeting {m.id}")


ONLINE = re.compile(r"\b(?:virtual|virtually|zoom|webex|online|teams|hybrid|remote|remotely)\b", re.I)


# From rows to folders

def public_names(names) -> frozenset[str]:
    """A member's whole name. Another David isn't David Benton."""
    return frozenset(f"{words[0]} {words[-1]}".upper() for name in names if len(words := re.sub(r",? (?:Jr|Sr|II|III|IV)\.?$", "", name).split()) > 1)


def office(folder: Path) -> list[dict]:
    """The people of members.csv who voted in this record. A line for somebody who didn't says nothing about an office."""
    voted = {m for v in source.votes(Path(folder)) for m in v["members"].split()}      # The votes of Congress are packed.
    return [p for p in load(Path(folder), "members.csv", source.MEMBER_FIELDS) if p["member"] in voted]


def without_members(text: str, folder: Path) -> str:
    """The same text without the people who vote in this record, for a check that looks for private names. Whoever is in the record's own members.csv and voted holds an office,
    and nobody else becomes public by it: another David isn't David Benton. A last name alone counts only in a list of who voted how."""
    whole, last = set(), set()
    for person_ in office(folder):
        name = re.sub(r",? (?:Jr|Sr|II|III|IV)\.?$", "", person_["name"].strip())
        parts = name.split()
        if len(parts) > 1:
            whole |= {person_["name"].strip(), name, f"{parts[0]} {parts[-1]}"}
            last.add(parts[-1])
    either = lambda names: "|".join(re.escape(n) for n in sorted(names, key=len, reverse=True))
    if not whole:
        return text
    text = re.sub(rf"(?<![\w-])(?:{either(whole)})(?![\w-])", "a member", text, flags=re.I)
    return re.sub(r"\b(?:Yes|No|Abstained|Recused|Absent|Away): [^.]*", lambda m: re.sub(rf"(?<![\w-])(?:{either(last)})(?![\w-])", "a member", m[0]), text)


NAMELESS = 'A vote with no name of its own, after "'
NOT_SHOWN = "A line that isn't shown"        # What the owner hides reads like this. See .github/ci/held.py.


def of_item(id: str) -> str:
    """The city's item behind a line: "item-12-1" is another vote on "item-12"."""
    return re.sub(r"^(item-\d+)-\d+$", r"\1", id)


def goes_with(rows: list[dict], ids) -> set[str]:
    """Every line that goes when the owner hides these. All votes on one item have its title, and a vote without a name is called after the item above it.
    The place in the meeting says which one that is, because on the next day the words may be gone already. While they are there, they say it too. In doubt a line goes: when it stands on the same line of the minutes, or when nobody knows the line."""
    items, above = {of_item(id) for id in ids}, {}
    gone = {r["id"] for r in rows if of_item(r["id"]) in items}
    words = {" ".join(COUNTED_AS.sub("", r["title"]).split()[:4]) for r in rows if r["id"] in gone and r["title"] and r["title"] != NOT_SHOWN and not r["title"].startswith(NAMELESS)}
    lines = {_line(r) for r in rows if r["id"] in gone}
    number = lambda r: [int(n) for n in re.findall(r"\d+", r["id"])]
    for r in sorted(rows, key=lambda r: (_line(r), number(r))):         # The order of rows().
        meeting, line = _line(r)
        nameless = r["title"].startswith(NAMELESS)
        if not nameless and (r["title"] != NOT_SHOWN or r["id"] in gone):
            above[meeting] = r["id"]
        elif above.get(meeting) in gone or nameless and ((meeting, line) in lines or not line and any(m == meeting for m, _ in lines) or any(r["title"][len(NAMELESS):].startswith(w) for w in words)):          # A line without its title may be such a vote, hidden before. It never stands for a new item.
            gone.add(r["id"])
    return gone


def _ours(text: str, here: str) -> str:
    """Madison is a first name too, and Corpus Christi looks like a whole one."""
    return re.sub(rf"\b{re.escape(here)}\b" + ("" if " " in here else r"(?= (?:General|Municipal|Metropolitan|City|Code)\b)"), "the city", text, flags=re.I) if here else text


def _placed(text: str, here: str, alike: bool = False) -> str:
    """The place's own name is nobody's: Denver Golf, Dairy Queen Deltona. In a claim, after a word that we can't place, it could be a last name: Zorvan Madison."""
    if alike:
        return re.sub(rf"\b{re.escape(here)}\b", "City", text) if here else text
    before = lambda m: (re.findall(r"([A-Z][a-z'-]+) $", text[:m.start()]) or [""])[0]
    return re.sub(rf"\b{re.escape(here)}\b", lambda m: "City" if before(m).lower() in ("", *plain.placed()) else m[0], text) if here else text


def somebody(text: str, public: frozenset[str], here: str, about: str, strict: bool = False) -> bool:
    """Could this title name a private person? said() asks it of a new title and screened() of one we have, so that both always say the same. `about` is everything we know of the item, and decides how strictly it is read."""
    ours, case = _ours(text, here), strict or bool(CASE.search(about[:600]))
    return bool(privacy.text_problem(ours) or private_name(ours, public, case) or private_name(unblocked(ours), public, case)
                or (strict or PERSONAL.search(about[:600])) and unknown(_placed(text, here), public) or unknown(_placed(text, here, alike=True), public, alike=True))


def screened(title: str, public: frozenset[str] = frozenset(), case: bool = False, here: str = "") -> str:
    """A title we already have, by today's rule for names. One that fails it is replaced, whoever wrote it. `case` reads it as strictly as a claim, whatever it says it is."""
    if somebody(title, public, here, title, case):
        return next((says for pattern, says in CASES if pattern.search(title)), "An item on the agenda")
    return title


def better(theirs: str, ours: str, public: frozenset[str], here: str = "") -> str:
    """A title that somebody wrote for ours stays when it names nobody. It can't tell us what the city's own title was about, so it is always read strictly."""
    return theirs if theirs == ours or theirs not in ("", NOT_SHOWN) and screened(theirs, public, True, here) == theirs else ours


def at_home(rows: list[dict], system: dict) -> list[dict]:
    """Only rows whose link is on the council's own meeting site. A system can send any address, and nobody reads the links of a daily run."""
    own = {urlsplit(system["page"]).hostname, f"{system['client']}.legistar.com" if system["system"] == "legistar" else ""}
    return [r for r in rows if not r["url"] or r["url"].startswith("https://") and urlsplit(r["url"]).netloc.lower() in own]


def merge(old: list[dict], new: list[dict], council: Council, today: date, record: str) -> list[dict]:
    """Yesterday's rows with today's news. A title somebody has made better stays, as long as it names nobody, and a decision never disappears."""
    before, after = {r["id"]: r for r in old}, {r["id"]: r for r in new}
    if record == "officials":
        return new
    reread = {f"meeting {m.id}," for m in council.meetings if m.read and not m.held}
    kept, public = {}, public_names(m.name for m in council.members)
    here = registry.place((new or old)[0]["place"]).name if new or old else ""
    for id, row in before.items():
        if id in after:
            continue
        if record == "laws" and row["status"] == "done" and not any(row["where"].startswith(w) for w in reread):
            kept[id] = row
        if record == "meetings" and row["status"] == "done" and row["date"] < council.since:
            kept[id] = row
    held = {f"meeting-{m.id}" for m in council.meetings if m.held}
    for id, row in after.items():
        if id in held and id in before:
            row = before[id]
        elif id in before and before[id]["title"] not in ("", NOT_SHOWN) and record == "laws":
            row = {**row, "title": better(before[id]["title"], row["title"], public, here), "text": before[id]["text"] if LAST.sub("", before[id]["text"]) == SOON.sub("", row["text"]) else row["text"]}
        kept[id] = row
    if record == "laws":
        finished(list(kept.values()), council)
        kept = {id: row if (title := screened(row["title"], public, here=here)) == row["title"] else {**row, "title": after.get(id, {}).get("title") or title} for id, row in kept.items()}
        for id, row in kept.items():        # Which of several votes it was is ours to say, also under a title that somebody made better.
            nth = COUNTED_AS.search(after[id]["title"] if id in after else row["title"])
            kept[id] = {**row, "title": COUNTED_AS.sub("", row["title"]) + (nth[0] if nth else "")}
    return sorted(kept.values(), key=lambda r: (_back(r["date"]), *_line(r), r["id"]))


ITSELF = re.compile(r"(?:Passed|Failed|Confirmed|Not confirmed|Turned down|The council (?:overrode|didn't override))\b")       # Begins the text of a vote on the item itself.
COUNTED_AS = re.compile(r" \(vote \d+ of \d+ that day\)$")


def _line(row: dict) -> tuple[int, int]:
    """The meeting, and the line of its minutes."""
    found = re.match(r"meeting (\d+), item \d+(?:, line (\d+))?", row["where"])
    return (int(found[1]), int(found[2] or 0)) if found else (0, 0)


SOON = re.compile(r"It needs another one\.|The vote that counts comes later\.")
FINAL = ("pass", "changed", "final", "second")
LAST = re.compile(r"The final vote was on [A-Z][a-z]+ \d+, \d{4}\.")


def finals(council: Council) -> dict[str, str]:
    """The last day on which each matter finally passed, as far as these meetings go."""
    final = {}
    for item in settled(council.items):
        if item.matter and item.flag.startswith("pass") and moved(item).kind in FINAL:
            final[item.url] = max(item.date, final.get(item.url, ""))
    return final


def finished(kept: list[dict], council: Council) -> None:
    """A first vote needs another one until that one is held, even when it passes in a list that we only count."""
    final = finals(council)
    for row in kept:
        day = final.get(row["url"], "")
        if day > row["date"] and SOON.search(row["text"]):
            row["text"] = SOON.sub(f"The final vote was on {told(day).partition(', ')[2]}, {day[:4]}.", row["text"])


def _back(day):
    return tuple(-int(p) for p in day.split("-"))


def table(rows: list[dict], fields) -> str:
    out = io.StringIO()
    writer = csv.DictWriter(out, fields, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return out.getvalue()


def load(folder: Path, name: str, fields) -> list[dict]:
    path = folder / name
    if not path.is_file():
        return []
    with path.open(encoding="utf-8", newline="") as stream:
        return [{k: r.get(k) or "" for k in fields} for r in csv.DictReader(stream)]


VOTE = ("entry", "member", "name", "place", "seat", "vote")      # One member on one vote, the way the rules here see it. The files have one line for each side.
WAYS = ("yes", "no", "present", "abstained", "recused", "absent")


def joined(sides: list[dict], people: list[dict]) -> list[dict]:
    """votes.csv and members.csv, as one row for each member on each vote."""
    who = {p["member"]: p for p in people}
    return [{"entry": s["entry"], **{k: who.get(m, {}).get(k, "") for k in ("name", "place", "seat")}, "member": m, "vote": s["vote"]} for s in sides for m in s["members"].split()]


def votes(folder: Path) -> list[dict]:
    return joined(load(folder, "votes.csv", source.VOTE_FIELDS), load(folder, "members.csv", source.MEMBER_FIELDS))


def vote_files(rows: list[dict]) -> dict[str, str]:
    """The two files. A council has no terms like a Congress, so `period` stays empty and each person has the newest name and seat."""
    sides, people = {}, {}
    for r in rows:
        sides.setdefault(r["entry"], {}).setdefault(r["vote"], []).append(r["member"])
        people[r["member"]] = {**{k: r[k] for k in ("member", "name", "place", "seat")}, "period": ""}
    lines = [{"entry": e, "vote": v, "members": " ".join(held[v])} for e, held in sides.items() for v in WAYS if v in held]
    return {"votes.csv": table(lines, source.VOTE_FIELDS), "members.csv": table(sorted(people.values(), key=lambda p: (len(p["member"]), p["member"])), source.MEMBER_FIELDS)}


def shown(text: str) -> str:
    """As a reader sees it: one kind of space, no letter that nobody can see, and é as one letter."""
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", plain.UNSEEN.sub("", text))).strip()


def apart(here: str, there: str) -> str:
    """Two texts for a message, with the first letter that differs spelled out when it isn't a plain one."""
    says = f'"{here[:60]}" here and "{there[:60]}" there'
    at = next((n for n, (a, b) in enumerate(zip(here, there)) if a != b), min(len(here), len(there)))
    odd = [f"{unicodedata.name(t[at], 'a letter without a name').lower()} {where}" for t, where in ((here, "here"), (there, "there")) if at < len(t) and (not t[at].isascii() or t[at] == " ")]
    return says + (f" ({', '.join(odd)})" if odd else "")


def told(day: str) -> str:
    d = date.fromisoformat(day)
    return f"{d:%A, %B} {d.day}"


def of(place) -> str:
    """Whose council: Milwaukee, Dane County, Ledyard."""
    return re.sub(r"^(?:Town|City|Village) of ", "", place.name)


def publisher_is_town(place) -> bool:
    return place.kind == "town" or place.name.startswith("Town of ")


# What a council also votes on and nobody asks about: its calendar, its minutes, lists of bills, and who may speak. It stays in the list of votes, and never stands first on the page of a place.
PAPERWORK = re.compile(
    r"\b(?:calendars?|correspondence|reminders|referrals?|minutes|(?<!legislative )agenda|additions and deletions|(?:first|second) readings?$|action items?|members of the public|speakers?|public (?:comments?|participation)|purchase orders?|warrants?|vouchers?|payroll|payment of|claims? (?:list|docket|payments?)|"
    r"accounts? payable|disbursements?|schedule of (?:the )?(?:regular |council )?(?:meetings|values)|meeting (?:dates|schedule)|office hours|rules of (?:procedure|order|council)|journal|bank signatures|signatory|signatories|audit plan|activity reports?|sealed bids|plans and specifications|change order|"
    r"special assessments?|surplus|final acceptance|bid waiver|confidential communications|items? passed together)\b|^(?:reports?|communications?|presentations?|receive|information(?:al)?|status|update|letters?|documents?|recognition|recogni[sz]e|proclaim|proclamation|honor|accept (?:certified|sanitary|a gift)|quarterly report\\w*|"
    r"items?|discussion|request a (?:report|hearing)|cancel|correction|authorize (?:city )?clerk)\b", re.I)
ONLY_NUMBERS = re.compile(r"^(?:create|amend|repeal|add|adopt)(?: and \w+)? (?:new |various )?(?:sections?|chapters?|titles?|articles?|ordinances?|resolutions?|plan revision)\b[^a-z]*(?:(?:and|of|to|the|no|through|series)\b[^a-z]*)*(?:[\w ]{0,40}\b(?:code|ordinances|charter))?$|^(?:create|amend|repeal) (?:titles?|chapters?|sections?|articles?) [\dIVX]+[\w.()-]*(?: \"|, [\dIVX]| and [\dIVX]| through )", re.I)
CARED = re.compile(r"\b(?:budget|tax(?:es)?|levy|fees?|rates?|charges?|rents?|rental|tenan\w+|housing|homes?|homeless\w*|shelters?|parks?|playground|police|fire|sheriff|jail|school|schools|children|youth|students?|senior|library|water|sewer|wastewater|storm\w*|streets?|roads?|bridge|sidewalks?|"
                   r"traffic|parking|bus|transit|rail|bike\w*|airport|zoning|rezon\w+|land use|development|moratorium|prohibit\w*|ban|allow|require|policy|immigration|election|ballot|charter|salar\w+|wages?|contract|agreement|grant|bonds?|garbage|trash|recycling|solid waste|health|hospital|clinic|drug|"
                   r"violence|crime|safety|gun|tobacco|cannabis|alcohol|animals?|dogs?|hunting|fishing|discriminat\w+|racis\w+|trees?|flood\w*|climate|energy|electric\w*|solar|data centers?|jobs?|workers?|business\w*|stadium|arena|museum|center|building|construction|sales|plan|neighborhood|community|residents?|veto)\b", re.I)
SETTLED = re.compile(r"(?:Passed|Failed|Confirmed|Not confirmed|Turned down|The council (?:overrode|didn't override))\b")


# Real decisions that say little to somebody who lives there: the council's own affairs, and contracts that nobody was against.
OWN_AFFAIRS = re.compile(r"\b(?:officers of the|legislative (?:agenda|package|priorities)|mayor pro tem|vice mayor|major priorities|declaration of restrict|recordation)\b|^(?:request (?:that |the |a )|vacate |establish fund no|amend resolution|authorize the chairman)", re.I)
DEALS = re.compile(r"\b(?:contracts?|agreements?|memorandum|leases?|sublease|amendment no|documents?|supplies|vehicles|equipment|grants?|overpayment|estoppel|litigation|conveyance|disposition|sewage facilities plan)\b|^(?:purchase|buy|provide legal)\b", re.I)


def newest(rows: list[dict]) -> dict | None:
    """The last thing this council decided that somebody who lives there would ask about. None when there was only paperwork.
    On one evening an overridden veto comes first, then what somebody voted against, then what is about streets, homes, money and the like."""
    def split(r):
        found = re.match(r".+?, (\d+) to (\d+)\.", r["text"])
        return bool(found and int(found[1]) and int(found[2]))

    title = lambda r: COUNTED_AS.sub("", r["title"])
    label = lambda t: t == NOT_SHOWN or t.startswith(NAMELESS[:32]) or t.endswith("The city's page has its title") or any(t.startswith(says) for _, says in CASES) or t == "An item on the agenda"
    cares = lambda r: 0 if OWN_AFFAIRS.search(title(r)) or DEALS.search(title(r)) and not split(r) else len({w.lower() for w in CARED.findall(title(r))})
    veto = lambda r: "veto" in f"{r['title']} {r['text'].partition('.')[0]}".lower()
    real = [r for r in rows if r["record"] == "laws" and r["status"] == "done" and (SETTLED.match(r["text"]) or split(r) and re.match(r"A motion about it|Put off", r["text"]))
            and not PAPERWORK.search(title(r)) and not PROCEDURE.search(title(r)[:160]) and not ONLY_NUMBERS.search(title(r)) and not label(title(r)) and (split(r) or not EVERYDAY.search(title(r)))]
    asked = [r for r in real if veto(r) or cares(r) or split(r) and not OWN_AFFAIRS.search(title(r))] or real
    best = max(asked, key=lambda r: (r["date"], veto(r), split(r) and not OWN_AFFAIRS.search(title(r)), bool(cares(r)), bool(SETTLED.match(r["text"])), cares(r), -len(title(r)), _line(r)), default=None)
    # A vote on a change to it isn't what became of it.
    same = [r for r in real if best and r["date"] == best["date"] and title(r) == title(best) and SETTLED.match(r["text"])]
    return best if not same or SETTLED.match(best["text"]) else same[-1]


def comes_next(rows: list[dict], body: str, day: str) -> dict | None:
    """The council's own next meeting from that day on, or else its last one. A calendar ends with the boards that plan furthest ahead."""
    all_ = sorted((r for r in rows if r["record"] == "meetings" and r["status"] != "cancelled"), key=lambda r: r["date"])
    own = [r for r in all_ if r["title"] == body] or all_          # Some calendars don't say which board is the council.
    return next((r for r in own if r["status"] == "planned" and r["date"] >= day), own[-1] if own else None)


UNREAD = re.compile(r"left out here, because|because the city's own record of it doesn't add up")
NOT_READ = re.compile(r" Votes that we can't read, because the city's own record of them doesn't add up: [^.]*\.")


def not_read(place, hand: str) -> str:
    """For source.json: on which days a vote stands that we can't read, and how many. It comes from the lines of the meetings, so it is right on a day when nothing was read again. A day that somebody has explained by hand isn't told twice."""
    found = []
    for r in load(source.PLACES / place.id / "meetings", "entries.csv", source.ENTRY_FIELDS):
        day = f"{told(r['date']).partition(', ')[2]}, {r['date'][:4]}"
        if UNREAD.search(r["text"]) and day not in hand:
            some = re.search(r"(One|\d+) votes? (?:is|are) left out here", r["text"]) or re.search(r"voted (\d+) times?", r["text"])
            found.append(f"{'one' if some[1] in ('One', '1') else some[1]} on {day}")
    more = f", and more on {len(found) - 4} other day{'s' * (len(found) > 5)}" if len(found) > 4 else ""
    return f" Votes that we can't read, because the city's own record of them doesn't add up: {', '.join(found[:4])}{more}." if found else ""
COUNCIL = re.compile(r"\b(?:city|town|village|township|borough|common|county|parish|metro\w*|municipal) (?:council|commission|board|assembly|committee of the whole)\b|\bboard of (?:county )?(?:commissioners|supervisors|alder\w+|select\w*|trustees|township trustees|mayor)\b|"
                     r"\bselect ?board\b|\bcommissioner'?s'? court\b|^council(?: meetings?)?$|^council of the (?:city|town|village|township|borough|municipality)\b|\bcounty commissioners\b|^commission(?:ers)?$|\bfiscal court\b|\bquorum court\b|^mayor (?:and|&) (?:board|council|commissioners)\b", re.I)
PART = re.compile(r"committee|sub-?|retirement|housing|authority|agency|adjustment|appeals|equalization|health|zoning|planning|library|parks|advisory|youth|corporation|successor|finance|school|commission on|public works|safety|assessors|canvass|registrars|licens|aging|elections?|review|ethics|water|sewer|college|universit|hospital|vocational|cemeter|trust funds?|museum|airport|fire|police|utilit|electric", re.I)


def is_council(board: str, here: str) -> bool:
    """Does this board of an agenda page decide for the whole place? `here` is the place's name. A county's page can hold the councils of small towns, and a town's page the trustees of a club:
    "Ruth Town Council", "Explore Millburn Board of Trustees". So a name right before the word for a council has to be this place's own."""
    found = COUNCIL.search(board)
    if not found or PART.search(board):
        return False
    before = re.search(r"([\w'’.]+) $", board[:found.start()])
    return not before or before[1].lower().strip(".'’") in {"the", "of", "for", "and", "joint", "special", "regular", "mayor", *re.findall(r"[\w'’]+", here.lower()), *("city", "town", "county", "parish", "village", "township", "borough")}


NOT_OUT = " No agenda for its next meeting is out yet."


def by_agendas(whose: str, group: str, here: str, rows: list[dict], day: str, unsure: str = "") -> dict | None:
    """The headline of a calendar that is made of agendas. They don't say which meeting comes next, or which one was the last: another may have no agenda yet.
    `unsure` is the last day of something that we left out. After it, nobody can say that no agenda is out."""
    ahead = [r for r in rows if r["status"] == "planned" and r["date"] >= day and is_council(r["title"], here)]
    coming = min((r["date"] for r in ahead), default="")
    last = max((r["date"] for r in rows if r["status"] == "done" and r["date"] <= day), default="")
    if coming:
        out = any(r["date"] == coming and "The agenda is out" in r["text"] for r in ahead)
        return {"asks": f"When does {whose}'s {group} meet?", "answers": told(coming) + (". The agenda is out." if out else ". The agenda isn't out yet.")}
    return {"asks": f"When did {whose}'s {group} last meet, by its agendas?", "answers": f"{told(last)}.{NOT_OUT}"} if last and last >= unsure else None


DAILY = ("covers", "headline", "updates", "retrieved")       # What about() writes that can be different tomorrow. The rest of source.json was settled when it went in.


def about(place, record: str, system: dict, body: str, kept: list[dict], today: date, unsure: str = "") -> dict:
    """source.json. The headline is worked out again each time, from the rows."""
    whose, council = of(place), re.sub(rf"^{re.escape(of(place))} ", "", tidy(body))
    ours = "county" if place.kind == "county" else "town" if publisher_is_town(place) else "city"
    group = "board" if re.search("board|commission", body, re.I) else "council"
    publisher = place.name if re.match(r"(?:Town|City|Village) of |.*(?:County|Parish)$", place.name) else f"{'Town' if place.kind == 'town' else 'City'} of {place.name}"
    meta = {"title": {"officials": f"Who sits on {whose}'s {group}", "meetings": f"{whose}'s next meetings, and the last ones", "laws": f"What {whose}'s {group} decided, and who voted no"}[record],
            "publisher": publisher, "url": system["page"], "records": [record]}
    day, agendas = today.isoformat(), system["system"] == "agendacenter"
    if record == "officials":
        told_ = [w for w, there in (("the seat", sum(bool(re.search(r"\d|at.large", r["title"], re.I)) for r in kept) * 2 >= len(kept)), ("the term", any(r["until"] for r in kept))) if there]
        meta |= {"covers": f"Everyone the {council} lists as a member today" + (f", with {' and '.join(told_)}" if told_ else "") + "." + (f" It has {seats} seats, and the list names {len(kept)} people." if (seats := int(system.get("seats") or 0)) > len(kept) else ""), "leaves_out": "Other elected offices. How each person was chosen. The list may be a few days behind after an election."}
    elif record == "meetings":
        meta |= {"covers": f"Every meeting on the {ours}'s calendar for the next {AHEAD} days, and past meetings of the {council}.", "leaves_out": f"Meetings the {ours} keeps on another website. What was said. Past meetings of committees."}
        if agendas:
            meta |= {"title": f"{whose}'s meetings, by the agendas that are out",
                     "covers": f"Every board's meetings for the next {AHEAD} days with an agenda on the {ours}'s own site" + (f", and the {council}'s last ones with their minutes." if body else "."),
                     "leaves_out": "Meetings whose agenda isn't out yet, and files that may not be an agenda. The hour and the place, which are on the agenda. How anybody voted, which is in the minutes."}
    else:
        first = min((r["date"] for r in kept if r["status"] == "done"), default=day)
        meta |= {"covers": f"What the {council} voted on since {told(first).partition(', ')[2]}, {first[:4]}, and what is on its next agendas. Every vote where somebody said no, with each member's vote. A vote can be on the item or on a motion about it, and each line says which.",
                 "leaves_out": "Everyday business that nobody voted against, such as licenses, honors and lists passed together. A no against a whole list stands with the meeting. Votes in committees, votes from meetings whose record isn't final, and votes where the city's own record contradicts itself."}
    headline, kept = None, [r for r in kept if r["title"] != NOT_SHOWN]
    if record == "meetings" and agendas:
        headline = by_agendas(whose, group, place.name, kept, day, unsure)
    elif record == "meetings":
        coming = sorted((r for r in kept if r["status"] == "planned" and r["date"] >= day), key=lambda r: (r["title"] != tidy(body)[:120], r["date"]))
        if coming and coming[0]["title"] == tidy(body)[:120]:
            at = re.match(r"\d[\d:]* [ap]m", coming[0]["text"], re.I)
            headline = {"asks": f"When does {whose}'s {group} meet next?", "answers": f"{told(coming[0]['date'])}{' at ' + at[0] if at else ''}." + (f" {out[0]}." if (out := re.search(r"The agenda (?:is out|isn.t out yet)", coming[0]["text"])) else "")}
        elif last := next((r for r in kept if r["status"] == "done" and r["date"] <= day), None):
            headline = {"asks": f"When did {whose}'s {group} last meet?", "answers": f"{told(last['date'])}. Its next meeting isn't on the {ours}'s calendar yet."}
    elif record == "laws":
        counted = lambda r: re.match(r"(.+?), (\d+) to (\d+)\.", r["text"]) if r["status"] == "done" else None
        votes = [(r, c) for r in kept if (c := counted(r)) and int(c[2]) and int(c[3])]
        evening = [v for v in votes if v[0]["date"] == votes[0][0]["date"]] if votes else []       # The last evening that had any.
        # The last one in the minutes that was on an item itself. A try to put something off is only news when there was nothing else.
        split, said_ = max(evening, key=lambda v: (bool(ITSELF.match(v[0]["text"])), _line(v[0]))) if votes else (None, None)
        if split:
            subject = plain.brief(COUNTED_AS.sub("", split["title"]))
            subject = subject.replace('"', "") if subject.count('"') % 2 else subject          # Cut inside a quote.
            # A newer meeting with a vote that we left out may have had a split one. Then this isn't "the last".
            unsure = any(r["date"] >= split["date"] and UNREAD.search(r["text"]) for r in load(source.PLACES / place.id / "meetings", "entries.csv", source.ENTRY_FIELDS))
            headline = {"asks": f"What is the last split vote of {whose}'s {group} that we can read?" if unsure else f"What did {whose}'s {group} split on last?", "answers": f"{subject.rstrip('.')}. {said_[1]}, {said_[2]} to {said_[3]}."}
        elif any(r["status"] == "done" and re.search(r"\d+ to \d+", r["text"]) for r in kept):
            headline = {"asks": f"Did {whose}'s {group} split on anything lately?", "answers": "Not in the votes we hold. Everything here passed with nobody against."}
        elif last := next((r for r in kept if r["status"] == "done"), None):
            headline = {"asks": f"What did {whose}'s {group} decide last?", "answers": f"{plain.brief(last['title'])}. {last['text'].partition('.')[0]}."}
    elif kept:
        ends = Counter(r["until"][:4] for r in kept if r["until"])
        headline = {"asks": f"Who represents me on {whose}'s {group}?", "answers": (f"The {ours}'s own list names {len(kept)} of its {seats} members." if (seats := int(system.get("seats") or 0)) > len(kept) else f"It has {len(kept)} members.") + (f" {n} of their terms end in {year}." if ends and (year := min(ends)) and (n := ends[year]) > 1 else "")}
    if headline and len(headline["answers"].split()) <= 25:
        meta["headline"] = headline
    return {**meta, "updates": "every day", "license": "public record", "retrieved": day, "adapter": system["system"], **({"body": tidy(body)} if body else {})}


def write(place, system: dict, body: str, council: Council, found: Rows, today: date, records=RECORDS) -> list[str]:
    """Puts the folders on disk, and only the files that say something new. Returns the folders that changed."""
    changed = []
    for record in records:
        folder = source.PLACES / place.id / record
        before = json.loads((folder / "source.json").read_text(encoding="utf-8")) if (folder / "source.json").is_file() else None
        if before and before.get("adapter") != system["system"]:
            continue        # Somebody made this one by hand.
        old = load(folder, "entries.csv", source.ENTRY_FIELDS)
        kept = at_home(merge(old, getattr(found, record), council, today, record), system)
        if not kept:
            continue
        if len(old) >= 6 and record == "officials" and len(kept) < len(old) / 2:
            raise Stopped(f"it lists {len(kept)} members, and yesterday it was {len(old)}")
        files = {"entries.csv": table(kept, source.ENTRY_FIELDS)}
        if record == "laws":
            ids = {r["id"] for r in kept}
            mine = {v["entry"] for v in found.votes}
            cast = [v for v in votes(folder) if v["entry"] in ids and v["entry"] not in mine] + [v for v in found.votes if v["entry"] in ids]
            files |= vote_files(cast)
        meta, hand = about(place, record, system, body, kept, today, council.unsure), ""
        voters = {v["name"] for v in cast} if record == "laws" else set()
        if record == "laws" and any(r["status"] == "done" and (c := re.match(r".+?, (\d+) to (\d+)\.", r["text"])) and int(c[1]) and int(c[2]) and r["id"] not in {v["entry"] for v in cast} for r in kept):
            meta["covers"] = meta["covers"].replace("with each member's vote.", "with each member's vote where the city's record has it.")
        away = sorted({n for r in kept if record == "laws" for people in re.findall(r" (?:No|Abstained|Recused|Absent): (.+?)\.(?= [A-Z]\w+:| More|$)", r["text"]) for n in people.split(", ")
                       if n not in voters and privacy.text_problem(n)})
        if away:        # Their names are in no line of votes.csv, because nobody opposed those votes.
            meta["not_private"] = {n: "On the city's own list of council members" for n in away}
        if before:
            meta = {**meta, **{k: before[k] for k in ("title", "added_by", "beside", "publisher", "watch") if k in before}}
            said = NOT_READ.sub("", before.get("leaves_out", ""))
            hand = said[len(meta["leaves_out"]):] if said.startswith(meta["leaves_out"]) else ""         # What somebody added to it stays.
            meta |= {"not_private": {**before.get("not_private", {}), **meta.get("not_private", {})}} if before.get("not_private") or away else {}
        meta["leaves_out"] += (not_read(place, hand) if record == "laws" else "") + hand
        same = before and all((folder / n).is_file() and (folder / n).read_text(encoding="utf-8") == t for n, t in files.items()) and {**meta, "retrieved": ""} == {**before, "retrieved": ""}
        if same:
            continue
        folder.mkdir(parents=True, exist_ok=True)
        files["source.json"] = json.dumps(meta, indent=2, ensure_ascii=False) + "\n"
        proof = {"documents": [document(system, record)]}
        if before and (folder / "proof.json").is_file():
            examples = json.loads((folder / "proof.json").read_text(encoding="utf-8")).get("examples")
            # Calendar rows age out. Keep the questions only while their answers still hold.
            entries = {r["id"]: r for r in kept}
            if examples and all(entries.get(e["entry"], {}).get(e.get("field", "text")) == e.get("answer") for e in examples):
                proof["examples"] = examples
        files["proof.json"] = json.dumps(proof, indent=2, ensure_ascii=False) + "\n"
        for name, text in files.items():
            (folder / name).write_text(text, encoding="utf-8")
        changed.append(f"{place.id}/{record}")
    return changed


def document(system: dict, record: str) -> dict:
    if system["system"] == "agendacenter":
        return {"id": "meetings", "url": system["page"], "official": f"{system['how'][:1].upper() + system['how'][1:]}.", "changes": "every day"}
    path = {"officials": "officerecords", "meetings": "events", "laws": "events"}[record]
    return {"id": {"officials": "members", "meetings": "meetings", "laws": "items"}[record], "url": f"https://webapi.legistar.com/v1/{system['client']}/{path}",
            "official": f"The public service behind the city's own meeting pages. {system['how'][:1].upper() + system['how'][1:]}.", "official_url": system["page"], "changes": "every day"}


def fresh(place) -> callable:
    """Do we hold this meeting as it is now? Its votes are read again when the city touched it since, and while one of its lines is hidden, so the line can come back."""
    folders = [f for r in ("meetings", "laws") if (f := source.PLACES / place.id / r / "source.json").is_file()]
    if not folders:
        return lambda meeting, changed: False
    since = min(json.loads(f.read_text(encoding="utf-8")).get("retrieved", "") for f in folders)
    held = [{r["where"].partition(",")[0] for r in load(f.parent, "entries.csv", source.ENTRY_FIELDS) if re.search("The council (?:voted|decided)", r["text"]) or r["record"] == "laws" and r["status"] == "done"} for f in folders]
    hidden = {r["where"].partition(",")[0] for f in folders for r in load(f.parent, "entries.csv", source.ENTRY_FIELDS) if r["title"] == NOT_SHOWN}
    return lambda meeting, changed: changed < since and f"meeting {meeting}" in held[0] - hidden
