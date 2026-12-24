import os
import re
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import records, registry, source
from report import MARK, api, literal, pages

PUBLISHED = "<!-- civic-published -->"


def announce(revision):
    for pr in api(f"commits/{revision}/pulls"):
        if not pr["merged_at"] or pr["base"]["ref"] != "main":
            continue
        number = pr["number"]
        files = list(pages(f"pulls/{number}/files"))
        if not files or len(files) > 20:
            continue
        folders = {Path(f["filename"]).parent for f in files}
        if len(folders) != 1:
            continue
        folder = folders.pop()
        if not re.fullmatch(r"places/(?:[a-z0-9-]+/){1,4}[a-z0-9-]+", str(folder)) or not (folder / "source.json").is_file():
            continue
        item = source.read(folder, figures=False)
        place = registry.place(item.place)
        if not place:
            continue
        added = bool(source.figure_files(folder) or item.entries)
        headline = "is on the map" if added and item.record != "about" else "has a new source"
        body = f"{PUBLISHED}\n{place.name} {headline}. [See the record](https://civic.sh/{item.id})."
        questions = records.questions(item.record, place.name) if added else []
        if questions:
            body += "\n\nAsk the MCP about this record.\n\n" + "\n".join(f"- {literal(q)}" for q in questions)
        path = f"issues/{number}/comments"
        previous = next((c for c in pages(path) if c["user"]["login"] == "github-actions[bot]"
                         and c["body"].startswith((MARK, PUBLISHED))), None)
        if previous:
            if PUBLISHED not in previous["body"]:
                api(f"issues/comments/{previous['id']}", "PATCH", {"body": previous["body"] + "\n\n" + body})
        else:
            api(path, "POST", {"body": body})


if __name__ == "__main__":
    announce(os.environ["REVISION"])
