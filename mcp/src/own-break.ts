/* What stands under "Discounts" on the page about two bills, for the home that somebody owns and lives in.

   The rule is that no amount stands there. Minnesota's "40% of the first $95,000 isn't taxed" went to everybody, and a home worth $517,200
   gets nothing. Maine's $25,000 needs 12 months of owning a home, and Florida's $150,000 isn't for people who are new there. So the line
   only says that there is a break, and leads to the page that says who gets it.

   Every state leads there. For a day ten of them had a sentence of their own, as the whole truth for everybody. But each has a day on
   which one has to own the home and live there, or a form to hand in by some day, and whoever misses it gets less, or nothing. */

import type { Who } from "./counties.ts";
import type { Rule } from "./rule-years.ts";

/** Where "there is a break for the home you live in" would be wrong for many: it is up to the town, to one's income, or it is for every
    home. No amounts here either. */
export const SOME: Record<string, string> = {
  ak: "Some cities and boroughs have a break for the home you live in. We found none from the state",
  ct: "Only some towns give a break for the home you live in",
  ks: "Every home gets a break on the statewide school tax, and nobody has to ask for it",
  ma: "Only some cities and towns give a break for the home you live in",
  ne: "Every property gets a credit against its school tax, and nobody has to ask for it",
  nh: "Owners with a low income can get part of the state’s education tax back",
  nj: "Owners whose income is under a limit can get money back, paid to them. It is called ANCHOR",
  nv: "There is a limit on how fast the tax on the home you live in can rise, if you claim it",
  ri: "Some cities and towns give a break for the home you live in, and some don’t",
  vt: "Tell the state each year that you live there, or you can pay a higher school tax rate",
};
export const GENERAL = "There is a break for the home you live in";
/** What the link says where the sentence has said already who gets it. */
const SEE: Record<string, string> = { ks: "See how much", ne: "See how much", nv: "See how", vt: "See how" };
const NONE = /^(?:We found no|No general)\b/;

/** What to look for, and where the rule stands at length. `see` is nothing where we found no break at all. */
export function ownBreak(rule: Rule | undefined, who: Who): { say: string; see?: string } {
  const state = who.id.split("/")[0];
  if (!rule) return { say: "Most states take something off for the home you live in. Ask if yours does." };
  if (!SOME[state] && NONE.test(rule.title)) return { say: `${rule.title}.` };
  return { say: `${SOME[state] ?? GENERAL}.`, see: SEE[state] ?? "See who gets it, how much, and until when" };
}

/* "The taxed value can rise 3% a year at most" stood under "Your home's value", and in most of these states a sale ends that. Whoever
   bought a home last year is the one who asks why the bill went up. So the line has no percent, and it has what ends the limit. */
const SOLD = "There is a limit on how fast its taxed value can rise, until the home is sold. New building isn’t in it";
const BUILT = "There is a limit on how fast its taxed value can rise. New building isn’t in it";
export const LIMITED: Record<string, string> = {
  al: SOLD, fl: SOLD, mi: SOLD, nm: SOLD, ok: SOLD, sc: SOLD, wy: SOLD,
  tx: "There is a limit on how fast its taxed value can rise, from your second year there until the home is sold. New building isn’t in it",
  ar: BUILT, az: BUILT,
  // The limit is on the most it can be taxed on. In a weak market the taxed value lies below that, and can catch up faster.
  or: "There is a limit on how fast the highest value it can be taxed on goes up. New building isn’t in it",
  dc: "There is a limit on how fast its taxed value can rise, once you have the break for living there",
  la: "A very large jump in its value is spread over four years, until the home is sold",
  md: "There is a limit on how fast its taxed value can rise, once you have applied for it",
  nv: "There is a limit on how fast the tax on it can rise, once you have claimed it",
  pr: "Its value stays at 1957 costs, but rates can change",
};
