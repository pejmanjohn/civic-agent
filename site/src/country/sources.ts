/* Reads the source folders in places/ while the site is built: what a source says about itself, its numbers
   or its entries, how it is proved, and what was corrected. The format is in docs/format.md. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { price } from '../lib/format.ts';
import { ownRows } from '../../../mcp/src/corrected.ts';
import { isCode } from './official.ts';
import { rows } from './db.ts';
import type { RecordId } from './types.ts';
import { day, num } from './words.ts';

const ROOT = resolve(process.env.CIVIC_PLACES ?? '../places');
type Row = Record<string, string>;
export interface Measure { record: RecordId | 'about'; label: string; unit: string; definition: string; topic?: string }
/** The one thing to know: a question, and its answer in at most 25 words. ./civic check finds its numbers in the folder. */
export interface Headline { asks: string; answers: string }
export interface Meta { title: string; headline?: Headline; publisher: string; url: string; records: string[]; covers: string; leaves_out: string; retrieved: string; updates?: string; measures?: Record<string, Measure>; year_ends?: string; beside?: string; added_by?: string; none?: string; see?: string; /** The program that brings it up to date every day, such as "legistar". */ adapter?: string; /** What the city calls its council. */ body?: string }
export interface Shown { says?: string; measure?: string; category?: string; period?: string; doc: string; page?: number; sheet?: string; cell?: string; near?: string; as_printed: string; times?: number; adds_up?: { measure: string; period: string; category?: string } }
export interface Source { id: string; place: string; name: string; meta: Meta; /** One that we put right has the old number as `was`. */ figures: Row[]; /** How many are left out, because nobody can settle them. */ withheld: number; entries: Row[]; notes: Row[]; corrections: Row[]; /** How each member voted, for a council that a program keeps up to date. */ votes: Row[]; proof: { documents?: { id: string; url: string; official?: string; archived?: string }[]; totals?: Shown[]; checks?: Shown[]; words?: { entry: string; doc: string; page?: number; as_printed: string }[] }; big: boolean }
/** votes.csv has one line for each side of a vote, and members.csv who has which number. Here it is one row for each member. */
function voters(id: string): Row[] {
  const who = new Map((read(id, 'members.csv', csv, []) as Row[]).map((m) => [m.member, m]));
  return (read(id, 'votes.csv', csv, []) as Row[]).flatMap((s) => s.members.split(' ').filter(Boolean).map((member) => ({ entry: s.entry, vote: s.vote, member, name: who.get(member)?.name ?? '', seat: who.get(member)?.seat ?? '' })));
}

/** A CSV with quoted cells, as rows by column name. */
export function csv(text: string): Row[] {
  const lines: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ',') { lines.at(-1)!.push(cell); cell = ''; }
    else if (c === '\n') { lines.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; lines.push([]); }
    else cell += c;
  }
  if (cell || lines.at(-1)!.length) lines.at(-1)!.push(cell); else lines.pop();
  const [head, ...rest] = lines;
  return rest.filter((l) => l.length > 1).map((l) => Object.fromEntries(head.map((h, i) => [h, l[i] ?? ''])));
}

const read = <T>(folder: string, file: string, turn: (text: string) => T, none: T): T => { const f = join(ROOT, folder, file); return existsSync(f) ? turn(readFileSync(f, 'utf8')) : none; };

/* A stranger may have written these files, so an address or a name goes into a link only when it looks like one. */
/** An https address, or nothing. */
export const web = (url?: string) => { try { return url && new URL(url).protocol === 'https:' ? url : undefined; } catch { return undefined; } };
/** A GitHub name, or nothing. */
export const github = (name?: string) => (name && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(name) ? name : undefined);

const KIND_OF: [RegExp, string][] = [[/minutes/, 'Minutes'], [/agenda/, 'Agenda'], [/book/, 'Budget book'], [/budget/, 'Budget'], [/audit|acfr|cafr|financial/, 'Financial report'], [/ordinance|resolution/, 'Ordinance'], [/report/, 'Report'], [/rates?/, 'Tax rates']];
/** What a person would call a document: "Minutes, September 14, 2026" or "Budget book, 2027". Never the name of our own file. */
export function docName(s: Source, id: string): string {
  const url = s.proof.documents?.find((d) => d.id === id)?.url ?? '', what = isCode(url) ? 'Data file' : KIND_OF.find(([test]) => test.test(id))?.[1] ?? 'Document', dates = [...new Set(s.entries.filter((e) => e.doc === id).map((e) => e.date).filter(Boolean))], [year] = /(?:19|20)\d\d(?:-\d\d(?!\d))?/.exec(id) ?? [];
  return dates.length === 1 ? `${what}, ${day(dates[0])}` : year ? `${what}, ${year}` : what;
}

