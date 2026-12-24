"""Which school districts have been under the state's financial rules since 2023, and what the state's letters say went wrong.

Needs pdftotext and pdftoppm (Poppler), and tesseract for the letters that were scanned.

When a district cannot balance its budget, OSPI sends it a letter setting "binding conditions". Each letter ends with a
section on what led there. letters.json holds our reading of those sections: for each reason, the words in the letter that
say it. The script downloads every letter and stops when any of those words is no longer there. It also stops when OSPI's
page lists a district we have not read.
"""
import html
import json
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from state_operating_budget.fiscal import check, contract, fetch

SID = HERE.name
PAGE = ("https://ospi.k12.wa.us/policy-funding/school-apportionment/guidance-and-tools/"
        "school-district-budget-challenges-and-financial-insolvency")
FILES = "https://ospi.k12.wa.us/sites/default/files/"
ON, OFF = "School Districts on Binding Conditions", "School Districts Exited from Binding Conditions"
PERIOD = "2026"


def squash(text):
    """Letters and digits only, so line breaks, bullets and curly quotes cannot hide a match."""
    return re.sub(r"[^a-z0-9]+", "", text.lower())


def words(body):
    return subprocess.run(["pdftotext", "-layout", "-", "-"], input=body, capture_output=True, check=True).stdout.decode()


def scanned(body):
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(["pdftoppm", "-r", "200", "-gray", "-png", "-", f"{folder}/page"], input=body, check=True)
        pages = sorted(Path(folder).glob("*.png"))
        return "\n".join(subprocess.run(["tesseract", str(page), "-"], capture_output=True, check=True).stdout.decode() for page in pages)


def read(letter):
    body = fetch(FILES + letter["file"])
    quotes = [squash(quote) for quote in (letter["said_by"]["words"], *letter["reasons"].values())]
    text = squash(words(body))
    if not all(quote in text for quote in quotes):
        text += squash(scanned(body))
    missing = [quote for quote in quotes if quote not in text]
    check(f"{letter['name']}: words we could not find in the letter", missing, [])


def listed(page):
    """The districts under each of the two headings on OSPI's page. The menus below the text name other things, so leave them out."""
    page = re.sub(r"</?(?:span|strong|b|em|i|u)\b[^>]*>", "", page[:page.rindex("</main>")])  # these can split a name in two
    text = html.unescape(re.sub(r"<[^>]+>", "\n", page)).replace("\u200b", "").replace("\xa0", " ")
    on, off = text.rindex(ON), text.rindex(OFF)

    def names(part):
        return set(re.findall(r"^\s*([A-Z][A-Za-z \-]+?) (?:School District|Public Schools)\s*$", part, re.M))

    return names(text[on:off]), names(text[off:])


def main():
    letters = json.loads((HERE / "letters.json").read_text())
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(read, letters))
    now, before = listed(fetch(PAGE).decode())
    check("districts under the rules now", now, {l["name"] for l in letters if not l["released"]})
    check("districts released", before, {l["name"] for l in letters if l["released"]})

    known = {g["id"]: g for g in json.loads((HERE.parent / "school_finance" / "governments.json").read_text())}
    row = dict(period_type="calendar_year", period=PERIOD, status="final", data_through="")
    rows = []
    for letter in letters:
        place = f"school:{letter['code']}"
        check(f"{letter['code']} is {letter['name']}", known[place]["name"].startswith(letter["name"]), True)
        rows.append(dict(row, government_id=place, measure_id="school_under_state_rules", category="", value=0 if letter["released"] else 1))
        rows.append(dict(row, government_id=place, measure_id="school_letter_by_district", category="", value=int(letter["said_by"]["who"] == "district")))
        rows += [dict(row, government_id=place, measure_id="school_letter_reason", category=reason, value=1) for reason in letter["reasons"]]
    measures = [
        dict(id="school_under_state_rules", source_id=SID, label="Under the state's financial rules in December 2026", unit="index", basis="context",
             definition="1 when OSPI listed the district on binding conditions in December 2026, 0 when it had released it. "
                        "Covers every district OSPI's page lists since 2023. A district without a figure was not listed."),
        dict(id="school_letter_reason", source_id=SID, label="Reasons given in the state's letter", unit="index", basis="context",
             definition="1 when the letter that first put the district under the rules names this reason. A letter can name several. "
                        "We sorted the reasons into groups. The words behind each one are in letters.json. The letters do not say how much each reason cost."),
        dict(id="school_letter_by_district", source_id=SID, label="Whether the letter gives the reasons as the district's own account", unit="index", basis="context",
             definition="1 when the letter says the district identified or reported the reasons. 0 when the state and the regional office give them as their own."),
    ]
    source = dict(
        id=SID, title="State letters to school districts that could not balance their budgets",
        publisher="Washington Office of Superintendent of Public Instruction (OSPI)", url=PAGE,
        retrieved_at=date.today().isoformat(), data_through="2026-12", update_cadence="When OSPI adds a letter",
        letters={l["name"]: FILES + l["file"] for l in letters},
        covers="The 13 school districts that OSPI's page lists as under binding conditions, or released from them, since 2023, and the reasons in the first letter to each.",
        leaves_out="Districts with low savings that never needed the state's permission, and how much each reason cost. Sorting the reasons is our reading of the letters.")
    folder = contract.write_source(source, measures, rows, [known[f"school:{l['code']}"] for l in letters], [])
    check("contract", contract.problems([contract.read_source(folder)]), [])
    for reason in sorted({r for l in letters for r in l["reasons"]}):
        print(sum(reason in l["reasons"] for l in letters), reason)


if __name__ == "__main__":
    main()
