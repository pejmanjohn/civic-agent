/* How an answer's text and charts fall on the page. The order of the data file is kept, and only the columns change.
   The top of the page is the one exception: there the picture comes before the words. */
import type { Chart, Kind } from '../charts/index.ts';
import { drawn } from '../answers.ts';
import type { Answer, Outside } from '../data.ts';
import type { PlaceBlock } from './place.ts';
import { figuresIn, fill, parts, type Part } from './text.ts';

/** A paragraph. With notes it comes in pieces, and each note belongs right after its piece. */
export interface Paragraph { text: string; pieces?: string[]; notes?: { id: string; text: string }[] }
/** Two or more paragraphs in a row that open with a date and a colon: what happens, and when. */
export interface Dates { dates: { when: string; what: string }[] }
export type Item = Paragraph | { steps: string[] } | { chart: Chart } | { place: PlaceBlock };
export interface Section {
  id: string;
  heading?: string;
  /** Set on a deep page, where a section is its own question and answer. */
  answer?: Part[];
  contents: string;
  part?: string;
  items: Item[];
  chart?: Chart;
  /** Pages elsewhere that support this section. */
  outside: Outside[];
  /** The official numbers its words use and none of its charts names, by the id of their source. */
  sources: string[];
}

/** Some words, then what proves them. Trailing words go under the first ones. */
export type Words = Paragraph | Dates | { steps: string[] };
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

/** Every source a chart names under itself. */
export const chartSources = (chart: Chart) => [...(chart.source_ids ?? []), ...(chart.result?.source_ids ?? [])];

/** A long answer's sections, in order. The first is the top of the page. */
export function sections(a: Answer): Section[] {
  const out: Section[] = [{ id: 'top', contents: '', items: [], outside: [], sources: [] }], words = (text: string) => fill(text, a.figures);
  const behind = (...texts: string[]) => texts.flatMap((text) => figuresIn(text).map((key) => a.figures[key].source_id));
  let note = 0;
  for (const block of a.body) {
    if ('heading' in block) {
      const heading = fill(block.heading, a.figures), key = block.key ?? block.answer?.match(/\{([a-z0-9_]+)\}/)?.[1];
      let id = slug(heading);
      while (out.some((s) => s.id === id)) id += '-2';
      out.push({ id, heading, contents: block.contents ?? heading, part: block.part, items: [], outside: a.outside.filter((o) => o.section === (block.contents ?? block.heading)), sources: behind(block.heading, block.answer ?? ''), answer: block.answer ? parts(block.answer, a.figures, key ? [key] : []) : undefined });
      continue;
    }
    const now = out.at(-1)!;
    if ('chart' in block) { const chart = drawn(a, block.chart); now.items.push({ chart }); now.chart = chart; }
    else if ('place' in block) {
      const place = a.places?.[block.place];
      if (!place) throw new Error(`${a.slug} has no place block named ${block.place}`);
      if (!place.states) now.items.push({ place });  // the page puts the country's own block right under the lead
    } else if ('steps' in block) { now.items.push({ steps: block.steps.map(words) }); now.sources.push(...behind(...block.steps)); }
    /* Readers skipped the quiz, and it stood between the last sentence and the end. A section that is only a quiz goes with it. */
    else if ('quiz' in block) { if (!now.answer) out.pop(); }
    else {
      const { text, notes } = block, cuts = notes?.map((n) => n.at) ?? [];
      now.sources.push(...behind(text, ...(notes ?? []).map((n) => n.text)));
      now.items.push(!notes?.length ? { text: words(text) } : {
        text: words(text), pieces: [...cuts, text.length].map((end, i) => words(text.slice(cuts[i - 1] ?? 0, end))), notes: notes.map((n) => ({ id: `note-${++note}`, text: words(n.text) })),
      });
    }
  }
  return out.map((s) => {
    const shown = s.items.flatMap((i) => ('chart' in i ? chartSources(i.chart) : 'place' in i ? i.place.chart.source_ids ?? [] : []));
    return { ...s, sources: [...new Set(s.sources)].filter((id) => !shown.includes(id)) };
  });
}

/* These need the full width to be read. The rest sit beside their words. */
const WIDE = new Set<Kind>(['dots', 'multiples', 'pace', 'grew', 'strands', 'dotmap', 'tally']);

const DATED = /^((?:January|February|March|April|May|June|July|August|September|October|November|December)(?: \d{1,2},)? \d{4}): (.+)$/;
/** Put dated lines that follow each other into one list. */
function dated(words: Words[]): Words[] {
  const out: Words[] = [];
  for (const w of words) {
    const m = 'text' in w && !w.notes ? w.text.match(DATED) : null, last = out.at(-1);
    if (!m) out.push(w);
    else if (last && 'dates' in last) last.dates.push({ when: m[1], what: m[2] });
    else out.push({ dates: [{ when: m[1], what: m[2] }] });
  }
  const upper = (text: string) => text[0].toUpperCase() + text.slice(1);
  return out.map((w) => (!('dates' in w) ? w : w.dates.length < 2 ? { text: `${w.dates[0].when}: ${w.dates[0].what}` } : { dates: w.dates.map((d) => ({ ...d, what: upper(d.what) })) }));
}

function panels(section: Section): Panel[] {
  const out: Panel[] = [];
  let words: Words[] = [];
  for (const item of section.items) {
    if ('text' in item || 'steps' in item) { words.push(item); continue; }
    out.push({ before: dated(words), show: item, after: [], wide: 'place' in item || WIDE.has(item.chart.kind) });
    words = [];
  }
  if (!out.length) return [{ before: dated(words), after: [], wide: false }];
  out.at(-1)!.after = dated(words);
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

/** The top of a page: its picture, then the words. A paragraph that speaks of "this chart" stays right under it. `whole` is the
    whole answer, when the headline has only its first words. With no picture there is nothing to move. */
export function pictureFirst(section: Section, whole?: string): Section {
  const { chart } = section, words = section.items.filter((i) => !('chart' in i)), told: Item[] = whole ? [{ text: whole }] : [];
  if (!chart) return { ...section, items: [...told, ...words] };
  const about = words.filter((i) => 'text' in i && /\bthis chart\b/i.test(i.text));
  return { ...section, items: [{ chart }, ...about, ...told, ...words.filter((i) => !about.includes(i))] };
}

export function arrange(a: Answer): AnswerLayout {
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
  const rows: Row[] = [];
  for (const section of rest) {
    const last = rows.at(-1);
    if (section.chart) rows.push({ kind: 'split', section });
    else if (last?.kind === 'notes') last.sections.push(section);
    else rows.push({ kind: 'notes', sections: [section] });
    for (const item of section.items) if ('place' in item) rows.push({ kind: 'place', block: item.place });
  }
  return { lead: { section: first, notes, side: notes.length > 0 }, rows };
}
