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

import ledger
import standing

LIMIT = 60_000
MARK = "<!-- civic-source-review -->"
PUBLISHED = "<!-- civic-published -->"
FACTS = re.compile(r"<!-- civic-facts (\{[^<>]*\}) -->")
SCRIPT = re.compile(r"(?s)<!-- civic-script -->.*?<!-- /civic-script -->")
CHECK, CODE = ".github/workflows/check.yml", ".github/workflows/code.yml"
SHOWN = {"changes": 20, "warnings": 10, "noted": 10, "questions": 3, "words": 60, "official": 10, "totals": 10, "samples": 30}     # The most lines of each that fit.
LABELS = ("ready", "waiting on contributor", "look closely")
FIX = {
    "shared": "Keep one source folder under places/. Remove the changes to shared files, checks and answers.",
    "folder": "Keep one source folder, such as places/id/boise/budget/. Take out the other folders.",
    "letters": "Type the folder's address again in small letters a to z, such as places/id/boise/budget/. A capital or a letter from another alphabet makes a different address.",
    "credit": "Put your own GitHub name in added_by, or leave it as it was.",
    "restricted": "Leave payments and national files to maintainers. Point to the official record in an issue.",
    "files": "Remove links, downloads and extra files. Keep only the files listed in docs/format.md.",
    "missing": "Restore source.json. Record changes to published numbers in corrections.csv.",
    "size": "Remove the large file. Keep the official link and ask a maintainer for help.",
    "host": "The publisher address resembles a government site but differs from it. Check the spelling in source.json.",
    "invalid": "Run ./civic check on the folder. Fix the rows it names before pushing again.",
    "online": "Run ./civic check --online on the folder. Compare the document, its fingerprint and the printed numbers.",
    "tables": "Include the figures or entries produced by extract.py.",
    "large": "Split this change into smaller reviews.",
    "conflict": "Somebody else changed the same lines since you started. Bring your branch up to date with main, then push again.",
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
    lists = {k: SHOWN[k] for k in ("changes", "warnings", "noted", "questions")}
    grids = {k: (SHOWN[k], width) for k, width in (("words", 2), ("official", 3), ("totals", 5), ("samples", 3))}
    for item in doc["sources"]:
        require(type(item) is dict and set(item) == {"source", "adds", "publisher", "url", "checked", "facts", *lists, *grids})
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
        facts = item["facts"]
        require(type(facts) is dict and set(facts) == {"kind", "mark", "tree", "host", *standing.NUMBERS} and facts["kind"] in standing.KINDS)
        require(all(type(facts[k]) is int and facts[k] >= 0 for k in standing.NUMBERS))
        require(type(facts["mark"]) is str and re.fullmatch("[0-9a-f]{16}", facts["mark"]) and type(facts["tree"]) is str and re.fullmatch("[0-9a-f]{40}", facts["tree"]))
        require(type(facts["host"]) is str and re.fullmatch(r"[a-z0-9.-]{0,200}", facts["host"]))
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


def facts_in(body):
    """What an earlier report said about its commit, for the workflows that come later."""
    found = FACTS.search(body)
    return json.loads(found[1]) if found else {}


def script(state):
    said = {"success": "It ran by itself in a closed container and made the same tables.",
            "failure": "**It didn't make the same tables, or it stopped.** Open the failed job.",
            "running": "It is running now.",
            "none": "It hasn't run. Read it first. If it looks harmless, press **Approve and run** at the bottom of this page."}
    return f"<!-- civic-script -->\n**extract.py** {said.get(state, said['none'])}\n<!-- /civic-script -->"


def render(doc, success, ran="none"):
    lines = [MARK]
    if doc["problem"]:
        return MARK + "\n" + FIX[doc["problem"]], LABELS[1]
    if not doc["sources"]:
        return MARK + "\nShared files changed. Check the test results and read the diff.", LABELS[2 if success else 1]
    caution = len(doc["sources"]) > 1
    for card in doc["sources"]:
        say = lines.append
        if success and len(doc["sources"]) == 1:
            lines[0] += "\n<!-- civic-facts " + json.dumps({"sha": doc["sha"], "source": card["source"], **card["facts"]}) + " -->"
            lines[0] += ("\n**The machine checks passed. There is nothing for you to do now.** " + ("Somebody picked by lot reads it next. While you wait, write <code>/read</code> here to be given "
                         "one of somebody else's, and yours goes ahead of the line." if card["facts"]["reads"] else "The owner looks at it next.") + "\n")
        say(f"### {card['source']}\n")
        say(table((), [[literal(card["adds"])]]))
        if card["warnings"]:
            say("**Look closely**\n")
            say(table((), [[literal(w)] for w in card["warnings"]]))
        if card["changes"]:
            say("**It changes what is already published**\n")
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
        if card["noted"]:
            say("**Also noted**\n")
            say(table((), [[literal(n, 300)] for n in card["noted"]]))
        say(table((), [["Published things changed", literal(str(len(card["changes"])) if card["changes"] else "None")], ["Machine checks", literal(card["checked"])]]))
        if card["facts"]["script"]:
            say(script(ran) if card["facts"]["script"] == 1 else "**extract.py** didn't change, so it hasn't run again. If the numbers are new, run it by hand.")
        caution |= bool(card["changes"] or card["warnings"]) or card["facts"]["script"] == 2 or card["facts"]["script"] == 1 and ran != "success"
        success = success and not (card["facts"]["script"] == 1 and ran == "failure")
    lines.append("Every machine check passed. What is left is yours to judge." if success else "Checks failed. Open the failed job before merging.")
    return "\n".join(lines), LABELS[1] if not success else LABELS[2] if caution else LABELS[0]


def pull(run):
    """The open pull request a run was about, when the run itself left nothing to say so."""
    owner, name = run["head_repository"]["owner"]["login"], run["head_branch"]
    return next((p for p in api(f"pulls?state=open&base=main&head={quote(owner, safe='')}:{quote(name, safe='')}")
                 if p["head"]["sha"] == run["head_sha"] and (p["head"]["repo"] or {}).get("id") == run["head_repository"]["id"]), None)


def ran(sha):
    """What became of extract.py for this commit. GitHub holds it back until the owner approves, when the author is new here."""
    runs = api(f"actions/workflows/{CODE.rpartition('/')[2]}/runs?event=pull_request&head_sha={sha}&per_page=1")["workflow_runs"]
    if not runs or runs[0]["conclusion"] in ("action_required", "cancelled", "skipped"):
        return "none"
    return "running" if runs[0]["status"] != "completed" else "success" if runs[0]["conclusion"] == "success" else "failure"


def comment(number, body, mark=MARK):
    """One comment for each kind, written over when it is there."""
    path = f"issues/{number}/comments"
    held = next((c for c in pages(path) if c["user"]["login"] == "github-actions[bot]" and c["body"].startswith(mark)), None)
    if held:
        api(f"issues/comments/{held['id']}", "PATCH", {"body": body})
    else:
        api(path, "POST", {"body": body})


def post(run):
    """Only the workflow on main can start with pull_request_target, so its report is ours. A pull_request run is the author's copy, and only its result is used."""
    kind = (run["path"].partition("@")[0], run["event"])
    if kind == (CODE, "pull_request"):
        return again(run)
    if kind != (CHECK, "pull_request_target"):
        return None
    try:
        doc = artifact(run)
        pr = api(f"pulls/{doc['number']}")
    except (ValueError, KeyError, zipfile.BadZipFile):
        doc, pr = None, pull(run)
    if not pr or pr["state"] != "open" or pr["base"]["ref"] != "main" or doc and pr["head"]["sha"] != doc["sha"]:
        return None
    if not doc:
        return put(pr, MARK + "\nThe checks left no report. Open the failed job before merging.", LABELS[1])
    success = run["conclusion"] == "success"
    scripts = [c for c in doc["sources"] if c["facts"]["script"] == 1]
    body, label = render(doc, success, ran(doc["sha"]) if scripts else "none")
    if len(body) > LIMIT:
        body, label = MARK + "\nThis report is too long for a comment. Read the folder itself.", LABELS[1] if label == LABELS[1] else LABELS[2]
    body += f"\n\nThis is about commit {doc['sha'][:7]}. If the pull request has a newer one, wait for the next report."
    if len(doc["sources"]) != 1 or label == LABELS[1]:
        return put(pr, body, label)
    facts = doc["sources"][0]["facts"]
    return put(pr, body, label, standing.label(facts, standing.of(ledger.newest()["reads"], doc["sources"][0]["source"], facts["tree"])))


def again(run):
    """extract.py has finished, after the report was written. Only its line and the label change."""
    pr = pull(run)
    said = pr and next((c for c in pages(f"issues/{pr['number']}/comments") if c["user"]["login"] == "github-actions[bot]" and c["body"].startswith(MARK)), None)
    if said and facts_in(said["body"]).get("sha") == run["head_sha"] and SCRIPT.search(said["body"]):
        state, facts = ran(run["head_sha"]), facts_in(said["body"])
        api(f"issues/comments/{said['id']}", "PATCH", {"body": SCRIPT.sub(lambda _: script(state), said["body"])})
        if state in ("success", "failure"):
            label = LABELS[1] if state == "failure" else LABELS[2] if facts["warnings"] or facts["changes"] else LABELS[0]
            relabel(pr["number"], run["head_sha"], {label, *({l["name"] for l in pr["labels"]} & set(standing.READER))})


def put(pr, body, *labels):
    comment(pr["number"], body)
    relabel(pr["number"], pr["head"]["sha"], {l for l in labels if l})


def relabel(number, sha, labels):
    api(f"issues/{number}/labels", "POST", {"labels": sorted(labels)})
    # A push while this ran has taken the old labels off already, so these would be about the wrong commit.
    fresh(number, labels if api(f"pulls/{number}")["head"]["sha"] == sha else set())


def fresh(number, keep=frozenset()):
    """Nobody has checked this commit yet, so what was said about the last one comes off. Asks GitHub which labels are there now."""
    for label in sorted({l["name"] for l in pages(f"issues/{number}/labels")} & {*LABELS, *standing.READER} - set(keep)):
        api(f"issues/{number}/labels/{quote(label, safe='')}", "DELETE")


if __name__ == "__main__":
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    post(event["workflow_run"]) if "workflow_run" in event else fresh(event["pull_request"]["number"])
