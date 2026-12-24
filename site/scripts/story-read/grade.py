"""Does a story carry a reader from slide to slide? docs/public-money/stories.md says how to read the result.

    python3 site/scripts/story-read/grade.py <folder of slides> <beats.txt> [run name]

The folder has the slides as pictures, 1.png, 2.png and so on, a question as 4-question.png, and headlines.md with one
headline on each line. site/scripts/story-read/shoot.sh makes it. Needs the claude command line, signed in.
"""
from __future__ import annotations

import base64, json, os, re, shutil, statistics, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).resolve().parent
RUNS = HERE.parents[2] / "build" / "story-read"
PEOPLE = [
    ("s1", "claude-sonnet-5-6", "you are 41, you manage a tire shop in Yakima, you finished high school, and you think the state wastes money."),
    ("s2", "claude-sonnet-5-6", "you are 34, a nurse in Everett, always short of time."),
    ("s3", "claude-sonnet-5-6", "you are 67, a retired bus driver in Spokane. You say so when something isn't explained."),
    ("s4", "claude-sonnet-5-6", "you are 23, a barista in Olympia, and you have never followed politics."),
    ("h1", "claude-haiku-5-5", "you are 19, a student in Pullman. You flick through stories fast and quit when you are bored."),
    ("h2", "claude-haiku-5-5", "you are 52, a teacher in Vancouver, Washington."),
    ("o1", "claude-opus-5-6", "you are 29, a carpenter in Tacoma, sharp with your own money, and you ask 'wait, what money?' when someone skips a step."),
    ("o2", "claude-opus-5-6", "you are 45, you moved to Bellingham last year, and you know nothing about Washington's recent history."),
]
ENV = {k: v for k, v in os.environ.items() if k not in ("CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT")}

def ask(model, turns, cwd):
    """One conversation. Each turn is sent only after the answer to the one before it, so nobody can read ahead."""
    args = ["claude", "-p", "--model", model, "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--verbose",
            "--input-format", "stream-json", "--output-format", "stream-json", "--system-prompt", "You follow the instructions exactly."]
    p = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=ENV, cwd=cwd)
    answers = []
    try:
        for content in turns:
            p.stdin.write(json.dumps(dict(type="user", message=dict(role="user", content=content))) + "\n"); p.stdin.flush()
            for line in p.stdout:
                d = json.loads(line)
                if d.get("type") == "result": answers.append(d.get("result") or ""); break
    finally:
        p.stdin.close(); p.kill()
    return answers

def show(card):
    if card.suffix == ".txt": return dict(type="text", text=card.read_text())
    return dict(type="image", source=dict(type="base64", media_type="image/png", data=base64.b64encode(card.read_bytes()).decode()))

def field(text, key):
    m = re.search(rf"(?m)^\W*{key}\W*:\W*(.+)$", text)
    return m[1].strip(" *") if m else ""

def read(person, cards, out):
    name, model, who = person
    said = lambda t: dict(type="text", text=t)
    turns = [[said((HERE / "reader.txt").read_text().replace("PERSON", who) + "\nHere is the first slide."), show(cards[0])]]
    turns += [[said("The next slide."), show(c)] for c in cards[1:]] + [[said((HERE / "end.txt").read_text())]]
    answers = ask(model, turns, out)
    (out / f"{name}.md").write_text("\n\n".join(f"SLIDE {i}\n{a}" for i, a in enumerate(answers, 1)))
    blocks = [{k: field(a, k) for k in ("SAW", "WHAT", "WHEN", "LINK", "ANSWERED", "LOST", "ASKING", "KEEP")} for a in answers[:len(cards)]]
    end = answers[len(cards)] if len(answers) > len(cards) else ""
    last = {k: (re.search(rf"(?ms)^\W*{k}\W*:\s*(.+?)(?=^\W*(?:GAP|STORY)\W*:|\Z)", end) or [None, ""])[1].strip() for k in ("RETELL", "GAP", "STORY")}
    return dict(name=name, blocks=blocks, whole=len(blocks) == len(cards) and all(b["LOST"] and b["LINK"] for b in blocks) and bool(last["RETELL"]), **last)

SKIM = [PEOPLE[0], PEOPLE[3], PEOPLE[4], PEOPLE[7]]

def skim(person, heads, out):
    name, model, who = person
    said = lambda t: [dict(type="text", text=t)]
    turns = [said((HERE / "skim.txt").read_text().replace("PERSON", who) + "\nThe first headline: " + heads[0])]
    turns += [said("The next headline: " + h) for h in heads[1:]] + [said((HERE / "skim-end.txt").read_text())]
    answers = ask(model, turns, out)
    (out / f"skim-{name}.md").write_text("\n\n".join(f"{h}\n{a}" for h, a in zip([*heads, "END"], answers)))
    end = answers[-1] if len(answers) > len(heads) else ""
    return dict(name="skim-" + name, stands=[field(a, "STANDS") for a in answers[:len(heads)]], RETELL=end.split("RETELL:", 1)[-1].strip(" *\n") if "RETELL" in end else "",
                whole=len(answers) == len(heads) + 1)

