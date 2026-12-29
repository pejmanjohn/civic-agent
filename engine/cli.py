"""The commands behind ./civic."""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import traceback
from pathlib import Path


def _length(text) -> int:
    """Seconds in 1h, 90m, 1h30m or "2 hours"."""
    said = re.fullmatch(r"(?:(\d{1,3}) ?h(?:ours?)?)? ?(?:(\d{1,4}) ?m(?:in(?:ute)?s?)?)?", text.strip().lower())
    seconds = int(said[1] or 0) * 3600 + int(said[2] or 0) * 60 if said else 0
    if not seconds:
        raise argparse.ArgumentTypeError(f'"{text}" isn\'t a length of time. Say 1h, 90m or 1h30m')
    return seconds


# Without this, somebody who is signed in would be told to sign in, because GitHub can't be asked either.
SHUT_IN = ("Codex ran this in its sandbox, where nothing reaches the network and Git can't be written to. Run the same line again, and ask for it to run outside the sandbox. "
           "Downloads need that, too.")


CARE = ("schools", "taxes", "police", "council", "elections", "money")


def _some(text) -> int:
    if not text.isdigit() or not int(text):
        raise argparse.ArgumentTypeError(f'"{text}" isn\'t a number of records. Say 5')
    return int(text)


def parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="civic", formatter_class=argparse.RawDescriptionHelpFormatter,
        description="Find, add and check official records for any city, county, school district or state in the United States.",
        epilog="Start with: ./civic look \"your town\"\n\nlook, next and show ask civic.sh, and show asks GitHub's public list, with no sign-in. open and links ask GitHub.\n"
               "get, check --online, report and send open the official documents. Only send --yes and next --keep-going make anything public. Set CIVIC_OFFLINE=1 to ask neither civic.sh nor GitHub.")
    sub = parser.add_subparsers(dest="command", metavar="command")

    def add(command, run, help, *places, **more):
        p = sub.add_parser(command, help=help, description=help)
        for place in places:
            p.add_argument(place[0], **place[1])
        for flag, options in more.items():
            p.add_argument("--" + flag.replace("_", "-"), **options)
        p.set_defaults(run=run)

    yes = {"action": "store_true"}
    one = ("name", {"help": "such as id/boise/budget"})
    add("ready", ready, "is this computer set up, and how to fix it if not", send={**yes, "help": "also what you need to send your work to GitHub"})
    came = {"default": "", "help": "from https://civic.sh/next, so that it stays held for you while you work"}
    add("next", next_, "one record for you to add, held while you work. With no place, what is needed most anywhere",
        ("text", {"nargs": "*", "help": "a place, or what they care about, such as: schools in oregon"}),
        build={**yes, "help": "prepare every available record here, or one that helps many places"},
        also={**yes, "help": "start here too when an earlier copy holds this town"},
        show={**yes, "help": "show all the finished records before approval"},
        post={"nargs": "+", "help": "after approval, all or the record ids to post. Use none to keep everything here"},
        more={**yes, "help": "take another record anywhere"},
        another={**yes, "help": "let this one go and take another record for the same place"},
        drop={**yes, "help": "let go of what is held for you"}, wrong_page={"default": "", "metavar": "RECORD", "help": "the page a neighbor sent isn't the record, so nobody gets it again"},
        why={"default": "", "metavar": "WORD", "choices": ("", "closed", "gone", "unreadable", "unsure", "unproven", "time", "other"), "help": "with --wrong-page, what is wrong with it: closed, gone, unreadable, unsure, unproven, time or other"}, token={"default": "", "help": "from https://civic.sh/next, to keep what it held for you"},
        keep_going={**yes, "help": "one thing after another, whatever is needed most, until you stop it"}, yes={**yes, "help": "they said yes to sending each one as it is ready"},
        job={"default": "", "metavar": "ANSWER", "help": "do they work for a city, county, school district or state, for a campaign, or for a company that sells to one"},
        about={"default": "", "choices": CARE, "help": "only what is about this"},
        **{"for": {"dest": "lasts", "type": _length, "default": 0, "metavar": "10m", "help": "how long they have, such as 10m or 1h. With --keep-going it stops by itself after that"}},
        records={"type": _some, "default": 0, "metavar": "5", "help": "stop by itself after this many"},
        dont_wait={**yes, "help": "with --keep-going: they won't be there to see the first record, so it goes out like the others"},
        no_name={**yes, "help": "keep their GitHub name off civic.sh"}, at_once={"type": int, "default": 0, "metavar": "3", "help": "how many can be open at the same time"},
        failed={"nargs": 2, "metavar": ("RECORD", "WHY"), "help": "write down that it can't be done"}, skip={"nargs": 2, "metavar": ("RECORD", "WHY"), "help": "write down that there is nothing to do for it now"},
        stop={**yes, "help": "stop, and say what was lit"})
    add("look", look, "what you could add for a place, and what would be posted. Posts nothing, and needs no GitHub account", ("text", {"nargs": "+", "help": "a place, or what they care about, such as: schools in oregon"}),
        about={"default": "", "choices": CARE, "help": "only what is about this"}, token={"default": "", "help": "from https://civic.sh/next, to see the record it held for you"},
        **{"for": {"dest": "lasts", "type": _length, "default": 0, "metavar": "10m", "help": "how long they have, such as 10m or 1h"}})
    add("find", find, "which place is meant", ("text", {"nargs": "+"}), json=yes)
    add("show", show, "what a place has, what is missing, who is working on it, what would help most. Add a record to see only that one, such as: show riverton payments", ("text", {"nargs": "+"}), json=yes)
    add("new", new, "start a folder with the questions to answer", one,
        numbers={**yes, "help": "also figures.csv and proof.json"}, entries={**yes, "help": "also entries.csv and proof.json"}, token=came)
    add("row", row, "one line of registry/wanted: where a state's file is and how to read it. Shows it, writes the columns you give, and checks it", ("name", {"help": "such as mn/spending-jobs"}),
        ("columns", {"nargs": "*", "metavar": "column=words", "help": "such as totals=none"}), online={**yes, "help": "also open its page and its file"}, json=yes, token=came)
    add("match", match, "which place each row of an official table is about. Puts what is sure into proof.json, and says what isn't", one, ("file", {"nargs": "?", "default": "", "help": "the table on this computer. With none, the one in proof.json"}),
        id={"default": "", "metavar": "COLUMN", "help": "the publisher's number for a place, or its name when there is no number. Two columns: \"County + Code\""}, name={"dest": "called", "default": "", "metavar": "COLUMN", "help": "the place's name"},
        county={"default": "", "metavar": "COLUMN", "help": "the county it is in"}, type={"default": "", "metavar": "COLUMN", "help": "what kind of place it is"},
        kind={"action": "append", "default": [], "choices": ("county", "city", "town", "school", "district"), "help": "what the whole table is about, when nothing in it says so. A village is a city, and a special district a district"},
        sheet={"default": "", "help": "of a spreadsheet, or each: every sheet with these columns"}, header_row={"type": int, "default": 0, "metavar": "4", "help": "the row with the columns' names"},
        where={"action": "append", "default": [], "metavar": "COLUMN=VALUE", "help": "only the rows that say this"}, inside={"default": "", "metavar": "NAME", "help": "the file inside a ZIP"},
        doc={"default": "", "help": "the document's id in proof.json"})
    add("words", words, "count what the headline and \"leaves_out\" have to say, and look at the numbers in them", one)
    add("check", check, "everything a machine can check. With no name, every source", ("names", {"nargs": "*", "help": "such as id/boise/budget"}),
        online={**yes, "help": "also open the official documents and look for each number"},
        changed={**yes, "help": "only what this branch changes, and nothing outside one folder"}, json=yes)
    add("report", report, "your figures beside the document, for the pull request", one, json=yes, offline={**yes, "help": "don't open the documents"})
    add("send", send, "what would be posted on GitHub, for the person to see. With --yes it goes out. Run it again any time: it goes on from where it stopped", one,
        yes={**yes, "help": "they have seen it and said yes, or said before that it goes out when it is ready"},
        job={"default": "", "metavar": "ANSWER", "help": "do they work for the place, for a campaign, or for a company that sells to it"},
        no_name={**yes, "help": "keep their GitHub name off civic.sh"}, agent={"default": "", "metavar": "NAME", "help": "which agent helped"},
        also={**yes, "help": "somebody sent it first: send yours too"},
        replace={**yes, "help": "your pull request was changed elsewhere: send yours over it"}, withdraw={**yes, "help": "take back what you sent, as long as it hasn't gone in"})
    add("review", review, "read all open records privately against the documents. Run again after filling the sheets")
    add("read", read, "read somebody else's record against the document, before you see their answer",
        ("name", {"nargs": "?", "default": "", "help": "a source, or a pull request number. With none, one by lot to practice on"}),
        answer={**yes, "help": "take what you wrote, and show what comes next"}, draw={"default": "", "help": "the letters and digits you were given with it"},
        find={"nargs": "+", "default": [], "metavar": "WORDS", "help": "lines of the documents that say this, with their columns' headings. Several at once: \"a; b\""},
        page={"default": "", "help": "one or a few pages of the document, such as 48 or 48,50-52, or a sheet's name"}, doc={"default": "", "help": "which document, for --find and --page"})
    add("get", get, "save the official files of a record on this computer, with their fingerprints. It waits by itself when the site asks for it", one,
        ("urls", {"nargs": "*", "metavar": "address", "help": "the document's own address. With none, the files that our list knows"}))
    add("fingerprint", fingerprint, "the sha256 of a file you saved", ("file", {}))
    add("preview", preview, "the place's page as it will look, on this computer", ("text", {"nargs": "+"}), quiet={**yes, "help": "write it without opening a browser"})
    add("open", open_pulls, "open pull requests", json=yes)
    add("links", links, "links people sent, checked and ready to add", write={**yes, "help": "make a folder for each good one"})
    add("councils", councils_, "bring councils up to date from their city's own meeting system. With no place, every one on the site", ("places", {"nargs": "*", "help": "such as wi/milwaukee"}),
        whole={**yes, "help": "read the last months again, not only what changed"})
    add("build", None, "assemble the databases and the site's data")
    return parser


