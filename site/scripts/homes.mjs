/* Works out every short answer about every place before the site is built, with the code that writes /answer, and writes one file for
   each group of places: .astro/homes/<state>/<nn>.json, in the same sixty-four groups as /cards. The pages of towns are drawn from them, so
   opening one asks the database nothing. Needs ../build. It does nothing when neither the numbers nor the code changed.
   node scripts/homes.mjs [folder]      ONLY=wa,mo node scripts/homes.mjs   only these states */
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { csv } from '../src/country/sources.ts';
import { picked } from '../src/country/home.ts';
import { catalogue } from './answers.mjs';
import { corrected } from '../../mcp/src/corrected.ts';
import { reworded } from '../../mcp/src/reworded.ts';

const here = import.meta.dirname, root = resolve(here, '../..'), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), out = resolve(process.argv[2] ?? join(here, '../.astro/homes')), only = process.env.ONLY?.split(',');
const KINDS = "('city','town','county','school','tribe')", WET = 0.15;
const file = (name) => join(build, `${name}.db`), us = () => new DatabaseSync(file('us'), { readOnly: true });

/** The states that this process is given, one after the other. */
async function* given() { for (;;) { const next = new Promise((done) => process.once('message', done)); process.send('next'); const job = await next; if (!job.state) return; yield job; } }
if (process.send) work(given()).then(() => process.exit(0));
else {
  if (!existsSync(file('us'))) { console.log(`No ${file('us')}, so the pages of towns say what the tables say.`); process.exit(0); }
  const db = us(), picks = loaded(db);
  const sum = createHash('sha256').update(JSON.stringify([...picks]));
  for (const name of readdirSync(build).filter((f) => f.endsWith('.db')).sort()) { const s = statSync(join(build, name)); sum.update(`${name} ${s.size} ${s.mtimeMs}\n`); }
  for (const folder of ['mcp/src', 'site/src/country']) for (const name of readdirSync(join(root, folder)).filter((f) => f.endsWith('.ts')).sort()) sum.update(readFileSync(join(root, folder, name)));
  for (const more of ['site/scripts/homes.mjs', 'registry/evidence/water-areas.tsv', 'registry/evidence/town-schools.tsv', 'registry/town-districts.json']) sum.update(readFileSync(join(root, more)));
  /* Some answers depend on the day: the sales tax is another one on January 1. */
  const mark = sum.update(`${only ?? ''} ${new Date().toISOString().slice(0, 10)}`).digest('hex'), marked = join(out, 'made');
  if (existsSync(marked) && readFileSync(marked, 'utf8') === mark) { console.log('The answers of every place are here already.'); process.exit(0); }
  mkdirSync(out, { recursive: true });
  const from = performance.now(), all = db.prepare(`SELECT CASE WHEN kind = 'tribe' THEN 'tribes' ELSE state END AS state, count(*) n FROM places WHERE active = 1 AND kind IN ${KINDS} GROUP BY 1 ORDER BY n DESC`).all().filter((s) => !only || only.includes(s.state));
  db.close();
  /* Whoever is done takes the next state. One place in California takes as long as ten in Kansas, so they can't be divided by their number. */
  const left = all.map((s) => s.state);
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), all.length) }, () => new Promise((done, fail) => { const child = fork(import.meta.filename, [out], { stdio: 'inherit' }); child.on('message', () => { const state = left.shift(); child.send({ state, picks: Object.fromEntries(picks.get(state) ?? []) }); }); child.once('exit', (code) => (code ? fail(new Error('The answers of some places could not be worked out.')) : done())); })));
  const outside = await compare();
  writeFileSync(marked, mark);
  const files = readdirSync(out, { recursive: true }).filter((f) => f.endsWith('.json')).map((f) => statSync(join(out, f)).size);
  console.log(`Wrote what we can say about ${all.reduce((n, s) => n + s.n, 0).toLocaleString('en-US')} places: ${files.length} files, ${(files.reduce((a, b) => a + b, 0) / 1e6).toFixed(1)} MB, the largest ${(Math.max(...files) / 1e3).toFixed(0)} KB, in ${((performance.now() - from) / 1000).toFixed(0)} seconds. ${outside.toLocaleString('en-US')} numbers are far from those of places like theirs and stand under no building`);
}

/** Holds each number that could stand under a building against the 40 places nearest in size, of the same kind and in the same state. Where a state
    has fewer than 20, the country stands in for it. One that is three times as much or a third, and much further out than most, is marked. It can be
    right, or a slip in the file. Nobody has to find out on the front of a town's page. The list goes to far.tsv, for whoever checks the records. */
