"""Reads one council from Legistar's public service. Every Legistar city is on the same service, so there is one line for all of them: one question at a time, and a wait."""
from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse
from datetime import date, timedelta

from engine import motion, notes
from engine.council import FINAL, Council, Item, Meeting, Member, Stopped, ask as open_, district, in_office, person, slowly

PAUSE = 1.0
MOST = 1500         # Questions for one city in one day. A council that needs more has changed into something else.
LONGEST = 120.0     # Seconds for one answer.
ENOUGH = 3          # Cities refused one after another. Then it is us, and we ask nothing more that day.
# The service also gives out draft votes and hidden agendas. The city's own page doesn't show those, so neither do we.
OUT = re.compile(r"^\s*(?:final|approved|revised|published|amended|adopted)", re.I)
SEATED = "Primary Legislative Body"
COUNCIL = re.compile(r"\b(?:city|town|village|common|county|metro\w*|borough|municipal) (?:council|commission|board|assembly)\b|\bboard of (?:county )?(?:commissioners|supervisors|alder\w+|select\w*)\b|"
                     r"\bcommissioners'? court\b|^council(?: meeting)?$|\bboard of mayor\b|\bcounty commissioners\b|^(?:regular |special )?(?:council|commission) meeting", re.I)
NOT_COUNCIL = re.compile(r"committee|sub-?|retirement|housing|authority|agency|adjustment|appeals|health|zoning|planning|library|parks|advisory|youth|corporation|successor|finance|sustainab|climate|\btest\b|commission (?:on|for)|task force|study group", re.I)
KIND_OF_MEETING = re.compile(r"\b(?:special|regular|joint|emergency|business|executive|closed|study|work|working|budget|organizational|annual|called|public|notice|meetings?|sessions?|workshops?|hearings?|agenda|of|the|and|n|a)\b|[^a-z ]", re.I)
NEEDS = {"events": ("EventId", "EventBodyId", "EventDate", "EventAgendaStatusName", "EventMinutesStatusName", "EventInSiteURL", "EventAgendaFile"),
         "eventitems": ("EventItemId", "EventItemTitle", "EventItemActionName", "EventItemPassedFlagName", "EventItemMatterId", "EventItemLastModifiedUtc", "EventItemActionText", "EventItemMinutesSequence", "EventItemAgendaSequence"),
         "histories": ("MatterHistoryActionDate", "MatterHistoryActionName", "MatterHistoryActionBodyId", "MatterHistoryPassedFlagName"),
         "votes": ("VotePersonId", "VotePersonName", "VoteValueName"),
         "officerecords": ("OfficeRecordPersonId", "OfficeRecordFullName", "OfficeRecordTitle", "OfficeRecordStartDate", "OfficeRecordEndDate"),
         "bodies": ("BodyId", "BodyName", "BodyTypeName", "BodyActiveFlag")}
# Never asked for: addresses, phones and email. The service has them, and some are people's homes.
MEMBER = "OfficeRecordPersonId,OfficeRecordFullName,OfficeRecordFirstName,OfficeRecordLastName,OfficeRecordTitle,OfficeRecordMemberType,OfficeRecordStartDate,OfficeRecordEndDate,OfficeRecordBodyId,OfficeRecordExtraText"


