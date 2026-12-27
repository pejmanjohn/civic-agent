/* Our record of drinking water has the rules that were broken, and too much lead isn't one of them. So whoever says that no health rule was broken, or how many
   were, says where the lead results are, too (src/country/lead.ts). This asks about every place that has a water system in the record, in every way there is, and
   looks for a claim without that sentence: the answer, what other answers say of it, the facts for programs, the words of the pictures, the story with its lines, the
   explorer, and the pages of places picked by lot. No page may open with it, no building and no small number may say "No rule broken" or "0", and nobody may call water safe.
   Needs build/*.db, the packages in mcp/, a build in dist and the answers in .astro/homes.
   npm run check:water [-- <how many pages>]      SEED=<number> draws another lot */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { at, ready } from './answers.mjs';
import { page } from './place.mjs';
import { explorer, sentence, under, view } from '../src/country/explore.ts';
import { CLAIMS, LEAD } from '../src/country/lead.ts';
import { factsOf, SPENT } from '../src/country/settled.ts';
import { lineOf, unsettled } from '../src/country/unsettled.ts';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const here = import.meta.dirname, build = resolve(process.env.MCP_BUILD ?? join(here, '../../build')), dist = resolve(here, '..', process.env.DIST ?? 'dist'), homes = resolve(process.env.HOMES ?? join(here, '../.astro/homes'));
const many = Number(process.argv[2] ?? 300), seed = Number(process.env.SEED ?? 1), started = performance.now(), us = new DatabaseSync(join(build, 'us.db'), { readOnly: true });
const bad = [], n = {}, plain = (html) => html.replace(/<[^>]+>/g, ' ').replaceAll('**', '').replaceAll('&#39;', '’').replaceAll('&amp;', '&').replace(/\s+/g, ' ');
/* "Safe" only where it says that nobody can say so. */
const safe = (text) => /\bsafe\b/i.test(text.replace(/(?:can’t|cannot|can't) (?:say if it is|tell you whether your tap water is) safe[^.]*\./gi, ''));
function look(way, where, text) {
  const said = plain(text ?? '');
  if (!CLAIMS.test(said)) return false;
  n[way] = (n[way] ?? 0) + 1;
  if (!said.includes(LEAD)) bad.push(`${way}, ${where}: ${said.slice(0, 180)}`);
  else if (safe(said)) bad.push(`${way}, ${where}, calls it safe: ${said.slice(0, 180)}`);
  return true;
}

/* The answer at its address, for every place with a system. One in ten also by what another answer says of it. */
const wet = us.prepare(`SELECT DISTINCT p.id, p.kind, p.name, p.population FROM places p JOIN observations o ON o.place = p.pk JOIN measures m ON m.pk = o.measure
  WHERE m.id LIKE 'us/results-drinking-water/%' AND p.active = 1 ORDER BY p.id`).all();
for (const [i, { id }] of wet.entries()) {
  const a = await at(`/${id}/ask/water`);
  if (a?.kind !== 'answer') { bad.push(`the answer, ${id}: none`); continue; }
  const said = `${a.question} ${a.say} ${a.line ?? ''}`;
  if (!a.say.includes(LEAD) || !a.report) bad.push(`the answer, ${id}: ${said.slice(0, 180)}`);
  if (safe(said)) bad.push(`the answer, ${id}, calls it safe: ${said.slice(0, 180)}`);
  n['the answer'] = (n['the answer'] ?? 0) + 1;
  if (i % 10 === 0) for (const m of (await at(`/${id}/ask/crime`))?.more ?? []) look('another answer', id, m.link.endsWith('/water') ? m.say : '');
}
/* The facts, as the card for programs and find_data have them. */
for (const p of us.prepare(`SELECT p.id, p.kind, p.population, f.json facts, ${SPENT} FROM places p JOIN facts f ON f.place = p.pk WHERE p.active = 1 AND f.json LIKE '%"id":"water%'`).iterate())
  for (const f of factsOf({ ...p, filled: '[]' }, p)) if (f.id.startsWith('water')) look('a fact', p.id, f.say);
/* The story, its line on every state, and its lines about places. */
const story = unsettled(JSON.parse(readFileSync(join(build, 'answers/us/is-my-water-safe.json'), 'utf8')));
if (!/\blead\b/.test(story.answer)) bad.push(`the story: ${story.answer}`);
look('the story', 'its first words', `No broken health rule. ${story.body[0].text}`);
for (const block of Object.values(story.places)) { for (const [state, s] of Object.entries(block.states)) look('a state', state, s.say); for (const r of block.rows) look('a line of the story', r.id, r.say); }
const parts = join(build, 'answers/us/is-my-water-safe');
for (const f of existsSync(parts) ? readdirSync(parts) : []) for (const r of JSON.parse(readFileSync(join(parts, f), 'utf8')).rows) look('a line of the story', r.id, lineOf('us/is-my-water-safe', r).say);
/* The explorer, for every town that has the number. */
const maps = join(homes, 'explore'), today = new Date().toISOString().slice(0, 10);
for (const f of existsSync(maps) ? readdirSync(maps).filter((x) => /^[a-z]{2}\.json$/.test(x)) : []) {
  const file = JSON.parse(readFileSync(join(maps, f), 'utf8'));
  for (const pool of ['city', 'town', 'county']) for (const i of Object.keys(file.rows[`water.${pool}`]?.r ?? {})) {
    const [tail, name] = file.places[pool][i], v = view(file, { id: `${f.slice(0, 2)}/${tail}`, pool, name }, { m: 'water' }, today);
    if (v?.m.id !== 'water') continue;
    const said = sentence(v).join('');
    look('the explorer', `${f.slice(0, 2)}/${tail}`, `${said} ${under(v)}`);
    /* A small number has no room for the sentence, so at zero there is none, and one is one rule. */
    const tile = plain(/<a class="ex-tile"[^>]*data-m="water"[\s\S]*?<\/a>/.exec(explorer(file, { id: `${f.slice(0, 2)}/${tail}`, pool, name }, today, () => false))?.[0] ?? '');
    if (!/Drinking water .*\b20\d\d to 20\d\d\b/.test(tile) || /\b0\b|\bno\b|\b1 violations/i.test(tile) || /had no violations of health rules/.test(said) === /violation/.test(tile)) bad.push(`the small number, ${f.slice(0, 2)}/${tail}: ${tile}`); else n['a small number'] = (n['a small number'] ?? 0) + 1;
    if (/had no violations of health rules/.test(said) && /, (?:less|more|the )/.test(said)) bad.push(`the explorer, ${f.slice(0, 2)}/${tail}, ranks no broken rule: ${said}`);
  }
}
/* The pages: every line, sentence and sign by itself. */
const template = existsSync(join(dist, '_place.html')) ? readFileSync(join(dist, '_place.html'), 'utf8') : undefined;
if (!template) bad.push(`no pages: there is no _place.html in ${dist}`);
const drawable = wet.filter((p) => existsSync(join(homes, p.id.split('/')[0])));
for (const { id } of template ? drawable.toSorted((a, b) => ((a.population * 7919 + seed) % 100003) - ((b.population * 7919 + seed) % 100003)).slice(0, many) : []) {
  const html = (await page(id, template)) ?? '', main = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? html;
  /* The explorer has the sentence in a line of its own, right under the claim. */
  const under = (block) => { const at = main.indexOf(block) + block.length; return plain(main.slice(at, at + 4000)).trim().slice(0, 400).includes(LEAD) ? ` ${LEAD}` : ''; };
  for (const [block] of main.matchAll(/<(li|p|h1|h2|label|summary|figcaption)\b[^>]*>[\s\S]*?<\/\1>/g)) {
    /* A question alone claims nothing. With an answer behind it, it does. */
    const said = plain(block).trim().replace(/\bHa(?:s|ve) [^?]*(?:water|system)[^?]*broken health rules\?$/, '');
    if (/^<label/.test(block) ? /No\s+rule|rule broken in/.test(said) && !/[1-9]\S* +rule/.test(said) : false) bad.push(`a sign, ${id}: ${said}`);
    else if (!/^<label/.test(block)) look('a page', id, said + (CLAIMS.test(said) && !said.includes(LEAD) ? under(block) : ''));
  }
  for (const [, words] of html.matchAll(/<meta (?:name|property)="(?:og:)?(?:description|title|image:alt)" content="([^"]*)"/g)) look('a link to a page', id, words);
}
for (const b of bad.slice(0, 15)) console.error(b);
console.log(`${wet.length.toLocaleString('en-US')} places with a water system, in ${Math.round((performance.now() - started) / 1000)} seconds. Claims about health rules: ${Object.entries(n).map(([k, v]) => `${v.toLocaleString('en-US')} in ${k}`).join(', ')}. ${bad.length ? `${bad.length} are wrong.` : 'All of them say where lead is.'}`);
for (const way of ['the answer', 'another answer', 'a fact', 'a state', 'a line of the story', 'the explorer', 'a small number', 'a page']) if (!n[way]) { console.error(`Nothing was found for: ${way}.`); process.exit(1); }
process.exit(bad.length ? 1 : 0);
