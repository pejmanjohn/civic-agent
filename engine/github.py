"""Who is working on what, from civic.sh/live.json, and small files of a pull request from GitHub. No key. Says nothing when nobody answers."""
from __future__ import annotations

import json
import os
import re
import tempfile
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from engine import download

ROBOT = 41898282          # The account that GitHub gives to our own workflows.
REPO = os.environ.get("CIVIC_REPO", "pejmanjohn/civic-agent")
# The second is the same file before the website adds who has picked something up.
LIVE = ("https://civic.sh/live.json", f"https://raw.githubusercontent.com/{REPO}/live/live.json")


def _json(url: str, limit: int = 20_000_000, seconds: int = 12):
    if os.environ.get("CIVIC_OFFLINE"):
        return None
    try:
        with tempfile.TemporaryDirectory() as folder:
            return json.loads(download.fetch(url, Path(folder), limit=limit, seconds=seconds).path.read_text(encoding="utf-8"))
    except (download.DownloadError, ValueError):
        return None


def _get(path: str):
    return _json(f"https://api.github.com/repos/{REPO}/{path}")


def silent() -> str:
    """Why nothing came back."""
    return "Nobody was asked, because CIVIC_OFFLINE is set." if os.environ.get("CIVIC_OFFLINE") else "civic.sh didn't answer. Try again in a few minutes."


@lru_cache(maxsize=1)
def pulls() -> list[dict] | None:
    """Sources somebody has picked up or sent, or None when nobody answers. A workflow reads GitHub once for everybody, so this has no limit of 100 and
    doesn't believe a branch's name."""
    found = next((said["now"] for said in map(_json, LIVE) if isinstance(said, dict) and isinstance(said.get("now"), list)), None)
    if found is None:
        return None
    listed = []
    for item in found:
        try:
            name, number, since = str(item["id"]), int(item.get("pull") or 0), datetime.fromisoformat(str(item["since"]).replace("Z", "+00:00"))
            step = item["step"]
        except (KeyError, TypeError, ValueError):
            continue
        if re.fullmatch(r"[a-z0-9-]+(?:/[a-z0-9-]+)+", name) and step in ("held", "sent", "checked", "ready"):
            listed.append({"number": number, "source": name, "draft": False, "by": "somebody", "step": step, "stale": False, "days": (datetime.now(timezone.utc) - since).days,
                           "url": f"https://github.com/{REPO}/pull/{number}" if number else f"https://civic.sh/{name.rpartition('/')[0]}"})
    return listed


def second_looks() -> set[int]:
    """Pull requests that somebody picked by lot has read. What a comment claims doesn't count."""
    return {p["number"] for p in pulls() or () if p["step"] == "ready"}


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