def main(argv: list[str] | None = None) -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["build"]:
        return build(argv[1:])
    if argv and {"next": "--check", "read": "--send", "send": "--second-look"}.get(argv[0]) in argv:
        return _stop("There are no second readers now. Nothing was posted. To make a record, run ./civic next.")
    args = parser().parse_args(argv)
    _in_a_copy()
    if not args.command:
        parser().print_help()
        return 0
    shut_in = os.environ.get("CODEX_SANDBOX_NETWORK_DISABLED") and SHUT_IN
    if shut_in and (args.command in ("look", "next", "send", "read", "review", "open", "links") or getattr(args, "online", False)):
        return _stop(shut_in)
    from engine import source
    try:
        return args.run(args) or 0
    except source.SourceError as error:
        return _stop(f"{error}" + f"\n{shut_in}" * bool(shut_in))
    except KeyboardInterrupt:
        return 130
    except BrokenPipeError:
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        return 0
    except PermissionError as error:
        if not os.environ.get("CIVIC_HELD"):
            raise
        return _stop(_refused(error, args.command))


def _refused(error, command) -> str:
    """The fence said no. A person can do something about a file, and nothing about the rest."""
    system = os.environ["CIVIC_HELD"]
    if error.filename:
        return (f"{system} holds this program to its own folder, so it can't open {error.filename}. Nothing was posted.\n"
                f"Is that your file? Name it in the command, or copy it into the project's folder. If you named it already, look if {system} lets your terminal open it.")
    from engine.github import REPO
    ours = Path(__file__).parent
    step = [s for s in traceback.extract_tb(error.__traceback__) if Path(s.filename).parent == ours][-1]            # The last line of our own, and not one deep in Python.
    return (f"{system} holds this program to its own folder, and refused something that ./civic {command} needs. You did nothing wrong, and nothing was posted.\n"
            f"It is our mistake. Please tell us: https://github.com/{REPO}/issues/new?template=question.yml\n"
            f"Say this: ./civic {command}, {system}, Python {sys.version.split()[0]}, {Path(step.filename).name}:{step.lineno} {step.name}")


