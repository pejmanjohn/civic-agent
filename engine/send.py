"""Send one finished folder to GitHub as a pull request.

Every step looks at what is already there, so the same line can run again after a lost connection. The commit is built
beside your work: your branch, your other files and anything you staged stay as they are, and only one folder goes in."""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

from engine import check, entries, fence, github, next as hand, proof, registry, report, site, source

SECONDS = 600                       # gh asks not to be cut off while it renews a sign-in.
QUIET = timedelta(days=3)
WAITS = (1, 2, 3, 5, 5, 10, 10, 10, 10)
BIGGEST = 50_000_000
START, END = "<!-- civic send -->", "<!-- /civic send -->"
SECOND = "<!-- civic second look -->"
LINK_FORM = f"https://github.com/{github.REPO}/issues/new?template=link.yml"
WRONG_FORM = f"https://github.com/{github.REPO}/issues/new?template=correction.yml"
NAMELESS = "<!-- civic no name -->"
NAMED = "Your GitHub name shows on what you add, on the map and beside the record."
UNNAMED = "Your name stays off civic.sh. GitHub itself still shows who sent it."
NO_NETWORK = re.compile(r"could(?: not|n't) (?:resolve|connect)|failed to connect|timed? ?out|connection (?:refused|reset|was)|unreachable|"
                        r"hung up|early EOF|RPC failed|returned error: 5\d\d|recv failure|SSL_|gnutls", re.I)
AGENTS = {"CLAUDECODE": "Claude Code", "CODEX_THREAD_ID": "Codex", "CODEX_SANDBOX": "Codex", "GEMINI_CLI": "Gemini CLI", "CURSOR_AGENT": "Cursor"}


class Stop(Exception):
    """Somebody has to do something first. The message says what was sent so far, and what to do."""


class Lost(Exception):
    """GitHub can't be reached."""


class SignedOut(Exception):
    pass


class Refused(Exception):
    """GitHub, or Git, said no. The message is in their words."""


@dataclass
class Done:
    """What sending came to. `what` is new, update, again, second look, line or here."""
    says: str
    url: str
    what: str


@dataclass
class Pull:
    number: int
    url: str
    by: str
    branch: str
    head: str
    sent: str
    draft: bool
    quiet: bool
    files: list
    labels: list


@dataclass
class Compared:
    total: int = 0
    same: int = 0
    different: list = field(default_factory=list)      # what it is, ours, theirs
    missing: list = field(default_factory=list)
    noun: str = "figure"
    theirs: int = 0


# Talking to GitHub

def _program() -> str | None:
    """gh, from the usual places or unpacked into .civic/, which needs no installer."""
    name = "gh.exe" if os.name == "nt" else "gh"
    return shutil.which("gh") or next((str(p) for p in sorted(hand.notebook().glob("tools/*/bin/" + name))), None)


def _gh(path: str, method: str = "GET", body: dict | None = None, raw: bool = False):
    command = [_program(), "api", "--hostname", "github.com", "--method", method, path]
    command += ["--input", "-"] * (body is not None) + ["-H", "Accept: application/vnd.github.raw"] * raw
    try:
        done = subprocess.run(command, input=b"" if body is None else json.dumps(body).encode(), capture_output=True, timeout=SECONDS,
                              env={**os.environ, "GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"})
    except subprocess.TimeoutExpired:
        raise Lost from None
    if done.returncode == 0:
        return done.stdout if raw else json.loads(done.stdout or b"null")
    status = re.search(rb"HTTP (\d{3})", done.stderr)
    if done.returncode == 4 or status and status[1] == b"401":
        raise SignedOut
    try:
        said = json.loads(done.stdout)
    except ValueError:
        said = None
    if not isinstance(said, dict) or status and status[1][:1] == b"5":
        raise Lost
    errors = [e.get("message") if isinstance(e, dict) else e for e in said.get("errors") or []]
    raise Refused(". ".join(str(w).rstrip(".") for w in [said.get("message"), *errors] if w) or "it gave no reason")


