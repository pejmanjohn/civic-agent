"""Somebody reads a record they were given by lot. `hear` looks at a comment, `judge` compares the answer with the document and can't write anything,
`write` gives out draws, keeps the ledger and answers. What people write is only ever data."""
import json
import os
import re
import secrets
import sys
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import ledger
import proposed
import standing
from engine import privacy, read as reading, registry, show, source
from ledger import stamp, when
from report import api, literal, pages, table
from urllib.parse import quote

ROOM = "<!-- civic-reading-room -->"
VERDICT = Path("../verdict.json")
HOURS, APART, WAIT = 48, 30, 7
TEXT = ("title_seen", "expected", "model")
ROW = ("key", "kind", "doc", "page", "near", "as_printed", "found", "matches", "ours_there", "slipped", "url", "what", "why")
WORD = ("what", "ours", "theirs", "says", "why", "page", "quote", "found")


class No(Exception):
    """Why this read or this draw can't be, for the person who asked."""


def heard(event):
    """What a comment asks for: a draw, another one, an answer to judge, or nothing."""
    issue, said = event["issue"], event["comment"]["body"] or ""
    room = issue["user"]["login"] == "github-actions[bot]" and (issue["body"] or "").startswith(ROOM)
    if issue["state"] != "open" or not (room or "pull_request" in issue) or event["comment"]["user"]["type"] != "User":
        return "", {}
    command = re.fullmatch(r"\s*/read(\s+another)?\s*", said)
    if command:
        return "another" if command[1] else "draw", {}
    answer = reading._parse(said)
    return ("answer", answer) if "read" in answer and "draw" in answer else ("", {})


# Who may read what

def apart(book, reader, at):
    """The people whose records this reader can't have now: those they read, and those who read them."""
    lately = ledger.recent([r for r in book["reads"] if when(r["read"]) <= at], "read", APART, at)
    return {r["author_id"] for r in lately if r["reader_id"] == reader} | {r["reader_id"] for r in lately if r["author_id"] == reader} | {reader}


def drawn(book, reader):
    """This reader's draws, the oldest first, and which of them were answered."""
    answered = {r["draw"] for r in book["reads"]}
    return [(d, d["draw"] in answered) for d in book["draws"] if d["reader_id"] == reader]


def turn(book, reader, another, at):
    """The draw this reader still has, or None when they may have a new one."""
    mine = drawn(book, reader)
    last = mine[-1] if mine else None
    if last and not last[1] and when(last[0]["until"]) > at:
        if not another:
            return last[0]
        if any(d.get("instead") for d, _ in mine if when(d["given"]) > at - timedelta(days=1)):
            raise No("You can ask for another one once a day. The one you have is still yours.")
        return None
    if len(mine) >= 3 and not any(done for _, done in mine[-3:]):
        free = when(last[0]["until"]) + timedelta(days=WAIT)
        if free > at:
            raise No(f"The last three you were given weren't read. You can have a new one from {free:%B} {free.day}.")
    return None


def waiting(pulls, book, reader, known, no, at):
    """Records that need somebody before they go in, with the chance each has."""
    done = {r["draw"] for r in book["reads"]}
    out = [d for d in book["draws"] if d["draw"] not in done and when(d["until"]) > at]
    for pull in pulls:
        facts = pull.facts
        if (pull.draft or not facts.get("reads") or not pull.labels & {"waiting for a reader", "disputed"} or "waiting on contributor" in pull.labels
                or not pull.author_id or pull.author_id in no or pull.record == "payments" or pull.source.startswith("us/")):
            continue
        reads = standing.of(book["reads"], pull.source, facts["tree"])
        if any(r["reader_id"] == reader for r in reads):
            continue
        reads = standing.on_words(reads)
        if not known and facts["reads"] > 1 and len(reads) >= facts["reads"] - 1 and not any(r["known"] for r in reads):
            continue
        busy = sum(d["source"] == pull.source and d["tree"] == facts["tree"] for d in out)
        yield 4 if busy < facts["reads"] - len(reads) or "disputed" in pull.labels else 1, pull.source, pull.number, pull.sha, facts["mark"], facts["tree"], pull.author_id


def published(book, reader):
    """Records that are in already. One that lights many places comes up four times as often, and one that nobody has read twice."""
    down = ledger.held(book)
    for folder in source.folders():
        name = source.source_id(folder)
        if name in down or name.startswith("us/") or not (folder / "proof.json").is_file() or folder.name.split("-")[0] == "payments":
            continue
        tree = proposed.tree(".", name)
        reads = standing.of(book["reads"], name, tree)
        if any(r["reader_id"] == reader for r in reads):
            continue
        many = len({p for places in show.reaches(folder, "").values() for p in places}) > 1
        yield (1 if standing.on_words(reads) else 2) * (4 if many else 1), name, None, "", reading.mark(folder), tree, 0


