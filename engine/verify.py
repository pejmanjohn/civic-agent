"""Ask a person for what the official document says, without showing ours first."""
from __future__ import annotations

import hashlib
import json
import random
import re
import sys
import webbrowser
from collections import Counter

from engine import documents as pages, download, entries, github, online, proof, registry, source

PLAIN = re.compile(r"\b(police|fire|librar\w*|parks?|roads?|streets?|schools?|water|airport)\b", re.I)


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
        meta, given = source.parse_small(found[0], "source.json"), source.parse_small(found[1], "proof.json")
    except source.SourceError as error:
        raise Refused(f"A file in pull request {number} can't be read. {error}.") from None
    items = github.pull_file(number, "entries.csv")
    return meta, given, source.parse_entries(items, "entries.csv") if items else [], name


def documents(name: str) -> str:
    """Only where to look, for somebody who wants to read the document before seeing what we say."""
    meta, given, items, name = _pull(int(name)) if name.isdigit() else _folder(name)
    lines = [f"{name}: {meta.get('title', '')}", f"Published by {meta.get('publisher', '')}. {_safe(meta.get('url'))}", ""]
    for doc in given.get("documents") or []:
        lines.append(f"{doc.get('id')}: {_safe(doc.get('url'))}" + (f"\n  The contributor says: \"{doc['official']}\"" if doc.get("official") else ""))
    pages = sorted({f"{row['doc']}, {row['where']}" for row in items if row["record"] != "officials"})
    return "\n".join([*lines, *(f"  {p}" for p in pages[:20]), "", f"Read these first and write down what you see. Then open the folder, or ask a person: ./civic verify {name}"])


def _safe(url):
    problem = download.address_problem(url)
    return f"(an address nobody should open: it {problem})" if problem else url


def sample(name: str, count: int) -> str:
    """The same rows each time, without our numbers. Half are places with a near twin, where a mix-up is likeliest."""
    folder = source.PLACES / name
    if not source.figure_files(folder):
        raise Refused(f"places/{name}/ has no figures.csv to pick from. Next: ./civic verify {name}")
    s = source.read(folder)
    pick = random.Random(name)
    rows = sorted(s.figures, key=lambda r: (r["place"], r["measure"], r["category"], r["period"]))
    pick.shuffle(rows)
    states = {r["place"].split("/")[0] for r in rows}
    names = [(p.kind == "school", registry.short_name(p.name)) for state in states for p in registry.places(state).values() if p.active]
    shared = {key for key, n in Counter(names).items() if n > 1}
    alone = len({r["place"] for r in rows}) == 1
    is_twin = lambda r: not alone and (p := registry.place(r["place"])) and (p.kind == "school", registry.short_name(p.name)) in shared
    twins = [r for r in rows if is_twin(r)][:count // 2]
    chosen = twins + [r for r in rows if r not in twins][:count - len(twins)]
    lines = [f"{len(chosen)} of {len(rows):,} figures in {name}, the same ones each time. The first {len(twins)} are places with a near twin." if twins else
             f"{len(chosen)} of {len(rows):,} figures in {name}, the same ones each time.", ""]
    for n, r in enumerate(chosen, 1):
        p = registry.place(r["place"])
        lines.append(f"{n}. {p.name if p else r['place']} ({r['place']}), {s.measures.get(r['measure'], {}).get('label', r['measure'])}"
                     + (f", {r['category']}" if r["category"] else "") + f", {r['period']}" + (f", {r['doc']}" if r["doc"] else "") + f". Line {r.line}")
    return "\n".join([*lines, "", "Find each one in the official file and write down what it says. Then open figures.csv and compare."])


def questions(name: str, count: int = 3) -> tuple[str, list[dict]]:
    """The same three each time: a plain line first, then from different pages where there are any."""
    meta, given, items, name = _pull(int(name)) if name.isdigit() else _folder(name)
    docs = {d["id"]: d for d in given.get("documents") or []}
    asked = [c for c in given.get("checks") or [] if c.get("doc") in docs and proof.printed_number(c.get("as_printed", ""))]
    random.Random(hashlib.sha256(json.dumps(asked, sort_keys=True).encode()).digest()).shuffle(asked)
    asked.sort(key=lambda c: (proof.printed_number(c["as_printed"])[0] <= 0, _repeats(c, docs), not PLAIN.search(f"{c.get('near', '')} {c.get('category', '')}")))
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
    for q in found:
        problem = download.address_problem(q["document"])
        if problem:
            raise Refused(f"The address for \"{q['about']}\" {problem}. Nobody should open it. Next: ./civic check {name}")
    return name, found


def _page(c, docs) -> str:
    """The page this number is on, when an online check has already saved the document. Otherwise nothing."""
    page, kept = str(c.get("page") or ""), source.kept_document(docs[c["doc"]])
    if not page.isdigit() or not kept or not kept.is_file():
        return ""
    try:
        return pages.page(kept, int(page)) if pages.kind(kept) == "pdf" else pages.text(kept)
    except (pages.CannotRead, pages.NotThere):
        return ""


def _repeats(c, docs) -> bool:
    """Do the words beside this number stand on the page more than once? A person could read the wrong one."""
    near, text = str(c.get("near") or ""), _page(c, docs)
    if re.search(r"\btotals?\b", near, re.I):
        return True
    if not near:
        return False
    plain = lambda t: " ".join(re.findall(r"\w+", t.lower()))
    return f" {plain(text)} ".count(f" {plain(near)} ") > 1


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
        year = next((h[3].strip() for h in online._years_in(_page(c, docs)) if int(re.search(r"\d{4}", period)[0]) in h[0]), "") if re.search(r"\d{4}", period) else ""
        find += f' Find the row "{row}"' + (f', and the column for {year}.' if year and not c.get("column") else ".")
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
                problem = download.private_problem(q["document"])
                if problem:
                    raise Refused(f"The address for \"{q['about']}\" {problem}, so it wasn't opened.")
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
