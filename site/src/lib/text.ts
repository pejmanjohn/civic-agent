/* Turning answer text with {figure} placeholders into words on a page. */
import { esc } from '../charts/base.ts';
import type { Answer, Figures } from '../data.ts';
import { sentences } from './format.ts';

/** A run of text. n marks the key number, drawn in blue in a question-and-answer block. */
export interface Part { text: string; n?: boolean }

const PLACEHOLDER = /\{([a-z0-9_]+)\}/;

/** Fill in every figure as plain text. */
export const fill = (text: string, figures: Figures) =>
  text.replace(new RegExp(PLACEHOLDER, 'g'), (_, key: string) => {
    if (!figures[key]) throw new Error(`No figure for {${key}}`);
    return figures[key].display;
  });

/** The names of the figures in a text, before they are filled in. */
export const figuresIn = (text: string) => [...text.matchAll(new RegExp(PLACEHOLDER, 'g'))].map(([, key]) => key);

/** Split text into runs, marking the figures in `keys`. A word in `take` that follows a marked
    figure joins it, so "7 days" is blue and not just "7". */
export function parts(text: string, figures: Figures, keys: string[] = [], take = ''): Part[] {
  const out: Part[] = [];
  const add = (t: string) => { const last = out.at(-1); if (last && !last.n) last.text += t; else if (t) out.push({ text: t }); };
  text.split(new RegExp(PLACEHOLDER, 'g')).forEach((piece, i) => {
    if (i % 2 === 0) {
      const last = out.at(-1);
      if (last?.n && take && piece.startsWith(` ${take}`)) { last.text += ` ${take}`; piece = piece.slice(take.length + 1); }
      add(piece);
    } else if (keys.includes(piece)) out.push({ text: fill(`{${piece}}`, figures), n: true });
    else add(fill(`{${piece}}`, figures));
  });
  return out;
}

export const plain = (runs: Part[]) => runs.map((r) => r.text).join('');

/** The answer up to the sentence that holds its key number, for lists and links. */
export function shortAnswer(a: Answer, keys: string[]): string {
  const all = sentences(a.answer), at = all.findIndex((s) => keys.some((k) => s.includes(`{${k}}`)));
  return all.slice(0, at + 1).join(' ');
}

/** Cut at a sentence end for a page description. */
export function clip(text: string, max = 160): string {
  if (text.length <= max) return text;
  /* From the front, and no further than the first that doesn't fit. Leaving one out left "In August 2026 it was 68" with nothing to be about. */
  const all = sentences(text), kept = all.map((_, i) => all.slice(0, all.length - i).join(' ')).find((s) => s.length <= max);
  return kept || text.slice(0, text.lastIndexOf(' ', max - 1)).replace(/[,;:]$/, '') + '\u2026';
}

/* [the words](/wa/answers/slug). Only pages of this site: an address starts with one slash and holds nothing
   but small letters, digits and hyphens. Anything else stays as plain text. Outside pages go in `outside`. */
const LINK = /\[([^\]]+)\]\((\/[a-z0-9-]+(?:\/[a-z0-9-]+)*(?:#[a-z0-9-]+)?)\)/g;

/** Escaped text for set:html, with links to other pages of this site. */
export const rich = (text: string) => esc(text).replace(LINK, '<a href="$2">$1</a>');
/** The same words with no links, for places that take only text. */
export const unlinked = (text: string) => text.replace(LINK, '$1');

/** The same, with **bold**. */
export const richBold = (text: string) => rich(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

/** Turn "It got **$6.0 billion** last year" into parts, with the bold words as the number in blue. */
export const marked = (text: string): Part[] =>
  text.split(/\*\*/).map((t, i) => (i % 2 ? { text: t, n: true } : { text: t })).filter((p) => p.text);
