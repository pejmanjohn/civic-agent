import { readFileSync } from "node:fs";
import { names, normalize } from "../src/lookup.ts";

/** In these states a large township is the town people live in, and they say Edison. In others it lies around the cities. */
const OWN_TOWN = /^(?:nj|pa|mi)\//;
const LARGE = 10_000;
/** Everybody in New York lives in a city or a town, and nobody says Town of Brookhaven. */
const TOWN_OF = /^ny\//;
const ONLY_A_WORD = /^(?:upper|lower|middle|north|south|east|west|center|central)$/;

export function indexNames(db, rows) {
  db.exec("CREATE TABLE name_index(term TEXT,id TEXT,PRIMARY KEY(term,id)) WITHOUT ROWID;");
  const term = db.prepare("INSERT OR IGNORE INTO name_index VALUES(?,?)");
  const ids = new Set(),
    cities = new Set(),
    towns = [];
  db.exec("BEGIN");
  for (const row of rows) {
    ids.add(row[0]);
    if (row[2] === "district") {
      for (const word of normalize(row[1]).split(" ")) if (word.length > 2) term.run("@" + word, row[0]);
    }
    const said = names(row[0], row[1], row[2]);
    for (const text of said) if (text) term.run(text, row[0]);
    const state = row[0].slice(0, 3);
    if (row[2] === "city") for (const text of said) cities.add(state + text);
    if (row[2] === "town" && ((row[3] >= LARGE && OWN_TOWN.test(row[0])) || TOWN_OF.test(row[0])))
      towns.push([state, normalize(row[1]).replace(/^town of | (?:charter )?township$/, ""), row[0]]);
  }
  for (const [state, short, id] of towns)
    if (!cities.has(state + short) && !ONLY_A_WORD.test(short)) term.run(short, id);
  for (const line of readFileSync("../registry/nicknames.tsv", "utf8").trim().split(/\r?\n/).slice(1)) {
    const [name, id] = line.split("\t");
    if (!ids.has(id) || !name) throw new Error("Unrecognized nickname: " + line);
    term.run(normalize(name), id);
  }
  db.exec("COMMIT");
}
