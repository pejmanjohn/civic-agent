"""Reads the agenda page that 1,490 cities, towns and counties keep on their own website. One page a day, at the pace the site asks for.

The page holds agendas and never says when a council meets next: a sooner meeting may have no agenda yet. So nothing here may say "next meeting".
Clerks file other things on it, too, such as letters from residents. A row counts only when its name leaves no doubt that it is the agenda of a meeting."""
from __future__ import annotations

import html
import re
import time
import urllib.error
import urllib.parse
import urllib.robotparser
from dataclasses import dataclass, replace
from datetime import date, timedelta
from typing import NamedTuple

from engine.download import allowed
from engine.council import AGENT, COUNCIL, Council, Meeting, Stopped, ask, is_council, slowly

PAUSE = 10.0        # What nearly every one of these sites asks for.
LONGEST = 120.0     # A site that asks for more than this, or takes longer to answer, waits for another day.
EXTRA = frozenset("regular special monthly information meeting meetings agenda agendas minutes material materials packet packets archive archives document documents video videos current and".split())
SORT = re.compile(r"\b(special(?! town meeting)|joint|emergency|work ?-?shop|work ?session|study session|budget|retreat|(?:re-?)?organi[sz]ation(?:al)?|(?:executive|closed)(?= (?:session|meeting))|clarification|voting session|town hall(?= meeting(?! room))|goal setting|caucus)\b", re.I)
HEARING = re.compile(r"\b(?:public )?hearing(?=s?\b)", re.I)
SAID = {"executive": "executive session", "closed": "closed session", "worksession": "work session", "work shop": "workshop", "work-shop": "workshop", "re-organization": "reorganization", "organization": "organizational", "re-organizational": "reorganization", "reorganizational": "reorganization"}
WHOLE = ("hearing", "session", "shop", "retreat", "caucus")          # These are the name of the meeting. The others say which kind of meeting it is.
NAMED = re.compile(SORT.pattern + r"(?:\W+\w+){0,3}?\W+(?:meeting|mtg)\b", re.I)
REGULAR = re.compile(r"\bregular\b(?! business\b(?! meeting))|\b(?:(?:work ?)?session|work ?shop) ?(?:and|&|/|,) ?(?!special|joint)(?:\w+ ){0,2}(?:meeting|mtg)\b|\b(?:council|board|commission|commissioners|trustees) (?:meeting|mtg) ?(?:and\b|with\b|&|/|,)", re.I)     # Work goes before many a council's meeting, on one agenda.
CANCELLED = re.compile(r"\bcancel\w*|\bno (?:[a-z'’]+ ){0,3}(?:meeting|session|court|council|board|commission)\b|\b(?:(?:will|is|was) not|won['’]t)(?: be| being)? (?:a|held|meet|meeting|convene)\b", re.I)
WHY = frozenset("there not has been was due lack because".split())          # What stands around it: "There will not be a meeting", "Cancelled due to weather".
MOVED = re.compile(r"\bpostpone\w*|\bre-?schedul\w*|\bmoved\b|\b(?:date|time) change\w*|\bchange of\b", re.I)         # The row's day can be the old one or the new one, and nothing says which.

# What a row's name may say. Anything that isn't surely an agenda stays out. Letters and handouts are often from private people.
PAPERS = re.compile(r"\b(?:comments?|e-?mails?|letters?|hand-? ?outs?|correspondence|documents?|presentations?|power ?points?|slides?|memos?|memorand\w+|notes|reports?|petitions?|exhibits?|attachments?|statements?|testimony|submi\w+|written|"
                    r"invoices?|photos?|lists?|applicants?|applications?|resumes?|proposed|proposals?|attendance|office hours|flyers?|maps?|surveys?|results|back-?up|quorum(?! court)|legal|bids?|rfps?|forms?|proclamations?|recordings?|videos?|audio|transcripts?|participation|available|instructions?|guidelines?|invitations?|open house|assessments?|dates|schedules?|scheduled meetings|calendars?|translat\w+|spanish|espa[nñ]ol|chinese)\b|\b(?:resolutions?|ordinances?)(?=\W*(?:\(pdf\)\W*)?$)", re.I)
