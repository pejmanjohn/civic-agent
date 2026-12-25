"""Run a contributed extract.py by itself in a closed container, and say what became of it: the same tables, other numbers, or why it stopped.

python3 -I .github/ci/extract.py <repository>                        the scripts its newest commit brings, on GitHub
python3 -I .github/ci/extract.py here places/id/boise/budget         your own script, on your own computer, before you send it

The second one uses NO container: the script can do whatever you can. So it asks Git first, and runs only what you wrote yourself and haven't sent yet.
It ends with 0 when there is nothing to fix, also when the publisher's website is slow or away, or when there is no script. It ends with 1 when there is.

Its workflow has no secret and can't write anything. A stranger can change that workflow in their own copy, so what it says is believed only for a pull request
that changes one source folder and nothing else, and every word from the script is only ever quoted."""
import csv
import gzip
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections import Counter
from pathlib import Path

IMAGE = "python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76"
GIVEN = ("source.json", "proof.json", "notes.json", "corrections.csv", "extract.py")
SECONDS, PAUSE, BIGGEST = 160, 20, 200_000_000
SAID = Path("script.json")          # For the job that answers. Only there when something came out differently.
# What Python says when a website is slow, closed to GitHub's computers or away. A wrong address (404) is the script's own mistake.
NO_ANSWER = re.compile(r"timed? ?out|URLError|HTTP Error (?:403|408|429|5\d\d)|Connection(?:Reset|Refused|Aborted)|RemoteDisconnected|IncompleteRead|SSLError|name resolution|Name or service|unreachable", re.I)