def councils_(args) -> int:
    from engine import councils
    if os.environ.get("CIVIC_OFFLINE"):
        return _stop("This reads the cities' own meeting systems, and CIVIC_OFFLINE is set. Nobody was asked.")
    days = councils.run(args.places or councils.ours(), whole=args.whole)
    print("\n".join(councils.says(days)))
    return 1 if days and all(d.stopped for d in days) else 0


def _in_a_copy() -> bool:
    """A copy made for one record has that record as it was on the newest main, which this clone's own origin/main may not have."""
    from engine import next as hand, session, source
    if source.PLACES.parent.parent.name != hand.COPIES:
        return False
    os.environ.setdefault("CIVIC_BASE", session.came_from(source.PLACES.parent.name))
    return True


def _stop(says: str) -> int:
    print(says, file=sys.stderr)
    return 2


def _place(words, command="show"):
    """The one place a person means, or None after saying what the choices are."""
    from engine import registry
    text = " ".join(words)
    found = registry.find(text)
    if not found:
        _stop(f'No place here is called "{text}". Try the full name with its state, such as: ./civic find "springfield, illinois"')
        return None
    typed = registry.slug(text)
    exact = found[0].id == text.strip("/") or any(part in typed for part in (registry.slug(found[0].name), found[0].id.rsplit("/", 1)[-1]))
    rivals = [p for p in found[1:] if p.name == found[0].name and p.state != found[0].state]
    if rivals and found[0].kind != "state" and found[0].id != text.strip("/"):
        _list(found)
        _stop(f"\nMore than one place has that name. Ask which one, and use the address on the left, such as: ./civic {command} {found[0].id}")
        return None
    if len(found) > 1 and not exact:
        print(f"Taking \"{text}\" to mean {found[0].id}. Others: {', '.join(p.id for p in found[1:4])}\n")
    return found[0]


def _list(found):
    from engine import registry, show
    width = max(len(p.id) for p in found)
    for p in found:
        state = registry.place(p.state)
        print(f"{p.id:<{width}}  {p.name}{', ' + state.name if state and state.id != p.id else ''}. {show.about(p)}")


