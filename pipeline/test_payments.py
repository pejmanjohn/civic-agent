import csv
import gzip
import sys
import tempfile
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_privacy import Names, scan
from privacy import LABEL, REVIEW
from public_payments import PAYMENT_FIELDS, PUBLIC, payment_rows, public_top


class PaymentTest(unittest.TestCase):
    def test_private_spellings_collapse_to_one_credit_adjusted_row(self):
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp) / "sample.csv.gz"
            common = ("2025", "007", "Office", "Goods", "Supplies")
            with gzip.open(source, "wt", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(PAYMENT_FIELDS)
                writer.writerow((*common, "ZQTEST  JANE", "0.30", 3))
                writer.writerow((*common, "ZQTEST,JANET", "-0.22", 1))
            self.assertEqual(list(payment_rows(source, private=True)), [(*common, LABEL, 8, 4)])
            with self.assertRaisesRegex(ValueError, "unsafe"):
                list(payment_rows(source, private=False))
        self.assertNotIn("withheld_sha256", REVIEW)
        self.assertEqual(public_top(Counter({"ZQTEST  JANE": 30, "ZQTEST,JANET": -22})), {LABEL: 8})

    def test_all_public_years_match_the_workbooks(self):
        sys.path.insert(0, str(PUBLIC.parent))
        from extract import SHEETS
        totals = Counter()
        counts = Counter()
        for year, *_, amount, count in payment_rows(PUBLIC, private=False):
            totals[int(year)] += amount
            counts[int(year)] += count
        self.assertEqual({y: (counts[y], totals[y]) for y in totals}, SHEETS)

    def test_name_scan_finds_prose_sql_and_compressed_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            index = Names({"ZQTEST  JANE", "ZQTEST,JANET"})
            for file in ("notes.md", "data.sql", "figures.csv.gz"):
                path = Path(tmp) / file
                with (gzip.open if file.endswith(".gz") else open)(path, "wt") as out:
                    out.write("A clean line\nIn prose Zqtest Jane.\nSELECT 'ZQTEST,JANET'\n")
                self.assertEqual([n for n, _, _ in scan(path, index)], [2, 3])

    def test_a_company_with_a_comma_is_one_field(self):
        names = Names({"EXAMPLE ORGANIZATION"})
        self.assertEqual(list(names.matches('1,"EXAMPLE ORGANIZATION, INC",3', csv_line=True)), [(3, "phrase")])
        self.assertEqual(list(names.matches("1,EXAMPLE ORGANIZATION,3", csv_line=True)), [(2, "exact label")])
