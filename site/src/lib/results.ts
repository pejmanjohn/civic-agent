/* How a district's students are doing, each measure beside the same one for the whole state. */
import type { Chart, Point } from '../charts/index.ts';
import { words } from './format.ts';
import type { SchoolFile } from './placeData.ts';
import type { Part } from './text.ts';

export type Measure = 'math' | 'english' | 'graduation' | 'attendance';
export interface Result { value: number; display: string; statewide: number | null; statewide_display: string | null }

const TITLES: Record<Measure, string> = { math: 'Met the state standard in math', english: 'Met the state standard in English', graduation: 'Finished high school in four years', attendance: 'Attended school regularly' };
/* Attendance was counted another way while school buildings were closed. */
const CLOSED = ['2019-20', '2020-21'];

export interface Results { answer: Part[]; since?: string; charts: { id: Measure; chart: Chart }[]; notes: string[] }
/** Undefined when the state publishes too few figures to draw, as it does for the smallest schools. */
export function results(school: SchoolFile, short: string): Results | undefined {
  const all = Object.entries(school.results ?? {}).sort(([a], [b]) => a.localeCompare(b)), rules = school.results_same_rules_since ?? '';
  const years = (id: Measure) => all.flatMap(([year, r]) => (r[id] && !((id === 'math' || id === 'english') && year < rules) && !(id === 'attendance' && CLOSED.includes(year)) ? [{ year, r: r[id] }] : []));
  const found = (Object.keys(TITLES) as Measure[]).map((id) => ({ id, years: years(id) })).filter((m) => m.years.length > 1);
  if (!found.length) return undefined;
  const charts = found.map(({ id, years: list }): Results['charts'][number] => {
    const [first, end] = [list[0].year, list.at(-1)!.year], state = all.flatMap(([year]) => { const v = all.find(([y]) => y === year)![1][id]?.statewide; return v != null && list.some((l) => l.year === year) ? [{ label: year, value: v }] : []; });
    return { id, chart: {
      kind: 'lines', title: TITLES[id], unit: 'percent', noun: 'School year', lead: short, source_ids: ['wa/results-schools'],
      series: [{ name: short, points: list.map(({ year, r }): Point => ({ label: year, value: r.value })) }, { name: 'Washington', points: state.filter((p) => p.label >= first && p.label <= end) }],
    } };
  });
  const last = (id: Measure) => found.find((m) => m.id === id)?.years.at(-1), math = last('math'), english = last('english'), other = last('graduation') ?? last('attendance');
  const beside = (r: Result) => (r.statewide_display ? r.statewide_display : undefined), tested = math ?? english;
  /* The change since the last tests before the pandemic, for the district and for the state. */
  const START = '2018-19', before = math && found.find((m) => m.id === 'math')!.years.find((y) => y.year === START), moved = (now: number, then: number) => { const d = Math.round(now - then); return d === 0 ? 'about the same as' : `${words(Math.abs(d), 'count')} ${Math.abs(d) === 1 ? 'point' : 'points'} ${d > 0 ? 'higher' : 'lower'} than`; };
  return {
    charts,
    answer: tested
      ? [{ text: tested.r.display, n: true }, { text: ` of students tested met the state standard in ${math ? 'math' : 'English'} in ${tested.year}.` }, ...(beside(tested.r) ? [{ text: ` Across Washington it was ${beside(tested.r)}.` }] : [])]
      : [{ text: other!.r.display, n: true }, { text: last('graduation') ? ` finished high school in four years, for the class of ${Number(other!.year.slice(0, 4)) + 1}.` : ` attended regularly in ${other!.year}.` }, ...(beside(other!.r) ? [{ text: ` Across Washington it was ${beside(other!.r)}.` }] : [])],
    since: before && math && math.year !== START && math.r.statewide != null && before.r.statewide != null
      ? `In math that is ${moved(math.r.value, before.r.value)} in ${START}, the last tests before the pandemic. For the whole state it is ${moved(math.r.statewide, before.r.statewide)} then.` : undefined,
    notes: [
      math || english ? `Tests cover all grades, and count only students who took them. The lines start in ${rules}, when high school testing changed. No state tests were given in spring 2020 or spring 2021.` : '',
      last('attendance') ? `Attending regularly means missing fewer than two days a month on average, for any reason. ${CLOSED.join(' and ')} are left out, because attendance was counted another way while buildings were closed.` : '',
      'The state hides results for small groups of students, so a small school can have gaps.',
    ].filter(Boolean),
  };
}
