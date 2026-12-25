"""What a council voted on. A vote is on a motion, and a motion isn't always to approve the item it stands under: it can put it off, change it, or move it on the agenda.
Clerks file "to table the ordinance" as "accept", so the motion's own words come first and the name of the action second. When neither can be read, nothing is claimed."""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date

# What an action did. The city's words for it are read as a whole: in "held, approved on first reading", it is the hearing that was held.
DID = re.compile(r"\b(?:approv(?:ed?|es)|adopt(?:ed|s)?|pass(?:ed|es)?|passage|enact(?:ed|s)?|grant(?:ed|s)?|authori[sz](?:ed?|es)|ratif(?:y|ied|ies)|accept(?:ed|s)?)\b", re.I)
ON_THE_ITEM = ("pass", "changed", "first", "second", "final", "confirm")        # The motion was to approve the item, so the item passed or failed.
ENDS = (*ON_THE_ITEM, "deny", "later", "never", "refer", "withdraw", "receive")     # What can be the last thing that happens to an item on a day.


@dataclass
class Motion:
    kind: str           # One of the keys of council.SAYS. "part" is one of several things under one title, "meeting" is about the meeting, "" is a motion we can't read.
    until: str = ""     # The day it was put off to.
    words: str = ""     # The motion as the clerk wrote it, for a quote.


def act(action: str) -> str:
    """Which of the things in council.SAYS this action is, or "" when we can't tell."""
    said = re.sub(r"[\s,:;.-]*\bfailed\W*$", "", " ".join(action.lower().split()))
    has = lambda pattern: re.search(pattern, said)
    did = DID.search(said)
    if said in ("", "motion", "the motion") and action:
        return "pass"
    if has(r"veto"):
        return "override" if has("overrid") else "sustain" if has("sustain") else ""
    if has(r"\b(?:den(?:y|ied)|disallow\w*|reject\w*|disapprov\w*|not (?:approv|pass|adopt)\w*)\b"):
        return "deny" if not has(r"\bnot (?:approv|pass|adopt)") else "pass"
    if has(r"\breconsider"):
        return "again"
    if has(r"^(?:motion to |move to |to )?(?:re-?)?(?:refer|commit)|recommit") or has(r"\breferred\b") and not did:
        return "refer"
    if has(r"\b(?:withdr[ae]w\w*|strike|struck|stricken|off calendar)\b"):
        return "withdraw"
    if has(r"^ordered published"):          # Denver. Of 102 bills it ordered published this autumn, 82 came back for final consideration, the others are the newest.
        return "first"
    if has(r"final consideration|first and (?:final|second)|second and final|(?:third|3rd|final) (?:reading|reader|passage)") and did and not has(r"(?:scheduled|set|moved?|over) (?:for|to) (?:the )?(?:final|third)"):
        return "final"
    if has(r"\b(?:first|1st) (?:reading|reader)|\bintroduc") and not has(r"introduced and (?:adopt|pass|approv)"):
        return "first" if did else "introduce" if has("introduc") else "first" if said in ("first reading", "1st reading") else ""
    if has(r"\b(?:second|2nd) (?:reading|reader)") and did and not has(r"waiv|dispens"):
        return "second"
    if has(r"adopt\w* the (?:following )?amendment|approved to amend|^(?:motion to |move to |that .{0,20}be |to )?(?:amend|substitut)") and not has(r"(?:and|as) (?:adopt|approv|pass)|substitute adopted|laid over"):
        return "change"
    if not did and has(r"\b(?:tabl(?:e|ed)|laid on the table|defer\w*|postpon\w*|continu\w*|la(?:id|y) over|carr(?:y|ied) over|set over|held|hold)\b"):
        return "never" if has("indefinite") else "later"
    if (did or has("substitute adopted")) and has(r"\b(?:as (?:\w+ )?(?:amended|substituted|modified|corrected)|with (?:\w+ )?(?:amendment|change|modification|condition|revision)|substitute|including a modification|as and amended)"):
        return "changed"
    if not did and has(r"\b(?:receiv\w*|filed?|placed? on file|acknowledg\w*)\b") and not has("paid"):
        return "receive"
    if has(r"\b(?:confirm|(?:re)?appoint)(?:ed)?\b"):
        return "confirm"
    return "pass" if did and not has(r"recommend\w* for") else ""


# The sentence that holds the motion

