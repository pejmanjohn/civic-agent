/* The answers about a town's tax bill that were published wrong, put right in front of the data until it is published again. Every page, answer and agent reads the facts of a place
   through this.
   1. A wrong school district. The list behind them found a district by its number, and Barrington, Illinois got the 220 of Reavis Township, which has no land there.
   2. The cents of another district. For some cities Illinois's table has the school rate of a corner, or of the town next to it. Their receipt goes, and the page has the county's.
   3. How many cities stand beside one in Illinois, without those.
   4. A homeowner's tax that was told as everybody's, a tax without the year in which it is due, and Minnesota's towns under "City halls".
   5. California's limit of 2% a year, without what isn't in it.
   What isn't the published answer any more is left alone, so the next publish ends this by itself, and then this file can go. registry/bills_right.py makes the list for 1 and 2. */
import list from "../../registry/bills-right.json" with { type: "json" };
import { teaching } from "./teach.ts";
import { wholeState } from "./corrected.ts";
import { inOtherWords } from "./reworded.ts";

/** Where it is in the answer, what was published there, and what is right. `null` for a part that isn't there. */
type Part = [path: (string | number)[], was: unknown, now: unknown];
type Node = Record<string | number, unknown>;
/** For each answer its parts, or what it said when all of it goes. */
const RIGHT = new Map<string, Record<string, Part[] | string>>(Object.entries({ ...(list as unknown as Record<string, Record<string, Part[] | string>>), ...wholeState }));

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** What holds the last step of a path, and that step. */
function reach(from: Node, path: Part[0]): [Node | undefined, string | number] {
  let at: unknown = from;
  for (const step of path.slice(0, -1)) at = (at as Node | undefined)?.[step];
  return [at as Node | undefined, path.at(-1)!];
}

/** In these states a town's rates are those of a home with its owner in it, and in South Dakota "2023" is due in 2024. The same words as in engine/receipts.py. */
const OWNED = new Set(["az", "mi", "sd", "vt"]);
/** How many stand beside a city in Illinois, by the count before the 74 receipts went. The middle ones stay at 12 and 8 cents. */
const COUNTED: Record<number, number> = { 434: 394, 832: 798 };
type Slip = { beside?: { n?: number }; of: string; year: string; due?: string; small: string; how: string; estimate?: true; lines: { name: string; who: string }[] };
/** A district on a receipt where somebody in the town lives in another one. People decide that, as on the page of who decides, and the published receipts went by land. */
const SOME = ". Some homes are in another district", ELSEWHERE = /Some homes are in another district$|, by address$/, NOBODY = /^(?:The school districts here|A state tax|All the school districts|It )/;
function elsewhere(town: string): boolean {
  // Nobody pays a tax to the schools of a military base, and those have no page here.
  const all = teaching(town).filter((d) => d.id), of = (grades: string) => new Set(all.filter((d) => d.grades === grades).map((d) => d.id));
  if (new Set(all.map((d) => d.id)).size < 2) return false;
  // One for the lower grades and one for the upper, over the same homes.
  return !!of("all").size || of("lower").size > 1 || of("upper").size > 1;
}
/** California State Board of Equalization, Publication 29: new building is valued by itself, and a value that was lowered for a while can rise faster until it is back. */
const LIMIT = "A home’s taxed value goes up 2% a year at most, until it has a new owner.", NOT_IN_IT = " New building adds to it, and a value that was lowered in a weak market can come back faster.";
function limited(fact: Node) {
  const say = fact.say as string, rise = fact.rise as { note: number } | undefined, end = (rise?.note ?? 0);
  if (!rise || !say.slice(0, end).endsWith(LIMIT)) return;
  fact.say = say.slice(0, end) + NOT_IN_IT + say.slice(end);
  rise.note = end + NOT_IN_IT.length;
}
function worded(id: string, fact: Node) {
  if (fact.id === "tax-up" && id.slice(0, 2) === "ca") return limited(fact);
  const slip = fact.receipt as Slip | undefined, state = id.slice(0, 2), [say, label] = [fact.say, fact.label] as [string, string];
  if (fact.id !== "receipt" || !slip) return;
  if (state === "il" && slip.of === "town" && slip.beside?.n) slip.beside.n = COUNTED[slip.beside.n] ?? slip.beside.n;
  const schools = slip.of === "town" ? slip.lines.find((l) => l.name === "Schools" && l.who && !NOBODY.test(l.who)) : undefined;
  if (schools && !ELSEWHERE.test(schools.who) && elsewhere(id)) schools.who += SOME;
  // Where the first sentence ends. A state's receipt has no mark for it.
  const lead = typeof fact.lead === "number" ? fact.lead : say.length;
  let [first, rest] = [say.slice(0, lead), say.slice(lead)];
  if (slip.of === "town" && OWNED.has(state) && !/homeowner’s/.test(first)) {
    first = first.replace(/ of (?:the )?property tax in /, " of a homeowner’s property tax in ");
    fact.label = label.replace("of every property tax dollar", "of a homeowner’s property tax dollar");
    slip.small = slip.estimate ? "An estimate if the owner lives there. Yours can differ." : "Out of every $100 if the owner lives there. Yours can differ.";
    // Vermont has a note of its own at the end, and in Michigan's these words are there.
    if (!slip.how.includes("It is for a home the owner lives in.")) slip.how = slip.how.replace(/(?= Many households pay |$)/, " It is for a home the owner lives in.");
  }
  if (state === "sd" && !slip.due) {
    const due = String(Number(slip.year) + 1);
    first = first.replace(`, by the rates of ${slip.year}`, `$& for the tax due in ${due}`).replace(new RegExp(` in ${slip.year}(?=[.,])`), ` for ${slip.year}, due in ${due}`);
    fact.label += `, due in ${due}`;
    slip.how += ` The tax for ${slip.year} is due in ${due}.`;
    slip.due = due;
  }
  if (state === "mn" && slip.of === "county") {
    for (const l of slip.lines) if (l.name === "City halls") [l.name, l.who] = ["Cities and towns", "All of them in the county"];
    rest = rest.replace(/([Cc])ity halls got/, "$1ities and towns got");
  }
  fact.say = first + rest;
  if (fact.lead !== undefined) fact.lead = first.length;
}

/** The facts of a place as they are in the database, with these answers put right. */
export function billsRight(id: string, published: string): string {
  const facts = inOtherWords(published);
  const wrong = RIGHT.get(id), state = id.slice(0, 2);
  if (!wrong && !(OWNED.has(state) || state === "mn" || state === "il" || state === "ca") && !(teaching(id).length && facts.includes('"id":"receipt"'))) return facts;
  const all = JSON.parse(facts) as (Node & { id: string })[];
  const kept = all.filter((fact) => {
    const how = wrong?.[fact.id];
    if (typeof how === "string") return fact.say !== how;
    const parts = (how ?? []).map(([path, was, now]) => ({ at: reach(fact, path), was, now }));
    // One sentence and the rows under it belong together, so all of them are the old ones, or none is touched.
    if (parts.every(({ at: [holder, key], was }) => holder && same(holder[key], was)))
      for (const { at: [holder, key], now } of parts)
        if (now === null) delete holder![key];
        else holder![key] = now;
    worded(id, fact);
    return true;
  });
  return JSON.stringify(kept);
}
