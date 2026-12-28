"""Until somebody says yes to posting, the operating system holds ./civic to its own folder. This file and ./civic are the only
ones that run outside that fence before then, so they are the two to read. Every other file here runs inside it.

When a town is held, the launcher checks nearby civic-agent journals for unfinished work after the command exits.
Inside it, the program can
- read this project, the computer's own programs, and a file that is named in the command
- write records, in places/ and registry/wanted/ of this project, and its own notes, in four folders of .civic/
- open pages on the internet
It can't read your files, start an app, or get at your passwords, and it never sees what your terminal knows, such as keys. It
can't change this code, or write down that you said yes. macOS has this built in. Linux needs bubblewrap, and there it can still
reach a server that runs on this computer. Windows has nothing like it, and there the program runs as any other."""
import json
import os
import re
import platform
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLONE = ROOT.parents[2] if ROOT.parent.name == "work" and ROOT.parents[1].name == ".civic" else ROOT            # A loop works in copies inside the clone.
OURS = CLONE / ".civic"
# These use the person's sign-in to GitHub, or build the whole site. Everything else stays inside.
OUTSIDE = {"send": {"--yes", "--withdraw"}, "read": {"--send"}, "ready": {"--send"}, "next": {"--keep-going", "--stop", "--failed", "--skip"}, "build": {""}}
SYSTEM = ("/usr", "/bin", "/sbin", "/lib", "/lib64", "/opt", "/nix/store", "/etc", "/private/etc", "/System", "/Library/Developer", "/Library/Frameworks", "/Library/Apple", "/private/var/db", "/private/var/select",
          "/Applications/Xcode.app", "/run/systemd/resolve")
PRIVATE = ("/opt/homebrew/var", "/usr/local/var")            # Where Homebrew's programs keep what they hold for you.
ENV = re.compile(r"PATH|LANG|LC_\w+|TERM|TZ|NO_COLOR|CIVIC_\w+|SSL_CERT_FILE|CLAUDECODE|CODEX_THREAD_ID|CODEX_SANDBOX(_NETWORK_DISABLED)?|GEMINI_CLI|CURSOR_AGENT")


def start(argv):
    """The exit code of this command inside the fence. None means that it runs outside: it posts, or this computer has no fence."""
    os.environ.setdefault("CIVIC_CACHE", str(cache()))
    if os.environ.get("CIVIC_HELD"):            # This is the inside.
        return None
    posting = argv[:1] == ["next"] and "--post" in argv and "--yes" in argv
    if posting or os.environ.get("CI") or not argv or argv[0] in OUTSIDE and OUTSIDE[argv[0]] & {*argv, ""} or argv[0] == "send" and ROOT != CLONE:
        no_links()
        return None
    began, held = time.time(), wrap([sys.executable, "-s", "-E", "-X", f"pycache_prefix={OURS / 'home' / 'python'}", str(ROOT / "civic"), *argv], argv)
    if not held:
        return None
    code = subprocess.run(held, env=inside(), cwd=os.getcwd(), pass_fds=[file.fileno() for file in PASSED]).returncode
    if argv[0] == "next" and "--build" in argv and not code:
        request = OURS / "desk" / "nearby"
        try:
            if request.stat().st_mtime >= began:
                earlier(ROOT, _local_file(request, 200))
        except OSError:
            pass
    if argv[0] == "preview" and not code and "--quiet" not in argv and ROOT == CLONE:            # A browser can only be opened from out here.
        for page in (OURS / "tmp" / "civic-preview").glob("*.html"):
            if page.stat().st_mtime >= began and not page.is_symlink():
                webbrowser.open(page.as_uri())
    return code


def _local_file(path, limit):
    """Only a small regular file at this exact location. A missing or damaged journal is no reason to stop."""
    try:
        if path.resolve() != path or not path.is_file() or path.stat().st_size > limit:
            return ""
        with open(os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0)), encoding="utf-8") as file:
            return file.read(limit)
    except (OSError, RuntimeError, UnicodeError):
        return ""