ENDS_AT = r"(?=\. |\.$|;|,? (?:which|said) motion| [Tt]h(?:e|is) motion|,? (?:carried|failed|prevailed|was followed)|,? (?:duly |properly )?seconded by|, second|[.:]? [Oo]n (?:a |call of the )?(?:roll|voice)|$)"
BY = r"(?:,? (?:duly |properly )?(?:and )?seconded by .{2,60}?)?"
FORMS = tuple(re.compile(p) for p in (       # how it is said: "to approve it", or "that it be approved"
    rf"\b[Mm]otion (?:was )?(?:originally )?(?:made |offered )?(?:by .{{2,60}}?)?{BY},? ?\b(to|that)\b (.+?){ENDS_AT}",
    rf"\b[Oo]n (?:a )?motion (?:of|by) .{{2,60}}?{BY},? ?(?:it was )?(?:.{{0,60}}? voted (to)|(that)) (.+?){ENDS_AT}",
    rf"\bmove[ds]\b(?:,? .{{2,40}}? seconded,?| (?:and|&) .{{2,60}}? seconded,?|{BY},?)? ?\b(to|that|for)\b (.+?){ENDS_AT}",
    rf"\bmade (?:a|the) motion (to) (.+?){ENDS_AT}",
    rf"\b[Ii] move (to|that) (.+?)(?=[\"”]|{ENDS_AT[3:]}",
    rf"\bmove[ds] (?:the |that the )?(?:Mayor and Aldermen|[Cc]ouncil|[Bb]oard)\b.{{0,12}}? (to) (.+?){ENDS_AT}"))
MADE = re.compile(r"\bthat was (?:originally )?made by .{2,60}?(?:,? seconded by .{2,60}?)?, (?=that|to)")
WAS = re.compile(r"^(?:By unanimous consent, )?(?:[Tt]h(?:is|e|ese)) (.{0,60}?) ?(?:was|were) (.+?)(?=\. |\.$|:|, and the| by the following|$)")
NO_WORDS = re.compile(r"^(?:the )?motion (?:was )?(?:carried|passed|prevailed|failed|adopted|approved)\b.{0,20}(?:\bvotes?\b|unanimous\w*|$)", re.I)      # Somebody moved something, and the clerk didn't write what.
BOILER = re.compile(r"^(?:amended )?(?:the |this )?motion(?:ed)? (?:was |is )?(?:hereby )?(?:carried|passed|prevailed|failed|adopted|approved)\b", re.I)


def _flat(words: str) -> str:
    """One line, in which a period ends a sentence and nothing else does."""
    text = re.sub(r"\s+", " ", words or "").strip()
    text = re.sub(r"\b(No|Nos|St|Mr|Ms|Mrs|Dr|Jr|Sr|Inc|Co|Corp|Ltd|vs|Ave|Rd|Blvd|Ald|ALD|Sec|Art|Ch|Ord|Res|Mt|Ft|a\.m|p\.m|A\.M|P\.M|[A-Z])\.(?= )", r"\1", text)
    return re.sub(r"(?<=[ :]\d)\.(?= [A-Z])", ")", text)


def clauses(words: str) -> list[str]:
    """Every motion in the clerk's words, in the order they stand there, each beginning with "to" or "that"."""
    text, found = MADE.sub("", _flat(words)), {}
    for form in FORMS:
        for m in form.finditer(text):
            how, what = next(g for g in m.groups() if g), m[m.lastindex].strip(" ,.:")
            begins, end = m.start(m.lastindex), m.end(m.lastindex)
            if what and not any(b < end and begins < e for b, e in found):
                found[begins, end] = f"{'that' if how == 'that' else 'to'} {what}"
    return [found[k] for k in sorted(found)]


# What the motion is about

THINGS = frozenset("ordinance ordinances resolution resolutions motion item items matter matters bill bills request requests appointment appointments reappointment contract agreement lease grant communication report recommendation "
                   "proclamation proclamations policy procedure plan permit license petition application refund description budget order action document file act legislation measure substitute proposal fund it".split())
SAYS_NOTHING = THINGS | frozenset("a an the this these said above following foregoing proposed attached entire whole one reading agenda council city county town special financial business job tax neighborhood development general discussion charter "
                                  "amended immediate adoption new same as presented printed submitted recommended written substituted corrected modified stated listed read unanimously hereby is are and so declared en bloc in block "
                                  "process two step now be for approval passage consideration communications amendment resolution-immediate motion-immediate one-reading policy-procedure errata of whole fbr cb res appt min irc no number".split())
