/* The Worker's own answers, run here without a Worker: mcp/src/answer.ts with the databases in build/ in place of D1. For
   the local server and the checks, so they never see words that the site won't have. It needs the packages in mcp/. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const here = import.meta.dirname, build = resolve(process.env.MCP_BUILD ?? join(here, '../../build')), dist = resolve(here, '..', process.env.DIST ?? 'dist');
export const ready = existsSync(join(here, '../../mcp/node_modules/zod'));

/* The Worker's loader adds an index of every name people use for a place. Here it lives in memory, beside the file. */
async function withNames(db) {
  const cwd = process.cwd();
  process.chdir(join(here, '../../mcp'));
  try { const { indexNames } = await import('../../mcp/scripts/names.mjs'); indexNames({ exec: (text) => db.exec(text.replace('CREATE TABLE', 'CREATE TEMP TABLE')), prepare: (text) => db.prepare(text) }, db.prepare('SELECT id, name, kind, population FROM places ORDER BY id').all().map(Object.values)); }
  finally { process.chdir(cwd); }
}
function d1(db) {
  const kept = new Map(), ready = catalogue(db), ask = (text) => kept.get(text) ?? (ready(text), kept.set(text, db.prepare(text)).get(text));
  const prepare = (text, values = []) => ({ bind: (...v) => prepare(text, v), all: async () => ({ results: ask(text).all(...values) }), first: async (column) => { const row = ask(text).get(...values); return row === undefined ? null : column ? row[column] : row; }, run: async () => ({ meta: { changes: 0 } }) });
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
}
/* What the Worker finds beside the pages is in dist or in build/site. */
const ASSETS = { fetch: async (url) => { const { pathname } = new URL(url.url ?? url), file = [join(dist, pathname), join(build, 'site', pathname), join(build, pathname)].find((f) => f.startsWith(resolve(here, '../..')) && existsSync(f)); return file ? new Response(readFileSync(file)) : new Response('', { status: 404 }); } };
/** The loader also writes down which figures each place has. find_data looks there. Here it is made when the first question needs it, once for each state: as a view it
    was all of a state's figures again for every question. */
export function catalogue(db) { let made = false; return (sql) => { if (!made && /\bcatalogue\b/.test(sql)) { made = true; db.exec(CATALOGUE); } }; }
const CATALOGUE = `CREATE TEMP TABLE catalogue AS SELECT government_id, measure_id, json_group_array(json_array(category, period_type, period, status)) entries
  FROM (SELECT government_id, measure_id, category, period_type, max(period) period, status FROM figures GROUP BY government_id, measure_id, category, period_type) GROUP BY government_id, measure_id;
  CREATE INDEX temp.catalogue_place ON catalogue (government_id, measure_id)`;
let env;
async function make() {
  const all = { ASSETS, lost: async () => new Set() };
  for (const f of readdirSync(build).filter((x) => /^[a-z]{2}\.db$/.test(x))) { const db = new DatabaseSync(join(build, f), { readOnly: true }); if (f === 'us.db') await withNames(db); all[`DB_${f.slice(0, 2)}`] = d1(db); }
  return (await import('../../mcp/src/corrected.ts')).corrected(all, 'built');
}
async function open() {
  env = await (env ??= make());
  return import('../../mcp/src/answer.ts');
}
/** The databases, as the Worker has them. */
export async function databases() { await open(); return env; }
/** The answer at an address such as /oh/toledo/ask/crime, or undefined for a made-up one. */
export async function at(path) { const { answerAt } = await open(); return answerAt(env, path, async () => true); }
/** The answer to what somebody typed: { q, place, typing }. `box` is the setting of the question box, and without it what is online. */
export async function to(body, box = process.env.BOX) { const { answerTo, typedIn } = await open(), typed = typedIn(new URL('http://x/answer'), new TextEncoder().encode(body)); return typed && answerTo({ ...env, BOX: box }, typed, async () => !typed.typing); }
/** What an agent gets from compare: { place, with, question }. */
export async function comparing(asked) { await open(); const { changeAnything } = await import('../../mcp/src/find.ts'); return changeAnything(env, asked); }
/** What an agent gets from find_data for the same words. The search for payments and vendors needs tables that only the loader makes, and
    find_data goes on without it, as it does on the site. */
export async function find(query) {
  await open();
  const { findData } = await import('../../mcp/src/find.ts');
  return findData(env, query, { address: 'check', ctx: { waitUntil() {} }, analysis: async () => true, failed() {} });
}
