/* What the site decides about each answer that the data file does not say:
   which number is blue, what the page-wide bar stands for, and how a chart is drawn.
   Everything here names a figure or a label. Nothing here is a number. */
import type { Chart, MoneyBar, Point, Slice } from './charts/index.ts';
import { answer, answers, isNational, nationalAnswers, paymentYear, type Answer, type Topic } from './data.ts';
import { exact, per, sentences, words } from './lib/format.ts';
import { parts, plain, shortAnswer, type Part } from './lib/text.ts';

/* What people wonder about, and the answers to it in the order to read them. Long answers come first in each.
   An answer that is not listed here goes under the group that takes its topic. */
export const GROUPS: { id: string; name: string; topic?: Topic; slugs: string[] }[] = [
  { id: 'budget', name: 'The deficit and the state budget', topic: 'state', slugs: ['why-washington-has-a-deficit', 'what-the-state-owes', 'is-there-enough-for-public-pensions', 'what-the-state-spends-more-on', 'why-state-health-costs-are-rising', 'state-budget-what-it-pays-for'] },
  { id: 'taxes', name: 'Taxes and paychecks', topic: 'taxes', slugs: ['taxes-and-paychecks', 'are-taxes-high-in-washington', 'who-raised-my-property-tax', 'what-tax-breaks-cost', 'where-property-tax-goes'] },
  { id: 'safety', name: 'Crime and police', slugs: ['is-crime-going-up', 'police-spending', 'are-police-writing-fewer-tickets', 'are-traffic-cameras-about-safety-or-money'] },
  { id: 'schools', name: 'Schools', topic: 'schools', slugs: ['are-students-doing-better', 'school-spending-per-student', 'fewer-students-more-spending', 'why-school-bonds-fail', 'school-reserves'] },
  { id: 'roads', name: 'Roads, bridges and ferries', slugs: ['why-road-projects-cost-more'] },
  { id: 'homelessness', name: 'Homelessness', slugs: ['homelessness-spending'] },
  { id: 'paid', name: 'Who the state pays', topic: 'payments', slugs: ['who-the-state-pays-most', 'what-lawsuits-cost-the-state'] },
  { id: 'places', name: 'Cities and counties', topic: 'places', slugs: ['what-cities-and-counties-spend-more-on', 'city-spending-per-resident'] },
];
/** A long answer is a stack of small ones: its headings have answers of their own. */
export const isLong = (a: Answer) => a.body.some((b) => 'heading' in b && b.answer);
/** Every answer, once, under what it is about. */
export function grouped(): { id: string; name: string; answers: Answer[] }[] {
  const listed = GROUPS.flatMap((g) => g.slugs), all = answers();
  return GROUPS.map((g) => {
    const mine = [...g.slugs.flatMap((s) => all.find((a) => a.slug === s) ?? []), ...all.filter((a) => a.topic === g.topic && !listed.includes(a.slug))];
    return { id: g.id, name: g.name, answers: [...mine.filter(isLong), ...mine.filter((a) => !isLong(a))] };
  }).filter((g) => g.answers.length);
}

interface Choices {
  /** Figures in the answer that are blue. Defaults to the first. */
  key?: string[];
  /** A word after the key figure that belongs to it. */
  take?: string;
  /** The answer in a few words, for the front page. It says nothing the page does not. When the answer
      itself opens with a word or two, such as "No.", those come first by themselves. */
  quick?: string | ((a: Answer) => string);
  /** Changes to a chart from the answer file, by chart id. */
  charts?: Record<string, (chart: Chart, a: Answer) => Partial<Chart>>;
  bar: (a: Answer) => MoneyBar;
}

/* ---------- helpers for the charts ---------- */

const points = (chart: Chart, change: (p: Point) => Partial<Point>) => ({
  series: chart.series.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p, ...change(p) })) })),
});
/** Put blue on these labels and nothing else. A label that is not in the chart stops the build. */
const blue = (...labels: string[]) => (chart: Chart) => {
  const all = chart.series.flatMap((s) => s.points.map((p) => p.label)), lost = labels.find((l) => !all.includes(l));
  if (lost) throw new Error(`"${chart.title}" has no part named "${lost}"`);
  return points(chart, (p) => ({ highlight: labels.includes(p.label) }));
};
const line = (name: string, extra: Partial<Chart> = {}) => (chart: Chart) => {
  if (!chart.series.some((s) => s.name === name)) throw new Error(`"${chart.title}" has no line named "${name}"`);
  return { lead: name, ...extra };
};
/* ---------- helpers for the bar ---------- */