/** Every folder with a source.json at or below an address. */
export function folders(under: string): string[] {
  const at = join(ROOT, under);
  if (!existsSync(at)) return [];
  if (existsSync(join(at, 'source.json'))) return [under];
  return readdirSync(at, { withFileTypes: true }).filter((d) => d.isDirectory() && !/^[_.]|^(answers|stories)$/.test(d.name)).flatMap((d) => folders(under ? `${under}/${d.name}` : d.name));
}

/** One source, or undefined when it has no folder. */
export function find(id: string): Source | undefined {
  const at = id.lastIndexOf('/'), meta = read<Meta | undefined>(id, 'source.json', JSON.parse, undefined);
  if (!meta) return undefined;
  const own = id.startsWith('us/') ? [] : read(id, 'figures.csv', csv, []), figures = ownRows(id, own);
  return {
    id, place: id.slice(0, at), name: id.slice(at + 1), meta,
    figures, withheld: own.length - figures.length, entries: read(id, 'entries.csv', csv, []), notes: read(id, 'notes.json', JSON.parse, []),
    corrections: read(id, 'corrections.csv', csv, []), votes: meta.adapter ? voters(id) : [], proof: read(id, 'proof.json', JSON.parse, {}), big: id.startsWith('us/'),
  };
}

export function source(id: string): Source {
  const s = find(id);
  if (!s) throw new Error(`No source.json in places/${id}`);
  return s;
}

/** Sources that are not Washington's, whose pages come from the older data. */
export const elsewhere = (): string[] => folders('').filter((id) => !id.startsWith('wa/') && rows('SELECT 1 FROM sources WHERE id = ?', id).length > 0);
/** How many places a source has numbers or entries for. */
export const reach = (id: string) => rows<{ n: number }>('SELECT count(DISTINCT c.place) AS n FROM coverage c JOIN sources s ON s.pk = c.source WHERE s.id = ?', id)[0].n;

/* Decide once across all the years of one measure. A total next to small charges
   mustn't make them lose their cents. Budget amounts keep their usual scale. */
export function figureUnit(m: Measure, figures: Row[]) {
  if (m.unit !== 'usd' || m.record === 'budget' || !figures.length) return m.unit;
  return figures.some((f) => !Number.isInteger(Number(f.value))) || figures.every((f) => Math.abs(Number(f.value)) < 1000) ? 'usd_price' : m.unit;
}

/** A value as a reader says it. */
export function said(value: number, unit: string): string {
  const v = Math.abs(value), sign = value < 0 ? '-' : '';
  /* A sales tax of 7.975% is that, and not 7.97%. */
  if (unit === 'percent') return `${sign}${v < 10 ? Number(v.toFixed(3)) : Number(v.toFixed(3)) === Number(v.toFixed(1)) ? v.toFixed(1) : Number(v.toFixed(v < 25 ? 3 : 1))}%`;
  if (!unit.startsWith('usd')) return sign + num(v);
  if (unit === 'usd_price' || (v > 0 && v < 0.5)) return sign + price(v);
  if (unit !== 'usd') return `${sign}$${v.toFixed(2)}`;
  if (v >= 999_500_000) return `${sign}$${(v / 1e9).toFixed(1)} billion`;
  return v >= 1e6 ? `${sign}$${(v / 1e6).toFixed(v < 9_950_000 ? 1 : 0)} million` : `${sign}$${num(v)}`;
}
export const exact = (value: number, unit: string) => (unit === 'usd' && Math.abs(value) >= 0.5 ? `${value < 0 ? '-' : ''}$${num(Math.abs(value))}` : said(value, unit));
/** "2027 budget year", "2025". */
export const yearly = (period: string) => (/^FY\d{4}$/.test(period) ? `fiscal year ${period.slice(2)}` : period);
