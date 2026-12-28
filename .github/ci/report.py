import io
import json
import os
import re
import subprocess
import unicodedata
import zipfile
from html import escape

import standing
from engine.evidence import address

LIMIT = 60_000
MARK = "<!-- civic-source-review -->"
PUBLISHED = "<!-- civic-published -->"
FACTS = re.compile(r"<!-- civic-facts (\{[^<>]*\}) -->")
CHECK, CODE = ".github/workflows/check.yml", ".github/workflows/code.yml"
SHOWN = {"changes": 20, "warnings": 10, "noted": 10, "questions": 4, "words": 60, "official": 10, "totals": 10, "samples": 30}     # The most lines of each that fit.
LABELS = ("ready", "waiting on contributor", "look closely")
FIX = {
    "shared": "Keep one source folder under places/. Remove the changes to shared files, checks and answers.",
    "folder": "Keep one source folder, such as places/id/boise/budget/. Take out the other folders.",
    "letters": "Type the folder's address again in small letters a to z, such as places/id/boise/budget/. A capital or a letter from another alphabet makes a different address.",
    "row": "Change one line of one file in registry/wanted, and nothing else. Then run ./civic row on it with --online, and fix what it names.",
    "renewed": "Take \"renewed\" in proof.json back to how it was. Only our weekly job writes that, when a program brings a record up to date.",
    "credit": "Put your own GitHub name in added_by, or leave it as it was.",
    "restricted": "Leave payments and national files to maintainers. Point to the official record in an issue.",
    "files": "Remove links, downloads and extra files. Keep only the files listed in docs/format.md.",
    "missing": "Restore source.json. Record changes to published numbers in corrections.csv.",
    "size": "Remove the large file. Keep the official link and ask a maintainer for help.",
    "host": "The publisher address resembles a government site but differs from it. Check the spelling in source.json.",
    "invalid": "Run ./civic check on the folder. Fix the rows it names before pushing again.",
    "online": "The official source needs another look.",
    "slow": "Our check of this record ran out of time. That is about our computer and not about your numbers, so there is nothing for you to do. Whoever looks after this will see it.",
    "tables": "Include the figures or entries produced by extract.py.",
    "large": "Split this change into smaller reviews.",
    "numbers": "A published number changed here without a correction, or is gone. Put it back, or say in corrections.csv what it was and why.",
    "blind": "We couldn't compare this with what is published. That is our mistake and not yours, so there is nothing for you to do. Whoever looks after this will see it.",
    "unrelated": "This branch has no commit in common with main, so we can't see what it changes. Start a new branch from the newest main, copy your folder under places/ into it, and push that.",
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


def comment(facts):
    text = json.dumps(facts).replace("<", r"\u003c").replace(">", r"\u003e")
    return "<!-- civic-facts " + text + " -->"


def validate(doc):
    def require(condition):
        if not condition:
            raise ValueError("Invalid contribution report.")

    require(type(doc) is dict and set(doc) - {"said"} == {"number", "sha", "problem", "sources"})
    said = doc.get("said", [])
    require(type(said) is list and len(said) <= 4 and all(type(s) is str and len(s) <= 400 for s in said))
    require(type(doc["number"]) is int and doc["number"] > 0)
    require(isinstance(doc["sha"], str) and re.fullmatch("[0-9a-f]{40}", doc["sha"]))
    require(isinstance(doc["problem"], str) and (not doc["problem"] or doc["problem"] in FIX))
    require(type(doc["sources"]) is list and len(doc["sources"]) <= 20)
    require(not doc["problem"] or not doc["sources"])
    lists = {k: SHOWN[k] for k in ("changes", "warnings", "noted", "questions")}
    grids = {k: (SHOWN[k], width) for k, width in (("words", 2), ("official", 3), ("totals", 5), ("samples", 3))}
    for item in doc["sources"]:
        require(type(item) is dict and set(item) - {"examples", "spots", "opened"} == {"source", "adds", "publisher", "url", "checked", "facts", *lists, *grids})
        strings = [item[k] for k in ("source", "adds", "publisher", "url", "checked")]
        for key, count in (("examples", 4), ("spots", 30)):
            require(type(item.get(key, [])) is list and len(item.get(key, [])) <= count)
            for row in item.get(key, []):
                require(type(row) is list and len(row) == 4)
                strings.extend(row)
        require(type(item.get("opened", [])) is list and len(item.get("opened", [])) <= SHOWN["official"])
        strings.extend(item.get("opened", []))
        for key, count in lists.items():
            require(type(item[key]) is list and len(item[key]) <= count)
            strings.extend(item[key])
        for key, (count, width) in grids.items():
            require(type(item[key]) is list and len(item[key]) <= count)
            for row in item[key]:
                require(type(row) is list and len(row) == width)
                strings.extend(row)
        require(all(type(s) is str and len(s) <= 600 for s in strings))
        require(re.fullmatch(r"(?:[a-z0-9-]+/){1,4}[a-z0-9-]+", item["source"]))
        opened = item.get("opened", [])
        urls = {name: url for name, url, _ in item["official"] if name in opened}
        require(len(set(opened)) == len(urls) and all(address(u, "") for u in urls.values()))
        require(all(sum(d == name for d, _, _ in item["official"]) == 1 for name in opened))
        for _, name, label, fragment in item.get("examples", []) + item.get("spots", []):
            require((not name and not label and not fragment) or (name in urls and address(urls[name], fragment)))
        facts = item["facts"]
        require(type(facts) is dict and set(facts) - {"wanted", "renewal", "named", "odd", "left", "reads"} == {"kind", "mark", "tree", "host", "by", *standing.NUMBERS} and facts["kind"] in standing.KINDS)
        require(type(facts.get("wanted", "")) is str and re.fullmatch(f"(?:{standing.WANTED})?", facts.get("wanted", "")) and type(facts.get("renewal", 0)) is int and all(type(facts.get(k, 0)) is int and facts.get(k, 0) >= 0 for k in ("named", "odd", "left", "reads")))
        require(all(type(facts[k]) is int and facts[k] >= 0 for k in standing.NUMBERS))
        require(type(facts["mark"]) is str and re.fullmatch("[0-9a-f]{16}", facts["mark"]) and type(facts["tree"]) is str and re.fullmatch("[0-9a-f]{40}", facts["tree"]))
        require(type(facts["by"]) is str and re.fullmatch("[A-Za-z0-9-]{0,39}", facts["by"]))
        require(type(facts["host"]) is str and re.fullmatch(r"[a-z0-9.-]{0,200}", facts["host"]))
    return doc


def unpack(raw):
    """The report in an artifact, or a ValueError. The job that wrote it had opened a stranger's documents."""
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


RAN = {"none": "It hasn't run. Read it first. If it looks harmless, press **Approve and run** at the bottom of this page.",
       "running": "It is running now.",
       "success": "It ran by itself in a closed container and made the same tables.",
       "site": "The publisher's site didn't answer GitHub's computers. That isn't your fault, and it doesn't hold your record back.",
       "slow": "It didn't finish in time on GitHub's computers. That doesn't hold your record back.",
       "numbers": "It made other numbers than the ones in your folder. Here are the first of them.",
       "own": "It reads the table that it has to make, so it can't run by itself. Leave the script out, or keep what it needs in proof.json.",
       "error": "It stopped before it was done. This is its last line.",
       "failure": "It didn't make the same tables, or it stopped. The failed job says why."}
TO_FIX = ("numbers", "own", "error", "failure")


def outcome(doc):
    """What the script's own job left: (one of RAN, up to three lines), or a ValueError. The lines are a stranger's words."""
    lines = doc.get("lines") if type(doc) is dict and set(doc) == {"why", "lines"} else None
    if type(lines) is not list or len(lines) > 3 or not all(type(s) is str and len(s) <= 200 for s in lines) or doc["why"] not in ("same", "site", "slow", "numbers", "own", "error"):
        raise ValueError("Invalid result of a script.")
    return "success" if doc["why"] == "same" else doc["why"], tuple(lines)


def script(ran, lines=()):
    return "**extract.py** " + RAN[ran] + "\n" + ("\n" + table((), [[literal(s, 200)] for s in lines]) if lines else "")


def render(doc, success, ran="none", said=()):
    lines = [MARK]
    if doc["problem"]:
        said = doc.get("said") or ["It gave no reason. That is our mistake and not yours. If it passes on your computer, say so here."] * (doc["problem"] in ("invalid", "online"))
        return MARK + "\n" + FIX[doc["problem"]] + ("\n\n" + table((), [[literal(s)] for s in said]) if said else ""), LABELS[2 if doc["problem"] in ("slow", "blind") else 1]
    if not doc["sources"]:
        return MARK + "\nShared files changed. Check the test results and read the diff.", LABELS[2 if success else 1]
    caution, stopped = len(doc["sources"]) > 1, False
    for card in doc["sources"]:
        say = lines.append
        if success and len(doc["sources"]) == 1:
            lines[0] += "\n" + comment({"sha": doc["sha"], "source": card["source"], **card["facts"]})
            lines[0] += "\n**This waits for you.** Everything else passed. What extract.py did is at the end of this report. Change it, or your tables, and push again.\n" if card["facts"]["script"] == 1 and ran in TO_FIX else (
                        "\n**Checks passed.**" + "\n")
        if len(doc["sources"]) > 1 or card["facts"]["kind"] == "row":
            say(f"### {card['source']}\n")
        urls = {name: url for name, url, _ in card["official"] if name in card.get("opened", [])}
        downloads = set()

        def placed(row):
            said, doc, label, fragment = row
            url = address(urls.get(doc, ""), fragment)
            if url and label.startswith("Download "):
                if url in downloads:
                    url = ""
                else:
                    downloads.add(url)
            return [literal(said), f'<a href="{escape(url)}">{literal(label)}</a>' if url else ""]

        facts = card["facts"]
        what = "numbers" if facts["kind"] == "figures" else "names, dates and numbers"
        coverage = f"Compared {facts['compared']:,} of {facts['whole']:,} {what}." if facts["whole"] else ""
        if facts["differ"]:
            coverage += f" {facts['differ']:,} differ."
        leaves = dict(card["words"]).get("leaves_out", "")
        rows = card.get("examples", []) + card.get("spots", [])
        warning = card["warnings"][0] if card["warnings"] else ""
        rows.sort(key=lambda r: (not r[0].startswith("Not opened."), not r[0].startswith("Not matched by the program.")))
        # A warning with a page link takes one place, even when it is also in the list of spots.
        linked = next((r for r in rows if r[0] and warning.endswith(r[0])), None)
        if linked:
            rows.remove(linked)
        # Keep the answers, exceptions and what the record omits in sight together.
        intro = [[literal(card["adds"]), "From " + literal(card["publisher"])]]
        if coverage:
            intro.append([coverage])
        if leaves:
            intro.append(["Still missing", literal(leaves, 600)])
        say(table((), intro))
        reserve = len(linked[0].split()) + len(linked[2].split()) if linked else min(30, len(warning.split()))
        budget = 105 - sum(len(t.split()) for row in intro for t in row) - reserve
        shown = 0
        for answer, _, label, _ in rows:
            budget -= len(answer.split()) + len(label.split())
            if budget < 0 and shown and not answer.startswith("Not opened."):
                break
            shown += 1
        visible = rows[:shown] + ([linked] if linked else [])
        if visible:
            say(table((), [placed(r) for r in visible]))
        if warning and not linked:
            say(f"**{len(card['warnings'])} to check.**\n" + table((), [[literal(warning, 180)]]))
        say("<details><summary>Documents, changes and checks</summary>\n")
        if rows[shown:]:
            say(table((), [placed(r) for r in rows[shown:]]))
        warnings = card["warnings"][1:] if warning and not linked and len(warning) <= 180 else card["warnings"]
        if warnings:
            say("**Look closely**\n")
            say(table((), [[literal(w)] for w in warnings]))
        if card["changes"]:
            say("**It changes what is already published**\n")
            say(table((), [[literal(c)] for c in card["changes"]]))
        say("**1. Is this the official publisher?**\n")
        say(table((), [["Publisher", literal(card["publisher"])], ["Page", literal(card["url"])],
                       *([literal(name), (link(url) if name in urls and url not in downloads else literal(url)) + " " + literal(why)] for name, url, why in card["official"])]))
        if card["totals"]:
            say("**2. Are these the right totals?**\n")
            totals = []
            for row in card["totals"]:
                cells = [literal(c, 300) for c in row]
                doc, _, where = row[3].partition(", ")
                page = re.fullmatch(r"page ([1-9][0-9]*)", where)
                if page and (url := address(urls.get(doc, ""), "#page=" + page[1])):
                    cells[3] = f'<a href="{escape(url)}">{cells[3]}</a>'
                totals.append(cells)
            say(table(("Total", "Printed", "Ours", "Where", "The line in the document"), totals))
        if card["samples"]:
            say("**Single figures, beside the line they came from**\n")
            say(table(("Figure", "Ours", "The line in the document"), [[literal(c, 300) for c in row] for row in card["samples"]]))
        say("**3. Are the words fair and plain?** Somebody else wrote these.\n")
        say(table((), [[literal(k, 80), literal(v, 600)] for k, v in card["words"]]))
        if card["questions"]:
            say("**What people can ask once this is in**\n")
            say(table((), [[literal(q)] for q in card["questions"]]))
        if card["noted"]:
            say("**Also noted**\n")
            say(table((), [[literal(n, 300)] for n in card["noted"]]))
        say(table((), [["Published things changed", literal(str(len(card["changes"])) if card["changes"] else "None")], ["Machine checks", literal(card["checked"])]]))
        renewed = card["facts"].get("renewal")
        if renewed:
            say("**extract.py** made these numbers in our weekly job, in its closed container. It is the one that was already here.")
        elif card["facts"]["script"]:
            say(script(ran, said) if card["facts"]["script"] == 1 else "**extract.py** didn't change, so it hasn't run again. If the numbers are new, it should run on them too.")
        say("</details>\n")
        caution |= bool(card["changes"] or card["warnings"]) or card["facts"]["script"] == 2 and not renewed or card["facts"]["script"] == 1 and ran not in ("success", "site")
        stopped |= card["facts"]["script"] == 1 and ran in TO_FIX
    if not stopped:
        lines.append("Every machine check passed." if success else "Checks failed. Open the failed job before merging.")
    return "\n".join(lines), LABELS[1] if stopped or not success else LABELS[2] if caution else LABELS[0]


def about(doc, success, ran="none", said=()):
    """The whole comment, and the label that goes with it."""
    if not doc:
        return MARK + "\nThe checks left no report. Open the failed job before merging.", LABELS[1]
    body, label = render(doc, success, ran, said)
    if len(body) > LIMIT:
        body, label = MARK + "\nThis report is too long for a comment. Read the folder itself.", LABELS[1] if label == LABELS[1] else LABELS[2]
    return body + f"\n\nThis is about commit {doc['sha'][:7]}. If the pull request has a newer one, wait for the next report.", label
