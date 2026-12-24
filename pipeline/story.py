"""Slides for a page's story, read from story.md beside page.md.

A slide is a headline, one thing to look at, and a few words. It can use only the figures and charts of its
own page, so a story can never say a number that the page does not. The words follow the same rules as the page.

    Source: Washington State budget records, December 2026     once, before the first slide

    ## The leftover money is almost gone.                      a question is set light, an answer heavy
    [level: days_left from days_peak]                          what to look at, one of SHOWS
    Label: days of bills left                                  words that finish the big number, or say what a chart shows
    Before: {days_peak} days in June 2022                      the level it fell from
    Ask: How many days of spending would be left?              the reader guesses first. For [level ... from] and [dollar]
    Two sentences at most.
"""

from __future__ import annotations

import re
from pathlib import Path

# What a slide can show, and what goes inside the brackets.
SHOWS = {
    "cover": "chart",      # the first slide: a chart as a silhouette under the question
    "level": "figure",     # an amount as the height of the slide. "from" is the level it fell from
    "short": "figure",     # an amount missing, hanging below zero. "of" sets the scale
    "columns": "chart",    # one amount for each year
    "bars": "chart",       # a few amounts side by side
    "dollar": "",          # one dollar cut into cents, with a "- {figure}: words" line for each part
    "choices": "",         # two to four "- Name: words" lines
    "answer": "",          # the last slide
}
ROWS = {"dollar", "choices"}
SHOW = re.compile(r"\[(\w+)(?:: (\w+)(?: (from|of) (\w+))?)?\]")


def read_story(path: Path, figures: dict, charts: dict, fail) -> dict:
    """Return {"source", "slides"}. `fail(line, reason)` stops the build and names the line."""
    source, slides, prose = "", [], []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("## "):
            slides.append({"head": line[3:].strip()})
            prose.append((number, slides[-1]["head"]))
            continue
        if not slides:
            if source or not line.startswith("Source: "):
                fail(number, "Start with one Source: line, then ## and the first headline.")
            source = line[8:].strip()
            prose.append((number, source))
            continue
        slide = slides[-1]
        if line.startswith("["):
            found = SHOW.fullmatch(line)
            if not found or found[1] not in SHOWS or "show" in slide:
                fail(number, "Give each slide one thing to show. Choose from " + ", ".join(SHOWS) + ".")
            show, name, link, other = found.groups()
            known = {"chart": charts, "figure": figures}.get(SHOWS[show], {})
            if bool(SHOWS[show]) != bool(name) or (name and name not in known):
                fail(number, f"After {show} name a {SHOWS[show] or 'nothing'} of this page.")
            if link != {"level": "from", "short": "of"}.get(show) and (link or show == "short"):
                fail(number, "Write [level: now from before] or [short: amount of scale].")
            if other and (other not in figures or figures[other].unit != figures[name].unit):
                fail(number, f"Use another figure of this page in the same unit in place of {other}.")
            slide |= {"show": show, **({SHOWS[show]: name} if name else {}), **({link: other} if link else {})}
        elif line.startswith("- ") and slide.get("show") in ROWS:
            name, _, words = line[2:].partition(": ")
            if not words:
                fail(number, "Write each row as - Name: words.")
            row = {"name": name, "words": words}
            if slide["show"] == "dollar":
                key = re.fullmatch(r"\{(\w+)\}", name)
                if name != "rest" and (not key or key[1] not in figures or figures[key[1]].unit != "percent"):
                    fail(number, "Start each part of the dollar with a {percent figure}, or with rest for what is left.")
                row = {"words": words, **({"figure": key[1]} if key else {})}
            slide.setdefault("rows", []).append(row)
            prose += [(number, name), (number, words)]
        elif line.startswith(("Label: ", "Before: ", "Ask: ", "Blue: ")):
            field, words = line.split(": ", 1)
            slide[field.lower()] = words
            if field != "Blue":
                prose.append((number, words))
        elif line.startswith(("#", "- ", "[")):
            fail(number, "Check this line. Rows go under [dollar] or [choices].")
        else:
            slide["text"] = " ".join(filter(None, (slide.get("text"), line)))
            prose.append((number, line))
    shows = [slide.get("show") for slide in slides]
    if None in shows:
        fail(1, f"Say what to look at on slide {shows.index(None) + 1}, such as [answer].")
    if len(slides) < 4 or shows[0] != "cover" or shows[-1] != "answer" or {"cover", "answer"} & set(shows[1:-1]):
        fail(1, "A story opens with [cover: chart], ends with [answer], and has at least two slides between.")
    for slide in slides:
        if slide["show"] in {"cover", "level", "short", "columns", "bars"} and "label" not in slide:
            fail(1, f"Give {slide['head']!r} a Label: line. A picture of the slide has to make sense by itself.")
        if ("from" in slide) != ("before" in slide):
            fail(1, f"Give {slide['head']!r} both [level: now from before] and a Before: line.")
        if "ask" in slide and slide["show"] != "dollar" and "from" not in slide:
            fail(1, f"{slide['head']!r} has nothing to guess. Ask: works on [level: now from before] and [dollar].")
        if "ask" in slide and slide["show"] == "dollar" and "figure" not in slide["rows"][0]:
            fail(1, "When the reader guesses, put the largest part of the dollar first and the rest last.")
        if slide["show"] in ROWS and not 2 <= len(slide.get("rows", ())) <= 5:
            fail(1, f"Give {slide['head']!r} two to five rows.")
        if slide["show"] == "dollar":
            cents = sum(figures[r["figure"]].value for r in slide["rows"] if "figure" in r)
            rest = [r for r in slide["rows"] if "figure" not in r]
            if len(rest) != 1 or not 0 < cents < 100:
                fail(1, "The parts of a dollar need one line for the rest, and must leave something for it.")
            sizes = [figures[r["figure"]].value for r in slide["rows"] if "figure" in r]
            if "figure" in slide["rows"][-1] or sizes != sorted(sizes, reverse=True):
                fail(1, "List the parts of a dollar from the largest to the smallest, with the rest last.")
        if "blue" in slide:
            labels = [p.label for s in charts[slide["chart"]].series for p in s.points] if "chart" in slide else []
            ends = [slide["blue"]] if slide["blue"] in labels else slide["blue"].split(" to ")
            if not set(ends) <= set(labels) or len(ends) > 2:
                fail(1, f"Blue: {slide['blue']} is not a label on that chart.")
            slide["blue"] = labels[labels.index(ends[0]):labels.index(ends[-1]) + 1]
    return {"source": source, "slides": slides}, prose