# On its author's computer the table is there already, so nobody notices until it runs without it.
READS_ITS_TABLE = re.compile(r"No such file or directory: .*\b(?:figures|entries|votes)\.csv")
PASSED_ON = ("SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "SSL_CERT_FILE", "SSL_CERT_DIR", "HTTPS_PROXY", "https_proxy")


class Stopped(Exception):
    """`why` is "site", "slow", "own" or "error", and `lines` the last line it wrote."""

    def __init__(self, why, lines):
        super().__init__(why)
        self.why, self.lines = why, lines


def clean(text, most=200):
    """A line somebody else wrote. GitHub reads orders from a job's output, also from the middle of a line, so none may be left in it."""
    text = "".join(c if c.isprintable() else " " for c in text).replace("::", ": :").replace("##[", "# #[")
    return " ".join(text.split())[:most]


def run(folder):
    """Run it, or raise Stopped."""
    folder.chmod(0o777)
    script = subprocess.Popen([
        "docker", "run", "--rm", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--user=65534:65534", "--pids-limit=48", "--memory=1g", "--cpus=1", "--ulimit=fsize=200000000",
        "--tmpfs=/tmp:rw,noexec,nosuid,size=256m", "--mount", f"type=bind,src={folder.resolve()},dst=/source",
        "--workdir=/source", IMAGE, "timeout", "-k", "5", str(SECONDS), "python", "-IB", "extract.py",          # Stopped from inside, or the container would go on.
    ], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    last = subprocess.Popen(["tail", "-c", "1500"], stdin=script.stderr, stdout=subprocess.PIPE)          # However much it says, this keeps only the end.
    script.stderr.close()
    code = script.wait(timeout=SECONDS + 90)
    ended(code, last.communicate()[0])


def run_here(folder):
    """The same on its author's computer, without the container. It finds no other program there either, so a script that needs one stops here too."""
    if os.environ.get("GITHUB_ACTIONS"):              # Not CI, which computers that agents rent often have too.
        raise SystemExit("This runs a script without the closed container. Do it only with your own script, on your own computer.")
    try:
        done = subprocess.run([sys.executable, "-I", "-B", "extract.py"], cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                              timeout=SECONDS, env={"PATH": "", **{k: os.environ[k] for k in PASSED_ON if k in os.environ}})
    except subprocess.TimeoutExpired:
        return ended(124, b"")
    ended(done.returncode, done.stderr)


NOT_YOURS = "This runs only a script that you wrote yourself and haven't sent yet, and Git doesn't say that of this one. One that somebody else wrote runs in our closed container on GitHub, and nowhere else."


def yours(folder):
    """Whose is it? `./civic send` asks the same, and when Git can't say, the answer is no."""
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from engine import send, source
    folder = folder.resolve()
    return folder.is_relative_to(source.PLACES) and bool(send.by_itself(folder))


def ended(code, wrote):
    """Raise Stopped when it didn't end well."""
    said = [line for line in map(clean, wrote.decode("utf-8", "replace").splitlines()) if line][-1:] or [f"It ended with code {code} and said nothing."]
    if code == 124:
        raise Stopped("slow", [f"It took longer than {SECONDS} seconds."])
    if code == 137:
        raise Stopped("error", ["It used more than 1 GB of memory."])
    if code:
        raise Stopped("site" if NO_ANSWER.search(said[0]) else "own" if READS_ITS_TABLE.search(said[0]) else "error", said)


def scripts(root):
    changed = subprocess.check_output(["git", "-C", str(root), "diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"]).decode().split("\0")
    return [root / n for n in changed if n.startswith("places/") and n.endswith("/extract.py") and (root / n).is_file()]


def alone(folder, copy):
    """The script and its notes in a folder of their own, without the tables it has to make."""
    copy.mkdir()
    for name in GIVEN:
        if (folder / name).is_symlink():
            raise SystemExit("A source folder holds files, not links.")
        if (folder / name).is_file():
            shutil.copyfile(folder / name, copy / name)
            (copy / name).chmod(0o666)       # A script may write its notes again. The copy is thrown away.


def rows(folder, kind):
    """All rows of one kind, from every file the engine takes them from, whatever their order. Empty when there is none."""
    found, left = Counter(), BIGGEST
    if (folder / kind).is_symlink():
        raise ValueError("A table cannot be a link.")
    for path in (folder / f"{kind}.csv", folder / f"{kind}.csv.gz", *sorted((folder / kind).glob("*.csv*"))):
        if path.is_symlink():
            raise ValueError("A table cannot be a link.")
        if not path.is_file():
            continue
        with (gzip.open(path) if path.suffix == ".gz" else path.open("rb")) as stream:
            data = stream.read(left + 1)
        left -= len(data)
        if left < 0:
            raise ValueError("The tables are too large.")
        lines = csv.reader(io.StringIO(data.decode("utf-8-sig", "replace")))
        head = tuple(next(lines, ()))
        found.update(map(tuple, lines))
        found[head] = 1
    return found


def other(made, sent):
    """The first three things that differ between what the script made and what was sent. Nothing when the tables are the same."""
    said = []
    for kind in ("figures", "entries", "votes"):
        ours, theirs = rows(made, kind), rows(sent, kind)
        if ours == theirs:
            continue
        if not ours or not theirs:
            said.append(f"The script doesn't make {kind}.csv, and it is in the folder." if theirs else f"The script makes {kind}.csv, and it isn't in the folder.")
            continue
        key, extra = lambda row: row[:5], {}
        for row in sorted((ours - theirs).elements(), reverse=True):
            extra[key(row)] = row
        for row in sorted((theirs - ours).elements())[:3]:
            twin = extra.pop(key(row), None)
            said.append(f"{', '.join(filter(None, key(row)))}: " + (f"{', '.join(row[5:7])} in the folder, {', '.join(twin[5:7])} from the script." if twin else "in the folder, and not from the script."))
        said += [f"{', '.join(filter(None, k))}: from the script, and not in the folder." for k in sorted(extra)[:3]]
    return [clean(line) for line in said[:3]]


def tried(script, run):
    """("same", []) or why not. On GitHub after a second try when it stopped, because most often a website didn't answer in time."""
    for again in (True, False) if run is not run_here else (False,):
        with tempfile.TemporaryDirectory() as temp:
            copy = Path(temp) / "source"
            alone(script.parent, copy)
            try:
                run(copy)
                found = other(copy, script.parent)
                return ("numbers", found) if found else ("same", [])
            except Stopped as stopped:
                if not again:
                    return stopped.why, stopped.lines
            except (ValueError, OSError, EOFError, csv.Error) as error:
                return "error", [clean(str(error))]
        time.sleep(PAUSE)
    return None


WORDS = {"same": "The same tables came out.", "site": "The publisher's website didn't answer. That isn't the author's fault, and it doesn't hold the record back.",
         "numbers": "It made other numbers than the ones in the folder.", "slow": "It didn't finish in time here. That doesn't hold the record back.", "error": "It stopped before it was done.",
         "own": "It reads the table that it has to make, so it can't run by itself. Leave the script out, or keep what it needs in proof.json."}


def main(found, run):
    why, lines = "same", []
    for script in found:
        why, lines = tried(script, run)
        if why != "same":
            break
    print("\n".join([WORDS[why], *("  | " + line for line in lines)]))
    if found and run is not run_here:              # Also when it made the same tables. A job that never started ends well, too, and leaves nothing.
        SAID.write_text(json.dumps({"why": why, "lines": lines}))
    if why in ("numbers", "own", "error"):
        raise SystemExit(1)


def here(folder):
    """The only way a script runs without the container."""
    mine = folder / "extract.py"
    if not mine.is_file():
        print("There is no extract.py here, so there is nothing to run.")
    elif yours(folder):
        main([mine], run_here)
    else:
        print(NOT_YOURS)
        raise SystemExit(2)


if __name__ == "__main__":
    if sys.argv[1] == "here":
        here(Path(sys.argv[2]))
    else:
        main(scripts(Path(sys.argv[1])), run)
