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
  "mi/spending": "All accounts are in it, also debt payments and other bodies linked to the place. Money moved between accounts isn’t.",
  "ri/spending": "Schools, debt payments, water, sewer and some projects aren’t in it.",
};

/** The total of Washington's auditor. The page of a place says it without utilities and the answer said it with them, and nobody could tell
    why one had $1,753 and the other $2,509. So the answer has both. */
const SAO = "wa/spending-cities-and-counties/sao_spending";
const NAMES: Record<string, string> = { ...PIPES, "Sewer and reclaimed water": "sewers", "Cable and internet": "cable", "Combined utilities": "other utilities" };
const whole = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);
export const POWER = "Electric or gas utility";
/** What people call each of them, and what we call it. */
const CALLED: [words: string, line: string, ours: string][] = [
  ["water", "Water", "water"], ["sewers?|sewage", "Sewer and reclaimed water", "sewers"], ["garbage|trash", "Garbage and recycling", "garbage"],
  ["storm ?water|storm drains?", "Storm drainage", "storm drains"], ["electricity|power", POWER, "electricity"],
];
// "Storm water" is no water.
const calledIn = (words: string) => CALLED.filter(([w]) => new RegExp(`\\b(?:${w})\\b`, "i").test(words.replace(/storm ?water/gi, "storm drains")));
const PIPE = `(?:the |its |any )?(?:public )?(?:utilit(?:y|ies)|${CALLED.map(([words]) => words).join("|")})\\b`;
const LIST = `${PIPE}(?:(?:,| and| or|, and|, or)\\s*${PIPE})*`;
/** "Spending per resident without water and sewers": which lines of the file they mean, and the rest of the question. Without this the
    older search heard "sewer" and gave what the sewers cost. */
export const withoutThem = (query: string): { rest: string; lines: string[]; names: string[] } | undefined => {
  const [asked] = new RegExp(`,? *\\b(?:without|not (?:counting|including)|excluding|(?:if you )?leav(?:e|ing) out|minus|apart from|except(?: for)?)\\s+${LIST}(?: bills?)?`, "i").exec(query) ?? [];
  const rest = asked && query.replace(asked, " ").replace(/\s+/g, " ").trim();
  if (!asked || !rest || !/\b(?:spen[dt]\w*|budgets?)\b/i.test(rest)) return;
  if (/\butilit/i.test(asked)) return { rest, lines: Object.keys(PIPES), names: ["utilities"] };
  const said = calledIn(asked);
  return { rest, lines: said.map(([, line]) => line), names: said.map(([, , ours]) => ours) };
};
/** Most files have no line to take off. Then the answer is the whole total, and it has to say so: Madison's "without water" was $290 for
    each resident, which is what its water costs. Nothing where the state leaves them out of its total anyway. */
export const stillIn = (names: string[], line = "") => {
  const out = /[^.]*\baren’t\b/.exec(line.replace(/Construction and debt payments aren’t in it\./, ""))?.[0].toLowerCase() ?? "";
  const left = names.filter((n) => !out.includes(n === "utilities" ? "water" : n.replace(/s$/, "")));
  return left.length ? `We can’t take ${listed(left)} out of this total.` : undefined;
};
/** "What does it spend on electricity and water?": no line of the file has "electricity" in its name, so the older search gave the water
    alone, or everything a place spends. */
