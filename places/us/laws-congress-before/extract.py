"""Rebuild this folder: the votes that passed or failed a bill in the three Congresses before this one, 2019 to 2025.

    python3 -I extract.py [cache folder] [folder to write to]

They don't change any more. The work is done by the script beside it, in us/laws-congress.
"""
import runpy
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if len(sys.argv) < 2:
    sys.argv.append(str(Path.home() / ".cache" / "civic" / "downloads" / "laws-congress"))

if __name__ == "__main__":
    runpy.run_path(str(HERE.parent / "laws-congress" / "extract.py"))["main"](["116", "117", "118"], Path(sys.argv[2]) if len(sys.argv) > 2 else HERE, False)
