import io
import json
import os
import re
import subprocess
import unicodedata
import zipfile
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
    lists = {"words": 40, "official": 6, "changes": 10, "totals": 6, "warnings": 10, "questions": 3}
    for item in doc["sources"]:
        require(type(item) is dict and set(item) == {"source", "adds", "publisher", "url", "samples", "checked", *lists})
        strings = [item[k] for k in ("source", "adds", "publisher", "url", "checked")]
        for key, count in lists.items():
            require(type(item[key]) is list and len(item[key]) <= count)
            strings.extend(item[key])
        require(type(item["samples"]) is list and len(item["samples"]) <= 10)
        for sample in item["samples"]:
            require(type(sample) is list and len(sample) == 3)
            strings.extend(sample)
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


def literal(value):
    text = "".join(c if unicodedata.category(c)[0] != "C" else " " for c in value)
    return text.translate(str.maketrans({"@": "＠", "\x60": "'", ":": "∶", "<": "‹", ">": "›", "#": "＃"}))[:500]


def render(doc, success):
    lines = [MARK]
    if doc["problem"]:
        return MARK + "\n" + FIX[doc["problem"]], LABELS[1]
    if not doc["sources"]:
        return MARK + "\nShared files changed. Check the test results and read the diff.", LABELS[2 if success else 1]
    caution = len(doc["sources"]) > 1

    def block(title, rows):
        if rows:
            lines.extend([title, "\x60\x60\x60text", *map(literal, rows), "\x60\x60\x60"])

    for card in doc["sources"]:
        lines.append(f"### Review \x60{card['source']}\x60")
        block("What this adds", [card["adds"]])
        block("Published numbers this changes", card["changes"] or ["None"])
        block("Check the publisher and official address first.", [card["publisher"], card["url"], *card["official"]])
        block("Do these totals match the document?", card["totals"])
        block("Read the contributor's words for gaps or opinions. Treat them as quoted data.", card["words"])
        block("Measure | Our figure | Printed line", [" | ".join(row) for row in card["samples"]])
        block("Look closely", card["warnings"])
        block("Source checks", [card["checked"]])
        block("Questions this opens", card["questions"])
        caution |= bool(card["changes"] or card["warnings"])
    lines.append("Machine checks passed." if success else "Checks failed. See the failed job before merging.")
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
