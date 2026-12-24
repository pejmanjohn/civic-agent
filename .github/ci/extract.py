import hashlib
import os
import subprocess
from pathlib import Path

IMAGE = "python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76"
TABLES = ("figures.csv", "entries.csv", "figures.csv.gz")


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


if __name__ == "__main__":
    inputs = sorted(Path("inputs").iterdir())
    for folder in inputs:
        run(folder)
    with open(os.environ["GITHUB_OUTPUT"], "a") as output:
        print("digest=" + digest(inputs), file=output)
