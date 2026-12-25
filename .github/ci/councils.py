"""The daily run for councils, in two jobs. `ask` holds no right to write: it lays yesterday's folders over main, asks every city's system, and leaves one file with what
changed. `save` reads that file as a stranger's: it takes only folders that are in main and the four files a council has, checks them, and writes the branch `councils`,
which keeps no history. `failed` ends red, and only for a mistake of ours. `over` is for a publish: it lays the branch over main, and no folder our own check refuses goes
into the build. Main is never touched."""
import json
import shutil
import sys
import tempfile
from datetime import date
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import branch
import ledger
from engine import check, councils, source
from extract import clean

NAME = "councils"
START = Path("build/councils")      # Every folder as it was before anybody was asked anything.
LEFT = Path("councils.json")        # Or where the second job was told it is, outside the code it runs. {"at", "answered": [places], "failed": [places], "folders": {"wi/milwaukee/laws": {"entries.csv": its text}}}
FILES = ("source.json", "entries.csv", "votes.csv", "members.csv", "proof.json")
MOST = 20_000_000                   # Bytes. All the councils we have together are 2 million.


def folders():
    """The councils' folders in main that a program keeps. Nothing else is ever read or written here."""
    return [source.PLACES / place / record for place in councils.ours() for record in councils.lit(place)]


def files(folder):
    return {f: (folder / f).read_text(encoding="utf-8") for f in FILES if (folder / f).is_file()}


def name(folder):
    return folder.relative_to(source.PLACES).as_posix()


def modest(folder, theirs):
    """What a stranger's source.json may say: what changes from day to day, and no new word on who isn't a private person. A new member who missed a vote is on the list
    of members first, so their council's votes come a day later."""
    ours, new = json.loads((folder / "source.json").read_text(encoding="utf-8")), json.loads(theirs)
    members = {r["text"] for r in councils.council.load(folder.parent / "officials", "entries.csv", source.ENTRY_FIELDS)}
    cleared = {n: "On the city's own list of council members" for n in new.get("not_private", {}) if n in members} | ours.get("not_private", {})
    said = {**ours, **{k: new[k] for k in councils.council.DAILY if k in new}, "not_private": cleared}
    return json.dumps(said if cleared else {k: v for k, v in said.items() if k != "not_private"}, indent=2, ensure_ascii=False) + "\n"


def lay(texts, strange=False):
    """Lay these folders over ours: {"wi/milwaukee/laws": {"entries.csv": its text}}. Only the ones that are ours, and only a council's files."""
    known = {name(f) for f in folders()}
    with tempfile.TemporaryDirectory() as copy:
        for folder, held in texts.items():
            if folder in known and isinstance(held, dict):
                to = Path(copy) / "places" / folder
                to.mkdir(parents=True)
                for file in FILES:
                    if isinstance(held.get(file), str):
                        (to / file).write_text(modest(source.PLACES / folder, held[file]) if strange and file == "source.json" else held[file], encoding="utf-8")
        return councils.over(Path(copy))