TAIL = re.compile(r"(?:^|[ ,]+)(?:as (?:amended|substituted|modified|corrected|recommended|presented|discussed) (?:to|by|with|in|and)\b.*|contingent (?:up)?on .*|subject to .*|with (?:the )?(?:following )?(?:\w+ )?(?:conditions?|changes?|amendments?)\b.*|with .{3,40}'s? amendments?|"
                  r"on (?:the )?(?:consent (?:agenda|calendar)|(?:first|second|third|final)(?: and final)? reading)\b.*|(?:and|to) (?:be )?(?:sent|forwarded|returned|scheduled?)\b.*|and that all members .*|under suspension.*|"
                  r"and close the public hearing|effective .*|by the .*|in a (?:one|two)-step process)$", re.I)
APPROVES = re.compile(r"^(?:be |is |are |hereby |now )*(?:motion to |move to )?(?:approv|adopt|pass|accept|enact|ratif|authori[sz]|grant|confirm|advance and adopt)\w*(?:(?:,? and|,) (?:approv|adopt|pass|accept|enact|ratif|authori[sz]|grant|confirm)\w*)*", re.I)
LEADS = tuple((re.compile(rf"^(?:be |is |are |hereby |now )*(?:motion to |move to |make a )?(?:{p})\b", re.I), kind) for p, kind in (
    (r"re-?consider\w*", "again"), (r"overrid\w*|over-rid\w*", "override"), (r"sustain\w*", "sustain"),
    (r"(?:table|tabled|defer\w*|postpon\w*|continue[ds]?|continuing|lay (?:it )?over|laid over|lay on the table|laid on the table|carry over|carried over|hold(?: on docket\w*)?|held(?: on docket\w*)?|set over)", "later"),
    (r"(?:re-?)?refer\w*|(?:re-?)?commit(?:ted)?|send (?:it )?back|remand\w*|return (?:it|this|the \w+) to", "refer"),
    (r"den(?:y|ied)|reject\w*|disapprov\w*|disallow\w*|not (?:approve|adopt|pass)", "deny"), (r"withdraw\w*|withdrew", "withdraw"),
    (r"amend\w*|substitut\w*", "change"), (r"receiv\w*|place\w* on file|(?:accept|receive),? and file|file[ds]?|note and file", "receive"), (r"(?:re-?)?appoint\w*|nominat\w*|elect(?:ed)?", "confirm")))
MEETING = re.compile(r"^(?:be |is |are |hereby |now )*(?:motion to |move to )?(?:adjourn\w*|recess\w*|reconven\w*|conven\w*|return (?:at|to (?:open|regular|order|session))|go (?:in|out)|come out|enter|exit|clos\w+|open\w*|suspend\w*|waiv\w*|dispens\w*|excus\w*|"
                     r"extend\w* (?:the )?(?:meeting|time|debate|discussion)|call\w* (?:for )?(?:the )?(?:question|roll|previous)|limit\w* (?:debate|discussion)|roll ?call|"
                     r"(?:add|delet|remov|mov|tak|pull|reorder|rearrang|chang|amend|adopt|approv|accept|consider|hear|strik|bring)\w*\b (?!on |by |under |and place)(?:(?!\bon (?:the )?consent).){0,60}\b(?:agenda|order of business|out of order|minutes|consent (?:agenda|calendar|items?|report)|order of the day)\b(?! items? \d)|"
                     r"(?:the )?(?:approval of (?:the )?)?(?:agenda|minutes)\b|convert\w* .{0,30}executive)", re.I)
HEARD = re.compile(r"^(?:be )?(?:clos\w*|open\w*|hold\w*|having held) (?:on )?(?:the |a )?public hearing,? (?:and )?(?:to )?(?=\w)", re.I)
MONTHS = "January February March April May June July August September October November December".split()
DAY = re.compile(rf"\b(?:({'|'.join(MONTHS)}|{'|'.join(m[:3] for m in MONTHS)})[a-z]*\.? (\d{{1,2}})(?:st|nd|rd|th)?,? (\d{{4}})|(\d{{1,2}})/(\d{{1,2}})/(\d{{2,4}}))\b")
SMALL = frozenset("a an and are as at be by for from in into is it its of on or that the their this to with will was were shall would upon said any all such other which who whom has have had not no per via".split())


def _until(text: str, on: str) -> str:
    """The last day in these words, when it comes after the meeting."""
    days = []
    for m in DAY.finditer(text):
        month = [x[:3] for x in MONTHS].index(m[1][:3]) + 1 if m[1] else int(m[4])
        year = int(m[3] or m[6])
        try:
            days.append(date(year + 2000 if year < 100 else year, month, int(m[2] or m[5])).isoformat())
        except ValueError:
            continue
    return max((d for d in days if on < d), default="")


