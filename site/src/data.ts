/* Reads build/site, the output of engine/export.py. Build time only.
   A page gets every number from here. It never types one. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Chart } from './charts/types.ts';
import type { Unit } from './lib/format.ts';
import type { PlaceBlock } from './lib/place.ts';
import type { Story } from './stories/types.ts';
import { unsettled } from './country/unsettled.ts';

/* Astro always runs from site/. */
const ROOT = resolve(process.env.SITE_DATA ?? '../build/site');
const cache = new Map<string, unknown>();

export const has = (path: string) => existsSync(resolve(ROOT, path));

/** Any file in build/site, such as load<Place>('places/spokane.json'). Read once. */
export function load<T>(path: string): T {
  if (!cache.has(path)) {
    const file = path;
    if (!has(file)) throw new Error(`Missing ${file}. Run python3 -m engine.export first.`);
    cache.set(path, JSON.parse(readFileSync(resolve(ROOT, file), 'utf8')));
  }
  return cache.get(path) as T;
}

export interface Figure { value: number; unit: Unit; display: string; period: string; source_id: string; status: string }
export type Figures = Record<string, Figure>;
/** A heading with an answer of its own starts a section that is a small question and answer. */
export interface HeadingBlock {
  heading: string;
  /** The answer to the heading, with {figures}. Makes the page a deep one. */
  answer?: string;
  /** Which figure in that answer is blue. Defaults to the first. */
  key?: string;
  /** A few words for the contents list. Defaults to the heading. */
  contents?: string;
  /** Names a group of sections that starts here, such as "How we got here". */
  part?: string;
}
/** A multiple-choice question for the end of a long page. `right` counts from zero. The answers have them, and no page shows them now. */
export interface QuizItem { question: string; choices: string[]; right: number; why: string }
/** Something true that would interrupt the sentence. `at` counts characters into the text, before figures are filled in. */
export interface NoteAt { at: number; text: string }
export interface Outside { claim: string; title: string; url: string; /** The short name of the section it supports. */ section?: string }
export type Block = { text: string; notes?: NoteAt[] } | HeadingBlock | { chart: string } | { place: string } | { steps: string[] } | { quiz: QuizItem[] };

export interface Answer {
  slug: string;
  topic: Topic;
  question: string;
  answer: string;
  figures: Figures;
  body: Block[];
  charts: Record<string, Chart>;
  leaves_out: string[];
  outside: Outside[];
  ask_next: string[];
  related: string[];
  /* Optional, for longer pages. */
  /** Blocks where the reader picks a place, by id. The body says where with { place: id }. */
  places?: Record<string, PlaceBlock>;
  /** How the numbers were worked out and checked. A few short paragraphs. */
  how_we_know?: string[];
  /** What we looked for and could not find. */
  not_found?: string[];
  /** The day on which the page was written, such as "December 27, 2026". */
  written?: string[];
  /** The same answer told in slides. */
  story?: Story;
}

export type Topic = 'state' | 'taxes' | 'payments' | 'places' | 'schools' | 'people' | 'safety' | 'elections';

export interface Source {
  id: string; title: string; publisher: string; url: string; retrieved_at: string; data_through: string;
  covers: string; leaves_out: string; update_cadence: string;
  measures: { id: string; label: string; definition: string; unit?: string; basis?: string; first_period?: string; last_period?: string }[];
}

/* A page's slug is its folder in places/wa/answers, or "us/" and its folder in places/us/answers. */
export const answerSlugs = () => load<{ slug: string }[]>('answers.json').map((a) => a.slug);
export const answer = (slug: string): Answer => unsettled(load<Answer>(`answers/${slug}.json`));
/** Washington's answers. */
export const answers = () => answerSlugs().map(answer);
/** Answers about the whole country. */
export const nationalAnswers = () => (has('answers/us.json') ? load<{ slug: string }[]>('answers/us.json').map((a) => answer(a.slug)) : []);
export const isNational = (a: { slug: string }) => a.slug.startsWith('us/');
/** Where an answer is on the site: /wa/answers/police-spending or /us/answers/special-districts-where-i-live. */
export const answerPath = (slug: string) => (slug.startsWith('us/') ? `/us/answers/${slug.slice(3)}` : `/wa/answers/${slug}`);

/* The address in the data for these opens a raw file or a page of code. This is the page for people.
   sources() applies it, so every link on the site uses it. */
const READER_URL: Record<string, string> = {
  'wa/about-pay': 'https://www.bls.gov/cew/',
  'wa/about-city-locations': 'https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html',
  'wa/results-federal-crime-counts': 'https://cde.ucr.cjis.gov/',
  'wa/spending-local-accounts': 'https://portal.sao.wa.gov/FIT/',
  'wa/about-population': 'https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/',
  'wa/spending-cities-and-counties': 'https://portal.sao.wa.gov/FIT/',
};
/** "So far this year" is a year ago in January. The months are in the source, and say it for as long as the page stands. */
const months = (title: string, through: string) => title.replace(/\bso far this year\b/, `from January to ${new Date(`${through}-15`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`);
export const sources = () => load<Source[]>('sources.json').map((s) => ({ ...s, title: months(s.title, s.data_through), url: READER_URL[s.id] ?? s.url }));
export const source = (id: string): Source => {
  const found = (id.startsWith('us/') && has('answers/us-sources.json') ? load<Source[]>('answers/us-sources.json') : sources()).find((s) => s.id === id);
  if (!found) throw new Error(`Unknown source ${id}`);
  return found;
};

export interface Vendor { name: string; amount: number; display: string; slug: string | null }
export interface PaymentYear { status: string; data_through: string | null; total: number; display: string; top_vendors: Vendor[] }
export const payments = () => load<{ payments: Record<string, PaymentYear> }>('state.json').payments;
/** The last full fiscal year in the checkbook. */
export const paymentYear = () => Object.entries(payments()).filter(([, y]) => y.status === 'final').at(-1)!;

interface CompareTable {
  columns: string[];
  periods: Record<string, { status: string }>;
  rows: { name: string; slug: string; county: string; years: Record<string, (number | null)[]>; flags: Record<string, Record<string, string[]>> }[];
}

export interface City { name: string; slug: string; county: string; population: number; all: number; core: number }

/** Spending per resident in every city with a figure, for the last final year. */
export function cities(): { year: string; cities: City[] } {
  const table = load<CompareTable>('compare/cities.json');
  const year = Object.entries(table.periods).filter(([, p]) => p.status === 'final').at(-1)![0];
  const at = (name: string) => table.columns.indexOf(name), columns = [at('population'), at('per_resident'), at('per_resident_without_utilities')];
  if (columns.some((c) => c < 0)) throw new Error('compare/cities.json has new column names');
  return {
    year,
    cities: table.rows.flatMap((r) => {
      const [population, all, core] = columns.map((c) => r.years[year]?.[c]);
      const wrong = columns.some((c) => r.flags[year]?.[c]?.includes('likely_error'));
      return population && all != null && core != null && !wrong ? [{ name: r.name, slug: r.slug, county: r.county, population, all, core }] : [];
    }),
  };
}
