/* "Your place" blocks the site makes from build/site, for answers whose data file has none.
   The answer files can carry their own blocks in `places`, in the same shape. */
import { answer, cities, load, type Answer } from './data.ts';
import { exact, list, words } from './lib/format.ts';
import { countySlug, type PlaceBlock, type PlaceRow } from './lib/place.ts';

const countyWords = (county: string) => `${list(county.split(', '))} ${county.includes(',') ? 'counties' : 'County'}`;

function citySpending(): PlaceBlock {
  const { year, cities: all } = cities(), sorted = all.map((c) => c.core).sort((a, b) => a - b), half = sorted.length / 2;
  const median = sorted.length % 2 ? sorted[Math.floor(half)] : (sorted[half - 1] + sorted[half]) / 2;
  return {
    id: 'city-spending-per-resident', question: 'What does {place} spend per resident?', start: 'spokane',
    chart: {
      kind: 'dots', zero: true, unit: 'usd_per_person', noun: 'City or town', measure: `Per resident, ${year}`, series_name: 'Spending per resident', named: ['seattle', 'tacoma'],
      title: `Spending per resident in ${year}, without utilities`, source_ids: ['sao_filings', 'ofm_population'],
      ref: { value: median, label: `Half of cities spend less than ${words(median, 'usd_per_person')}` }, note: 'Each circle is one city or town. Bigger circles have more residents.',
    },
    rows: all.map((c): PlaceRow => ({
      id: c.slug, kind: 'city', name: c.name, sub: countyWords(c.county), county: countySlug(c.county), link: `/places/${c.slug}`, value: Math.round(c.core * 100) / 100, size: c.population,
      say: `**${words(c.core, 'usd_per_person')}** in ${year}, not counting utilities. That is more than ${all.filter((o) => o.core < c.core).length} of ${all.length} cities and towns.`,
    })),
  };
}

interface SchoolYear { spending_per_student: number | null; display: Record<string, string>; flags?: Record<string, string[]> }
interface School { code: string; name: string; county: string; years: Record<string, SchoolYear>; statewide: Record<string, SchoolYear> }

function schoolSpending(): PlaceBlock {
  const table = load<{ rows: { slug: string }[] }>('compare/schools.json'), schools = table.rows.map((r) => load<School>(`schools/${r.slug}.json`));
  const state = schools[0].statewide, periods = Object.keys(state), last = periods.at(-1)!, average = state[last].spending_per_student!;
  const value = (y?: SchoolYear) => (y?.spending_per_student == null || y.flags?.spending_per_student?.includes('likely_error') ? null : Math.round(y.spending_per_student));
  return {
    id: 'school-spending-per-student', question: 'What does {place} spend per student?', start: '17001',
    chart: {
      kind: 'lines', unit: 'usd_per_student', noun: 'School year', title: `Spending per student each school year, ${periods[0]} to ${last}`, source_ids: ['school_finance'], note: 'Not adjusted for inflation.',
      periods, others: [{ name: 'State average', values: periods.map((p) => value(state[p])) }],
    },
    rows: schools.filter((s) => value(s.years[last]) !== null).map((s): PlaceRow => {
      const now = value(s.years[last])!, gap = now - Math.round(average);
      return {
        id: s.code, kind: 'school', name: s.name, sub: countyWords(s.county), county: countySlug(s.county), link: `/schools/${s.code}`, values: periods.map((p) => value(s.years[p])),
        say: `**${s.years[last].display.spending_per_student}** in ${last}, ${gap === 0 ? 'the same as' : `${exact(Math.abs(gap))} ${gap > 0 ? 'more' : 'less'} than`} the state average.`,
      };
    }),
  };
}

function propertyTax(): PlaceBlock {
  const a = answer('where-property-tax-goes'), points = a.charts.counties.series[0].points, year = a.figures.schools.period, state = a.figures.schools;
  return {
    id: 'where-property-tax-goes', question: 'How much of the property tax in {place} goes to schools?', start: 'king-county',
    chart: { ...a.charts.counties, kind: 'map', noun: 'County', series_name: 'Share for schools', title: `Share of property tax that goes to schools in each county, ${year}` },
    rows: points.map((p): PlaceRow => {
      const mine = words(p.value, 'percent'), more = p.value - state.value;
      return {
        id: countySlug(p.label), kind: 'county', name: `${p.label} County`, county: countySlug(p.label), link: `/places/${countySlug(p.label)}`, value: p.value,
        say: `**${mine}** in ${year}. ${mine === state.display ? 'That matches the state as a whole.' : `The figure for the whole state is ${state.display}, so schools get a ${more > 0 ? 'larger' : 'smaller'} share here.`}`,
      };
    }),
  };
}

const MADE: Record<string, () => PlaceBlock> = {
  'city-spending-per-resident': citySpending, 'school-spending-per-student': schoolSpending, 'where-property-tax-goes': propertyTax,
};
const cache = new Map<string, PlaceBlock>();

/** The block the site makes for this answer, if it makes one. */
export function madeBlock(a: Answer): PlaceBlock | undefined {
  if (!MADE[a.slug] || a.places) return undefined;
  if (!cache.has(a.slug)) cache.set(a.slug, MADE[a.slug]());
  return cache.get(a.slug);
}

/** Every block on the site, for the files in /data/your-place. */
export const allBlocks = (all: Answer[]) => all.flatMap((a) => (a.places ? Object.values(a.places) : [madeBlock(a)].filter((b) => b !== undefined)));