PRIVATE = re.compile(r"\b(?:comments?|e-?mails?|letters?|hand-? ?outs?|correspondence|petitions?|applicants?|applications?|resumes?|testimon\w+|statements?|submissions?|submitted|written|objections?|complaints?|photos?)\b", re.I)          # From residents. Whatever else the name says, no link of ours opens these.
NEVER = re.compile(PRIVATE.pattern + r"|\b(?:invoices?|attendance|office hours|quorum(?! court)|bids?|rfps?|schedules?|dates)\b", re.I)          # No agenda at all, so nothing is left open.
MATERIALS = re.compile(r"\bmaterials?\b", re.I)          # The site's own agenda tool heads its page "Agenda", whatever the clerk calls the row. An uploaded file has no such page.
MINUTES_COLUMN = re.compile(r"\bminutes col(?:umn)?\b", re.I)
NOTICE, MINUTES, NONE = re.compile(r"\bnotices?\b", re.I), re.compile(r"\bminutes\b", re.I), re.compile(r"\bno agenda\b", re.I)
MEETS = re.compile(r"\b(?:agen(?!c)[a-z]{0,3}|m+e+t+ings?|mtgs?|sessions?|work ?-?shops?|hearings?|retreats?|packets?)\b", re.I)
SMALLER = re.compile(r"\b(?:sub-?)?committees?\b(?! of the whole)", re.I)          # The council's finance committee isn't the council.
TOGETHER = re.compile(r"\bjoint\b|\b(?:council|board|commission|trustees|commissioners) ?(?:and\b|with\b|&|/)", re.I)
ALONG = re.compile(r"\bagenda\b(?:\s*(?:,|&|\+|/|\band\b|\bwith\b)+\s*(?:(?:supporting|related|discussion|zoom|link to|full) )*(?:bill lists?|bills|ordinances?|resolutions?|packets?|minutes|materials?|attachments?|documents?|exhibits?|back-?up|links?)\b){1,6}", re.I)
OPENS = re.compile(r"[-:(,.;@/]|\b(?:at|with|for|on|to|in|regarding|re|concerning)\b|(?<=hearing) |(?<=hearings) ")
OTHERS = re.compile(OPENS.pattern + r"|&|\band\b")          # "Joint Meeting of the City Council & School Board"
JOINS = frozenset("of for at in on to with by and a an the from".split())
BODY = re.compile(r"\b(?:sub)?(?:boards?|commissions?|committees?|councils?|corporations?|authority|authorities|agency|agencies|associations?|districts?|unions?|company|trusts?|foundations?|departments?|task force|forum|group|schools?|court|clubs?)\b", re.I)
MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
DAYS = re.compile(rf"\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\b{MONTH}\.? \d{{1,2}}(?:st|nd|rd|th)?\b(?:,? \d{{4}}\b)?|\b{MONTH}\.? \d{{4}}\b|\b\d{{1,4}}[-./]\d{{1,2}}[-./]\d{{2,4}}\b|\b\d{{1,2}}[-/]\d{{1,2}}\b|\b20\d\d\b", re.I)
AGAIN = re.compile(r"\b(?:revised|revision|amended|corrected|correction|updated|additional|added|addendum|supplement\w*|v\d)\b", re.I)          # A newer edition of an agenda, or something that came to it.
USUAL = re.compile(rf"\w|\d[\d:]*(?:[ap]m|th|st|nd|rd)?|{AGAIN.pattern}|{MEETS.pattern}|minutes", re.I)
MORE = re.compile(r"\b(?:additional|added|addendum|supplement\w*)\b", re.I)          # It came to an agenda, and the agenda itself may be the older file.
AMENDMENT = re.compile(r"\b(?:\d(?:st|nd|rd|th) )?(?:amendment|revision)(?: ?(?:no\.?|#)? ?\d+)?(?=\s*(?:\(pdf\)\s*)?$)", re.I)          # "Meeting - Amendment 2 (PDF)", and not "Public Hearing (Budget Amendment)".
AGAIN_TO = re.compile(r"\b(?:amended|revised|updated) (?:to|for|with)\b.*", re.I)
PLAIN = frozenset("""january february march april may june july august september october november december agenda agendas meeting meetings mtg mtgs packet packets regular called call the of and for a an at on in to with by its no number only full final draft new filed version pdf html hybrid virtual in-person person zoom online annual monthly weekly
quarterly public open approved scheduled upcoming will meet hold non nonpublic be held located hall office room chambers chamber hereby here this is given purpose considering following items complete combined docket dockets continued amd am pm a.m p.m noon before after immediately following""".split())
DATE = re.compile(rf"\b({MONTH})\.? (\d{{1,2}})(?:st|nd|rd|th)?\b|\b(\d{{1,2}})([-./])(\d{{1,2}})\4(?:20)?\d\d\b|\b20\d\d[-./](\d{{1,2}})[-./](\d{{1,2}})\b", re.I)
MONTHLY = re.compile(rf"\b({MONTH})\.? 20\d\d meeting\b", re.I)
NOT_ITS_DAY = re.compile(r"\b(?:formerly|from|posted|filed|as of|revised|amended|updated|corrected)\b[^)]*", re.I)
GOVERNS = frozenset("city town county village township borough municipal".split())
KINDS = frozenset("special joint emergency work shop workshop workshops session sessions worksession worksessions study budget development hearing hearings retreat organizational organization reorganization re executive closed clarification voting legislative business town hall goal setting caucus strategic planning swearing cancelled canceled cancellation cancel notice".split())
HEAD = re.compile(r"<h2[^>]{0,300}>(.{0,600}?)</h2>", re.S | re.I)
ROW = re.compile(r'<tr[^>]{0,200}class="catAgendaRow"', re.I)
TAG = re.compile(r'<(?:[^<>"]|"[^"]{0,3000}"){1,400}>')          # The clerk's own words can stand in a tag, with a ">" in them.
LOOKS, LATELY = 2, 7    # So many pages of the agenda tool are opened at a time, the council's first, and for so many days after a meeting. More wouldn't fit into ONE_TRY in engine/session.py.
MOST = 3_000_000    # Letters of one page. The longest of the 120 we looked at has under a million.
FILE = re.compile(r'href="(?:https?://[^/"]+)?(/AgendaCenter/ViewFile/(Agenda|Minutes)/_(\d{8})-(\d+))[^"]*"', re.I)


