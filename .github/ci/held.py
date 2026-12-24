"""Take the records the owner is holding out of this copy before anything is built. The folder in main stays."""
import shutil
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import ledger
from engine import source

if __name__ == "__main__":
    for name in ledger.held(ledger.newest()):
        folder = source.PLACES / name
        if source.SOURCE_NAME.fullmatch(folder.name) and (folder / "source.json").is_file() and folder.resolve().is_relative_to(source.PLACES):
            shutil.rmtree(folder)
            print("Held back:", name)