def _bag(text: str) -> set[str]:
    return {re.sub(r"(?:ments?|ing|ed|es|s|al|e)$", "", w) for w in re.findall(r"[a-z]{3,}|\d[\d,.-]*\d|\d", text.lower()) if w not in SMALL}


def _numbers(text: str) -> set[str]:
    return set(re.findall(r"\d+-\w+|\b\d{3,}\b", text))


def _in_list(number: str, text: str) -> bool:
    """Is agenda number 23 one of "items 22-24"? Is 7-A one of "Items 7-A, 7-B and 7-G"?"""
    number = number.strip(" .").upper()
    if not number or not re.search(r"\bitems?\b", text, re.I):
        return False
    if number.isdigit() and any(int(a) <= int(number) <= int(b) for a, b in re.findall(r"\b(\d{1,3}) ?(?:-|through|to|thru) ?(\d{1,3})\b", text)):
        return True
    return bool(re.search(rf"(?<![\w-])(?:\d+-)?{re.escape(number)}(?![\w-])", re.sub(r"[^:]*\b(?:EXCEPT|EXCEPTION|EXCLUDING)\b.*", "", text.upper())))


def about(what: str, title: str, file: str = "", number: str = "") -> str:
    """Is a motion about "all" of the item, about one "part" of it, or can't we tell ("")? `what` is the motion without its verb."""
    what = TAIL.sub("", re.sub(r"\([\w ]{1,8}\)", " ", what)).strip(" ,.:-")
    if not set(re.findall(r"[a-z][a-z'-]*|\d[\w.-]*", what.lower())) - SAYS_NOTHING:
        return "all"
    ours = _numbers(f"{title} {file}")
    if ours & _numbers(what) or _in_list(number, what):
        return "all"
    said, printed = _bag(TAIL.sub("", what)), _bag(title)
    if not said or not printed:
        return ""
    alike = len(said & printed) / min(len(said), len(printed))
    if re.search(r"\bappoint|\bnominat", what + " " + title, re.I) and re.search(r"\bappointments\b|appointment\(s\)|\b(?:two|three|four|five|six|several|\d+) (?:\w+ )?members\b|\bmembers and\b", title, re.I):
        return "part"
    return "all" if alike >= .6 and len(said & printed) >= 3 or said <= printed and (len(said) > 1 or " and " not in title.lower()) else ""


def size_of_change(verb: str, title: str) -> bool:
    """"Approve Amendment No. 2" is the item itself, when the item is an amendment to a contract."""
    return bool(re.match(r"\W*(?:\w+ ){0,3}amendment", title, re.I) and not re.search(r"\bto amend\b", verb, re.I))


def _one(clause: str, title: str, file: str, number: str, on: str) -> Motion:
    """One motion, from its own words."""
    how, _, what = clause.partition(" ")
    whom, verb = "", what
    if how == "that":       # "that this Resolution be ADOPTED" is "to adopt this resolution", the other way around.
        turned = re.match(r"^(.{0,160}?)\b(?:be|is|are)\b (?:now |hereby )?(.+)$|^(this \w+) ((?:approv|adopt|pass|confirm|refer|tabl|postpon|den)\w*ed\b.*)$", what)
        whom, verb = (turned[1] or turned[3] or "", turned[2] or turned[4]) if turned else ("", what)
        board = re.match(r"^(?:the )?(?:Board of [A-Z]\w+(?: [A-Z]\w+)?|(?:City |Town |County )?(?:Council|Commission|Board))(?:: ?1\) ?| (?=(?:approv|adopt|authori|accept|award|ratif|hold|having|grant|den|receiv|direct|declar)\w*))", what)
        if board:           # "that the Board of Commissioners approves the lease". A numbered list is the whole of what the staff asked for.
            whom, verb = "", what[board.end():]
            if ": " in board[0]:
                return Motion("pass", words=clause)
    if re.match("motion failed", verb, re.I):
        return Motion("pass", words=clause)
    verb = HEARD.sub("", verb)
    listed = _in_list(number, what)
    if re.search(r"\bconsent\b", what, re.I) and not listed and title and not re.search(r"\bconsent\b", title, re.I):
        return Motion("list", words=clause)
    if not listed and (MEETING.match(verb) or whom and re.search(r"\b(?:agenda|minutes|meeting|consent)\b", whom, re.I) and not re.search(r"\bitem\b", whom, re.I)):
        return Motion("meeting", words=clause)
    kind = next((kind for lead, kind in LEADS if lead.match(verb)), "")
    lead, says = APPROVES.match(verb), act(verb[:90])
    if not kind and says and (not lead or says not in ON_THE_ITEM):
        kind = says if says != "pass" else ""
    if kind and kind not in ON_THE_ITEM:
        if kind == "later" and re.search("indefinite", verb, re.I):
            kind = "never"
        if kind == "change" and lead and size_of_change(verb, title):
            return Motion("pass", words=clause)
        if kind == "change" and re.search(r"\b(?:and|as) (?:adopt|approv|pass)", verb, re.I):
            return Motion("", words=clause)
        if kind in ("withdraw", "deny") and re.search(r"\bitems? \d", what) and not listed:
            return Motion("", words=clause)
        return Motion(kind, _until(clause, on) if kind == "later" else "", clause)
    if kind == "confirm":
        size = about(verb, title, file, number)
        return Motion("part" if size == "part" else "confirm" if size == "all" or re.search(r"\bappoint|\bnominat", title, re.I) else "", words=clause)
    if not lead and kind not in ON_THE_ITEM:
        return Motion("", words=clause)
    size = about(whom or (verb[lead.end():] if lead else ""), title, file, number)
    if re.search(r"\b(?:except|excluding|only|paragraph|section \d|portion|part of)\b", verb, re.I) and size == "all":
        size = "" if _bag(verb) - _bag(title) else size
    return Motion({"all": kind or (says if says in ON_THE_ITEM else "pass"), "part": "part"}.get(size, ""), words=clause)


