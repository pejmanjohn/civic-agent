"""Run a contributed extract.py by itself in a closed container, and compare what it makes with the tables in the folder. Its workflow has no secret and
can't write anything. A stranger can change that workflow in their own copy, so the check from main refuses any pull request that does."""
import hashlib
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

IMAGE = "python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76"
TABLES = ("figures.csv", "entries.csv", "figures.csv.gz")
SECONDS, PAUSE = 160, 20
GIVEN = ("source.json", "proof.json", "notes.json", "corrections.csv", "extract.py")


class Stopped(Exception):
    pass


def digest(folders):
    result = hashlib.sha256()
    for i, folder in enumerate(folders):
        for name in TABLES:
            file = folder / name
            if file.is_symlink():
                raise ValueError("A table cannot be a link.")
            if file.is_file():
                result.update(f"{i}/{name}".encode())
                with file.open("rb") as data:
                    result.update(hashlib.file_digest(data, "sha256").digest())
    return result.hexdigest()


def run(folder):
    """Run it, or raise Stopped with the last of what it said. That is somebody else's text, so it is only ever printed line by line behind a mark."""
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
    said = last.communicate()[0].decode("utf-8", "replace")
    if code != 0:
        why = f"It took longer than {SECONDS} seconds." if code == 124 else "It used more than 1 GB of memory." if code == 137 else f"It ended with code {code}."
        raise Stopped("\n".join([why, *("  | " + "".join(c if c.isprintable() else " " for c in line) for line in said.splitlines()[-8:])]))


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


def main(root):
    for script in scripts(root):
        for again in (True, False):
            with tempfile.TemporaryDirectory() as temp:
                copy = Path(temp) / "source"
                alone(script.parent, copy)
                try:
                    run(copy)
                except Stopped as why:
                    print(why, flush=True)
                    if not again:
                        raise SystemExit("extract.py stopped twice before it was done. Run it in an empty folder with only the files beside it. "
                                         "If it works there, the website didn't answer GitHub. Push again later.") from None
                    time.sleep(PAUSE)          # Most often a website didn't answer in time, and the second try works.
                    continue
                if digest([copy]) != digest([script.parent]):
                    raise SystemExit("Run extract.py in a clean source folder. Save the exact files it creates.")
                break
        print("The same tables came out.")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
