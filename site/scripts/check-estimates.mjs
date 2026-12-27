/* A number that the Census Bureau estimated itself, by more than half, is told as its own estimate and with "about", and stands beside nobody. The mark in the file
   says which: `estimated`, in docs/format.md. Here every place that has such a number is asked about its money, its schools and its workers, now and through the
   years, and the lines of its page are read. Then the lists and rankings of every state are looked through for anybody who has one, and exact numbers are asked for
   as a program does.
   Needs build/*.db, the packages in mcp/ and .astro/homes from homes.mjs.   npm run check:estimates      ONLY=ny,ak      SHOW=20 */
import { fork } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { homeFile, homeIn } from '../src/country/home.ts';
import { databases } from './answers.mjs';

const root = join(import.meta.dirname, '../..'), us = new DatabaseSync(join(resolve(process.env.HOMES_BUILD ?? join(root, 'build')), 'us.db'), { readOnly: true }), started = performance.now(), bad = new Map(), seen = { places: 0, answers: 0, estimates: 0, lines: 0, listed: 0, ranked: 0, exact: 0 };
const wrong = (what, line) => (bad.get(what) ?? bad.set(what, []).get(what)).push(line);
const FAMILIES = "(m.id LIKE 'us/spending-governments/%' OR m.id LIKE 'us/spending-schools/%' OR m.id LIKE 'us/services-government-jobs/%') AND m.id NOT LIKE '%/estimated_share'";
/* Three at once, the largest states first. */
if (!process.send) {
  const states = us.prepare("SELECT state, count(*) n FROM places WHERE active = 1 AND kind IN ('school', 'city', 'town', 'county') GROUP BY 1 ORDER BY n DESC").all().map((r) => r.state).filter((s) => !process.env.ONLY || process.env.ONLY.split(',').includes(s)), left = [...states], found = [];
  await Promise.all(Array.from({ length: Math.min(3, left.length) }, async () => { for (let next; (next = left.shift());) found.push(await new Promise((done, fail) => { let got; const c = fork(import.meta.filename, [], { env: { ...process.env, STATE: next } }); c.on('message', (m) => { got = m; }); c.once('exit', () => (got ? done(got) : fail(new Error(`${next} stopped`)))); })); }));
  for (const f of found) { for (const k of Object.keys(seen)) seen[k] += f.seen[k]; for (const [what, list] of f.bad) for (const line of list) wrong(what, line); }
  for (const [what, list] of bad) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const line of list.slice(0, Number(process.env.SHOW ?? 5))) console.error(`   ${line}`); }
  const n = (k) => seen[k].toLocaleString('en-US'), total = [...bad.values()].reduce((a, x) => a + x.length, 0);
  console.log(`${n('places')} places have a number that the Census Bureau mostly estimated. ${n('answers')} answers and ${n('lines')} lines of their pages were read in ${Math.round((performance.now() - started) / 1000)} seconds, and ${n('estimates')} say so. ${n('listed')} places in lists, ${n('ranked')} in rankings and ${n('exact')} exact numbers were looked at. ${total ? `${total.toLocaleString('en-US')} are wrong.` : 'None is wrong.'}`);
  if (!seen.places || !seen.listed) { console.error('That is too little to say anything.'); process.exit(1); }
  process.exit(total ? 1 : 0);
}

