/* How an answer's text and charts fall on the page. The order of the data file is kept, always.
   Only the columns change. */
import type { Chart, Kind } from '../charts/index.ts';
import { drawn } from '../answers.ts';
import type { Answer, QuizItem } from '../data.ts';
import type { PlaceBlock } from './place.ts';
import { fill, parts, type Part } from './text.ts';

export type Item = { text: string } | { steps: string[] } | { chart: Chart } | { place: PlaceBlock };
export interface Section {
  id: string;
  heading?: string;
  /** Set on a deep page, where a section is its own question and answer. */
  answer?: Part[];
  contents: string;
  part?: string;
  items: Item[];
  chart?: Chart;
  quiz?: QuizItem[];
}

/** Some words, then what proves them. Trailing words go under the first ones. */
export type Words = string | { steps: string[] };
export interface Panel { before: Words[]; show?: { chart: Chart } | { place: PlaceBlock }; after: Words[]; wide: boolean }

export type Row = { kind: 'split'; section: Section } | { kind: 'notes'; sections: Section[] } | { kind: 'place'; block: PlaceBlock };

export interface AnswerLayout {
  /** The top of the page. `side` puts the chart beside its notes, `stack` puts it across the page. */
  lead: { section: Section; notes: Section[]; side: boolean };
  rows: Row[];
  /** A long page of small answers. Then `rows` is empty and these are the sections. */
  deep?: { section: Section; panels: Panel[] }[];
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

/** A long answer's sections, in order. The first is the top of the page. */
export function sections(a: Answer): Section[] {
  const out: Section[] = [{ id: 'top', contents: '', items: [] }];
  for (const block of a.body) {
    if ('heading' in block) {
      const heading = fill(block.heading, a.figures), key = block.key ?? block.answer?.match(/\{([a-z0-9_]+)\}/)?.[1];
      let id = slug(heading);
      while (out.some((s) => s.id === id)) id += '-2';
      out.push({ id, heading, contents: block.contents ?? heading, part: block.part, items: [], answer: block.answer ? parts(block.answer, a.figures, key ? [key] : []) : undefined });
      continue;
    }
    const now = out.at(-1)!;
    if ('chart' in block) { const chart = drawn(a, block.chart); now.items.push({ chart }); now.chart = chart; }
    else if ('place' in block) {
      const place = a.places?.[block.place];
      if (!place) throw new Error(`${a.slug} has no place block named ${block.place}`);
      now.items.push({ place });
    } else if ('steps' in block) now.items.push({ steps: block.steps.map((step) => fill(step, a.figures)) });
    else if ('quiz' in block) {
      const say = (text: string) => fill(text, a.figures);
      now.quiz = block.quiz.map((q) => ({ question: say(q.question), choices: q.choices.map(say), right: q.right, why: say(q.why) }));
    } else now.items.push({ text: fill(block.text, a.figures) });
  }
  return out;
}

/* These need the full width to be read. The rest sit beside their words. */
const WIDE = new Set<Kind>(['dots', 'multiples', 'pace', 'grew']);

function panels(section: Section): Panel[] {
  const out: Panel[] = [];
  let words: Words[] = [];
  for (const item of section.items) {
    if ('text' in item) { words.push(item.text); continue; }
    if ('steps' in item) { words.push(item); continue; }
    out.push({ before: words, show: item, after: [], wide: 'place' in item || WIDE.has(item.chart.kind) });
    words = [];
  }
  if (!out.length) return [{ before: words, after: [], wide: false }];
  out.at(-1)!.after = words;
  return out;
}

/* Rough heights in pixels on a wide screen, good enough to choose between two layouts. */
const textHeight = (s: Section) =>
  (s.heading ? 34 : 0) + s.items.reduce((sum, i) => sum + ('text' in i ? Math.ceil(i.text.length / 50) * 26 + 14 : 0), 0);
function chartHeight(chart: Chart): number {
  const n = chart.series[0].points.length;
  if (chart.kind === 'bars' || chart.kind === 'steps') return n * 40 + 130;
  return chart.kind === 'shares' ? 200 + Math.ceil(n / 2) * 42 : 460;
}

export function arrange(a: Answer, made?: PlaceBlock): AnswerLayout {
  const [first, ...rest] = sections(a), notes: Section[] = [];
  if (rest.some((s) => s.answer)) {
    const deep = rest.map((section) => ({ section, panels: panels(section) }));
    return { lead: { section: first, notes, side: false }, rows: [], deep };
  }
  if (first.chart && !WIDE.has(first.chart.kind)) {
    const room = chartHeight(first.chart);
    let used = textHeight(first);
    while (rest.length && !rest[0].chart && used + textHeight(rest[0]) < room * 1.1) { used += textHeight(rest[0]) + 22; notes.push(rest.shift()!); }
    if (used < room * 0.42) rest.unshift(...notes.splice(0));
  }
  const rows: Row[] = made ? [{ kind: 'place', block: made }] : [];
  for (const section of rest) {
    const last = rows.at(-1);
    if (section.chart) rows.push({ kind: 'split', section });
    else if (last?.kind === 'notes') last.sections.push(section);
    else rows.push({ kind: 'notes', sections: [section] });
    for (const item of section.items) if ('place' in item) rows.push({ kind: 'place', block: item.place });
  }
  return { lead: { section: first, notes, side: notes.length > 0 }, rows };
}
