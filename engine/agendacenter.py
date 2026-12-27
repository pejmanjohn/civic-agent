"""Reads the agenda page that 1,490 cities, towns and counties keep on their own website. One page a day, at the pace the site asks for."""
from __future__ import annotations

import html
import re
import time
import urllib.error
import urllib.parse
import urllib.robotparser
from datetime import date, timedelta

from engine.council import AGENT, Council, Meeting, Stopped, ask, slowly

PAUSE = 10.0        # What nearly every one of these sites asks for.
LONGEST = 120.0     # A site that asks for more than this, or takes longer to answer, waits for another day.
COUNCIL = re.compile(r"\b(?:city|town|village|township|borough|common|county|metro\w*|municipal) (?:council|commission|board|assembly|committee of the whole)\b|\bboard of (?:county )?(?:commissioners|supervisors|alder\w+|select\w*|trustees|mayor)\b|"
                     r"\bselect ?board\b|\bcommissioners'? court\b|^council(?: meetings?)?$|\bcounty commissioners\b|\bfiscal court\b|\bquorum court\b|^mayor (?:and|&) (?:board|council)\b", re.I)
PART = re.compile(r"committee|sub-?|retirement|housing|authority|agency|adjustment|appeals|health|zoning|planning|library|parks|advisory|youth|corporation|successor|finance|school|commission on|public works|safety|assessors|registrars|licens|aging|elections?|review|ethics|water|sewer", re.I)
EXTRA = frozenset("meeting meetings agenda agendas minutes material materials packet packets archive archives document documents video videos current and".split())
SORT = re.compile(r"\b(special|joint|emergency|work ?shop|work session|study session|budget|public hearing|retreat|organizational|executive session)\b", re.I)
REGULAR = re.compile(r"\bregular\b|\b(?:session|work ?shop) ?(?:and|&|/|,) ?(?!special|joint)(?:\w+ ){0,2}(?:meeting|mtg)\b", re.I)     # Work goes before many a council's meeting, on one agenda.
CANCELLED = re.compile(r"cancel\w*|postponed|no meeting|rescheduled", re.I)
HEAD = re.compile(r"<h2[^>]{0,300}>(.{0,600}?)</h2>", re.S | re.I)
ROW = re.compile(r'<tr[^>]{0,200}class="catAgendaRow"', re.I)
MOST = 3_000_000    # Letters of one page. The longest of the 120 we looked at has under a million.
FILE = re.compile(r'href="(?:https?://[^/"]+)?(/AgendaCenter/ViewFile/(Agenda|Minutes)/_(\d{8})-(\d+))[^"]*"', re.I)


def _get(address, most, wait=30):
    with ask(address, "text/html,*/*", wait) as answer:
        return slowly(answer, most, LONGEST).decode("utf-8", "replace")


def read(page: str, today: date, since: date, ahead: int = 60, pause: float | None = None) -> Council:
    """`page` is the site's /AgendaCenter. The site's own rules are read first, every time."""
    site = "https://" + (urllib.parse.urlsplit(page).hostname or "")
    try:
        rules = urllib.robotparser.RobotFileParser()
        try:
            rules.parse(_get(site + "/robots.txt", 200_000).splitlines())
        except urllib.error.HTTPError as error:
            if error.code in (401, 403, 429):
                raise Stopped(f"the site said {error.code}") from None
            rules.parse([])
        if not rules.can_fetch(AGENT, site + "/AgendaCenter"):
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
    found = meetings(text, site)
    if not found:
        raise Stopped("the page has no agendas on it, or its shape changed")
    first, last = since.isoformat(), (today + timedelta(ahead)).isoformat()
    return Council([], [m for m in found if first <= m.date <= last], [], 2, first)


def meetings(text: str, site: str) -> list[Meeting]:
    """Each row of the page, under the name of its board."""
    text = text[:MOST]
    heads = [(m.start(), _plain(m[1])) for m in HEAD.finditer(text)]
    found, at, passed, name = {}, 0, 0, ""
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
        body = _board(name)
        try:
            day = date(int(one[3][4:]), int(one[3][:2]), int(one[3][2:4])).isoformat() if one else ""
        except ValueError:
            day = ""
        if not day or not body:
            continue
        said = _plain(row)
        kind = None if REGULAR.search(said) else SORT.search(said)      # "Special and Regular Meeting" is the regular one, with more to it.
        found[one[4]] = Meeting(id=int(one[4]), body=body[:120], council=bool(COUNCIL.search(body) and not PART.search(body)), date=day, time="", room="",
                                note=("Cancelled. " if CANCELLED.search(said) else "") + (kind[1].lower() if kind else ""), agenda_out="agenda" in files,
                                url=site + (files.get("minutes") or one)[1], read="minutes" in files)
    return list(found.values())


def _board(name):
    """'Town Council Agendas & Minutes' is the Town Council."""
    words = name.split()
    while len(words) > 1 and (words[-1].strip("-–:,()/&").lower() in EXTRA or not re.search(r"\w", words[-1])):
        words.pop()
    return " ".join(words).strip(" -–:,(")


def _plain(markup):
    markup = markup[:20_000]
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", markup))).replace("▼", "").strip()


def rows(place, council: Council, today: date) -> list[dict]:
    """Which board, which day, and what is out. Nothing is copied from the files, so nobody's name comes along."""
    made, day = [], today.isoformat()
    for m in council.meetings:
        if m.date < day and (not m.council or m.note.startswith("Cancelled")):
            continue
        sort, off = m.note.removeprefix("Cancelled. "), m.note.startswith("Cancelled")
        out = "The agenda and the minutes are out." if m.agenda_out and m.read else "The minutes are out." if m.read else "The agenda is out."
        text = (f"A {sort} meeting. " if sort and not sort.endswith(("hearing", "session", "shop", "retreat")) else f"A {sort}. " if sort else "").replace("A emergency", "An emergency").replace("A organ", "An organ").replace("A exec", "An exec")
        made.append(dict(id=f"meeting-{m.id}", place=place.id, record="meetings", date=m.date, until="", title=m.body, text=text + ("The city says it won't take place as planned." if off else out),
                         status="cancelled" if off else "done" if m.date < day else "planned", url=m.url, doc="meetings", where=f"agenda {m.id}"))
    # A town can put out two agendas for one evening. They say the same here, so the newest one stands for both.
    once = {(r["date"], r["title"], r["text"]): r for r in sorted(made, key=lambda r: int(r["id"].removeprefix("meeting-")))}
    return [r for r in made if once[r["date"], r["title"], r["text"]] is r]
