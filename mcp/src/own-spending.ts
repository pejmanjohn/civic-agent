import rulers from "../../registry/rulers.json" with { type: "json" };
import { usd } from "../../site/src/country/amounts.ts";
import type { Item } from "../../site/src/country/checked.ts";
import { PIPES } from "../../site/src/lib/utilities.ts";
import type { Book, Figure } from "./book.ts";

/* What a state's own office says a place spent, for where the Census Bureau's count doesn't agree with it. registry/rulers.json
   says which numbers count the same thing. */

type Rule = {
  number: string;
  source: string;
  add: string[][];
  less?: string[][];
  kinds: string[];
  because?: string;
};
/** New Jersey's is a budget, and Washington's numbers stand for the Bureau's in every answer already. */
const rules = (rulers as Rule[]).filter(
  (r) =>
    r.because &&
    ["spending", "police", "fire", "roads"].includes(r.number) &&
    !/^(?:us|wa|nj)\//.test(r.source),
);
/** The numbers that a book has to read for its state. */
export const ownSpending = (state: string) => [
  ...new Set(rules.filter((r) => r.source.startsWith(state + "/")).map((r) => `${r.source}/${r.add[0][0]}`)),
];
/** What is in the total and what isn't, as far as the state's file says it. */
export const HOLDS: Record<string, string> = {
  "wi/spending": "Construction and debt payments are in it. Water, sewer and electricity aren’t.",
  "mn/spending-cities": "Construction and debt payments are in it. Water, sewer, electricity and hospitals aren’t.",
  "mn/spending-townships": "Construction is in it. Water, sewer and what repays loans aren’t.",
  "mi/spending": "All accounts are in it, also debt payments and other bodies linked to the place.",
  "ri/spending": "Schools, debt payments, water, sewer and some projects aren’t in it.",
};

/** The total of Washington's auditor. The page of a place says it without utilities and the answer said it with them, and nobody could tell
    why one had $1,753 and the other $2,509. So the answer has both. */
const SAO = "wa/spending-cities-and-counties/sao_spending";
const NAMES: Record<string, string> = { ...PIPES, "Sewer and reclaimed water": "sewers", "Cable and internet": "cable", "Combined utilities": "other utilities" };
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
/** "Spending per resident without utilities" asks for the total, which says both. The older search heard "sewer" and gave what the sewers
    cost. The words that ask for it go, and the rest is the question about the total. */
export const withoutThem = (query: string) => {
  const pipe = "(?:the |its |any )?(?:public )?(?:utilit(?:y|ies)|water|sewers?|sewage|garbage|trash|storm ?water|storm drains?|electricity|power)";
  const out = query.replace(new RegExp(`,? *\\b(?:without|not (?:counting|including)|excluding|(?:if you )?leav(?:e|ing) out|minus|apart from|except(?: for)?)\\s+${pipe}(?:(?:,| and| or|, and|, or)\\s*${pipe})*(?: bills?)?`, "i"), " ");
  return out !== query && /\b(?:spen[dt]\w*|budgets?)\b/i.test(out) ? out.replace(/\s+/g, " ").trim() : undefined;
};
/** The name that all of them go by together. */
export const UTILITIES = "Utilities";
export const NOT_IN = "Construction and debt payments aren’t in it.";
export const EARLY = "It is what the place told the state auditor, and it can still change.";
/** The newest year of a number from the auditor's file, where that year isn't closed. */
export const early = (f: { measure_id: string; status?: string } | undefined) =>
  f?.status === "provisional" && /^wa\/spending-cities-and-counties\/sao_(?:spending|revenue|capital)$/.test(f.measure_id) ? ` ${EARLY}` : "";
/** "What does it spend on utilities?" isn't answered by everything a place spends, or by what its fire department costs. Wisconsin's and
    Minnesota's totals have no utilities in them, so there the total is the answer to "without utilities". */
export const tooWide = (query: string, f: { measure_id: string; category: string } | undefined) =>
  !!f &&
  !f.category &&
  /^[a-z]{2}\/spending/.test(f.measure_id) &&
  /\butilit(?:y|ies)\b/i.test(query) &&
  !(/^(?:wi|mn)\/spending[^/]*\/(?:spent|spending)/.test(f.measure_id) && withoutThem(query));
export const onUtilities = (query: string) =>
  /\b(?:spen[dt]\w*|pays?|paid|costs?|budget\w*)\b.*\bon (?:\w+ )?utilities\b|\butilit(?:y|ies) (?:spending|costs|budget)\b/i.test(query) && !/\b(?:revenue|bills?|debt)\b/i.test(query);

/** The utilities in that total, the largest first, and what is left for each resident without all of them. One that costs less than a
    dollar for each resident is taken off and not named. */
export function utilities(b: Book, f: { period: string }, total: number, people: number | undefined) {
  if (!people) return;
  const all = Object.keys(PIPES).flatMap((c) => {
    const value = b.all(SAO, c).find((x) => x.period === f.period)?.value;
    return value ? [{ name: NAMES[c], value }] : [];
  });
  const names = all.filter((u) => u.value / people >= 1).sort((x, y) => y.value - x.value);
  if (!names.length) return;
  const said = names.map((u) => u.name);
  const value = all.reduce((n, u) => n + u.value, 0);
  return { value, each: usd(value / people), names: listed(said.length > 4 ? [...said.slice(0, 3), "other utilities"] : said), without: usd((total - value) / people) };
}

export function ownCount(b: Book, item: Item | undefined): { f: Figure; holds?: string; by: string } | undefined {
  for (const r of rules) {
    if (r.number !== item || !r.source.startsWith(b.id.split("/")[0] + "/") || !r.kinds.includes(b.kind)) continue;
    const all = (parts: string[][] = []) => parts.map(([m, c]) => b.all(`${r.source}/${m}`, c));
    const [add, less] = [all(r.add), all(r.less)];
    const last = add[0]?.filter((f) => f.status !== "partial").at(-1);
    if (!last) continue;
    const at = (lists: Figure[][]) =>
      lists.reduce((n, list) => n + (list.find((f) => f.period === last.period)?.value ?? 0), 0);
    const value = at(add) - at(less);
    if (value <= 0) continue;
    const by = b.source(last.measure)?.publisher ?? "the state";
    return { f: { ...last, value }, by, ...(item === "spending" && HOLDS[r.source] && { holds: HOLDS[r.source] }) };
  }
}
