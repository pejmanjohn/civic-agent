"""Preview a lossless conversion of each answer.py. Use --write to apply it."""
import argparse
import ast
import re
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from answers import ANSWERS, DB, LISTS, SECTION_FIELDS, AnswerError, Database, build_answer, check, page_json


def markdown(answer):
    lines = ["# " + answer.question, "", answer.answer]
    labels = {v: k for k, v in SECTION_FIELDS.items()}
    for block in answer.body:
        lines.append("")
        if "heading" in block:
            lines.append("## " + block["heading"])
            for field, value in block.items():
                if field != "heading":
                    lines.append(labels[field] + value)
        elif "text" in block:
            lines.append(block["text"])
        else:
            kind, name = next(iter(block.items()))
            lines.append(f"[{kind}: {name}]")
    lines.extend(["", "---"])
    for title, field in LISTS.items():
        items = getattr(answer, field)
        if items:
            lines.extend(["", "## " + title, ""])
            for item in items:
                if field == "outside":
                    item = f"[{item.title}]({item.url}) {item.claim}"
                lines.append("- " + item)
    return "\n".join(lines) + "\n"


def data_source(path):
    """Keep the SQL, comments, checks and chart expressions as written."""
    code = path.read_text(encoding="utf-8")
    tree = ast.parse(code, str(path))
    calls = [n for n in ast.walk(tree) if isinstance(n, ast.Call)
             and isinstance(n.func, ast.Name) and n.func.id == "Answer"]
    if len(calls) != 1 or calls[0].args or any(k.arg is None for k in calls[0].keywords):
        raise AnswerError(f"{path}:1: Use one Answer(...) with named fields before converting.")
    call = calls[0]
    fields = [ast.get_source_segment(code, k) for k in call.keywords
              if k.arg in ("topic", "figures", "charts", "places")]
    indent = " " * (call.col_offset - len("return "))
    replacement = "PageData(\n" + "".join(indent + "    " + f + ",\n" for f in fields) + indent + ")"
    # Python AST offsets count UTF-8 bytes, even for a source containing accented names.
    lines = code.encode().splitlines(keepends=True)
    before = b"".join(lines[:call.lineno-1]) + lines[call.lineno-1][:call.col_offset]
    after = lines[call.end_lineno-1][call.end_col_offset:] + b"".join(lines[call.end_lineno:])
    code = before.decode() + replacement + after.decode()
    code = re.sub(r"(?m)^from answers import .+$",
                  lambda m: re.sub(r"\bAnswer\b", "PageData", m[0]).replace(", Outside", ""), code)
    code = code.replace(" -> Answer:", " -> PageData:")
    # Some source links were constants referenced only by the old prose.
    tree = ast.parse(code)
    used = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)}
    lines = code.splitlines(keepends=True)
    for node in reversed(tree.body):
        if (isinstance(node, ast.Assign) and len(node.targets) == 1 and isinstance(node.targets[0], ast.Name)
                and node.targets[0].id not in used and isinstance(node.value, ast.Constant)
                and isinstance(node.value.value, str)):
            del lines[node.lineno-1:node.end_lineno]
    return "".join(lines)


def convert(root: Path, db: Database, write=False):
    sources = {row["id"] for row in db.rows("SELECT id FROM sources")}
    originals = sorted(root.glob("*/answer.py"))
    with TemporaryDirectory() as tmp:
        for source in originals:
            folder = Path(tmp) / source.parent.name
            folder.mkdir()
            copied = folder / "answer.py"
            shutil.copyfile(source, copied)
            original = build_answer(folder, db)
            check(original, sources)
            code = data_source(copied)
            copied.rename(folder / "original.py")
            (folder / "data.py").write_text(code, encoding="utf-8")
            (folder / "page.md").write_text(markdown(original), encoding="utf-8")
            converted = build_answer(folder, db)
            check(converted, sources)
            if page_json(converted) != page_json(original):
                raise AnswerError(f"{source}:1: The new page changes the JSON. Keep the original and review the conversion.")
            print(f"Identical JSON for {folder.name}")
        if write:
            for source in originals:
                copy = Path(tmp) / source.parent.name / "original.py"
                if source.read_bytes() != copy.read_bytes() or any((source.parent / n).exists() for n in ("page.md", "data.py")):
                    raise AnswerError(f"{source}:1: This page changed or already has a new file. Review it first.")
            for source in originals:
                for name in ("page.md", "data.py"):
                    with (source.parent / name).open("xb") as out:
                        out.write((Path(tmp) / source.parent.name / name).read_bytes())
                source.unlink()
    print(f"{len(originals)} {'page' if len(originals) == 1 else 'pages'} "
          f"{'converted' if write else 'verified in temporary copies'}. No Git changes staged.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="replace answer.py after verifying every page")
    options = parser.parse_args()
    if not DB.exists():
        sys.exit("Build the data first with python3 pipeline/build.py.")
    try:
        convert(ANSWERS, Database(), options.write)
    except AnswerError as error:
        sys.exit(str(error))
