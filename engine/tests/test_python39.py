"""AGENTS.md promises that ./civic runs on Python 3.9, which every Mac has. One line that only newer ones can read stops all of it."""

import ast
import io
import shutil
import subprocess
import sys
import tokenize
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FILES = [ROOT / "civic", *sorted((ROOT / "engine").rglob("*.py"))]
COMPILE = "import sys\nfor p in sys.argv[1:]:\n    try: compile(open(p, encoding='utf-8').read(), p, 'exec')\n    except SyntaxError as e: print(p, e.lineno, e.msg)"


def too_new(text):
    """What Python 3.9 can't read, as line numbers. ast.parse takes a version, and knows only some of what came later."""
    try:
        tree = ast.parse(text, feature_version=(3, 9))
    except SyntaxError as error:
        return [error.lineno]
    # held[a, *b] needs 3.11. held[(a, *b)] doesn't, and then the pair starts before its first part.
    found = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Subscript) and isinstance(n.slice, ast.Tuple)
             and any(isinstance(e, ast.Starred) for e in n.slice.elts) and n.slice.col_offset == n.slice.elts[0].col_offset]
    if sys.version_info < (3, 12):      # These can't read it either, so ast.parse has already said so.
        return found
    quotes = []
    for token in tokenize.generate_tokens(io.StringIO(text).readline):
        kind = tokenize.tok_name[token.type]
        if kind in ("FSTRING_START", "STRING") and quotes:
            said = token.string.lstrip("rRbBfFuU")
            if said[:1] == quotes[-1][:1] and len(quotes[-1]) == 1 or "\\" in said:
                found.append(token.start[0])
        if kind == "FSTRING_START":
            quotes.append(token.string.lstrip("rRbBfFuU"))
        elif kind == "FSTRING_END":
            quotes.pop()
    return found


class Python39Test(unittest.TestCase):
    def test_every_file_can_be_read_by_python_3_9(self):
        self.assertGreater(len(FILES), 60)
        self.assertEqual([f"{p.relative_to(ROOT)}, line {n}" for p in FILES for n in too_new(p.read_text(encoding="utf-8"))], [])

    def test_what_is_too_new_is_seen(self):
        for text in ("held[a, *b]", "match x:\n    case 1: pass", "try: pass\nexcept* ValueError: pass"):
            self.assertTrue(too_new(text), text)
        for text in ("held[(a, *b)]", "held[a, b]", "print(*a, b)", "f'{a[\"b\"]}'"):
            self.assertFalse(too_new(text), text)

    def test_the_real_python_3_9_reads_them_where_there_is_one(self):
        old = next((p for p in (shutil.which("python3.9"), "/usr/bin/python3") if p and Path(p).exists()
                    and subprocess.run([p, "-c", "import sys; print(sys.version_info[:2])"], capture_output=True, text=True).stdout.strip() == "(3, 9)"), None)
        if not old:
            self.skipTest("No Python 3.9 here. The other test reads the files.")
        self.assertEqual(subprocess.run([old, "-I", "-c", COMPILE, *map(str, FILES)], capture_output=True, text=True).stdout, "")


if __name__ == "__main__":
    unittest.main()