def _get(address, most, wait=30):
    with ask(address, "text/html,*/*", wait) as answer:
        return slowly(answer, most, LONGEST).decode("utf-8", "replace")


def read(page: str, today: date, since: date, ahead: int = 60, pause: float | None = None, here: str = "") -> Council:
    """`page` is the site's /AgendaCenter, and `here` the name of the place. The site's own rules are read first, every time."""
    site = "https://" + (urllib.parse.urlsplit(page).hostname or "")
    try:
        rules = urllib.robotparser.RobotFileParser()
        try:
            rules.parse(_get(site + "/robots.txt", 200_000).splitlines())
        except urllib.error.HTTPError as error:
            if error.code in (401, 403, 429):
                raise Stopped(f"the site said {error.code}") from None
            rules.parse([])
        if not allowed(rules, site + "/AgendaCenter"):
            raise Stopped("the site's robots.txt says no")
        wait = max(PAUSE, float(rules.crawl_delay(AGENT) or 0)) if pause is None else pause
        if wait > LONGEST:
            raise Stopped(f"the site asks for {wait:,.0f} seconds between questions")
        time.sleep(wait)
        text = _get(site + "/AgendaCenter", 4 * MOST)
    except urllib.error.HTTPError as error:
        raise Stopped(f"the site said {error.code}") from None
    except (OSError, ValueError) as error:
        raise Stopped(f"the site didn't answer ({type(error).__name__})") from None
    found, unsure = meetings(text, site, here)
    if not found:
        raise Stopped("no row on its page is surely an agenda" if unsure else "the page has no agendas on it, or its shape changed")
    first, last, lately = since.isoformat(), (today + timedelta(ahead)).isoformat(), (today - timedelta(LATELY)).isoformat()
    day, kept, looks, empty = today.isoformat(), [], 0, False
    # The council before the others, and what is to come before what is over.
    for m in sorted((m for m in found if first <= m.date <= last), key=lambda m: (not m.council, m.date < day, m.date)):
        if m.read and m.date > day:         # Nobody has minutes of a meeting to come. In one town that file said that there will be none.
            unsure = max(unsure, m.date) if m.council else unsure
            continue
        if m.built and m.date >= lately and not m.read and not m.note.startswith("Cancelled"):
            if looks == LOOKS and (m.date >= day or empty):
                unsure = max(unsure, m.date) if m.council else unsure
                continue
            if looks < LOOKS:
                looks += 1
                time.sleep(wait)
                if not written(m.url):
                    empty = True
                    if m.date < day:
                        continue
                    m = replace(m, agenda_out=False, url=site + "/AgendaCenter")
        kept.append(m)
    return Council([], kept, [], 2 + looks, first, unsure=unsure)


