/* One number for one thing. On the page of every town, county and school district the same thing has the same number wherever it stands: on the door of a building, in the small
   numbers and the sentence of the explorer, on a bar, in an answer, in the first sentence and on the receipt. A number may be rounded, and it may have another unit: $64.8 million
   in all and $2,509 for each resident. It may not have another year, another office or another base without saying so.
   Needs the answers (scripts/homes.mjs and the two after it) and build/cards. npm run check:one      ONLY=oh,ca only these states */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join, resolve } from 'node:path';

const here = import.meta.dirname, homes = resolve(process.env.HOMES ?? join(here, '../.astro/homes')), cards = resolve(here, '../../build/cards'), only = process.env.ONLY?.split(','), TODAY = process.env.TODAY ?? new Date().toISOString().slice(0, 10);
if (!process.send) {
  const began = performance.now(), size = (s) => readdirSync(join(homes, s)).reduce((n, f) => n + readFileSync(join(homes, s, f)).length, 0);
  const left = readdirSync(homes).filter((s) => /^[a-z]{2}$/.test(s) && s !== 'us' && (!only || only.includes(s))).map((s) => [s, size(s)]).toSorted((a, b) => b[1] - a[1]).map(([s]) => s), all = { pages: 0, pairs: 0 }, bad = new Map();
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), left.length) }, () => new Promise((done, fail) => {
    const child = fork(import.meta.filename, { stdio: 'inherit' });
    child.on('message', (m) => { if (m === 'next') return child.send({ state: left.shift() }); for (const k in all) all[k] += m[k]; for (const [k, some] of m.bad) bad.set(k, [...(bad.get(k) ?? []), ...some]); });
    child.once('exit', (code) => (code ? fail(new Error('The pages of some states could not be read.')) : done()));
  })));
  for (const [k, some] of [...bad].sort((a, b) => b[1].length - a[1].length)) console.error(`${some.length} pages have two numbers for ${k}\n   ${some.slice(0, 3).join('\n   ')}`);
  const n = (x) => x.toLocaleString('en-US');
  console.log(`${n(all.pages)} pages in ${Math.round((performance.now() - began) / 1000)} seconds, and ${n(all.pairs)} times one thing stands in two places.${bad.size ? '' : ' It has one number each time.'}`);
  process.exit(bad.size || !all.pages ? 1 : 0);
}

