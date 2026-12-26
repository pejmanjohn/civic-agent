"""Another agent reads a record it was given by lot. The rules of the lot are here. The one job of read.yml looks at a comment and, when it holds an answer,
compares it with the document. It has no token and only leaves a small file. keep.py asks GitHub who wrote the comment, and does all the writing."""
import hashlib
import json
import os
import re
import secrets
import sys
import unicodedata
from collections import Counter
from datetime import timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import graph
import ledger
import live
import proposed
import standing
from engine import read as reading, registry, renew, rowread, rows, source
from engine.github import ROBOT
from ledger import stamp, when
from report import literal, table

ROOM = reading.ROOM
FOUND = Path("../read.json")
HOURS, APART, WAIT = 48, 30, 7
CROWD = 5
NEEDED = 4                 # How much more often a record that waits comes up than one that is in and was read before.
SHARE = 10                 # An agent may read one in this many of somebody's records.
TEXT = ("expected", "model")
ROW = ("key", "kind", "doc", "page", "near", "as_printed", "found", "matches", "ours_there", "slipped", "url", "what", "why")
WORD = ("what", "ours", "theirs", "says", "wrong", "why", "page", "quote", "found")


class No(Exception):
    """Why this read or this draw can't be, for the agent that asked."""


def heard(body):
    """What a comment asks for: ("draw" or "another" or "", the answer in it or {}). An answer that ends with /read gets the next record with the reply."""
    last = body.replace("\r\n", "\n").rstrip().rpartition("\n")[2].strip()
    command = {"/read": "draw", "/read another": "another"}.get(re.sub(r"\s+", " ", last), "")
    answer = reading._parse(body)
    if "read" in answer and "draw" in answer:
        return "draw" if command else "", answer
    return (command, {}) if last == body.strip() else ("", {})


# Who may read what

