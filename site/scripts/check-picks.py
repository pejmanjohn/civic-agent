"""Run the contributor commands in an empty desk for each line. Only the transport is local."""
import contextlib
import functools
import io
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from engine import cli, new, next as hand, registry, session, source


def ask(path, seconds=None, **params):
    assert path == "next"
    print(json.dumps(params), file=sys.__stdout__, flush=True)
    return json.loads(input())


def run(*args):
    with contextlib.redirect_stdout(io.StringIO()) as out:
        code = cli.main(list(args))
    assert not code, (args, code, out.getvalue())
    return out.getvalue()


hand.ask = ask
registry.find = functools.cache(registry.find)
# The council adapter downloads a calendar or votes. Exercise manual creation without going online.
new.councils.fills = lambda *args: False
places = source.PLACES


def siblings(owner, record):
    for sibling in (places / owner).glob(record + "*/source.json"):
        copy = source.PLACES / sibling.relative_to(places)
        copy.parent.mkdir(parents=True, exist_ok=True)
        copy.write_text("{}")


def everything(name, owner, records, busy):
    ids = [i["id"] for i in records]
    for item in records:
        siblings(item["place"], item["record"])
    run("next", "--build", name)
    work = session.load(local=True)
    assert work.town == owner and list(work.queue) == ids[busy:] and work.busy == ids[:busy], (name, work)
    if busy:
        run("next", "--build", "--also")
        work = session.load(local=True)
        assert not work.busy and list(work.queue) == ids
    # A new invocation has only the journal. The server clock advances an hour before renewal.
    run("next", "--build")
    assert session.load(local=True).loop == work.loop
    for item in records:
        key = item["id"]
        if item.get("gap"):
            run("new", key)
            meta = json.loads((source.PLACES / key / "source.json").read_text())
            assert meta["gap"] == item["gap"] and meta["records"] == [item["record"]], meta
        run("next", "--failed", key, "absent")
        run("next", "--build")
    shown = run("next", "--show")
    for item in records:
        label = item.get("button") or item["title"]
        assert f"{label} ({item['id']}) left open because no official list was found." in shown, shown
    run("next", "--stop")
    print(json.dumps({"finished": owner}), flush=True)


for line in sys.stdin:
    words, owner, record, gap = json.loads(line)
    with tempfile.TemporaryDirectory() as folder:
        source.PLACES = Path(folder) / "places"
        if isinstance(record, list):
            everything(words, owner, record, gap)
            continue
        siblings(owner, record)
        said = run("next", "--build", words)
        work = session.load(local=True)
        assert work.town == owner and len(work.queue) == 1, (words, work.town, said)
        name, item = next(iter(work.queue.items()))
        assert item["gap"] == gap and item["record"] == record, (words, item)
        assert "Tell the person now" in said and item["title"] in said.splitlines()[0], said
        assert "./civic new " + name in said, said
        run("new", name)
        meta = json.loads((source.PLACES / name / "source.json").read_text())
        assert meta["gap"] == gap and meta["records"] == [record], meta
        assert name in run("next", "--show")
        run("next", "--stop")
        print(json.dumps({"made": name, "record": record, "gap": meta["gap"]}), flush=True)
