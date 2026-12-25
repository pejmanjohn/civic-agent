"""What last month's round of the official websites found, so that this one can tell what is new. registry/websites.py does the visiting, without a token."""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]


def last():
    from today import last_month
    try:
        return last_month() or {}
    except (subprocess.CalledProcessError, ValueError, KeyError, zipfile.BadZipFile):
        return {}


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps(last()), encoding="utf-8")