def find(args):
    from engine import registry
    found = registry.find(" ".join(args.text))
    if args.json:
        print(json.dumps([{"id": p.id, "name": p.name, "kind": p.kind, "population": p.population, "website": p.website} for p in found], indent=2))
        return 0 if found else 1
    if not found:
        return _stop(f'No place here is called "{" ".join(args.text)}". Try the full name with its state, such as: ./civic find "springfield, illinois"')
    _list(found)
    print(f"\nNext: ./civic show {found[0].id}")
    return 0


def show(args):
    from engine import records, show as page
    words = " ".join(args.text).replace("/", " / ").split()
    record = words[-1].lower() if len(words) > 1 and words[-1].lower() in records.NAMES else ""
    place = _place([" ".join(words[:-1]).replace(" / ", "/").strip(" /")] if record else args.text)
    if place is None:
        return 2
    if record and not args.json:
        print(page.about_record(place, record))
        return 0
    print(json.dumps(page.data(place), indent=2, ensure_ascii=False) if args.json else page.text(place))
    return 0


def _named(text, *, build=False):
    """(place, record) from "boise", "id/boise laws", "id/boise/laws" or "council votes for Boise, Idaho"."""
    from engine import records
    if build:
        from engine import registry
        text = re.sub(r"^help build civic\.sh\.\s+add\s+", "", text.strip(), flags=re.I)
        text = re.sub(r"\.(?:\s+start here: https://civic\.sh/start)?$", "", text, flags=re.I)
        # “Lake in the Hills” and “Valley Academy for Career and Tech Ed District” are whole names.
        if registry.whole_names(text):
            return text, ""
        # “People in office for Marfa” uses for. “Teacher pay in Valley Academy for …” uses in.
        named = re.fullmatch(r"(?:add )?(.+?) for (.+)", text, re.I)
        inside = re.fullmatch(r"(?:add )?(.+?) in (.+)", text, re.I)
        if inside and (not named or registry.whole_names(inside[2])):
            named = inside
        if named:
            return named[2].strip(), named[1].strip().lower()
        if "/" in text and registry.place(text.rpartition("/")[0]) and not registry.place(text):
            return text.rpartition("/")[0], text.rpartition("/")[2]
        return text, ""
    asked = {records.load(r).get("ask", "").lower(): r for r in records.NAMES if r != "about"} | {r: r for r in records.NAMES if r != "about"} \
        | {"council meetings": "meetings", "the council calendar": "meetings", "council members": "officials", "the council": "officials"}
    what, _, where = text.partition(" for ")
    if where and what.strip().lower() in asked:
        return where.strip(), asked[what.strip().lower()]
    words = text.replace("/", " / ").split()
    if len(words) > 1 and words[-1].lower() in records.NAMES:
        return " ".join(words[:-1]).replace(" / ", "/").strip(" /"), words[-1].lower()
    return text, ""


def next_(args):
    from engine import next as hand, session
    if args.also and not args.build:
        print("Use --also with --build and a town.")
        return 2
    if args.build or args.more or args.show or args.post:
        if args.post:
            said, code = session.post(args.post, args.yes, args.job, not args.no_name)
        elif args.show:
            said, code = session.show_work(session.load(local=True)), 0
        else:
            words, pick = _named(" ".join(args.text), build=True)
            # Two towns or districts in one state can have the same name. The line then includes its address.
            address = re.search(r" \(((?:[a-z]{2}|tribes)/[a-z0-9/-]+)\)$", words) if pick else None
            place = _place([address[1] if address else words], "next") if words else None
            if args.text and not place:
                return 2
            said, code = session.build(place.id if place else "", args.more, also=args.also, pick=pick)
        print(said)
        return code
    if args.stop:
        local = session.load(local=True)
        print(session.pause(local) if local.on and not session.load().on else session.stop())
        return 0
    for given, failed in ((args.failed, True), (args.skip, False)):
        if given:
            local = session.load(local=True)
            if given[0] in local.open:
                said, code = session.leave(local, *given)
                print(said)
                return code
            wrong = session.give_up(given[0], given[1], failed)
            if wrong:
                return _stop(wrong)
            print("Written down. That is all for this one.")
            return 0
    if args.drop or args.wrong_page:
        print(hand.wrong_page(args.wrong_page, args.why) if args.wrong_page else hand.drop())
        return 0
    if args.keep_going:
        if args.text:
            return _stop(f"--keep-going takes whatever is needed most, anywhere. For one place: ./civic next {' '.join(args.text)}")
        said, code = session.go(args.yes, args.job, not args.no_name, args.at_once, args.lasts, args.records, not args.dont_wait)
        print(said)
        return code
    meant = _meant(args.text, "next")
    if meant is None:
        return 2
    said, given = hand.hand_out(meant[0], args.token, meant[1], args.about, another=args.another)
    print(said)
    return 0 if given else 1


