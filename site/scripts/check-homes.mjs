/* One truth: what the page of a place says has to be, word for word, what /answer says at the address it leads to. Draws the finished pages
   of places picked by lot, reads every short answer, every bar and the sentence on top off them, and opens each address with the
   Worker's own code. None may differ. It also draws some of them without their file: then the page has to stand on what the tables say.
   Needs a build, build/*.db and the packages in mcp/.
   npm run check:homes [-- <how many places>]      SEED=<number> draws another lot */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { at, ready } from './answers.mjs';
import { page } from './place.mjs';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const here = import.meta.dirname, dist = resolve(here, '..', process.env.DIST ?? 'dist'), homes = resolve(process.env.HOMES ?? join(here, '../.astro/homes')), many = Number(process.argv[2] ?? 200), seed = Number(process.env.SEED ?? 1);
if (!existsSync(join(homes, 'made'))) { console.error(`No answers in ${homes}. Run node scripts/homes.mjs first.`); process.exit(1); }
const template = readFileSync(join(dist, '_place.html'), 'utf8'), db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true }), started = performance.now();
/* A tribe has one or two answers, so most of the lot goes to where people live. */
const SHARE = { city: 0.4, town: 0.2, county: 0.15, school: 0.2, tribe: 0.05 };
const lot = Object.entries(SHARE).flatMap(([kind, share]) => db.prepare('SELECT id FROM places WHERE active = 1 AND kind = ? ORDER BY ((pk + ?) * 7919) % 100003 LIMIT ?').all(kind, seed, Math.ceil(many * share)).map((p) => p.id));
/* Few places have such a year, so some of them are always looked at, and Jackson, whose whole count lacks crimes. */
const partly = Object.entries(JSON.parse(readFileSync(resolve(here, '../../registry/crime-months.json'), 'utf8'))).filter(([, years]) => Object.keys(years).some((y) => y >= '2025')).map(([id]) => id);
lot.push(...partly.filter((id, i) => !lot.includes(id) && (id === 'ms/jackson' || (i + seed) % Math.ceil(partly.length / 20) === 0)));

const plain = (html) => html.replace(/<span class="n">(.*?)<\/span>/g, '**$1**').replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const ROW = /<a href="([^"]+\/ask\/[a-z-]+)"><span class="q">.*?<\/span> <span class="a"[^>]*>(.*?)<\/span> <small[^>]*>([^<]*)/g, BAR = /<a href="([^"]+\/ask\/[a-z-]+)"><span class="bar-top"><span class="bar-name">.*?<b class="bar-here">(.*?)<\/b>.*?<small class="bar-state[^>]*>[^<]*? (\$?[\d][^<]*)<\/small>/g, TOP = /<p class="say1"><a href="([^"]+)">(.*?)<\/a>/g;
/** Of a year of crimes that the FBI's file has only in part, a row has to go on: with the count of those months, or with what is missing from the count. */
const goesOn = (a) => { const all = (a.line ?? '').split(/(?<=\.) (?=[A-Z])/), gone = all.find((s) => /^Crimes of \d{4} are missing from /.test(s)); return /^The FBI’s file has /.test(a.say) ? [all[0]] : gone ? [gone.replace(/, so we .*/, '.')] : []; };
/** The one thing that the page leaves out of an answer: when a term in Congress ends. */
const told = (a) => [a.word, a.say, ...goesOn(a)].filter(Boolean).join(' ').replace(/ (?:That term ends|Those terms end) on [^.]+\.$/, '');
const digits = (s) => s.match(/\d[\d,.]*\d|\d/g) ?? [], bad = [], kept = new Map(), ask = async (path) => { if (!kept.has(path)) kept.set(path, await at(path)); return kept.get(path); };
/** The state's number is in the answer itself, or, where the answer doesn't say it, in the same file of the state and the same year. */
const files = new Map(), fileOf = (st) => { const path = resolve(here, '../../build', `${st}.db`); if (!files.has(st)) files.set(st, existsSync(path) ? new DatabaseSync(path, { readOnly: true }) : undefined); return files.get(st); };
function ofState(a, number) {
  if (digits(a.line ?? '').includes(number)) return true;
  const [, st, file] = /civic\.sh\/([a-z]{2})\/([a-z-]+)$/.exec(a.source?.page ?? '') ?? [], out = /class of (\d{4})/.exec(a.as_of ?? '')?.[1], period = out ? `${out - 1}-${String(out % 100).padStart(2, '0')}` : /\d{4}(?:-\d\d)?/.exec(a.as_of ?? '')?.[0];
  if (!st || st === 'us' || !period) return false;
  return (fileOf(st)?.prepare("SELECT value FROM figures WHERE government_id = ? AND measure_id >= ? AND measure_id < ? AND period = ? AND category = ''").all(st, `${st}/${file}/`, `${st}/${file}0`, period) ?? []).some((f) => Math.abs(f.value - Number(number.replaceAll(',', ''))) <= 0.5);
}
let rows = 0, bars = 0, tops = 0, bare = 0;
for (const [i, id] of lot.entries()) {
  const html = await page(id, template);
  if (!html?.includes('class="town1"')) { bad.push(`${id}: its page isn't drawn from its answers`); continue; }
  /* How often such a number is wrong, or how far out it is, stands right under it and belongs to what the page says. */
  for (const [, href, says, under] of html.matchAll(ROW)) { rows++; if (/(?<!\.)\.\.(?!\.)/.test(plain(says))) bad.push(`${href}: two periods in "${plain(says)}"`); const a = await ask(href), here = plain(says), there = a?.kind === 'answer' ? told(a) : ''; if (there !== here && !(there.startsWith(`${here} `) && plain(under).startsWith(there.slice(here.length + 1)))) bad.push(`${href}: the page says "${plain(says)}" and the answer "${a?.say ?? a?.kind}"`); }
  for (const [, href, here, state] of html.matchAll(BAR)) { bars++; const a = await ask(href); if (a?.kind !== 'answer' || !a.say.includes(`**${plain(here)}`)) bad.push(`${href}: the bar says ${plain(here)} and the answer "${a?.say}"`); else if (!ofState(a, digits(plain(state))[0])) bad.push(`${href}: the bar says ${plain(state)} for the state and the answer "${a.line}"`); }
  for (const [, href, says] of html.matchAll(TOP)) { tops++; const a = await ask(href), /* "Mitchell School District 55" has a number in its name. */ there = digits(`${a?.question} ${a?.say} ${a?.line ?? ''}`), gone = digits(plain(says)).filter((n) => !there.includes(n) && !(a && ofState(a, n))); if (a?.kind !== 'answer' || gone.length) bad.push(`${href}: on top it says "${plain(says)}" and the answer "${a?.say}"`); }
  /* Every tenth place without its file. */
  if (i % 10 === 0) { bare++; const without = await page(id, template, undefined, async () => undefined); if (!without || without.includes('class="town1"') || !/<h1 [^>]*>.*?\S.*?<\/h1>/s.test(without)) bad.push(`${id}: without its file there is no page`); }
}
for (const b of bad.slice(0, 12)) console.error(b);
console.log(`${lot.length} places by lot ${seed}, in ${Math.round((performance.now() - started) / 1000)} seconds: ${rows.toLocaleString('en-US')} short answers, ${bars.toLocaleString('en-US')} bars and ${tops} sentences held against /answer, ${bare} pages drawn without their file. ${bad.length ? `${bad.length} differ.` : 'None differs.'}`);
if (rows < lot.length * 5) { console.error('That is too few answers to say anything.'); process.exit(1); }
process.exit(bad.length ? 1 : 0);
