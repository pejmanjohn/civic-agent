"""What an extract.py does beyond reading official documents. A machine can be fooled, so this only decides who gets asked to read it."""
import ast
from urllib.parse import urlsplit

ORDINARY = set("""__future__ argparse bisect calendar collections concurrent contextlib csv dataclasses datetime decimal difflib fractions functools glob gzip
hashlib html io itertools json math operator pathlib random re statistics string sys tempfile textwrap time typing unicodedata urllib xml zipfile""".split())
RISKY = {"eval", "exec", "compile", "__import__", "globals", "locals", "vars", "getattr", "setattr", "breakpoint", "input"}
RISKY_PARTS = {"modules", "unlink", "rmdir", "rmtree", "chmod", "symlink_to", "home", "system", "popen"}


def _modules(node):
    if isinstance(node, ast.Import):
        return [alias.name for alias in node.names]
    return [node.module or "another file"] if isinstance(node, ast.ImportFrom) else []


def _reads_pdf(tree):
    """subprocess is ordinary when all it starts is pdftotext."""
    started = [c.args[0] for c in ast.walk(tree) if isinstance(c, ast.Call) and isinstance(c.func, ast.Attribute)
               and isinstance(c.func.value, ast.Name) and c.func.value.id == "subprocess" and c.args]
    names = [n for n in ast.walk(tree) if isinstance(n, ast.Name) and n.id == "subprocess"]
    return len(started) == len(names) > 0 and all(
        isinstance(a, ast.List) and a.elts and isinstance(a.elts[0], ast.Constant) and a.elts[0].value == "pdftotext" for a in started)


def unusual(text, hosts):
    """In a few words each, what a reviewer should read the script for. Nothing for an ordinary one."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return ["can't be read as Python"]
    allowed = ORDINARY | ({"subprocess"} if _reads_pdf(tree) else set())
    found = []
    for node in ast.walk(tree):
        found += [f"uses {name}" for name in _modules(node) if name.split(".")[0] not in allowed]
        if isinstance(node, ast.Name) and node.id in RISKY:
            found.append(f"uses {node.id}")
        elif isinstance(node, ast.Attribute) and (node.attr in RISKY_PARTS or node.attr.startswith("__")):
            found.append(f"uses {node.attr}")
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and node.value.startswith(("http://", "https://")):
            host = (urlsplit(node.value).hostname or "").removeprefix("www.")
            if host and host not in hosts:
                found.append(f"reaches {host}")
    return list(dict.fromkeys(found))
