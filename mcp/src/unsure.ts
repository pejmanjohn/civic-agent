/* What the Census Bureau's file of local money gets wrong too often to compare or rank. engine/ruler.py holds that file against the
   lists that some states keep of the same money, and prints these shares. Run it after each new file, and copy them again. */

import { amountOf, Amount, cautionAlone, itemOf, trust, twoDigits, type Sized } from "../../site/src/country/checked.ts";

type Off = Partial<Record<string, string>>;
const debt = (where: string, share: string) =>
  `In ${where}, where the state counts the same debt, the Census Bureau’s number was off by two times or more for ${share}.`;
const counted = (what: string, share: string) =>
  `Where a state counts the same ${what}, the Census Bureau’s number was off by a quarter or more for ${share}.`;
const shares: Record<string, Off> = {
  debt: {
    city: debt("Texas and Minnesota", "1 city in 6"),
    town: debt("Texas and Minnesota", "1 city in 6"),
    county: debt("Texas", "1 county in 9"),
    district: debt("Texas", "1 special district in 10"),
    school: debt("Texas", "1 school district in 40"),
  },
  "property-tax": {
    city: counted("tax", "1 city in 3"),
    town: counted("tax", "1 town in 5"),
    county: counted("tax", "1 county in 7"),
    district: counted("tax", "1 special district in 6"),
  },
};

/** Every subject that is a line of what places spent. Nobody reviews those numbers for a single place, so they stand beside nobody's.
    What whole states spent is reviewed. See checked.ts. */
const SPENT: Record<string, string> = {
  spending: "",
  police: "Police",
  fire: "Fire",
  jails: "Jails and courts",
  roads: "Roads",
  parks: "Parks and recreation",
  libraries: "Libraries",
  water: "Water and sewer",
  housing: "Housing",
  health: "Health and hospitals",
};
const never = (category: string, kind: string) =>
  kind === "state" || kind === "country" ? undefined : cautionAlone(kind, itemOf(category));

/** Did the Census Bureau estimate more than half of this number itself? Its mark in docs/format.md says exactly that. It describes places like this one, not this one, so it is told as
    an estimate, and it stands beside nobody. For a count of residents and for a survey the same mark only says how the count is made. */
export const filledIn = ({ measure, status }: { measure: string; status?: string }) =>
  status === "estimated" &&
  /^(?:us\/)?(?:spending-(?:governments|schools)|services-government-jobs)\//.test(measure);
/** What a program is told beside such a number, which it gets with two digits. */
export const ESTIMATE =
  "The Census Bureau estimated more than half of this number itself. Say first that it is the Bureau’s own estimate, and say “about”. It describes places like this one, not this one, so don’t rank it or compare it.";
/** How often a number was off by two times or by a quarter, where the answer itself says so. */
export const wrongTooOften = (id: string, kind: string) => shares[id]?.[kind];
/** Why a number of the Bureau's isn't compared for this kind of place, by the name of the subject. Nothing when it can be. */
export const unsure = (id: string, kind: string) =>
  shares[id]?.[kind] ?? (id in SPENT ? never(SPENT[id], kind) : undefined);
/** The subject that one line of the file belongs to. */
const subjectOf = (measure: string, category: string) =>
  !/^(?:us\/)?spending-governments\//.test(measure)
    ? ""
    : /\/(?:debt|borrowed)$/.test(measure)
      ? "debt"
      : measure.endsWith("/revenue") && category === "Property tax"
        ? "property-tax"
        : "";
export const unsureLine = (measure: string, category: string, kind: string) =>
  unsure(subjectOf(measure, category), kind) ??
  (/^(?:us\/)?spending-governments\/(?:spending|capital)$/.test(measure) ? never(category, kind) : undefined);
const spentLine = /^us\/spending-governments\/(?:spending|capital)$/;
/** What a measure counts. The note in the record on how often fire is off is older than the count of 2026-12-26 in checked.ts, and
    every number of it comes with the newer one. */
export const defined = (definition: string | null | undefined) =>
  definition?.replace(/ ?Beside the states' own lists, fire protection is off by a quarter or more for 1 city in 10\./, "");
/** One exact number of the file as a program gets it: as it is where somebody has confirmed it, with two digits and its caution where
    nobody has, and with the caution alone where another count says something else. Anything else stays as it is. With `people` it is the
    amount for each of them. */
export function told<T extends { value: number; status?: string }>(
  row: T,
  who: Sized,
  { measure_id, category, period }: { measure_id: string; category: string; period: string },
  people?: number,
): Omit<T, "value"> & { value?: number; about?: number; careful?: string } {
  const { value, ...rest } = row;
  if (filledIn({ measure: measure_id, status: row.status }))
    return { ...rest, about: twoDigits(people ? value / people : value), careful: ESTIMATE };
  if (!spentLine.test(measure_id)) return people ? { ...row, value: value / people } : row;
  const amount = measure_id.endsWith("/capital")
    ? new Amount(value, trust(who, undefined, period), who.kind)
    : amountOf(value, who, category, period);
  const kept = (people ? amount.each(people) : amount).toJSON();
  return typeof kept === "number" ? { ...row, value: kept } : { ...rest, ...kept };
}
/** Why somebody's own query doesn't get the numbers of these measures: a row has no room for what is known about one. */
export const notInRows = (measures: string[]) =>
  measures.some((id) => spentLine.test(id))
    ? "Nobody has checked most numbers of the national count of spending, so a query doesn’t hand them out. Use get_figures, which says for each one what is known about it. What the state’s own office counts can be queried."
    : undefined;
/** The list a state keeps itself, for an agent that wants to rank its places. */
export const ownList: Record<string, Record<string, string>> = {
  debt: { tx: "tx/taxes-debt/owed", mn: "mn/spending-cities/bonds" },
};
