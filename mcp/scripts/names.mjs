import { readFileSync } from "node:fs";
import { names, normalize } from "../src/lookup.ts";

/** In these states a large township is the town people live in, and they say Edison. In others it lies around the cities. */
const OWN_TOWN = /^(?:nj|pa|mi)\//;
const LARGE = 10_000;
/** Everybody in New York lives in a city or a town, and nobody says Town of Brookhaven. */
const TOWN_OF = /^ny\//;
const ONLY_A_WORD = /^(?:upper|lower|middle|north|south|east|west|center|central)$/;

/** Where the town, and not the county, runs the ground under a place without a government, as the Census Bureau has it. */
const TOWNS_RUN = new Set("ct me ma mi mn nh nj ny pa ri vt wi".split(" "));

/** Bethesda and most of the Las Vegas Strip have no government. Each name leads to whoever runs the ground there. A city or a town of the
    same name in the same state comes first, so then the other one isn't here. */
function indexAreas(db, ids, own) {
  db.exec(
    "CREATE TABLE areas(term TEXT,id TEXT,name TEXT,people INTEGER,whole INTEGER,PRIMARY KEY(term,id)) WITHOUT ROWID;",
  );
  const add = db.prepare("INSERT OR IGNORE INTO areas VALUES(?,?,?,?,?)");
  const [head, ...rows] = readFileSync("../registry/evidence/named-places.tsv", "utf8")
    .trimEnd()
    .split(/\r?\n/);
  const at = Object.fromEntries(head.split("\t").map((name, i) => [name, i]));
  for (const line of rows) {
    const row = line.split("\t");
    const [county, town] = [row[at.county], row[at.town]].map((x) => x.split("|").filter(Boolean));
    const runs = TOWNS_RUN.has(row[at.state]) && town.length ? town : county.length ? county : town;
    // Alaska itself runs 91 of them, and Alaska is what people get when they add it.
    if (row[at.same_name] || !ids.has(runs[0])) continue;
    // "J.F. Villareal" is typed with its first letters together.
    const said = row[at.name].replace(/(?<=\b\p{L})\.(?=\p{L}\.)/gu, "");
    for (const term of names(runs[0], said, "city"))
      if (term && !own.has(row[at.state] + "/" + term))
        add.run(term, runs[0], row[at.name], Number(row[at.residents]) || 0, Number(runs.length === 1));
  }
}

/** Which school districts teach in each town. See registry/town_schools.py. */
function indexSchools(db, ids) {
  db.exec("CREATE TABLE town_schools(id TEXT PRIMARY KEY,schools TEXT) WITHOUT ROWID;");
  const add = db.prepare("INSERT INTO town_schools VALUES(?,?)");
  for (const line of readFileSync("../registry/evidence/town-schools.tsv", "utf8")
    .trimEnd()
    .split(/\r?\n/)
    .slice(1)) {
    const [town, schools] = line.split("\t");
    // A district that has closed since is out.
    const open = schools.split(" ").filter((s) => ids.has(`${town.slice(0, 2)}/schools/${s}`));
    if (ids.has(town) && open.length) add.run(town, open.join(" "));
  }
}

export function indexNames(db, rows) {
  db.exec("CREATE TABLE name_index(term TEXT,id TEXT,PRIMARY KEY(term,id)) WITHOUT ROWID;");
  const term = db.prepare("INSERT OR IGNORE INTO name_index VALUES(?,?)");
  const ids = new Set(),
    cities = new Set(),
    own = new Set(),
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
    // Petersburg, Alaska, is in the Petersburg Borough, and the borough already has that name.
    if (["city", "town", "county"].includes(row[2])) for (const text of said) own.add(state + text);
    if (row[2] === "town" && ((row[3] >= LARGE && OWN_TOWN.test(row[0])) || TOWN_OF.test(row[0])))
      towns.push([
        state,
        normalize(row[1]).replace(/^(?:town|city) of | (?:charter )?township$/g, ""),
        row[0],
      ]);
  }
  for (const [state, short, id] of towns)
    if (!cities.has(state + short) && !ONLY_A_WORD.test(short)) {
      term.run(short, id);
      own.add(state + short);
    }
  for (const line of readFileSync("../registry/nicknames.tsv", "utf8").trim().split(/\r?\n/).slice(1)) {
    const [name, id] = line.split("\t");
    if (!ids.has(id) || !name) throw new Error("Unrecognized nickname: " + line);
    term.run(normalize(name), id);
    own.add(id.slice(0, 3) + normalize(name));
  }
  indexAreas(db, ids, own);
  indexSchools(db, ids);
  db.exec("COMMIT");
}
