"""Run a contributed extract.py by itself in a closed container, and compare what it makes with the tables in the folder. Its workflow has no secret and
can't write anything. A stranger can change that workflow in their own copy, so the check from main refuses any pull request that does."""
import hashlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

IMAGE = "python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76"
TABLES = ("figures.csv", "entries.csv", "figures.csv.gz")
GIVEN = ("source.json", "proof.json", "notes.json", "corrections.csv", "extract.py")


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
    folder.chmod(0o777)
    subprocess.run([
        "docker", "run", "--rm", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges",
        "--user=65534:65534", "--pids-limit=48", "--memory=1g", "--cpus=1", "--ulimit=fsize=200000000",
        "--tmpfs=/tmp:rw,noexec,nosuid,size=256m", "--mount", f"type=bind,src={folder.resolve()},dst=/source",
        "--workdir=/source", IMAGE, "python", "-IB", "extract.py",
    ], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True, timeout=160)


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
        with tempfile.TemporaryDirectory() as temp:
            copy = Path(temp) / "source"
            alone(script.parent, copy)
            try:
                run(copy)
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                raise SystemExit("extract.py stopped before it was done. Run it in an empty folder with only the files beside it.") from None
            if digest([copy]) != digest([script.parent]):
                raise SystemExit("Run extract.py in a clean source folder. Save the exact files it creates.")
        print("The same tables came out.")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