def _meant(text, command):
    """The place and the record that somebody's words are about. The place is None when they said nothing, and all of it when it takes their choice."""
    from engine import next as hand, wanted
    row = wanted.named(" ".join(text))
    if row:            # The address of a file, as a blank receipt prints it: vt/taxes-who-gets-it.
        return row["source"], ""
    words, record = _named(" ".join(text))
    if words.strip().lower() in ("anywhere", "any"):
        return "", record
    if words and hand.cares(" ".join(text)):
        return " ".join(" ".join(text).split())[:120], ""            # In their own words. civic.sh works out what they mean.
    if not words:
        return None, record
    found = _place([words], command)
    return (found.id, record) if found else None


def _held() -> str:
    """Does the operating system hold this program to its folder? True or not, the person hears it."""
    by = os.environ.get("CIVIC_HELD")
    if by:
        return (f"{by} holds this program to its own folder. It can't read or change their other files, and it never sees a password. Only posting runs outside that, after their yes. "
                "The two files that see to it are civic and engine/fence.py.")
    return "Nothing holds this program to its own folder on this computer" + (". With bubblewrap installed, Linux does." if sys.platform == "linux" else ", so their agent's questions are what protects their files.")


def look(args):
    from engine import next as hand
    meant = _meant(args.text, "look")
    if meant is None:
        return 2
    said, given = hand.hand_out(meant[0], token=args.token, record=meant[1], about=args.about, look=True)
    print(said)
    print("\n" + _held())
    return 0 if given else 1


def _open_elsewhere(name) -> bool:
    """A record that is open in a copy of its own is only worked on there. Says where, when that isn't here."""
    from engine import session
    folder = session.elsewhere(re.sub(r"^places/|/$", "", name.strip()))
    if folder:
        _stop(f"This one is open in its own copy of the project, and this isn't it. First: cd {folder}")
    return bool(folder)


def _assignment(name, saving=False):
    """A maintainer can still work directly. Someone following a button needs the assigned folder."""
    from engine import next as hand, registry, session
    name = re.sub(r"^places/|/$", "", name.strip())
    owner = name.rpartition("/")[0]
    if "/" not in owner or not (place := registry.place(owner)) or not (state := registry.place(place.state)):
        return
    run = session.load(local=True)
    held = hand.held()
    if name in run.queue or (run.on and name in run.open) or session.misplaced(name, run):
        return
    if session.mine(name) or (held.get("token") and held.get("id") == name):
        return
    where = f"{place.name}, {state.name}"
    example = "teacher pay" if place.kind == "school" else "the budget"
    print(f"No assignment for {name}. For one thing, use the words after “Add” as in this example.")
    print(f'./civic next --build "{example} for {where}"')
    print(f'For the whole place run ./civic next --build "{where}"', flush=True)
    if saving:
        print("Keep your work. If the assigned address differs, rename your folder to match it without overwriting another folder. "
              'Update "records" and each measure’s "record" in source.json to match the assigned record. '
              "Run ./civic check --online and ./civic send again with the assigned address to link the question.")


def new(args):
    from engine import new as start, next as hand
    if _open_elsewhere(args.name):
        return 2
    try:
        if not args.token:
            _assignment(args.name)
        print("\n".join(start.make(args.name, args.numbers, args.entries)))
        hand.begin(args.name, args.token)
        return 0
    except start.Refused as error:
        return _stop(str(error))


def row(args):
    from engine import rows
    given = dict(part.partition("=")[::2] for part in args.columns)
    if any("=" not in part for part in args.columns):
        return _stop(f"Write each column as column=words, such as: ./civic row {args.name} totals=none")
    try:
        if args.token:
            from engine import next as hand
            hand.begin(args.name, args.token)
        if args.json:
            found = rows.as_data(args.name, opened=args.online)
            print(json.dumps(found, ensure_ascii=False))
            return 0 if found["ok"] else 1
        said, code = rows.run(args.name, given, args.online)
    except rows.Refused as error:
        return _stop(str(error))
    print(said)
    return code


def match(args):
    from engine import match as matcher
    if _open_elsewhere(args.name):
        return 2
    folders, missing = _folders([args.name])
    if missing or len(folders) != 1:
        return _stop(f"Give one source, such as id/boise/budget. Start one with: ./civic new {args.name} --numbers")
    try:
        said, code = matcher.run(folders[0], args.file, args.doc, args.id, args.called, args.county, args.type, args.kind, args.sheet, args.header_row, args.where, args.inside)
    except matcher.Refused as error:
        return _stop(str(error))
    print(said)
    return code


def words(args):
    from engine import words as writer
    if _open_elsewhere(args.name):
        return 2
    folders, missing = _folders([args.name])
    if missing or len(folders) != 1:
        return _stop(f"Give one source, such as id/boise/budget. Start one with: ./civic new {args.name} --numbers")
    from engine import source
    try:
        print(writer.show(source.source_id(folders[0])))
    except writer.Refused as error:
        return _stop(str(error))


