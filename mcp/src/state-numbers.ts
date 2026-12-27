import { cardFor } from "./cards.ts";
import { inYear, type Book } from "./book.ts";
import type { Databases } from "./data.ts";
import type { Period } from "./wording.ts";

/* What a state's own file has and no national record does, by the thing people ask for. The files have words of their own:
   Ohio's riders are "students who ride a school bus", and Texas calls a debt "bonds still to be repaid". Looking for the
   question's words in them found a third of these and missed the rest, so each one is named here. */

/** The first of them that this place has. */
const measures: Record<string, string[]> = {
  "teacher-pay": ["oh/spending-schools/teacher_pay"],
  "school-bus": ["oh/services-schools/riders"],
  "school-score": ["tx/results-districts/score", "la/results-schools/score"],
  "school-deficit": ["il/spending-schools/left_over"],
  "crimes-solved": [
    "ca/results-safety/police_violent_solved",
    "ca/results-safety/sheriff_violent_solved",
    "ca/results-safety/state_violent_solved",
  ],
  reading: ["la/results-schools/english", "ok/results-schools/english"],
  math: ["la/results-schools/math", "ok/results-schools/math"],
  // Some cities in Michigan have one department for both.
  police: ["mi/spending/police", "mi/spending/police_fire_joint"],
  fire: ["mi/spending/fire", "mi/spending/police_fire_joint"],
  "property-tax": ["nj/budget/levy", "il/taxes/billed"],
  debt: ["tx/taxes-debt/owed", "nj/budget/debt"],
  staff: ["nj/budget/staff"],
  spending: [
    "nj/budget/approved",
    "mi/spending/spending",
    "wi/spending/spent",
    "mn/spending-townships/spent",
  ],
};
/** Zero on this line means that somebody else does the work or pays for it. */
const notNone = new Set(["police", "fire"]);
/** The number that says if it is a lot. */
const reported: Record<string, string> = Object.fromEntries(
  ["police", "sheriff", "state"].map((who) => [
    `ca/results-safety/${who}_violent_solved`,
    `ca/results-safety/${who}_violent`,
  ]),
);
/** Nobody asks how good the schools are to hear about one test. */
export function byName(id: string, typed: string | undefined, b: Book) {
  if (!typed || !has("school-score", b)) return id;
  if (["reading", "math"].includes(id))
    return /\b(?:read\w*|english|writ\w*|literacy|math\w*)\b/i.test(typed)
      ? id
      : "school-score";
  // "Does Houston ISD have a good rating" is about nothing else that has a rating.
  const rated =
    b.kind === "school" &&
    /\b(?:rat(?:ed|ings?)|grade|report card|accountability)\b/i.test(typed);
  return id === "narrower" && rated && !/\b(?:bond|credit)\b/i.test(typed)
    ? "school-score"
    : id;
}
const stateOf = (b: Book) => b.id.split("/")[0];
/** docs/format.md calls what one government charges `levy` in every <state>/taxes, so the next state's file is found by itself.
    New Jersey's counts the county, the schools and the town together. */
function named(id: string, b: Book) {
  const state = stateOf(b);
  const own =
    id === "property-tax" && state !== "nj" ? [state + "/taxes/levy"] : [];
  return [
    ...(measures[id] ?? []).filter((m) => m.startsWith(state + "/")),
    ...own,
  ];
}
const has = (id: string, b: Book) => named(id, b).length > 0;

export type StateNumber = {
  measure_id: string;
  category: string;
  period: string;
  period_type: string;
  value: number;
  unit: string;
  label: string;
  publisher: string;
  url: string;
  definition: string;
  /** The year before it, or the last one that was counted. */
  before?: { period: string; value: number };
  /** How many crimes were reported in the same year. */
  reported?: number;
  /** The year that was asked for isn't there, so this is the newest. */
  missed?: true;
};
/** The one of the year that somebody asked for, with the year before it. */
function ofYear(list: StateNumber[], asked?: Period): StateNumber | undefined {
  const at = asked
    ? list.findLastIndex((r) =>
        inYear({ period: r.period, through: "" }, asked),
      )
    : -1;
  const i = at < 0 ? list.length - 1 : at;
  return (
    list[i] && {
      ...list[i],
      ...(i > 0 && { before: list[i - 1] }),
      ...(asked && at < 0 && { missed: true as const }),
    }
  );
}
/** The country has no file of a state's own. Its database is called like one, `DB_us`, and has other tables. */
const dbOf = (env: Databases, b: Book) =>
  b.kind === "country" ? undefined : (env as unknown as Record<string, D1Database | undefined>)[
    "DB_" + stateOf(b)
  ];