const { linesOf } = await import('../src/country/home.ts'), { sameAs, townSlots } = await import('../src/country/town.ts');
const text = (html = '') => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim(), NUMBER = /\$?\d[\d,]*(?:\.\d+)?(?:%|[KM]\b| (?:million|billion))?/;
/* What the explorer, the first sentences and /ask call the same thing. The explorer's jobs are a rate, and the answers count them. */
const THING = { spend: 'spending', bill: 'tax-bill', vote: 'voted', turnout: 'voted', violent: 'crime-rate', theft: 'property-crime-rate', 'violent-few': 'crime', 'theft-few': 'property-crime', student: 'per-student', class: 'class-size', grad: 'graduation', sales: 'sales-tax', jobs: 'staff', police: 'police-staff', tax: 'property-tax', pupils: 'students', owe: 'debt', debt: 'debt-payments', cars: 'vehicle-theft' };
const NAME = { spending: 'spending', 'tax-bill': 'the typical property tax', voted: 'who voted', 'per-student': 'spending on a student', 'class-size': 'students for each teacher' };
/** Where the explorer's names stand. The doors, the bars and the answers have those of /ask. */
const SEEN = new Set(['the small number', 'the sentence', 'the first sentence']);
/** The first sentence can say one of these in other words, and the light has it for every 1,000 people. */
const RATED = new Set(['jobs', 'police', 'burglary', 'cars']);
/** Every number on the page that has a name: what it is, the number, the words around it, and where it stands. */
function numbers(html) {
  const got = [], add = (thing, say, label, where) => { const n = NUMBER.exec(say ?? '')?.[0]; if (n) got.push({ thing: SEEN.has(where) ? THING[thing] ?? thing : thing, n, label, where, rate: RATED.has(thing) && where === 'the first sentence' }); };
  for (const [, ask, door] of html.matchAll(/<input type="radio" name="room" value="\w+" data-ask="([\w-]+)"[\s\S]*?<span class="door">([\s\S]*?)<\/label>/g)) add(ask, text(/num1">([\s\S]*?)<\/span>/.exec(door)[1]), text(door.replace(/<small class="pho">.*?<\/small>/g, '')), 'the door');
  for (const [, m, tile] of html.matchAll(/<a class="ex-tile"[^>]*data-m="([\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)) add(m, text(/<strong>([\s\S]*?)<\/strong>/.exec(tile)?.[1]), text(/^[\s\S]*?<\/strong> <small>[^<]*/.exec(tile)?.[0]), 'the small number');
  /* Each building has its sentence, and the first is of the number that is marked. */
  const rooms = new Map([...html.matchAll(/<a class="ex-tile"[^>]*data-m="([\w-]+)"[^>]*data-room="(\w+)"/g)].map(([, m, room]) => [m, room])), now = /data-m="([\w-]+)"[^>]*aria-current/.exec(html)?.[1];
  const live = /class="wrap ex-top"><p class="ex-say">([\s\S]*?)<\/p>/.exec(html)?.[1]; if (live && now) add(now, text(/class="n">([\s\S]*?)<\/span>/.exec(live)?.[1]), text(live), 'the sentence');
  for (const [, room, say] of html.matchAll(/ex-first" data-of="(\w+)"><p class="ex-say">([\s\S]*?)<\/p>/g)) { const n = text(/class="n">([\s\S]*?)<\/span>/.exec(say)?.[1]), of = got.filter((x) => x.where === 'the small number' && [...rooms].some(([m, r]) => r === room && (THING[m] ?? m) === x.thing)); if (n && of.length && !of.some((x) => x.n === n)) got.push({ thing: `the sentence of ${room}`, n, label: text(say), where: 'the sentence' }, { ...of[0], thing: `the sentence of ${room}` }); }
  for (const [, ask, bar] of html.matchAll(/<li><a href="[^"]*\/ask\/([\w-]+)"><span class="bar-top">([\s\S]*?)<\/li>/g)) add(ask, text(/bar-here">([\s\S]*?)<\/b>/.exec(bar)[1]), text(bar), 'a bar');
  for (const [, ask, row] of html.matchAll(/<li(?: [^>]*)?><a href="[^"]*\/ask\/([\w-]+)"><span class="q">([\s\S]*?)<\/li>/g)) { const say = text(row); add(ask, text(/class="n">([\s\S]*?)<\/span>/.exec(row)?.[1]), say, 'an answer'); const each = /(\$[\d,]+) for each resident/.exec(say)?.[1]; if (each) add(ask, each, say, 'an answer'); }
  const sky = /class="sky2" data-set="\S+ ([\w-]+)\.\w+ /.exec(html)?.[1]; if (sky) add(sky, text(/class="own2">[\s\S]*?<small>([\s\S]*?)<\/small>/.exec(html)?.[1]), text(/class="head2[^"]*">([\s\S]*?)<\/p>/.exec(html)[1]), 'the first sentence');
  /* The usual one is a number, too: on a door, under the lights, and in the sentence over them. */
  for (const x of got.filter((x) => x.where === 'the door')) { const u = /\btypical (?!property)[A-Z][A-Za-z .]+ (\S+)$|\btypical for its size (\S+)$/.exec(x.label)?.slice(1).find(Boolean); if (u) got.push({ thing: `the usual ${x.thing}`, n: u, label: x.label, where: 'the door' }); }
  if (sky) for (const say of [/class="ticks2">[\s\S]*?>typical in [^<$\d]*([^<]*)</.exec(html)?.[1], /data-since/.test(html) ? undefined : /The usual for .*? was (\S+?)\.(?:\s|$)/.exec(text(/class="line2">([\s\S]*?)<\/p>/.exec(html)?.[1]))?.[1]]) { const n = NUMBER.exec(say ?? '')?.[0]; if (n) got.push({ thing: `the usual ${THING[sky] ?? sky}`, n, label: `usual ${say}`, where: 'the first sentence' }); }
  const slip = /slip-total[^>]*><b>Total<\/b><span class="amount">([^<]*)<\/span><small>([^<]*)/.exec(html); if (slip && /typical home/.test(slip[2])) add('tax-bill', slip[1], `Total ${slip[1]} ${slip[2]}`, 'the receipt');
  return got;
}
const SIZE = { K: 1e3, M: 1e6, million: 1e6, billion: 1e9 };
/** "$2,509" is money for one, "$64.8 million" money in all, and 69% a share. Only the same unit can be compared. */
function read({ n, label, thing, where, rate }) {
  const big = /(K|M|million|billion)$/.exec(n)?.[1], digits = n.replace(/[^\d.]/g, ''), step = 10 ** -(/\.(\d+)/.exec(digits)?.[1].length ?? 0) * (SIZE[big] ?? 1), v = Number(digits) * (SIZE[big] ?? 1);
  return { v, step, unit: `${n.startsWith('$') ? '$' : ''}${n.endsWith('%') ? '%' : ''}${n.startsWith('$') && where === 'an answer' && /^(?:spending|property-tax|debt|building|water-spending)$/.test(thing) && !label.includes(`${n} for each resident`) ? ' in all' : ''}`, rate: /1,000/.test(label) || rate, year: /^(?:staff|police-staff|crime|property-crime)$/.test(thing) ? /\b20\d\d\b/.exec(where === 'the first sentence' ? label : label.slice(Math.max(0, label.indexOf(n))))?.[0] : undefined };
}
const same = (a, b) => Math.abs(a.v - b.v) <= Math.max(a.step, b.step) * 0.5001 + 1e-9;
/** Things that are two by their own words. */
const APART = [
  /* A tax that changes soon has the new rate in the sentence and today's below, each with its day. */ (x, y) => x.thing === 'sales-tax' && [x, y].some((q) => /January 1|(?:on|from) Jan|goes? (?:up|down)/.test(q.label)),
  /* A city in two counties has two rates, and the answer names both. */ (x, y) => x.thing === 'sales-tax' && [x, y].some((q) => /depends on the county/.test(q.label)),
  /* Rules that were broken, and tests that were late. */ (x, y) => x.thing === 'water' && [x, y].some((q) => /\btests?\b/.test(q.label)),
  /* How many of them, and how many for every 1,000 people. */ (x, y, a, b) => a.rate !== b.rate,
  /* Two years, and both are named. */ (x, y, a, b) => a.year && b.year && a.year !== b.year,
  /* People, and a share of them. A tax in all, and for one. */ (x, y, a, b) => a.unit !== b.unit,
];

/** What stands on the page twice, counted in two ways, has a name that says so. A resident of Mendota, Illinois read $7.4 million and $10.3 million of one tax, and one of Dayton 3.0 police jobs
    "in 2022" and a number of March 2025 (December 27, 2026). */
function unnamed(html) {
  const out = [], rows = [...html.matchAll(/<li(?: [^>]*)?><a href="([^"]*)"[^>]*><span class="q">([^<]*)<\/span>([\s\S]*?)<\/li>/g)].map(([, href, q, rest]) => ({ ask: /\/ask\/([\w-]+)$/.exec(href)?.[1], q: text(q), say: text(rest) }));
  for (const state of rows.filter((r) => !r.ask)) { const same = sameAs(state.q), a = same && rows.find((r) => r.ask === same); if (a && /Census Bureau/.test(a.say) && !/by the Census Bureau’s count\?$/.test(a.q)) out.push(['one thing counted by two offices', `"${state.q} ${state.say.slice(0, 60)}" and "${a.q} ${a.say.slice(0, 80)}"`]); }
  const told = [...html.matchAll(/class="ex-say">([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
  for (const [ask, says] of [['staff', /^In (\d{4}), .* full-time workers? for every/], ['police-staff', /^In (\d{4}), .* police (?:jobs?|officers?) for every/]]) { const [say, year] = told.map((s) => says.exec(s)).find(Boolean) ?? [], a = rows.find((r) => r.ask === ask), when = a && /\b(20\d\d)\b/.exec(a.say)?.[1]; if (year && when && when > year && !/by the newest count\?$/.test(a.q)) out.push(['a count of two years', `"${say.slice(0, 80)}" and "${a.q} ${a.say.slice(0, 80)}"`]); }
  return out;
}

const kept = new Map(), load = async (path) => { const f = join(homes, path.replace('/homes/', '')); if (!kept.has(f)) kept.set(f, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined); return kept.get(f); };
async function state(st) {
  kept.clear();
  const out = { pages: 0, pairs: 0, bad: new Map() };
  for (const f of readdirSync(join(homes, st))) {
    const card = existsSync(join(cards, st, f)) ? JSON.parse(readFileSync(join(cards, st, f), 'utf8')) : {};
    for (const id of Object.keys((await load(`/homes/${st}/${f}`)).places)) {
      const lines = await linesOf(id, load);
      if (!lines || !card[id]) continue;
      out.pages++;
      const html = townSlots({ card: card[id], ...lines, today: TODAY }).town, all = Map.groupBy(numbers(html), (x) => x.thing), wrong = new Map(unnamed(html).map(([k, say]) => [k, `/${id}: ${say}`]));
      for (const [thing, some] of all) for (const [i, x] of some.entries()) for (const y of some.slice(i + 1)) { const a = read(x), b = read(y); if (APART.some((is) => is(x, y, a, b))) continue; out.pairs++; if (!same(a, b)) wrong.set(NAME[thing] ?? thing, `/${id}: ${x.n} in ${x.where}, "${x.label.slice(0, 90)}", and ${y.n} in ${y.where}, "${y.label.slice(0, 110)}"`); }
      for (const [k, say] of wrong) (out.bad.get(k) ?? out.bad.set(k, []).get(k)).push(say);
    }
  }
  return { ...out, bad: [...out.bad] };
}
process.on('message', async ({ state: st }) => { if (!st) return process.disconnect(); process.send(await state(st)); process.send('next'); });
process.send('next');