async function compare() {
  const { homeIn, signs } = await import('../src/country/home.ts'), db = us(), size = new Map(db.prepare('SELECT id, kind, state, population FROM places WHERE active = 1').all().map((p) => [p.id, p])), all = new Map(), found = [];
  const read = readdirSync(out, { recursive: true }).filter((f) => /^(?:\w\w|tribes)\/\w\w\.json$/.test(f) && (!only || only.includes(f.split('/')[0]))).map((f) => [f, JSON.parse(readFileSync(join(out, f), 'utf8'))]);
  db.close();
  for (const [f, file] of read) for (const id of Object.keys(file.places)) {
    const { kind, state, population: people } = size.get(id);
    for (const [ask, say, , , whole, each] of homeIn(file, id).a) {
      /* Broken rules and late tests are few and far between, so there is no usual number of them. */
      if (!signs.has(ask) || ask === 'water' || !people || (/-rate$/.test(ask) && !whole)) continue;
      const text = ask === 'spending' ? each : /\*\*(.+?)\*\*/.exec(say)?.[1] ?? '', n = Number(/^\$?([\d,]*\.?\d+)(?:%| or more)?$/.exec(text)?.[1].replaceAll(',', '')), share = text.endsWith('%');
      if (!(n > 0)) continue;
      const v = /^(?:staff|police-staff|students|crime|people)$/.test(ask) ? n / people : n, key = `${ask}|${kind}`;
      (all.get(key) ?? all.set(key, []).get(key)).push({ id, f, ask, state, people, v, text, share });
    }
  }
  for (const [key, list] of all) {
    if (key.startsWith('people|')) continue;
    const inState = Map.groupBy(list, (x) => x.state), middle = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
    for (const group of [...inState.values(), list]) group.sort((a, b) => a.people - b.people);
    for (const [, mine] of inState) for (const [i, x] of mine.entries()) {
      const from_ = mine.length >= 20 ? mine : list, at = from_ === mine ? i : from_.indexOf(x), start = Math.max(0, Math.min(at - 20, from_.length - 41)), like = from_.slice(start, start + 41).filter((y) => y !== x);
      if (like.length < 12) continue;
      const scale = (y) => (x.share ? y.v : Math.log(y.v)), m = middle(like.map(scale)), off = Math.abs(scale(x) - m), spread = 1.4826 * middle(like.map((y) => Math.abs(scale(y) - m)));
      if (off > Math.max(x.share ? 25 : Math.log(3), 5 * spread)) found.push({ ...x, usual: x.share ? `${m.toFixed(0)}%` : (Math.exp(scale(x) - m)).toFixed(2) });
    }
  }
  /* A line can name only a district or a county that has a line, or its page would be drawn from the tables for ever. */
  const there = new Set(read.flatMap(([, file]) => Object.keys(file.places))), lost = read.flatMap(([, file]) => Object.entries(file.places).filter(([id, p]) => !homeIn(file, id) || [p.s, p.c].some((x) => x && !there.has(x)))).map(([id]) => id);
  if (lost.length) throw new Error(`${lost.length} lines can't be read again, such as ${lost.slice(0, 5).join(', ')}.`);
  const far = Map.groupBy(found, (x) => x.id), changed = new Set(found.map((x) => x.f));
  for (const [f, file] of read) if (changed.has(f)) { for (const id of Object.keys(file.places)) if (far.has(id)) file.places[id].far = far.get(id).map((x) => x.ask); writeFileSync(join(out, f), JSON.stringify(file)); }
  writeFileSync(join(out, 'far.tsv'), `place\tasks\tsays\ttimes the usual, or the usual share\n${found.map((x) => [x.id, x.ask, x.text, x.usual].join('\t')).join('\n')}\n`);
  return found.length;
}

/** A change to a headline alone changes the page, even when all the figures and entries stayed put. */
function loaded(read) {
  // Only local documents that actually loaded can fill a pick. A link or a draft folder never does.
  const picks = new Map(), card = read.prepare("SELECT json FROM cards WHERE id=?");
  for (const { id, place, record } of read.prepare(`SELECT s.id,p.id place,c.record FROM sources s JOIN places p ON p.pk=s.place
      JOIN coverage c ON c.place=p.pk AND c.source=s.pk WHERE c.own='loaded' AND p.kind IN ${KINDS}`).iterate()) {
    const path = join(root, 'places', id, 'source.json');
    if (!existsSync(path)) continue;
    const meta = JSON.parse(readFileSync(path, 'utf8'));
    if (!meta.gap && (meta.adapter || !meta.headline)) continue;
    // A folder may contain both figures and dated entries. Match the winning card
    // line to its entry, with the same vote suffix removed as in engine/build.py.
    const say = JSON.parse(card.get(place).json).squares[record]?.say, entries = join(dirname(path), 'entries.csv');
    const entry = say?.source === id && existsSync(entries) && csv(readFileSync(entries, 'utf8')).some((e) =>
      e.place === place && e.record === record && e.date && e.title.replace(/ \(vote \d+ of \d+ that day\)$/, '') === say.question);
    const lines = picked(record, id, meta, entry ? 'entry' : say?.source === id ? 'total' : undefined);
    if (lines.length) (picks.get(place) ?? picks.set(place, []).get(place)).push(...lines);
  }
  return Map.groupBy(picks, ([id]) => id.split('/')[0]);
}