def written(url: str) -> bool:
    """Has anybody put something on this agenda? The site's own tool makes one for every date of a year ahead, and until then its page says only "Agenda - 01/11/2027"."""
    try:
        text = _get(url + "?html=true", MOST)
    except urllib.error.HTTPError as error:
        if error.code in (404, 410):
            return False
        raise Stopped(f"the site said {error.code}") from None
    except (OSError, ValueError) as error:
        raise Stopped(f"the site didn't answer ({type(error).__name__})") from None
    first, *rest = re.split(r"<(?:script|style|title)\b", text, flags=re.I)
    words = _plain(first + " ".join(re.split(r"</(?:script|style|title)\s*>", piece, maxsplit=1, flags=re.I)[-1] for piece in rest))
    return bool(re.search(r"[^\W\d]", re.sub(r"^\W*Agenda - \d\d?/\d\d?/\d{4}|\b(?:no agenda )?there is no agenda available[^.]*\.(?: please (?:re)?view (?:the )?minutes\b)?", "", words, flags=re.I)))


@dataclass(frozen=True)
class Named:
    """What a row's name says about its meeting. Two rows of one board and one day with the same `which` are two editions of one agenda."""
    sort: str
    which: str
    cancelled: bool
    more: bool          # Not the agenda itself, perhaps, but what came to it.


