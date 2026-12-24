"""The loader must reject unsafe snapshots before inserting any rows."""
from pathlib import Path
import sqlite3
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from snapshot import LABEL, check_payees


class PublicSnapshot(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript("""
            CREATE TABLE vendors(name);
            CREATE TABLE figures(measure_id,category);
            CREATE TABLE notes(measure_id,category);
        """)
        self.db.execute("INSERT INTO vendors VALUES (?)", (LABEL,))
        self.addCleanup(self.db.close)

    def test_shared_label(self):
        check_payees(self.db)
        self.db.execute("UPDATE vendors SET name='Name hidden'")
        with self.assertRaisesRegex(ValueError, "shared privacy label"):
            check_payees(self.db)

    def test_unpublished_names(self):
        for table in ["vendors", "figures", "notes"]:
            with self.subTest(table=table):
                self.db.execute("SAVEPOINT unsafe")
                values = "?" if table == "vendors" else "'state_payments_vendor',?"
                self.db.execute(f"INSERT INTO {table} VALUES ({values})", ("UNPUBLISHED, TEST",))
                with self.assertRaisesRegex(ValueError, table) as error:
                    check_payees(self.db)
                self.assertNotIn("UNPUBLISHED", str(error.exception))
                self.db.execute("ROLLBACK TO unsafe")


if __name__ == "__main__":
    unittest.main()
