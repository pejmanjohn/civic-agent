/* Turns the pipeline's findings about one place into short headlines a resident would read.
   Every number comes from the finding. Only the words are written here. A kind of finding this file
   does not know keeps the pipeline's own headline. */
import type { Item } from '../components/StandsOut.astro';
import type { Chart, Point } from '../charts/types.ts';
import { list, sentences, words } from './format.ts';
import { shortSchool, tidy, type Finding } from './placeData.ts';

const SPENT: Record<string, string> = {
  'Streets and roads': 'streets and roads', 'Police and sheriff': 'police', Parks: 'parks', 'Courts and jail': 'courts and jail', 'Planning and economic development': 'planning and economic development',
  'Recreation, culture and education': 'recreation, culture and education', 'Housing and community services': 'housing and community services', 'Health and hospitals': 'health and hospitals',
  Teaching: 'teaching', 'Student transportation': 'student transportation', 'Food service': 'school meals', 'Central administration': 'central administration', 'Student and teacher support': 'counseling, health and other support',
  'Building upkeep and utilities': 'building upkeep and utilities', 'Principals and program supervision': 'principals and program supervision', '': 'running schools',
};
const TOOK: Record<string, string> = {
  'Fines and penalties': 'fines and penalties', 'Sales and use tax': 'sales tax', 'Property tax': 'property tax', 'Licenses and permits': 'licenses and permits', 'Real estate excise tax': 'the tax on real estate sales',
  'Shared state revenue': 'money the state shares', 'Rents and leases': 'rents and leases', State: 'state funding', 'Local property taxes and other local taxes': 'local taxes', Federal: 'federal funding',
};
const STAFF: Record<string, string> = {
  Teachers: 'teaching jobs', '': 'jobs', 'Support staff, including aides, drivers and cooks': 'support jobs', 'Other professional staff, including counselors and nurses': 'jobs such as counselor and nurse',
};
const GETS: Record<string, string> = {
  'Local school districts': 'Local school districts', 'State schools': "The state's school levy", 'Cities and towns': 'Cities and towns', 'County government': 'The county government', 'County roads': 'The county road levy', 'Fire protection': 'Fire protection', 'Hospital districts': 'Hospital districts', Libraries: 'Libraries',
};
const SHARE: Record<string, string> = { 'Local school districts': "Local school districts' share", 'State schools': "The state school levy's share", 'Cities and towns': "Cities' share", 'County government': "The county government's share", 'Hospital districts': "Hospital districts' share" };
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const span = (years: string[]) => `${years[0]} to ${years.at(-1)}`;

function amount(v: number, unit: string): string {
  const a = Math.abs(v);
  if (unit === 'usd_per_1000_av') return words(a, 'usd_per_1000_av');
  if (unit.startsWith('usd')) return a < 10 ? words(a, 'usd_per_1000_av') : words(a, 'usd_per_person');
  if (unit === 'percent') return a < 10 ? `${a.toFixed(1).replace(/\.0$/, '')}%` : words(a, 'percent');
  if (unit === 'percentage_points') return `${words(a, 'count')} ${words(a, 'count') === '1' ? 'point' : 'points'}`;
  return words(a, 'count');
}

interface Group { plural: string; similar: string; named: string }
/** The places in the comparison: "cities its size", or the next largest ones for the very largest. */
function group(f: Finding, kind: string): Group {
  const small = (f.figures.local?.size ?? 0) < 1500, plural = { city: small ? 'towns' : 'cities', county: 'counties', 'School district': 'districts', 'Charter school': 'charter schools', 'Tribal compact school': 'tribal schools' }[kind]!;
  const names = f.comparison.members.map((m) => shortSchool(m.name));
  if (/^\d+ smaller/.test(f.comparison.name)) return { plural, similar: `the next largest ${plural}`, named: list(names) };
  return { plural, similar: `${plural} its size`, named: `${f.comparison.count} ${plural} of similar size` };
}

