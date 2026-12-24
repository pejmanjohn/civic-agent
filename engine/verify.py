"""Ask a person for numbers from the official document, without showing ours first."""
from __future__ import annotations

import hashlib
import json
import random
import sys
import webbrowser

from engine import github, proof, records, source


class Refused(Exception):
    pass


def _folder(name):
    folder = source.PLACES / name
    if not (folder / "proof.json").is_file():
        raise Refused(f"places/{name}/ has no proof.json, so there is nothing to ask about yet.")
    s = source.read(folder, figures=False)
    return s.meta, s.proof, name


def _pull(number):
    found = [github.pull_file(number, name) for name in ("source.json", "proof.json")]
    if not all(found):
        raise Refused(f"Pull request {number} couldn't be read, or it has no proof.json.")
    name = next((p["source"] for p in github.pulls() or () if p["number"] == number), f"pull request {number}")
    try:
        meta, given = map(json.loads, found)
    except ValueError:
        raise Refused(f"A file in pull request {number} isn't valid JSON.") from None
    return meta, given, name


def questions(name: str, count: int = 3) -> tuple[str, list[dict]]:
    """The same three each time, from different pages where there are any."""
    meta, given, name = _pull(int(name)) if name.isdigit() else _folder(name)
    docs = {d["id"]: d for d in given.get("documents") or []}
    asked = [c for c in given.get("checks") or [] if c.get("doc") in docs and proof.printed_number(c.get("as_printed", ""))]
    random.Random(hashlib.sha256(json.dumps(asked, sort_keys=True).encode()).digest()).shuffle(asked)
    chosen, pages = [], set()
    for one in sorted(asked, key=lambda c: 0):
        spot = (one["doc"], one.get("page"), one.get("sheet"))
        if spot not in pages:
            pages.add(spot)
            chosen.append(one)
    chosen = (chosen + [c for c in asked if c not in chosen])[:count]
    if not chosen:
        raise Refused(f"{name} has no single figures in proof.json to ask about.")
    return name, [{
        "document": docs[c["doc"]]["url"], "where": proof.spot({k: v for k, v in c.items() if k != "near"}),
        "row": c.get("near") or c.get("row") or c.get("category") or "the total", "period": c.get("period", ""),
        "what": (meta.get("measures") or {}).get(c.get("measure"), {}).get("label", c.get("measure", "")), "printed": c["as_printed"],
    } for c in chosen]


def ask(n, q):
    return (f"{n}. Open {q['document']}\n   Go to {q['where']}. Find the row \"{q['row']}\".\n"
            f"   What number do you see for {q['what'].lower()}, {q['period']}?")


def result(name, asked, answers) -> tuple[str, bool]:
    lines, right = [], 0
    for q, said in zip(asked, answers):
        seen = proof.printed_number(said)
        same = seen is not None and seen[0] == proof.printed_number(q["printed"])[0]
        right += same
        what = f"{q['row']}, {q['period']}, {q['where']}"
        lines.append(f"- {what}: matches." if same else f"- {what}: DOES NOT MATCH. The person read {said or 'nothing'}, and the proof says {q['printed']}.")
    head = f"**A person read {len(lines)} number{'s' * (len(lines) != 1)} from the official document for {name}. {right} of {len(lines)} match.**"
    return "\n".join([head, "", *lines]), right == len(lines)


def run(name, answers=None, count=3) -> int:
    name, asked = questions(name, count)
    if answers is None and sys.stdin.isatty():
        print(f"{len(asked)} numbers to read from the official document. Type what you see, exactly as printed.\n")
        answers = []
        for n, q in enumerate(asked, 1):
            if n == 1 or q["document"] != asked[n - 2]["document"]:
                webbrowser.open(q["document"])
            print(ask(n, q))
            answers.append(input("   > ").strip())
            print()
    if answers is None:
        print("Ask the person these. Don't show or hint at the numbers in this folder.\n")
        for n, q in enumerate(asked, 1):
            print(ask(n, q), end="\n\n")
        print(f"Then run: ./civic verify {name} --answers " + " ".join(f"\"{n}st number\"" if n == 1 else f"\"{n}nd number\"" if n == 2 else f"\"{n}rd number\"" for n in range(1, len(asked) + 1)))
        return 0
    if len(answers) != len(asked):
        raise Refused(f"There are {len(asked)} questions and {len(answers)} answers. Put each answer in quotes, in the same order.")
    said, right = result(name, asked, answers)
    print(said)
    print("\nPaste this in the pull request." if right else "\nFind out why before going on. If the document is right, fix figures.csv and proof.json.")
    return 0 if right else 1
