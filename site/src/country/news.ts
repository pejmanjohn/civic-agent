/* What opens the page of a place that has a record of its own: the one thing to know, one picture of it, and
   the page of the document it is printed on. All of it comes from the record's folder while the site is built.
   A place whose record sits in a statewide file has no folder, so its page opens with the number on its card. */
import { chartHtml, describe, type Chart } from '../charts/index.ts';
import { rows } from './db.ts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readers } from './credits.ts';
import { docName, find, folders, github, web, type Source } from './sources.ts';
import type { Held, News, RecordId } from './types.ts';
import { grid } from './votes.ts';
import { blue, called, day, esc, its, upper } from './words.ts';

const MOST = 25, count = (s: string) => s.trim().split(/\s+/).length, TALLY = /\b(\d{1,3}) to (\d{1,3})\b/;
/** The line a contributor wrote, and what in the folder it is about. A line that is missing or too long is left out, and the page opens the plain way. */
export interface Headline { question: string; answer: string; measure?: string; category?: string; entry?: string }
const read = new Map<string, Headline | undefined>();
export function headlineOf(s: Source): Headline | undefined {
  if (!read.has(s.id)) {
    const h = s.meta.headline, ok = h && typeof h.asks === 'string' && typeof h.answers === 'string' && h.asks.length < 130 && count(h.answers) <= MOST;
    read.set(s.id, ok ? { question: h.asks, answer: h.answers, ...about(s, h.answers) } : undefined);
  }
  return read.get(s.id);
}
/** The figure or the vote that an answer's numbers come from. A number that several rows share means the one that names what it is for. */
function about(s: Source, answer: string): Pick<Headline, 'measure' | 'category' | 'entry'> {
  const votes = TALLY.exec(answer);
  if (votes) for (const e of s.entries) { const t = TALLY.exec(e.text); if (t && [t[1], t[2]].sort().join() === [votes[1], votes[2]].sort().join()) return { entry: e.id }; }
  const mine = s.figures.filter((f) => f.place === s.place), last = mine.map((f) => f.period).sort().at(-1), now = mine.filter((f) => f.period === last).sort((a, b) => Number(a.category === '') - Number(b.category === ''));
  for (const [, digits, word] of answer.matchAll(/\$?(\d[\d,]*(?:\.\d+)?)%?(?: (thousand|million|billion))?/g)) {
    const by = { thousand: 1e3, million: 1e6, billion: 1e9 }[word ?? ''] ?? 1, places = digits.split('.')[1]?.length ?? 0, said = Number(digits.replaceAll(',', ''));
    const hit = /^(19|20)\d\d$/.test(digits) ? undefined : now.find((f) => (Math.abs(Number(f.value)) / by).toFixed(places) === said.toFixed(places));
    if (hit) return { measure: hit.measure, category: hit.category };
  }
  return { measure: Object.keys(s.meta.measures ?? {})[0], category: '' };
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
  const h = headlineOf(s), m = h?.measure ? s.meta.measures?.[h.measure] : undefined;
  if (!h || !m) return undefined;
  const mine = s.figures.filter((f) => f.measure === h.measure && f.place === s.place), rate = m.unit === 'percent' && isRate(m.label), small = rate && mine.every((f) => Number(f.value) < 1), size = (f: Source['figures'][number]) => Number(f.value) * (small ? 100 : 1), unit = small ? 'cents' : rate ? 'usd_per_1000_av' : m.unit === 'usd' || m.unit === 'percent' ? m.unit : 'count';
  const line = mine.filter((f) => f.category === (h.category ?? '')).sort((a, b) => a.period.localeCompare(b.period)).slice(-10), last = line.at(-1)?.period;
  if (!last) return undefined;
  const { label } = m, dated = (y: string) => (label.includes(y) ? label : `${label}, ${y}`);
  if (line.length > 2) return {
    kind: 'columns', unit, noun: 'Year', title: h.category ? `${split(h.category)[0]}, year by year` : rate ? `${label} for each $100 of taxable value` : `${label}, year by year`, note: `${h.category ? `${label}. ` : ''}${rate ? `${small ? 'Cents' : 'Dollars'} for each $100 of taxable value.` : ''}`.trim(),
    series: [{ name: label, points: line.map((f) => ({ label: yearOf(f.period, s.meta.year_ends), value: size(f), highlight: f.period === last })) }],
  };
  const all = mine.filter((f) => f.period === last && f.category && Number(f.value) > 0).sort((a, b) => Number(b.value) - Number(a.value));
  if (all.length < 3) return undefined;
  return {
    kind: 'bars', unit, noun: 'What for', title: dated(yearOf(last, s.meta.year_ends)), note: all.length > 8 ? `The 8 largest of ${all.length}.` : '',
    series: [{ name: label, points: all.slice(0, 8).map((f) => { const [name, own] = split(f.category); return { label: name, sub: own || undefined, value: size(f), highlight: f.category === h.category }; }) }],
  };
}
const drawn = (c: Chart) => `<div class="plot" data-chart="${c.kind}" role="group" aria-label="${esc(describe(c))}">${chartHtml(c)}</div>`;

