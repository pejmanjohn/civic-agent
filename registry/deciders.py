"""Opens the page behind every name and rule of registry/deciders.json and looks for its words.

    python3 -I registry/deciders.py --check

The names are in the Census Bureau's report on how each state's counties, towns and schools are run. The report is a PDF, so this needs
pdftotext. A name whose words are gone may not stand on a page. A rule with `record` stands on a folder of places/, which has its own check.
"""
import concurrent.futures
import html
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def text(url):
    try:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "page")
            subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "30", "--retry", "1", "-A", "civic-data-client/1.0", "-o", path, url], check=True, capture_output=True)
            if path.read_bytes()[:5] == b"%PDF-":
                read = subprocess.run(["pdftotext", "-enc", "UTF-8", path, "-"], check=True, capture_output=True).stdout.decode("utf-8", "replace")
                read = re.sub(r"-\n(?=[a-z])", "", read)
            else:
                read = html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)\b.*?</\1>", " ", path.read_text("utf-8", "replace"), flags=re.S)))
        return re.sub(r"\s+", " ", read).replace("’", "'")
    except (OSError, subprocess.CalledProcessError) as error:  # A page that can't be opened proves nothing.
        return f"error: {error}"


def proofs(part):
    if isinstance(part, dict):
        if "words" in part:
            yield part["page"], part["words"]
        for more in part.values():
            yield from proofs(more)


def check(table, places):
    wanted, bad = sorted(set(proofs(table))), 0
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        pages = dict(zip(table["pages"], pool.map(text, table["pages"].values())))
    for page, words in wanted:
        if words.replace("’", "'") not in pages[page]:
            bad += 1
            print(f"GONE  {words!r}\n      {table['pages'][page]} {pages[page][:120] if pages[page].startswith('error') else ''}")
    records = {r["record"] for part in ("bill", "sales") for r in table[part].values() if "record" in r} | set(table["state_part"].values())
    for record in sorted(r for r in records if not (places / r).is_dir()):
        bad += 1
        print(f"GONE  places/{record}")
    print(f"{len(wanted)} proofs and {len(records)} records, {bad} gone")
    return bad


if __name__ == "__main__":
    sys.exit(1 if "--check" in sys.argv and check(json.loads((HERE / "deciders.json").read_text()), HERE.parent / "places") else 0)
