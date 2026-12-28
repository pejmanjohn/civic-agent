import { LEAD } from "../../site/src/country/lead.ts";

/* A system that missed its tests can have a clean health record. So a count of health violations never stands alone. */
const WATER = "us/results-drinking-water/";
const partner: Record<string, string> = {
  [WATER + "health_violations"]: WATER + "missed_tests",
  [WATER + "still_open"]: WATER + "missed_tests",
  [WATER + "systems_violating"]: WATER + "systems_unsure",
  [WATER + "systems_open"]: WATER + "systems_unsure",
};
/** How we know that a system serves a place. The record has a note where it isn't the name: see extract.py in places/us/results-drinking-water. */
const mine = /\/(?:people_served|health_violations|still_open|missed_tests|other_violations|may_serve\w*)$/;
export async function knownBy(
  db: D1Database,
  place: string,
  measure: string,
  category: string,
): Promise<string | undefined> {
  if (!measure.startsWith(WATER) || !mine.test(measure)) return;
  const may = measure.includes("/may_serve");
  const note = await db
    .prepare(
      `SELECT note FROM notes WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id=?)
      AND category=? AND kind='context'`,
    )
    .bind(
      place,
      WATER + (may ? "may_serve" : "people_served"),
      may || category.startsWith("Water system ") ? category : "",
    )
    .first<string>("note");
  return (
    note ??
    (may
      ? "Only EPA's map links this system to the place, and the map can be wrong. Say what it did about the system, never about the place. The water bill says which system it is."
      : "By its name: the system carries the name of the place.")
  );
}
const count = (n: number) => n.toLocaleString("en-US");
const said = (measure: string, n: number) =>
  measure.endsWith("_unsure")
    ? `${count(n)} ${n === 1 ? "system" : "systems"} with no health violation didn’t do or report a test as required, so the record can’t say if ${n === 1 ? "that one" : "those"} met every limit.`
    : `The EPA also lists ${count(n)} ${n === 1 ? "violation" : "violations"} for tests that weren’t done or reported as required. Where a test was missed, the record can’t say if the water met the limit.`;

/** Every count of violations of health rules. */
const RULES = new Set([...Object.keys(partner), WATER + "may_serve_violations", WATER + "may_serve_open"]);
/** What has to be said beside a count of health violations: which tests were missed, and that too much lead isn't one. */
export async function untested(
  db: D1Database,
  place: string,
  measure: string,
  category: string,
  period: string,
): Promise<string | undefined> {
  if (!RULES.has(measure)) return;
  const other = partner[measure];
  if (!other) return LEAD;
  const missed = await db
    .prepare(
      "SELECT value FROM figures WHERE place=(SELECT pk FROM places WHERE id=?) AND measure=(SELECT pk FROM measures WHERE id=?) AND category=? AND period=?",
    )
    .bind(place, other, category, period)
    .first<number>("value");
  return missed ? `${said(other, missed)} ${LEAD}` : LEAD;
}

/** For a list: a place without violations may only be one that didn't test. */
export const untestedAll = (measure: string) =>
  RULES.has(measure)
    ? `${partner[measure] ? `These counts leave out missed tests, so a zero doesn't show clean water. ${partner[measure]} has those. ` : ""}${LEAD}`
    : undefined;

/** The water of a county or a state, where many systems serve people. */
export async function waterIn(db: D1Database, place: string, name: string): Promise<string | undefined> {
  const { results } = await db
    .prepare(
      `SELECT m.id,f.value,f.period FROM figures f JOIN measures m ON m.pk=f.measure WHERE f.place=(SELECT pk FROM places WHERE id=?) AND f.category=''
      AND m.id IN (SELECT value FROM json_each(?)) ORDER BY f.period DESC`,
    )
    .bind(
      place,
      JSON.stringify(
        ["systems", "systems_violating", "systems_open", "systems_unsure"].map((m) => WATER + m),
      ),
    )
    .all<{ id: string; value: number; period: string }>();
  const at = (measure: string) => results.find((r) => r.id === WATER + measure)?.value;
  const [all, broke, open, unsure] = ["systems", "systems_violating", "systems_open", "systems_unsure"].map(
    at,
  );
  if (!all || broke === undefined) return;
  return [
    `${name} has ${count(all)} community water ${all === 1 ? "system" : "systems"}.`,
    broke
      ? `The EPA lists a health violation at ${broke === all && all > 1 ? "all of them" : count(broke)} from October 2021 to September 2026${open ? `, and at ${open === broke ? (broke === 1 ? "that one" : "all of those") : count(open)} one is still open` : ""}.`
      : "The EPA lists no health violations there from October 2021 to September 2026.",
    unsure ? said("_unsure", unsure) : "",
    LEAD,
    place.startsWith("tribes/") ? "" : "Give the town for its own system.",
  ]
    .filter(Boolean)
    .join(" ");
}
