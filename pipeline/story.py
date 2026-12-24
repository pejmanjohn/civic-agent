"""Slides for a page's story, read from story.md beside page.md.

A slide is a headline, one thing to look at, and a few words. It can use only the figures and charts of its
own page, so a story can never say a number that the page does not. The words follow the same rules as the page.
How to write one, with an example of each kind, is in docs/public-money/stories.md.
"""

from __future__ import annotations

import re
from pathlib import Path

# What a slide can show, and what the name in the brackets is.
SHOWS = {
    "cover": "chart",      # the first slide: a chart under the question
    "level": "figure",     # an amount as the height of the slide
    "columns": "chart",    # one amount for each year
    "gap": "chart",        # what came in beside what went out, in two to four years
    "steps": "",           # how one amount becomes another: "- {figure}: words", "- less {figure}: words", ...
    "bars": "chart",       # a few amounts side by side, against one of them
    "dollar": "",          # one dollar cut into cents: "- {percent figure}: words", and "- rest: words"
    "count": "figure",     # a small number as squares, out of a larger one. "Unit: $100 million" makes each square that much
    "grow": "figure",      # squares again, but an amount that got bigger: [grow: now from before]
    "short": "figure",     # an amount missing, hanging below zero. "of" sets the scale
    "answer": "",          # the last slide
}
SHOW = re.compile(r"\[(\w+)(?:: (\w+)(?: (?:of|from) (\w+))?)?\]")
ROW = re.compile(r"(?:(less|plus) )?(?:\{(\w+)\}|rest)")
# Lines that add to a slide, and the slides that take them.
FIELDS = {
    "Label": set(SHOWS) - {"steps", "answer"},   # finishes the big number, or says what a chart shows
    "Mark": {"columns", "bars", "gap"},          # the columns or bar the slide is about, or the two years to compare
    "Against": {"bars"},                         # the bar the marked one is held against
    "Rest": {"bars"},                            # words for the part beyond it
    "Note": {"columns"},                         # words beside the marked columns
    "Line": {"level", "short"},                  # an earlier amount to compare with: "{figure} in June 2019"
    "Key": {"count", "grow"},                            # what a lit and an unlit square are: "lit words / unlit words"
    "Unit": {"count", "grow"},                           # what the squares are, such as days
    "From": set(SHOWS) - {"cover"},              # the block on the slide before that becomes this one's
    "Ask": {"steps", "dollar", "count", "grow"},         # the reader guesses before the slide shows its answer
    "Ground": set(SHOWS) - {"cover", "answer"},  # ink or paper, when the story turns
}
TOP = ("Source", "Teaser", "Picture")
# What one square of a count of money can stand for.
EACH = {"$10 million": 1e7, "$100 million": 1e8, "$1 billion": 1e9}
NEEDS = {"cover": ["label"], "level": ["label"], "columns": ["label"], "dollar": ["label"], "gap": ["label", "mark"], "bars": ["label", "mark", "against", "rest"],
         "count": ["label", "key", "unit", "ask", "of"], "grow": ["label", "key", "unit", "ask", "of"], "short": ["label", "of"], "answer": ["text"]}


def read_story(path: Path, figures: dict, charts: dict, fail) -> tuple[dict, list]:
    """Return the story and its prose. `fail(line, reason)` stops the build and names the line."""
    story, slides, prose, lines = {}, [], [], {}
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("## "):
            slides.append({"head": line[3:].strip()})
            lines[len(slides)] = number
            prose.append((number, slides[-1]["head"]))
            continue
        name, _, words = line.partition(": ")
        if not slides:
            if name not in TOP or not words or name.lower() in story:
                fail(number, "Start with one line each for " + ", ".join(f"{t}:" for t in TOP) + " and then ## and the first headline.")
            story[name.lower()] = words
            prose.append((number, "" if name == "Picture" else words))
            continue
        slide, show = slides[-1], slides[-1].get("show")
        if line.startswith("["):
            found = SHOW.fullmatch(line)
            if not found or found[1] not in SHOWS or show:
                fail(number, "Give each slide one thing to show. Choose from " + ", ".join(SHOWS) + ".")
            show, key, of = found.groups()
            known = {"chart": charts, "figure": figures}.get(SHOWS[show], {})
            if bool(SHOWS[show]) != bool(key) or (key and key not in known):
                fail(number, f"After {show} name a {SHOWS[show] or 'nothing'} of this page.")
            if of and (show not in {"count", "grow", "short"} or of not in figures or figures[of].unit != figures[key].unit):
                fail(number, "Write [count: small of large], [grow: now from before] or [short: amount of scale], with two figures in the same unit.")
            slide |= {"show": show, **({SHOWS[show]: key} if key else {}), **({"of": of} if of else {})}
        elif not show:
            fail(number, "Say what to look at right under the headline, such as [answer].")
        elif name in FIELDS and words:
            if show not in FIELDS[name] or name.lower() in slide:
                fail(number, f"{name}: belongs once on these slides: {', '.join(sorted(FIELDS[name]))}.")
            slide[name.lower()] = words
            if name not in {"Mark", "Against", "From", "Ground"}:
                prose.append((number, words))
        elif line.startswith("- ") and show in {"dollar", "steps"}:
            row = ROW.fullmatch(name[2:])
            if not row or not words or (row[2] and row[2] not in figures) or (show == "dollar" and row[1]) or (show == "steps" and not row[2]):
                fail(number, "Write each row as - {figure}: words. A step can be - less {figure}: or - plus {figure}: and a dollar ends with - rest: words.")
            slide.setdefault("rows", []).append({"words": words, **({"figure": row[2]} if row[2] else {}), **({"sign": row[1]} if row[1] else {})})
            prose.append((number, words))
        elif line.startswith(("? ", "* ")) and show == "steps":
            if not words:
                fail(number, "Write each guess as ? Guess: what to tell someone who picked it. Start the right one with *.")
            slide.setdefault("guesses", []).append({"words": name[2:], "reply": words, "right": line[0] == "*"})
            prose += [(number, name[2:]), (number, words)]
        elif re.match(r"[#\[*?-]", line):
            fail(number, "Check this line. It doesn't fit this kind of slide.")
        else:
            slide["text"] = " ".join(filter(None, (slide.get("text"), line)))
            prose.append((number, line))
    check_story(story, slides, figures, charts, lambda i, reason: fail(lines.get(i + 1, 1), reason))
    ground = "ink"
    for slide in slides:  # the ground stays until the story turns
        ground = slide["ground"] = slide.get("ground", ground)
    return {**story, "picture": int(story["picture"]) - 1, "slides": slides}, prose