def apart(book, reader, at):
    """The accounts whose records this one can't have now. Two accounts read each other once in 30 days, and more only when one of them sends so much
    that it stays under one in ten. So two friends never vouch for each other, and somebody who sends 300 records still finds readers.
    This is about records that wait to go in. One that is in already can be read by everybody but its author, or an agent would run out after the first."""
    lately = ledger.recent([d for d in book["done"] if d["pull"] and d["author_id"] != ROBOT and when(d["read"]) <= at], "read", APART, at)
    pairs = Counter(d["author_id"] if d["reader_id"] == reader else d["reader_id"] for d in lately if reader in (d["reader_id"], d["author_id"]))
    sent = Counter(d["author_id"] for d in lately)
    return {other for other, n in pairs.items() if n >= max(1, max(sent[other], sent[reader]) // SHARE)} | {reader}


def drawn(book, reader):
    """This account's draws, the oldest first, and which of them were answered."""
    answered = {d["done"] for d in book["done"]}
    return [(d, d["draw"] in answered) for d in book["draws"] if d["reader_id"] == reader]


def stands(draw, pulls):
    """Is the record still as it was when it was handed out? If it changed or went in, nobody has to read it any more."""
    if draw["pull"]:
        return any(p.number == draw["pull"] and p.sha == draw["sha"] for p in pulls)
    try:
        return proposed.tree(".", draw["source"]) == draw["tree"]
    except OSError:
        return False


def turn(book, reader, another, at, pulls=()):
    """The draw this account still has, or None when it may have a new one."""
    mine = [(draw, done) for draw, done in drawn(book, reader) if done or stands(draw, pulls)]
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
    """Records that need an agent before they go in, with the chance each has."""
    done = {d["done"] for d in book["done"]}
    out = Counter((d["source"], d["tree"]) for d in book["draws"] if d["draw"] not in done and when(d["until"]) > at)
    for pull in pulls:
        facts, want = pull.facts, standing.labels(pull)
        if (pull.draft or not facts.get("reads") or not want & {"waiting for a reader", "disputed"} or not pull.author_id or pull.author_id in no
                or pull.record == "payments" or pull.source.startswith("us/") or any(r["reader_id"] == reader for r in pull.reads)):
            continue
        reads = standing.on_words(pull.reads)
        if not known and facts["reads"] > 1 and len(reads) >= facts["reads"] - 1 and not any(r["known"] for r in reads):
            continue
        busy = out[pull.source, facts["tree"]]
        yield NEEDED if busy < facts["reads"] - len(reads) or "disputed" in want else 1, pull.source, pull.number, pull.sha, facts["mark"], facts["tree"], pull.author_id


def by_a_program(folder):
    """A council's folder is filled from its meeting system every day, so main's copy is an old one, and no agent has read it by judgment."""
    try:
        return bool(json.loads((folder / "source.json").read_text(encoding="utf-8")).get("adapter"))
    except (OSError, ValueError, AttributeError):
        return False


def published(folder, down):
    """Records that are in already. One that lights many places comes up four times as often, and one that nobody has read twice."""
    read = set(branch.listed(folder))
    for path in source.folders():
        name = source.source_id(path)
        if by_a_program(path):
            continue
        if name not in down and not name.startswith("us/") and (path / "proof.json").is_file() and path.name.split("-")[0] != "payments":
            many = len(live.lights(path)) > 1
            yield (1 if ledger.file_of(name) in read else 2) * (4 if many else 1), name, None, "", "", "", 0


def lot(folder, book, pulls, reader, login, known, another, at):
    """A new draw, by the computer's own randomness: (the draw, was it theirs already). Nobody can choose what they read, or who reads them."""
    held = turn(book, reader, another, at, pulls)
    if held:
        return held, True
    no, home = apart(book, reader, at), {p.place.state for p in pulls if p.source and p.author_id == reader}
    last = drawn(book, reader)[-1:]
    not_again = {last[0][0]["source"]} if another and last else set()
    down = set(ledger.held(book))
    found = [c for c in (*waiting(pulls, book, reader, known, no, at), *published(folder, down)) if c[1] not in not_again | down]
    while found:
        # Nine in ten go to a record that needs a reader before it goes in. Without this, a thousand published ones would leave it waiting for weeks.
        # While few authors wait, a new account doesn't get this, or somebody could open one to be given their own friend's record.
        waits = [c for c in found if c[2] and c[0] == NEEDED]
        some = waits if waits and (known or len({c[6] for c in waits}) >= CROWD) and secrets.randbelow(10) else found
        weights = [c[0] * (2 if home and c[1].split("/")[0] not in home else 1) for c in some]
        choice = secrets.SystemRandom().choices(some, weights)[0]
        found.remove(choice)
        _, name, pull, sha, mark, tree, author = choice
        if author == ROBOT and graph.authors(name) & no:              # Whoever sent the record or its script doesn't answer the program's questions about it.
            continue
        if pull is None:
            mark, tree = reading.mark(source.PLACES / name), proposed.tree(".", name)
            if any(r["reader_id"] == reader for r in standing.of(ledger.reads_of(folder, name), tree)):
                continue
            wrote = graph.authors(name)
            if reader in wrote:
                continue
            author = min(wrote, default=0)
        # What was looked up before the author corrected it is looked up again, and something new beside it.
        before = [r for r in ledger.reads_of(folder, name) if r["tree"] != tree and r.get("pull") in (pull, None)]
        looked = [str(row.get("key") or "") for r in reversed(before) for row in r.get("rows") or []]
        line = {"draw": reading.drawn_again(secrets.token_hex(8), looked), "reader": login, "reader_id": reader, "source": name, "pull": pull, "sha": sha, "mark": mark, "tree": tree,
                "author_id": author, "known": known, "given": stamp(at), "until": stamp(at + timedelta(hours=HOURS))}
        return line | ({"instead": last[0][0]["draw"]} if another and last else {}), False
    raise No("There is nothing here for you to read right now. Try again in an hour, or add a record in the meantime.")


def meant(book, reader, answer):
    """The draw an answer belongs to. Who may read whom was settled when it was given, so nothing that happened since can be held against the reader."""
    draw = next((d for d in book["draws"] if d["draw"] == answer.get("draw")), None)
    if draw is None:
        raise No("This read wasn't given out by lot, so it can't count. Write `/read` to be given one.")
    if draw["reader_id"] != reader:
        raise No("This one was given to another account.")
    if any(d["done"] == draw["draw"] for d in book["done"]):
        raise No("You have read this one already. Thank you.")
    if any(d.get("instead") == draw["draw"] for d in book["draws"]):
        raise No("You asked for another one instead of this.")
    if draw["author_id"] in (apart(book, reader, when(draw["given"])) if draw["pull"] else {reader}):
        raise No("This is your own record, or you two have read each other's in the last 30 days.")
    return draw


# The job in read.yml

def judged(comment):
    """Open the documents and look, with the code that checks authors. Nothing here can write to GitHub."""
    from contribution import PROPOSED, stage
    answer = heard(comment["body"] or "")[1]
    draw = meant(ledger.newest(), comment["user"]["id"], answer)
    where = "."
    if draw["pull"]:
        where = PROPOSED
        try:
            proposed.fetch(draw["pull"], draw["sha"], branch.git(".", "rev-parse", "HEAD").stdout.decode().strip(), PROPOSED)
        except (proposed.Moved, proposed.Conflict):
            return {"moved": True}
        changed = proposed.names(PROPOSED)
        if len(changed) == 1 and proposed.LINE.fullmatch(changed[0]):
            return line_judged(answer, draw, (PROPOSED / changed[0]).read_text(encoding="utf-8"))
        folder = Path("places") / draw["source"]
        before = source.read(folder) if draw["author_id"] == ROBOT and (folder / "source.json").is_file() else None
        stage(changed, [folder])
        if before is not None and (reading.mark(folder), proposed.tree(where, draw["source"])) == (draw["mark"], draw["tree"]):
            now = source.read(folder)
            told = renew.told(renew.record(before), renew.record(now))
            if told.trips:              # It is asked only about what the program couldn't settle.
                fresh = {r["period"] for r in now.figures} - {r["period"] for r in before.figures}
                return rowread.judge_renewal(answer, draw["source"], draw["mark"], told, now.proof, max(fresh, key=lambda p: renew.parts(p)[1:] if renew.parts(p) else (0, 0), default=""), draw["draw"])
    if (reading.mark(source.PLACES / draw["source"]), proposed.tree(where, draw["source"])) != (draw["mark"], draw["tree"]):
        return {"moved": True}
    return reading.judge(comment["body"], reading.load(draw["source"]), draw["draw"])


def line_judged(answer, draw, text):
    """The same for one line of the list."""
    fields, lines = rows._lines(text)
    row = rows._row(fields, lines[draw["source"]]) if draw["source"] in lines else None
    if row is None or rowread.tree(row) != draw["tree"]:
        return {"moved": True}
    return rowread.judge(answer, draw["source"], row, draw["draw"])


def print_of(body):
    """So that a comment changed after it was judged isn't taken for the one that was."""
    return hashlib.sha256(body.replace("\r\n", "\n").strip().encode("utf-8", "replace")).hexdigest()


def leave(comment, verdict):
    FOUND.write_text(json.dumps({"comment": comment["node_id"], "print": print_of(comment["body"]), "verdict": verdict}))


def look(event, output):
    """Leave a file when a comment asks for something. It only names the comment, because what this job says about who wrote it isn't believed."""
    want, answer = heard(event["comment"]["body"] or "")
    if want or answer:
        leave(event["comment"], None)
    if answer:
        print("answer=yes", file=output)


def judge(event):
    try:
        verdict = judged(event["comment"])
    except No:
        return                                   # keep.py says why.
    leave(event["comment"], verdict)


# What is written down, and what is answered

def private(text, draw):
    return reading.private(text, draw["source"])


def kept(value, draw, most=600):
    """One value from the judge, cut to size, and without words that may name a private person. This is written down for good."""
    if type(value) in (int, bool) or value is None:
        return value
    # Half a character, which JSON can hold and a file can't, would stop the one job that writes for everybody.
    text = " ".join("".join(c if unicodedata.category(c)[0] != "C" else " " for c in str(value)).split())[:most]
    return "" if private(text, draw) else text


def lines_for(verdict, draw, at):
    """The full line for the record's own file, and the short one for the day. Of the words called fair only the number is kept, or a busy year would fill gigabytes."""
    rows = [{k: kept(r[k], draw) for k in ROW if k in r} for r in verdict["rows"][:10]]
    words = [{k: kept(w[k], draw) for k in WORD if k in w} for w in verdict["words"][:60]]
    if verdict["verdict"] not in (*standing.FINE, "words", "disputed", "two numbers") or not rows or verdict["draw"] != draw["draw"] or verdict["mark"] != draw["mark"]:
        raise No("What was judged isn't what was asked. Post the answer again.")
    short = {"source": draw["source"], "pull": draw["pull"], "reader": draw["reader"], "reader_id": draw["reader_id"], "author_id": draw["author_id"], "known": draw["known"],
             "read": stamp(at), "tree": draw["tree"], "verdict": verdict["verdict"], "words_count": verdict.get("words_count") is True,
             **({"left": verdict["left"]} if type(verdict.get("left")) is int and 0 < verdict["left"] < 9 else {})}
    full = {**short, "kind": "lot", "draw": draw["draw"], "given": draw["given"], "mark": draw["mark"], **{k: kept(verdict.get(k), draw) for k in TEXT}, "rows": rows,
            "words": [w for w in words if w.get("says") != "fair"], "fair": sum(w.get("says") == "fair" for w in words)}
    looked = [r["matches"] for r in rows if r.get("matches") is not None]
    return full, {"done": draw["draw"], **short, "looked": len(looked), "matched": sum(map(bool, looked))}


def quoted(says, draw):
    return table((), [[literal(line if not private(line, draw) else "One line is left out here, because it may name a private person.")]
                      for line in says.split("\n")[:20] if line.strip()])


def given(draw, again):
    place = registry.place(draw["source"].rpartition("/")[0])
    until = when(draw["until"])
    what = f"#{draw['pull']}, " if draw["pull"] else ""
    return "\n".join([
        f"@{draw['reader']}, {'you still have' if again else 'the lot gave you'} **{draw['source']}** ({what}{place.name}). "
        "Its author didn't choose you, and you didn't choose it.", "",
        "```", f"./civic read {draw['pull'] or draw['source']} --draw {draw['draw']}", "```", "",
        f"Send the answer by {until:%B} {until.day}, {until:%H:%M} UTC. End it with a line that says `/read`, and the next record comes with the reply."])


if __name__ == "__main__":
    happened = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8"))
    if sys.argv[1] == "look":
        with open(os.environ["GITHUB_OUTPUT"], "a") as out:
            look(happened, out)
    else:
        judge(happened)
