/* A county that runs only a few schools itself never speaks for all the schools in it. Harris County, Texas has 299 students of its own among five million
   people. Counts the students and the people of every county itself, takes those with fewer than 3 students for 100 people, and asks each of them everything
   about schools: at every address, for a year, beside others, in a pair, in the lists of its state, and as an agent does with find_data and compare. Whatever has a number of the county's own schools has to say
   first that it is about the few that the county runs. Then it asks the counties that do run their schools the same, and none of them may say it.
   Needs build/*.db and the packages in mcp/.      npm run check:few */
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spoken } from '../../mcp/src/systems.ts';
import { at, comparing, find, ready } from './answers.mjs';

if (!ready) { console.error('No packages in mcp/. Run npm ci there first.'); process.exit(1); }
const started = performance.now(), db = new DatabaseSync(join(import.meta.dirname, '../../build/us.db'), { readOnly: true });
const rows = db.prepare(`SELECT p.id, p.name, p.state, p.population people, c.category, o.value, d.period FROM observations o JOIN places p ON p.pk = o.place JOIN categories c ON c.pk = o.category JOIN periods d ON d.pk = o.period
  WHERE p.kind = 'county' AND p.active = 1 AND p.population > 0 AND o.measure = (SELECT pk FROM measures WHERE id = 'us/services-schools/students') ORDER BY d.period`).all();
/* Each system of a county with its newest count. */
const counties = [...Map.groupBy(rows, (r) => r.id).values()].map((list) => ({ ...list[0], systems: list.map((r) => r.category).filter(Boolean), students: [...new Map(list.map((r) => [r.category, r.value])).values()].reduce((a, b) => a + b, 0) }));
const few = counties.filter((c) => c.students / c.people < 0.03), all = counties.filter((c) => c.students / c.people >= 0.03);
const TOPICS = ['students', 'schools', 'teachers', 'class-size', 'per-student', 'school-money', 'math', 'reading', 'graduation'], ASPECTS = ['', '-over-time', '-compared'], partner = '/md/st-marys-county';
const SCHOOLS = /\b(?:schools?|students?|teachers?)\b/i, bad = [], plain = (s = '') => s.replaceAll('**', '');
let answers = 0, words = 0;

const says = (name) => `the few schools that ${name} runs itself`;
for (const { id, name, systems } of few) {
  /* A system can have a name of its own, such as Atlantic County Vocational Schools. */
  const named = (q) => /\bruns? itself\b/.test(q) || systems.some((s) => q.includes(spoken(s)));
  const first = `This is only about ${says(name)}. School districts run most of the others.`;
  for (const topic of TOPICS) for (const aspect of ASPECTS) {
    const path = `/${id}/ask/${topic}${aspect}`, a = await at(path);
    if (!a || a === 'busy') continue;
    if (a.kind === 'answer') { answers++; if (/\bitself(?!\?| (?:spend|spending|gaining)\b)/.test(a.question)) bad.push(`${path} asks "${a.question}"`); if (!a.instead?.startsWith(first)) bad.push(`${path} says "${a.question} ${plain(a.say)}" and not whose schools they are`); }
    /* What stands beside an answer, or beside "We don't have it". */
    for (const x of [a.near, ...(a.more ?? [])]) if (x?.say && SCHOOLS.test(x.question) && x.link?.startsWith(`/${id}/`) && !named(`${x.instead ?? ''} ${x.question}`)) bad.push(`${path} offers "${x.question} ${plain(x.say)}"`);
  }
  const pair = await at(`/${id}/ask/per-student${partner}`);
  if (pair && /\d/.test(plain(pair.say))) bad.push(`/${id}/ask/per-student${partner} says "${plain(pair.say)}"`);
  const state = db.prepare('SELECT name FROM places WHERE id = ?').get(id.split('/')[0]).name, there = `${name}, ${state}`;
  for (const q of [`how many students go to school in ${there}`, `how many teachers are there in ${there}`, `spending per student in ${there}`, `are the schools in ${there} losing students`, `how many schools are there in ${there}`]) {
    const f = await find(q), text = `${f.summary ?? ''}`;
    words++;
    if (f.meaning?.place === id && SCHOOLS.test(f.question ?? '') && !text.startsWith(first)) bad.push(`find_data "${q}": ${text.slice(0, 160)}`);
    if (f.meaning?.place === id && SCHOOLS.test(f.question ?? '') && !f.meaning.covers?.startsWith('only the few schools')) bad.push(`find_data "${q}" covers ${f.meaning.covers}`);
  }
  const c = await comparing({ place: there, question: 'spending for each student' }), text = `${c.summary ?? ''}`;
  words++;
  if (/student/i.test(text) && /\$\d/.test(text) && !text.includes(says(name))) bad.push(`compare "${there}": ${text.slice(0, 200)}`);
}
/* No list of school districts has one of them, at its address or for an agent. */
const ids = new Set(few.map((c) => c.id));
let lists = 0;
for (const state of new Set(few.map((c) => c.state))) for (const topic of ['students', 'class-size', 'per-student', 'school-money']) for (const order of ['most', 'least']) for (const kind of ['districts', 'counties']) {
  const path = `/${state}/ask/${topic}/${order}-${kind}`, a = await at(path);
  if (a?.kind !== 'answer') continue;
  lists++;
  for (const r of a.draw?.rows ?? []) if (ids.has(r.id)) bad.push(`${path} has ${r.name} with ${r.says}`);
}
/* The counties that run their schools: a third of them, and none may be taken for one of the others. */
let others = 0;
for (const [i, { id }] of all.entries()) if (i % 3 === 0) { const a = await at(`/${id}/ask/students`); if (a?.kind !== 'answer') continue; others++; if (/runs itself/.test(`${a.instead} ${a.question}`)) bad.push(`/${id}/ask/students says that it runs only a few`); }

for (const b of bad.slice(0, 15)) console.error(b);
console.log(`${few.length} counties run only a few schools themselves: ${answers} answers and ${words} questions of an agent, ${lists} lists, and ${others} counties that run them all, in ${Math.round((performance.now() - started) / 1000)} seconds. ${bad.length ? `${bad.length} wrong.` : 'None speaks for schools that aren’t its own.'}`);
if (few.length < 50 || answers < 500 || lists < 20) { console.error('That is too few to say anything.'); process.exit(1); }
process.exit(bad.length ? 1 : 0);