const state = process.env.STATE, env = await databases(), { open } = await import('../../mcp/src/book.ts'), { askOf, tell } = await import('../../mcp/src/straight.ts'), { topics } = await import('../../mcp/src/asks.ts'), { which } = await import('../../mcp/src/compare.ts'), { subjects } = await import('../../mcp/src/subjects.ts'), { rank } = await import('../../mcp/src/rank.ts'), { figure } = await import('../../mcp/src/national.ts');
const homes = join(root, 'site/.astro/homes'), files = new Map(), lines = (id) => { const f = join(homes, homeFile(id).replace('/homes/', '')); if (!files.has(f)) files.set(f, existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : undefined); return files.get(f) && homeIn(files.get(f), id); };
/** place -> "measure|category|period" -> value, of every number with the mark. */
const marks = new Map();
for (const r of us.prepare(`SELECT p.id, m.id AS measure, f.category, f.period, f.value FROM figures f JOIN places p ON p.pk = f.place JOIN measures m ON m.pk = f.measure WHERE p.state = ? AND p.active = 1 AND f.status = 'estimated' AND ${FAMILIES}`).iterate(state)) (marks.get(r.id) ?? marks.set(r.id, new Map()).get(r.id)).set(`${r.measure}|${r.category}|${r.period}`, r.value);
const kinds = new Map(us.prepare("SELECT id, kind FROM places WHERE state = ? AND active = 1 AND kind IN ('school', 'city', 'town', 'county')").all(state).map((r) => [r.id, r.kind]));
/** Whose estimate it is comes before the number, and the number has "about" or no digits at all. */
const OWN = /Census Bureau’s own estimate/, honest = (t) => t.soft || t.lacks || t.unfair;
const shown = (v) => [v.toLocaleString('en-US', { maximumFractionDigits: 0 }), v >= 1e6 && `${(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 1 })} million`].filter((s) => s && s.replace(/\D/g, '').replace(/0+$/, '').length > 2);
for (const [id, mine] of marks) {
  if (!kinds.has(id)) continue;
  seen.places++;
  const plain = await open(env, id), systems = plain && [...plain.rows.figures.keys()].some((k) => /^services-schools\/students\|./.test(k)) ? await open(env, id, '*') : undefined, h = lines(id);
  if (!plain) continue;
  for (const topic of topics) {
    if (!['spending', 'services', 'taxes', 'audits', 'budget'].includes(topic.record)) continue;
    const b = topic.up === 'schools' ? systems ?? plain : plain;
    for (const aspect of ['level', 'change']) {
      if (aspect === 'change' && !topic.over) continue;
      const t = tell(b, topic, aspect), at = `${id}/ask/${topic.id}${aspect === 'change' ? '-over-time' : ''}`;
      if (!t) continue;
      seen.answers++;
      /* "Next comes" is true only of what is larger than every part that is an estimate, and so is a bar in the picture. */
      if (topic.id === 'biggest' && t.is?.period) {
        const guess = Math.max(0, ...[...mine].flatMap(([key, v]) => (key.startsWith('us/spending-governments/spending|') && key.split('|')[1] && key.endsWith(`|${t.is.period}`) ? [v] : []))), size = (s) => Number(s[1].replaceAll(',', '')) * ({ thousand: 1e3, million: 1e6, billion: 1e9 }[s[2]] ?? 1);
        const said = [...(/(?:Next|Then) come.*/.exec(t.line ?? '')?.[0] ?? '').matchAll(/\$([\d,.]*\d)(?: (thousand|million|billion))?/g)].map(size), bars = (t.draw?.rows ?? []).map((r) => r.value);
        if ([...said, ...bars].some((x) => x < guess * 0.93)) wrong('what comes next, and a larger part is an estimate', `${at}: ${t.say} ${t.line} (${Math.round(guess)})`);
      }
      const { measure_id, category, period } = t.is ?? {}, value = mine.get(`${measure_id?.startsWith('us/') ? measure_id : `us/${measure_id}`}|${category}|${period}`), text = [t.word, t.say, t.line, t.cannot].filter(Boolean).join(' ');
      /* A pay of 2017 helps nobody when the newest number is one of 2025. */
      if (/^(?:us\/)?services-government-jobs\//.test(measure_id ?? '') && value === undefined) { /* Why no pay is shown is true of any year. */ const newest = /don’t show the pay/.test(text) ? undefined : (b.rows.figures.get(`${measure_id.replace(/^us\//, '')}|${category}`) ?? []).at(-1)?.period; if (newest && Number(newest.slice(0, 4)) - Number(period.slice(0, 4)) > 3) wrong('a number of long ago, and there is a newer one', `${at}: ${text}`); }
      /* A number that was reported can stand beside one that wasn't: a payroll, and how many jobs it is for. */
      if (value === undefined) {
        const [, jobs] = /\bfor ([\d,]+) jobs?\b/.exec(text) ?? [], guessed = mine.get(`us/services-government-jobs/employees|${category}|${period}`);
        if (guessed !== undefined && /payroll$/.test(measure_id ?? '')) { seen.estimates++; if (jobs) wrong('a payroll with a count of jobs that nobody counted', `${at}: ${text}`); if (guessed < 5) wrong('a payroll that could be one person’s', `${at}: ${text}`); }
        if (/ the debt at the end of that year, /.test(text) && mine.has(`us/spending-governments/debt||${period}`)) { seen.estimates++; if (!/estimated/.test(text)) wrong('an interest held against an estimated debt', `${at}: ${text}`); }
        continue;
      }
      seen.estimates++;
      if (!honest(t)) wrong('an estimate told as if somebody had counted it', `${at}: ${text}`);
      else if (!/estimate/i.test(text)) wrong('an estimate, and not a word about it', `${at}: ${text}`);
      if (t.is.value !== undefined && !t.unfair) wrong('an estimate handed out as a value', `${at}: ${t.is.value}`);
      for (const s of shown(value)) if (new RegExp(`(?<![\\d,.])${s.replace('.', '\\.')}(?![\\d,]|\\.\\d)`).test(text)) wrong('an estimate with all its digits', `${at}: ${text}`);
    }
    /* Its line on the page of the town. */
    const line = h?.a.find((l) => l[0] === topic.id), told = line && tell(b, topic, 'level');
    /* A state's own count can stand there instead. */
    if (line) { seen.lines++; if (told?.soft && /Census/.test(line[3]) && (!OWN.test(line[1]) || line[4])) wrong('a line of the page that doesn’t say so, or holds it against the state', `${id} ${line.join(' | ')}`); }
  }
}
/* Nobody with an estimate stands in a list. */
const LISTS = [['per-student', 'school', 'us/spending-schools/current||2023-24'], ['state-share', 'school', 'us/spending-schools/state||2023-24'], ['state-share', 'school', 'us/spending-schools/local||2023-24'], ...['city', 'town', 'county'].map((k) => ['staff', k, 'us/services-government-jobs/fte||2022-03'])];
for (const [name, kind, key] of LISTS) {
  const got = await which(env, subjects.find((s) => s.id === name), { kind, state, order: 'most', limit: 5000 }).catch(() => undefined);
  for (const p of got?.places ?? []) { seen.listed++; if (marks.get(p.id)?.has(key)) wrong('an estimate in a list', `${state} ${name} ${kind}: ${p.id}`); }
}
const always = { limit: async () => ({ success: true }) };
for (const [measure_id, category, period, of] of [['us/spending-schools/current', '', '2023-24', ['school']], ['us/services-government-jobs/full_time', '', '2025-03', ['city', 'town', 'county']], ['us/services-government-jobs/employees', 'Police', '2022-03', ['city', 'town', 'county']], ['us/spending-schools/debt', '', '2023-24', ['school']]]) for (const kind of of) {
  const got = await rank(env.DB_us, { measure_id, category, period, kind, state, order: 'top', limit: 50 }, always, 'check').catch(() => undefined);
  for (const r of got?.rows ?? got?.results ?? got?.ranked ?? []) { seen.ranked++; if (marks.get(r.government_id)?.has(`${measure_id}|${category}|${got.period}`)) wrong('an estimate in a ranking', `${state} ${measure_id} ${kind} ${got.period}: ${r.government_id}`); }
}
/* The tool that sets places beside each other for a program leaves out who has an estimate, and says so. Every twentieth of them stands beside a place that reported. */
const { answerFor, one: placeOf } = await import('../../mcp/src/compare.ts');
for (const [question, key] of [['spending per student', 'us/spending-schools/current||2023-24'], ['staff', 'us/services-government-jobs/fte||2022-03']]) {
  const guessed = [...marks].filter(([id, m]) => kinds.has(id) && m.has(key)).map(([id]) => id), [measure, , period] = key.split('|'), real = us.prepare("SELECT p.id, p.kind FROM figures f JOIN places p ON p.pk = f.place WHERE p.state = ? AND p.active = 1 AND f.measure = (SELECT pk FROM measures WHERE id = ?) AND f.category = '' AND f.period = ? AND f.status = 'final' AND f.value > 0").all(state, measure, period);
  for (const [i, id] of guessed.entries()) {
    const other = i % 20 ? undefined : real.find((r) => r.kind === kinds.get(id));
    if (!other) continue;
    const got = await answerFor(env, await Promise.all([other.id, id].map((x) => placeOf(env.DB_us, x))), question), c = got.compared?.find((x) => `${x.source.measure_id}||${x.source.period}` === key);
    seen.exact++;
    if (c?.places.some((p) => p.id === id)) wrong('an estimate beside a number that somebody reported', `${id} and ${other.id}: ${c.say}`);
    else if (!c && !got.cannot.some((x) => /Census Bureau (?:estimated|filled in)|runs only a few schools itself/.test(x.why))) wrong('a comparison without an estimate, and not a word about it', `${id} and ${other.id}: ${got.summary}`);
  }
}
/* A program gets two digits, and whose they are. */
const all = [...marks].flatMap(([id, m]) => [...m].map(([key, value]) => ({ id, key, value }))), step = Math.max(1, Math.floor(all.length / 30));
for (const [i, { id, key }] of all.entries()) {
  if (i % step) continue;
  const [measure_id, category, period] = key.split('|'), got = await figure(env, { government_id: id, measure_id, category, period }).catch((e) => ({ error: e.message }));
  if (got.error) continue;
  seen.exact++;
  if (got.value !== undefined || got.about === undefined || !/estimate/.test(got.warning ?? '')) wrong('an exact number that is an estimate, and doesn’t say so', `${id} ${key}: ${JSON.stringify(got).slice(0, 200)}`);
}
process.send({ bad: [...bad], seen }, () => process.exit(0));
