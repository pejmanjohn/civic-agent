/* Opens places the way a visitor would and stops on a page that is broken: no answer, no heading, a value that
   is not there, an empty part, or words that never got filled in. The hard cases are always in it, and the rest
   are drawn at random from the registry. Needs npm run serve. node scripts/check-places.mjs [how many] */
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const many = Number(process.argv[2] ?? 1500), base = `http://127.0.0.1:${process.env.PORT ?? 4321}`;
if (!(await fetch(`${base}/_place`).catch(() => undefined))?.ok) { console.error(`No pages at ${base}. Build the site first, then: npm run serve`); process.exit(1); }
const db = new DatabaseSync(resolve(import.meta.dirname, '..', process.env.US_DB ?? '../build/us.db'), { readOnly: true });
const ids = (sql, ...x) => db.prepare(sql).all(...x).map((r) => r.id);
/* One of each kind, places with no spot or no county, the longest names, and every tribe's neighbors on the list. */
const hard = ['dc', 'pr/san-juan', 'gu', 'as', 'mp', 'vi', 'ny/new-york', 'ak/adak', 'hi/honolulu-county', 'wa/index', 'wa/schools/index', 'la/orleans-parish', 'ct/hartford-city', 'or/portland', ...ids("SELECT id FROM places WHERE kind = 'tribe' AND active = 1 LIMIT 40"), ...ids("SELECT id FROM places WHERE lat IS NULL AND kind != 'district' AND kind != 'country' AND active = 1 LIMIT 25"), ...ids("SELECT id FROM places WHERE county = '' AND kind = 'district' AND active = 1 LIMIT 25"), ...ids('SELECT id FROM places WHERE active = 1 ORDER BY length(name) DESC LIMIT 25')];
const real = new Set(ids('SELECT id FROM places WHERE active = 1')), all = [...new Set([...hard.filter((id) => real.has(id)), ...ids("SELECT id FROM places WHERE active = 1 AND kind != 'country' ORDER BY random() LIMIT ?", many)])];
const plain = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const bad = [], times = [];
async function look(id) {
  const start = performance.now(), reply = await fetch(`${base}/${id}`), html = await reply.text(), say = (what) => bad.push(`/${id}: ${what}`);
  times.push(performance.now() - start);
  if (reply.status !== 200) return say(`answered ${reply.status}`);
  const text = plain(html.slice(html.indexOf('<body'))), odd = /\bundefined\b|\bNaN\b|\bnull\b|\[object |\bInfinity\b(?! [A-Z(])|\{place\}|\u2014|\*\*/.exec(text);
  if (odd) say(`"${text.slice(Math.max(0, odd.index - 40), odd.index + 30)}"`);
  if (!plain(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? '').trim()) say('no heading');
  if (/data-place="[a-z]+"[^>]*><\//.test(html)) say('an empty part was left in');
  if (/add ______ to|for ______ to/.test(text)) say('the words for an agent have no place in them');
  if (!/<title>[^<]{6,}/.test(html) || /noindex/.test(html)) say('the title or the address is not set');
}
for (let i = 0; i < all.length; i += 8) await Promise.all(all.slice(i, i + 8).map((id) => look(id).catch((e) => bad.push(`/${id}: ${e.message}`))));
times.sort((a, b) => a - b);
if (bad.length) { console.error(`${bad.slice(0, 40).join('\n')}\n${bad.length} problems on ${all.length} places`); process.exit(1); }
console.log(`${all.length.toLocaleString('en-US')} places opened. Half took under ${Math.round(times[times.length >> 1])} ms, and the slowest ${Math.round(times.at(-1))} ms.`);