class Service:
    line, last, refused = threading.Lock(), 0.0, set()

    def __init__(self, client: str, pause: float = PAUSE):
        if not re.fullmatch(r"[a-z0-9-]{2,60}", client):
            raise Stopped(f"{client[:60]!r} isn't a client name")
        self.client, self.pause, self.asked = client, pause, 0

    def get(self, path: str, **query) -> list[dict]:
        address = f"https://webapi.legistar.com/v1/{self.client}/{path}"
        named = {("$" + k if k in ("filter", "top", "skip", "orderby", "select") else k): v for k, v in query.items()}
        if named:
            address += "?" + urllib.parse.urlencode(named, quote_via=urllib.parse.quote, safe="$,'")
        for wait in (10, 60, None):
            with Service.line:
                if len(Service.refused) >= ENOUGH:
                    raise Stopped("the service refused several cities in a row, so we asked nothing more today")
                if self.asked >= MOST:
                    raise Stopped(f"it needed more than {MOST:,} questions")
                time.sleep(max(0.0, Service.last + self.pause - time.monotonic()))
                self.asked += 1
                try:
                    with open_(address, "application/json", 60) as answer:
                        rows = json.loads(slowly(answer, 80_000_000, LONGEST))
                    Service.refused.clear()
                    break
                except urllib.error.HTTPError as error:
                    if error.code in (401, 403, 429):
                        Service.refused.add(self.client)
                    if error.code in (401, 403, 404, 429) or wait is None:
                        raise Stopped(f"the service said {error.code}") from None
                except (OSError, ValueError) as error:
                    if wait is None:
                        raise Stopped(f"the service didn't answer ({type(error).__name__})") from None
                finally:
                    Service.last = time.monotonic()
            time.sleep(wait)
        kind = path.rsplit("/", 1)[-1]
        if not isinstance(rows, list) or any(not isinstance(r, dict) or any(k not in r for k in NEEDS.get(kind, ())) for r in rows[:50]):
            raise Stopped(f"the shape of {kind} changed")
        return rows


    def agenda(self, address: str) -> bool | None:
        """Does the city's own page of a meeting have its agenda? None when the page doesn't say."""
        if not re.match(rf"https://{re.escape(self.client)}\.legistar\d?\.com/", address, re.I):
            return None
        with Service.line:
            if self.asked >= MOST:
                return None
            time.sleep(max(0.0, Service.last + self.pause - time.monotonic()))
            self.asked += 1
            try:
                with open_(address, "text/html", 60) as answer:
                    page = slowly(answer, 5_000_000, LONGEST).decode("utf-8", "replace")
            except (OSError, ValueError, Stopped):
                return None
            finally:
                Service.last = time.monotonic()
        link = re.search(r'<a [^>]{0,300}id="[^"]{0,80}hypAgenda"[^>]{0,400}>(.{0,200}?)</a>', page, re.S)
        return None if not link else not re.search(r">\s*not(?:&nbsp;| )available", link[1], re.I)


def bodies(service: Service) -> list[dict]:
    """The council itself, the one with members first. Some cities file its special meetings under other names."""
    rows = [b for b in service.get("bodies") if b["BodyActiveFlag"]]
    seated = [b for b in rows if b["BodyTypeName"] == SEATED and not NOT_COUNCIL.search(b["BodyName"] or "")]
    named = [b for b in rows if b not in seated and COUNCIL.search(b["BodyName"] or "") and not NOT_COUNCIL.search(b["BodyName"])]
    core = lambda b: " ".join(KIND_OF_MEETING.sub(" ", b["BodyName"].lower()).split())
    first = sorted(seated or named, key=lambda b: (b["BodyId"] != 138, len(b["BodyName"])))[:1]      # 138 is the council every new customer starts with.
    return first + [b for b in seated + named if b not in first and (core(b) in core(first[0]) or core(first[0]) in core(b))] if first else []


