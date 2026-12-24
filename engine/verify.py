"""Ask a person for what the official document says, without showing ours first."""
from __future__ import annotations

import hashlib
import json
import random
import re
import sys
import webbrowser

from engine import entries, github, proof, registry, source

PLAIN = re.compile(r"\b(police|fire|librar\w*|parks?|roads?|streets?|schools?|water|airport|total)\b", re.I)


class Refused(Exception):
    pass


def _folder(name):
    folder = source.PLACES / name
    if not (folder / "proof.json").is_file():
        raise Refused(f"places/{name}/ has no proof.json, so there is nothing to ask about yet. Next: ./civic check {name}")
    s = source.read(folder, figures=False)
    return s.meta, s.proof, s.entries, name


def _pull(number):
    found = [github.pull_file(number, name) for name in ("source.json", "proof.json")]
    if not all(found):
        raise Refused(f"Pull request {number} couldn't be read, or it has no proof.json." + (f" {github.silent()}" if github.pulls() is None else ""))
    name = next((p["source"] for p in github.pulls() or () if p["number"] == number), f"pull request {number}")
    try:
        meta, given = map(json.loads, found)
    except ValueError:
        raise Refused(f"A file in pull request {number} isn't valid JSON.") from None
    items = github.pull_file(number, "entries.csv")
    return meta, given, source.parse_entries(items, "entries.csv") if items else [], name


def questions(name: str, count: int = 3) -> tuple[str, list[dict]]:
    """The same three each time: a plain line first, then from different pages where there are any."""
    meta, given, items, name = _pull(int(name)) if name.isdigit() else _folder(name)
    docs = {d["id"]: d for d in given.get("documents") or []}
    asked = [c for c in given.get("checks") or [] if c.get("doc") in docs and proof.printed_number(c.get("as_printed", ""))]
    random.Random(hashlib.sha256(json.dumps(asked, sort_keys=True).encode()).digest()).shuffle(asked)
    asked.sort(key=lambda c: (proof.printed_number(c["as_printed"])[0] <= 0, not PLAIN.search(f"{c.get('near', '')} {c.get('category', '')}")))
    chosen, pages = [], set()
    for one in asked:
        spot = (one["doc"], one.get("page"), one.get("sheet"))
        if spot not in pages:
            pages.add(spot)
            chosen.append(one)
    chosen = (chosen + [c for c in asked if c not in chosen])[:count]
    found = [_about_figure(c, meta, docs, name) for c in chosen] or _about_items(items, docs, count)
    if not found:
        raise Refused(f"{name} has no number, count or name to ask about. Have the person open each link and read our title beside it. Then: ./civic report {name}")
    return name, found


def _about_figure(c, meta, docs, name):
    place = registry.place(c.get("place") or name.rpartition("/")[0])
    row = c.get("near") or c.get("row") or c.get("category") or (place.name if place else "")
    label = (meta.get("measures") or {}).get(c.get("measure"), {}).get("label", c.get("measure", ""))
    period = str(c.get("period", ""))
    where = proof.spot({k: v for k, v in c.items() if k not in ("near", "row")})
    find = f'Go to {where}.' if where else "Search the page."
    if c.get("cell"):
        find += f' It is in the row for "{row}".' if row else ""
    else:
        find += f' Find the row "{row}"' + ("." if c.get("column") else f', and the column for {period}.')
    return {"document": docs[c["doc"]]["url"], "find": find, "ask": f'What number is printed there? We call it "{label}", {period}.',
            "about": f"{row}, {period}, {where}", "printed": c["as_printed"], "kind": "number"}


def _about_items(items, docs, count):
    """For votes, the count or who was on the smaller side. For an office, who holds it."""
    found = []
    for row in items:
        vote = entries.vote(row["text"])
        q = {"document": row["url"] or docs.get(row["doc"], {}).get("url", ""), "about": f"{row['title'][:80]}, {row['date']}"}
        if row["record"] == "officials":
            q.update(find="Find this office.", ask=f"Who holds it? {row['title'].split('. ')[0]}.", printed=row["text"], kind="names")
        elif vote:
            side = min(("yes", "no"), key=lambda s: len(vote.names.get(s, ())) or 99)
            few = vote.names.get(side, ())
            q["find"] = f"Go to {row['where']}. Find the vote on \"{row['title']}\"."
            if len(found) % 2 and 1 <= len(few) <= 4:
                q.update(ask=f"Who voted {side}?", printed=", ".join(few), kind="names")
            else:
                q.update(ask="How many voted yes, and how many voted no?", printed=f"{vote.yes} yes, {vote.no} no", kind="count")
        else:
            continue
        found.append(q)
        if len(found) == count:
            break
    return found


def same(q, said) -> bool:
    if q["kind"] == "number":
        seen = proof.printed_number(said)
        return seen is not None and seen[0] == proof.printed_number(q["printed"])[0]
    if q["kind"] == "count":
        return re.findall(r"\d+", said) == re.findall(r"\d+", q["printed"])
    listed = [entries.name_words(n) for n in re.split(r",| and ", said) if n.strip()]
    ours = [entries.name_words(n) for n in q["printed"].split(", ") if entries.name_words(n)]
    return len(listed) == len(ours) and all(any(o[-1] in l for l in listed) for o in ours)


def ask(n, q):
    return f"{n}. Open {q['document']}\n   {q['find']}\n   {q['ask']}"


def result(name, asked, answers) -> tuple[str, bool]:
    lines, right = [], 0
    for q, said in zip(asked, answers):
        good = same(q, said)
        right += good
        lines.append(f"- {q['about']}: matches." if good else f"- {q['about']}: DOES NOT MATCH. The person read {said or 'nothing'}, and this source says {q['printed']}.")
    head = f"**A person read {len(lines)} thing{'s' * (len(lines) != 1)} from the official document for {name}. {right} of {len(lines)} match.**"
    return "\n".join([head, "", *lines]), right == len(lines)


def run(name, answers=None, count=3) -> int:
    name, asked = questions(name, count)
    if answers is None and sys.stdin.isatty():
        print(f"{len(asked)} things to read from the official document. Type what you see.\n")
        answers = []
        for n, q in enumerate(asked, 1):
            if n == 1 or q["document"] != asked[n - 2]["document"]:
                webbrowser.open(q["document"])
            print(ask(n, q))
            answers.append(input("   > ").strip())
            print()
    if answers is None:
        print("Ask the person these. Don't show or hint at what this folder says.\n")
        for n, q in enumerate(asked, 1):
            print(ask(n, q), end="\n\n")
        print(f"Next, with what they said, in the same order: ./civic verify {name} --answers " + " ".join(f'"answer {n}"' for n in range(1, len(asked) + 1)))
        print(f"If they would rather not, say so in the pull request, and go on: ./civic report {name}")
        return 0
    if len(answers) != len(asked):
        raise Refused(f"There are {len(asked)} questions and {len(answers)} answers. Put each answer in quotes, in the same order.")
    said, right = result(name, asked, answers)
    print(said)
    print(f"\nPaste this in the pull request. Next: ./civic report {name}" if right else
          "\nFind out why before going on. If the document is right, fix your file and proof.json, then: ./civic check --online " + name)
    return 0 if right else 1