const share = (value: number, total: number) => `${words((value / total) * 100, 'percent')} of the width`;

/** The bar as the parts of a chart on the same page, with the same parts in blue. */
function fromChart(a: Answer, id: string, total: number, caption: string): MoneyBar {
  const chart = drawn(a, id), points = chart.series[0].points;
  /* The last step is the total of the others. */
  const all = (chart.kind === 'steps' ? points.slice(0, -1) : points).filter((p) => p.value > 0);
  const sum = all.reduce((n, p) => n + p.value, 0);
  return { total: sum, caption, slices: all.map((p) => ({ value: p.value, label: p.label, answer: p.highlight, tip: [chart.unit === 'percent' ? words(total * p.value / 100) : exact(p.value, chart.unit) + per[chart.unit], p.label] })) };
}

/** Two amounts: the whole and the part that is the answer. */
const part = (total: number, value: number, unit: 'usd' | 'count' | 'usd_per_person', name: string, rest: string, caption: string): MoneyBar => ({
  total, caption, rest: [exact(total - value, unit), rest],
  slices: [{ value, label: name, answer: true, tip: [exact(value, unit), name] }],
});

/** Every payment in the last full year, one slice for each of the largest recipients. */
export function checkbook(answerName: string, slices = 40): MoneyBar & { vendors: Slice[] } {
  const [, year] = paymentYear(), top = year.top_vendors.slice(0, slices);
  if (!top.some((v) => v.name === answerName)) throw new Error(`${answerName} is not among the largest recipients`);
  const vendors = top.map((v) => ({ value: v.amount, label: v.name, answer: v.name === answerName, link: v.slug ? `/wa/payments/${v.slug}` : undefined, tip: [exact(v.amount), v.name, `${words((v.amount / year.total) * 100, 'percent')} of all payments`] }));
  const rest = year.total - top.reduce((n, v) => n + v.amount, 0);
  return { total: year.total, slices: vendors, vendors, caption: '', rest: [words(rest), 'Everyone else', `${words((rest / year.total) * 100, 'percent')} of all payments`] };
}

const f = (a: Answer, key: string) => a.figures[key];
const last = <T>(list: T[]) => list.at(-1)!;