export const onPower = (query: string): string[] | undefined => {
  const [asked] = new RegExp(`\\bspen[dt]\\w*\\b.*\\bon ${LIST}`, "i").exec(query) ?? [];
  const lines = asked ? calledIn(asked.replace(/^.*\bon /i, "")).map(([, line]) => line) : [];
  return lines.includes(POWER) ? lines : undefined;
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
  /\b(?:utilit(?:y|ies)|electricity|power)\b/i.test(query) &&
  !(/^(?:wi|mn)\/spending[^/]*\/(?:spent|spending)/.test(f.measure_id) && withoutThem(query));
/** Whether a figure of the older search may take the place of the answer. Several lines added up have no figure of their own: "Combined
    utilities" holds $170 of 2019 in Bellevue. And "without storm drains" got what the storm drains cost, because one line has that name. */
export const fitsIn = (query: string, f: { measure_id: string; category: string }, is?: { category?: string; worked_out?: string }) =>
  !tooWide(query, f) &&
  ![UTILITIES, POWER].includes(is?.category ?? "") &&
  !(withoutThem(query) && (f.category || is?.worked_out)) &&
  (f.category !== "Combined utilities" || /\bcombined\b/i.test(query));
export const onUtilities = (query: string) =>
  /\b(?:spen[dt]\w*|pays?|paid|costs?|budget\w*)\b.*\bon (?:\w+ )?utilities\b|\butilit(?:y|ies) (?:spending|costs|budget)\b/i.test(query) && !/\b(?:revenue|bills?|debt)\b/i.test(query);

/** What is left of "utilities in Bellevue" without the place. */
export const onlyUtilities = (words: string) => /^\W*(?:(?:the|its|city|public) )*utilit(?:y|ies)\W*(?:in|for|of|at)?\W*$/i.test(words);

/** The utilities in that total, the largest first, and what is left for each resident without all of them. One that costs less than a
    dollar for each resident is taken off and not named. */
export function utilities(b: Book, f: { period: string }, total: number, people: number | undefined, lines = Object.keys(PIPES)) {
  if (!people) return;
  const all = lines.flatMap((c) => {
    const value = b.all(SAO, c).find((x) => x.period === f.period)?.value;
    return value ? [{ name: NAMES[c], value }] : [];
  });
  const names = all.filter((u) => u.value / people >= 1).sort((x, y) => y.value - x.value);
  // One line can hold several of them, and then nobody can take the water out of it.
  const mixed = !lines.includes("Combined utilities") && b.all(SAO, "Combined utilities").some((x) => x.period === f.period && x.value / people >= 1);
  if (!names.length) return;
  const said = names.map((u) => u.name);
  const value = all.reduce((n, u) => n + u.value, 0);
  return { value, mixed, parts: listed(all.map((u) => `${whole(u.value)} of ${u.name}`)), each: usd(value / people), names: listed(said.length > 4 ? [...said.slice(0, 3), "other utilities"] : said), without: usd((total - value) / people) };
}

/** What is taken off a state's total, in words. */
const LESS: Record<string, string> = {
  "Money moved out to other accounts, and other financing uses": "money moved to other accounts",
  "Debt payments": "debt payments",
  "Money given to schools": "money given to schools",
  "Paying back bonds": "what paid back bonds",
  "Paying back other long-term loans": "what paid back other loans",
};

/** `worked_out` is there when the number is more than one line of the file. The reply holds the state's own total beside this one, and a
    reader had $4.4 million and $5,053,461 for one year without a word on why. */
export function ownCount(b: Book, item: Item | undefined): { f: Figure; holds?: string; by: string; worked_out?: string } | undefined {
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
    const named = (parts: string[][] = [], lists: Figure[][]) =>
      parts.flatMap(([, c], i) => {
        const n = lists[i].find((f) => f.period === last.period)?.value;
        return n ? [`${whole(n)} of ${LESS[c] ?? c.toLowerCase()}`] : [];
      });
    const [sum, off] = [named(r.add, add), named(r.less, less)];
    const worked_out = off.length
      ? `The state’s file has ${whole(at(add))} in all. The answer leaves out ${listed(off)}.`
      : sum.length > 1
        ? `The state’s file has ${listed(sum)}. The answer adds them up.`
        : undefined;
    return { f: { ...last, value }, by, ...(worked_out && { worked_out }), ...(item === "spending" && HOLDS[r.source] && { holds: HOLDS[r.source] }) };
  }
}