def hide():
    """The words of a line that the owner hides are in no folder that leaves here, and neither is a headline made of them. Our own words about the vote stay."""
    ours = {name(f): f for f in folders()}
    for folder, ids in ledger.hidden(ledger.newest()).items():
        if folder not in ours:
            continue
        rows = councils.council.load(ours[folder], "entries.csv", source.ENTRY_FIELDS)
        ids = councils.council.goes_with(rows, ids)
        words = [r["title"] for r in rows if r["id"] in ids and r["title"] != councils.council.NOT_SHOWN]
        if not words:
            continue
        table = councils.council.table([{**r, "title": councils.council.NOT_SHOWN} if r["id"] in ids else r for r in rows], source.ENTRY_FIELDS)
        (ours[folder] / "entries.csv").write_text(table, encoding="utf-8")
        meta = json.loads((ours[folder] / "source.json").read_text(encoding="utf-8"))
        if any(meta.get("headline", {}).get("answers", "").startswith(" ".join(w.split()[:3])) for w in words):
            del meta["headline"]
            (ours[folder] / "source.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def yesterday():
    """What the branch has: its folders, and which day each council last answered."""
    with tempfile.TemporaryDirectory() as copy:
        branch.fetch(NAME, copy)
        branch.files(copy, branch.listed(copy))
        held = {p.parent.relative_to(Path(copy) / "places").as_posix(): files(p.parent) for p in Path(copy).glob("places/??/*/*/source.json")}
        try:
            answered = json.loads((Path(copy) / "asked.json").read_text(encoding="utf-8"))["answered"]
        except (OSError, ValueError, KeyError):
            answered = {}
    return held, answered


def begin():
    """Main with yesterday's folders over it. Remembers how each one was."""
    held, answered = yesterday()
    print(f"{len(lay(held))} folders brought up to yesterday.")
    hide()
    remember()
    return answered


def remember():
    shutil.rmtree(START, ignore_errors=True)
    for folder in folders():
        shutil.copytree(folder, START / name(folder))


def changed():
    return [f for f in folders() if files(f) != files(START / name(f))]


def refused(some, then):
    """Our own check. A folder that it refuses goes back to how it was, and the others still go out."""
    back = []
    for result in check.many(some):
        if result.fixes:
            folder = source.PLACES / result.id
            print(f"{then}, because the check refused it: {result.id}. {clean(result.fixes[0].says)}")
            shutil.rmtree(folder)
            if (START / result.id).is_dir():
                shutil.copytree(START / result.id, folder)
                back.append(folder)
    return back


def ask(today=None):
    begin()
    days = councils.run(councils.ours(), today)
    print("\n".join("  " * line.startswith("  ") + clean(line, 400) for line in councils.says(days)))
    hide()
    LEFT.write_text(json.dumps({"at": ledger.stamp(ledger.now()), "answered": [d.place for d in days if not d.stopped], "failed": [d.place for d in days if d.ours],
                                "folders": {name(f): files(f) for f in changed()}}), encoding="utf-8")


def left():
    if LEFT.stat().st_size > MOST:
        raise SystemExit("The file with today's councils is far too long, so nothing was taken from it.")
    return json.loads(LEFT.read_text(encoding="utf-8"))


def save(today=None):
    answered, new = begin(), left()
    lay(new["folders"], strange=True)
    refused(changed(), "Taken back")
    hide()
    here, news = councils.ours(), changed()
    day = (today or date.today()).isoformat()
    answered = {p: day if p in new["answered"] else answered[p] for p in here if p in new["answered"] or p in answered}
    with tempfile.TemporaryDirectory() as copy:
        branch.git(copy, "init", "-q", "-b", NAME)
        for folder in folders():
            to = Path(copy) / "places" / name(folder)
            to.mkdir(parents=True)
            for file, text in files(folder).items():
                (to / file).write_text(text, encoding="utf-8")
        # "Today" tells the owner about a council that hasn't answered for three days.
        (Path(copy) / "asked.json").write_text(json.dumps({"at": ledger.stamp(ledger.now()), "answered": answered}, indent=1) + "\n", encoding="utf-8")
        branch.save(NAME, copy, f"{len(here)} councils, {len(news)} records with news", alone=True)
    print(f"{len(news)} records have something new." if news else "Nothing new today.")
    return len(news)


def over():
    """For a publish. A folder that the check refuses is main's again, and one that it refuses in main too stays out, so one bad folder can't stop every other place."""
    held, _ = yesterday()
    remember()
    print(f"{len(lay(held))} folders are from today's run.")
    again = refused(folders(), "Main's again")
    shutil.rmtree(START, ignore_errors=True)
    refused(again, "Left out of this publish")
    hide()


def failed():
    if mine := left()["failed"]:
        raise SystemExit(f"Our own program failed for {', '.join(clean(p, 80) for p in mine)}. The other councils were saved.")


if __name__ == "__main__":
    if sys.argv[2:]:
        LEFT = Path(sys.argv[2])
    {"ask": ask, "save": save, "failed": failed, "over": over}[sys.argv[1]]()