def check_story(story: dict, slides: list[dict], figures: dict, charts: dict, fail) -> None:
    for name in TOP:
        if name.lower() not in story:
            fail(0, f"Add a {name}: line at the top.")
    shows = [slide.get("show") for slide in slides]
    if len(slides) < 4 or None in shows or shows[0] != "cover" or shows[-1] != "answer" or {"cover", "answer"} & set(shows[1:-1]):
        fail(0, "A story opens with [cover: chart], ends with [answer], and has at least two slides between.")
    if not story["picture"].isdigit() or not 1 <= int(story["picture"]) <= len(slides):
        fail(0, "Picture: is the number of the slide to show on the answer page.")
    asks = [i for i, slide in enumerate(slides) if "ask" in slide]
    if len(asks) > 2 or any(b - a == 1 for a, b in zip(asks, asks[1:])):
        fail(asks[-1], "Ask at most twice in one story, and never on two slides in a row.")
    for i, slide in enumerate(slides):
        show, rows = slide["show"], slide.get("rows", [])
        for need in NEEDS.get(show, []):
            if need not in slide:
                fail(i, f"This slide needs {'[' + show + ': one of another]' if need == 'of' else 'a sentence' if need == 'text' else need.capitalize() + ':'}. A picture of it has to make sense by itself.")
        if slide.get("ground", "ink") not in {"ink", "paper"}:
            fail(i, "Ground: is ink or paper.")
        if "chart" in slide:
            labels = [p.label for p in charts[slide["chart"]].series[0].points]
            if show == "gap":
                pair = charts[slide["chart"]].series
                if len(pair) != 2 or [p.label for p in pair[1].points] != labels:
                    fail(i, "A gap needs a chart with two series over the same years: what came in, then what went out.")
                slide["mark"] = slide["mark"].split(", ")
                if not 2 <= len(slide["mark"]) <= 4:
                    fail(i, "Mark: takes the years to compare, from two to four of them, such as 2022, 2025.")
            elif show == "columns" and "mark" in slide:
                marks = [p.label for p in charts[slide["chart"]].series[0].points if p.value < 0] if slide["mark"] == "below zero" else slide["mark"].split(", ")
                slide["mark"] = marks
            elif "mark" in slide:
                slide["mark"] = [slide["mark"]]
            named = [*slide.get("mark", ()), *([slide["against"]] if "against" in slide else [])]
            if not set(named) <= set(labels) or ("mark" in slide and not named):
                fail(i, f"Use labels from the chart: {', '.join(labels)}.")
        if show == "dollar":
            cents = [figures[r["figure"]].value for r in rows if "figure" in r]
            if not 2 <= len(cents) <= 4 or "figure" in rows[-1] or len(cents) != len(rows) - 1 or cents != sorted(cents, reverse=True) or not sum(cents) < 100:
                fail(i, "List two to four parts of the dollar from the largest to the smallest, with the rest last.")
        if show == "steps":
            total = {None: 0, "less": -1, "plus": 1}
            if not 3 <= len(rows) <= 5 or "sign" in rows[0] or "sign" in rows[-1] or any("sign" not in r for r in rows[1:-1]):
                fail(i, "Steps go from one amount, by less and plus, to another.")
            end = figures[rows[0]["figure"]].value + sum(total[r.get("sign")] * figures[r["figure"]].value for r in rows[1:-1])
            if abs(end - figures[rows[-1]["figure"]].value) > 1e-3 * abs(end):
                fail(i, "The steps do not add up to the last amount.")
        if "guesses" in slide and ("ask" not in slide or len(slide["guesses"]) != 3 or sum(g["right"] for g in slide["guesses"]) != 1):
            fail(i, "Offer three guesses under Ask:, one of them right.")
        if "ask" in slide and show == "steps" and "guesses" not in slide:
            fail(i, "Offer three guesses under Ask:, one of them right.")
        if show in {"count", "grow"}:
            if figures[slide["of"]].unit == "usd":
                if slide["unit"] not in EACH:
                    fail(i, f"Unit: for money is what one square stands for: {', '.join(EACH)}.")
                slide["each"] = EACH[slide["unit"]]
            few, many = (figures[slide[key]].value / slide.get("each", 1) for key in (("of", "figure") if show == "grow" else ("figure", "of")))
            if show == "grow" and figures[slide["figure"]].value < figures[slide["of"]].value:
                fail(i, "[grow: now from before] is for an amount that got bigger.")
            if not (0 < few < many <= 120 and " / " in slide["key"]) or ("each" not in slide and round(few) < 1):
                fail(i, "Count up to 120 squares, and write Key: what a lit square is / what an unlit one is.")
