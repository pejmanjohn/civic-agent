/** From when on the numbers of one school district are counted as they are today. An answer, a list, two numbers side by side and the explorer all ask here, so that none of them
    makes a change in the count look like a change in the schools. */
import { joined, mergers } from "./also.ts";

/** California counted the students of many charter schools with their districts, and apart from them later. The count of students had it by fall 2020. Spending is divided by a
    count of its own, which had it in 2018-19 already: of the 70 districts that lost a quarter of their students between 2015 and 2020, 63 had about the count of 2015 in the
    spending of 2013-14, and 59 about the one of 2020 in that of 2018-19. All they spent grew by 21% in those five years, and by 40% elsewhere, so that changed with it. */
const APART: [RegExp, string, string][] = [
  [/^services-schools\/(?:students|students_per_teacher|teachers|schools)$/, "2020-21", "California counted many charter schools with their districts in 2015 and apart from them by 2020. Compare 2020 and later."],
  [/^spending-schools\//, "2018-19", "California counted the students of many charter schools with their districts in 2013-14 and apart from them by 2018-19. Compare 2018-19 and later."],
];
/** The first year that is counted as today, and what changed then. A district that took in another one is another district since. */
export function countedAnew(id: string, measure: string): { from: string; why: string } | undefined {
  measure = measure.replace(/^us\//, "");
  const [, from, why] = (id.startsWith("ca/") && APART.find(([of]) => of.test(measure))) || [];
  const merger = /^(?:services|spending)-schools\//.test(measure) && joined(id);
  return merger ? { from: merger.year, why: merger.say } : from ? { from, why: why! } : undefined;
}
/** For a list of everybody's change: a condition on `p.id` that finds those whose count changed between its two years, or nothing. */
export function changedBetween(measure: string, first: string, last: string): string {
  const between = (from: string) => first < from && last >= from;
  const [, from = "9"] = APART.find(([of]) => of.test(measure.replace(/^us\//, ""))) ?? [];
  const ids = from === "9" ? [] : mergers.filter((id) => between(joined(id)!.year));
  return [between(from) && "p.id LIKE 'ca/%'", ids.length && `p.id IN (${ids.map((id) => `'${id}'`).join()})`].filter(Boolean).join(" OR ");
}
/** The same for a list of years: what stands on both sides of the day on which the count changed. */
export function crosses(id: string, measure: string, years: string[]) {
  const anew = countedAnew(id, measure);
  return anew && years.some((y) => y < anew.from) && years.some((y) => y >= anew.from) ? anew : undefined;
}