export const choices: Record<string, Choices> = {
  /* ---------- the long answers ---------- */
  'why-washington-has-a-deficit': {
    quick: (a) => `It spends more than it collects, and the money left over from better years is running out. It would be {staff} short by ${f(a, 'staff').period.replace(/ \d+,/, '')}.`,
    bar: (a) => part(f(a, 'year_spending').value, f(a, 'staff').value, 'usd', `Short by ${f(a, 'staff').period.replace(/ \d+,/, '')}`, 'Covered', `The width of this page is **${f(a, 'year_spending').display}**, what the state's main account would spend from ${f(a, 'year_spending').period}. The blue part is how far short it would be.`),
  },
  'what-the-state-owes': {
    quick: '{total}, or {person} for each resident. Most of it went into things that last, such as roads, bridges and buildings.',
    bar: (a) => part(f(a, 'income').value, f(a, 'total').value, 'usd', 'What the state owes', 'The rest of their income', `The width of this page is **${f(a, 'income').display}**, everything Washington residents earned in ${f(a, 'income').period}. What the state owed on ${f(a, 'total').period} is blue.`),
  },
  'is-there-enough-for-public-pensions': {
    key: ['pers1', 'trs1'], take: 'cents',
    quick: 'Two old plans are a little short, with {pers1} and {trs1} cents for each dollar of pensions earned so far. The rest have at least a dollar, if investments earn what the plans count on.',
    bar: (a) => part(100, f(a, 'pers1').value, 'count', 'Set aside', 'Still short', `The width of this page is **every dollar** of pensions earned so far in the old plan for public employees. The blue part is what it had set aside on ${f(a, 'pers1').period}.`),
  },
  'what-the-state-spends-more-on': {
    quick: 'Mostly care and other help for people, such as child care, health coverage and long-term care.',
    bar: (a) => part(f(a, 'extra').value, f(a, 'care_extra').value, 'usd', 'Care and other help for people', 'Everything else', `The width of this page is **${f(a, 'extra').display}**, how much more the state's main account spent in ${f(a, 'extra').period.slice(-4)} than inflation and population growth explain since ${f(a, 'extra').period.slice(0, 4)}. Care and other help for people is blue.`),
  },
  'why-state-health-costs-are-rising': {
    quick: 'Mostly because the state spends more on each person who gets care. Lawmakers raised pay and rates and added programs.',
    bar: (a) => part(f(a, 'now').value, f(a, 'added').value, 'usd', `More than in ${f(a, 'added').period.slice(0, 4)}`, `As much as in ${f(a, 'added').period.slice(0, 4)}`, `The width of this page is **${f(a, 'now').display}**, what the state's main account spent on health and long-term care from ${f(a, 'now').period}. The blue part is how much more that is than in ${f(a, 'added').period.slice(0, 4)}.`),
  },
  'what-cities-and-counties-spend-more-on': {
    key: ['city_more', 'county_more'],
    quick: 'Cities: construction and police. Counties: help with homelessness and housing, and their own offices. After inflation, cities spend {city_more} more for each resident than in 2015.',
    bar: (a) => part(f(a, 'city_now').value, f(a, 'city_more').value, 'usd_per_person', `More than in ${f(a, 'city_more').period.slice(0, 4)}, after inflation`, `As much as in ${f(a, 'city_more').period.slice(0, 4)}, after inflation`, `The width of this page is **${f(a, 'city_now').display}**, what cities outside Seattle spent for each resident in ${f(a, 'city_now').period}. The blue part is how much more that is than in ${f(a, 'city_more').period.slice(0, 4)}, after inflation.`),
  },
  'is-crime-going-up': {
    quick: 'It jumped in 2021 and 2022, then fell. Property crime is at its lowest in at least {years} years.',
    charts: { property: (c) => { const top = c.series[0].points.reduce((x, p) => (p.value > x.value ? p : x)); return points(c, (p) => ({ highlight: p === top })); } },
    bar: (a) => {
      const years = a.charts.property.series[0].points, top = years.reduce((x, p) => (p.value > x.value ? p : x)), now = last(years);
      return {
        total: top.value, rest: [words(top.value - now.value, 'count'), `Fewer for every 1,000 people than in ${top.label}`],
        slices: [{ value: now.value, label: now.label, answer: true, tip: [f(a, 'property').display, `Property crimes for every 1,000 people in ${now.label}`] }],
        caption: `The width of this page is **${words(top.value, 'count')} property crimes** for every 1,000 people, the rate in ${top.label}, when it was highest. The blue part is the rate in ${now.label}.`,
      };
    },
  },
  'police-spending': {
    quick: (a) => `{total} in ${f(a, 'total').period}, up {rose} since ${f(a, 'rose').period.slice(0, 4)}. Inflation and population growth would have raised it {needed}.`,
    bar: (a) => part(f(a, 'total').value, f(a, 'over').value, 'usd', 'More than inflation and population growth explain', 'What inflation and population growth explain', `The width of this page is **${f(a, 'total').display}**, what cities and counties reported spending on police and sheriffs in ${f(a, 'total').period}. The blue part is more than inflation and population growth explain since ${f(a, 'rose').period.slice(0, 4)}.`),
  },
  'are-police-writing-fewer-tickets': {
    quick: (a) => `{down} fewer in ${f(a, 'now').period} than in ${f(a, 'down').period.slice(0, 4)}, but rising since ${f(a, 'low').period}. Cameras now send out more tickets than officers write.`,
    bar: (a) => part(f(a, 'now').value + f(a, 'cameras').value, f(a, 'cameras').value, 'count', 'From cameras', 'From officers', `The width of this page is all the tickets that officers and traffic cameras gave drivers in ${f(a, 'now').period}. The blue part is the **${f(a, 'cameras').display}** that came from cameras.`),
  },
  'are-traffic-cameras-about-safety-or-money': {
    quick: (a) => `They bring in money and can slow drivers down. The state estimates that {measured} cameras in {sixteen} cities had about {left} each left after costs in ${f(a, 'left').period}. Whether they prevent crashes here isn't settled.`,
    bar: (a) => part(f(a, 'collected').value, f(a, 'left').value, 'usd', 'Left for the city', 'What it cost to run', `The width of this page is **${f(a, 'collected').display}**, the state's estimate of what the average traffic camera collected in fines in ${f(a, 'collected').period}. It covers ${f(a, 'measured').display} cameras in ${f(a, 'sixteen').display} cities. The blue part is what was left after costs.`),
  },
  'are-students-doing-better': {
    key: ['english_now', 'math_now'], quick: 'Spending per student rose {spending_up} after inflation, and state test scores fell.',
    bar: (a) => ({
      total: 100, rest: [words(100 - f(a, 'math_now').value, 'percent'), 'Did not meet the standard'],
      slices: [{ value: f(a, 'math_now').value, label: 'Met the standard', answer: true, tip: [f(a, 'math_now').display, 'Met the state math standard'] }],
      caption: `The width of this page is **every student tested in math** in spring 20${f(a, 'math_now').period.slice(-2)}. The ${f(a, 'math_now').display} who met the state standard are blue.`,
    }),
  },
  'homelessness-spending': {
    key: ['count_up'], quick: (a) => `Outside King County the count rose {count_up} from ${f(a, 'count_up').period}.`,
    bar: (a) => {
      const now = f(a, 'outside_now'), then = f(a, 'outside_then'), since = then.period.slice(-4);
      return part(now.value, now.value - then.value, 'count', `More people than in ${since}`, `As many people as in ${since}`, `The width of this page is **${now.display} people**, everyone counted as homeless outside King County on one night in ${now.period}. The blue part is how many more that is than in ${since}.`);
    },
  },
  'who-raised-my-property-tax': {
    quick: "They took {schools} cents of every extra dollar.",
    bar: (a) => {
      const all = drawn(a, 'added').series[0].points;
      return { total: 100, caption: `The width of this page is **every extra dollar** of property tax billed in ${f(a, 'schools').period.slice(-4)} compared with ${f(a, 'schools').period.slice(0, 4)}. The part for schools is blue.`, slices: all.map((p) => ({ value: p.value, label: p.label, answer: p.highlight, tip: [`${words(p.value, 'count')} cents`, p.label] })) };
    },
  },
  'why-road-projects-cost-more': {
    key: ['added'], quick: "Construction costs rose much faster than everyday inflation, and the state's early estimates were too low.",
    bar: (a) => part(f(a, 'now').value, f(a, 'added').value, 'usd', 'More than first planned', 'First planned', `The width of this page is **${f(a, 'now').display}**, what lawmakers plan to spend on four big highway projects, as of ${f(a, 'now').period}. The blue part is how much more that is than in ${f(a, 'then').period}.`),
  },
  'why-school-bonds-fail': {
    key: ['lost_majority'], quick: 'A bond needs {bond_rule} yes votes. Since 2010, {lost_majority} of {votes} won a majority and still failed.',
    bar: (a) => part(f(a, 'votes').value, f(a, 'lost_majority').value, 'count', 'Won a majority and failed', 'Every other bond vote', `The width of this page is **${f(a, 'votes').display} school bond votes**, every one on file from ${f(a, 'votes').period}. The ${f(a, 'lost_majority').display} that won a majority and still failed are blue.`),
  },
  'state-budget-what-it-pays-for': {
    key: ['federal_cents'], take: 'cents',
    quick: 'About half is state taxes. Nearly half goes to health coverage and public schools.',
    bar: (a) => part(f(a, 'total').value, f(a, 'general').value, 'usd', "The state's main account", 'Federal money and money set aside for one use', `The width of this page is **${f(a, 'total').display}**, the state's budget for day-to-day services from ${f(a, 'total').period}. The main account, which is mostly state taxes, is blue.`),
  },
  'taxes-and-paychecks': {
    quick: 'Since 2019 they come out about even.',
    bar: (a) => part(f(a, 'income').value, f(a, 'taxes').value, 'usd', 'State taxes', 'The rest of their income', `The width of this page is **${f(a, 'income').display}**, all the income of Washington residents from ${f(a, 'income').period}. State taxes are blue.`),
  },
  'what-tax-breaks-cost': {
    quick: 'They save people and businesses about {savings} a year in state taxes. Ending them all would bring in much less, about {repeal}.',
    bar: (a) => part(f(a, 'savings').value, f(a, 'repeal').value, 'usd', 'What ending them would bring in', "What the state couldn't collect", `The width of this page is **${f(a, 'savings').display}**, what tax breaks save people and businesses in state taxes from ${f(a, 'savings').period}. The blue part is what the state expects it could collect if it ended them all.`),
  },
  'are-taxes-high-in-washington': {
    quick: 'About in the middle as a share of income, number {rank} of the 50 states. Higher per person, at number {rank_person}.',
    bar: (a) => part(1000, f(a, 'wa_income').value, 'usd', 'State and local taxes', 'The rest of the income', `The width of this page is **$1,000** of income in Washington. The blue part is what state and local taxes took in the ${f(a, 'wa_income').period.replace('Year', 'year')}: ${f(a, 'wa_income').display}.`),
  },

  /* ---------- the short ones ---------- */
  'who-the-state-pays-most': {
    bar: (a) => ({ ...checkbook(a.charts.top.series[0].points[0].label), caption: `The width of this page is **${paymentYear()[1].display}**, every payment in the state's checkbook from ${f(a, 'molina').period}. Molina's part is blue.` }),
  },
  /* Payouts only. Money going into the fund is a different thing and never shares a chart or a bar with them. */
  'what-lawsuits-cost-the-state': {
    quick: '{payouts} in 2026, {times} what it paid in 2022. Most of it was for people who say the state failed to protect them as children.',
    bar: (a) => {
      const years = a.charts.payouts.series[0].points, total = years.reduce((n, p) => n + p.value, 0), last = years.at(-1)!;
      return {
        total, caption: `The width of this page is **${words(total)}**, every settlement and judgment the state reported from ${years[0].label} to ${last.label}, by the year ending in June. The last year is blue.`,
        slices: years.map((p) => ({ value: p.value, label: p.label, answer: p === last, tip: [exact(p.value), `Paid out in ${p.label}`, share(p.value, total)] })),
      };
    },
  },
  'where-property-tax-goes': {
    key: ['schools'], quick: 'They get {cents} cents of every dollar.',
    bar: (a) => fromChart(a, 'shares', 0, `The width of this page is **${f(a, 'bill').display}**, the average ${f(a, 'bill').period} property tax bill on a home valued at $500,000. The part for schools is blue.`),
  },
  'city-spending-per-resident': {
    key: ['typical'],
    quick: 'The typical larger city spent {typical} for each resident in 2024. Most that spend far more pay for fire crews, or serve many people who live elsewhere.',
    bar: (a) => part(f(a, 'seattle').value, f(a, 'typical').value, 'usd_per_person', 'The typical larger city', 'How much more Seattle spent', `The width of this page is **${f(a, 'seattle').display}**, what Seattle spent for each resident in ${f(a, 'seattle').period}, not counting utilities. What the typical larger city spent is blue.`),
  },
  'school-reserves': {
    key: ['under'],
    quick: 'Costs grew faster than the money coming in. {under} districts have less than a month saved.',
    charts: {
      history: () => ({ noun: 'School year' }), size: () => ({ noun: 'Size of district' }), reasons: () => ({ noun: 'Reason' }),
      neighbors: line('Kennewick', { noun: 'School year', suffix: ' days' }),
    },
    bar: (a) => part(f(a, 'all').value, f(a, 'under').value, 'count', 'Districts with less than a month of savings', 'Districts with more', `The width of this page is the state's **${f(a, 'all').display} school districts**. The ${f(a, 'under').display} with less than a month of savings are blue.`),
  },
  'school-spending-per-student': {
    quick: 'Seattle spent {seattle} for each student and Yakima {yakima}.',
    charts: { uses: blue('Teaching') },
    bar: (a) => fromChart(a, 'uses', 0, `The width of this page is **${f(a, 'statewide').display}**, the average cost of a year of school for one student. Teaching is blue.`),
  },
  'fewer-students-more-spending': {
    quick: 'Spending rose {spending_up}, and inflation was {inflation}.',
    charts: { change: line('Spending', { plus: true, noun: 'School year' }) },
    bar: (a) => part(f(a, 'spending_added').value, (f(a, 'spending_added').value * f(a, 'teaching_cents').value) / 100, 'usd', 'Teaching and school activities', 'Everything else', `The width of this page is **${f(a, 'spending_added').display}**, how much yearly school spending grew from ${f(a, 'spending_added').period}. Teaching is blue.`),
  },
};

