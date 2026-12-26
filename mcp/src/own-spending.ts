import rulers from "../../registry/rulers.json" with { type: "json" };
import type { Item } from "../../site/src/country/checked.ts";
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
/** What isn't counted as the Bureau does, for the total. */
const HOLDS: Record<string, string> = {
  "wi/spending": "Water, sewer and electricity aren’t in it.",
  "mn/spending-cities": "Water, sewer, electricity and hospitals aren’t in it.",
  "mn/spending-townships": "What repays loans isn’t in it.",
  "mi/spending": "It also holds bodies linked to the place, and what repays loans.",
  "ri/spending": "Schools and debt payments aren’t in it.",
};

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