export async function stateNumber(
  env: Databases,
  b: Book,
  id: string,
  asked?: Period,
): Promise<StateNumber | undefined> {
  const db = dbOf(env, b);
  if (!db || !has(id, b)) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.category,f.period,f.period_type,f.value,m.unit,m.label,m.definition,s.publisher,s.url
      FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id
      WHERE f.government_id=?1 AND f.category='' AND f.measure_id IN (SELECT value FROM json_each(?2)) AND f.status<>'partial'
        AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id
          AND n.category='' AND n.period=f.period AND n.kind IN ('likely_error','partial'))
      ORDER BY f.period`,
    )
    .bind(b.id, JSON.stringify(named(id, b)))
    .all<StateNumber>();
  for (const measure of named(id, b)) {
    const list = results.filter(
      (r) => r.measure_id === measure && !(notNone.has(id) && !r.value),
    );
    const last = ofYear(list, asked);
    if (!last) continue;
    const all =
      reported[measure] &&
      (await db
        .prepare(
          "SELECT value FROM figures WHERE government_id=? AND measure_id=? AND category='' AND period=?",
        )
        .bind(b.id, reported[measure], last.period)
        .first<number>("value"));
    return { ...last, ...(all && { reported: all }) };
  }
}

/** The lines of a budget that are exactly one of our subjects. "Personnel and police oversight" isn't the police. */
const lines: Record<string, string[]> = {
  spending: [""],
  budget: [""],
  police: ["police"],
  fire: ["fire"],
  parks: ["parks and recreation", "parks"],
  libraries: ["library", "libraries"],
};
/** What a place planned to spend in one year, by its own budget or by its state's list of them. */
export async function plannedFor(
  env: Databases,
  b: Book,
  id: string,
  asked?: Period,
): Promise<StateNumber | undefined> {
  const db = dbOf(env, b);
  if (!db || !lines[id]) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.category,f.period,f.period_type,f.value,m.unit,m.label,m.definition,s.publisher,s.url
      FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id
      WHERE f.government_id=?1 AND (f.measure_id LIKE ?2 OR f.measure_id=?3) AND lower(f.category) IN (SELECT value FROM json_each(?4))
        AND m.unit='usd' AND m.basis='enacted_budget' AND f.status<>'partial'
        AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id
          AND n.category=f.category AND n.period=f.period AND n.kind IN ('likely_error','partial'))
      ORDER BY s.id || '/' NOT LIKE ?2, f.measure_id NOT LIKE '%/approved',f.measure_id,f.period`,
    )
    .bind(
      b.id,
      `${b.id}/budget/%`,
      stateOf(b) + "/budget/approved",
      JSON.stringify(lines[id]),
    )
    .all<StateNumber>();
  // A fund and the whole city can both have a total. The place card names the source and measure chosen by the build.
  if (lines[id][0] === "" && new Set(results.map((r) => r.measure_id)).size > 1) {
    const say = (await cardFor(env.ASSETS, b.id).catch(() => undefined))?.squares.budget?.say;
    if (say) {
      const first = (r: StateNumber) => Number(r.measure_id.startsWith(say.source + "/") && say.question.startsWith(r.label + ","));
      results.sort((a, b) => first(b) - first(a));
    }
  }
  for (const measure of new Set(results.map((r) => r.measure_id))) {
    const found = ofYear(
      results.filter((r) => r.measure_id === measure),
      asked,
    );
    if (found && !found.missed) return found;
  }
}

export type Votes = {
  period: string;
  approved: Prop[];
  down: Prop[];
  publisher: string;
  url: string;
};
type Prop = { what: string; value: number; yes?: number; no?: number };
/** The newest vote on borrowing: what each question was for, and how much it allowed. Only Texas lists them. */
export async function bondVotes(
  env: Databases,
  b: Book,
): Promise<Votes | undefined> {
  const db = dbOf(env, b);
  if (!db || !b.id.startsWith("tx/")) return;
  const { results } = await db
    .prepare(
      `SELECT f.measure_id,f.category,f.period,f.value,s.publisher,s.url,EXISTS (SELECT 1 FROM notes n
        WHERE n.government_id=f.government_id AND n.measure_id=f.measure_id AND n.category=f.category AND n.period=f.period AND n.kind='likely_error') odd
      FROM figures f JOIN measures m ON m.id=f.measure_id JOIN sources s ON s.id=m.source_id
      WHERE f.government_id=? AND f.measure_id IN ('tx/elections/approved','tx/elections/turned_down','tx/elections/votes_for','tx/elections/votes_against') AND f.category<>''`,
    )
    .bind(b.id)
    .all<{
      measure_id: string;
      category: string;
      period: string;
      value: number;
      publisher: string;
      url: string;
      odd: number;
    }>();
  const last = results
    .filter((r) => /approved|turned_down/.test(r.measure_id))
    .map((r) => r.period)
    .sort()
    .at(-1);
  const now = results.filter((r) => r.period === last);
  if (!last || now.some((r) => r.odd)) return;
  const of = (name: string) =>
    now.filter((r) => r.measure_id === "tx/elections/" + name);
  const votes = (name: string, c: string) =>
    of(name).find((r) => r.category === c)?.value;
  const props = (name: string) =>
    of(name).map((r) => ({
      what: r.category.replace(/^[^:]*: /, "").replace(/\.$/, ""),
      value: r.value,
      yes: votes("votes_for", r.category),
      no: votes("votes_against", r.category),
    }));
  return {
    period: last,
    approved: props("approved"),
    down: props("turned_down"),
    publisher: now[0].publisher,
    url: now[0].url,
  };
}
