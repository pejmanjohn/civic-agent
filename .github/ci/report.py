import io
import json
import os
import re
import subprocess
import unicodedata
import zipfile
from html import escape
from pathlib import Path
from urllib.parse import quote

LIMIT = 60_000
MARK = "<!-- civic-source-review -->"
LABELS = ("ready", "waiting on contributor", "look closely")
FIX = {
    "shared": "Keep one source folder under places/. Remove the changes to shared files, checks and answers.",
    "folder": "Keep one source folder, such as places/id/boise/budget/. Take out the other folders.",
    "owned": "This folder already belongs to another contribution. Open a correction issue or ask the owner to update it.",
    "restricted": "Leave payments and national files to maintainers. Point to the official record in an issue.",
    "files": "Remove links, downloads and extra files. Keep only the files listed in docs/format.md.",
    "missing": "Restore source.json. Record changes to published numbers in corrections.csv.",
    "size": "Remove the large file. Keep the official link and ask a maintainer for help.",
    "host": "The publisher address resembles a government site but differs from it. Check the spelling in source.json.",
    "invalid": "Run ./civic check on the folder. Fix the rows it names before pushing again.",
    "online": "Run ./civic check --online on the folder. Compare the document, its fingerprint and the printed numbers.",
    "tables": "Include the figures or entries produced by extract.py.",
    "large": "Split this change into smaller reviews.",
}


def api(path, method="GET", data=None, binary=False):
    command = ["gh", "api", "--method", method, "repos/" + os.environ["GITHUB_REPOSITORY"] + "/" + path]
    if data is not None:
        command.extend(["--input", "-"])
    out = subprocess.check_output(command, input=json.dumps(data).encode() if data is not None else None, timeout=45)
    return out if binary or not out else json.loads(out)


def pages(path):
    for page in range(1, 101):
        rows = api(f"{path}{'&' if '?' in path else '?'}per_page=100&page={page}")
        yield from rows
        if len(rows) < 100:
            return
    raise ValueError("Too many pages to find the previous report.")


def validate(doc):
    def require(condition):
        if not condition:
            raise ValueError("Invalid contribution report.")

    require(type(doc) is dict and set(doc) == {"number", "sha", "problem", "sources"})
    require(type(doc["number"]) is int and doc["number"] > 0)
    require(isinstance(doc["sha"], str) and re.fullmatch("[0-9a-f]{40}", doc["sha"]))
    require(isinstance(doc["problem"], str) and (not doc["problem"] or doc["problem"] in FIX))
    require(type(doc["sources"]) is list and len(doc["sources"]) <= 20)
    require(not doc["problem"] or not doc["sources"])
    lists = {"changes": 10, "warnings": 10, "questions": 3}
    grids = {"words": (40, 2), "official": (6, 3), "totals": (6, 5), "samples": (10, 3)}
    for item in doc["sources"]:
        require(type(item) is dict and set(item) == {"source", "adds", "publisher", "url", "checked", *lists, *grids})
        strings = [item[k] for k in ("source", "adds", "publisher", "url", "checked")]
        for key, count in lists.items():
            require(type(item[key]) is list and len(item[key]) <= count)
            strings.extend(item[key])
        for key, (count, width) in grids.items():
            require(type(item[key]) is list and len(item[key]) <= count)
            for row in item[key]:
                require(type(row) is list and len(row) == width)
                strings.extend(row)
        require(all(type(s) is str and len(s) <= 500 for s in strings))
        require(re.fullmatch(r"(?:[a-z0-9-]+/){1,4}[a-z0-9-]+", item["source"]))
    return doc


def artifact(run):
    name = f"report-{run['run_attempt']}"
    listing = api(f"actions/runs/{run['id']}/artifacts?name={name}")["artifacts"]
    if len(listing) != 1 or listing[0]["size_in_bytes"] > LIMIT + 2048:
        raise ValueError("Missing or oversized report.")
    raw = api(f"actions/artifacts/{listing[0]['id']}/zip", binary=True)
    if len(raw) > LIMIT + 2048:
        raise ValueError("Oversized archive.")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        if archive.namelist() != ["report.json"] or archive.getinfo("report.json").file_size > LIMIT:
            raise ValueError("Unexpected archive contents.")
        with archive.open("report.json") as stream:
            payload = stream.read(LIMIT + 1)
    if len(payload) > LIMIT:
        raise ValueError("Oversized report.")
    return validate(json.loads(payload))


