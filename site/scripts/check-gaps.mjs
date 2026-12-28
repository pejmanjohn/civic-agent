/* Nothing is called missing that is here, and no number of somebody else's stands without their name. Reads the page of every town, county, school
   district and tribe, as the build made it or as the Worker draws it, and holds against each:
   1. The number over the street, the names in the buildings and the questions under "What's missing" are the same.
   2. No answer, no bar and no line of a state's file on the page says what the page calls missing.
   3. An answer or a bar that comes from another body has its name in it. Only a school district stands once, over its building. And whoever runs the schools
      is in one of the place's counties: a state can have five towns of one name.
      The line on top has the name, too, and is about something that somebody in office decided, pays for or answers for.
   4. The number under City hall stands in the open building, too, with what is in it.
   5. A bar for a share is as long as the share, and none is over 100%.
   Then it asks /ask, at its own address, for what the pages call missing. No answer may come. It asks for every fifth place, which finds whatever is wrong in a
   whole state. Before a freeze, let it ask for all of them.
   Needs a build, build/*.db and the packages in mcp/.
   npm run check:gaps [-- all]      asks for every place, in about three minutes      SEED=<number> draws another lot      ONLY=oh,ca only these states */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { at, ready } from './answers.mjs';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const here = import.meta.dirname, build = resolve(here, '../../build'), dist = resolve(here, '..', process.env.DIST ?? 'dist'), homes = resolve(process.env.HOMES ?? join(here, '../.astro/homes'));
const everywhere = process.argv.includes('all'), seed = Number(process.env.SEED ?? 1), only = process.env.ONLY?.split(',');
if (!existsSync(homes)) { console.error(`No answers in ${homes}. Run node scripts/homes.mjs first.`); process.exit(1); }

if (!process.send) {
  const started = performance.now(), size = (s) => readdirSync(join(homes, s)).reduce((n, f) => n + readFileSync(join(homes, s, f)).length, 0);
  const left = readdirSync(homes).filter((s) => /^(?:[a-z]{2}|tribes)$/.test(s) && (!only || only.includes(s))).map((s) => [s, size(s)]).toSorted((a, b) => b[1] - a[1]).map(([s]) => s);
  const all = { places: 0, built: 0, names: 0, answers: 0, bars: 0, asked: 0 }, bad = [];
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), left.length) }, () => new Promise((done, fail) => {
    const child = fork(import.meta.filename, process.argv.slice(2), { stdio: 'inherit' });
    child.on('message', (m) => { if (m === 'next') return child.send({ state: left.shift() }); for (const k in all) all[k] += m.counts[k]; bad.push(...m.bad); });
    child.once('exit', (code) => (code ? fail(new Error('The pages of some states could not be read.')) : done()));
  })));
  for (const b of bad.slice(0, 15)) console.error(b);
  const n = (x) => x.toLocaleString('en-US');
  console.log(`${n(all.places)} pages, ${n(all.built)} of them built ahead, in ${Math.round((performance.now() - started) / 1000)} seconds: ${n(all.names)} names of what isn’t here, ${n(all.answers)} answers and ${n(all.bars)} bars. ${n(all.asked)} addresses asked${everywhere ? '' : `, for every fifth place by lot ${seed}`}. ${bad.length ? `${n(bad.length)} wrong.` : 'Nothing that is here is called missing, and every number of somebody else’s has their name.'}`);
  const there = new DatabaseSync(join(build, 'us.db'), { readOnly: true }).prepare("SELECT count(*) n FROM places WHERE active = 1 AND kind IN ('city', 'town', 'county', 'school', 'tribe') AND (?1 IS NULL OR state IN (SELECT value FROM json_each(?1)))").get(only ? JSON.stringify(only) : null).n;
  if (all.places !== there) { console.error(`It read ${n(all.places)} pages of ${n(there)} places.`); process.exit(1); }
  process.exit(bad.length ? 1 : 0);
}