function write(f: Finding, who: string, kind: string): { headline: string; text: string } | undefined {
  const { local, comparison: mid, unit, inputs, periods } = f.figures, category = inputs[0].category, person = unit.includes('student') || kind.includes('chool') ? 'student' : 'resident';
  const [, ...rest] = sentences(f.context), caution = rest.join(' ');

  if (f.type === 'growth') {
    const rose = f.figures.growth_percent!, keep = f.figures.keep_up_percent!, size = f.figures.size!, against = `inflation and ${person === 'student' ? 'enrollment' : 'population'} ${size.at(-1)! < size[0] ? 'change' : 'growth'}`;
    const name = category === '' ? 'Spending' : category === 'Police and sheriff' ? 'Police spending' : `Spending on ${SPENT[category] ?? category}`;
    if (/peaked at|went from/.test(f.headline)) return { headline: f.headline.replace(/^Spending on (.+?) (peaked at|went from)/, `${name} $2`).replace(/(\$[\d.,]+(?: million| billion)?)(?!.*\$)/, '**$1**'), text: f.context };
    if (Math.abs(rose - keep) < 3) return { headline: `${name} rose **${words(rose, 'percent')}**, about as fast as ${against}`, text: f.context };
    if (rose > 0 && rose >= keep && keep > 0) return { headline: `${name} rose **${words(rose, 'percent')}**. ${upper(against)} explain ${words(keep, 'count')} points of that`, text: f.context };
    if (rose > 0) return { headline: `${name} rose **${words(rose, 'percent')}**, ${keep > rose ? `less than ${against} together` : `while ${against} together would have lowered it`}`, text: f.context };
    return { headline: `${name} fell **${words(-rose, 'percent')}** while ${against} together would have ${keep > 0 ? 'raised' : 'lowered'} it ${words(Math.abs(keep), 'percent')}`, text: f.context };
  }
  if (!local || mid === undefined) return undefined;

  const g = group(f, kind), own = amount(local.value, unit), other = amount(mid, unit), gap = amount(local.value - mid, unit), more = local.value > mid, ratio = local.value / mid, recent = span(periods.slice(-3));
  const times = ratio >= 1.95 ? `${ratio < 2.05 ? 'twice' : `${ratio.toFixed(1).replace(/\.0$/, '')} times`} as much as` : '';
  const middle = `The middle figure for ${g.named} was ${other}`;

  /* ---------- a change over the years ---------- */
  if (local.before !== null) {
    const moved = (v: number, days = '') => (Math.abs(v) < 0.5 && unit !== 'usd_per_1000_av' ? 'barely changed' : `${v > 0 ? 'rose' : 'fell'} ${amount(v, unit)}${days}`), long = (v: number) => (unit !== 'count' ? '' : amount(v, unit) === '1' ? ' day' : ' days');
    const subject = {
      spending_change: `Spending on ${SPENT[category]} per ${person}`, revenue_change: `${upper(TOOK[category] ?? category)} per ${person}`, teaching_change: "Teaching's share of spending",
      rate_change: `The property tax rate per ${'$'}1,000 of value`, levy_change: category || f.topic === 'property' ? 'Property tax per resident' : 'Property tax from all districts per resident', tax_base_change: 'Taxable property per resident', bill_change: `${SHARE[category] ?? `${category} share`} of property tax`,
    }[f.type];
    const text = `This compares a typical year from ${span(periods.slice(0, 3))} with one from ${recent}. ${caution}`;
    if (f.type === 'balance_change' || f.type === 'enrollment') {
      const u = f.type === 'enrollment' ? 'percent' : unit, up = f.type === 'enrollment' ? 'grew' : 'gained', down = f.type === 'enrollment' ? 'shrank' : 'lost', near = Math.abs(mid) < 0.5;
      return {
        headline: (f.type === 'enrollment' ? `Enrollment ${local.value > 0 ? 'grew' : 'fell'} **${amount(local.value, u)}**. ` : `Its savings ${local.value > 0 ? 'grew' : 'shrank'} by **${amount(local.value, u)}${long(local.value) || ' days'}** of costs. `) +
          `${upper(g.similar)} ${near ? 'barely changed' : `${mid > 0 ? up : down} ${amount(mid, u)}${long(mid)}`}`,
        text,
      };
    }
    if (!subject) return undefined;
    const own2 = moved(local.value, long(local.value)).replace(/^(rose|fell) (.*)$/, '$1 **$2**');
    const they = f.type === 'revenue_change' && f.topic === 'local' ? 'they' : 'it', verb = Math.sign(local.value) === Math.sign(mid) || Math.abs(mid) < 0.5 ? 'In' : 'But in';
    return {
      headline: `${subject} ${own2}. ${verb} ${g.similar} ${they} ${moved(mid, long(mid))}`, text,
    };
  }

  /* ---------- two places that are alike ---------- */
  if (f.type === 'twin') {
    const twin = shortSchool(f.comparison.members[0].name), money = inputs[0].measure_id === 'sao_revenue';
    return {
      headline: `${who} ${money ? 'took in' : 'spent'} **${gap} ${more ? 'more' : 'less'}** per ${person} ${money ? `from ${TOOK[category]}` : `on ${SPENT[category]}`} than ${twin}`,
      text: `${twin} is its closest match in ${person === 'student' ? 'enrollment' : 'population'} and taxable property. A typical year from ${recent} was ${own} here and ${other} there. ${caution}`,
    };
  }

  /* ---------- more or less than places its size ---------- */
  const spent = inputs[0].measure_id !== 'sao_revenue';
  if (['service', 'activity', 'operations', 'receipts'].includes(f.type)) {
    const on = spent ? `on ${SPENT[category]}` : `from ${TOOK[category]}`, verb = spent ? 'spent' : 'took in';
    if (times) return { headline: `${who} ${verb} **${own}** per ${person} ${on}, ${times} ${g.similar}`, text: `${middle} over ${recent}. ${caution}` };
    if (ratio < 0.5) return { headline: `${who} ${verb} only **${own}** per ${person} ${on}. ${upper(g.similar)} ${verb} ${other}`, text: `Those are the middle figures over ${recent}, for ${g.named}. ${caution}` };
    return { headline: `${who} ${verb} **${gap} ${more ? 'more' : 'less'}** per ${person} ${on} than ${g.similar}`, text: `A typical year from ${recent} was ${own} here. ${middle}. ${caution}` };
  }
  if (f.type === 'levy_rate' || f.type === 'school_levy') {
    const which = { 'Enrichment levy': 'enrichment levy', Bonds: 'levy for school bonds', 'Building, technology and bus levy': 'building, technology and bus levy' }[category] ?? 'property tax rate';
    const by = ratio >= 1.95 ? `${times.replace(' as much as', '')} the ${f.type === 'levy_rate' ? 'rate' : 'levy'} in` : `${words(Math.abs(ratio - 1) * 100, 'percent')} ${more ? 'higher' : 'lower'} than in`;
    return { headline: `Its ${which} was **${by.replace(/ (than in|the \w+ in)$/, '')}** ${by.match(/(than in|the \w+ in)$/)![0]} ${g.similar}`.replace('**twice** the', '**twice** the'), text: `It charged ${own} for every $1,000 of assessed value. ${middle} over ${recent}. ${caution}` };
  }
  const plain = (headline: string) => ({ headline: `${headline}. In ${g.similar} it was ${other}`, text: `${middle} over ${recent}. ${caution}`.replace(`${middle} over`, `These are middle figures over`).replace(/^(These are middle figures over [^.]+)\./, `$1, compared with ${g.named}.`) });
  switch (f.type) {
    case 'levy': return times ? { headline: `${who} billed **${own}** per resident in property tax, ${times} ${g.similar}`, text: `${middle} over ${recent}. ${caution}` } : plain(`${who} billed **${own}** per resident in property tax`);
    case 'tax_base': return times ? { headline: `Taxable property here was worth **${own}** per resident, ${times} in ${g.similar}`, text: `${middle} over ${recent}. ${caution}` } : plain(`Taxable property here was worth **${own}** per resident`);
    case 'tax_mix': return plain(`Sales tax raised **${own}** of what sales and property tax brought in together`);
    case 'coverage': case 'school_balance': { const p = plain(`In a typical recent year its savings could cover **${own} days** of costs`); return { ...p, headline: `${p.headline} days` }; }
    case 'debt': return plain(`Debt payments took **${own}** of its revenue`);
    case 'county_bill': return plain(`All the property tax billed in ${who} came to **${own}** per resident`);
    case 'road_levy': return plain(`The road levy came to **${own}** per resident outside cities`);
    case 'all_rates': return plain(`Property tax across ${who} averaged **${own}** for every $1,000 of value`);
    case 'tax_recipients': return plain(`${GETS[category] ?? category} got **${own}** of the property tax billed here`);
    case 'aid': return plain(`${upper(TOOK[category])} came to **${own}** per student`);
    case 'school_funding': return plain(`${upper(TOOK[category])} supplied **${own}** of its money`);
    case 'purchases': return plain(`${category === 'Purchased services' ? 'Purchased services' : category === 'Supplies and materials' ? 'Supplies' : 'Salaries of teachers and other certificated staff'} took **${own}** of spending`);
    case 'teaching_share': return plain(`Teaching took **${own}** of spending`);
    case 'staffing': return plain(`It had **${own}** ${STAFF[category]} for every 1,000 students`);
    default: return undefined;
  }
}

