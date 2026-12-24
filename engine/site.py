"""What civic.sh already says about a place. None when it can't be reached or CIVIC_OFFLINE is set."""
from __future__ import annotations

import json
import os
import re
import tempfile
from functools import lru_cache
from pathlib import Path

from engine import download

HOME = "https://civic.sh"


@lru_cache(maxsize=8)
def card(place_id: str) -> dict | None:
    """The place's page as data. Only "facts" is used here: sentences from national records, best first."""
    if os.environ.get("CIVIC_OFFLINE"):
        return None
    try:
        with tempfile.TemporaryDirectory() as folder:
            got = download.fetch(f"{HOME}/{place_id}.json", Path(folder), limit=3_000_000, seconds=4)
            found = json.loads(got.path.read_text(encoding="utf-8"))
    except (download.DownloadError, ValueError, OSError):
        return None
    return found if isinstance(found, dict) else None


def facts(place_id: str) -> list[dict]:
    """[{"say", "by", "record", "id", …}], in the order a resident would want them."""
    return ordered((card(place_id) or {}).get("facts"))


def ordered(listed) -> list[dict]:
    """The facts of one place with the opening first, as plain text. They may come from the network, so nothing is trusted."""
    clean = [{k: re.sub(r"[\s\x00-\x1f\x7f-\x9f]+", " ", str(f.get(k) or ""))[:400] for k in ("id", "record", "say", "by", "through", "beside", "unknown", "add")}
             for f in listed if isinstance(f, dict) and f.get("say")] if isinstance(listed, list) else []
    if clean and clean[0]["id"] == "opening":
        return clean
    # First something the government did, then something about the people there. Its population is said elsewhere.
    did = [f for f in clean if f["record"] != "about"]
    is_like = [f for f in clean if f["record"] == "about" and f["id"] != "people"]
    return did[:1] + is_like[:1] + did[1:] + is_like[1:] + [f for f in clean if f["id"] == "people"]