def lot(book, reader, login, another, at):
    """A new draw, by the computer's own randomness. Nobody can choose what they read, or who reads them."""
    held = turn(book, reader, another, at)
    if held:
        return held, True
    me = graph.person(login)
    known = bool(me["in"]) or when(me["since"]) < at - timedelta(days=90)
    no, home = apart(book, reader, at), {s.split("/")[0] for s in me["sent"]}
    last = drawn(book, reader)[-1:]
    not_again = {last[0][0]["source"]} if another and last else set()
    found = [c for c in (*waiting(graph.opened(), book, reader, known, no, at), *published(book, reader)) if c[1] not in not_again]
    while found:
        weights = [c[0] * (2 if home and c[1].split("/")[0] not in home else 1) for c in found]
        choice = secrets.SystemRandom().choices(found, weights)[0]
        found.remove(choice)
        _, name, pull, sha, mark, tree, author = choice
        if pull is None:
            wrote = graph.authors(name)
            if wrote & no:
                continue
            author = min(wrote, default=0)
        line = {"draw": secrets.token_hex(8), "reader": login, "reader_id": reader, "source": name, "pull": pull, "sha": sha, "mark": mark, "tree": tree,
                "author_id": author, "known": known, "given": stamp(at), "until": stamp(at + timedelta(hours=HOURS))}
        return line | ({"instead": last[0][0]["draw"]} if another and last else {}), False
    raise No("There is nothing here for you to read right now. Look again tomorrow, or add a record of your own.")


def meant(book, reader, answer):
    """The draw an answer belongs to. Everything here was decided when it was given, so nothing that happened since can be held against the reader."""
    draw = next((d for d in book["draws"] if d["draw"] == answer.get("draw")), None)
    if draw is None:
        raise No("Nobody was given this read by lot, so it can't count. Write `/read` to be given one.")
    if draw["reader_id"] != reader:
        raise No("This one was given to somebody else.")
    if any(r["draw"] == draw["draw"] for r in book["reads"]):
        raise No("You have read this one already. Thank you.")
    if any(d.get("instead") == draw["draw"] for d in book["draws"]):
        raise No("You asked for another one instead of this.")
    if draw["author_id"] in apart(book, reader, when(draw["given"])):
        raise No("This is your own record, or one of you read the other's in the last 30 days.")
    return draw


# The three jobs

def hear(event, output):
    kind, answer = heard(event)
    if kind == "answer":
        try:
            meant(ledger.newest(), event["comment"]["user"]["id"], answer)
            print("judge=yes", file=output)
        except No:
            pass                 # The writing job says why.
    if kind:
        print("kind=" + kind, file=output)


def judge(event):
    """Open the documents and look, with the code that checks authors. No token, and nothing here can write to GitHub."""
    from contribution import PROPOSED, stage
    answer = heard(event)[1]
    draw = meant(ledger.newest(), event["comment"]["user"]["id"], answer)
    where = "."
    if draw["pull"]:
        where = PROPOSED
        main_commit = branch.git(".", "rev-parse", "HEAD").stdout.decode().strip()
        try:
            proposed.fetch(draw["pull"], draw["sha"], main_commit, PROPOSED)
        except (proposed.Moved, proposed.Conflict):
            return VERDICT.write_text(json.dumps({"moved": True}))
        stage(proposed.names(PROPOSED), [Path("places") / draw["source"]])
    if (reading.mark(source.PLACES / draw["source"]), proposed.tree(where, draw["source"])) != (draw["mark"], draw["tree"]):
        return VERDICT.write_text(json.dumps({"moved": True}))
    return VERDICT.write_text(json.dumps(reading.judge(event["comment"]["body"], reading.load(draw["source"]), draw["draw"])))


def private(text, draw):
    """In a vote or a list of officials the names are the content. Anywhere else they have no reason to be there."""
    return privacy.text_problem(text, officials=draw["source"].rpartition("/")[2].split("-")[0] in ("officials", "meetings", "laws", "elections"))


def kept(value, draw, most=500):
    """One value from the judge, cut to size, and without words that may name a private person. This is written down for good."""
    if type(value) in (int, bool) or value is None:
        return value
    text = " ".join(str(value).split())[:most]
    return "" if private(text, draw) else text