function redraw(f: Finding, kind: string): Chart | undefined {
  if (!f.chart) return undefined;
  const raw = tidy(f.chart), [first, second] = raw.series, years = f.figures.periods, g = f.figures.local ? group(f, kind) : undefined, similar = g && upper(g.similar);
  const school = kind.includes('chool'), noun = school ? 'School year' : 'Year';
  if (f.type === 'growth') {
    /* The spending line can run a year past the price index. Both stop together here. */
    return { ...raw, noun, lead: first.name, series: [{ ...first, points: first.points.filter((p) => years.includes(p.label)) }, second], note: `The second line is the ${years[0]} amount if it had only kept up with national inflation and local ${school ? 'enrollment' : 'population'}.` };
  }
  if (raw.kind === 'lines') return { ...raw, noun, lead: first.name, series: [first, { ...second, name: similar! }], note: 'Not adjusted for inflation.' };
  const label = (p: Point) => (p.label === 'Peer median' ? similar! : shortSchool(p.label));
  return { ...raw, noun: 'Place', series: [{ ...first, points: first.points.map((p) => ({ ...p, label: label(p) })) }], note: `Middle of three years, ${span(years.slice(-3))}.` };
}

const pageSlug = (id: string) => id.split(':')[1] + (id.startsWith('county:') ? '-county' : '');
/** The page for a government id such as "county:king". */
export const pageOf = (id: string) => `/${id.startsWith('school:') ? 'schools' : 'places'}/${pageSlug(id)}`;

