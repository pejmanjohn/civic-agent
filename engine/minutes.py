"""How many votes do the minutes print? The publisher's feed can lack the same vote that we lack, so asking the feed again doesn't show it. The minutes do.

A block is one vote as minutes print it: from who moved it to how it went. The count is a program's, so a difference is a question and never a verdict."""
from __future__ import annotations

import re
from typing import NamedTuple

from engine import compare, entries

BEGINS = re.compile(r"\bmotion\s*(?::|by\b|to\b|for\b|that\b|was made)|\bmoved\b|\bon (?:a |the )?motion\b", re.I)
WENT = r"(?:carried|carries|passed|passes|failed|fails|prevailed|defeated|approved|adopted)"
ENDED = re.compile(rf"(?P<tally>\b(?:vote[sd]?|roll call|{WENT})\b[^.\n]{{0,60}}?(?<![\d./-])(?P<yes>\d{{1,2}}) ?(?:-|–|to) ?(?P<no>\d{{1,2}})(?![\d/]|[-–]\d))"
                   rf"|^[^\w\n]{{0,40}}(?:ayes?|yeas?|yes|in favor)\b[ \t]{{0,20}}(?:[:(–-]|\d)|\bby the following (?:roll call )?vote\b|\b(?:motion|vote|question|resolution|ordinance|amendment)\b[^.\n]{{0,50}}\b{WENT}\b|\b{WENT} unanimously\b|\bunanimous (?:vote|consent)\b", re.I | re.M)
LONGEST = 60_000          # Letters of one page. No minutes print more.
APART = 1500          # Letters. The names of a large council stand between a motion and its count.
CLAIM = re.compile(rf"\b(?:voted|took|held|decided)\b[^.]{{0,25}}?\b(\d{{1,3}}|{'|'.join(entries.ONES[1:])}) (?:times?|votes?|roll calls?|things?)\b|\bvoted (once|twice)\b|^(\d{{1,3}}) (?:votes|roll calls)\b", re.I)
EVERY = re.compile(r"\b(?:every|all(?: the)?|each) (?:[a-z]+[ -]){0,2}(?:votes?|roll calls?|decisions?)\b(?! (?:where|that|with|which|when|in which))", re.I)


class Block(NamedTuple):
    page: int
    says: str          # what was moved, as the minutes say it
    tally: str         # "7 to 5", or "" when no count is printed


class Miss(NamedTuple):
    doc: str
    day: str
    ours: int
    blocks: tuple


def blocks(pages) -> list[Block]:
    """Every vote of one meeting. Marks of one vote, such as its count and then its names, are one block until the next motion begins."""
    found, last, open_ = [], None, ""
    for n, text in enumerate(pages, 1):
        text = text[:LONGEST]
        marks = sorted([(m.start(), m.end(), "begins", m) for m in BEGINS.finditer(text)] + [(m.start(), m.end(), "ended", m) for m in ENDED.finditer(text)], key=lambda m: m[:2])
        for start, end, what, m in marks:
            if what == "begins":
                if not open_ or not re.match(r"mo(?:tion|ved) by", m[0], re.I):          # Who moved it stands under what was moved.
                    open_ = " ".join(re.split(r"\n\s*\n|\bmotion by\b|\bseconded\b|\broll call\b", text[start:start + 400], maxsplit=1, flags=re.I)[0].split())[:140]
                last = None if last is None or last[0] != n or start > last[1] else last
                continue
            tally = f"{int(m['yes'])} to {int(m['no'])}" if m["tally"] else ""
            if last and (last[0] == n and start - last[1] < APART or last[0] == n - 1) and not (tally and found[-1].tally and tally != found[-1].tally):
                last = n, max(end, last[1]) if last[0] == n else end
                if tally and not found[-1].tally:
                    found[-1] = found[-1]._replace(tally=tally)
                continue
            found.append(Block(n, open_ or " ".join(text[max(0, start - 100):start].split()), tally))
            last, open_ = (n, end), ""
    return found


def day(pages) -> str:
    """The day of the meeting, when the top of the first page is minutes and gives one."""
    top = "\n".join((pages[0] if pages else "").splitlines()[:20])
    days = compare.dates_in(top)
    return min(days) if re.search(r"\bminutes\b", top, re.I) and len(days) == 1 else ""


def _said(entry) -> int | None:
    """"The council voted 10 times." """
    m = CLAIM.search(entry["text"])
    if not m:
        return None
    word = (m[1] or m[2] or m[3]).lower()
    return {"once": 1, "twice": 2}.get(word) or (int(word) if word.isdigit() else entries.ONES.index(word))


def compared(s, pages_of) -> list[Miss]:
    """Each meeting whose minutes are in the proof, where the record's own count is another one. `pages_of` gives the pages of a document, or nothing."""
    found = []
    every = EVERY.search(f"{s.meta.get('covers') or ''} {s.meta.get('title') or ''}")
    for doc in s.proof.get("documents") or []:
        id = str(doc.get("id")) if isinstance(doc, dict) else ""
        pages = pages_of(id) if id else ()
        when = day(pages) if pages else ""
        if not when:
            continue
        here = blocks(pages)
        said = [n for e in s.entries if e["date"] == when and (n := _said(e)) is not None]
        votes = [e for e in s.entries if e["date"] == when and e["doc"] == id and entries.vote(e["text"])]
        ours = said[0] if len(said) == 1 else len(votes) if every and votes and not said else None
        if here and ours is not None and ours != len(here):
            found.append(Miss(id, when, ours, tuple(here)))
    return found


def not_ours(s, miss: Miss) -> list[Block]:
    """The blocks whose count no vote of that day in the record has, or all of them when the record lists none."""
    left = [f"{v.yes} to {v.no}" for e in s.entries if e["date"] == miss.day and (v := entries.vote(e["text"]))]
    out = []
    for b in miss.blocks:
        if b.tally in left:
            left.remove(b.tally)
        else:
            out.append(b)
    return out
