import sys
import tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import download, source
from report import api, literal, pages

MARK = "<!-- civic-weekly -->"
TITLE = "Official records to check this week"


def fingerprint(url):
    try:
        with tempfile.TemporaryDirectory() as folder:
            return download.fetch(url, Path(folder)).sha256
    except (download.DownloadError, OSError, ValueError):
        return None


def review():
    today = date.today().isoformat()
    work = defaultdict(list)
    problems = defaultdict(set)
    for folder in source.folders():
        try:
            item = source.read(folder, figures=False)
        except source.SourceError:
            problems[source.source_id(folder)].add("run ./civic check on this folder")
            continue
        due = item.meta.get("next")
        if due and due <= today:
            problems[item.id].add(f"update due {due}")
        work[item.meta["url"]].append((item.id, "official link", None))
        for doc in item.proof.get("documents", []):
            work[doc["url"]].append((item.id, doc["id"], doc.get("sha256")))
        if item.meta.get("files"):
            files = item.meta["files"]
            if files.get("url"):
                work[files["url"]].append((item.id, "national file", files["sha256"]))
            else:
                problems[item.id].add("add a download address for the national file")
    with ThreadPoolExecutor(max_workers=4) as pool:
        for url, digest in zip(work, pool.map(fingerprint, work)):
            for name, doc, expected in work[url]:
                if digest is None:
                    problems[name].add(f"open {doc} by hand")
                elif expected and digest != expected.lower():
                    problems[name].add(f"{doc} changed. Compare the document before updating its fingerprint.")
    count = "1 source needs" if len(problems) == 1 else f"{len(problems)} sources need"
    lines = [MARK, f"Checked {len(work)} links on {today}. {count} a look.", ""]
    for name, reasons in sorted(problems.items()):
        lines.append(f"- \x60{literal(name)}\x60  \x60{literal(', '.join(sorted(reasons)))}\x60")
    return "\n".join(lines)[:60000]


def post(body):
    previous = next((issue for issue in pages("issues?state=all&creator=github-actions%5Bbot%5D")
                     if issue["user"]["login"] == "github-actions[bot]" and (issue["body"] or "").startswith(MARK)), None)
    if previous:
        api(f"issues/{previous['number']}", "PATCH", {"body": body, "state": "open"})
    else:
        api("issues", "POST", {"title": TITLE, "body": body})


if __name__ == "__main__":
    if sys.argv[1:] == ["post"]:
        post(sys.stdin.read())
    else:
        print(review())
