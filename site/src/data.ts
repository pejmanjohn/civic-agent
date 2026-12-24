/* Reads build/site, the output of pipeline/export_site.py. Build time only.
   A page gets every number from here. It never types one. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Chart } from './charts/types.ts';
import type { Unit } from './lib/format.ts';
import type { PlaceBlock } from './lib/place.ts';
import type { Story } from './stories/types.ts';

/* Astro always runs from site/. */
const ROOT = resolve(process.env.SITE_DATA ?? '../build/site');
const cache = new Map<string, unknown>();

export const has = (path: string) => existsSync(resolve(ROOT, path));

/* The town of Index. A page named index.html answers for its whole folder, so the site gives the town
   another address, here and nowhere else. public/_redirects sends the old one to it. */
const INDEX = 'town-of-index';
const rename = (text: string) => text.replace(/"(slug|id)":(\s*)"index"/g, `"$1":$2"${INDEX}"`).replaceAll('"/places/index"', `"/places/${INDEX}"`).replaceAll('"city:index"', `"city:${INDEX}"`);

/** Any file in build/site, such as load<Place>('places/spokane.json'). Read once. */
export function load<T>(path: string): T {
  if (!cache.has(path)) {
    const file = path.replace(`places/${INDEX}.json`, 'places/index.json');
    if (!has(file)) throw new Error(`Missing ${file}. Run python3 pipeline/export_site.py first.`);
    cache.set(path, JSON.parse(rename(readFileSync(resolve(ROOT, file), 'utf8'))));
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
/** A multiple-choice question for the end of a long page. `right` counts from zero. */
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
  /** The same answer told in slides. */
  story?: Story;
}

export type Topic = 'state' | 'taxes' | 'payments' | 'places' | 'schools';

export interface Source {
  id: string; title: string; publisher: string; url: string; retrieved_at: string; data_through: string;
  covers: string; leaves_out: string; update_cadence: string;
  measures: { id: string; label: string; definition: string; unit?: string; basis?: string; first_period?: string; last_period?: string }[];
}

export const answerSlugs = () => load<{ slug: string }[]>('answers.json').map((a) => a.slug);
export const answer = (slug: string) => load<Answer>(`answers/${slug}.json`);
export const answers = () => answerSlugs().map(answer);

/* The address in the data for these opens a raw file or a page of code. This is the page for people.
   sources() applies it, so every link on the site uses it. */
const READER_URL: Record<string, string> = {
  average_pay: 'https://www.bls.gov/cew/',
  census_places: 'https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html',
  fbi_crime: 'https://cde.ucr.cjis.gov/',
  local_account_detail: 'https://portal.sao.wa.gov/FIT/',
  ofm_population: 'https://ofm.wa.gov/data-research/population-demographics/estimates/april-1-official/',
  sao_filings: 'https://portal.sao.wa.gov/FIT/',
};
export const sources = () => load<Source[]>('sources.json').map((s) => ({ ...s, url: READER_URL[s.id] ?? s.url }));
export const source = (id: string): Source => {
  const found = sources().find((s) => s.id === id);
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