def read(client: str, body_ids: list[int], today: date, since: date, fresh, ahead: int = 60, pause: float = PAUSE, only: set[int] | None = None, seats: bool = False, people: set[int] | None = None, sure: set[int] = frozenset()) -> Council:
    """`fresh(meeting id, day of its last change)` says whether we hold that meeting as it is now, so its votes aren't asked for again.
    `only` asks for these items alone, and `seats` for the members alone. With `people`, who we already know votes there, see _votes()."""
    ask = Service(client, pause)
    where = " or ".join(f"EventBodyId eq {b}" for b in body_ids)
    listed = ask.get("officerecords", filter=f"({' or '.join(f'OfficeRecordBodyId eq {b}' for b in body_ids)}) and OfficeRecordEndDate ge datetime'{since - timedelta(400)}'", select=MEMBER, top=1000)
    members = [m for r in listed if (m := _member(r, body_ids[0]))]
    if seats:
        return Council(members, [], [], ask.asked)
    before = ask.get("events", filter=f"({where}) and EventDate ge datetime'{since}' and EventDate lt datetime'{today + timedelta(1)}'", orderby="EventDate desc", top=1000)
    after = ask.get("events", filter=f"EventDate gt datetime'{today}' and EventDate le datetime'{today + timedelta(ahead)}'", orderby="EventDate", top=1000)
    meetings, items, wanted, motions, strange = [], [], [], 0, 0
    for row in {r["EventId"]: r for r in before + after}.values():
        meeting = _meeting(row, row["EventBodyId"] in body_ids)
        if not meeting:
            continue
        meetings.append(meeting)
        if meeting.agenda_out and not row["EventAgendaFile"] and date.fromisoformat(meeting.date) >= today:       # "Final" in the service, and often "Not available" on the city's own page.
            meeting.agenda_out = ask.agenda(meeting.url)
        past = date.fromisoformat(meeting.date) <= today and OUT.match(row["EventMinutesStatusName"] or "")
        coming = date.fromisoformat(meeting.date) >= today and not past and meeting.agenda_out
        if not meeting.council or not (past or coming):
            continue
        found = ask.get(f"events/{meeting.id}/eventitems", AgendaNote=0, MinutesNote=int(bool(past)))         # The clerk's notes come with the same question, once the minutes are final.
        written = _written(found, members, meeting.date)
        changed = max([r["EventItemLastModifiedUtc"] or "" for r in found] + [row.get("EventLastModifiedUtc") or ""])[:10]
        meeting.read = bool(past)
        if past:
            motions += sum(bool(r["EventItemPassedFlagName"]) for r in found)
            strange += sum(motion.strange(r["EventItemActionText"] or "") for r in found if r["EventItemPassedFlagName"])
        if past and fresh(meeting.id, changed):
            meeting.held = True
            continue
        for r in found:         # All of them, because what became of an item stands on another line.
            item = _item(client, meeting, r)
            item.written = written.get(item.id, ())
            if past and r["EventItemPassedFlagName"] and (not only or r["EventItemId"] in only):
                wanted.append(item)
            items.append(item)
    by_member = _votes(ask, wanted, None if people is None else people | {m.id for m in members if (m.until or "9999") >= since.isoformat()}, sure)
    return Council(members=members, meetings=meetings, items=items, asked=ask.asked, since=since.isoformat(), motions=(motions, strange), by_member=by_member)


def _written(rows: list[dict], members: list[Member], day: str) -> dict[int, tuple[notes.Vote, ...]]:
    """item -> the votes in its clerk's note. The note itself is taken out of the answer here, and nothing keeps it."""
    there = in_office(members, day)
    former = [m for m in members if m.id not in there and m.start <= day]
    return {r["EventItemId"]: votes for r in rows if (votes := notes.read(r.pop("EventItemMinutesNote", None), there.values(), former, r["EventItemActionName"] or ""))}


def _vote(v) -> tuple[int, str, str]:
    return v["VotePersonId"], person(_words(v["VotePersonName"])), v["VoteValueName"] or ""


def ask_each(ask: Service, items: list[Item]) -> dict[int, list]:
    """Who voted how on each of these, one question for each. Returns the votes on a list, by meeting: for an item that passed on one, the service gives the votes on the list, under the list's own number."""
    lists = {}
    for item in items:
        rows = ask.get(f"eventitems/{item.id}/votes")
        item.votes, item.on_list = [_vote(v) for v in rows], bool(rows) and rows[0].get("VoteEventItemId") not in (None, item.id)
        if item.consent and item.on_list:
            lists[item.meeting] = item.votes
    return lists


def _votes(ask: Service, items: list[Item], people: set[int] | None, sure: set[int]) -> set[int]:
    """Fills in who voted how, and returns the items that weren't asked for by themselves. One question gives all the votes of one member, so nine questions can stand for three hundred.
    A member we don't know would be missed that way. So the ones in `sure`, one item of each meeting and one that passed on its list are asked for by themselves, and whoever is on those is asked for, too."""
    first, met = [], set()
    for item in items:
        if item.id in sure or not {(item.meeting, False), (item.meeting, item.consent)} <= met:
            first.append(item)
            met |= {(item.meeting, False), (item.meeting, item.consent)}
    alone = {item.id for item in first}
    rest = {item.id: item for item in items if item.id not in alone}
    if people is None or not rest:
        ask_each(ask, items)
        return set()
    lists = ask_each(ask, first)
    people = people | {id for item in first for id, _, _ in item.votes}
    if len(rest) <= 2 * len(people):            # An answer about one member is long, and takes about two seconds.
        ask_each(ask, list(rest.values()))
        return set()
    held = {id: [] for id in rest}
    for member in sorted(people):
        for v in ask.get(f"persons/{member}/votes"):
            if v.get("VoteEventItemId") in held:
                held[v["VoteEventItemId"]].append(v)
    for id, item in rest.items():               # The votes on the list only when no member has one under the item's own number. An item pulled off the list keeps its mark, and has votes of its own.
        item.votes, item.on_list = [_vote(v) for v in sorted(held[id], key=lambda v: v.get("VoteSort") or 0)], False
        if not item.votes and item.consent and item.meeting in lists:
            item.votes, item.on_list = lists[item.meeting], True
    return set(rest)