def earlier(root, town):
    """After a busy town, show the location and ready record ids only on this terminal. Nothing goes back inside."""
    if not re.fullmatch(r"[a-z]{2}(?:/[a-z0-9-]+){1,3}", town):
        return
    here = root.parent
    candidates = {root / "civic-agent", here / "civic-agent", here.parent / "civic-agent"}
    try:
        candidates.update(p / "civic-agent" for p in here.parent.iterdir() if p.is_dir() and not p.is_symlink() and not p.name.startswith("."))
    except OSError:
        pass
    for folder in sorted(candidates - {root}):
        saved, ready = "", set()
        for line in _local_file(folder / ".civic/desk/journal.jsonl", 4_000_000).splitlines():
            try:
                event = json.loads(line)
            except (ValueError, RecursionError):
                continue
            if not isinstance(event, dict):
                continue
            action, key = event.get("do"), event.get("key")
            if action in ("start", "stop"):
                saved = ""
                keep = event.get("keep")
                ready = {id for id in ready if isinstance(keep, list) and id in keep}
            elif action == "reserve":
                saved = event.get("town")
            elif isinstance(key, str) and re.fullmatch(re.escape(town) + r"/[a-z0-9-]{1,80}", key):
                if action == "ready":
                    ready.add(key)
                elif action in ("done", "failed", "skipped"):
                    ready.discard(key)
        if saved == town:
            print(f"Earlier copy for {town} in {json.dumps(str(folder))}. Finished here: {', '.join(sorted(ready)) or 'none yet'}.")
            print("If this is your copy, continue there with ./civic next --build.")


def git_itself():
    """The folder of the real program. On a Mac /usr/bin/git only finds it, by files that nothing inside can read."""
    found = subprocess.run(["git", "--exec-path"], capture_output=True, text=True).stdout.strip() if shutil.which("git") else ""
    return found if found and (Path(found) / "git").is_file() else ""


def wrap(command, names=()):
    """The same command inside the fence, or None when this computer has none."""
    # Its notes, its downloads and the records. Never .civic itself: the journal there holds the person's yes, and tools/ and work/ hold code that runs outside.
    write = [*(OURS / name for name in ("tmp", "home", "desk", "match")), *([OURS / "cache"] if cache() == OURS / "cache" else []), ROOT / ".civic" / "desk", ROOT / "places", ROOT / "registry" / "wanted"]
    for folder in write:
        folder.mkdir(parents=True, exist_ok=True)
        if folder.resolve() != folder:
            sys.exit(f"{folder} leads to {folder.resolve()}, and nothing here makes such a link. Look what it is, and take it out. Nothing was run.")
    if not (OURS / ".gitignore").is_file():
        (OURS / ".gitignore").write_text("*\n", encoding="utf-8")
    if cache() not in write:
        cache().mkdir(parents=True, exist_ok=True)
        write.append(cache().resolve())
    git = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "--git-common-dir"], capture_output=True, text=True).stdout.strip() if shutil.which("git") else ""
    tools = [Path(found).parent for found in map(shutil.which, ("git", "pdftotext")) if found] + [Path(git_itself())] * bool(git_itself())
    named = [p for p in (Path(n).expanduser() for n in [*names, os.environ.get("SSL_CERT_FILE", "")] if n) if p.is_file()]            # A file, and never a folder.
    read = [Path(sys.base_prefix), Path(sys.prefix), Path(sys.executable).parent, *tools, CLONE, *([ROOT / git] if git else []), *named, *write]
    # By its own name and by the one it leads to: /bin is only another name for /usr/bin on most computers.
    read = list(dict.fromkeys(q for p in [*map(Path, SYSTEM), *read] if p.exists() for q in (Path(os.path.abspath(p)), p.resolve())))
    if any(p in (Path.home().resolve(), *Path.home().resolve().parents) for p in read):            # Then it could read everything of yours, and this would be no fence.
        return None
    return _mac(command, read, write) if sys.platform == "darwin" else _linux(command, read, write) if sys.platform == "linux" else None


PASSED = []            # What bubblewrap reads from us, and nothing else that happens to be open.