/* An answer the site has not been told about still works: its first figure is blue and it has no bar. */
const chosen = (slug: string): Partial<Choices> => choices[slug] ?? {};
/** The word or two an answer opens with, such as "No. ". It goes in front of `quick`. */
const opening = (a: Answer) => { const [first] = sentences(a.answer); return first.length < 40 && !first.includes('{') ? `${first} ` : ''; };

/* A choice names figures and charts in an answer file. Those files change, so check every name before
   anything is drawn. A name that is gone would leave a hole in a page without a word. */
{
  const wrong: string[] = [], names = (text: string) => [...text.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => m[1]), say = (list: string[]) => list.map((k) => `{${k}}`).join(', ') || 'no figures';
  for (const [slug, c] of Object.entries(choices)) {
    const a = answers().find((x) => x.slug === slug);
    if (!a) { wrong.push(`There is no answer called ${slug}. Take its entry out of choices.`); continue; }
    const open = names(a.answer);
    for (const k of c.key ?? []) if (!open.includes(k)) wrong.push(`${slug}: the blue figure "${k}" is not in the opening of the page, so the short answer would be empty. The opening has ${say(open)}. Name one of those in \`key\`, or leave \`key\` out to use the first.`);
    const quick = typeof c.quick === 'function' ? c.quick(a) : c.quick ?? '', opens = opening(a).replace(/[.!?] $/, '');
    if (opens && quick.startsWith(opens)) wrong.push(`${slug}: \`quick\` begins with "${opens}", which the site already puts in front of it. Take it out.`);
    for (const k of names(quick)) if (!a.figures[k]) wrong.push(`${slug}: \`quick\` uses {${k}}, and the page has no figure by that name.`);
    for (const id of Object.keys(c.charts ?? {})) if (!a.charts[id]) wrong.push(`${slug}: there is no chart called "${id}". It has ${Object.keys(a.charts).join(', ')}.`);
  }
  for (const slug of GROUPS.flatMap((g) => g.slugs)) if (!answers().some((a) => a.slug === slug)) wrong.push(`There is no answer called ${slug}. Take it out of GROUPS.`);
  if (wrong.length) throw new Error(`site/src/answers.ts no longer matches the answers:\n${wrong.map((w) => `  - ${w}`).join('\n')}`);
}

