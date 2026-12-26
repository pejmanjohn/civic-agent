"""What an extract.py does beyond reading official documents. A machine can be fooled, so this only decides who gets asked to read it."""
import ast
import re
from urllib.parse import urlsplit

ORDINARY = set("""__future__ argparse bisect calendar collections concurrent contextlib csv dataclasses datetime decimal difflib fractions functools glob gzip
hashlib html io itertools json math operator pathlib random re statistics string sys tempfile textwrap time typing unicodedata urllib xml zipfile""".split())
RISKY = {"eval", "exec", "compile", "__import__", "globals", "locals", "vars", "getattr", "setattr", "breakpoint", "input"}
NAMES = {"schemas.openxmlformats.org"}          # Every Excel file calls its own parts by this address. It is a name, and nobody opens it.
ADDRESS = re.compile(r"\s*([a-z][a-z0-9+.-]{1,9})://", re.I)
RISKY_PARTS = {"attrgetter", "methodcaller", "os", "_os", "sys", "_sys", "subprocess", "builtins", "importlib", "socket", "modules", "unlink", "rmdir", "rmtree", "chmod", "symlink_to", "home", "system", "popen"}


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


def _reaches(text, a_piece, hosts):
    """The website that a text names. When the text is put together from pieces, the name of the website has to stand in one piece, up to the slash after it,
    or "https://a.gov" + ".example.com" would look like a.gov."""
    address = ADDRESS.match(text)
    if not address:          # The end of another website's name, to go behind ours: "@example.com" or ".example.com/x".
        return ["builds an address"] if a_piece and re.match(r"@[\w-]+\.|\.[\w-]+\.[a-z]{2,}(?:[/:?]|$)", text, re.I) else []
    try:
        host = (urlsplit(text.strip()).hostname or "").removeprefix("www.")
    except ValueError:
        return ["builds an address"]
    if not address[1].lower().startswith("http"):
        return [f"uses {address[1].lower()} addresses"]
    if not host or a_piece and not re.match(r"[^/?#]*[/?#]", text.strip()[address.end(1) + 3:]) or re.search(r"[%{}]", host):
        return ["builds an address"]
    return [f"reaches {host}"] if host not in hosts | NAMES else []


def unusual(text, hosts):
    """In a few words each, what a reviewer should read the script for. Nothing for an ordinary one."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return ["can't be read as Python"]
    allowed = ORDINARY | ({"subprocess"} if _reads_pdf(tree) else set())
    found = []
    # The parts of a text that is put together: "https://a.gov" + rest, f"https://a.gov{rest}", "https://a.gov%s" % rest, "https://a.gov{}".format(rest)
    pieces = {inner for node in ast.walk(tree) if isinstance(node, (ast.BinOp, ast.JoinedStr)) or isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr in ("join", "format", "replace")
              for inner in ast.walk(node) if isinstance(inner, ast.Constant)}
    for node in ast.walk(tree):
        found += [f"uses {name}" for name in _modules(node) if name.split(".")[0] not in allowed]
        if isinstance(node, ast.ImportFrom):          # "from sys import modules" is as good as sys.modules.
            found += [f"uses {alias.name}" for alias in node.names if alias.name in RISKY | RISKY_PARTS or alias.name.startswith("__")]
        if isinstance(node, ast.Name) and node.id in RISKY:
            found.append(f"uses {node.id}")
        elif isinstance(node, ast.Attribute) and (node.attr in RISKY_PARTS or node.attr.startswith("__")):
            found.append(f"uses {node.attr}")
        elif isinstance(node, ast.Constant) and isinstance(node.value, str):
            found += _reaches(node.value, node in pieces, hosts)
    return list(dict.fromkeys(found))