def _mac(command, read, write):
    here = lambda paths: " ".join(f"(subpath {json.dumps(str(p), ensure_ascii=False)})" for p in paths)
    rules = ["(version 1)(deny default)(allow process-fork process-exec sysctl-read system-socket file-read-metadata)(allow signal process-info* (target same-sandbox))",
             '(allow file-read* (literal "/") (literal "/dev/null") (literal "/dev/zero") (literal "/dev/random") (literal "/dev/urandom") (literal "/dev/tty") (subpath "/dev/fd"))',
             f"(allow file-read* {here(read)})(deny file-read* {here(PRIVATE)})",
             f'(allow file-write* (literal "/dev/null") (literal "/dev/tty") (subpath "/dev/fd") {here(write)})',
             # The folders themselves stay where they are. Otherwise a link could stand in the place of one the next time.
             f"(deny file-write-create file-write-unlink {here(write).replace('(subpath', '(literal')})",
             '(allow ipc-posix-sem (ipc-posix-name-prefix "/mp-"))',            # Python counts its helpers by such a name. Without it, ./civic can't check many records side by side.
             '(allow network-outbound (remote tcp "*:443") (remote tcp "*:80") (literal "/private/var/run/mDNSResponder"))(deny network-outbound (remote ip "localhost:*"))']
    fence = ["/usr/bin/sandbox-exec", "-p"]
    # Inside another program's sandbox it refuses, and then that one holds.
    return [*fence, "".join(rules), *command] if subprocess.run([*fence, "(version 1)(allow default)", "/usr/bin/true"], capture_output=True).returncode == 0 else None


def _linux(command, read, write):
    fence = ["bwrap", "--unshare-all", "--share-net", "--die-with-parent", "--new-session", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp"]
    for p in read:
        fence += ["--ro-bind", str(p), str(p)]
    for p in PRIVATE:
        fence += ["--tmpfs", p] * Path(p).is_dir()
    for p in write:
        fence += ["--bind", str(p), str(p)]
    fence += ["--dir", os.getcwd(), "--chdir", os.getcwd()]            # Started from another folder, it sees an empty one by that name.
    if not shutil.which("bwrap") or subprocess.run([*fence, "true"], capture_output=True).returncode:
        return None
    if platform.machine() not in SOCKET:            # Its files are held there, too. Only a program of the desktop could still be reached.
        return [*fence, *command]
    rules = tempfile.TemporaryFile()            # bubblewrap reads it from this number, and it is gone when this program ends.
    rules.write(_no_sockets(*SOCKET[platform.machine()]))
    rules.seek(0)
    PASSED[:] = [rules]
    return [fence[0], "--seccomp", str(rules.fileno()), *fence[1:], *command]


SOCKET = {"x86_64": (0xC000003E, 41), "aarch64": (0xC00000B7, 198)}            # What Linux calls each kind of computer, and the number of its call for a socket.


def _no_sockets(kind, number):
    """Rules for Linux in its own form, five numbers each. Programs of one computer talk through "Unix sockets": the desktop, the keyring, whatever starts other programs. So no such socket opens."""
    load, equal, above, end, refuse, allow = 0x20, 0x15, 0x35, 0x06, 0x00050001, 0x7FFF0000
    rules = [(load, 0, 0, 4), (equal, 0, 6, kind), (load, 0, 0, 0), (above, 4, 0, 0x40000000), (equal, 3, 0, 425), (equal, 0, 3, number), (load, 0, 0, 16), (equal, 0, 1, 1), (end, 0, 0, refuse), (end, 0, 0, allow)]
    return b"".join(struct.pack("HBBI", *rule) for rule in rules)


def inside():
    """What the program is told. No key and no name of yours is in it."""
    return {**{k: v for k, v in os.environ.items() if ENV.fullmatch(k)}, "PATH": os.pathsep.join(filter(None, [git_itself(), os.environ.get("PATH", "")])), "HOME": str(OURS / "home"), "TMPDIR": str(OURS / "tmp"), "GIT_OPTIONAL_LOCKS": "0", "CIVIC_HELD": "macOS" if sys.platform == "darwin" else "Linux"}


def cache():
    """Downloads stay in the project, so deleting its folder deletes everything. A computer that has a folder from before goes on with it."""
    before = Path.home() / ".cache" / "civic"
    return Path(os.environ.get("CIVIC_CACHE") or (before if before.is_dir() else OURS / "cache"))


def no_links():
    """Nothing here makes a link in its notes or its records. One that is there could lead a command that runs outside to a file of yours."""
    def stop(error):
        if not isinstance(error, FileNotFoundError):
            sys.exit(f"{error.filename} can't be looked through ({error.strerror}). Nothing was run.")
    for place in (OURS / "desk", OURS / "match", *(root / name for root in (CLONE, *OURS.glob("work/*")) for name in (".civic/desk", "places", "registry/wanted"))):
        for folder, folders, files in os.walk(place, onerror=stop):
            for path in (Path(folder), *(Path(folder) / name for name in folders + files)):
                if path.is_symlink():
                    sys.exit(f"{path} is a link, and nothing here makes one. Look where it leads, and take it out. Nothing was run.")
