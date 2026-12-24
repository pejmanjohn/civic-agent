/* Two to four places of one kind, side by side. From rows of figures to sentences, warnings, a table and
   a chart. Runs in the build for the pair the page opens with, and in the browser for the rest. */
import { esc } from '../charts/base.ts';
import type { Chart } from '../charts/types.ts';
import { list, words, type Unit } from './format.ts';
import type { Part } from './text.ts';

export const UTILITIES = new Set(['Storm drainage', 'Cable and internet', 'Electric or gas utility', 'Water', 'Sewer and reclaimed water', 'Garbage and recycling', 'Combined utilities', 'Irrigation and reclamation']);

export type CompareKind = 'city' | 'county' | 'school';
export interface CompareYear {
  year: string; early?: true; wrong?: true;
  people: number; all: number; core: number;
  /** Spending per person by service. A service that is not here has no figure. */
  each: Record<string, number>;
  /** Services that moved more than fourfold from the year before. */
  jumped?: string[];
}
export interface ComparePlace { slug: string; name: string; kind: CompareKind; type?: string; years: CompareYear[] }
export interface Choice { kind: CompareKind; places: ComparePlace[]; year: string; utilities: boolean; show: string }

export const TOTAL = 'Everything';
const WORDS = { city: { one: 'resident', unit: 'usd_per_person', href: '/wa/', many: 'places' }, county: { one: 'resident', unit: 'usd_per_person', href: '/wa/', many: 'counties' }, school: { one: 'student', unit: 'usd_per_student', href: '/wa/schools/', many: 'schools' } } as const;
export const wordsFor = (kind: CompareKind) => WORDS[kind];
const at = (p: ComparePlace, year: string) => p.years.find((y) => y.year === year && !y.wrong);
const low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1), count = (v: number) => words(v, 'count');
/** Names as they read in a sentence. */
export const say = (p: ComparePlace) => p.name.replace(/ School District(?= \(|$)/, '');

/** Years when every place has a figure, oldest first. */
export const shared = (places: ComparePlace[]) => places[0].years.map((y) => y.year).filter((y) => places.every((p) => at(p, y)));
/** The last shared year with complete reports, or the last shared year. */
export function bestYear(places: ComparePlace[]): string | undefined {
  const both = shared(places);
  return both.filter((y) => places.every((p) => !at(p, y)!.early)).at(-1) ?? both.at(-1);
}

export interface Compared { answer: Part[]; refused: boolean; /** A year that works, when this one does not. */ instead?: string; notes: string[]; widest?: Part[]; table?: string; chart?: Chart; services: string[] }

export function compare({ kind, places, year, utilities, show }: Choice): Compared {
  const w = WORDS[kind], unit: Unit = w.unit, money = (v: number) => words(v, unit), have = places.map((p) => ({ p, y: at(p, year) })), without = have.filter((h) => !h.y).map((h) => h.p);
  const total = (y: CompareYear) => (utilities ? y.all : y.core), names = [...new Set(places.flatMap((p) => p.years.flatMap((y) => Object.keys(y.each))))].filter((s) => utilities || !UTILITIES.has(s)).sort();
  if (without.length) {
    const wrong = without.filter((p) => p.years.some((y) => y.year === year && y.wrong));
    const both = bestYear(places);
    return {
      refused: true, instead: both, services: names, chart: overTime(places, utilities, show, kind),
      answer: [{ text: `We cannot compare them for ${year}. ${wrong.length ? `The figure ${list(wrong.map(say))} filed for that year looks like a mistake.` : `${list(without.map(say))} ${without.length > 1 ? 'have' : 'has'} no figures for that year.`}` }],
      notes: [both ? `They all have figures for ${both}.` : 'There is no year when all of them reported.'],
    };
  }
  const now = have.map((h) => ({ p: h.p, y: h.y! })), ranked = [...now].sort((a, b) => total(b.y) - total(a.y)), [most, least] = [ranked[0], ranked.at(-1)!], ratio = total(most.y) / total(least.y), sizes = now.map((n) => n.y.people), spread = Math.max(...sizes) / Math.min(...sizes);
  const scope = kind === 'school' ? '' : utilities ? ', counting utilities' : ', not counting utilities';
  const twins = now.length === 2 && spread < 1.05 ? ` They have ${spread === 1 ? 'the same' : 'almost the same'} number of ${w.one}s.` : '';
  const answer: Part[] = now.length === 2
    ? ratio < 1.02
      ? [{ text: 'They spent about the same: ' }, { text: money(total(most.y)), n: true }, { text: ` per ${w.one} in ${say(most.p)} and ${money(total(least.y))} in ${say(least.p)} in ${year}${scope}.${twins}` }]
      : [{ text: `${say(most.p)} spent ` }, { text: money(total(most.y)), n: true }, { text: ` per ${w.one} in ${year}${scope}. ${ratio >= 1.9 ? `That is ${ratio < 2.1 ? 'about twice' : `${ratio.toFixed(1).replace(/\.0$/, '')} times`} as much as ${say(least.p)} at ${money(total(least.y))}.` : `${say(least.p)} spent ${money(total(least.y))}.`}${twins}` }]
    : [{ text: `${say(most.p)} spent the most, ` }, { text: money(total(most.y)), n: true }, { text: ` per ${w.one} in ${year}${scope}. ${say(least.p)} spent the least, ${money(total(least.y))}.` }];

  /* ---------- services ---------- */
  const rows = [...new Set(now.flatMap((n) => Object.keys(n.y.each)))].filter((s) => utilities || !UTILITIES.has(s)).map((service) => ({ service, values: now.map((n) => n.y.each[service] as number | undefined) }))
    .filter((r) => r.values.some((v) => v !== undefined && Math.abs(v) >= 0.5)).sort((a, b) => Math.max(...b.values.map((v) => v ?? 0)) - Math.max(...a.values.map((v) => v ?? 0)));
  /* General government is a line costs move in and out of, so a gap there may be bookkeeping. */
  const full = rows.filter((r) => r.values.every((v) => v !== undefined && v > 0) && !/^(General government|Shared public works|Other business|Not assigned)/.test(r.service)), gap = (r: (typeof rows)[number]) => Math.max(...r.values.map((v) => v!)) - Math.min(...r.values.map((v) => v!));
  const top = [...full].sort((a, b) => gap(b) - gap(a))[0], widest: Part[] | undefined = top && gap(top) >= 1 ? (() => {
    const hi = top.values.indexOf(Math.max(...top.values.map((v) => v!))), lo = top.values.indexOf(Math.min(...top.values.map((v) => v!)));
    return [{ text: `On ${low(top.service)}. ${say(now[hi].p)} spent ` }, { text: `${money(gap(top))} more`, n: true }, { text: ` per ${w.one} than ${say(now[lo].p)}.` }];
  })() : undefined;

  /* ---------- what could mislead ---------- */
  const blanks = now.map((n, i) => ({ name: say(n.p), missing: rows.filter((r) => r.values[i] === undefined && r.values.some((v) => (v ?? 0) >= 10)).map((r) => low(r.service)) })).filter((b) => b.missing.length), some = (l: string[]) => (l.length > (now.length > 2 ? 2 : 4) ? `${l.slice(0, now.length > 2 ? 1 : 3).join(', ')} and ${l.length - (now.length > 2 ? 1 : 3)} more services` : list(l));
  const tiny = now.filter((n) => n.y.people < (kind === 'school' ? 150 : 1000)), biggest = now.reduce((a, b) => (b.y.people > a.y.people ? b : a)), smallest = now.reduce((a, b) => (b.y.people < a.y.people ? b : a));
  const mixed = kind === 'school' && new Set(places.map((p) => p.type)).size > 1, swung = now.filter((n) => n.y.jumped?.some((s) => (n.y.each[s] ?? 0) >= 5 && (utilities || !UTILITIES.has(s))));
  /* The last complete year of the place that stopped reporting first sets the year for all of them. */
  const ends = now.map((n) => ({ p: n.p, end: n.p.years.filter((y) => !y.early && !y.wrong).at(-1)?.year ?? '' })), behind = ends.filter((e) => e.end === year && ends.some((o) => o.end > year));
  const notes = [
    behind.length ? `${list(behind.map((e) => say(e.p)))} ${behind.length > 1 ? 'have' : 'has'} no complete figures after ${year}, so this is the latest year we can compare.` : '',
    blanks.length ? `${blanks.map((b) => `${b.name} has no figure for ${some(b.missing)}`).join('. ')}. That is not zero. ${kind === 'school' ? 'The cost may be under another line.' : 'A separate district, the county or a contract may pay for it, or it may be under another line.'}` : '',
    kind === 'city' && now.every((n) => !(n.y.each['Fire and emergency medical services'] >= 1)) ? `${now.length === 2 ? 'Neither' : 'None of them'} reported spending on fire service. Separate fire districts cover much of the state.` : '',
    kind !== 'school' && utilities ? `Utilities are counted here, and customers pay for most of that through their bills. ${list(now.map((n) => `${money(n.y.all - n.y.core)} of the ${say(n.p)} figure`))} is utilities.` : '',
    spread >= 5 ? `${say(biggest.p)} has ${spread >= 20 ? count(spread) : spread.toFixed(1).replace(/\.0$/, '')} times as many ${w.one}s as ${say(smallest.p)}. Places that far apart in size do different jobs, so a gap here may not mean much.` : '',
    tiny.length ? `${list(tiny.map((n) => `${say(n.p)} has ${count(n.y.people)} ${w.one}s`))}. In a place that small, one project can move the figure a long way. Look at the years below before you decide anything.` : '',
    now.some((n) => n.y.early) ? `Reports for ${year} are early and can still change.` : '',
    swung.length ? `Lines marked with a star changed more than fourfold from the year before. Costs sometimes move from one line to another.` : '',
    kind === 'county' ? 'Everyone in the county is counted, city residents too. Sheriff patrols and county roads mostly serve people outside cities.' : '',
    mixed ? 'These are different kinds of public school. They have different duties and get their money in different ways.' : '',
  ].filter(Boolean);
  return { refused: false, answer, notes, widest, services: names, table: tableOf(now, rows, { kind, utilities, year, top: top?.service }), chart: overTime(places, utilities, show, kind) };
}

const STYLE = ['one', 'two', 'three', 'four'];
function tableOf(now: { p: ComparePlace; y: CompareYear }[], rows: { service: string; values: (number | undefined)[] }[], o: { kind: CompareKind; utilities: boolean; year: string; top?: string }): string {
  const w = WORDS[o.kind], money = (v: number) => words(v, w.unit), max = Math.max(...rows.flatMap((r) => r.values.map((v) => v ?? 0))) || 1;
  const row = (name: string, cells: string[], className = '') => `<div class="ct-row${className}" role="row"><div class="ct-what" role="rowheader">${name}</div>${cells.map((c, i) => `<div class="ct-cell ${STYLE[i]}" role="cell">${c}</div>`).join('')}</div>`;
  const totals = now.map((n) => (o.utilities ? n.y.all : n.y.core)), whole = Math.max(...totals), bar = (share: number) => `<i style="width:${(Math.max(0, share) * 100).toFixed(1)}%"></i>`;
  const line = (r: (typeof rows)[number]) => row(esc(r.service), r.values.map((v, i) => (v === undefined ? '<span class="ct-none">No figure</span>' : `<b>${v > 0 && v < 0.5 ? 'Under $1' : esc(money(v))}${now[i].y.jumped?.includes(r.service) && v >= 5 ? '<span aria-label="changed more than fourfold from the year before">*</span>' : ''}</b>${bar(v / max)}`)), r.service === o.top ? ' ct-top' : '');
  const services = rows.filter((r) => !UTILITIES.has(r.service)), utilities = rows.filter((r) => UTILITIES.has(r.service)), title = `Spending per ${w.one} by service, ${o.year}`;
  return `<div class="ct" role="table" aria-label="${esc(title)}" style="--n:${now.length}"><div class="ct-row ct-head" role="row"><div class="ct-what" role="columnheader"><span class="sr">Service</span></div>${now.map((n, i) => `<div class="ct-cell ${STYLE[i]}" role="columnheader"><a href="${w.href}${esc(n.p.slug)}">${esc(n.p.name)}</a></div>`).join('')}</div>` +
    row(o.kind === 'school' ? 'Students' : 'Residents', now.map((n) => `<b>${count(n.y.people)}</b>`)) +
    row(`Spent per ${w.one}${o.kind === 'school' ? '' : o.utilities ? ', with utilities' : ', without utilities'}`, now.map((_, i) => `<b>${esc(money(totals[i]))}</b>${bar(totals[i] / whole)}`), ' ct-total') +
    `<div class="ct-row ct-group" role="row"><div role="cell">By service</div></div>${services.map(line).join('')}` + (utilities.length ? `<div class="ct-row ct-group" role="row"><div role="cell">Utilities</div></div>${utilities.map(line).join('')}` : '') + '</div>';
}

/** The same places year by year, for all spending or for one service. */
function overTime(places: ComparePlace[], utilities: boolean, show: string, kind: CompareKind): Chart | undefined {
  const w = WORDS[kind], value = (y: CompareYear) => (show === TOTAL ? (utilities ? y.all : y.core) : y.each[show]);
  const series = places.map((p) => ({ name: say(p), points: p.years.filter((y) => !y.wrong && value(y) !== undefined).map((y) => ({ label: y.year, value: Math.round(value(y)! * 100) / 100, ...(y.early ? { partial: true, note: 'early reports that may change' } : {}) })) })).filter((s) => s.points.length > 1);
  if (!series.length) return undefined;
  return {
    kind: 'lines', unit: w.unit, noun: kind === 'school' ? 'School year' : 'Year', lead: say(places[0]), series, source_ids: kind === 'school' ? ['wa/spending-schools'] : ['wa/spending-cities-and-counties', 'wa/about-population'],
    title: `${show === TOTAL ? 'Spending' : `${show}: spending`} per ${w.one} each year${show === TOTAL && kind !== 'school' ? (utilities ? ', with utilities' : ', without utilities') : ''}`, note: 'Not adjusted for inflation.',
  };
}

/** The address for a choice, with nothing in it that the page would pick anyway. */
export function addressOf(c: { kind: CompareKind; slugs: string[]; year?: string; utilities: boolean; show: string }): string {
  const q = [`kind=${c.kind}`, `with=${c.slugs.map(encodeURIComponent).join(',')}`, c.year && `year=${c.year}`, c.utilities && 'utilities=in', c.show !== TOTAL && `show=${encodeURIComponent(c.show)}`].filter(Boolean);
  return `/wa/compare?${q.join('&')}`;
}
