"""Who is working on what, from GitHub's public API. No key. Says nothing when GitHub doesn't answer."""
from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

from engine import download

REPO = os.environ.get("CIVIC_REPO", "pejmanjohn/civic-agent")
QUIET_DAYS = 7


def _get(path: str):
    if os.environ.get("CIVIC_OFFLINE"):
        return None
    try:
        with tempfile.TemporaryDirectory() as folder:
            got = download.fetch(f"https://api.github.com/repos/{REPO}/{path}", Path(folder), limit=20_000_000, seconds=12)
            return json.loads(got.path.read_text(encoding="utf-8"))
    except (download.DownloadError, ValueError):
        return None


def silent() -> str:
    """Why nothing came back."""
    return "GitHub wasn't asked, because CIVIC_OFFLINE is set." if os.environ.get("CIVIC_OFFLINE") else "GitHub didn't answer. Try again in a few minutes."


@lru_cache(maxsize=1)
def pulls() -> list[dict] | None:
    """Open pull requests that add a source, or None when GitHub can't be reached."""
    found = _get("pulls?state=open&per_page=100")
    if not isinstance(found, list):
        return None
    quiet = datetime.now(timezone.utc) - timedelta(days=QUIET_DAYS)
    listed = []
    for pull in found:
        branch = str((pull.get("head") or {}).get("ref", ""))
        match = re.fullmatch(r"add/([a-z0-9-]+(?:/[a-z0-9-]+)+)", branch)
        if match:
            touched = datetime.fromisoformat(str(pull["updated_at"]).replace("Z", "+00:00"))
            listed.append({"number": int(pull["number"]), "source": match[1], "draft": bool(pull.get("draft")),
                           "by": re.sub(r"[^A-Za-z0-9-]", "", str((pull.get("user") or {}).get("login", ""))),
                           "url": f"https://github.com/{REPO}/pull/{int(pull['number'])}",
                           "days": (datetime.now(timezone.utc) - touched).days, "stale": touched < quiet and bool(pull.get("draft"))})
    return listed


def second_looks() -> set[int]:
    """Pull requests where a second person has already written down a check."""
    found = _get("issues/comments?sort=updated&direction=desc&per_page=100") or []
    return {int(str(c.get("issue_url", "")).rsplit("/", 1)[-1]) for c in found
            if isinstance(c, dict) and re.search(r"checked by a second (?:person|agent)", str(c.get("body", "")), re.I)}


def links() -> list[dict] | None:
    """Links people sent with the issue form: place, record and address."""
    found = _get("issues?labels=link&state=open&per_page=100")
    if not isinstance(found, list):
        return None
    listed = []
    for issue in found:
        parts = re.split(r"(?m)^### (Place|Record|Link)\s*$", str(issue.get("body") or ""))
        said = {name.lower(): value.strip().split("\n")[0].strip() for name, value in zip(parts[1::2], parts[2::2])}
        listed.append({"number": int(issue["number"]), "place": said.get("place", ""), "record": said.get("record", ""), "url": said.get("link", "")})
    return listed


def pull_file(number: int, name: str) -> bytes | None:
    """One small file from the only source folder a pull request changes."""
    files = _get(f"pulls/{int(number)}/files?per_page=100") or []
    raw = next((f.get("raw_url") for f in files if str(f.get("filename", "")).endswith("/" + name)), None)
    if not raw or not str(raw).startswith("https://github.com/"):
        return None
    try:
        with tempfile.TemporaryDirectory() as folder:
            return download.fetch(raw, Path(folder), limit=5_000_000, seconds=20).path.read_bytes()
    except download.DownloadError:
        return None
