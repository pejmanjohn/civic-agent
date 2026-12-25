/* A question about the reader's own place. The block is one small JSON file. The sentence for every
   place is written ahead of time, so the browser only looks it up. Runs in the build and the browser. */
import type { Chart, Point, Series } from '../charts/types.ts';
import { sentences } from './format.ts';

/** The last three are only in answers about the country. */
export type PlaceKind = 'city' | 'county' | 'school' | 'town' | 'district' | 'state';

export interface PlaceRow {
  /** The part of its page address after the last slash: "spokane", "king-county", "seattle". */
  id: string;
  kind: PlaceKind;
  name: string;
  /** Shown beside the name in the list, such as the county. */
  sub?: string;
  /** The county slug, so picking a city also answers questions about its county. */
  county?: string;
  link?: string;
  /** The answer in full, with the number in **bold**. */
  say: string;
  /** Dots, scatter and maps: this place's value. */
  value?: number;
  size?: number;
  x?: number;
  /** Lines and columns: one value for each of the chart's periods. Null where there is no figure. */
  values?: (number | null)[];
  /** Latitude and longitude, for a page with a map of dots. */
  at?: [number, number];
  /** Bars: this place and the ones to compare it with. Versus: this place's own amounts. */
  bars?: Point[];
  /** Versus: what each of the bars is set against, with the same labels. */
  beside?: Point[];
}

export interface PlaceBlock {
  /** Also the file name: /data/your-place/<id>.json */
  id: string;
  /** With {place} where the blank goes: "What does {place} spend on police?" */
  question: string;
  /** The place shown before the reader picks one. */
  start: string;
  chart: Omit<Chart, 'series'> & {
    /** Lines and columns: the periods, in order, and which are partial. */
    periods?: string[];
    partial?: string[];
    /** Lines: the same figure for the whole state, for example. */
    others?: { name: string; values: (number | null)[] }[];
    /** Dots, scatter and maps: ids that always keep their name. */
    named?: string[];
    series_name?: string;
    /** Versus: the name over the second column, such as "Typical for its size". */
    beside_name?: string;
  };
  rows: PlaceRow[];
  /** Answers about the country only: what is true of each state, and the first address in each of its files.
      Then `rows` has the starting place and the rest are in /data/your-place/<id>/<state>-<number>.json. */
  states?: Record<string, { name: string; say: string }>;
  held?: Record<string, string[]>;
  kinds?: PlaceKind[];
  /** The ids of a kind that has only a few places, such as cities that run their own schools. */
  few?: Partial<Record<PlaceKind, string[]>>;
  /** The place a reader in each state sees, named as an example, until they pick their own: { oh: "oh/franklin-county" }. */
  examples?: Record<string, string>;
}

/** "Grays Harbor" and "King, Pierce" become the address of the first county's page. */
export const countySlug = (county: string) => `${county.split(', ')[0].toLowerCase().replaceAll(' ', '-')}-county`;

/** What a block says about one place and no other, such as "Its police also covered North Bend that year."
    Sentences that many places share, apart from their numbers, are the pattern and not news. */
export function onlyHere(block: PlaceBlock, id: string): string[] {
  const shape = (t: string) => t.replace(/\*\*/g, '').replace(/[$\d][\d.,]*%?/g, '#'), said = new Map<string, number>(), row = block.rows.find((r) => r.id === id);
  for (const r of block.rows) for (const t of sentences(r.say)) said.set(shape(t), (said.get(shape(t)) ?? 0) + 1);
  return row ? sentences(row.say).filter((t) => said.get(shape(t)) === 1) : [];
}

/** The bold answer, and the words that follow it in plain type. A very short first sentence, such as "Pay did.", takes the next one along. */
export function sayParts(say: string): { answer: string; more: string } {
  const all = sentences(say), n = all[0].length < 30 ? 2 : 1;
  return { answer: all.slice(0, n).join(' '), more: all.slice(n).join(' ').replaceAll('**', '') };
}

export const fillPlace = (text: string, name: string) => text.replaceAll('{place}', name);

const series = (name: string, periods: string[], values: (number | null)[], partial: string[] = []): Series => ({
  name, points: periods.flatMap((label, i) => (values[i] == null ? [] : [{ label, value: values[i]!, partial: partial.includes(label) }])),
});

/** The chart for one place. */
export function placeChart(block: PlaceBlock, id: string): Chart {
  const { periods = [], partial, others = [], named = [], series_name, beside_name, ...chart } = block.chart, row = block.rows.find((r) => r.id === id)!;
  const title = fillPlace(chart.title, row.name);
  if (chart.kind === 'versus') return { ...chart, title, series: [{ name: row.name, points: row.bars ?? [] }, { name: beside_name ?? 'The other', points: row.beside ?? [] }] };
  if (chart.kind === 'slip') return { ...chart, title, series: [{ name: 'Property tax', points: row.bars ?? [] }] };
  if (chart.kind === 'bars') return { ...chart, title, series: [{ name: series_name ?? 'Amount', points: row.bars ?? [] }] };
  if (periods.length) {
    const own = series(row.name, periods, row.values ?? [], partial);
    if (chart.kind === 'columns') return { ...chart, title, series: [{ ...own, points: own.points.map((p, i, all) => ({ ...p, highlight: i === all.length - 1 })) }] };
    return { ...chart, title, lead: row.name, series: [own, ...others.map((o) => series(o.name, periods, o.values, partial))] };
  }
  return {
    ...chart, title, series: [{ name: series_name ?? 'Value', points: block.rows.filter((r) => r.value !== undefined).map((r) => ({
      label: r.name, value: r.value!, size: r.size, x: r.x, link: r.link, highlight: r.id === id, named: named.includes(r.id), more: r.sub ? [r.sub] : [],
    })) }],
  };
}
