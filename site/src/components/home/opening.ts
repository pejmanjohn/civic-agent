/* What the first screen opens on: for each state, real answers about places of at least 20,000 people that would surprise
   somebody there, and that hold up. They are chosen from every year in build/us.db with the rule in sure.ts, the one the Worker uses for its
   word. Only the address goes on the page. The words come from the Worker, so the two can't differ, and
   scripts/check-first.mjs reads every one. */
import { quickParts } from '../../answers.ts';
import type { Answer } from '../../country/answer.ts';
import { civicFirst } from '../../country/civic.ts';
import { rows, states } from '../../country/db.ts';
import { wayOfBoth, wayOfCounts, wayOfPeople, wordFor } from '../../country/sure.ts';
import { called, its, num } from '../../country/words.ts';
import { cutYear } from '../../../../mcp/src/months.ts';
import { answer } from '../../data.ts';

const LEAST = 20_000, DEFICIT = 'why-washington-has-a-deficit';
interface Choice extends Answer { place: NonNullable<Answer['place']>; link: string; subject: string; weight: number; /** More than half of a rise in crime came in one year. That can be a new way of counting. */ jumped?: boolean }

const FBI = { name: 'FBI', url: 'https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads', page: '/us/results-crime' };
const CENSUS = { name: 'Census Bureau', url: 'https://www.census.gov/programs-surveys/popest.html', page: '/us/about-population' };
const SCHOOLS = { name: 'National Center for Education Statistics', url: 'https://nces.ed.gov/ccd/files.asp', page: '/us/services-schools' };

interface Place { pk: number; id: string; name: string; state: string; population: number; kind: string }
type Years = Map<string, number>;
/** Every whole-place number of a measure, by place and period, without those the source or we have doubts about. */
function series(measure: string): Map<number, Years> {
  const out = new Map<number, Years>(), doubt = new Set(rows<{ place: number }>("SELECT DISTINCT n.place FROM notes n JOIN measures m ON m.pk = n.measure WHERE m.id = ? AND n.kind IN ('likely_error', 'partial', 'series_break')", measure).map((r) => r.place));
  for (const r of rows<{ place: number; period: string; value: number }>("SELECT o.place, t.period, o.value FROM observations o JOIN measures m ON m.pk = o.measure JOIN periods t ON t.pk = o.period JOIN categories c ON c.pk = o.category WHERE m.id = ? AND c.category = '' AND o.value IS NOT NULL ORDER BY t.period", measure)) if (!doubt.has(r.place)) (out.get(r.place) ?? out.set(r.place, new Map()).get(r.place)!).set(r.period, r.value);
  return out;
}
const percent = (a: number, b: number) => Math.round(100 * Math.abs(b / a - 1)), more = (a: number, b: number) => (b > a ? 'more' : 'fewer');
const tenth = (v: number) => (v < 10 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v)));

