"""Is the program that /start and /keep-going hand out still the one that main checks with?

They name one commit, so that what people read is what runs. A stricter check on main reaches them only with the next publish. Until then somebody's
agent can say that a record is good, and GitHub refuses it. site/scripts/program.mjs moves the commit, and this says on "Today" when it is time to."""
import re
import subprocess
import tempfile
from datetime import date
from pathlib import Path

from engine import download, site
from report import api

DECIDES = re.compile(r"civic$|(?:engine|records|skills)/|docs/(?:table|format)\.md$")
MOST = 6


def commit() -> str:
    with tempfile.TemporaryDirectory() as folder:
        said = download.fetch(f"{site.HOME}/keep-going", Path(folder), limit=100_000, seconds=20).path.read_text(encoding="utf-8", errors="replace")
    return next(iter(re.findall(r"/tree/([0-9a-f]{40})\b", said)), "")


def lines() -> list[str]:
    """What the owner reads, and nothing while the two are the same or nobody can say."""
    try:
        named = commit()
        found = api(f"compare/{named}...main") if named else {}
        changed = sorted({str(f["filename"]) for f in found.get("files", []) if DECIDES.match(str(f["filename"])) and not str(f["filename"]).startswith("engine/tests/")})
        day = date.fromisoformat(found["base_commit"]["commit"]["committer"]["date"][:10]) if changed else None
    except (download.DownloadError, subprocess.SubprocessError, OSError, ValueError, KeyError, TypeError):
        return []
    if not changed:
        return []
    names = ", ".join(f"`{f}`" for f in changed[:MOST] if re.fullmatch(r"[\w./-]+", f)) + (f" and {len(changed) - MOST} more" if len(changed) > MOST else "")
    return ["", f"**The guides hand out an older program,** the one of {day:%B} {day.day}. Since then {len(changed)} file{'s' * (len(changed) != 1)} that decide what a good record is changed on main: {names}. "
                "An agent can be told that a record is good, and GitHub says no. Publishing the site moves it."]