def final_day(client: str, matter: str, body_ids: list[int], today: date, pause: float = PAUSE, title: str = "", file: str = "") -> str:
    """The last day this council finally passed a matter, from the matter's own history on the service. The same rule as council.finished(). A motion there says "that Council Bill 26-1589 do pass", so it takes the file's number to know that it is about this one."""
    if not re.fullmatch(r"\d+", matter):
        return ""
    rows = Service(client, pause).get(f"matters/{matter}/histories")
    return max((day for r in rows if (day := _day(r["MatterHistoryActionDate"])) and day <= today.isoformat() and r["MatterHistoryActionBodyId"] in body_ids
                and str(r["MatterHistoryPassedFlagName"] or "").lower().startswith("pass")
                and motion.read(_words(r["MatterHistoryActionName"]), r.get("MatterHistoryActionText") or "", title, day, file).kind in FINAL), default="")


def _words(text) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def _day(text) -> str:
    return (text or "")[:10]


def _member(r, council: int | None = None) -> Member | None:
    first, last, whole = (_words(r[k]) for k in ("OfficeRecordFirstName", "OfficeRecordLastName", "OfficeRecordFullName"))
    if not whole or not r["OfficeRecordStartDate"]:
        return None
    held = re.match(r"(?:(?:vice|deputy) )?mayor\b(?: pro ?-?tem(?:pore)?)?|(?:council |vice )?president\b|(?:vice[ -])?chair\w*\b", whole, re.I)      # "Vice Mayor Avila-Vazquez"
    title = held[0].capitalize() if held else _words(r["OfficeRecordTitle"]) or _words(r["OfficeRecordMemberType"])
    return Member(id=r["OfficeRecordPersonId"], name=person(f"{first} {last}" if first and last else whole), printed=whole, seat=title,
                  start=_day(r["OfficeRecordStartDate"]), until=_day(r["OfficeRecordEndDate"]), where=district(r.get("OfficeRecordExtraText") or ""), own=r.get("OfficeRecordBodyId") in (None, council))


def _meeting(r, council) -> Meeting | None:
    if not r["EventInSiteURL"] or not str(r["EventInSiteURL"]).startswith("https://"):
        return None
    if re.match(r"\s*hidden", r["EventAgendaStatusName"] or "", re.I):
        return None
    return Meeting(id=r["EventId"], body=_words(r["EventBodyName"]), council=council, date=_day(r["EventDate"]), time=_words(r.get("EventTime")), room=_words(r.get("EventLocation")),
                   note=_words(f"{r.get('EventComment') or ''} {r['EventAgendaStatusName'] if re.search('cancel', r['EventAgendaStatusName'] or '', re.I) else ''}"), agenda_out=bool(OUT.match(r["EventAgendaStatusName"] or "")), url=r["EventInSiteURL"])


def _item(client, meeting, r) -> Item:
    link = f"https://{client}.legistar.com/gateway.aspx?m=l&id=/matter.aspx?key={r['EventItemMatterId']}" if r["EventItemMatterId"] else meeting.url
    return Item(id=r["EventItemId"], meeting=meeting.id, date=meeting.date, title=re.sub("[\x0b\x0c]", "\n", r["EventItemTitle"] or r.get("EventItemMatterName") or ""), kind=_words(r.get("EventItemMatterType")),
                action=_words(r["EventItemActionName"]), flag=_words(r["EventItemPassedFlagName"]).lower(), consent=bool(r.get("EventItemConsent")), file=_words(r.get("EventItemMatterFile")),
                tally=_words(r.get("EventItemTally")), url=link, matter=bool(r["EventItemMatterId"]),
                words=r["EventItemActionText"] or "", order=int(r["EventItemMinutesSequence"] or r["EventItemAgendaSequence"] or 0), number=_words(r.get("EventItemAgendaNumber")), name=_words(r.get("EventItemMatterName")))