/** The picture, as finished HTML. A vote is drawn with everyone's name. A small one stands beside two others. */
export function picture(s: Source, small = false): string {
  /* These records name only those who didn't vote yes, so the grid would leave most of the council out. council.ts draws them. */
  if (s.meta.adapter) return '';
  const h = headlineOf(s), e = h?.entry ? s.entries.find((x) => x.id === h.entry) : undefined;
  if (e) return grid([{ ...e, id: e.id, date: e.date, title: e.title, text: e.text }], { small: true });
  const c = chartOf(s);
  return c ? `<figure class="fig${small ? ' small' : ''}"><figcaption>${esc(c.title)}</figcaption>${drawn({ ...c, compact: small })}${small ? '' : `<div class="src"><p>${esc([c.note, s.meta.measures?.[h!.measure!]?.definition].filter(Boolean).join(' '))}</p></div>`}</figure>` : '';
}

/** "Page 53 of Boise's 2027 budget book. Found there by a machine, and read again by a second agent." The first half opens the page. */
export function printed(s: Source, measure = headlineOf(s)?.measure, category = headlineOf(s)?.category ?? '', entry = headlineOf(s)?.entry): string {
  const docs = s.proof.documents ?? [], open = (id: string, page?: number) => { const url = web(docs.find((d) => d.id === id)?.url); return url && page ? `${url}#page=${page}` : url; }, again = readers(s.id).length > 0;
  const say = (url: string, page: number | undefined, doc: string, how: string) => `<a href="${esc(url)}">${page ? `Page ${page} of ` : ''}${esc(page ? doc : upper(doc))}</a>. ${how}${how && again ? `, and read again by a second agent` : again ? 'Read again by a second agent' : ''}${how || again ? '.' : ''}`;
  const [home] = rows<{ name: string }>('SELECT name FROM places WHERE id = ?', s.place), whose = its(called(home?.name ?? s.meta.publisher));
  if (entry) {
    const e = s.entries.find((x) => x.id === entry), page = Number(/\bpage (\d+)/i.exec(e?.where ?? '')?.[1]) || undefined, url = e && (open(e.doc, page) ?? web(e.url));
    return e && url ? say(url, page, `the ${/^minutes/.test(e.doc) ? 'minutes' : 'record'} of ${day(e.date)}`, 'Found there by a machine') : '';
  }
  const last = s.figures.filter((f) => f.measure === measure && f.category === category).map((f) => f.period).sort().at(-1);
  const c = (s.proof.checks ?? []).find((x) => x.measure === measure && (x.category ?? '') === category && x.period === last) ?? (category ? undefined : (s.proof.totals ?? []).find((x) => x.adds_up?.measure === measure && x.adds_up?.period === last)), url = c && open(c.doc, c.page);
  if (!c || !url) return '';
  const [kind, year] = docName(s, c.doc).split(', ');
  return say(url, c.page, /^(?:Document|Data file)$/.test(kind!) ? `the official ${kind!.toLowerCase()}` : `${whose} ${year ? `${year} ` : ''}${kind.toLowerCase()}`, 'Found there by a machine');
}

/** Who added each record that is here, and a picture of its document when there is one in public/covers. */
export const dressed = (held: Partial<Record<RecordId, Held>>) => Object.fromEntries(Object.entries(held).map(([r, h]) => {
  const id = h.href.slice(1), cover = `/covers/${id.replaceAll('/', '__')}.webp`, s = id.includes('#') ? undefined : find(id);
  return [r, { ...h, by: github(s?.meta.added_by), cover: existsSync(join(import.meta.dirname, '../../public', cover)) || existsSync(join('public', cover)) ? cover : undefined }];
})) as Partial<Record<RecordId, Held>>;

/** The records in a place's own folders that say the one thing to know, the place's best first. When a council meets next isn't one of them, because it is over by the time somebody reads it. */
export function newsOf(place: string, small = false): News[] {
  return folders(place).filter((id) => id.slice(0, id.lastIndexOf('/')) === place).flatMap((id) => {
    const s = find(id)!, h = s.meta.adapter ? undefined : headlineOf(s);
    return h && rows('SELECT 1 FROM sources WHERE id = ?', id).length ? [{ question: curl(h.question), answer: blue(curl(h.answer)), href: `/${id}`, title: called(s.meta.title), printed: printed(s), picture: picture(s, small) }] : [];
  });
}
const curl = (s: string) => s.replace(/(\w)'/g, '$1’');