def _folders(names):
    """Source folders for what was typed: a source, a place with all its sources, or a folder path."""
    from engine import source
    found, missing = [], []
    for name in names:
        name = name.strip().replace("\\", "/").rstrip("/")
        name = name.split("places/", 1)[1] if "places/" in name else name
        folder = source.PLACES / name
        inside = source.folders(name) if folder.is_dir() and folder.resolve().is_relative_to(source.PLACES) else []
        found += inside
        if not inside:
            missing.append(name)
    return found, missing


def _contribution(folder, changed=None):
    from engine import check as rules, source
    if os.environ.get("CIVIC_EXISTING_PR") or not rules.base():
        return False
    name = "places/" + source.source_id(folder) + "/"
    return not rules.is_published(folder) or any(f.startswith(name) for f in (rules.changed() if changed is None else changed))


def check(args):
    from engine import check as rules, source
    if any(_open_elsewhere(name) for name in args.names):
        return 2
    before = []
    if args.changed:
        names, before = rules.scope(rules.changed())
        folders, missing = _folders(names) if names else ([], [])
        if not names and not before:
            print("This branch changes no source folder yet. Start one with: ./civic new <place>/<record>")
            return 0
    elif args.names:
        folders, missing = _folders(args.names)
    else:
        folders, missing = source.folders(), []
    if missing:
        return _stop("\n".join(f"There is no source at places/{name}/. Start one with: ./civic new {name}" for name in missing))
    changed = rules.changed()
    contributions = {f for f in folders if _contribution(f, changed)}
    if len(folders) >= 4 and not args.online:
        results = rules.many(folders, contributions=contributions)
    else:
        others = rules.survey()
        results = [rules.check(f, others, contribution=f in contributions) for f in folders]
    if args.online:
        from engine import online
        for result in results:
            online.check(result)
    else:
        for result in results:
            if result.source and any(f.rule == "office-proof" for f in result.fixes):
                from engine import online
                online.kept(result)
    blind, old = rules.blind(), rules.old_main() if args.names or args.changed else ""
    if args.json:
        print(json.dumps({"ok": not before and not blind and not any(r.fixes for r in results), "scope": [f.__dict__ for f in before], **({"main": " ".join(blind) if blind else old} if blind or old else {}),
                          "sources": [rules.as_data(r) for r in results]}, indent=2, ensure_ascii=False))
    else:
        if before:
            print("THIS BRANCH")
            _findings(before)
        elif args.changed:
            print("This branch changes one source folder and nothing else.")
        _say(results, args.online, bool(args.names or args.changed) and len(folders) < 4, blind)
        if blind or old:
            print("\n" + ("\n".join(blind) if blind else old))
    return 1 if before or blind or any(r.fixes for r in results) else 0


def _findings(findings):
    for n, f in enumerate(findings, 1):
        print(f"\n{n}. {f.where}\n   {f.says}" + (f"\n   {f.do}" if f.do else ""))
    print()


def _say(results, online, full, blind=None):
    _findings_of(results, online, full, blind)
    for r in results if full else ():
        if r.id.endswith("/taxes-who-gets-it") and r.source and not r.fixes:
            from engine import receipts
            print(receipts.preview(r.source.folder) + "\n")
    _next_step(results, online, full, blind)


def _findings_of(results, online, full, blind):
    from engine import compare
    for r in results:
        if not (r.findings or full):
            continue
        amount = compare.line(r.numbers).rstrip(".") if online and r.numbers["all"] else f"{r.figures:,} figures" if r.figures else f"{len(r.source.entries)} dated items" if r.source and r.source.entries else "a link, no numbers"
        if not r.findings:
            print(f"{r.id}: {amount}. Not compared with what is published." if blind else f"{r.id}: good. {amount}. Nothing to fix.")
            continue
        print(f"{r.id}: {len(r.fixes)} to fix, {len(r.looks)} worth a look. {amount}.")
        if r.fixes:
            print("\nTO FIX")
            _findings(r.fixes)
        if r.looks:
            print("\nWORTH A LOOK. These don't stop you. A reviewer will see them.")
            _findings(r.looks)


def _next_step(results, online, full, blind):
    bad = sum(bool(r.fixes) for r in results)
    if len(results) > 1:
        print(f"{len(results)} sources, {sum(r.figures for r in results):,} figures. " + (f"{bad} have something to fix." if bad else "Not compared with what is published." if blind else "Nothing to fix."))
    elif len(results) == 1 and full and (bad or not blind):
        name = results[0].id
        if bad:
            print(f"Fix these, then run again: ./civic check{' --online' * online} {name}")
        elif not results[0].figures and results[0].source and not results[0].source.entries:
            print(f"A link is enough. Next: ./civic send {name}")
        elif online:
            from engine import send as out
            command = out.by_itself(results[0].source.folder) if results[0].source else []
            if command:            # Only said, never run here. This may be a stranger's folder.
                print(f"If you wrote this extract.py: GitHub runs it by itself, in an empty folder, and ./civic send tries that first. To try it now: python3 {' '.join(command)}\n"
                      "Never run one that somebody else wrote.")
            print(f"Next: ./civic preview {name.rpartition('/')[0]}")
        else:
            print(f"Next: ./civic check --online {name}")


