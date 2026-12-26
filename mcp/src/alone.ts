/* We don't show what one person earns. In a town of 200 everybody knows who the one police officer is, and that the Census
   Bureau prints it changes nothing. The database has the count of who works there and no amount (engine/source.py,
   pay_of_one). Every other count in that table has its pay, so where the pay is missing, it is one that we leave out. */

export const PAY = "us/services-government-jobs/payroll";
export const STAFF = "us/services-government-jobs/employees";

/** Said in place of the pay. With more than one person it is the part that would give the other one's away. */
export const unsaid = (people: number) =>
  people <= 1
    ? "One person works there, so we don’t show the pay."
    : "We don’t show the pay here. With the rest it would tell what one person earns.";

/** The same for a query on one measure: leaves out its rows where the count beside them is one. */
export const notOfOne = (measure: string, of: string) =>
  measure === PAY
    ? ` AND NOT EXISTS (SELECT 1 FROM figures one WHERE one.place=${of}.place AND one.measure=(SELECT pk FROM measures WHERE id='${STAFF}')
        AND one.category=${of}.category AND one.period=${of}.period AND one.value<=1)`
    : "";

type Row = { category: string; period: string; value: number };
/** The rows of one place, for a database that was made before the rule. */
export function withoutPayOfOne<T extends Row>(rows: T[], id: (row: T) => string): T[] {
  const at = (r: T) => r.category + "|" + r.period;
  const alone = new Set(rows.filter((r) => id(r) === STAFF && r.value <= 1).map(at));
  return alone.size ? rows.filter((r) => id(r) !== PAY || !alone.has(at(r))) : rows;
}
