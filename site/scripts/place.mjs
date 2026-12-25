/* What the Worker does for a place with no page of its own, for the local server and the checks: the same
   view() and slots(), the same template, with build/us.db in place of D1. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const here = import.meta.dirname, db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true });
const out = join(mkdtempSync(join(tmpdir(), 'civic-place-')), 'place.mjs');
const entry = `export { view, NOWHERE } from ${JSON.stringify(join(here, '../src/country/view.ts'))}; export { slots, pictured } from ${JSON.stringify(join(here, '../src/country/slots.ts'))}; export { sharePicture } from ${JSON.stringify(join(here, '../src/country/sharepic.ts'))};`;
const bundle = await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] });
await bundle.write({ file: out, format: 'esm' });
const { view, slots, pictured, sharePicture, NOWHERE } = await import(pathToFileURL(out));

const sql = { all: async (text, ...values) => db.prepare(text).all(...values) };

const cardOf = (id) => { const row = db.prepare('SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE c.id = ? AND p.active = 1').get(id); return row && JSON.parse(row.json); };
/** What its link looks like in a message, or undefined when there is no such place. */
export async function picture(id) { const card = cardOf(id); return card && sharePicture(pictured(await view(sql, id, NOWHERE, card)), (d) => deflateSync(d, { level: 6 })); }

/** The finished page, or undefined when there is no such place. */
export async function page(id, template, near = NOWHERE) {
  const row = db.prepare('SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE c.id = ? AND p.active = 1').get(id);
  if (!row) return undefined;
  const v = await view(sql, id, near, JSON.parse(row.json)), parts = slots(v, near), html = (text) => () => text;
  let done = template.replace(/(<(\w+)[^>]*\sdata-place="([a-z]+)"[^>]*>)[\s\S]*?<\/\2>/g, (_, open, tag, name) => (parts[name] ? `${open}${parts[name]}</${tag}>` : ''));
  if (!parts.squares) done = done.replace(/<section[^>]*data-place="squares-section"[\s\S]*?<\/section>/, '');
  if (!parts.ground) done = done.replace('<body class="night">', '<body>');
  const say = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'), address = `https://civic.sh/${id}`;
  return done.replace(/<title>[^<]*/, html(`<title>${say(parts.title)} | civic.sh`))
    .replace(/(<meta (?:name|property)="(?:og:)?description" content=")[^"]*/g, (_, a) => a + say(parts.description))
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + say(parts.title)).replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + address).replace(/(<meta property="og:image" content=")[^"]*/, (_, a) => `${a}https://civic.sh/card/${id}.png`).replace(/(<meta property="og:image:alt" content=")[^"]*/, (_, a) => a + say(parts.description))
    .replace('<meta name="robots" content="noindex">', html(`<link rel="canonical" href="${address}">`));
}

const kinds = "CASE p.kind WHEN 'state' THEN 0 WHEN 'city' THEN 1 WHEN 'county' THEN 1 WHEN 'town' THEN 2 ELSE 3 END";
const STATES = new Map(db.prepare("SELECT id, lower(name) AS name FROM places WHERE kind = 'state'").all().flatMap((s) => [[s.name, s.id], [s.id, s.id]]));
/** What the Worker says beside a ZIP code, through the same code. */
export async function zipCode(typed) {
  const { zipAreas, zipIn } = await import('../../mcp/src/zips.ts'), code = /^\s*\d/.test(typed) ? zipIn(typed) : undefined;
  if (!code) return {};
  const { places, ...area } = await zipAreas({ prepare: (text) => ({ bind: (...values) => ({ all: async () => ({ results: db.prepare(text).all(...values) }) }) }) }, code);
  return { zip: area };
}
/** Like the Worker's /find, only plainer: names that begin with what was typed, larger places first. The state can follow with or without a comma. */
export function find(typed) {
  const zip = /^\s*(\d{5})(?:-\d{4})?\s*$/.exec(typed)?.[1];
  if (zip) return db.prepare('SELECT p.id, p.name, p.kind, p.county FROM zips z JOIN places p ON p.pk = z.place WHERE z.zip = ? AND (z.n = 0 OR NOT z.alone) ORDER BY z.n LIMIT 12').all(zip);
  const words = typed.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/);
  let st, name = words.join(' ');
  for (const n of [3, 2, 1]) { const end = words.slice(-n).join(' '); if (words.length > n && STATES.has(end)) { st = STATES.get(end); name = words.slice(0, -n).join(' '); break; } }
  const school = / schools?$/.test(name), plain = name.replace(/ schools?$/, '');
  return db.prepare(`SELECT p.id, p.name, p.kind, p.county FROM aliases a JOIN places p ON p.pk = a.place WHERE a.name >= ? AND a.name < ? AND p.active = 1 ${st ? 'AND p.state = ?' : ''} ${school ? "AND p.kind = 'school'" : ''} GROUP BY p.pk ORDER BY ${kinds}, a.name != ?, p.population IS NULL, p.population DESC, p.name LIMIT 12`).all(plain, `${plain}~`, ...(st ? [st] : []), plain);
}