def judge(readers, beats, out):
    prompt = ("Some people retold a story they had just read. For each retelling and each of the numbered beats, write 1 if the retelling says it, "
              "0 if it is missing or vague, and -1 if it says something that contradicts it. Judge only what is written. Do not fill in what they probably meant.\n\nBEATS\n"
              + beats.read_text() + "\n\n" + "\n\n".join(f"RETELLING {r['name']}\n{r['RETELL']}" for r in readers)
              + '\n\nAnswer with one JSON object and nothing else: {"<name>": [ten numbers], ...}')
    text = ask("claude-opus-5-6", [[dict(type="text", text=prompt)]], out)[0]
    return json.loads(re.search(r"\{.*\}", text, re.S)[0])

def main():
    src, beats = Path(sys.argv[1]).resolve(), Path(sys.argv[2])
    run = sys.argv[3] if len(sys.argv) > 3 else src.name
    out = RUNS / run; shutil.rmtree(out, ignore_errors=True); (out / "cards").mkdir(parents=True)
    order = sorted((p for p in src.iterdir() if p.suffix in (".png", ".txt")), key=lambda p: (int(re.match(r"\d+", p.stem)[0]), "question" not in p.stem))
    cards = [Path(shutil.copy(p, out / "cards" / f"{i:02}{p.suffix}")) for i, p in enumerate(order, 1)]
    began = time.time()
    heads = [h for h in (src / "headlines.md").read_text().splitlines() if h.strip()]
    with ThreadPoolExecutor(12) as ex:
        slow, fast = [ex.submit(read, p, cards, out) for p in PEOPLE], [ex.submit(skim, p, heads, out) for p in SKIM]
        readers, skims = [f.result() for f in slow], [f.result() for f in fast]
    bad = [r["name"] for r in readers + skims if not r["whole"]]
    skims = [r for r in skims if r["whole"]]
    good = [r for r in readers if r["whole"]]
    marks = judge(good + skims, beats, out)
    unclear = lambda s: not s or s.lower().startswith("not clear")
    level = lambda b: int(re.match(r"\d", b["LOST"])[0]) if re.match(r"\d", b["LOST"]) else 2
    lost = lambda b: level(b) >= 2 or unclear(b["WHAT"]) or unclear(b["WHEN"])
    later = [b for r in good for b in r["blocks"][1:]]
    # A slide that asks can't answer, so it doesn't count here.
    telling = [b for r in good for b, card in list(zip(r["blocks"], order))[1:] if "question" not in card.stem]
    every = [b for r in good for b in r["blocks"]]
    parts = {
        "follows": 100 * statistics.mean(0 if lost(b) else {0: 1, 1: .7}[level(b)] for b in every),
        "links": 100 * statistics.mean(not b["LINK"].upper().startswith("NONE") for b in later),
        "answers": 100 * statistics.mean({"Y": 1, "P": .5}.get(b["ANSWERED"][:1].upper(), 0) for b in telling),
        "retold": 100 * statistics.mean(max(0, sum(marks[r["name"]]) / 10) for r in good),
        "stands": 100 * statistics.mean(x.upper().startswith("Y") for r in skims for x in r["stands"]),
        "skimmed": 100 * statistics.mean(max(0, sum(marks[r["name"]]) / 10) for r in skims),
    }
    score = [float(m[0]) for r in good if (m := re.search(r"\d+(?:\.\d)?", r["STORY"]))]
    total = .2 * parts["follows"] + .25 * parts["answers"] + .25 * parts["retold"] + .15 * parts["stands"] + .15 * parts["skimmed"]
    result = dict(run=run, total=round(total, 1), **{k: round(v) for k, v in parts.items()}, story=round(statistics.mean(score), 1), readers=len(good), bad=bad, seconds=round(time.time() - began))
    told = [sum(marks[r["name"]][i] == 1 for r in good) for i in range(10)]
    (out / "result.json").write_text(json.dumps(dict(**result, beats=told, marks=marks, detail=readers, skims=skims), indent=1))
    print(json.dumps(result)); print("beats told, of", len(good), told)
    for i, card in enumerate(order):
        bs = [(r["name"], r["blocks"][i]) for r in good]
        print(f"\n[{card.stem}] lost {sum(lost(b) for _, b in bs)}/{len(bs)}  no link {sum(b['LINK'].upper().startswith('NONE') for _, b in bs)}  answered {''.join(b['ANSWERED'][:1] for _, b in bs)}  leave {sum(b['KEEP'].upper().startswith('N') for _, b in bs)}")
        for n, b in bs:
            if lost(b): print(f"   {n}: {b['LOST'][:210]}" + (f" [WHAT {b['WHAT'][:40]}]" if unclear(b['WHAT']) else "") + (f" [WHEN {b['WHEN'][:40]}]" if unclear(b['WHEN']) else ""))
        if i + 1 < len(order): print("   asking next: " + " / ".join(b["ASKING"][:90] for _, b in bs[:5]))
    print("\nHEADLINES ALONE")
    for i, h in enumerate(heads): print(f"   {sum(r['stands'][i].upper().startswith('Y') for r in skims)}/{len(skims)} {h}" + "".join("\n        " + r["stands"][i][:150] for r in skims if not r["stands"][i].upper().startswith("Y")))
    print("\nGAPS"); [print(f"   {r['name']} ({r['STORY'][:4].strip()}): {r['GAP'][:260]}") for r in good]
if __name__ == "__main__": main()
