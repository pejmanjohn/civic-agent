/* What the Worker does for a place with no page of its own, for the local server and the checks: the same
   view() and slots(), the same template, with build/us.db in place of D1. */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { rolldown } from 'rolldown';
import { correctCard } from '../../mcp/src/corrected.ts';

const here = import.meta.dirname, db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true });
const out = join(mkdtempSync(join(tmpdir(), 'civic-place-')), 'place.mjs');
const entry = `export { onDay, withoutSites } from ${JSON.stringify(join(here, '../src/country/gate.ts'))}; export { dayAt, termDay } from ${JSON.stringify(join(here, '../src/country/seats.ts'))}; export { view, NOWHERE } from ${JSON.stringify(join(here, '../src/country/view.ts'))}; export { slots, pictured } from ${JSON.stringify(join(here, '../src/country/slots.ts'))}; export { sharePicture } from ${JSON.stringify(join(here, '../src/country/sharepic.ts'))}; export { hasHome, linesOf } from ${JSON.stringify(join(here, '../src/country/home.ts'))}; export { townSlots } from ${JSON.stringify(join(here, '../src/country/town.ts'))}; export { here as inside, trail } from ${JSON.stringify(join(here, '../src/country/slots.ts'))}; export { answerSlots } from ${JSON.stringify(join(here, '../src/country/answer.ts'))}; export { answerPicture as drawAnswer } from ${JSON.stringify(join(here, '../src/country/answerpic.ts'))}; export { refusedSlots } from ${JSON.stringify(join(here, '../src/country/over.ts'))};`;
const bundle = await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] });
await bundle.write({ file: out, format: 'esm' });
const { onDay, withoutSites, dayAt, termDay, hasHome, linesOf, townSlots, inside, trail, view, slots, pictured, sharePicture, answerSlots, drawAnswer, refusedSlots, NOWHERE } = await import(pathToFileURL(out));

const sql = { all: async (text, ...values) => db.prepare(text).all(...values) };

const homes = async (path) => { const file = resolve(process.env.HOMES ?? join(here, '../.astro/homes'), path.replace('/homes/', '')); return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined; };
const cardOf = (id) => { const row = db.prepare('SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE c.id = ? AND p.active = 1').get(id); return row && correctCard(JSON.parse(row.json)); };
/** What its link looks like in a message, or undefined when there is no such place. */
export async function picture(id) { const card = cardOf(id); return card && sharePicture(pictured(await view(sql, id, NOWHERE, card)), (d) => deflateSync(d, { level: 6 })); }

const say = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** A template with its parts put in, and what its link looks like in a message. */
function fill(template, parts, path, image, hidden) {
  const html = (text) => () => text, address = `https://civic.sh${path}`, robots = '<meta name="robots" content="noindex">';
  /* The page of a town takes the place of all the other parts. */
  if (parts.plain === '') template = template.replace(/<div class="wrap place-top"[\s\S]*(?=<\/main>)/, '');
  let done = template.replaceAll(' data-place="plain"', '').replace(/(<(\w+)[^>]*\sdata-place="([a-z]+)"[^>]*>)[\s\S]*?<\/\2>/g, (_, open, tag, name) => (parts[name] ? `${open}${parts[name]}</${tag}>` : ''));
  done = done.replace('<body class="night">', parts.ground ? `<body class="${parts.ground}">` : '<body>');
  return done.replace(/<title>[^<]*/, html(`<title>${say(parts.title)} | civic.sh`))
    .replace(/(<meta (?:name|property)="(?:og:)?description" content=")[^"]*/g, (_, a) => a + say(parts.description))
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + say(parts.title)).replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + address).replace(/(<meta property="og:image" content=")[^"]*/, (_, a) => `${a}https://civic.sh${image}`).replace(/(<meta property="og:image:alt" content=")[^"]*/, (_, a) => a + say(parts.description))
    .replace(robots, html(`${hidden ? robots : ''}<link rel="canonical" href="${address}">`));
}
/** The finished page, or undefined when there is no such place. */
export async function page(id, template, near = NOWHERE, load = homes, day) {
  const row = db.prepare('SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE c.id = ? AND p.active = 1').get(id);
  if (!row) return row;
  const { today, term } = clocks(id, day);
  const v = await view(sql, id, near, JSON.parse(row.json)), lines = hasHome(v.card.kind) ? await linesOf(id, load) : undefined;
  return onDay(fill(template, { ...slots(v, near), ...(lines && { ...townSlots({ card: v.card, ...lines, today, inside: v.card.kind === 'county' ? inside(v) : '' }), trail: trail(v.card, v.stateName) }) }, `/${id}`, `/card/${id}.png`), today, term);
}
/** The day where the place is and the day of Congress, as in the Worker. For another day, both are that one. */
const clocks = (id, day) => ({ today: day ?? dayAt(id), term: day ?? termDay() });
/** A page that the site's build made, as the Worker sends it. */
export const built = (html, id, day) => { const { today, term } = clocks(id, day); return withoutSites(onDay(html, today, term), []); };
/** The page of an answer, and its picture. What we don't have stays out of search engines. */
export const answerPage = (a, template) => fill(template, answerSlots(a), a.link, a.picture, a.kind === 'missing');
/** The page for one address, or why there is none. */
export const whoPage = (r, template) => fill(template, refusedSlots(r), '/address', '/share/place.png', true);
export const answerPicture = (a) => drawAnswer(a, (d) => deflateSync(d, { level: 6 }));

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
