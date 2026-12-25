"""A small, true source to break: lines from Boise's adopted 2027 budget, page 56 of the file."""
import copy
import csv
import hashlib
import json
import os
import shutil
import tempfile
import unittest
import zipfile
from contextlib import contextmanager
from pathlib import Path
from unittest import mock

os.environ["CIVIC_OFFLINE"] = "1"
# Inside a Git hook these point every git command at the real repository.
for name in [n for n in os.environ if n.startswith("GIT_")]:
    del os.environ[name]

from engine import check, documents, download, online, show, source

PDF = "https://www.cityofboise.org/media/21519/fy-2027-adopted-budget.pdf"
HEAD = "         expenditures by           FY 2024         FY 2025         FY 2026          FY 2027"
KIND = "           department              Actual          Actual          Adopted          Adopted"
TABLE = [("Library", "16,873,889", "18,104,231", "19,093,738", "20,164,159"),
         ("Intergovernmental", "(28,976,145)", "(28,234,623)", "(36,738,200)", "(27,077,168)"),
         ("Police", "91,771,413", "96,175,698", "101,433,245", "105,117,980"),
         ("total expenditures", "79,669,157", "86,045,306", "83,788,783", "98,204,971")]
PAGE = "\n".join(["GENERAL FUND BUDGET SUMMARY", "Year ending September 30, 2027", HEAD, KIND,
                  *(f" {a:<30}{b:>16}{c:>16}{d:>16}{e:>16}" for a, b, c, d, e in TABLE)])

META = {
    "title": "Boise's adopted budget", "publisher": "City of Boise", "url": "https://www.cityofboise.org/budget",
    "records": ["budget"], "covers": "What the council approved for three departments, 2026 and 2027.",
    "leaves_out": "The other departments. What was really spent.",
    "headline": {"asks": "What does Boise's general fund pay most for?", "answers": "Police. They get $105 million in 2027."}, "updates": "every summer", "next": "2027-08-31",
    "retrieved": "2026-12-24", "license": "public record", "year_ends": "09-30",
    "measures": {"approved": {"record": "budget", "label": "Approved spending", "unit": "usd", "basis": "enacted_budget",
                              "definition": "The general fund."}},
}
FIGURES = [(name, period, value) for name, *_, a, b in [
    ("", 0, 83788783, 98204971), ("Library", 0, 19093738, 20164159),
    ("Charged to other funds", 0, -36738200, -27077168), ("Police", 0, 101433245, 105117980)]
    for period, value in (("FY2026", a), ("FY2027", b))]


def total(period, printed, **more):
    return {"says": "Total expenditures", "doc": "book", "page": 2, "as_printed": printed,
            "adds_up": {"measure": "approved", "period": period, "category": "*"}, **more}


def single(category, near, period, printed, **more):
    return {"measure": "approved", "category": category, "period": period, "doc": "book", "page": 2, "near": near,
            "as_printed": printed, **more}


PROOF = {
    "documents": [{"id": "book", "url": PDF, "sha256": "0" * 64}],
    "totals": [total("FY2026", "83,788,783"), total("FY2027", "98,204,971")],
    "checks": [single("Police", "Police", "FY2027", "105,117,980"), single("Police", "Police", "FY2026", "101,433,245"),
               single("Library", "Library", "FY2027", "20,164,159"), single("Library", "Library", "FY2026", "19,093,738"),
               single("Charged to other funds", "Intergovernmental", "FY2027", "(27,077,168)")],
}


def pdf(pages) -> bytes:
    """A plain PDF with one block of fixed-width text on each page."""
    parts, kids = [], []
    parts.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    parts.append(b"")
    parts.append(b"<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>")
    for text in pages:
        lines = b"".join(b"(" + line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").encode("latin-1") + b") Tj T*\n"
                         for line in text.split("\n"))
        stream = b"BT /F1 7 Tf 9 TL 20 580 Td\n" + lines + b"ET"
        parts.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
        kids.append(len(parts) + 1)
        parts.append(b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Contents %d 0 R /Resources << /Font << /F1 3 0 R >> >> >>" % len(parts))
    parts[1] = b"<< /Type /Pages /Count %d /Kids [%s] >>" % (len(kids), b" ".join(b"%d 0 R" % k for k in kids))
    out, places = b"%PDF-1.4\n", []
    for n, part in enumerate(parts, 1):
        places.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (n, part)
    table = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(parts) + 1) + b"".join(b"%010d 00000 n \n" % p for p in places)
    return out + b"trailer << /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (len(parts) + 1, table)


def joined(pages) -> bytes:
    """The same PDF as Ohio prints it: each ff, fi and fl is one letter, and a program that copies the text gets U+FB00."""
    for letters, code in (("ff", "\x01"), ("fi", "\x02"), ("fl", "\x03")):
        pages = [text.replace(letters, code) for text in pages]
    said = (b"/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /J def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange "
            b"3 beginbfchar <01> <FB00> <02> <FB01> <03> <FB02> endbfchar 1 beginbfrange <20> <7E> <0020> endbfrange endcmap end end")
    font = b"/BaseFont /Courier >>"
    return pdf(pages).replace(font, b"/BaseFont /Courier /ToUnicode 900 0 R >>").replace(b"xref\n0 ", b"900 0 obj\n<< /Length %d >>\nstream\n%s\nendstream\nendobj\nxref\n0 " % (len(said), said), 1)