export const keys = (a: Answer) => chosen(a.slug).key ?? [a.answer.match(/\{([a-z0-9_]+)\}/)![1]];

/** The whole answer, or just enough of it to stand alone in a list. */
export const answerParts = (a: Answer, brief = false): Part[] =>
  parts(brief ? shortAnswer(a, keys(a)) : a.answer, a.figures, keys(a), chosen(a.slug).take);

/** The answer in a few words, or in its first sentences when nobody has written a shorter one. */
export const quickParts = (a: Answer): Part[] => {
  const opens = opening(a), own = chosen(a.slug).quick, text = own && opens + (typeof own === 'string' ? own : own(a)), named = text?.match(/\{([a-z0-9_]+)\}/g)?.map((k) => k.slice(1, -1)) ?? [];
  if (!text) return answerParts(a, true);
  return parts(text, a.figures, named.some((k) => keys(a).includes(k)) ? keys(a) : named.slice(0, 1), chosen(a.slug).take);
};

export const answerText = (a: Answer, brief = false) => plain(answerParts(a, brief));

export const answerBar = (a: Answer): MoneyBar | undefined => chosen(a.slug).bar?.(a);

/** A chart from an answer file with its text filled in and the site's choices applied. */
export function drawn(a: Answer, id: string): Chart {
  const raw = a.charts[id], change = chosen(a.slug).charts?.[id]?.(raw, a) ?? {}, chart = { ...raw, ...change };
  const say = (text = '') => plain(parts(text, a.figures));
  const marked = chart.series.some((s) => s.points.some((p) => p.highlight || p.named));
  /* Mark the bar the answer talks about when the file does not mark one. */
  const said = [...a.answer.matchAll(/\{([a-z0-9_]+)\}/g)].map((m) => a.figures[m[1]].value);
  const series = marked || chart.kind === 'lines' ? chart.series : chart.series.map((s) => ({ ...s, points: s.points.map((p, i, all) => ({ ...p, highlight: said.includes(p.value) && !(chart.kind === 'steps' && (!i || i === all.length - 1)) })) }));
  return { ...chart, series, title: say(raw.title), note: say(raw.note), ...(raw.callouts && { callouts: raw.callouts.map((c) => ({ ...c, text: say(c.text) })) }) };
}

/** Related answers first, then others on the same topic, then the rest, so there are always three. */
export function related(a: Answer, count = 3): Answer[] {
  const others = (isNational(a) ? nationalAnswers() : answers()).filter((b) => b.slug !== a.slug && !a.related.includes(b.slug));
  return [...a.related.map(answer), ...others.filter((b) => b.topic === a.topic), ...others.filter((b) => b.related.includes(a.slug)), ...others]
    .filter((b, i, all) => all.findIndex((c) => c.slug === b.slug) === i).slice(0, count);
}
