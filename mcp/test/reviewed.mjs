// Apply the publishing policy to the independent SQLite reference queries.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export function reviewed(db) {
  const groups = JSON.parse(readFileSync("../pipeline/sources/state_payments/vendor_aliases.json"));
  const aliases = new Map(groups.flatMap((g) => g.raw_names.map((n) => [n, g.display_name])));
  const [label, names] = JSON.parse(
    execFileSync(
      "python3",
      [
        "-B",
        "-c",
        `
import json,sqlite3,sys
sys.path.insert(0, "../pipeline")
from privacy import LABEL,organization
db=sqlite3.connect("file:../build/public-money.db?mode=ro", uri=True)
print(json.dumps([LABEL,[n for n, in db.execute("SELECT name FROM vendors") if organization(n)]]))
`,
      ],
      { maxBuffer: 8 * 1024 * 1024 },
    ),
  );
  const allowed = new Set(names);
  db.function("reviewed", (name) => (allowed.has(name) ? (aliases.get(name) ?? name) : label));
}