def _git(*args, reach: str = "", env: dict | None = None) -> str:
    """Git's answer. With an address to reach, gh's sign-in is the only one used, and nothing can stop to ask for a password."""
    command = ["git", "-C", str(source.PLACES.parent)]
    if reach:
        # The whole address stands for itself, so a personal rule that turns https into ssh doesn't apply here.
        command += ["-c", "credential.helper=", "-c", f"credential.helper=!'{_program()}' auth git-credential",
                    "-c", f"url.{reach}.insteadOf={reach}", "-c", f"url.{reach}.pushInsteadOf={reach}"]
    try:
        done = subprocess.run([*command, *args], stdin=subprocess.DEVNULL, capture_output=True, timeout=SECONDS, encoding="utf-8", errors="replace",
                              env={**os.environ, "LC_ALL": "C", "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "", "GCM_INTERACTIVE": "never", **(env or {})})
    except subprocess.TimeoutExpired:
        raise Lost from None
    if done.returncode == 0:
        return done.stdout.strip()
    if reach and NO_NETWORK.search(done.stderr):
        raise Lost
    raise Refused(" ".join(done.stderr.split())[-600:] or f"git {args[0]} failed")


def _holds(*args) -> str:
    """The same, or "" when Git has no such thing."""
    try:
        return _git(*args)
    except Refused:
        return ""


def _folder(commit: str, name: str) -> str:
    """The fingerprint Git gives this folder in a commit, or "" when it isn't there."""
    return _holds("rev-parse", "--verify", "--quiet", f"{commit}:places/{name}")


# What this computer needs

def needs() -> tuple[dict | None, list[tuple[str, list[str]]]]:
    """Who is signed in to GitHub, and what is still missing, each with the line that fixes it here."""
    missing, me, gh = [], None, _program()
    if not shutil.which("git"):
        missing.append(("Git.", ["xcode-select --install" if sys.platform == "darwin" else _install("git", "Git.Git")]))
    elif not _holds("rev-parse", "--git-dir"):
        missing.append(("A copy of the project made by Git.", [f"git clone --depth 1 https://github.com/{github.REPO}", "Then copy your folder into its places/, at the same address."]))
    if not gh:
        missing.append(("GitHub's command, gh.", [_install("gh", "GitHub.cli"),
                                                  "Or, with no installer: unpack the file for this computer from https://github.com/cli/cli/releases/latest into .civic/tools/"]))
    elif not os.environ.get("CIVIC_HELD"):
        try:
            me = _gh("user")
        except (SignedOut, Refused):
            pass
    if me is None and not os.environ.get("CIVIC_HELD"):            # Inside the fence nobody can see the sign-in, so nothing is said about it.
        tokens = [t for t in ("GH_TOKEN", "GITHUB_TOKEN") if os.environ.get(t)]
        command = "gh" if shutil.which("gh") or not gh else f'"{gh}"'
        missing.append(("A sign-in to GitHub.", [f"First unset {' and '.join(tokens)}, which can't send this."] * bool(tokens) + [
            f"{command} auth login --hostname github.com --web",
            "It prints a short code and waits. The person opens https://github.com/login/device and types the code there. No password is typed here.",
            "No account yet? It is free: https://github.com/signup"]))
    return me, missing


def _install(name: str, windows: str) -> str:
    if os.name == "nt":
        return f"winget install --id {windows}     then open a new terminal"
    if sys.platform == "darwin":
        return f"brew install {name}" if shutil.which("brew") else f"Get it from https://github.com/{'cli/cli/releases/latest' if name == 'gh' else 'git-guides/install-git'}"
    arch = "github-cli" if name == "gh" else name
    for tool, line in (("apt", f"sudo apt install {name}"), ("dnf", f"sudo dnf install {name}"), ("pacman", f"sudo pacman -S {arch}"),
                       ("zypper", f"sudo zypper install {name}"), ("apk", f"sudo apk add {arch}"), ("brew", f"brew install {name}")):
        if shutil.which(tool):
            return line
    return "See https://github.com/cli/cli#installation" if name == "gh" else "See https://git-scm.com/downloads"


SIGNED = "The commit carries your GitHub name and the private address GitHub gives you. Your own email address isn't in it."


def _signed_by(me) -> dict:
    """A commit is public for good, so it never carries the address in this computer's Git settings."""
    address = f"{me['id']}+{me['login']}@users.noreply.github.com"
    return {f"GIT_{who}_{what}": value for who in ("AUTHOR", "COMMITTER") for what, value in (("NAME", me["login"]), ("EMAIL", address))}


# Sending

def by_itself(folder: Path) -> list[str]:
    """The command that runs a record's extract.py alone in an empty folder. [] when there is none, when it is the one on main, which
    GitHub won't run either, and when it isn't this person's own: it came with a commit, or back from GitHub with somebody's change."""
    script, name = source.PLACES.parent / ".github" / "ci" / "extract.py", f"places/{source.source_id(folder)}"
    if not (folder / "extract.py").is_file() or not script.is_file() or '"here"' not in script.read_text(encoding="utf-8"):
        return []
    ours, main = check._git("hash-object", f"--path={name}/extract.py", str(folder / "extract.py")), check.base()
    theirs = check._git("ls-tree", main, "--", f"{name}/extract.py") if main else None
    if not ours or theirs is None or ours.strip() in theirs or not check.unsent(folder):          # When Git can't say what main has, nothing runs.
        return []
    if theirs.strip() and not _wrote(folder, theirs.split()[2]):            # Main has one that this person never wrote. With one line changed it is still a stranger's.
        return []
    there = f"refs/civic/there/{source.source_id(folder)}"
    if check._git("rev-parse", "--verify", "--quiet", there):            # Something came back from GitHub. If its script was never this person's, nothing made from it runs here.
        back = check._git("ls-tree", "--object-only", there, "--", f"{name}/extract.py")
        if back is None or back.strip() and not _wrote(folder, back.strip()):
            return []
    return ["-I", ".github/ci/extract.py", "here", name]


def _theirs(folder: Path) -> str:
    """Where Git remembers every script of this record that this person wrote and tried, one name for each. Nothing else writes here."""
    return f"refs/civic/script/{source.source_id(folder)}"


def _wrote(folder: Path, blob: str) -> bool:
    return bool(check._git("rev-parse", "--verify", "--quiet", f"{_theirs(folder)}/{blob}"))


def try_script(folder: Path) -> None:
    """Run it before anything goes out. Only `send` does this, because what somebody sends is their own. `check` also runs on
    folders of strangers, and there is no closed container here."""
    command, held = by_itself(folder), os.environ.get("CIVIC_HELD")
    if not command:
        return
    if not held:            # Inside the fence nothing can be written into Git. It is tried there, too, before anybody is asked.
        mark = check._git("hash-object", "-w", str(folder / "extract.py")).strip()
        check._git("update-ref", f"{_theirs(folder)}/{mark}", mark)
    command = [sys.executable, *command]
    try:
        done = subprocess.run(not held and fence.wrap(command) or command, env=os.environ if held else fence.inside(), cwd=source.PLACES.parent, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=SECONDS)
    except (OSError, subprocess.TimeoutExpired):
        return
    if done.returncode == 1 and done.stdout.strip():
        raise Stop(f"GitHub runs your extract.py by itself, in an empty folder, so that was tried here first. {done.stdout.strip()}\n"
                   "Nothing has been sent. Make it work alone, or take it out of the folder and say in \"covers\" how the numbers were read.")


def send(result, seen, job: str = "", agent: str = "", named: bool = True, second: bool = False, also: bool = False, replace: bool = False,
         alone: bool = False, yes: bool = False) -> Done:
    """Do whatever is left to do. Raises Stop when a person is needed. `alone` means nobody is asked while it runs. Without `yes` nothing is ever posted: it says what would be."""
    s = result.source
    job = re.sub(r'["`$\\\\]', "'", job)         # It goes back into the line to run again.
    again = f"./civic send {s.id} --yes" + f' --job "{job or "no"}"' * (not second) + " --no-name" * (not named) + " --also" * also + " --replace" * replace + " --second-look" * second
    name = registry.place(s.place).name if registry.place(s.place) else "this place"
    asks = [f"Do you work for {name}, for a campaign, or for a company that sells to {name}? Any answer is fine. The reviewer will see it."] * (not job and not second)
    told = (NAMED + " To leave it off, add --no-name." if named else UNNAMED) if not second else ""
    if os.environ.get("CIVIC_OFFLINE"):
        raise Stop("CIVIC_OFFLINE is set, so nothing can be sent. Unset it, then run the same line again.")
    so_far = ["Nothing has been sent yet."]
    try:
        me, missing = needs()
        shown = _would(s, me, named) if not yes else []
        if missing or os.environ.get("CIVIC_HELD"):
            raise Stop(_not_yet(s, _ready_words(result), missing, asks, told, again, shown))
        _allowed(s)
        pulls = [p for p in _pulls() if any(str(f).startswith(f"places/{s.id}/") for f in p.files)]
        mine = next((p for p in pulls if p.by == me["login"]), None)
        theirs = next((p for p in pulls if p.by != me["login"] and not p.quiet), None)
        if theirs and not mine and not also:
            found = _compare(s, theirs)
            second = second or alone and bool(found and found.total and found.theirs)
            also = alone and not second and not (found and not found.total)
            if second and yes:
                return _second_look(s, theirs, found, me, agent)
            if not also:
                raise Stop(_offer(s, theirs, found, again))
        if second:
            raise Stop(f"Nobody else has open work on {s.id}, so there is nothing to compare. To send yours: ./civic send {s.id}")
        if asks or not yes:
            raise Stop(_not_yet(s, _ready_words(result), [], asks, told, again, shown))
        return _deliver(result, seen, me, mine, job, agent, named, replace, again, so_far, alone)
    except Lost:
        raise Stop(f"The connection to GitHub was lost. {so_far[-1]} Your work is saved here. The same line goes on from where it stopped:\n  {again}") from None
    except SignedOut:
        raise Stop(f"GitHub's sign-in has run out. {so_far[-1]} Next: gh auth login --hostname github.com --web\nThen: {again}") from None
    except Refused as error:
        raise Stop(f"{'Git' if str(error).startswith(('fatal', 'error')) else 'GitHub'} said no: {str(error).rstrip('.')}. {so_far[-1]} Your work is saved here. When that is settled, run the same line again:\n  {again}") from None


def withdraw(name: str) -> str:
    """Take back a record that hasn't gone in yet, by closing the person's own pull request. Their folder and their copy on GitHub stay."""
    if not hand._item({"id": name}):
        raise Stop(f'"{name}" isn\'t the address of a record, such as id/boise/budget.')
    pulls = f"repos/{github.REPO}/pulls"
    try:
        me, missing = needs()
        if not me:
            raise Stop("\n".join(["To take one back, sign in to GitHub first:", *(f"  {fix}" for _, fixes in missing for fix in fixes)]))
        mine = next((p for p in _pulls() if p.by == me["login"] and p.files and all(str(f).startswith(f"places/{name}/") for f in p.files)), None)
        if mine:
            _gh(f"{pulls}/{mine.number}", "PATCH", {"state": "closed"})
            return (f"Taken back. {name} won't go in: {mine.url}\nGitHub keeps the closed page, and people can still read what was in it. "
                    f"Changed your mind again? ./civic send {name}")
        try:
            _gh(f"repos/{github.REPO}/contents/places/{name}?ref=main")
        except Refused:
            raise Stop(f"You have nothing open for {name}, so there is nothing to take back.") from None
        raise Stop(f"{name} went in already, so it can't be taken back from here. Say what is wrong with it, or ask for it to come out: {WRONG_FORM}")
    except Lost:
        raise Stop(f"GitHub can't be reached, so it wasn't taken back yet. Run the same line again: ./civic send {name} --withdraw") from None
    except SignedOut:
        raise Stop(f"GitHub's sign-in has run out. Next: gh auth login --hostname github.com --web\nThen: ./civic send {name} --withdraw") from None
    except Refused as error:
        raise Stop(f"GitHub said no: {str(error).rstrip('.')}. It wasn't taken back. You can also close it yourself, at the bottom of its page.") from None


def _deliver(result, seen, me, mine, job, agent, named, replace, again, so_far, alone) -> Done:
    s = result.source
    main = f"https://github.com/{github.REPO}"
    _git("fetch", "--quiet", "--no-tags", main, "+refs/heads/main:refs/civic/main", reach=main)
    base = _git("rev-parse", "refs/civic/main")
    was, now = _folder(check.base() or "HEAD", s.id), _folder(base, s.id)
    if not now:
        _credit(s, me, named)
    tree = _tree(s, base)
    ours = _folder(tree, s.id)
    if ours == now:
        return Done(f"This is already on civic.sh, word for word, so there is nothing to send: {_page(s)}\nNext: ./civic next", _page(s), "here")
    if now and now != was:
        raise Stop(f"Somebody's work on {s.id} went in while you did yours, and sending this would undo it. Nothing has been sent.\n"
                   f"Move places/{s.id}/ out of the project. Then take the folder that is there now, and add only what is still missing: git checkout {base} -- places/{s.id}")
    fork = _fork(me)
    url, branch = f"https://github.com/{fork}", mine.branch if mine else f"add/{s.id}"
    tip = _git("ls-remote", url, f"refs/heads/{branch}", reach=url).split("\t")[0]
    if tip:
        _git("fetch", "--quiet", "--no-tags", url, f"+refs/heads/{branch}:refs/civic/there/{s.id}", reach=url)
    if not tip or _folder(tip, s.id) != ours:
        if mine and not replace and tip != _holds("rev-parse", "--verify", "--quiet", f"refs/civic/sent/{s.id}"):
            raise Stop(f"Your pull request holds a different version of this folder, changed by a reviewer or sent from another computer: {mine.url}\n"
                       f"To see what differs: git diff refs/civic/there/{s.id} -- places/{s.id}\nTo send yours over it: {again} --replace")
        if not now and not alone:
            print(NAMED.replace("Your GitHub name shows", f"Your GitHub name, {me['login']}, shows") + " --no-name leaves it off." if named else UNNAMED, flush=True)
        words = f"{_title(s, now)}\n\n{report._adds(result, registry.place(s.place))}"
        tip = _push(url, branch, tree, base, tip, words, me)
        so_far.append("Your folder is on GitHub, and the pull request isn't open yet.")
    _git("update-ref", f"refs/civic/sent/{s.id}", tip)
    page = _open(s, _title(s, now), _text(result, seen, job, agent, named), f"{me['login']}:{branch}", mine)
    there = _gh(f"repos/{github.REPO}/pulls/{page.rpartition('/')[2]}").get("state") == "open"
    hand.done_with(s.id)
    done = "Sent" if not mine else "Sent again" if len(so_far) > 1 else "Already sent, and nothing has changed since"
    done += ", and it is there" * there
    return Done(f"{done}: {page}" if alone else _ending(result, page, done, bool(now)), page, "again" if mine else "update" if now else "new")


# One line of the list of what is missing

def lists(id: str) -> Path | None:
    """registry/wanted/mn.csv for mn/spending-jobs, when that is a line of the list."""
    state = id.partition("/")[0]
    file = source.PLACES.parent / "registry" / "wanted" / f"{state}.csv"
    return file if re.fullmatch(r"[a-z]{2}/[a-z0-9-]{3,60}", id) and file.is_file() and _line_of(id, file.read_text(encoding="utf-8")) else None


def _line_of(id, text) -> str:
    """The one line about this file, or "" when there isn't exactly one."""
    found = [line for line in text.splitlines() if line.startswith(id + ",")]
    return found[0] if len(found) == 1 else ""


def send_line(id: str, agent: str = "", named: bool = True, yes: bool = False) -> Done:
    """Send what somebody found out about a file on the list. Nothing but its one line goes in, on top of the newest list."""
    file, again, root = lists(id), f"./civic send {id} --yes" + " --no-name" * (not named), source.PLACES.parent
    path = file.relative_to(root).as_posix()
    if os.environ.get("CIVIC_OFFLINE"):
        raise Stop("CIVIC_OFFLINE is set, so nothing can be sent. Unset it, then run the same line again.")
    try:
        me, missing = needs()
        if missing:
            raise Stop("\n".join([f"What you found out about {id} is saved here. To send it, this computer needs:", *(f"  {n}. {what}\n" + "\n".join(f"     {fix}" for fix in fixes) for n, (what, fixes) in enumerate(missing, 1)), f"Then: {again}"]))
        main = f"https://github.com/{github.REPO}"
        _git("fetch", "--quiet", "--no-tags", main, "+refs/heads/main:refs/civic/main", reach=main)
        base = _git("rev-parse", "refs/civic/main")
        was, ours = _git("show", f"{base}:{path}") + "\n", _line_of(id, file.read_text(encoding="utf-8"))
        theirs = _line_of(id, was)
        if not theirs:
            raise Stop(f"{id} isn't on the list any more, so there is nothing to send. Next: ./civic next")
        if ours == theirs:
            raise Stop(f"Nothing in the line about {id} is new yet. Write what you found with ./civic row {id}, then run this again.")
        done = subprocess.run([sys.executable, str(root / "civic"), "row", id, "--online"], cwd=root, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=SECONDS)
        if done.returncode:
            raise Stop(f"{(done.stdout.strip() or done.stderr.strip())[-1500:]}\nNothing has been sent.")
        if not yes:
            raise Stop(f"{done.stdout.strip()[:3000]}\n\nNothing has been sent. A page on GitHub would show this, under their GitHub name, {me['login']}. Shall I send it? When they say yes: {again}")
        tree = _tree_with(base, path, was.replace(theirs + "\n", ours + "\n"))
        fork, branch = _fork(me), f"row/{id}"
        url, title = f"https://github.com/{fork}", f"List: {id}"
        tip = _git("ls-remote", url, f"refs/heads/{branch}", reach=url).split("\t")[0]
        mine = next((p for p in _pulls() if p.by == me["login"] and p.branch == branch), None)
        if tip:
            _git("fetch", "--quiet", "--no-tags", url, f"+refs/heads/{branch}:refs/civic/there/{id}", reach=url)
        if not tip or _git("rev-parse", f"{tip}:{path}") != _git("rev-parse", f"{tree}:{path}"):
            tip = _push(url, branch, tree, base, tip, title, me)
        text = "\n\n".join([START, *[NAMELESS] * (not named), done.stdout.strip()[:20_000], "---", _made_with(agent), END])
        page = _open(None, title, text, f"{me['login']}:{branch}", mine)
        hand.done_with(id)
        return Done(f"Sent: {page}", page, "again" if mine else "line")
    except Lost:
        raise Stop(f"The connection to GitHub was lost. What you found is saved here. The same line goes on from where it stopped:\n  {again}") from None
    except SignedOut:
        raise Stop(f"GitHub's sign-in has run out. Next: gh auth login --hostname github.com --web\nThen: {again}") from None
    except Refused as error:
        raise Stop(f"GitHub said no: {str(error).rstrip('.')}. What you found is saved here. When that is settled, run the same line again:\n  {again}") from None


def _tree_with(base, path, text) -> str:
    """What is on main, with this one file changed."""
    with tempfile.TemporaryDirectory() as spare:
        index, kept = {"GIT_INDEX_FILE": str(Path(spare) / "index")}, Path(spare) / "file"
        kept.write_text(text, encoding="utf-8")
        _git("read-tree", base, env=index)
        _git("update-index", "--cacheinfo", f"100644,{_git('hash-object', '-w', str(kept))},{path}", env=index)
        return _git("write-tree", env=index)


def _ready_words(result) -> str:
    s = result.source
    amount = f"{result.figures:,} figure{'s' * (result.figures != 1)}" if result.figures else f"{len(s.entries)} dated item{'s' * (len(s.entries) != 1)}" if s.entries else "a link"
    return f"{s.id} is ready: {amount}, and nothing to fix."


def _already(s) -> list[str]:
    """Nobody should make an account first and only then hear that somebody was before them."""
    now = (hand.ask("live.json") or {}).get("now")
    sent = next((n for n in now if isinstance(n, dict) and n.get("id") == s.id and type(n.get("pull")) is int), None) if isinstance(now, list) else None
    return [f"Somebody else sent this record {hand.ago(sent.get('since'))}: https://github.com/{github.REPO}/pull/{sent['pull']}. Yours can go beside it as a second look, and that needs an account too."] if sent else []


def _would(s, me, named) -> list[str]:
    """What would be posted, for the person to read before they say yes."""
    title, files = _title(s, check.is_published(s.folder)), [name.rpartition("/")[2] for name in _files(s)]
    return ["What would be posted, for anyone to read:",
            f'  A page on GitHub: "{title}"',
            f"  It shows {'their GitHub name, ' + me['login'] if me else 'their GitHub user name'}, what the checks found, and their answer about who they work for",
            f"  The folder places/{s.id}/, with {', '.join(files[:-1]) + ' and ' * (len(files) > 1) + files[-1]}",
            f"To see how it will look on civic.sh: ./civic preview {s.place}"]


def _not_yet(s, ready, missing, asks, told, again, shown=()) -> str:
    lines = [f"{ready} Nothing has left this computer."]
    asks = [*asks, *["Shall I send it?"] * bool(shown)]
    lines += ["", *shown] if shown else []
    held = os.environ.get("CIVIC_HELD")
    lines += _already(s) if missing or held else []
    if missing:
        lines += ["", "Before it can be sent, this computer needs:"]
        for n, (what, fixes) in enumerate(missing, 1):
            lines += [f"  {n}. {what}", *(f"     {fix}" for fix in fixes)]
    if asks:
        lines += ["", "Ask the person:"] + [f"  - {a}" for a in asks]
    lines += ["", "Tell them:", f"  - {told}"] if told else []
    return "\n".join([*lines, "", "Then, with their answer:" if asks else "Then:", f"  {again}",
                      *(["It runs outside the fence, because it needs their sign-in to GitHub. If this computer has none, it says how."] if held else []),
                      f"It can wait. places/{s.id}/ stays as it is, and that line sends it any day."])


def lists_payees(s) -> bool:
    """Does this source hold a list of who got paid, whatever its folder is called?"""
    said = {s.record, *(s.meta.get("records") or []), *(m.get("record") for m in s.measures.values()), *(e["record"] for e in s.entries)}
    return "payments" in said or any(m.get("lists") == "payees" for m in s.measures.values())


def _allowed(s):
    """Two kinds of record can name private people or cover the country, so only somebody who can merge adds them."""
    payees = lists_payees(s)
    if not payees and not s.id.startswith("us/"):
        return
    if not (_gh(f"repos/{github.REPO}").get("permissions") or {}).get("push"):
        what = "Lists of payments can name private people" if payees else "National files change every place at once"
        raise Stop(f"{what}, so maintainers add them. Nothing has been sent. The link alone helps: {LINK_FORM}")


OPEN = """query($owner: String!, $name: String!, $after: String) { repository(owner: $owner, name: $name) {
  pullRequests(states: OPEN, first: 100, after: $after, orderBy: {field: CREATED_AT, direction: ASC}) { pageInfo { hasNextPage endCursor }
    nodes { number url isDraft createdAt updatedAt headRefName headRefOid author { login } labels(first: 10) { nodes { name } } files(first: 5) { nodes { path } } } } } }"""


def _pulls() -> list[Pull]:
    """Every open pull request, the oldest first, with the first files it changes."""
    owner, name = github.REPO.split("/")
    found, after = [], None
    while True:
        page = _gh("graphql", "POST", {"query": OPEN, "variables": {"owner": owner, "name": name, "after": after}})["data"]["repository"]["pullRequests"]
        for p in page["nodes"]:
            labels = [l["name"] for l in (p["labels"] or {}).get("nodes", ())]
            waiting = p["isDraft"] or "waiting on contributor" in labels
            touched = hand._when(p["updatedAt"]) or datetime.now(timezone.utc)
            found.append(Pull(int(p["number"]), f"https://github.com/{github.REPO}/pull/{int(p['number'])}", str((p["author"] or {}).get("login", "")), p["headRefName"], p["headRefOid"],
                              p["createdAt"], p["isDraft"], waiting and datetime.now(timezone.utc) - touched > QUIET, [f["path"] for f in (p["files"] or {}).get("nodes", ())], labels))
        if not page["pageInfo"]["hasNextPage"]:
            return found
        after = page["pageInfo"]["endCursor"]


def _credit(s, me, named):
    """Their name comes from the sign-in, never from typing. They can leave it off."""
    path = s.folder / "source.json"
    meta = json.loads(path.read_text(encoding="utf-8-sig"))
    wanted = me["login"] if named else None
    if meta.get("added_by") != wanted:
        meta.pop("added_by", None)
        meta.update({"added_by": wanted} if wanted else {})
        path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def _files(s) -> list[str]:
    """Only the kinds of file a source is made of. Anything else in the folder stops it, whoever put it there."""
    found = {p.relative_to(s.folder).as_posix(): p for p in sorted(s.folder.rglob("*")) if (p.is_symlink() or p.is_file()) and p.name != ".DS_Store" and "__pycache__" not in p.parts}
    odd = [name for name, p in found.items() if p.is_symlink() or not (name in check.FILES or re.fullmatch(r"figures/[a-z]+\.csv(\.gz)?", name))]
    if odd:
        raise Stop(f"These files don't belong in places/{s.id}/, so nothing has been sent: {', '.join(odd[:5])}. Move them out of the project, then run the same line again.")
    return [f"places/{s.id}/{name}" for name in found]


def _tree(s, base) -> str:
    """What is on main, with this one folder in it."""
    files = _files(s)
    with tempfile.TemporaryDirectory() as spare:
        index = {"GIT_INDEX_FILE": str(Path(spare) / "index")}
        _git("read-tree", base, env=index)
        _git("rm", "-r", "-f", "--quiet", "--cached", "--ignore-unmatch", "--", f"places/{s.id}", env=index)
        _git("add", "--force", "--", *files, env=index)
        return _git("write-tree", env=index)


def _fork(me) -> str:
    """The person's own copy on GitHub, made if there is none."""
    owner, name = github.REPO.split("/")
    if me["login"].lower() == owner.lower():
        return github.REPO
    try:
        there = _gh(f"repos/{me['login']}/{name}")
        if github.REPO.lower() in {str((there.get(k) or {}).get("full_name")).lower() for k in ("parent", "source")}:
            return there["full_name"]
    except Refused:
        pass
    made = _gh(f"repos/{github.REPO}/forks", "POST", {"default_branch_only": True})["full_name"]
    for wait in WAITS:
        try:
            _gh(f"repos/{made}/branches/main")
            return made
        except Refused:
            time.sleep(wait)
    raise Stop("GitHub is still making your copy of the project. Nothing has been sent yet. Run the same line again in a minute.")


def _push(url, branch, tree, base, tip, words, me) -> str:
    """Add one commit to the branch on GitHub. Nothing there is ever replaced: an older version stays in the branch's history."""
    inside = lambda a, b: subprocess.run(["git", "-C", str(source.PLACES.parent), "merge-base", "--is-ancestor", a, b], capture_output=True).returncode == 0
    parents = [base] if not tip or inside(tip, base) else [tip] if inside(base, tip) else [tip, base]
    commit = _git("commit-tree", tree, *(x for p in parents for x in ("-p", p)), "-m", words, env=_signed_by(me))
    for last in (False, True):
        try:
            _git("push", "--quiet", url, f"{commit}:refs/heads/{branch}", reach=url)
            return commit
        except Refused as error:
            said = str(error)
            if "workflow" in said and "scope" in said:
                raise Stop("Your copy of the project on GitHub is an old one, and bringing it up to date needs one more permission. Nothing has been sent yet.\n"
                           "Next: gh auth refresh --hostname github.com --scopes workflow\nThen run the same line again.") from None
            if last or "shallow update not allowed" not in said:
                raise
            # A copy made long ago doesn't have the commit this clone starts from, so it needs the whole history once.
            main = f"https://github.com/{github.REPO}"
            _git("fetch", "--quiet", "--no-tags", "--unshallow", main, "refs/heads/main", reach=main)


def _open(s, title, text, head, mine) -> str:
    """Open the pull request, or bring the one that is there up to date, and mark it ready."""
    pulls = f"repos/{github.REPO}/pulls"
    if not mine:
        try:
            return _gh(pulls, "POST", {"title": title, "head": head, "base": "main", "body": text, "draft": False, "maintainer_can_modify": True})["html_url"]
        except Refused as error:
            if "already exists" not in str(error):
                raise
        there = _gh(f"{pulls}?state=open&head={head}")[0]
    else:
        there = _gh(f"{pulls}/{mine.number}")
    old = there.get("body") or ""
    new = re.sub(re.escape(START) + ".*?" + re.escape(END), lambda _: text, old, count=1, flags=re.S) if START in old else f"{old}\n\n{text}".strip()
    if new != old:
        _gh(f"{pulls}/{there['number']}", "PATCH", {"title": title, "body": new})
    if there.get("draft"):
        _gh("graphql", "POST", {"query": "mutation($id: ID!) { markPullRequestReadyForReview(input: {pullRequestId: $id}) { clientMutationId } }", "variables": {"id": there["node_id"]}})
    return there["html_url"]


def _title(s, published) -> str:
    return f"{'Update' if published else 'Add'} {' '.join(str(s.meta.get('title', s.id)).split())} ({s.id})"


def _made_with(agent) -> str:
    name = agent or next((name for key, name in AGENTS.items() if os.environ.get(key)), "")
    return f"Made with {' '.join(name.split())[:60]}." if name else "The sender didn't say which agent helped."


def _text(result, seen, job, agent, named) -> str:
    body = report.text(report.data(result, seen))[:55_000]
    place = registry.place(result.source.place)
    return "\n\n".join([START, *[NAMELESS] * (not named), body, "---", _made_with(agent),
                        f"**Works for {place.name}, for a campaign, or for a company that sells to it?** {report._quote(job, 300)}", END])


# Somebody else sent it first

def _compare(s, pull) -> Compared | None:
    """Our rows beside theirs, by place, year and number. None when theirs can't be read."""
    where = f"repos/{github.REPO}/contents/places/{s.id}"
    ours = list(source.rows(s.folder, s.meta))
    found = Compared(len(ours) or len(s.entries), noun="figure" if ours or not s.entries else "item")
    try:
        sizes = {f["name"]: f["size"] for f in _gh(f"{where}?ref={pull.head}")}
        get = lambda name: _gh(f"{where}/{name}?ref={pull.head}", raw=True) if 0 < sizes.get(name, 0) < BIGGEST else b""
        table = get("figures.csv") or get("figures.csv.gz")
        rows, items = list(source.parse(table, "figures.csv")) if table else [], source.parse_entries(get("entries.csv"), "entries.csv") if "entries.csv" in sizes else []
    except (Refused, source.SourceError, TypeError, KeyError):
        return None
    found.theirs = len(rows) or len(items)
    _figures(s, ours, rows, found)
    if not ours:
        _items(s, items, found)
    return found


def _figures(s, ours, rows, found):
    key = lambda r: tuple(r[k] for k in source.KEY)
    fact = lambda r: (r["place"], r["period_type"], r["period"], check._number(r["value"]))
    theirs, mine = {key(r): r for r in rows}, {key(r) for r in ours}
    spare = Counter(fact(r) for k, r in theirs.items() if k not in mine)
    for row in ours:
        there, unit = theirs.get(key(row)), s.measures.get(row["measure"], {}).get("unit", "")
        name = ", ".join(filter(None, ("" if row["place"] == s.place else row["place"], row["category"] or s.measures.get(row["measure"], {}).get("label", row["measure"]), row["period"])))
        if there is None and spare[fact(row)] and fact(row)[3] is not None:      # They used another word for it.
            spare[fact(row)] -= 1
            found.same += 1
        elif there is None:
            found.missing.append(name)
        elif fact(there) == fact(row):
            found.same += 1
        else:
            say = lambda r: "blank" if fact(r)[3] is None else proof.money(fact(r)[3], unit)
            found.different.append((name, say(row), say(there)))


def _items(s, items, found):
    names = lambda vote, side: {entries.name_words(n)[-1] for n in vote.names.get(side, ()) if entries.name_words(n)}

    def same(a, b):
        one, two = entries.vote(a["text"]), entries.vote(b["text"])
        if not one or not two:
            return a["text"].lower().split() == b["text"].lower().split()
        sides = [(names(one, side), names(two, side)) for side in ("yes", "no")]
        return (one.yes, one.no) == (two.yes, two.no) and all(x == y for x, y in sides if x and y)

    for row in s.entries:
        near = [r for r in items if r["place"] == row["place"] and r["date"] == row["date"]]
        name = f"{row['title'][:80]}, {row['date']}"
        if any(same(row, r) for r in near):
            found.same += 1
        elif any(r["id"] == row["id"] for r in near):
            found.different.append((name, f"see {row['id']}", "not the same"))
        else:
            found.missing.append(name)


def _match_words(found, ours, theirs) -> str:
    what = "the same place, year and number" if found.noun == "figure" else "the same place, day and result"
    return f"{found.same:,} of {ours} {found.total:,} {found.noun}{'s are' if found.total != 1 else ' is'} in {theirs} too: {what}."


def _offer(s, pull, found, again) -> str:
    lines = [f"Somebody sent this record {hand.ago(pull.sent)}: {pull.url}"]
    check_it = f"Read theirs instead: follow skills/check-a-source/SKILL.md with pull request {pull.number}"
    also = f"Send yours as well, and a reviewer chooses: {again} --also"
    if found is None:
        return "\n".join([*lines, "Theirs couldn't be read, so the two weren't compared. Nothing has been sent.", "", f"  {also}", f"  {check_it}"])
    if not found.total:
        return "\n".join([*lines, "Yours is only the link, so there is nothing to add. Nothing has been sent.", "", f"  {check_it}"])
    if not found.theirs:
        return "\n".join([*lines, f"Theirs is only the link. Yours has {found.total:,} {found.noun}s, so it is worth sending. Nothing has been sent yet.", "", f"  {also}"])
    lines.append(_match_words(found, "your", "theirs"))
    lines += [f"  Different: {name}. Yours: {ours}. Theirs: {theirs}." for name, ours, theirs in found.different[:5]]
    lines += [f"  and {len(found.different) - 5:,} more that differ"] * (len(found.different) > 5)
    lines += [f"  Not in theirs: {', '.join(found.missing[:3])}" + (f", and {len(found.missing) - 3:,} more" if len(found.missing) > 3 else "")] * bool(found.missing)
    return "\n".join([*lines, "", "Two agents who read the same document apart are the best check there is. Nothing has been sent yet.",
                      f"  Post yours as a second look: ./civic send {s.id} --yes --second-look", f"  {also}"])


def _second_look(s, pull, found, me, agent) -> Done:
    if found is None or not found.total or not found.theirs:
        raise Stop(_offer(s, pull, found, f"./civic send {s.id}"))
    lines = [SECOND, "**I made this record too, and compared the two.** " + _match_words(found, "my", "this one"), ""]
    if found.different:
        lines += ["**Different**", ""] + [f"- {report._quote(name)}: here {theirs}, mine {ours}" for name, ours, theirs in found.different[:30]]
        lines += [f"- and {len(found.different) - 30:,} more"] * (len(found.different) > 30) + [""]
    if found.missing:
        lines += ["**Only in mine:** " + "; ".join(report._quote(m) for m in found.missing[:10]) + (f"; and {len(found.missing) - 10:,} more" if len(found.missing) > 10 else ""), ""]
    text = "\n".join([*lines, _made_with(agent)])
    comments = f"repos/{github.REPO}/issues"
    mine = next((c for c in _gh(f"{comments}/{pull.number}/comments?per_page=100") if str(c.get("body", "")).startswith(SECOND) and (c.get("user") or {}).get("login") == me["login"]), None)
    posted = _gh(f"{comments}/comments/{mine['id']}", "PATCH", {"body": text}) if mine else _gh(f"{comments}/{pull.number}/comments", "POST", {"body": text})
    hand.done_with(s.id)
    return Done(f"Somebody sent {s.id} first, so yours is posted beside it as a second look. {posted['html_url']}\nThat helps it go in sooner. Next: ./civic next", posted["html_url"], "second look")


# The last words

def _page(s) -> str:
    return f"{site.HOME}/{s.place}"


def _ending(result, page, done, published) -> str:
    s, live = result.source, hand.ask("live.json") or {}
    counts = live.get("counts") if isinstance(live.get("counts"), dict) else {}
    place = registry.place(s.place)
    lines = [f"{done}. {page}"]
    if result.figures or s.entries:
        lines += [f"The page changes when it goes in: {_page(s)}" if published else f"In a few minutes {place.name} shows on the map as being added: {_page(s)}",
                  "Next a machine opens the document and looks for each number. Then another agent, picked by lot, reads the document cold. "
                  + ("Votes and people in office go in one by one, so they can take longer." if s.entries else "What they clear goes in once a day.")]
    else:
        lines.append("Next a machine opens the link, and good links go in once a day. A link doesn't light the map. It gives the next person a head start.")
    hours = counts.get("hours_to_merge")
    wait = f"Lately that has taken about {_long(hours)}. " if isinstance(hours, (int, float)) and hours > 0 else ""
    lines.append(f"{wait}GitHub will email you when it is in.")
    lines += [SIGNED, f"Changed your mind? Until it goes in, this takes it back: ./civic send {s.id} --withdraw"]
    return "\n".join([*lines, "", "Tokens to spare? This takes whatever is needed most, and keeps going until you stop it: ./civic next --keep-going"])


def _long(hours) -> str:
    size, name = (hours / 24, "day") if hours >= 48 else (hours, "hour")
    count = max(1, round(size))
    return f"{count} {name}{'s' * (count != 1)}"