const { GAPS, homeFile, linesOf, questions } = await import('../src/country/home.ts'), { townSlots } = await import('../src/country/town.ts'), { called, list } = await import('../src/country/words.ts'), { onDay } = await import('../src/country/gate.ts');
const places = new DatabaseSync(join(build, 'us.db'), { readOnly: true }).prepare('SELECT id, name, kind, county FROM places').all(), names = new Map(places.map((p) => [p.id, called(p.name)])), counties = new Map(places.map((p) => [p.id, p.kind === 'county' ? [p.id] : p.county.split('|').filter(Boolean)])), today = new Date().toISOString().slice(0, 10);
const plain = (html) => html.replace(/<[^>]+>/g, '').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&'), number = (s) => Number(/[\d,]*\.?\d+/.exec(s)?.[0].replaceAll(',', ''));
const byId = new Map(GAPS.map((g) => [g.id, g]));

/** What is wrong on one page, and what it calls missing. `system` is the school system that has the numbers, where its county has several: there the county's name would be the wrong one. */
function read(id, html, counts, wrong, system) {
  const add = html.slice(html.search(/<section id="add">/)), missing = [...add.matchAll(/<li id="no-([a-z-]+)">/g)].map(([, g]) => byId.get(g)), over = number(/<a href="#add">([\d,]+) dark<\/a>/.exec(html)?.[1] ?? '0') || 0;
  const picks = [...add.matchAll(/name="missing" value="([a-z-]+)" data-line="([^"]+)"/g)];
  const expected = missing.filter((g) => !g.counted);
  if (picks.length !== expected.length || picks.some(([, key, line], i) => key !== expected[i].id || !line.startsWith(`Help build civic.sh. Add ${expected[i].add} for `))) wrong('the buttons and their lines disagree with what is missing');
  const rooms = [...html.matchAll(/<section class="room1" data-room="([a-z]+)"[^>]*>(.*?)<\/section>/gs)], said = [];
  for (const [, room, body] of rooms) {
    const here = GAPS.filter((g) => g.room === room && missing.includes(g)), line = plain(/<p class="none1">(.*?)<\/p>/s.exec(body)?.[1] ?? ''), want = here.length ? `Not here yet: ${list(here.map((g) => g.name))}` : '';
    if (line !== want) wrong(`its ${room} says "${line}" and the list below "${want}"`);
    said.push(...here);
    for (const [, from, ask, kind, text] of body.matchAll(/<a href="\/([^"]+)\/ask\/([a-z-]+)"><span class="(q|bar-top)">(?:<span class="bar-name">)?([^<]*)<\/span>/g)) {
      counts[kind === 'q' ? 'answers' : 'bars']++;
      const gap = missing.find((g) => questions(g).some((q) => ask === q || ask === `${q}-rate`));
      if (gap) wrong(`"${gap.name}" is called missing, and /${from}/ask/${ask} stands there`);
      const whose = (room === 'schools' && system) || names.get(from);
      if (from !== id && !plain(text).includes(whose) && !(from.includes('/schools/') && plain(/<p class="of1">(.*?)<\/p>/s.exec(body)?.[1] ?? '').includes(names.get(from)))) wrong(`"${plain(text)}" is ${whose}'s and doesn't say so`);
    }
    for (const [, href, q, a] of body.matchAll(/<a href="([^"]+)"[^>]*><span class="q">([^<]*)<\/span> <span class="a"[^>]*>(.*?)<\/span>/g)) if (!href.includes('/ask/')) for (const g of missing) if (g.said?.test(plain(q))) wrong(`"${g.name}" is called missing, and it says "${plain(q)}: ${plain(a)}"`);
    for (const [, here, width] of body.matchAll(/<b class="bar-here">([\d.]+)%<\/b><\/span><span class="bar-row[^>]*><i style="width:([\d.]+)%">/g)) if (Number(here) > 100 || Number(here) !== Number(width)) wrong(`a bar for ${here}% is ${width}% long`);
  }
  if (over !== missing.length || said.length !== missing.length) wrong(`it counts ${over} over the street, ${said.length} in the buildings and ${missing.length} in the list`);
  for (const [, room, label] of html.matchAll(/<input type="radio" name="room" value="([a-z]+)" aria-label="([^"]*)"/g)) {
    const body = rooms.find(([, r]) => r === room)?.[2] ?? '', [, n] = /: (\S+) /.exec(plain(label)) ?? [], from = [...body.matchAll(/<a href="\/([^"]+)\/ask\//g)].map(([, x]) => x);
    if (/ spent for each resident/.test(label) && !plain(body).includes(n)) wrong(`${n} stands under the ${room} and not in it`);
    if (/(?:citizens|voters) voted|have no job/.test(label) && !from.includes(id) && from.length && !/ in the /.test(label)) wrong(`"${plain(label)}" doesn't say whose number that is`);
    if (room === 'schools' && from.length && !/ answers$/.test(label) && from.every((x) => x !== id && !x.includes('/schools/')) && !/ in the /.test(label)) wrong(`"${plain(label)}" doesn't say whose number that is`);
  }
  const [, from, says] = /<p class="say1"><a href="\/([^"]+)\/ask\/[^"]+">(.*?)<\/a>/.exec(html) ?? [];
  if (from && from !== id && ![names.get(from), system].some((x) => x && plain(says).toLowerCase().includes(x.toLowerCase()))) wrong(`it opens with "${plain(says)}", which is ${names.get(from)}'s and doesn't say so`);
  if (/\/ask\/(?:rent|home-value|own-home|income|commute)"/.test(/<p class="say1">.*?<\/p>/s.exec(html)?.[0] ?? '')) wrong(`it opens with "${plain(says)}", which nobody in office decided`);
  counts.names += missing.length;
  return missing;
}

for (;;) {
  const next = new Promise((done) => process.once('message', done));
  process.send('next');
  const { state } = await next;
  if (!state) process.exit(0);
  await work(state);
}
async function work(state) {
  const counts = { places: 0, built: 0, names: 0, answers: 0, bars: 0, asked: 0 }, bad = [], kept = new Map(), asks = new Set();
  const load = async (path) => { if (!kept.has(path)) { const file = join(homes, path.replace('/homes/', '')); kept.set(path, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined); } return kept.get(path); };
  let lot = seed;
  for (const f of readdirSync(join(homes, state))) {
    const cards = JSON.parse(readFileSync(join(build, 'cards', state, f), 'utf8'));
    for (const id of Object.keys((await load(`/homes/${state}/${f}`)).places)) {
      const card = cards[id], lines = await linesOf(id, load), wrong = (what) => bad.push(`/${id}: ${what}`);
      if (!lines || !card) { wrong('has no line or no card'); continue; }
      counts.places++;
      const [near, its] = [counties.get(id), counties.get(lines.own.s)];
      if (near?.length && its?.length && !its.some((c) => near.includes(c))) wrong(`its schools are said to be run by /${lines.own.s}, in another county`);
      const path = join(dist, `${id}.html`), finished = existsSync(path) ? onDay(readFileSync(path, 'utf8'), today) : '', built = finished.includes('class="town1"');
      if (built) counts.built++;
      const missing = read(id, built ? finished : townSlots({ card: { ...card, name: called(card.name) }, ...lines, today }).town, counts, wrong, lines.schools?.system);
      const fifth = ++lot % 5 === 0;
      if (!everywhere && !fifth) continue;
      /* The schools are the district's, or the county's, and so is the address. A town's own leads there, so every fifth town is asked at both. */
      for (const g of missing) { const theirs = g.room === 'schools' && lines.own.s; for (const q of questions(g)) { asks.add(`/${theirs || id}/ask/${q}`); if (theirs && fifth) asks.add(`/${id}/ask/${q}`); } }
    }
  }
  for (const path of asks) {
    const a = await at(path);
    counts.asked++;
    if (a === undefined || a === 'busy') bad.push(`${path}: there is no such address`);
    else if (a.kind === 'answer' && !/^We (?:can’t say|don’t (?:know|have))|^These records can’t say\.$/.test(a.say)) bad.push(`${path} is called missing and says "${a.say.slice(0, 90)}"`);
  }
  process.send({ counts, bad });
}
