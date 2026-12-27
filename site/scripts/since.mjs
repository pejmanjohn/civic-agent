/* From when on the numbers of a place can stand beside its newest one. A count that changed says nothing about the place, and neither does one that another
   district has joined. Whoever compares two years of one place asks here first: the explorer and the openings, so that both know the same.
   There are two marks. A note of the kind `series_break` is on the first period that is counted in the new way (docs/format.md), such as California's schools
   of 2020, which are without many charter schools that stood with their districts before. And registry/changes.csv has the day on which one place joined another. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The first day of a period, so that a school year, a fiscal year and a day can be held against each other. */
export const begins = (period) => { const [, y, rest = ''] = /^(?:FY)?(\d{4})(.*)$/.exec(period) ?? []; return !y ? '' : /^-\d\d-\d\d$/.test(rest) ? `${y}${rest}` : /^-\d\d$/.test(rest) && Number(rest.slice(1)) === (Number(y) + 1) % 100 ? `${y}-07-01` : `${y}-01-01`; };
/** The places of a district are counted by its students, so what changed their count changed each number that is divided by it, too. */
const COUNTED_BY = { 'services-schools/students_per_teacher': 'services-schools/students' };

/** `since(measure, id)` is a list of days. Nothing from before the last one that is not after the newest number can stand beside it. */
export function changes(us, root) {
  const days = new Map(), add = (key, day) => (days.get(key) ?? days.set(key, []).get(key)).push(day);
  for (const { id, measure, period } of us.prepare("SELECT p.id, substr(m.id, 4) AS measure, n.period FROM notes n JOIN measures m ON m.pk = n.measure JOIN places p ON p.pk = n.place WHERE n.kind = 'series_break' AND n.category = ''").all()) add(`${measure}|${id}`, begins(period));
  const [head, ...rows] = readFileSync(join(root, 'registry/changes.csv'), 'utf8').trim().split(/\r?\n/).map((l) => l.split(',')), at = (name) => head.indexOf(name);
  for (const r of rows) if (r[at('action')] === 'merge' && r[at('successor')]) add(`|${r[at('successor')]}`, r[at('date')]);
  return (measure, id) => [...(days.get(`${COUNTED_BY[measure] ?? measure}|${id}`) ?? []), ...(days.get(`|${id}`) ?? [])];
}
/** The periods that can stand beside the newest of them. */
export function comparable(periods, since) {
  const last = periods.map(begins).sort().at(-1), from = since.filter((day) => day <= last).sort().at(-1);
  return from ? periods.filter((p) => begins(p) >= from) : periods;
}
