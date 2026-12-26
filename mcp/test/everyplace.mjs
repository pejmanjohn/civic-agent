/* Every city, town and county in the registry, in everyday sentences, with its state typed in every form that people use. Each has
   to be found. Needs real data: see d1.mjs. EACH=20 puts every place into twenty sentences (one by default), PART=1/4 takes a
   quarter of the places, and SHOW=40 prints that many of the wrong ones.

   Two places can have the very same name in the same state, such as the village and the town of Naples, New York. Then either is
   right as long as the other is offered with it. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { locate, normalize } from "../src/lookup.ts";
import { isWord } from "../src/evidence.ts";
import { databases } from "./d1.mjs";

const env = databases();
const [part, parts] = (process.env.PART ?? "1/1").split("/").map(Number);
const each = Number(process.env.EACH ?? 1);
/** {p} is the name with its state. */
const frames = [
  "when is trash day in {p}",
  "{p} trash pickup",
  "who do i call about a pothole in {p}?",
  "is there a farmers market in {p} on saturdays",
  "Does {p} have a dog park?",
  "how much does {p} spend on police",
  "is crime going up in {p}",
  "do i need a permit to build a deck in {p}",
  "{p}",
  "what are the library hours in {p}",
  "is the pool in {p} open yet",
  "who is the mayor of {p}",
  "property tax {p}",
  "can someone tell us when the road in {p} reopens",
  "my water is brown, i live in {p}",
  "How many people live in {p}?",
  "is it legal to burn leaves in {p} or do i need a permit",
  "where can i get rid of an old couch near {p}",
  "{p} parking ticket",
  "is there a bus from {p} to the airport",
];
const short = {
  al: "Ala",
  az: "Ariz",
  ar: "Ark",
  ca: "Calif",
  co: "Colo",
  ct: "Conn",
  de: "Del",
  fl: "Fla",
  ga: "Ga",
  il: "Ill",
  in: "Ind",
  ks: "Kan",
  ky: "Ky",
  la: "La",
  md: "Md",
  ma: "Mass",
  mi: "Mich",
  mn: "Minn",
  ms: "Miss",
  mo: "Mo",
  mt: "Mont",
  ne: "Neb",
  nv: "Nev",
  nh: "N.H",
  nj: "N.J",
  nm: "N.M",
  ny: "N.Y",
  nc: "N.C",
  nd: "N.D",
  ok: "Okla",
  or: "Ore",
  pa: "Pa",
  ri: "R.I",
  sc: "S.C",
  sd: "S.D",
  tn: "Tenn",
  tx: "Tex",
  vt: "Vt",
  va: "Va",
  wa: "Wash",
  wv: "W.Va",
  wi: "Wis",
  wy: "Wyo",
  me: "Me",
  oh: "Oh",
  ia: "Ia",
  id: "Id",
};
const low = (s) => s.toLowerCase();
/** The forms of a state after a name. `end` is true at the end of the sentence, where even "or" and "me" are clear. */
const forms = [
  (n, c, full) => `${n}, ${full}`,
  (n, c, full) => `${n} ${full}`,
  (n, c) => `${n}, ${c.toUpperCase()}`,
  (n, c) => `${n} ${c.toUpperCase()}`,
  (n, c, full) => (short[c] ? `${n}, ${short[c]}.` : `${n}, ${full}`),
  (n, c, full) => (short[c] ? `${n} ${short[c].replace(".", "")}` : `${n} ${full}`),
  (n, c, full) => `${low(n)} ${low(full)}`,
  (n, c, full, end) => (end ? `${low(n)} ${c}` : `${low(n)} ${low(full)}`),
  (n, c, full) => `${n} in ${full}`,
];

const db = new DatabaseSync((process.env.MCP_BUILD ?? "../build") + "/us.db", { readOnly: true });
const own = db
  .prepare(
    "SELECT p.id,p.name,p.kind,p.state,p.population,p.function does,s.name whole FROM places p JOIN places s ON s.id=p.state WHERE p.active=1 AND p.kind IN ('city','town','county') AND p.id<>p.state ORDER BY p.id",
  )
  .all();
