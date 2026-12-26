"""What last month's round of the official websites found, so that this one can tell what is new, and the websites that people sent, so that they are looked at, too.
registry/websites.py does the visiting, without a token."""
import json
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]


def sent():
    """{place: website}, as the towns' pages show them now."""
    import addresses
    import sites
    try:
        return sites.proven(addresses.ask(addresses.LIVE))
    except (addresses.download.DownloadError, ValueError):
        return {}


def last():
    from today import last_month
    try:
        return last_month() or {}
    except (subprocess.CalledProcessError, ValueError, KeyError, zipfile.BadZipFile):
        return {}


if __name__ == "__main__":
    Path(sys.argv[1]).write_text(json.dumps({**last(), "asked": sent()}), encoding="utf-8")