def another_day(name: str, day: str) -> bool:
    """Does the clerk's own name for the row give another day than the page does? One of them is wrong, and nothing says which."""
    found = {(int(m[3] or m[6]), int(m[5] or m[7])) if not m[1] else ("janfebmaraprmayjunjulaugsepoctnovdec".index(m[1][:3].lower()) // 3 + 1, int(m[2])) for m in DATE.finditer(NOT_ITS_DAY.sub("", name))}
    months = {"janfebmaraprmayjunjulaugsepoctnovdec".index(m[1][:3].lower()) // 3 + 1 for m in MONTHLY.finditer(name)}          # "December 2026 Meeting", under January 7.
    return bool(found) and (int(day[5:7]), int(day[8:])) not in found or bool(months) and int(day[5:7]) not in months


def named(name: str, board: str, here: str = "", minutes_only: bool = False, built: bool = False) -> Named | None:
    """None when the row isn't surely the agenda of a meeting of this board. `here` is the name of the place, and `built` says that the site's agenda tool made it."""
    name, council = re.sub(r"\bnos?\.? ?(?=\d)", "", _letters(name), flags=re.I), is_council(board, here)
    said = AMENDMENT.sub("amended", AGAIN_TO.sub("", name))
    said = ALONG.sub("agenda", MATERIALS.sub("agenda", said) if built else said)          # A bill list with it is no reason to doubt an agenda. Anything from a resident is.
    off, agenda = bool(CANCELLED.search(said)), re.search(r"\bagendas?\b", said, re.I)
    if (not said or PRIVATE.search(name) or MATERIALS.search(said) or PAPERS.search(said) or PAPERS.search(board) or MOVED.search(said) or MINUTES.search(said) and not (minutes_only or agenda)
            or NOTICE.search(said) and not (off or agenda) or re.search(r"\bnon-? ?public\b", said, re.I) and not MEETS.search(said) or not _whole(said, board, council)):
        return None
    clean = lambda text: DAYS.sub(" - ", text.lower().replace("’", "'").replace("'s", "")).replace("s' ", "s ")
    words = lambda text: re.findall(r"[a-z0-9]+(?::\d\d)?", clean(text))
    place, names = set(words(here)), [w for w in words(board) if w not in PLAIN]
    text, core = clean(said), {w for w in names if w not in GOVERNS | place} or set(names)
    own = {w for word in (*words(board), *place) for w in (word, word.rstrip("s"))}
    if council:
        own |= {"mayor", "commission"} if "commissioners" in own else {"mayor"}
    rest = [w for w in words(board) if w not in place or w in GOVERNS]
    proper = COUNCIL.search(board)
    short = {"".join(w[0] for w in some) for some in (names, rest, words(board), words(proper[0]) if proper else [], [w for w in rest if w not in PLAIN], [*words(here), *(w for w in names if w not in place)]) if len(some) > 1}
    if len(core) > 1 and core <= set(words(said)):
        own |= {"board", "commission", "committee", "council", "trustees", "directors", "commissioners", "advisory"}          # "Public Library Board of Trustees" on the list of the Public Library.
    calls = [m.span() for m in COUNCIL.finditer(text)] if council else []          # A town can call one board "Select Board" and "Board of Selectmen".
    title = [Word(m[0], m.start(), m.end(), not (m[0] in own or m[0].rstrip("s") in own or m[0] in PLAIN or m[0] in KINDS or m[0] in GOVERNS or m[0] in short or off and m[0] in WHY or USUAL.fullmatch(m[0]) or any(i <= m.start() < j for i, j in calls)))
             for m in re.finditer(r"[a-z0-9]+(?::\d\d)?", text)]
    strange = {w.word for w in title if w.strange}
    if strange:
        there = {w.word for w in title}
        lent = len(core) == 1 and any(before.strange and after.word in core for before, after in zip(title, title[1:]))        # The board in "Joint Review Board" isn't the Village Board.
        mine = core <= there and not lent or bool(calls)
        if not (off or MEETS.search(said)) or not (mine or HEARING.search(said) or not BODY.search(said)) or not _topic(text, title, own if core <= there and not lent else (), off, set() if re.search(r"\b[A-Z]{7,}\b", said) else {w.lower() for w in re.findall(r"\b[A-Z]{2,6}\b", said)}):
            return None
    if re.search(r"\btown meeting\b", said, re.I) and council and not (calls or core <= {w.word for w in title}):
        return None         # In New England that is everybody who votes in town, and not the board.
    pairs = lambda some: set(zip(some, some[1:]))
    borrowed = {w for pair in pairs(words(board)) & pairs([w.word for w in title]) for w in pair}          # The Emergency Planning Committee holds no emergency meeting.
    regular = REGULAR.search(said)          # "Special and Regular Meeting" is the regular one, with more to it.
    hearing = None if "hearing" in borrowed else HEARING.search(said)          # A council meeting with a hearing in it isn't called a hearing.
    kind = None if regular else hearing if hearing and not re.search(r"\b(?:meeting|mtg)\b", said, re.I) else next((m for m in (NAMED if hearing else SORT).finditer(said) if m[1].lower() not in borrowed or m[1].lower().endswith(WHOLE)), None)
    sort = kind[0 if kind is hearing else 1].lower() if kind else ""
    skip = own | short | PLAIN | {"minutes", "cancelled", "canceled", "cancellation", "cancel", "notice"}
    which = " ".join(sorted({w.word for w in title if w.word not in skip and not AGAIN.fullmatch(w.word)}))
    return Named(SAID.get(sort, sort), which, off, bool(MORE.search(said)))


def _letters(name: str) -> str:
    """With one kind of dash, and no underscore. Either can hide a word from every rule here."""
    return re.sub(r"[\u2010-\u2015\u2212]", "-", name.replace("_", " ").replace("\u00ad", ""))


class Word(NamedTuple):
    word: str
    begins: int
    ends: int
    strange: bool


def _whole(said: str, board: str, council: bool) -> bool:
    """Is it the whole board that meets? The council's finance committee isn't the council, and a subcommittee is never the committee."""
    if TOGETHER.search(said):
        return True
    return not (re.search(r"\bsub-?committee", said, re.I) and not re.search(r"\bsub-?committee", board, re.I) or council and SMALLER.search(said) and not SMALLER.search(board))


def _topic(text: str, title: list[Word], own=(), off: bool = False, letters=frozenset()) -> bool:
    """Words that we don't know may stand only where the topic of a meeting belongs: "Work Session - Budget Interviews", "Public Hearing (Sheriff)", "Meeting with Jane Doe",
    or right before the word for the meeting, "Rate Study Workshop". Anywhere else they can make it anything: "Efficiency Assessment (Joint Meeting)".
    When it is off, they may give the reason: "No Council - Holiday", and not "No Council action on it". `letters` are short names such as MPIC: "MPIC Meeting" is another group's."""
    meets = CANCELLED.search(text) if off else MEETS.search(text)
    opens = (OTHERS if re.search(r"\bjoint\b", text) else OPENS).search(text, meets.end()) if meets else None
    n = 0
    while n < len(title):
        if not title[n].strange:
            n += 1
            continue
        if opens and opens.end() <= title[n].begins:
            return True
        while n < len(title) and title[n].strange:
            if title[n].word in letters:
                return False
            n += 1
        after = n
        while after < len(title) and after - n < 4 and not text[title[after - 1].ends:title[after].begins].strip():
            word = title[after].word
            if word in JOINS or BODY.fullmatch(word) and word not in own:
                return False
            if MEETS.fullmatch(word) and not word.startswith(("agen", "packet")):
                break
            after += 1
        else:
            return False
        n = after + 1
    return True


def meetings(text: str, site: str, here: str = "") -> tuple[list[Meeting], str]:
    """Each agenda on the page, under the name of its board. And the last day of a row of the council's that stays out, because it may be an agenda after all."""
    text = text[:MOST]
    heads = [(m.start(), _plain(m[1])) for m in HEAD.finditer(text)]
    found, unsure, at, passed, name = {}, "", 0, 0, ""
    for piece in text.split("</tr>"):      # Cut first. A search for the end from every row takes minutes on a page that never ends one.
        begins = ROW.search(piece)
        start, at = at + (begins.start() if begins else 0), at + len(piece) + len("</tr>")
        if not begins:
            continue
        row = piece[begins.start():][:20_000]
        files = {m[2].lower(): m for m in FILE.finditer(row)}
        one = files.get("agenda") or files.get("minutes")
        while passed < len(heads) and heads[passed][0] < start:
            name, passed = heads[passed][1], passed + 1
        body = _board(_letters(name))
        try:
            day = date(int(one[3][4:]), int(one[3][:2]), int(one[3][2:4])).isoformat() if one else ""
        except ValueError:
            day = ""
        if not day or not body:
            continue
        council = is_council(body, here)
        called = _letters(_title(row))
        if MINUTES_COLUMN.search(called):         # Geneva, Illinois keeps its staff's answers there, and says so.
            files.pop("minutes", None)
        if NONE.search(called):         # "Regular Meeting (No Agenda)". The file there says so, and the minutes can still be out.
            files.pop("agenda", None)
            if "minutes" not in files:
                continue
        says = None if another_day(called, day) else named(called, body, here, "agenda" not in files, "?html=true" in row)
        if not says:
            unsure = max(unsure, day) if council and not (NEVER.search(called) or CANCELLED.search(called)) else unsure
            continue
        link = "/AgendaCenter" if says.cancelled else (files.get("minutes") or one)[1]          # The page itself says that a meeting is off. Nobody needs the file.
        meeting = Meeting(id=int(one[4]), body=body[:120], council=council, date=day, time="", room="", note=("Cancelled. " if says.cancelled else "") + says.sort, agenda_out="agenda" in files,
                          url=site + link, read="minutes" in files, built="?html=true" in row)
        found.setdefault((body, day, says.which), []).append(((meeting.read, not says.more, meeting.id), says.cancelled, meeting))
    kept = []
    for same in found.values():
        newest = max(same, key=lambda e: e[2].id)
        if len({off for _, off, _ in same}) == 2:       # An agenda, and a word that it is off. Unless that word came last, nobody can say which one holds.
            if newest[1]:
                kept.append(newest[2])
            elif newest[2].council:
                unsure = max(unsure, newest[2].date)
            continue
        kept.append(max(same, key=lambda e: e[0])[2])          # The newest edition stands for all of them, and the one with the minutes before it.
    return kept, unsure


def _board(name):
    """'Town Council Agendas & Minutes' is the Town Council, and so are '1 - Town Council', 'Town Council Agendas 2026' and 'Town Council (Meets 1st and 3rd Tuesday)'."""
    short = re.sub(r"^(?:\d+\W+)?(?:(?:regular |special )?(?:meetings?|agendas?) (?:of|for) (?:the )?)?", "", name.replace("(s)", "s"), flags=re.I)
    words = re.sub(r"\((?:meets|meetings?|\d(?:st|nd|rd|th))\b.*", "", short, flags=re.I).split() or name.split()
    while len(words) > 1 and (words[-1].strip("-–:,()/&").lower() in EXTRA or re.fullmatch(r"(?:20\d\d)?\W*", words[-1])):
        words.pop()
    return " ".join(words).strip(" -–:,(")


def _title(row):
    """What the clerk calls this row. It is never copied, only sorted."""
    for begins, ends in (("<p", "</p>"), ("<a", "</a>")):
        at = row.find(begins)
        if at >= 0 and (words := _plain(row[at:max(row.find(ends, at), at)])):
            return words
    return ""


def _plain(markup):
    markup = re.sub(r"<[^<>]+>", " ", TAG.sub(" ", markup[:20_000]))
    return re.sub(r"\s+", " ", html.unescape(markup)).replace("▼", "").strip()


def rows(place, council: Council, today: date) -> list[dict]:
    """Which board, which day, and what is out. Nothing is copied from the files or from the names of the rows, so nobody's name comes along."""
    made, day = [], today.isoformat()
    for m in council.meetings:
        if m.date < day and (not m.council or m.note.startswith("Cancelled")):
            continue
        sort, off = m.note.removeprefix("Cancelled. "), m.note.startswith("Cancelled")
        # Some clerks put the minutes of the meeting before there, 6 of 456 files on December 27, 2026. So this says where they stand, and not whose they are.
        out = "The agenda is out, with minutes beside it." if m.agenda_out and m.read else "Minutes are out." if m.read else "The agenda is out." if m.agenda_out else "The agenda isn't out yet."
        text = f"A{'n' * (sort[0] in 'aeio')} {sort}{'' if sort.endswith(WHOLE) else ' meeting'}. " if sort else ""
        made.append(dict(id=f"meeting-{m.id}", place=place.id, record="meetings", date=m.date, until="", title=m.body, text=text + ("The city says it won't take place as planned." if off else out),
                         status="cancelled" if off else "done" if m.date < day else "planned", url=m.url, doc="meetings", where=f"agenda {m.id}"))
    return made