// Bethesda and the others without a government, by the name that people use.
const { results: areas } = await env.DB_us.prepare(
  "SELECT DISTINCT a.id,a.name,'area' kind,p.state,a.people population,s.name whole FROM areas a JOIN places p ON p.id=a.id JOIN places s ON s.id=p.state ORDER BY a.name,a.id",
).all();
// Shelby Charter Township has 80,000 people, and nobody says "Charter".
const everyday = (name) => name.replace(/ (?:Charter|Civil|Consolidated) (?=Township$)/, " ");
// The names as people write them, and as the list doesn't have them.
const ways = [
  (n) => everyday(n),
  (n) => everyday(n).replace(/ Township$/, " Twp"),
  (n) => everyday(n).replace(/^(.*) Township$/, "township of $1"),
  (n) => n.replace(/ County$/, " Co."),
  (n) => n.replace(/^(.*) County$/, "county of $1"),
  (n) =>
    n
      .replace(/\bSt\. /, "Saint ")
      .replace(/\bMount /, "Mt. ")
      .replace(/\bFort /, "Ft. "),
  (n, p) => (p.kind === "city" && p.does === "Borough" ? `${n.replace(/ Borough$/, "")} Borough` : n),
  (n) => n.replace(/[-’']/g, (c) => (c === "-" ? " " : "")),
];
// A few in Kansas and the Dakotas have a number or a slash that nobody writes the same way.
const written = own
  .filter((p) => !/\d|\//.test(p.name))
  .flatMap((p) => ways.map((way) => ({ ...p, said: way(p.name, p) })).filter((x) => x.said !== p.name));
// "Loudoun, Virginia" is the county, when no city and no town there has the name. A name that is a word needs more around it.
const term = env.DB_us.prepare("SELECT 1 one FROM name_index n JOIN places p ON p.id=n.id WHERE n.term=? AND p.state=? AND p.active=1 AND p.kind IN ('city','town','state')");
const bare = [];
for (const p of own.filter((p) => p.kind === "county" && p.state !== "ny" && / (?:County|Parish)$/.test(p.name))) {
  const said = p.name.replace(/ (?:County|Parish)$/, "");
  if (!isWord(normalize(said)) && !(await term.bind(normalize(said), p.state).first("one"))) bare.push({ ...p, said });
}
const places = [...own, ...areas, ...written, ...bare].filter((_, i) => i % parts === part - 1);
const words = (n) =>
  normalize(everyday(n))
    .replace(/^(?:city|town|village) of (?:the )?/, "")
    .replace(/ (?:city|town|village|county|parish|borough)$/, "");
let asked = 0;
let offered = 0;
const wrong = [];
const byForm = forms.map(() => 0);
const slow = [];
for (const [i, p] of places.entries())
  for (let k = 0; k < each; k++) {
    const f = (i + k) % forms.length;
    // Seven steps through the sentences, so that every form meets every one.
    const frame = frames[(i * 7 + k) % frames.length];
    // "Naples in Florida" by itself is no question.
    const form = forms[frame === "{p}" && f === 8 ? 0 : f];
    const q = frame.replace(
      "{p}",
      form(
        (p.said ?? p.name).replace(/^\((City|Town|Village) of\) /, "$1 of "),
        p.state,
        p.whole,
        frame.endsWith("{p}"),
      ),
    );
    // Nobody can tell "Why AZ trash pickup" from a question about Arizona.
    if (p.name === "Why" && !/\b(?:in|near|of|from) Why\b/.test(q)) continue;
    asked++;
    const began = performance.now();
    const found = await locate(env.DB_us, q);
    slow.push(performance.now() - began);
    const at = found.places.findIndex(
      // New Kent is a spot in New Kent County, and either name means the county.
      (x) =>
        (x.id === p.id && (p.kind === "area" ? x.area?.name === p.name || x.name.replace(/ (?:County|Parish)$/, "") === p.name : !x.area || p.said === x.area.name)) ||
        // Zia Pueblo is a nation, and not only a spot in Sandoval County.
        (p.kind === "area" && x.kind === "tribe" && / (?:pueblo|tribal|indian) /.test(` ${normalize(p.name)} `)),
    );
    const [first] = found.places;
    const same = first && [p.name, p.said ?? p.name].some((n) => words(first.area?.name ?? first.name) === words(n));
    if (at === 0) continue;
    // `clear` is a county fifty times the size of a spot without a government that has its name.
    if (at > 0 && same && (!found.sure || found.clear)) offered++;
    else {
      wrong.push({
        q,
        want: p.id,
        got:
          found.places
            .slice(0, 3)
            .map((x) => x.id)
            .join(", ") || "nothing",
        missing: found.missing,
      });
      byForm[f]++;
    }
  }
// Without its state the box may ask, or find nothing. It may not be sure of a place that nobody calls by this name.
const known = db.prepare("SELECT 1 one FROM places WHERE id=? AND name=?");
const called = env.DB_us.prepare("SELECT 1 one FROM name_index WHERE term=? AND id=?");
let alone = 0;
for (const [i, p] of own.filter((_, i) => i % parts === part - 1).entries()) {
  const name = p.name.replace(/^\((City|Town|Village) of\) /, "$1 of ");
  const q = frames[(i * 7) % frames.length].replace("{p}", name);
  const { places: got, sure, correction } = await locate(env.DB_us, q);
  alone++;
  const [first] = got;
  if (!first || correction || (got.length > 1 && !sure) || known.get(first.id, p.name)) continue;
  if (words(first.area?.name ?? first.name) === words(p.name)) continue;
  if (await called.bind(normalize(name), first.id).first("one")) continue;
  wrong.push({ q, want: p.id, got: first.id + (first.area ? ` (${first.area.name})` : "") });
}
for (const w of wrong.filter(
  (_, i) => i % Math.max(1, Math.floor(wrong.length / Number(process.env.SHOW ?? 30))) === 0,
))
  console.log(`✖ “${w.q}” wants ${w.want}, got ${w.got}${w.missing ? ` | ${w.missing.slice(0, 80)}` : ""}`);
slow.sort((a, b) => a - b);
console.log(
  `${asked} sentences with ${places.length} places. ${asked - offered - wrong.length} right, ${offered} offered beside another of that name, ${wrong.length} wrong (by form: ${byForm.join(" ")}).`,
  `${alone} more without a state.`,
  `${slow[slow.length >> 1].toFixed(1)} ms each, the slowest ${slow.at(-1).toFixed(0)}.`,
);
assert.equal(wrong.length, 0);
