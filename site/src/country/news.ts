/* What opens the page of a place that has a record of its own: the one thing to know, one picture of it, and
   the page of the document it is printed on. All of it comes from the record's folder while the site is built.
   A place whose record sits in a statewide file has no folder, so its page opens with the number on its card. */
import { chartHtml, describe, type Chart } from '../charts/index.ts';
import { rows } from './db.ts';
import { find, folders, web, type Meta, type Source } from './sources.ts';
import type { News } from './types.ts';
import { grid } from './votes.ts';
import { blue, called, day, esc } from './words.ts';

const MOST = 25, count = (s: string) => s.trim().split(/\s+/).length;
/** The line a contributor writes. A line that is missing or too long is left out, and the page opens the plain way. */
export function headlineOf({ headline: h }: Meta) {
  return h && typeof h.question === 'string' && typeof h.answer === 'string' && h.question.length < 130 && count(h.answer) <= MOST ? h : undefined;
}

/** "2027", or "2026-27" for a year that ends in June. */
export function yearOf(period: string, ends = ''): string {
  const [, y] = /^FY(\d{4})$/.exec(period) ?? [];
  return !y ? period : /^0[1-6]/.test(ends) ? `${Number(y) - 1}-${y.slice(2)}` : y;
}
/** "Police, fire and 911 (Public Safety)" is the plain name and then the government's own. */
export const split = (name: string): [string, string] => { const [, plain, own] = /^(.+?) \(([^()]+)\)$/.exec(name) ?? []; return plain ? [plain, own] : [name, '']; };

const isRate = (label: string) => /tax rate/i.test(label);
/** The chart behind a headline: the same thing year by year, or everything else beside it when there is one year. */
export function chartOf(s: Source): Chart | undefined {
  const h = headlineOf(s.meta), m = h?.measure ? s.meta.measures?.[h.measure] : undefined;
  if (!h || !m) return undefined;
  const mine = s.figures.filter((f) => f.measure === h.measure && f.place === s.place), rate = m.unit === 'percent' && isRate(m.label), unit = rate ? 'usd_per_1000_av' : m.unit === 'usd' || m.unit === 'percent' ? m.unit : 'count';
  const line = mine.filter((f) => f.category === (h.category ?? '')).sort((a, b) => a.period.localeCompare(b.period)).slice(-10), last = line.at(-1)?.period;
  if (!last) return undefined;
  const { label } = m, dated = (y: string) => (label.includes(y) ? label : `${label}, ${y}`);
  if (line.length > 2) return {
    kind: 'columns', unit, noun: 'Year', title: h.category ? `${split(h.category)[0]}, year by year` : `${label}, year by year`, note: `${h.category ? `${label}. ` : ''}${rate ? 'Dollars for each $100 of property value.' : ''}`.trim(),
    series: [{ name: label, points: line.map((f) => ({ label: yearOf(f.period, s.meta.year_ends), value: Number(f.value), highlight: f.period === last })) }],
  };
  const all = mine.filter((f) => f.period === last && f.category && Number(f.value) > 0).sort((a, b) => Number(b.value) - Number(a.value));
  if (all.length < 3) return undefined;
  return {
    kind: 'bars', unit, noun: 'What for', title: dated(yearOf(last, s.meta.year_ends)), note: all.length > 8 ? `The 8 largest of ${all.length}.` : '',
    series: [{ name: label, points: all.slice(0, 8).map((f) => { const [name, own] = split(f.category); return { label: name, sub: own || undefined, value: Number(f.value), highlight: f.category === h.category }; }) }],
  };
}
const drawn = (c: Chart) => `<div class="plot" data-chart="${c.kind}" role="group" aria-label="${esc(describe(c))}">${chartHtml(c)}</div>`;

/** The picture, as finished HTML. A vote is drawn with everyone's name. A small one stands beside two others. */
export function picture(s: Source, small = false): string {
  const h = headlineOf(s.meta), e = h?.entry ? s.entries.find((x) => x.id === h.entry) : undefined;
  if (e) return grid([{ ...e, id: e.id, date: e.date, title: e.title, text: e.text }], { small: true });
  const c = chartOf(s);
  return c ? `<figure class="fig${small ? ' small' : ''}"><figcaption>${esc(c.title)}</figcaption>${drawn({ ...c, compact: small })}${c.note && !small ? `<div class="src"><p>${esc(c.note)}</p></div>` : ''}</figure>` : '';
}

/** Where the headline's number or vote is printed, as a link that opens the document on that page. */
function printed(s: Source): string {
  const h = headlineOf(s.meta)!, docs = s.proof.documents ?? [], open = (id: string, page?: number) => { const url = web(docs.find((d) => d.id === id)?.url); return url && page ? `${url}#page=${page}` : url; };
  if (h.entry) {
    const e = s.entries.find((x) => x.id === h.entry), page = Number(/\bpage (\d+)/i.exec(e?.where ?? '')?.[1]) || undefined, url = e && (open(e.doc, page) ?? web(e.url));
    return e && url ? `Printed in the <a href="${esc(url)}">${/^minutes/.test(e.doc) ? 'minutes' : 'record'} of ${day(e.date)}${page ? `, page ${page}` : ''}</a>.` : '';
  }
  const last = s.figures.filter((f) => f.measure === h.measure && f.category === (h.category ?? '')).map((f) => f.period).sort().at(-1);
  const c = (s.proof.checks ?? []).find((x) => x.measure === h.measure && (x.category ?? '') === (h.category ?? '') && x.period === last) ?? (h.category ? undefined : (s.proof.totals ?? []).find((x) => x.adds_up?.measure === h.measure && x.adds_up?.period === last)), url = c && open(c.doc, c.page);
  return c && url ? `Printed as “${esc(c.as_printed)}” on <a href="${esc(url)}">${c.page ? `page ${c.page} of the document` : 'the official page'}</a>.` : '';
}

/** The records in a place's own folders that say the one thing to know, the place's best first. */
export function newsOf(place: string, small = false): News[] {
  return folders(place).filter((id) => id.slice(0, id.lastIndexOf('/')) === place).flatMap((id) => {
    const s = find(id)!, h = headlineOf(s.meta);
    return h && rows('SELECT 1 FROM sources WHERE id = ?', id).length ? [{ question: curl(h.question), answer: blue(curl(h.answer)), href: `/${id}`, title: called(s.meta.title), printed: printed(s), picture: picture(s, small) }] : [];
  });
}
const curl = (s: string) => s.replace(/(\w)'/g, '$1’');
