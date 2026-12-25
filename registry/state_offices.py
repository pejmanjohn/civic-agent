"""Which office of each state keeps what, as USA.gov lists them, and each state's tax office from the page USA.gov sends people to.

    python3 -I registry/state_offices.py            reads the pages and writes registry/state-offices.json
    python3 -I registry/state_offices.py --check    opens the page behind every row of registry/offices.json and looks for its words

Nothing but these pages may name an office. A state whose page has no such link has no such row.
"""
import concurrent.futures
import csv
import datetime
import html
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGE = "https://www.usa.gov/states/"
TAXES = "https://taxadmin.org/fta-members/"
# What USA.gov calls each office, in the order that counts. The first link that fits is it.
KINDS = {
    "vehicles": r"motor vehicle|driver|\bDMV\b|licens",
    "elections": r"election|voting",
    "health": r"^(?!.*(?:mental|behavioral|animal|social and)).*\bhealth\b",
    "corrections": r"correction|prison",
    "consumer": r"consumer",
    "education": r"education|public instruction",
    "social": r"social services|human services|children|family|economic security|welfare",
    "attorney": r"^(?!.*(?:district|united states)).*attorney general",
}
SPACE = re.compile(r"\s+")


def fetch(url):
    # Python's own list of trusted certificates lacks four of these sites. The system's has them all.
    got = subprocess.run(["curl", "-q", "-fsSL", "--proto", "=https", "--max-time", "40", "--retry", "2", "-A", "civic-data-client/1.0", url], capture_output=True, check=True)
    return got.stdout.decode("utf-8", "replace")


def plain(markup):
    return SPACE.sub(" ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<(script|style)\b.*?</\1>", " ", markup, flags=re.S)))).strip()


def links(markup):
    for url, words in re.findall(r'<a [^>]*href="(https?://[^"]+)"[^>]*>(.*?)</a>', markup, re.S):
        yield plain(words), html.unescape(url)


def offices(name):
    slug = re.sub(r"[ .]+", "-", name.lower()).strip("-")
    url = PAGE + slug
    # The menus and the buttons to share the page are around the list.
    main = re.search(r"State agencies.*?SHARE THIS PAGE|<main.*?</main>", fetch(url), re.S).group(0)
    found = [(words, link) for words, link in links(main) if not re.search(r"facebook|x\.com/|usa\.gov|childcare\.gov", link)]
    out = {}
    for kind, words in KINDS.items():
        one = next(((n, u.rstrip("#")) for n, u in found if re.search(words, n, re.I)), None)
        # Two farm departments have consumers in their names, and complaints go to the attorney general. Florida's takes them.
        if one and not (kind == "consumer" and "Agriculture and Consumer" in one[0] and name != "Florida"):
            out[kind] = {"name": one[0], "url": one[1]}
    return url, out


def read(states):
    out = {}
    taxes = [(words, link) for words, link in links(fetch(TAXES)) if re.search(r"revenue|tax|finance|treasury|comptroller", words, re.I) and "taxadmin.org" not in link]
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        for (id, name), (url, has) in zip(states.items(), pool.map(offices, states.values())):
            tax = next(((n, u) for n, u in taxes if re.search(rf"(?<!West ){re.escape(name)}\b", n)), None)
            if tax:
                has["taxes"] = {"name": tax[0], "url": tax[1], "proof": TAXES}
            out[id] = {"page": url, "offices": has}
    return out


def check(rows):
    """Every row stands on words of a page. If they are gone, so is the row's right to name anybody."""
    wanted = sorted({(r["proof"], r["words"]) for of in rows.values() for r in of if "words" in r})
    pages = {}
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        for url, text in zip(sorted({u for u, _ in wanted}), pool.map(opened, sorted({u for u, _ in wanted}))):
            pages[url] = text
    bad = 0
    for url, words in wanted:
        if words not in pages[url]:
            bad += 1
            print(f"GONE  {words!r}\n      {url} {pages[url][:80] if pages[url].startswith('error') else ''}")
    print(f"{len(wanted)} proofs, {bad} gone")
    return bad


def opened(url):
    try:
        return plain(fetch(url)).replace("’", "'")
    except Exception as error:  # A page that can't be opened proves nothing.
        return f"error: {error}"


if __name__ == "__main__":
    if "--check" in sys.argv:
        sys.exit(1 if check(json.loads((HERE / "offices.json").read_text())) else 0)
    names = {}
    for path in sorted(HERE.glob("??.csv")):
        for place in csv.DictReader(path.open(encoding="utf-8")):
            if place["kind"] == "state":
                names[place["id"]] = place["name"]
    result = {"read_on": datetime.date.today().isoformat(), "states": read(names)}
    (HERE / "state-offices.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
    print({k: sum(k in s["offices"] for s in result["states"].values()) for k in [*KINDS, "taxes"]})
