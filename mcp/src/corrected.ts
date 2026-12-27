/* Tax rates that voters turned down on November 4, 2025, and that the state's list of 2025 still has. A rate that a council or a school board
   wants above what the law allows without a vote falls back when the vote fails. The databases keep the state's list as it was read until the
   data is published again, so what is known since stands in front of them: every answer, list, page and query gets the rate that was charged,
   or none where no official paper says which one it was. A row that isn't the old one any more is left alone, so the next publish ends this
   by itself, and then this file can go. */
const MEASURE = "tx/taxes/rate";
const YEAR = "2025";
const VOTED = "November 4, 2025";
type Vote = { was: number; now?: number; by?: string; url?: string };
const votes: Record<string, Vote> = {
  "tx/austin": {
    was: 0.574017,
    now: 0.524017,
    by: "City of Austin, Ordinance 20251120-006",
    url: "https://services.austintexas.gov/edims/document.cfm?id=463632",
  },
  "tx/schools/coupland": {
    was: 1.1922,
    now: 1.1622,
    by: "Travis County Tax Office",
    url: "https://www.traviscountytx.gov/tax-rates",
  },
  "tx/schools/coahoma": {
    was: 0.9169,
    now: 0.8869,
    by: "Howard County Appraisal District",
    url: "https://howardcad.org/tax-rates/",
  },
  "tx/schools/maypearl": {
    was: 0.9698,
    now: 0.9403,
    by: "Ellis County Tax Office",
    url: "https://ellistaxoffice.com/wp-content/uploads/2025/11/2025-Tax-Rates-Exemption-Collections.xlsx",
  },
  "tx/schools/aransas-pass": { was: 0.8088 },
  "tx/schools/la-vernia": { was: 1.0519 },
};

/** Who says what a place charges instead of the rate that was turned down, for the answer that has it. */
export function turnedDown(id: string, measure: string, period: string, value: number) {
  const v = measure === MEASURE && period === YEAR ? votes[id] : undefined;
  return v?.now === value && v.by && v.url
    ? { was: v.was, on: VOTED, source: { name: v.by, url: v.url } }
    : undefined;
}
/** The same for an agent, as a note on the number. */
export function noteOn(id: string, measure: string, period: string, value: number) {
  const v = turnedDown(id, measure, period, value);
  if (!v) return [];
  const note = `Voters turned down ${v.was} on ${v.on}, and the state's list still has it. This is the rate that was charged. Source: ${v.source.name}, ${v.source.url}`;
  return [{ kind: "context" as const, note }];
}

const text = (s: string) => `'${s.replaceAll("'", "''")}'`;
const rows = Object.entries(votes);
const ours = `measure_id=${text(MEASURE)} AND period=${text(YEAR)} AND category=''`;
const old = ([id, v]: [string, Vote]) => `(government_id=${text(id)} AND value=${v.was})`;
const right = rows.filter(([, v]) => v.now !== undefined).map((r) => `WHEN ${old(r)} THEN ${r[1].now}`);
const gone = rows.filter(([, v]) => v.now === undefined).map(old);
/** The table of figures as it should be, looked up by the same indexes as before. Only the loader adds the last column. */
const figures = (last: string) => `figures AS NOT MATERIALIZED (SELECT government_id,measure_id,category,period_type,period,
    CASE WHEN ${ours} THEN CASE ${right.join(" ")} ELSE value END ELSE value END value,status,data_through${last}
    FROM main.figures WHERE NOT(${ours} AND (${gone.join(" OR ")})))`;
const views = { loaded: figures(",likely_error"), built: figures("") };
/** A question to the Texas database, asked of that table. Whoever brings a table of the same name gets their own. */
export function seen(sql: string, from: keyof typeof views = "loaded"): string {
  if (!/\b(?:FROM|JOIN)\s+figures\b/i.test(sql)) return sql;
  if (/\bfigures\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(/i.test(sql)) return sql;
  const begins = /^\s*WITH(\s+RECURSIVE)?\s/i.exec(sql);
  return begins
    ? `WITH${begins[1] ?? ""} ${views[from]},${sql.slice(begins[0].length)}`
    : `WITH ${views[from]} ${sql}`;
}
/** The same bindings, with the Texas database behind that. "built" is for the files in build/, which the site's build and its checks read. */
export function corrected<E extends object>(env: E, from?: keyof typeof views): E {
  const db = (env as { DB_tx?: D1Database }).DB_tx;
  if (!db) return env;
  const prepare = (sql: string) => db.prepare(seen(sql, from));
  return { ...env, DB_tx: { prepare, batch: (list: D1PreparedStatement[]) => db.batch(list) } };
}

const cents = (v: number) => (v < 1 ? `${Math.round(v * 100)} cents` : `$${v.toFixed(2)}`);
const TAIL = " for each $100 of taxable value";
type Line = { say?: { question: string; answer: string } };
/** The one line of a place's card about its taxes. */
export function correctCard<C extends { id: string; squares: { taxes?: Line } }>(card: C): C {
  const v = votes[card.id];
  const taxes = card.squares.taxes;
  if (!v || taxes?.say?.answer !== cents(v.was) + TAIL || !taxes.say.question.endsWith(YEAR)) return card;
  const { say, ...rest } = taxes;
  const now = v.now === undefined ? rest : { ...rest, say: { ...say, answer: cents(v.now) + TAIL } };
  return { ...card, squares: { ...card.squares, taxes: now } };
}
