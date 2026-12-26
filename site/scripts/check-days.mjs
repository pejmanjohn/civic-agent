/* What the pages of places will say on later days, when nobody has built the site again. Draws pages picked by lot, and takes as many that the build made,
   as the Worker sends them on the day after each last day in them, and forty days from now. Nothing that is over may stand there: no line past its last
   day, no version of another day, no date behind the day in a sentence that still waits for it, and nobody who sat in Congress until then.
   Needs a build and build/us.db. npm run check:days [-- <how many places>]      SEED=<number> draws another lot. Without one it's always the same, so that nobody's change is stopped by chance
   READ=1 prints each kind of sentence with a date, a later year or Congress in it, once, for somebody to read. */
import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sentences } from '../src/country/words.ts';
import { built, page } from './place.mjs';

const here = import.meta.dirname, dist = resolve(here, '..', process.env.DIST ?? 'dist'), many = Number(process.argv[2] ?? 200), seed = Number(process.env.SEED ?? 1), started = performance.now();
const db = new DatabaseSync(resolve(process.env.US_DB ?? join(here, '../../build/us.db')), { readOnly: true }), template = readFileSync(join(dist, '_place.html'), 'utf8'), after = (day, n = 1) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);
const lot = (list, n) => list.map((x, i) => [((i + seed) * 7919) % 100_003, x]).toSorted(([a], [b]) => a - b).slice(0, n).map(([, x]) => x), exists = (id) => existsSync(join(dist, `${id}.html`));
const places = new Set(db.prepare("SELECT id FROM places WHERE active = 1 AND kind <> 'country'").all().map((p) => p.id));
const drawn = lot(db.prepare("SELECT id FROM places WHERE active = 1 AND kind <> 'country' ORDER BY id").all().map((p) => p.id).filter((id) => !exists(id)), Math.ceil(many / 2)), made = lot(globSync('{??,tribes}/*.html', { cwd: dist }).toSorted().map((f) => f.slice(0, -5)).filter((id) => places.has(id)), Math.floor(many / 2));
const MONTHS = 'January February March April May June July August September October November December'.split(' '), DATE = new RegExp(`(${MONTHS.join('|')}) (\\d{1,2}), (20\\d\\d)`, 'g'), iso = ([, m, d, y]) => `${y}-${String(MONTHS.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
/** Words that wait for a day. "By" and "on" can also look back. */
const WAITS = /\b(?:goes|go|going|ends?|will|starts?|begins?|until|next|then on|takes effect|changes)\b/i, CONGRESS = /\b(?:Congress|U\.S\. (?:House|Senate)|Representatives?|Senators?)\b/;
const lines = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>')).replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1>/g, '').replace(/<\/?(?:span|a|b|i|strong|em|small)\b[^>]*>/g, '').split(/<[^>]+>/).flatMap((t) => t.replaceAll('&amp;', '&').replaceAll('&nbsp;', ' ').split(/(?<=[.?!]) (?=[A-Z])/)).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
/** Whoever sits in Congress for the place, by the answer that leads there. */
const seated = (html) => [...html.matchAll(/\/ask\/congress"><span class="q">.*?<\/span> <span class="a"[^>]*>(.*?)<\/span>/g)].flatMap(([, says]) => sentences(says.replace(/<[^>]+>/g, ''))[0].split(/, | and /)).filter((n) => /^[A-Z]\S+ [A-Z]/.test(n) && !/\d|District|House/.test(n));
const bad = [], shapes = new Map();
let pages = 0, days = 0;
for (const [ids, draw] of [[drawn, (id, near) => (day) => page(id, template, near, undefined, day)], [made, (id) => { const html = readFileSync(join(dist, `${id}.html`), 'utf8'); return (day) => built(html, id, day); }]]) for (const id of ids) {
  const near = JSON.parse(readFileSync(join(dist, `near/${id.split('/')[0]}.json`), 'utf8')), at = draw(id, near), now = await at(today);
  if (!now) continue;
  pages++;
  const ends = new Set([...[...now.matchAll(/data-until="([\d-]+)"/g)].map(([, d]) => after(d)), ...[...now.matchAll(/data-(?:from|here)="([\d-]+)" data-then=/g)].map(([, d]) => d)]), who = seated(now), over = /\/ask\/congress"><span class="q">[^<]*<\/span> <span class="a" data-from="([\d-]+)"/.exec(now)?.[1] ?? '9';
  for (const day of new Set([...ends, after(today, 40)])) {
    days++;
    const html = await at(day), say = (what) => bad.push(`/${id} on ${day}: ${what}`);
    for (const [, d] of html.matchAll(/data-until="([\d-]+)"/g)) if (d < day) say(`a line is there whose last day was ${d}`);
    for (const [, d, then, inside] of html.matchAll(/data-(?:from|here)="([\d-]+)" data-then="([^"]*)"[^>]*>([^<]*)/g)) if (d <= day && inside !== then) say(`"${inside}" is there, and since ${d} it is "${then}"`);
    if (html.includes('data-days=')) say('it carries another day with it');
    const count = /<\/i><span>([\d,]+) questions? answered/.exec(html)?.[1], lit = /<svg class="street st-broad".*?<\/svg>/s.exec(html)?.[0].match(/class="st-lit" d="([^"]*)"/g)?.reduce((n, d) => n + d.split('M').length - 1, 0) ?? 0;
    if (count && Number(count) !== lit) say(`${count} questions are answered, and ${lit} windows are lit`);
    for (const t of lines(html)) {
      const dates = [...t.matchAll(DATE)].map(iso);
      if (WAITS.test(t) && dates.some((d) => d <= day)) say(`"${t}"`);
      if (day >= over && who.some((n) => t.includes(n))) say(`"${t}" names somebody whose term is over`);
      if (process.env.READ && (dates.length || CONGRESS.test(t) || [...t.matchAll(/\b20\d\d\b/g)].some(([y]) => y > today.slice(0, 4)))) { const as = t.replace(/\d[\d,.]*/g, '#').replace(/\b[A-Z][\w’.-]+(?: [A-Z][\w’.-]+)+/g, 'Name'); if (!shapes.has(as)) shapes.set(as, `${day} /${id}: ${t.slice(0, 260)}`); }
    }
  }
}
for (const s of shapes.values()) console.log(s);
for (const b of [...new Set(bad)].slice(0, 25)) console.error(b);
console.log(`${pages} places by lot ${seed}, ${made.length} of them built ahead, on ${days} days to come, in ${Math.round((performance.now() - started) / 1000)} seconds. ${bad.length ? `${bad.length} lines are out of date.` : 'Nothing that is over stands there.'}`);
process.exit(bad.length || !days ? 1 : 0);