let every: Choice[] | undefined;
function choices(): Choice[] {
  if (every) return every;
  const names = new Map(states().map((s) => [s.id, s.name])), out: Choice[] = [];
  const places = rows<Place>("SELECT pk, id, name, state, population, kind FROM places WHERE active = 1 AND population >= ? AND (kind IN ('city', 'town', 'county') OR id = 'dc')", LEAST).map((p) => ({ ...p, name: p.id === 'dc' ? 'Washington, D.C.' : called(p.name) }));
  const violent = series('us/results-crime/police_violent'), theft = series('us/results-crime/police_property'), people = series('us/about-population/population'), students = series('us/services-schools/students');
  const put = (p: Place, subject: string, odd: number, a: Pick<Answer, 'question' | 'word' | 'say' | 'line' | 'as_of' | 'source'>, jumped = false) => out.push({ kind: 'answer', instead: p.id === 'dc' ? 'For example' : `For example, in ${names.get(p.state)}`, ...a, more: [], place: { id: p.id, name: p.name, state: names.get(p.state)!, link: `/${p.id}` }, link: `/${p.id}/ask/${subject}`, subject, jumped, /* A city that most of the state knows counts for more than a suburb with a larger number. */ weight: odd * (Math.log10(p.population) - 4.1) });

  /* The country's own count, so a city's stands beside it. */
  const us = rows<{ period: string; value: number }>("SELECT t.period, o.value FROM observations o JOIN places p ON p.pk = o.place JOIN measures m ON m.pk = o.measure JOIN periods t ON t.pk = o.period JOIN categories c ON c.pk = o.category WHERE p.id = 'us' AND m.id = 'us/results-crime/estimated_violent' AND c.category = '' ORDER BY t.period").filter((r) => r.period >= '2022');
  const [usFirst, usLast] = [us[0], us.at(-1)!];
  for (const p of places.filter((x) => x.kind !== 'county')) {
    const v = violent.get(p.pk), t = theft.get(p.pk), n = people.get(p.pk), SPAN = ['2022', '2023', '2024', '2025'];
    /* A year that the FBI's file has only in part is no end of a change. */
    if (v && t && SPAN.every((y) => v.has(y) && t.has(y) && !cutYear(p.id, 'results-crime/police_violent', y, v.get(y)))) {
      const vs = SPAN.map((y) => v.get(y)!), ts = SPAN.map((y) => t.get(y)!), a = vs[0], b = vs[3], way = wayOfBoth(wayOfCounts(vs), wayOfCounts(ts)), grew = n?.get('2022') && n.get('2025') ? n.get('2025')! / n.get('2022')! : 1;
      /* A drop or a jump of more than a third in one year, or of half in all, can come from how crimes are counted. It is
         still true for each person. */
      const steady = vs.slice(1).every((y, i) => Math.abs(y / vs[i] - 1) <= 0.34) && Math.abs(b / a - 1) <= 0.5, moved = (way === 'up') === (b > a), each = Math.abs(b / grew / a - 1) >= 0.1;
      /* Out of all the cities somebody could open on, this one is there to be believed, so it needs more than the word does. */
      const plenty = Math.abs(b - a) / Math.sqrt(a + b) >= 5;
      if ((way === 'up' || way === 'down') && plenty && steady && moved && each) put(p, 'crime', percent(a, b) / 20, { question: `Is crime going up in ${p.name}?`, word: wordFor(way, 'up', vs.length), say: `Police counted **${percent(a, b)}%** ${more(a, b)} violent crimes in 2025 than in 2022.`, line: `${num(a)} then, ${num(b)} now. In the whole country they fell ${percent(usFirst.value, usLast.value)}%.`, as_of: '2025', source: FBI }, way === 'up' && Math.max(...vs.slice(1).map((y, i) => y - vs[i])) > (b - a) / 2);
    }
    if (n) {
      const ys = [...n].filter(([y]) => y >= '2020').map(([, x]) => x), a = ys[0], b = ys.at(-1)!, way = wayOfPeople(ys), much = 100 * Math.abs(b / a - 1);
      /* Amherst and Mansfield "grew" by half in one year, when the students of their universities were counted there again.
         So the change has to come year by year. More than a quarter is often land that a city took in. */
      const steady = ys.slice(1).every((y, i) => Math.abs(y - ys[i]) <= Math.abs(b - a) * 0.4);
      if (ys.length >= 6 && (way === 'up' || way === 'down') && steady && much >= 4 && much <= 25) put(p, 'people-over-time', much / 14, { question: `Is ${p.name} growing?`, word: wordFor(way, 'up', ys.length), say: `It has **${tenth(much)}%** ${more(a, b)} people than in 2020.`, line: `${num(a)} then, ${num(b)} now.`, as_of: 'July 2025', source: CENSUS });
    }
  }
  /* A place's schools are its own, or the one district named after it that is the right size for it. */
  const districts = rows<{ pk: number; name: string; state: string }>("SELECT pk, name, state FROM places WHERE kind = 'school' AND active = 1");
  for (const p of places) {
    const own = districts.filter((d) => d.state === p.state && d.name.startsWith(`${p.name} `) && /^(?:City|Public|Municipal|Independent|Unified|Community|Metropolitan|Area|School|Consolidated)\b/.test(d.name.slice(p.name.length + 1))), s = students.get(p.pk) ?? (own.length === 1 ? students.get(own[0].pk) : undefined);
    if (!s || s.size < 3) continue;
    const list = [...s], ys = list.map(([, x]) => x), a = ys[0], b = ys.at(-1)!, way = wayOfPeople(ys), much = percent(a, b), from = list[0][0].slice(0, 4), share = b / p.population;
    /* The counts are five years apart. Saco, Maine, lost 31% between two of them while the town grew, which looks more like
       a change in who is counted than like lost students. So no step may be larger than a quarter. */
    const steady = ys.slice(1).every((y, i) => Math.abs(y / ys[i] - 1) <= 0.25);
    if ((way === 'up' || way === 'down') && steady && much >= 8 && much <= 40 && share > 0.07 && share < 0.28) put(p, 'students-over-time', much / 13, { question: `Are ${p.name}’s schools losing students?`, word: wordFor(way, 'down', ys.length), say: `They have **${tenth(100 * Math.abs(b / a - 1))}%** ${more(a, b)} students than in ${from}.`, line: `${num(a)} then, ${num(b)} now${p.id === 'dc' ? '' : ', in the district’s own schools'}.`, as_of: `fall of ${list.at(-1)![0].slice(0, 4)}`, source: SCHOOLS });
  }
  return (every = out.sort((a, b) => b.weight - a.weight));
}
/** One thing worth knowing about each state, short enough to say when somebody points at it: "San Francisco's violent crime
    is down 26% since 2022." The numbers are the ones of the answers above. It has to be fair to the place it names: a
    school district counts only the children in its own schools, so the line says "school district", and a rise in crime
    that came in one jump is left out. npm run check:map holds every line against its answer. */
export function worth(): Record<string, { say: string; link: string }> {
  const short = (c: Choice) => {
    const [, n, way] = /\*\*([\d.]+)%\*\* (more|fewer)/.exec(c.say)!, name = c.place.name, since = /than in (\d{4})/.exec(c.say)![1];
    const [then, now] = [...c.line!.matchAll(/([\d,]+) (?:then|now)/g)].map((m) => Number(m[1].replaceAll(',', '')));
    return c.subject === 'crime' ? `${its(name)} violent crime is ${way === 'more' ? 'up' : 'down'} ${n}% since ${since}.` : c.subject === 'people-over-time' ? `${name} has ${num(Math.abs(now - then))} ${way} people than in ${since}.` : `${its(name)} ${c.place.id === 'dc' ? 'public schools have' : 'school district has'} ${n}% ${way} students than in ${since}.`;
  };
  const fair = (c: Choice) => !c.jumped && !c.place.id.startsWith('wa/'), ranked = civicFirst(choices(), (c) => c.subject.replace('-over-time', ''));
  const lines = states().flatMap((s) => { const c = ranked.find((x) => x.place.id.split('/')[0] === s.id && fair(x)); return c ? [[s.id, { say: short(c), link: c.link }]] : []; });
  /* The answers about Washington use the state's own counts and not the national ones above. It has the line its own page
     leads with. */
  const deficit = quickParts(answer(DEFICIT)).map((p) => p.text).join('').replace(/^It /, 'The state ');
  return { ...Object.fromEntries(lines), wa: { say: deficit, link: `/wa/answers/${DEFICIT}` } };
}