def report(args):
    from engine import check as rules, online, report as page
    folders, missing = _folders([args.name])
    if missing or len(folders) != 1:
        return _stop(f"Give one source, such as id/boise/budget. There is no source at places/{args.name}/." if missing else
                     "Give one source: " + ", ".join(str(f.relative_to(rules.source.PLACES)) for f in folders[:6]))
    if rules.blind():
        return _stop("\n".join(rules.blind()))
    result = rules.check(folders[0], rules.survey(), contribution=_contribution(folders[0]))
    if result.source is None:
        _findings(result.fixes)
        return 1
    seen = None
    if not args.offline:
        seen = online.kept(result) or online.check(result)
    d = page.data(result, seen)
    print(json.dumps(page.for_workflow(d), indent=2, ensure_ascii=False) if args.json else page.text(d))
    if not args.json:
        print(f"\nThis goes in the pull request by itself. Next: ./civic send {d['source']}"
              if d["ok"] else f"\nNext: ./civic check {d['source']}", file=sys.stderr)
    return 0 if d["ok"] else 1


def send(args):
    from engine import check as rules, match as matcher, new as start, online, send as out, session, source
    if args.withdraw:
        name = args.name.replace("places/", "").strip("/")
        try:
            print(out.withdraw(name))
        except out.Stop as why:
            return _stop(str(why))
        session.withdrawn(name)
        return 0
    if _open_elsewhere(args.name):
        return 2
    folders, missing = _folders([args.name])
    if missing and out.lists(args.name.strip()):            # What somebody found out about a file on the list. It has no folder.
        return _send_line(args)
    if missing or len(folders) != 1:
        return _stop(f"There is no source at places/{args.name}/. Start one with: ./civic new {args.name}" if missing else
                     "Send one at a time: " + ", ".join(str(f.relative_to(rules.source.PLACES)) for f in folders[:6]))
    wrong = session.misplaced(source.source_id(folders[0]))
    if wrong:
        return _stop(f"{wrong[1]} Keep your work. Rename the folder without overwriting another one, make \"records\" and each measure's \"record\" "
                     "in source.json match, and run ./civic check --online and ./civic send with that address. Nothing has been sent.")
    if not args.yes:
        _assignment(source.source_id(folders[0]), saving=True)
    if rules.blind():
        return _stop("\n".join(rules.blind()) + "\nNothing has been sent.")
    start.keep_line(folders[0])
    result, seen = rules.check(folders[0], rules.survey(), contribution=_contribution(folders[0])), None
    if all(f.rule == "office-proof" for f in result.fixes):
        seen = online.before_send(result, preview=not args.yes)
    if result.fixes:
        _say([result], seen is not None, True)
        print("Nothing has been sent.")
        return 1
    try:
        by_hand = matcher.by_hand(folders[0], result.source.proof, rules.published_proof(folders[0]))
        if by_hand:
            return _stop(f"{by_hand}\nNothing has been sent.")
        out.try_script(folders[0])
        run = session.mine(result.id)
        if not run and not args.yes and session.prepared(result, seen):
            print(f"{result.id} is ready here. Nothing sent. Continue with ./civic next --build.")
            return 0
        if run and not (args.yes or session.agreed(run)):
            session.ready(result.id)
            print(f"{result.id} is ready, and nothing has been sent. It is the first one, so the person sees it before it goes out. That is all for this one.")
            return 0
        done = out.send(result, seen, args.job or (run.job if run else ""), args.agent, not args.no_name and (run is None or run.named), args.also, args.replace, bool(run), bool(run) or args.yes)
        print(done.says)
        if run:
            session.sent(result.id, done, session.places_in(source.PLACES.parent, result.id))
            print("That is all for this one.")
        elif result.id in session.load(local=True).open:
            session.note("done", local=True, key=result.id, id=result.id, url=done.url)
        return 0
    except out.Stop as why:
        return _stop(str(why))


def _send_line(args):
    from engine import send as out, session
    id = args.name.strip()
    try:
        run = session.mine(id)
        if run and not (args.yes or session.agreed(run)):
            session.ready(id)
            print(f"{id} is ready, and nothing has been sent. It is the first one, so the person sees it before it goes out. That is all for this one.")
            return 0
        done = out.send_line(id, args.agent, not args.no_name and (run is None or run.named), bool(run) or args.yes)
    except out.Stop as why:
        return _stop(str(why))
    print(done.says)
    if run:
        session.sent(id, done, set())
        print("That is all for this one.")
    return 0