/** Findings for StandsOut, and the places they were compared with. */
export function standouts(all: Finding[], who: string, kind: string, own: { compare: 'city' | 'county' | 'school'; slug: string }): { items: Item[]; similar: { id: string; name: string }[]; next: boolean } {
  /* The page has a longer section on police over time, so that one is here only when it fills a row. A big, steady
     rise in one service comes first. In a small budget it goes last. A school whose enrollment grew many
     times over has no fair starting point, so its growth is not a finding. */
  const usable = all.filter((f) => !(f.type === 'growth' && Math.abs(f.figures.difference!) > 4 * f.chart!.series[0].points.at(-1)!.value));
  const patrol = (f: Finding) => f.type === 'growth' && f.topic === 'police', kept = usable.length > 3 && usable.length !== 6 ? usable.filter((f) => !patrol(f)) : usable;
  const strong = (f: Finding) => f.type === 'growth' && f.chart!.series[0].points.at(-1)!.value >= 1e6 && Math.abs(f.figures.growth_percent! - f.figures.keep_up_percent!) >= 15;
  const order = (f: Finding) => (strong(f) ? 0 : f.type === 'growth' ? 2 : 1), ranked = kept.map((f, i) => ({ f, i })).sort((a, b) => order(a.f) - order(b.f) || a.i - b.i).map(({ f }) => f);
  const similar = new Map<string, { id: string; name: string; size: number }>();
  for (const f of ranked) if (f.type !== 'twin' && f.type !== 'growth') for (const m of f.comparison.members) if ('size' in m) similar.set(m.id, m);
  return {
    next: ranked.some((f) => /^\d+ smaller/.test(f.comparison.name)),
    similar: [...similar.values()].sort((a, b) => b.size - a.size),
    items: ranked.map((f): Item => {
      const said = write(f, shortSchool(who), kind) ?? { headline: f.headline.replace(/(\$[\d.,]+(?: million| billion)?|\d[\d.,]*%)/, '**$1**'), text: f.context };
      const twin = f.type === 'twin' ? f.comparison.members[0] : undefined;
      return { ...said, chart: redraw(f, kind), link: patrol(f) ? { href: '#police', label: 'More on police spending' } : twin && { href: `/compare?kind=${own.compare}&with=${own.slug},${pageSlug(twin.id)}`, label: 'Compare the two side by side' } };
    }),
  };
}
