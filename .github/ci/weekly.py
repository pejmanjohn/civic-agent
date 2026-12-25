"""Once a week: open every published document again, look for our numbers in it, and see whether its government has published something new.
The result is one small file, which "Today" reads. It writes nothing on GitHub."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import time
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import unquote, urldefrag, urljoin, urlsplit

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
import ledger
from engine import check, documents, download, registry, renew, rows, source, wanted
from ledger import stamp
from read import by_a_program

LIST = 25 * 60             # Seconds for the lines of the list.
LARGEST = 150_000_000      # Bytes of one file.
ENOUGH = 70 * 60           # Seconds. What isn't reached this week comes first the next.
GONE = {"online-" + r for r in ("place", "number", "column", "words", "page", "replay", "entry", "side", "kind")}
FILES = re.compile(r"\.(?:pdf|xlsx?|csv|zip|docx?|ods|json)(?:$|[?#])", re.I)
LINKS = re.compile(rb"""href\s*=\s*["']?([^"'\s>]{1,2000})""", re.I)


def lines_left():
    """For the writer: the lines as the newest run saw them, or None when there is no run yet."""
    from today import last_week
    return (last_week() or {}).get("lines")


def renewals_left():
    """The records whose next file is out, and that the program couldn't bring in: [{"id", "file"}]. None when the weekly job hasn't run yet."""
    from today import WEEKLY, left
    return left(WEEKLY, "newer", stuck)


def stuck(found):
    """Only a record we have, and an address on a website that its proof uses already. The job that wrote them had visited strangers, and agents will open what is here."""
    def good(one):
        id, file = (one.get("id"), one.get("file")) if type(one) is dict else (None, None)
        if type(id) is not str or type(file) is not str or not re.fullmatch(r"[a-z]{2}(?:/[a-z0-9-]+){1,3}", id) or len(file) > 500 or download.address_problem(file) or rows._orders(file):
            return False
        proof = source.PLACES / id / "proof.json"
        return proof.is_file() and check._host(file) in renew.hosts(json.loads(proof.read_text(encoding="utf-8")))
    return [{"id": one["id"], "file": one["file"]} for one in found if good(one)] if type(found) is list else []


def proven(name):
    """What a new look at the documents says: {"changed", "gone", "looked", "shut"}. The checker is the one contributions go through."""
    try:
        done = subprocess.run(["./civic", "check", "--online", "--json", name], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=900)
        result = json.loads(done.stdout)["sources"][0]
    except (subprocess.TimeoutExpired, ValueError, KeyError, IndexError):
        return {"shut": True}
    rules = [(f["level"], f["rule"], f["says"]) for f in result["findings"]]
    s = source.read(source.PLACES / name, figures=False)
    looked = len(s.proof.get("checks") or []) + len(s.proof.get("totals") or []) + len(s.entries)
    if s.proof.get("replay"):
        looked = max(looked, result["figures"])
    more = sum(int(m[1].replace(",", "")) for level, rule, says in rules if rule in GONE and level == "fix" for m in [re.search(r"\(([\d,]+) more like this\.\)", says)] if m)
    return {"changed": ("fix", "online-document") in {r[:2] for r in rules}, "gone": sum(level == "fix" and rule in GONE for level, rule, _ in rules) + more,
            "looked": looked, "shut": any(level == "look" and rule in ("online-document", "online-link", "online-unread") for level, rule, _ in rules)}


def files_on(url):
    """The documents a publisher's page links to on its own website, or None when it can't be read."""
    with tempfile.TemporaryDirectory() as folder:
        try:
            got = download.read(url, Path(folder), limit=20_000_000, seconds=40)
            if documents.kind(got.path) != "html":
                return None
            page = got.path.read_bytes()
        except (download.DownloadError, documents.CannotRead, OSError):
            return None
    site = lambda address: ".".join((urlsplit(address).hostname or "").split(".")[-2:])
    found = {urldefrag(urljoin(got.url, raw.decode("utf-8", "replace").replace("&amp;", "&")))[0] for raw in LINKS.findall(page)[:5000]}
    return sorted(f for f in found if FILES.search(f) and not download.address_problem(f) and site(f) == site(got.url))[:1000]


def short(address):
    return hashlib.sha256(address.encode()).hexdigest()[:12]


def title(address):
    """The name of a file somebody else chose. Whoever shows it has to quote it."""
    return re.sub(r"[^\w .()-]", " ", unquote(urlsplit(address).path.rsplit("/", 1)[-1]))[:80]


def look(name, before):
    s = source.read(source.PLACES / name, figures=False)
    due = s.meta.get("next") or ""
    found = {**proven(name), "due": due if due and due <= ledger.now().date().isoformat() else ""}
    used = {d.get("url") for d in s.proof.get("documents") or []}
    there = files_on(s.meta["url"])
    links = before.get("links") if there is None else [short(a) for a in there]
    if there is not None and before.get("links") is not None:
        found["new"] = [title(a) for a in there if short(a) not in set(before["links"]) and a not in used][:10]
    return {**found, "links": links, "at": stamp(ledger.now())}


def review(before, seconds=ENOUGH):
    """Every source, the one that has waited longest first. What the time doesn't reach keeps what was said before."""
    ends, old = time.monotonic() + seconds, before.get("sources", {})
    # A council's own daily run asks its system again. Four of us at once would get everybody refused there.
    names = sorted((source.source_id(f) for f in source.folders() if not by_a_program(f)), key=lambda n: (old.get(n, {}).get("at", ""), n))

    def one(name):
        if time.monotonic() > ends:
            return old.get(name)
        try:
            return look(name, old.get(name, {}))
        except (source.SourceError, KeyError, ValueError, OSError):
            return {"shut": True, "at": stamp(ledger.now())}

    with ThreadPoolExecutor(4) as pool:
        found = dict(zip(names, pool.map(one, names)))
    return {"at": stamp(ledger.now()), "sources": {name: said for name, said in found.items() if said}}


def lines(before, seconds=LIST):
    """Every open line of the list: do its page and its file open, and is the file still the same? {"mn/spending": {"seen": its fingerprint or "", "misses": weeks in a row}}"""
    ends, old, sites = time.monotonic() + seconds, before.get("lines") or {}, defaultdict(list)
    for state in registry.states():
        for row in wanted.rows(state) if (wanted.FOLDER / f"{state}.csv").is_file() else ():
            if row["access"] == "open":
                sites[urlsplit(row["url"]).hostname].append(row)

    def one(row):
        was = old.get(row["source"], {"seen": "", "misses": 0})
        seen, misses = was["seen"], 0
        with tempfile.TemporaryDirectory() as folder:
            for url in filter(None, (row["url"], row["file"])):
                try:
                    got = download.read(url, Path(folder), limit=LARGEST, seconds=60)
                    seen = got.sha256 if url == row["file"] else seen
                except download.DownloadError as error:              # A site that is slow, or that keeps programs out, isn't gone. One too large is there.
                    if re.search(r"answered with error (?:404|410)$|^there is no website", str(error)):
                        misses = was["misses"] + 1
        return {"seen": seen, "misses": misses}

    def site(rows):              # One after the other, so nobody's website is asked four things at once.
        return {row["source"]: one(row) if time.monotonic() < ends else old.get(row["source"]) for row in rows}

    # Those that were left over last week come first.
    todo = sorted(sites.values(), key=lambda rows: all(r["source"] in old for r in rows))
    with ThreadPoolExecutor(6) as pool:
        return {id: said for found in pool.map(site, todo) for id, said in found.items() if said}


def last():
    """What the run before this one left, so a new link can be told from an old one."""
    from today import last_week
    try:
        return last_week() or {}
    except (subprocess.CalledProcessError, ValueError, KeyError, zipfile.BadZipFile):
        return {}


if __name__ == "__main__":
    if sys.argv[1] == "before":
        Path(sys.argv[2]).write_text(json.dumps(last()), encoding="utf-8")
    else:
        old = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        found = review(old)
        Path(sys.argv[2]).write_text(json.dumps({**found, "lines": old.get("lines") or {}}), encoding="utf-8")              # What is done is kept, whatever the list does.
        Path(sys.argv[2]).write_text(json.dumps({**found, "lines": lines(old)}), encoding="utf-8")
