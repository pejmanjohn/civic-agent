import { readFileSync } from "node:fs";
import { names, normalize } from "../src/lookup.ts";

export function indexNames(db, rows) {
  db.exec("CREATE TABLE name_index(term TEXT,id TEXT,PRIMARY KEY(term,id)) WITHOUT ROWID;");
  const term = db.prepare("INSERT OR IGNORE INTO name_index VALUES(?,?)");
  const ids = new Set();
  db.exec("BEGIN");
  for (const row of rows) {
    ids.add(row[0]);
    if (row[2] === "district") {
      for (const word of normalize(row[1]).split(" ")) if (word.length > 2) term.run("@" + word, row[0]);
    }
    for (const text of names(...row)) if (text) term.run(text, row[0]);
  }
  for (const line of readFileSync("../registry/nicknames.tsv", "utf8").trim().split(/\r?\n/).slice(1)) {
    const [name, id] = line.split("\t");
    if (!ids.has(id) || !name) throw new Error("Unrecognized nickname: " + line);
    term.run(normalize(name), id);
  }
  db.exec("COMMIT");
}