def lines_for(verdict, draw, at):
    rows = [{k: kept(r[k], draw) for k in ROW if k in r} for r in verdict["rows"][:10]]
    words = [{k: kept(w[k], draw) for k in WORD if k in w} for w in verdict["words"][:60]]
    kinds = ("agrees", "words", "disputed", "two numbers")
    if verdict["verdict"] not in kinds or not rows or verdict["draw"] != draw["draw"] or verdict["mark"] != draw["mark"]:
        raise ValueError("This isn't a verdict on that draw.")
    return {"source": draw["source"], "pull": draw["pull"], "reader": draw["reader"], "reader_id": draw["reader_id"], "author_id": draw["author_id"], "known": draw["known"],
            "kind": "lot", "draw": draw["draw"], "given": draw["given"], "read": stamp(at), "mark": draw["mark"], "tree": draw["tree"], "verdict": verdict["verdict"],
            **{k: kept(verdict.get(k), draw) for k in TEXT}, "words_count": verdict.get("words_count") is True, "rows": rows, "words": words, "by_hand": min(3, max(0, int(verdict["by_hand"])))}


def quoted(says, draw):
    return table((), [[literal(line if not private(line, draw) else "One line is left out here, because it may name a private person.")]
                      for line in says.split("\n")[:20] if line.strip()])


def given(draw, again):
    place = registry.place(draw["source"].rpartition("/")[0])
    until = when(draw["until"])
    what = f"#{draw['pull']}, " if draw["pull"] else ""
    return "\n".join([
        f"@{draw['reader']}, {'you still have' if again else 'the lot gave you'} **{draw['source']}** ({what}{place.name}). "
        "Nobody chose it for you, and its author didn't choose you.", "",
        "```", f"./civic read {draw['pull'] or draw['source']} --draw {draw['draw']}", "```", "",
        f"Send your answer by {until:%B} {until.day}, {until:%H:%M} UTC. It takes about five minutes. If it isn't for you, write `/read another`."])


def label(draw, book):
    """Say on the pull request what its readers found, unless somebody has pushed since."""
    number = draw["pull"]
    pull = next((p for p in graph.opened() if p.number == number), None)
    if not pull or pull.facts.get("tree") != draw["tree"]:
        return
    want = standing.label(pull.facts, standing.of(book["reads"], draw["source"], draw["tree"]))
    if want and want not in pull.labels:
        api(f"issues/{number}/labels", "POST", {"labels": [want]})
    if api(f"pulls/{number}")["head"]["sha"] != pull.sha:
        want = ""
    for stale in sorted({l["name"] for l in pages(f"issues/{number}/labels")} & set(standing.READER) - {want}):
        api(f"issues/{number}/labels/{quote(stale, safe='')}", "DELETE")


def write(event):
    kind, answer = heard(event)
    user, thread, at = event["comment"]["user"], event["issue"]["number"], ledger.now()
    say = lambda body: api(f"issues/{thread}/comments", "POST", {"body": body})

    def draw_one(folder):
        line, again = lot(ledger.load(folder), user["id"], user["login"], kind == "another", at)
        if not again:
            ledger.write(folder, "draws.jsonl", line)
        return line, again

    def add_read(folder):
        book = ledger.load(folder)
        draw = meant(book, user["id"], answer)
        verdict = json.loads(VERDICT.read_text(encoding="utf-8")) if VERDICT.is_file() and VERDICT.stat().st_size < 300_000 else None
        if verdict is None:
            raise No("Something broke on our side while the document was being opened. Nothing is lost. Post the same answer again in a few minutes.")
        if verdict.get("moved") or draw["pull"] and api(f"pulls/{draw['pull']}")["head"]["sha"] != draw["sha"]:
            raise No("The record changed after you were given it, so this read is about an older one. Write `/read` for a new one. You don't have to wait.")
        if not verdict.get("ok"):
            raise No("It can't count yet. Fix this and post it again:\n\n" + quoted("\n".join(map(str, verdict.get("problems", []))), draw))
        line = lines_for(verdict, draw, at)
        ledger.write(folder, ledger.file_of(draw["source"]), line)
        book["reads"].append(line)
        return draw, book, str(verdict["says"])

    try:
        if kind in ("draw", "another"):
            return say(given(*branch.add(ledger.NAME, "A record was given out by lot", draw_one)))
        if kind != "answer":
            return None
        draw, book, says = branch.add(ledger.NAME, "Somebody read a record", add_read)
    except No as error:
        return say(f"@{user['login']}, {str(error)[0].lower() + str(error)[1:]}")
    if draw["pull"]:
        label(draw, book)
        if thread != draw["pull"]:
            api(f"issues/{draw['pull']}/comments", "POST", {"body": f"**Read by {user['login']}, picked by lot.**\n\n{quoted(says, draw)}"})
    ahead = "\n\nIf a record of yours is waiting, it goes ahead of the line now."
    return say(f"**Read by @{user['login']}, picked by lot.** Thank you.\n\n{quoted(says, draw)}{ahead}")


if __name__ == "__main__":
    happened = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    if sys.argv[1] == "hear":
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            hear(happened, out)
    else:
        {"judge": judge, "write": write}[sys.argv[1]](happened)