def literal(value, most=500):
    """A stranger's text, as data. Use it only inside table(): in an HTML block GitHub reads no Markdown, and in code it makes no links or mentions."""
    text = "".join(c if unicodedata.category(c)[0] != "C" else " " for c in value)[:most]
    return "<code>" + escape(text).replace("\x60", "&#96;") + "</code>" if text.strip() else ""


def link(url):
    """The address in full, so the reviewer sees where it goes before opening it."""
    return f'<a href="{url}"><code>{url}</code></a>' if re.fullmatch(r"https://[a-z0-9.-]+\.[a-z]{2,}(/[A-Za-z0-9._~/%+=&?-]*)?", url) else literal(url)


def table(head, rows):
    cells = lambda tag, row: "<tr>" + "".join(f"<{tag}>{c}</{tag}>" for c in row) + "</tr>"
    return "<table>" + (cells("th", head) if head else "") + "".join(cells("td", r) for r in rows) + "</table>\n"


def render(doc, success):
    lines = [MARK]
    if doc["problem"]:
        return MARK + "\n" + FIX[doc["problem"]], LABELS[1]
    if not doc["sources"]:
        return MARK + "\nShared files changed. Check the test results and read the diff.", LABELS[2 if success else 1]
    caution = len(doc["sources"]) > 1
    for card in doc["sources"]:
        say = lines.append
        say(f"### {card['source']}\n")
        say(table((), [[literal(card["adds"])]]))
        if card["warnings"]:
            say("**Look closely**\n")
            say(table((), [[literal(w)] for w in card["warnings"]]))
        if card["changes"]:
            say("**It changes numbers that are already published**\n")
            say(table((), [[literal(c)] for c in card["changes"]]))
        say("**1. Is this the official publisher?**\n")
        say(table((), [["Publisher", literal(card["publisher"])], ["Page", link(card["url"])],
                       *([literal(name), link(url) + " " + literal(why)] for name, url, why in card["official"])]))
        if card["totals"]:
            say("**2. Are these the right totals?**\n")
            say(table(("Total", "Printed", "Ours", "Where", "The line in the document"), [[literal(c, 300) for c in row] for row in card["totals"]]))
        if card["samples"]:
            say("**Single figures, beside the line they came from**\n")
            say(table(("Figure", "Ours", "The line in the document"), [[literal(c, 300) for c in row] for row in card["samples"]]))
        say("**3. Are the words fair and plain?** Somebody else wrote these.\n")
        say(table((), [[literal(k, 80), literal(v)] for k, v in card["words"]]))
        if card["questions"]:
            say("**What people can ask once this is in**\n")
            say(table((), [[literal(q)] for q in card["questions"]]))
        say(table((), [["Published numbers changed", literal(str(len(card["changes"])) if card["changes"] else "None")], ["Machine checks", literal(card["checked"])]]))
        caution |= bool(card["changes"] or card["warnings"])
    lines.append("Every machine check passed. What is left is yours to judge." if success else "Checks failed. Open the failed job before merging.")
    return "\n".join(lines), LABELS[1] if not success else LABELS[2] if caution else LABELS[0]


def post(run):
    if run["event"] != "pull_request" or run["path"] != ".github/workflows/check.yml":
        return
    doc = artifact(run)
    if doc["sha"] != run["head_sha"]:
        return
    number = doc["number"]
    pr = api(f"pulls/{number}")
    if (pr["state"] != "open" or pr["base"]["ref"] != "main" or pr["head"]["sha"] != run["head_sha"]
            or pr["head"]["repo"]["id"] != run["head_repository"]["id"] or pr["head"]["ref"] != run["head_branch"]
            or run["pull_requests"] and number not in [p["number"] for p in run["pull_requests"]]):
        return
    body, label = render(doc, run["conclusion"] == "success")
    comments = f"issues/{number}/comments"
    previous = next((c for c in pages(comments)
                     if c["user"]["login"] == "github-actions[bot]" and c["body"].startswith(MARK)), None)
    if previous:
        api(f"issues/comments/{previous['id']}", "PATCH", {"body": body})
    else:
        api(comments, "POST", {"body": body})
    labels = {l["name"] for l in pr["labels"]}
    if label not in labels:
        api(f"issues/{number}/labels", "POST", {"labels": [label]})
    for stale in (labels & set(LABELS)) - {label}:
        api(f"issues/{number}/labels/{quote(stale, safe='')}", "DELETE")


if __name__ == "__main__":
    post(json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())["workflow_run"])