async function work(states) {
  const [{ homeOf }, { FORMAT, homeFile }, { called }, { indexNames }] = await Promise.all([import('../../mcp/src/homes.ts'), import('../src/country/home.ts'), import('../src/country/words.ts'), import('../../mcp/scripts/names.mjs')]);
  /* The database that answers has three tables more than the build: names, areas and schools. The same program makes them. */
  process.chdir(join(root, 'mcp'));
  const main = new DatabaseSync(':memory:'), read = us();
  indexNames(main, read.prepare('SELECT id,name,kind,population FROM places ORDER BY id').iterate().map(Object.values));
  main.exec(`ATTACH '${file('us').replaceAll("'", "''")}' AS us`);
  const env = { ...reworded({ DB_us: adapt(main) }), lost: async () => new Set(), ASSETS: { fetch: async (url) => { const { pathname } = new URL(url.url ?? url), path = [join(build, 'site', pathname), join(build, pathname)].find((f) => existsSync(f)); return path ? new Response(readFileSync(path)) : new Response('', { status: 404 }); } } };
  const water = new Map(readFileSync(join(root, 'registry/evidence/water-areas.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t')).map(([geoid, share]) => [geoid, Number(share)]).filter(([, share]) => share >= WET));
  const keeps = new Map(read.prepare(`SELECT id, json FROM cards WHERE json LIKE '%"elsewhere": "__/%' OR json LIKE '%"elsewhere":"__/%'`).all().map(({ id, json }) => [id, [...new Set(Object.values(JSON.parse(json).squares).flatMap((s) => s.elsewhere || []))]])), nameOf = read.prepare('SELECT name FROM places WHERE id = ?'), webOf = read.prepare("SELECT json ->> 'website' AS website FROM cards WHERE id = ? AND json ->> 'website_unsure' IS NULL");
  for await (const { state, picks } of states) {
    if (existsSync(file(state))) Object.assign(env, corrected({ [`DB_${state}`]: adapt(new DatabaseSync(file(state), { readOnly: true })) }, 'built'));
    const groups = new Map();
    for (const { id, geoid, kind } of read.prepare(`SELECT id, geoid, kind FROM places WHERE active = 1 AND kind IN ${KINDS} AND id >= ? AND id < ? ORDER BY id`).all(`${state}/`, `${state}0`)) {
      const home = await homeOf(env, id);
      if (!home) continue;
      if (picks[id]) home.picks = picks[id];
      const wet = kind === 'city' || kind === 'town' ? water.get(geoid) : undefined, at = homeFile(id);
      const group = groups.get(at) ?? groups.set(at, { v: FORMAT, by: [], places: {} }).get(at), office = (name) => { const n = group.by.indexOf(name); return n < 0 ? group.by.push(name) - 1 : n; };
      group.places[id] = { ...home, n: home.a.length, none: office(home.none.join(' ')), a: home.a.map(([ask, say, when, by, ...more]) => [ask, say, when, office(by), ...more.slice(0, more.findLastIndex(Boolean) + 1)]), ...(wet && { water: wet }), ...(kind === 'county' && home.a.some(([ask]) => ask === 'students') && { web: webOf.get(id)?.website || undefined }), ...(keeps.has(id) && { run: keeps.get(id).map((by) => ({ id: by, name: called(nameOf.get(by).name) })) }) };
    }
    for (const [at, group] of groups) { once(group); const to = join(out, at.replace('/homes/', '')); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, JSON.stringify(group)); }
    delete env[`DB_${state}`];
  }
}
/** The rules of a state are the same sentence in each of its towns. Each file has a sentence once, and an answer has its place in that list. */
function once(group) {
  const all = Object.values(group.places).flatMap((p) => p.a), many = new Map();
  for (const a of all) for (const i of [1, 2, 6]) if (a[i]?.length > 6) many.set(a[i], (many.get(a[i]) ?? 0) + 1);
  const at = new Map(); for (const [text, n] of many) if (n > 1) at.set(text, group.by.push(text) - 1);
  for (const a of all) for (const i of [1, 2, 6]) if (at.has(a[i])) a[i] = at.get(a[i]);
}
/** What the answers need of D1. */
function adapt(db) {
  const kept = new Map(), ready = catalogue(db), statement = (sql) => kept.get(sql) ?? (ready(sql), kept.set(sql, db.prepare(sql)).get(sql));
  const prepare = (sql, args = []) => { const all = async () => ({ results: statement(sql).all(...args) }); return { bind: (...a) => prepare(sql, a), all, first: async (column) => { const row = (await all()).results[0] ?? null; return column && row ? row[column] : row; } }; };
  return { prepare, batch: (list) => Promise.all(list.map((s) => s.all())) };
}