def review(args):
    from engine import review as owner, read as reading
    try:
        print(owner.run())
        return 0
    except reading.Refused as error:
        return _stop(str(error))


def read(args):
    from engine import read as reading, rowread, source
    try:
        print(reading.find(args.find, args.doc) if args.find else reading.page(args.page, args.doc) if args.page else reading.answer() if args.answer else
              reading.begin(args.name, args.draw))
        return 0
    except (reading.Refused, rowread.Refused, source.SourceError) as error:
        return _stop(str(error))


def get(args):
    from engine import get as getter, registry, source
    if not source.SOURCE_NAME.fullmatch(args.name.rpartition("/")[2]) or not registry.place(args.name.rpartition("/")[0]):
        return _stop("Give one record, such as id/taxes, and then the document's address if our list has none.")
    try:
        print(getter.run(args.name, args.urls))
    except getter.Refused as error:
        return _stop(str(error))


def fingerprint(args):
    import hashlib
    path = Path(args.file)
    if not path.is_file():
        return _stop(f"There is no file at {path}.")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            digest.update(block)
    print(digest.hexdigest())
    from engine import documents
    try:
        old = documents.kind(path) == "old office"
    except documents.CannotRead:
        old = False
    if old:
        print("This is an old Office file, such as .xls, and the checker can't read those. Look for the same table as .xlsx, CSV or PDF first. "
              "If there is none, check each value against the original file yourself.", file=sys.stderr)
    print('Next: put this in proof.json, as the document\'s "sha256".', file=sys.stderr)
    return 0


def preview(args):
    from engine import preview as page
    place = _place(args.text)
    if place is None:
        return 2
    path = page.write(place)
    print(f"Wrote {path}")
    mine = page.newest(place)
    print(f"Next: ./civic send {mine}. If they asked to see it first, wait for their word." if mine else f"Next: ./civic show {place.id}")
    if not args.quiet and not _in_a_copy() and not os.environ.get("CIVIC_HELD"):            # engine/fence.py opens it from outside.        # A loop would leave one window for each record behind.
        import webbrowser
        webbrowser.open(path.as_uri())
    return 0


def open_pulls(args):
    from engine import github
    found = github.pulls()
    if found is None:
        return _stop(github.silent())
    waiting = sorted((p for p in found if p["number"] and not p["draft"]), key=lambda p: -p["days"])
    if args.json:
        print(json.dumps(waiting, indent=2))
        return 0
    if not waiting:
        print("No open pull requests.")
    for p in waiting:
        print(f"{p['number']}  {p['source']}  {p['step']}  {p['url']}")
    return 0


def links(args):
    from engine import links as gather
    return gather.run(args.write)


def build(argv):
    try:
        from engine import build as assemble
    except ImportError as error:
        return _stop(f"The build isn't ready: {error}")
    return assemble.main(argv) or 0


def ready(args):
    mac, windows = sys.platform == "darwin", os.name == "nt"
    install = "brew install" if mac else "winget install" if windows else "sudo apt install"
    good = True

    def line(ok, what, fix="", needed=True):
        nonlocal good
        good = good and (ok or not needed)
        print(f"{'ok     ' if ok else 'MISSING' if needed else 'no     '}  {what}" + (f"\n         {fix}" if not ok else ""))

    line(sys.version_info >= (3, 9), f"Python {'.'.join(map(str, sys.version_info[:3]))}", f"Python 3.9 or newer is needed. {install} python3")
    line(bool(shutil.which("git")), "Git", "xcode-select --install" if mac else f"{install} git")
    line(bool(shutil.which("pdftotext")), "pdftotext, for looking inside PDFs",
         f"{install} {'poppler' if mac else 'poppler-utils'}. You can carry on without it. GitHub will check these pages.", needed=False)
    if args.send and os.environ.get("CIVIC_OFFLINE"):
        print("\nCIVIC_OFFLINE is set, so GitHub wasn't asked. Unset it to see if this computer can send your work.")
        after = "That is everything but GitHub. Next: unset CIVIC_OFFLINE, then ./civic ready --send"
    elif args.send:
        from engine import send as out
        try:
            me, missing = out.needs()
        except out.Lost:
            return _stop("GitHub can't be reached from here right now. Try again in a few minutes.")
        for what, fixes in missing:
            if what != "Git.":
                line(False, what.rstrip("."), "\n         ".join(fixes))
        if me:
            line(True, f"Signed in to GitHub as {me['login']}")
            print("\n" + out.SIGNED)
        after = "Next: ./civic send, with the name of your folder"
    else:
        print("\nNeeded later, only to send your work: a free GitHub account. When you get there: ./civic ready --send")
        after = 'Next: ./civic next "your town"'
    print(f"\nReady. {after}" if good else f"\nFix what is missing, then run: ./civic ready{' --send' * args.send}")
    return 0 if good else 1
