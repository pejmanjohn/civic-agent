"""What the check tells the owner and the other workflows."""
import re

KINDS = ("link", "none", "figures", "entries", "row")
NUMBERS = ("figures", "places", "warnings", "changes", "script", "whole", "compared", "differ", "cleared")
WANTED = r"[a-z]{2}/[a-z]+(?:-[a-z-]+)?"              # A line of registry/wanted.


def facts(meta, record, entries, figures, places, warnings, changes, script, mark, tree, host, by="", numbers=None, cleared=0):
    """What the report knows about a folder and the other workflows need. Nothing in it is a stranger's sentence."""
    kind = "entries" if entries else "figures" if figures else "none" if meta.get("none") else "link"
    return {"kind": kind, "figures": figures, "places": places,
            "warnings": warnings, "changes": changes, "script": script, "mark": mark, "tree": tree, "host": host, "by": by,
            "whole": (numbers or {}).get("all", 0), "compared": (numbers or {}).get("compared", 0), "differ": (numbers or {}).get("differ", 0), "cleared": cleared, "named": (numbers or {}).get("named", 0), "left": (numbers or {}).get("left", 0),
            "wanted": str(meta.get("wanted") or "") if re.fullmatch(WANTED, str(meta.get("wanted") or "")) else ""}


def line(warnings, mark, tree, host):
    """The same for one line of the list."""
    return {"kind": "row", "figures": 0, "places": 0, "warnings": warnings, "changes": 0, "script": 0, "mark": mark, "tree": tree, "host": host, "by": "", "wanted": "",
            "whole": 0, "compared": 0, "differ": 0, "cleared": 0}


def labels(pull):
    return {pull.result} if pull.result else set()
