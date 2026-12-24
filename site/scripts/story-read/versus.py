"""Which of two stories would people rather read? They don't know which is new, and half see them the other way round.

    python3 site/scripts/story-read/versus.py <folder A> <folder B>
"""
import json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from grade import ask, show, PEOPLE, HERE
A, B = [Path(p).resolve() for p in sys.argv[1:3]]
def cards(d): return sorted((p for p in d.iterdir() if p.suffix == ".png"), key=lambda p: (int(re.match(r"\d+", p.stem)[0]), "question" not in p.stem))
said = lambda t: dict(type="text", text=t)
def one(job):
    k, (name, model, who) = job; first, second = (A, B) if k % 2 == 0 else (B, A)
    turn = [said(f"Play this reader honestly: {who} You have never read a government budget. Two people each made a story in slides that answers the same question. Here is story 1, in order.")]
    turn += [show(c) for c in cards(first)] + [said("Here is story 2, in order.")] + [show(c) for c in cards(second)]
    turn += [said("Compare them as stories, not as design. Which one could you retell to a friend with the reasons, and which one made you want the next slide? Answer with exactly these lines:\nCLEARER: 1 or 2\nWANT NEXT: 1 or 2\nSEND: which one you would send to a friend, 1 or 2\nWHY: two sentences\nLOSER DOES BETTER: the one thing the other story does better, or nothing")]
    t = ask(model, [turn], HERE)[0]; pick = lambda key: re.search(rf"{key}\W+([12])", t)
    who_won = {key: ({"1": first, "2": second}[pick(key)[1]].name if pick(key) else "?") for key in ("CLEARER", "WANT NEXT", "SEND")}
    return name, first.name, who_won, re.search(r"(?s)WHY.*", t)[0][:520] if "WHY" in t else t[:300]
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(one, enumerate(PEOPLE)): print(r[0], "| saw first:", r[1], "|", json.dumps(r[2])); print("   ", r[3].replace("\n", " "))