def xlsx(sheets: dict) -> bytes:
    """A small spreadsheet, with words written in the cells."""
    import io
    out = io.BytesIO()
    ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("xl/workbook.xml", f"<workbook {ns}><sheets>" + "".join(
            f'<sheet name="{n}" sheetId="{i}" r:id="r{i}"/>' for i, n in enumerate(sheets, 1)) + "</sheets></workbook>")
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(
            f'<Relationship Id="r{i}" Target="worksheets/sheet{i}.xml"/>' for i, _ in enumerate(sheets, 1)) + "</Relationships>")
        for i, rows in enumerate(sheets.values(), 1):
            z.writestr(f"xl/worksheets/sheet{i}.xml", f"<worksheet {ns}><sheetData>" + "".join(
                f'<row r="{r}">' + "".join(
                    f'<c r="{chr(65 + c)}{r}"><v>{v}</v></c>' if isinstance(v, (int, float)) else
                    f'<c r="{chr(65 + c)}{r}" t="inlineStr"><is><t>{v}</t></is></c>' for c, v in enumerate(row)) + "</row>"
                for r, row in enumerate(rows, 1)) + "</sheetData></worksheet>")
    return out.getvalue()


class Case(unittest.TestCase):
    """Each test gets its own places/ folder and no network."""

    def setUp(self):
        # These tests play a person's computer, also when they run on GitHub. There the check is stricter about main.
        self.addCleanup(lambda was=os.environ.pop("GITHUB_ACTIONS", None): was is None or os.environ.update(GITHUB_ACTIONS=was))
        self.home = Path(tempfile.mkdtemp()).resolve()
        self.addCleanup(shutil.rmtree, self.home)
        self.places = self.home / "places"
        self.places.mkdir()
        for target, value in ((source, {"PLACES": self.places, "CACHE": self.home / "cache"}),
                              (check, {"OLDER": self.home / "older.txt"}),
                              (show, {"BUILT": self.home / "us.db"}),
                              (download, {"fetch": self._fetch})):
            patch = mock.patch.multiple(target, **value)
            patch.start()
            self.addCleanup(patch.stop)
        self.web = {}
        self.forget()
        self.meta, self.proof = copy.deepcopy(META), copy.deepcopy(PROOF)
        self.rows = [["id/boise", "approved", c, "fiscal_year", p, str(v), "final", "", "book"] for c, p, v in FIGURES]

    def forget(self):
        for cached in (download._robots, check._older, check.base, check.blind, check._published_files, check._published_folders, documents.page, documents.text, documents._records):
            cached.cache_clear()

    def _fetch(self, url, into, limit=0, seconds=0, patient=False):
        if url not in self.web:
            raise download.CouldNotOpen("the site answered with error 403")
        path = Path(tempfile.mkstemp(dir=into)[1])
        path.write_bytes(self.web[url])
        return download.Opened(path, url, hashlib.sha256(self.web[url]).hexdigest(), "", len(self.web[url]))

    def publish(self, data, url=PDF, doc=0):
        """Put a document at its official address, and its fingerprint in the proof."""
        self.web[url] = data
        self.proof["documents"][doc].update(url=url, sha256=hashlib.sha256(data).hexdigest())

    def row(self, category, period="FY2027"):
        return next(r for r in self.rows if r[2] == category and r[4] == period)

    def write(self, name="id/boise/budget", **files):
        folder = self.places / name
        folder.mkdir(parents=True, exist_ok=True)
        files = {"source.json": self.meta, "proof.json": self.proof, "figures.csv": [source.FIGURE_FIELDS, *self.rows], **files}
        for file, data in files.items():
            if data is None:
                (folder / file).unlink(missing_ok=True)
            elif isinstance(data, str):
                (folder / file).write_text(data, encoding="utf-8")
            elif file.endswith(".csv"):
                with (folder / file).open("w", encoding="utf-8", newline="") as stream:
                    csv.writer(stream, lineterminator="\n").writerows(data)
            else:
                (folder / file).write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding="utf-8")
        return folder

    def check(self, name="id/boise/budget", **files):
        return check.check(self.write(name, **files))

    def online(self, **files):
        result = self.check(**files)
        self.evidence = online.check(result)
        return result

    def says(self, result, level="fix"):
        return "\n".join(f"{f.where}: {f.says} {f.do}" for f in result.findings if f.level == level)

    def refused(self, result, *words):
        said = self.says(result)
        self.assertTrue(result.fixes, "it was let through")
        for word in words:
            self.assertIn(word, said)
        return said

    def passes(self, result):
        self.assertEqual(self.says(result), "")


@contextmanager
def without_pdftotext():
    with mock.patch.object(documents, "can_read_pdf", lambda: False):
        yield


HAS_PDF = documents.can_read_pdf()