def read(name: str, words: str, title: str, on: str, file: str = "", number: str = "") -> Motion:
    """What the vote was on. `name` is what the clerk filed it under, `words` what the clerk wrote, `on` the day of the meeting."""
    text = _flat(words)
    named, same = act(name), re.sub(r"\W", "", text).lower() == re.sub(r"\W", "", name).lower()
    found = [_one(c, title, file, number, on) for c in clauses(text)]
    if not found:
        was = WAS.match(text)
        did = "" if not was or BOILER.match(text) or re.search(r"\bby (?:the )?.{0,90}\b(?:committee|commission)", was[2], re.I) else act(was[2])
        if NO_WORDS.match(text) and re.fullmatch(r"\W*(?:to )?(?:approve|accept|adopt|pass|authorize)d?\W*", name, re.I):
            return Motion("", words=name)
        if did and did != named and did not in ON_THE_ITEM:
            return Motion(did if named in ("", "pass") else "", words=text)
        if MEETING.match(HEARD.sub("", name)):
            return Motion("meeting", words=name)
        return Motion(named, _until(text, on) if named == "later" else "", "" if same else name)
    if any(m.kind == "list" for m in found):         # Passed with everything else on the consent agenda, and the item isn't that agenda.
        found = [m if m.kind != "list" else Motion(named if named in ON_THE_ITEM else "", words=m.words) for m in found]
    one = found[-1]         # The vote that was written down comes after the last motion. The ones before it were settled by voice.
    if named == "change" and (one.kind in ("", *ON_THE_ITEM)) and (len(found) > 1 or re.search(r"\bamendment\b", one.words, re.I)):       # "Offered a substitute, and moved that it be adopted."
        return Motion("change", words=one.words)
    if one.kind == "pass" and named in ON_THE_ITEM:       # The name says more: on which reading, or with changes.
        return Motion(named, words=one.words)
    if one.kind == "pass" and named == "deny":            # Filed as denied, because the motion to pass it failed.
        return one
    settled = ("", "pass", one.kind, *(ON_THE_ITEM if one.kind in ON_THE_ITEM else ()))
    if named not in settled and not (named == "later" and one.kind == "never") and one.kind != "meeting":       # The words and the name say two things.
        return Motion("", words=one.words if one.kind in ("", *ON_THE_ITEM) else name)
    return one


def strange(words: str) -> bool:
    """Somebody moved something here, in a way of writing it that we can't take apart."""
    text = _flat(words)
    return bool(re.search(r"\b(?:[Mm]oved|[Mm]otion (?:by|of|was made|made))\b", text)) and not clauses(words)


def first_reading(title: str) -> bool:
    """The agenda itself says that this vote isn't the last one."""
    return bool(re.search(r"\b(?:first|1st) reading\b", title, re.I) and not re.search(r"\b(?:second|2nd|third|3rd|final) (?:and final )?reading\b|first and final", title, re.I))
