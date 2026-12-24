import os
import re
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path.cwd())]
from engine import registry, report as sheet, source
from report import MARK, api, literal, pages, table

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
        item = source.read(folder)
        place = registry.place(item.place)
        if not place:
            continue
        added = bool(source.figure_files(folder) or item.entries)
        headline = "is on the map" if added and item.record != "about" else "has a new source"
        body = f"{PUBLISHED}\n{place.name} {headline}. [See the record](https://civic.sh/{item.id})."
        reached = {r["place"] for r in (*item.figures, *item.entries)}
        if len(reached) > 1:
            body += f" It covers {len(reached):,} places."
        questions = sheet.answers(item)[:3] if added else []
        if questions:
            body += "\n\nAnyone's AI can now answer questions like these, at https://civic.sh/mcp:\n\n" + table((), [[literal(q)] for q in questions])
        body += "\n\nThank you. When next year's comes out, it goes in the same folder."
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
