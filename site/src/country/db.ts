/* Reads build/us.db while the site is built. The Worker reads the same tables from D1. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { Card, Kind, Sql } from './types.ts';
import { called } from './words.ts';
import { correctCard } from '../../../mcp/src/corrected.ts';

const FILE = resolve(process.env.US_DB ?? '../build/us.db');
let open: DatabaseSync | undefined;
function file() {
  if (!open && !existsSync(FILE)) throw new Error(`Missing ${FILE}. Run ./civic build first.`);
  if (!open) {
    open = new DatabaseSync(FILE, { readOnly: true });
    const has = new Set(open.prepare("SELECT name FROM sqlite_schema WHERE type IN ('table', 'view')").all().map((t) => t.name)), lost = ['places', 'cards', 'facts', 'coverage', 'sources'].filter((t) => !has.has(t));
    if (lost.length) { open = undefined; throw new Error(`${FILE} has no table called ${lost.join(' or ')}, which the pages need. Run ./civic build, or set US_DB to a finished build.`); }
  }
  return open;
}
const ready = new Map<string, StatementSync>();
export const rows = <T>(sql: string, ...values: (string | number)[]) => (ready.get(sql) ?? ready.set(sql, file().prepare(sql)).get(sql)!).all(...values) as T[];
export const card = (id: string): Card | undefined => { const [row] = rows<{ json: string }>('SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE c.id = ? AND p.active = 1', id); return row && correctCard(JSON.parse(row.json) as Card); };
export const db: Sql = { all: async (sql, ...values) => rows(sql, ...values) };

/** One government as a point. `county` is the county's own Census number, for a place with no spot of its own. */
export interface Dot { id: string; name: string; kind: Kind; state: string; county: string; counties: string; lat: number | null; lon: number | null; population: number | null; geoid: string; lit: number }

let points: Dot[] | undefined;
export const dots = (): Dot[] => (points ??= rows<Dot>(`
  SELECT p.id, p.name, p.kind, p.state, p.county AS counties, p.lat, p.lon, p.population, p.geoid, json_extract(c.json, '$.lit') AS lit,
         coalesce((SELECT q.geoid FROM places q WHERE q.id = substr(p.county, 1, instr(p.county || '|', '|') - 1)), '') AS county
  FROM places p JOIN cards c ON c.id = p.id WHERE p.active = 1 AND p.kind != 'country' ORDER BY p.id`).map((d) => ({ ...d, name: called(d.name) })));

export interface Tally { id: string; name: string; all: number; lit: number; card: Card }
let tallies: Tally[] | undefined;
/** The 56 states and territories by name, with how many of their governments are on. */
export function states(): Tally[] {
  if (tallies) return tallies;
  const by = new Map<string, { all: number; lit: number }>();
  for (const d of dots()) { const t = by.get(d.state) ?? { all: 0, lit: 0 }; t.all++; if (d.lit) t.lit++; by.set(d.state, t); }
  return (tallies = rows<{ id: string; name: string; json: string }>(`SELECT p.id, p.name, c.json FROM places p JOIN cards c ON c.id = p.id WHERE p.kind = 'state' ORDER BY p.name`)
    .map(({ id, name, json }) => ({ id, name, ...by.get(id)!, card: JSON.parse(json) as Card })));
}
export const state = (id: string) => states().find((s) => s.id === id)!;
