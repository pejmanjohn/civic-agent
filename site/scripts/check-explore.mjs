/* One truth: a number in the explorer has to be the one that /ask says. For every place of every state that is here, not for some by lot: the same
   number and the same year, for each thing that both say. In every file each row has its office and its years, and each place its name, its county and its
   schools. The page of every place is written once, and every view of every place is said. Nothing may be missing in a sentence, and none may say more than
   was counted. The numbered ones are what a reviewer found on December 26, 2026, and each is looked for everywhere.
   Needs .astro/homes from homes.mjs and explore.mjs.   npm run check:explore      ONLY=wa,mo      SHOW=20 */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fixed } from '../src/country/amounts.ts';
import { address, explorer, held, measures, middle, MOST, rank, sentence, source, ticks, under, value, view, wanted, when, wideFile } from '../src/country/explore.ts';
import { homeFile, homeIn } from '../src/country/home.ts';

const homes = resolve(process.env.HOMES ?? join(import.meta.dirname, '../.astro/homes')), only = process.env.ONLY?.split(','), started = performance.now(), today = new Date().toISOString().slice(0, 10);
const states = (existsSync(join(homes, 'explore')) ? readdirSync(join(homes, 'explore')) : []).filter((f) => /^\w\w\.json$/.test(f)).map((f) => f.slice(0, 2)).filter((s) => !only || only.includes(s));
if (!states.length) { console.error('No numbers here. Run node scripts/homes.mjs and node scripts/explore.mjs first.'); process.exit(1); }
const kept_ = new Map(), read = (f) => kept_.get(f) ?? kept_.set(f, JSON.parse(readFileSync(join(homes, f), 'utf8'))).get(f), bad = new Map(), met = new Map(), alone = new Map(), wrong = (what, line) => (bad.get(what) ?? bad.set(what, []).get(what)).push(line);
const first = (say) => Number(/\*\*[^\d*]*?\$?([\d,]*\.?\d+)/.exec(say)?.[1].replaceAll(',', '')), yearIn = (text) => /\b(?:19|20)\d\d\b(?!.*\b(?:19|20)\d\d\b)/.exec(text)?.[0];
/** The answer's number as the explorer would have it, and its year, or nothing where the answer has another kind of number: a count where there is a rate. */
const SAYS = {
  tax: (say, when_, each) => ({ n: each || /or \$([\d,.]*\d) for each resident/.exec(say)?.[1], y: yearIn(when_) }), spend: (say, w, each) => ({ n: /^\*\*About|says \*\*about/.test(say) ? undefined : each || /^\*\*\$([\d,.]*\d)\*\* for each/.exec(say)?.[1], y: yearIn(w) }),
  owe: (say, w) => ({ n: /or \$([\d,.]*\d) for each resident/.exec(say)?.[1], y: yearIn(w) }), bill: (say) => ({ n: /\$([\d,]+)/.exec(say)?.[1], y: '2024' }), student: (say, w) => ({ n: String(first(say)), y: /(\d{4}-\d\d)/.exec(w)?.[1] }), class: (say, w) => ({ n: String(first(say)), y: yearIn(w) }),
  grad: (say, w) => ({ n: String(first(say)), y: /class of (\d{4})/.exec(w) ? `${Number(/class of (\d{4})/.exec(w)[1]) - 1}` : /(\d{4})/.exec(w)?.[1] }), violent: (say, w) => ({ n: / for every 1,000/.test(say) ? String(first(say)) : undefined, y: yearIn(w) }), 'violent-few': (say, w) => ({ n: / for every 1,000/.test(say) ? undefined : String(first(say)), y: yearIn(w) }),
  water: (say) => ({ n: /^\*\*No broken|^Its (?:drinking )?water (?:system )?(?:hasn|didn)/.test(say) ? '0' : /^\*\*([\d,]+)\*\* broken/.exec(say)?.[1], y: undefined }), sales: (say) => ({ n: /, is \*\*([\d.]+)%/.exec(say)?.[1], y: undefined }),
};
SAYS.theft = SAYS.violent; SAYS['theft-few'] = SAYS['violent-few'];
const ASK = { violent: 'crime-rate', theft: 'property-crime-rate', 'violent-few': 'crime-rate', 'theft-few': 'property-crime-rate' }, POOL = (id, file) => (id.includes('/schools/') ? 'schools' : ['city', 'town', 'county'].find((p) => file.places[p].some((x) => x[0] === id.slice(3))));
/** Some districts have no pupils of their own, and nothing in the file. */
const kept_students = (id) => { const f = homeFile(id).replace('/homes/', ''), h = existsSync(join(homes, f)) && homeIn(read(f), id); return h && first(h.a.find((l) => l[0] === 'students')?.[1] ?? '') >= 50 && h.a.some((l) => ['per-student', 'class-size'].includes(l[0]) && !h.far?.includes(l[0])); };
const n = (text) => Number(String(text).replace(/[$,%]/g, ''));
/** What no reader may ever see: a value that isn't there, or a hole where a name, a number or an office belongs. */
const NOTHING = /undefined|\bNaN\b|\bnull\b|Infinity|\[object|<(b|strong|small|h2)(?: [^>]*)?><\/\1>|<p><\/p>/;
/* Four at once, the largest states first. Each tells what it found, and the first one adds it up. */
const RUN = 4;
if (!process.send && states.length > RUN) {
  const left = [...states].sort((a, b) => readFileSync(join(homes, 'explore', `${b}.json`)).length - readFileSync(join(homes, 'explore', `${a}.json`)).length), found = [];
  await Promise.all(Array.from({ length: RUN }, async () => { for (let next; (next = left.shift());) found.push(await new Promise((done, fail) => { let got; const c = fork(import.meta.filename, [], { env: { ...process.env, ONLY: next } }); c.on('message', (m) => { got = m; }); c.once('exit', () => (got ? done(got) : fail(new Error(`${next} could not be read`)))); })); }));
  const all = {}, sum = (k) => found.reduce((a, f) => a + f[k], 0);
  for (const f of found) for (const [what, list] of f.bad) (all[what] ??= []).push(...list);
  await finish(Object.entries(all), { compared: sum('compared'), said: sum('said'), pages: sum('pages'), files: sum('files'), heaviest: Math.max(...found.map((f) => f.heaviest)), longest: found.map((f) => f.longest).sort((a, b) => b[1] - a[1])[0], met: found.flatMap((f) => f.met).reduce((m, [k, n_]) => m.set(k, (m.get(k) ?? 0) + n_), new Map()) });
}
/** The dollars of the first year, too. For the tax bill /ask has both years for every place, and for the others its line through the years, by lot, in the dollars of the last one. */
async function bothYears(add) {
  const root = resolve(import.meta.dirname, '../..'), us = new DatabaseSync(join(root, 'build/us.db'), { readOnly: true }), get = new Map(), of = (st) => get.get(st) ?? get.set(st, (() => { const f = read(`explore/${st}.json`); return { ...f, at: Object.fromEntries(Object.entries(f.places).map(([p, list]) => [p, new Map(list.map((x, i) => [x[0], i]))])) }; })()).get(st);
  let same = 0;
  for (const { id, was, now } of us.prepare("SELECT p.id, r.value ->> '$.rise.bill.was' AS was, r.value ->> '$.rise.bill.now' AS now FROM facts f JOIN places p ON p.pk = f.place, json_each(f.json) r WHERE r.value ->> '$.id' = 'tax-up' AND r.value ->> '$.rise.bill.was' IS NOT NULL AND coalesce(r.value ->> '$.rise.bill.of', p.name) = p.name").iterate()) {
    const st = id.slice(0, 2); if (!states.includes(st)) continue;
    const f = of(st), pool = ['city', 'town', 'county'].find((p) => f.at[p].has(id.slice(3))), rows = pool && f.rows[`bill.${pool}`], mine = rows?.r[f.at[pool].get(id.slice(3))];
    if (!mine || mine.includes(null)) continue;
    same++;
    if (mine[0] !== Number(was) || (mine[1] !== Number(now) && mine[1] < 10_000)) add('the tax bill of both years', `${id}: the explorer has ${mine.join(' and ')}, and /ask ${was} and ${now}`);
  }
  const { at, ready } = await import('./answers.mjs');
  if (!ready) return same;
  const people = states.includes('wa') && existsSync(join(root, 'build/wa.db')) ? new DatabaseSync(join(root, 'build/wa.db'), { readOnly: true }).prepare("SELECT value FROM figures WHERE government_id = ? AND measure_id = 'wa/about-income-and-inflation/population_april' AND category = '' AND period = ?") : undefined;
  for (const st of states) {
    const f = of(st);
    for (const [m, topic, pool] of [['student', 'per-student', 'schools'], ...(st === 'wa' ? [['tax', 'property-tax', 'city'], ['spend', 'spending', 'city']] : [])]) {
      const rows = f.rows[`${m}.${pool}`], ids = Object.keys(rows?.r ?? {}), step = Math.max(1, Math.floor(ids.length / (st === 'wa' ? 40 : 8)));
      for (const [n_, i] of ids.entries()) {
        if (n_ % step || (pool === 'schools' && !f.places.schools[i][0].startsWith('schools/'))) continue;
        const id = `${st}/${f.places[pool][i][0]}`, a = await at(`/${id}/ask/${topic}-over-time`), said = a?.draw?.rows ?? [];
        for (const { name, value: theirs } of [said[0], said.at(-1)].filter(Boolean)) {
          const k = rows.y.indexOf(name), mine = rows.r[i][k], each = pool === 'schools' ? 1 : people?.get(id, `FY${name}`)?.value;
          if (k < 0 || mine === null || !each) continue;
          same++;
          if (Math.abs(mine * rows.worth[k] * each - theirs) > Math.max(1.5 * each, theirs * 0.001)) add('the dollars of both years', `${id} ${m} ${name}: the explorer has ${mine}, which is ${Math.round(mine * rows.worth[k] * each)} in all today, and /ask has ${Math.round(theirs)}`);
        }
      }
    }
  }
  return same;
}
async function finish(bad_, { compared: c, said: s_, pages: p, files: f, heaviest: h, longest: l, met: m }) {
  const more = new Map(bad_), both = await bothYears((what, line) => (more.get(what) ?? more.set(what, []).get(what)).push(line));
  bad_ = [...more];
  for (const [what, list] of bad_) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const line of list.slice(0, Number(process.env.SHOW ?? 5))) console.error(`   ${line}`); }
  const total = bad_.reduce((a, [, x]) => a + x.length, 0);
  console.log(`${states.length} states in ${Math.round((performance.now() - started) / 1000)} seconds: ${c.toLocaleString('en-US')} numbers of the last year and ${both.toLocaleString('en-US')} amounts of both years held against /ask (${[...m].map(([k, n_]) => `${k} ${n_.toLocaleString('en-US')}`).join(', ')}), ${f} files read, the explorer of ${p.toLocaleString('en-US')} places written, the longest ${(h / 1e3).toFixed(1)} KB, and ${s_.toLocaleString('en-US')} views said. ${total ? `${total.toLocaleString('en-US')} are wrong.` : 'None is wrong.'} The longest sentence has ${l[1]} letters: ${l[0]}`);
  if (c < states.length * 100) { console.error('That is too few to say anything.'); process.exit(1); }
  process.exit(total ? 1 : 0);
}
let compared = 0, said = 0, pages = 0, heaviest = 0, longest = ['', 0];
/** Every file, also those of places of one size in the whole country. */
const files = readdirSync(join(homes, 'explore')).filter((f) => f.endsWith('.json') && (/^\w\w\.json$/.test(f) ? states.includes(f.slice(0, 2)) : !process.send || states[0] === 'ak'));
for (const f of files) {
  const { places, rows, state } = read(`explore/${f}`), lists = Array.isArray(places) ? { '': places } : places;
  if (!Array.isArray(places) && !state) wrong('a state without a name', f);
  for (const [pool, list] of Object.entries(lists)) for (const [i, p] of list.entries()) if (typeof p[0] !== 'string' || !p[0] || typeof p[1] !== 'string' || !p[1].trim() || !Number.isInteger(p[2]) || (p.length > 3 && (p[3] < -1 || p[3] >= places.county.length))) wrong('a place with a hole', `${f} ${pool} ${i}: ${JSON.stringify(p)}`);
  for (const [name, r] of Object.entries(rows)) {
    const list = lists[Array.isArray(places) ? '' : name.split('.')[1]];
    if (!r.by || !/[a-z]{3}/i.test(r.by)) wrong('a number without its office', `${f} ${name}`);
    if (!r.y.length || r.y.some((y) => !/^(?:19|20)\d\d(?:-\d\d|-Q[1-4])?$/.test(y))) wrong('a year that isn’t one', `${f} ${name}: ${r.y}`);
    if (!measures.has(name.split('.')[0])) continue;
    for (const [i, one] of Object.entries(r.r)) if (!list?.[i] || one.length !== r.y.length || !one.some((x) => x !== null) || one.some((x) => x !== null && !Number.isFinite(x))) wrong('a row with a hole', `${f} ${name} ${i}: ${JSON.stringify(one)}`);
  }
}
for (const state of states) {
  const file = read(`explore/${state}.json`), kept = new Map(), tails = Object.fromEntries(Object.entries(file.places).map(([p, list]) => [p, new Map(list.map((x, i) => [x[0], i]))]));
  for (const name of readdirSync(join(homes, state))) for (const id of Object.keys(kept.set(name, read(`${state}/${name}`)).get(name).places)) {
    const h = homeIn(kept.get(name), id);
    if (!h) continue;
    for (const [m, says] of Object.entries(SAYS)) {
      const line = h.a.find((l) => l[0] === (ASK[m] ?? measures.get(m).ask));
      if (!line || h.far?.includes(line[0])) continue;
      const taught = measures.get(m).room === 'schools', pool = Object.keys(file.places).find((p) => (p === 'schools') === taught && file.rows[`${m}.${p}`]?.r[tails[p].get(id.slice(3))]);
      if (!pool) { (alone.get(m) ?? alone.set(m, []).get(m)).push(id); continue; }
      const rows = file.rows[`${m}.${pool}`], mine = rows.r[tails[pool].get(id.slice(3))], { n: theirs, y } = says(line[1], line[2], line[5]);
      if (theirs === undefined || theirs === 'NaN') continue;
      const now = m === 'sales' ? rows.y.findLastIndex((q, k) => mine[k] !== null && `${q.slice(0, 4)}-${String(Number(q.slice(6)) * 3 - 2).padStart(2, '0')}-01` <= today) : mine.findLastIndex((x) => x !== null), ours = mine[now], digits = /\.(\d+)/.exec(theirs)?.[1].length ?? 0;
      compared++; met.set(m, (met.get(m) ?? 0) + 1);
      if (Math.abs(ours - n(theirs)) > 0.5 * 10 ** -digits + 1e-9 && fixed(ours, digits) !== fixed(n(theirs), digits)) wrong(m, `${id}: the explorer has ${measures.get(m).f(ours)} (${rows.y[now]}) and /ask says "${line[1].slice(0, 120)}" ${line[5]}`);
      else if (y && !rows.y[now].startsWith(y.slice(0, 4))) wrong(`${m}, the year`, `${id}: the explorer has ${rows.y[now]} and /ask ${line[2]}`);
    }
    /* The page finds its schools and its county among the places of the state. */
    for (const [of, pool] of [[h.s, 'schools'], [h.c, 'county']]) if (of && !tails[pool].has(of.slice(3)) && (pool === 'county' || kept_students(of))) wrong('who runs its schools or its county isn’t there', `${id}: ${of}`);
    /* The few schools that Harris County runs itself stand in no list of school systems. */
    if (/^\w\w\/[^/]+$/.test(id) && tails.county.has(id.slice(3)) && tails.schools.has(id.slice(3))) { const [pupils, people] = ['students', 'people'].map((ask) => first(h.a.find((l) => l[0] === ask)?.[1] ?? '')); if (pupils / people < 0.03) wrong('a county that runs only a few schools', id); }
    const pool = POOL(id, file);
    if (!pool) { if (!h.state || !id.includes('/')) continue; wrong('a place that isn’t there', id); continue; }
    if (pool === 'county' || pool === 'schools') continue;
    const html = explorer(file, { id, pool, name: file.places[pool][tails[pool].get(id.slice(3))][1], s: h.s, c: h.c }, today, () => true);
    pages++; heaviest = Math.max(heaviest, html.length);
    if (NOTHING.test(html)) wrong('a page', `${id}: ${new RegExp(`.{0,40}(?:${NOTHING.source}).{0,40}`).exec(html)?.[0]}`);
  }
  /* Every number of every place, beside every group, in the line and through the years. */
  for (const [pool, list] of Object.entries(file.places)) for (const [tail, name, size] of list) {
    const id = `${state}/${tail}`; if (pool === 'schools' && !tail.startsWith('schools/')) continue;
    const h = homeIn(kept.get(homeFile(id).split('/').at(-1)), id), who = { id, pool, name, s: h?.s, c: h?.c };
    for (const m of held(file, who)) {
      const plain = view(file, who, { m: m.id }, today), { gs } = plain;
      for (const { id: g } of gs) {
        const wide = g === 'wide' ? read(wideFile(plain, file).replace('/homes/', '')) : undefined, open = (want) => view(file, who, { m: m.id, g, ...want }, today, wide);
        for (const mode of ['line', 'years']) { const v = open({ mode }); if (mode === v.mode) one(v, who, size, wide, file); }
        /* Once for each place the years before the last, too. */
        if (g !== gs[0].id) continue;
        for (const k of plain.ks.slice(0, -1)) one(open({ mode: 'line', year: plain.rows.y[k] }), who, size, wide, file);
        const mid = plain.rows.y[plain.ks.at(plain.ks.length >> 1)], hash = `#${m.key}/since-${mid.toLowerCase()}/${gs[0].key}`;
        if (plain.ks.length > 2) { const v = view(file, who, wanted(hash), today); if (`#${address(v)}` !== hash || !new RegExp(`^(?:Since ${mid}|From ${mid} to )`).test(sentence(v)[0])) wrong('10. an address that opens something else', `${id}${hash} opens ${address(v)}: ${sentence(v).join('')}`); one(v, who, size, wide, file); }
        /* A number alone, as on its tile, and an address that somebody cut off in the middle of a sign. */
        for (const some of [`#${m.key}`, `#${m.key}/in-%`]) if (view(file, who, wanted(some), today).m !== m) wrong('10. an address that opens something else', `${id}${some}`);
      }
    }
  }
}
/** One view, held against the numbers themselves. What the module worked out is worked out here once more, in another way. */
function one(v, who, size, wide, file) {
  const [a, n_, b] = sentence(v), text = a + n_ + b, below = under(v), { m, rows, k, from, mode, me } = v, paid = (q) => (m.id === 'bill' && q >= MOST ? '$10,000 or more' : m.f(q)), at = `${who.id}#${address(v)}`, x = (i, q = k) => rows.r[i]?.[q] ?? null, mine = x(me), then = x(me, from);
  said++;
  if (text.length > longest[1]) longest = [`${who.id}: ${text}`, text.length];
  if (/undefined|\bNaN\b|\bnull\b|Infinity| {2}|\*\*| ,|\.\.| \./.test([text, below, ...source(v)].filter(Boolean).join(' ')) || !/^[A-Z\d$].*\.$/.test(text)) wrong('a sentence', `${at}: ${text} | ${below}`);
  /* An address opens what it says, also one that somebody cut off. */
  const back = view(file, who, wanted(`#${address(v)}`), today, wide);
  if (address(back) !== address(v) || back.from !== from) wrong('10. an address that opens something else', `${at} opens ${address(back)}`);
  if (v.lo >= v.hi || !(mine >= v.lo) || !ticks(v, 4).length || when(rows.y[k]) < 1980) wrong('the scale', `${at}: ${v.lo} to ${v.hi}`);
  /* 9. "Its size" is from half as many people to twice as many, and ten others at least. */
  if (v.g.id === 'wide' || v.g.id === 'size') {
    const far = v.g.idx.filter((i) => i !== me && (v.places[i][2] < v.places[me][2] / 2 || v.places[i][2] > v.places[me][2] * 2));
    if (far.length) wrong('9. its size, and it isn’t', `${at}: ${far.length} of ${v.g.idx.length}, such as ${v.places[far[0]][1]} with ${v.places[far[0]][2]} beside ${v.places[me][2]}`);
    if (!m.few && v.g.idx.length < 11) wrong('9. fewer than ten of its size', `${at}: ${v.g.idx.length - 1}`);
  }
  if (wide && v.g.id !== 'wide') wrong('9. a button that leads nowhere', at);
  /* 8. When the number belongs to somebody else, the sentence and the picture say to whom. */
  const other = (wide ? v.places[me][0].slice(3) : v.places[me][0]) !== who.id.slice(3);
  if (other && !(v.whose && v.label === v.whose && text.toLowerCase().includes(v.whose.toLowerCase()) && v.whose.toLowerCase() !== who.name.toLowerCase())) wrong('8. somebody else’s number under this name', `${at}: ${text}`);
  /* 6. There is no middle between a number and a limit. */
  if (m.id === 'bill') { const all = v.g.idx.map((i) => x(i)).filter((q) => q !== null).sort((p, q) => p - q), pair = [all[(all.length - 1) >> 1], all[all.length >> 1]], mid = middle(v, k); if (mid !== null && (pair[0] >= MOST) !== (pair[1] >= MOST)) wrong('6. a middle that nobody counted', `${at}: ${mid} between ${pair}`); }
  /* 3. A rate has its day. */
  if (m.id === 'sales') {
    const from_ = (y) => `${y.slice(0, 4)}-${String(Number(y.slice(6)) * 3 - 2).padStart(2, '0')}-01`, now = rows.y.findLastIndex((y, q) => x(me, q) !== null && from_(y) <= today), coming = from_(rows.y[k]) > today;
    if (coming ? !/^(?:On|From) [A-Z]\w+ 1, /.test(text) : k === now && mode === 'line' && !text.startsWith(`The sales tax in ${v.name} is ${m.f(mine)}`)) wrong('3. a rate without its day', `${at}: ${text}`);
    if (now >= 0 && mode === 'line' && /^The sales tax in .+ is /.test(text) && Number(n_.replace('%', '')) !== x(me, now)) wrong('3. a rate that isn’t today’s', `${at}: ${text}`);
    return;
  }
  const part = / (more|less) than in (\d) of 10 /.exec(text), r_ = part && mode === 'line' && rank(v);
  if (r_ && (part[1] === 'more' ? r_.less : r_.more) * 10 < Number(part[2]) * r_.n) wrong('more than was counted', `${at}: ${text}`);
  if (mode === 'line' || k === from) { if (m.money && n_ !== paid(mine)) wrong('4. another amount than people paid', `${at}: ${text} (${mine})`); return; }
  /* The same dollars for both years. */
  const worth = (q) => (m.money ? rows.worth[q] / rows.worth[k] : 1), real = (i, q) => x(i, q) * worth(q), before = real(me, from), top = Math.max(before, mine), off = m.near ? 3 : 0.15 * top;
  /* 1. What stayed or hardly changed did so in every year between, too. */
  if (/stayed at|hardly/.test(text) && !rows.m) { const gone = v.ks.filter((q) => q > from && q < k && (m.few ? x(me, q) !== mine : Math.min(Math.abs(real(me, q) - mine), Math.abs(real(me, q) - before)) > off) && m.f(x(me, q)) !== m.f(mine)); if (gone.length) wrong('1. it stayed, and between it didn’t', `${at}: ${text} (${v.ks.map((q) => x(me, q)).join(' ')})`); }
  /* 2. Everybody who has both years is counted, those with the same change, too. 7. And only who had enough at the beginning. */
  const words = `${text} ${below}`, many = /(?:all ([\d,]+) other|(\d) of 10) \S/.source;
  const up = new RegExp(`(?:, more|it rose more|it fell less|a smaller drop) than in ${many}`).exec(words) ?? new RegExp(`\\bIn ${many}.*? it rose less, or fell\\.`).exec(words), down = new RegExp(`(?:, less|it rose less|it fell more|a bigger drop) than in ${many}`).exec(words) ?? new RegExp(`\\bIn ${many}.*? it rose more\\.`).exec(words), told = up ?? down;
  if (!told && /\ball [\d,]+ other |\d of 10 (?!have this number)/.test(words)) wrong('2. a way to count that isn’t checked', `${at}: ${words}`);
  if (told) {
    const change = (i) => (m.how === 'to' ? x(i) - x(i, from) : x(i) / (x(i, from) * worth(from)) - 1), mine_ = change(me);
    let others = 0, beaten = 0; for (const i of v.g.idx) if (i !== me && x(i) !== null && x(i, from) !== null && (m.how === 'to' || x(i, from) > 0) && (!m.rate || (rows.c[i][from] ?? 0) >= 20)) { others++; const d = change(i); if (up ? d < mine_ : d > mine_) beaten++; }
    if (told[1] ? n(told[1]) !== others || beaten !== others : beaten * 10 < Number(told[2]) * others) wrong('2. more than was counted', `${at}: ${words} (${beaten} of ${others})`);
    if (m.rate && rows.c[me][from] < 20) wrong('7. a place in the line for a few people', `${at}: ${words}`);
    if (m.crime) wrong('7. crimes in a line of changes', `${at}: ${words}`);
  }
  if (m.crime && /%|hardly|times as/.test(text) && !((m.few ? then : rows.c[me][from]) >= 100)) wrong('7. a percentage of a few crimes', `${at}: ${text} (${m.few ? then : rows.c[me][from]} at first)`);
  /* 5. A survey says more or less only beyond its margins, and "hardly" only when they are small. */
  if (rows.m) { const wide_ = Math.hypot(rows.m[me][from] * worth(from), rows.m[me][k]), apart = Math.abs(mine - before); if (/hardly/.test(text) && (wide_ > 0.1 * mine || apart > wide_)) wrong('5. hardly a change, and nobody knows', `${at}: ${text} (off by ${Math.round(wide_)})`); if (/% (?:more|less)|times as/.test(text) && apart <= wide_) wrong('5. a change that the survey can’t tell', `${at}: ${text} (${Math.round(apart)}, off by ${Math.round(wide_)})`); }
  /* 4. An amount through the years is said in the dollars of both years, because those stood on people's bills, and what became of it only together with inflation. */
  if (m.money) {
    const both = [from, k].map((q) => paid(x(me, q)));
    if (!both.every((p) => text.includes(p))) wrong('4. an amount without the dollars of both years', `${at}: ${text} (${both.join(', ')})`);
    for (const s of words.split(/(?<=\.) /)) if (/%|\bless\b(?! than)|\bfell\b|\bfallen\b|\bdrop\b|hardly/.test(s) && !/After inflation/.test(s) && !/rose less, or fell/.test(s)) wrong('4. less, and not after inflation', `${at}: ${s}`);
  }
}
if (process.env.ALONE) for (const [m, list] of alone) console.log(`only /ask has ${m}: ${list.length}, such as ${list.slice(0, 5).join(', ')}`);
if (process.send) process.send({ bad: [...bad], compared, said, pages, files: files.length, heaviest, longest, met: [...met] }, () => process.exit(0));
else await finish([...bad], { compared, said, pages, files: files.length, heaviest, longest, met });
