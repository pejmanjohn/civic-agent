/* Finding a name when the spelling is close but not right. No DOM. */

export interface Item { label: string; sub: string; href?: string; also?: string[]; rank?: number; /** A small heading above it in the list. */ head?: string; /** A question that still needs its place, and what it is about. */ subject?: string; about?: string; /** Picking it does what Enter does with the words. */ enter?: true; /** The place itself. A question that waits for its place gets this one. */ place?: string }

export const plainName = (text: string) => text.normalize('NFKD').replace(/[\u0300-\u036f'\u2019.]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const SMALL = new Set(['the', 'a', 'an', 'of', 'in', 'to', 'for', 'is', 'are', 'does', 'do', 'did', 'my', 'what', 'how', 'much', 'which', 'who', 'and', 'on']);

/** Edits needed to turn a typed word into the start of a real one. Swapped letters count once. */
function distance(typed: string, word: string, limit: number): number {
  if (word.length < typed.length - limit) return 99;
  const w = word.slice(0, typed.length + limit);
  let before: number[] = [], last = Array.from({ length: w.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const row = [i];
    for (let j = 1; j <= w.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (typed[i - 1] === w[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && typed[i - 1] === w[j - 2] && typed[i - 2] === w[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return 99;
    before = last; last = row;
  }
  return Math.min(...last);
}

interface Entry { item: Item; keys: { text: string; words: string[] }[] }
const prepared = new WeakMap<Item[], Entry[]>();
function entries(items: Item[]): Entry[] {
  if (!prepared.has(items)) {
    prepared.set(items, items.map((item) => ({ item, keys: [item.label, ...(item.also ?? [])].map((t) => { const text = plainName(t); return { text, words: text.split(' ') }; }) })));
  }
  return prepared.get(items)!;
}

export function find(items: Item[], query: string, limit = 12): Item[] {
  const q = plainName(query);
  if (!q) return [];
  const all = q.split(' '), useful = all.filter((w) => !SMALL.has(w)), typed = useful.length ? useful : all;
  const scored: { score: number; item: Item }[] = [];
  const scan = (score: (key: { text: string; words: string[] }) => number) => {
    for (const { item, keys } of entries(items)) {
      let best = 99;
      keys.forEach((key, i) => { best = Math.min(best, score(key) + (i ? 0.3 : 0)); });
      if (best < 90) scored.push({ item, score: best + (item.rank ?? 0) * 0.1 + item.label.length / 1000 });
    }
  };
  scan(({ text, words }) => {
    if (text === q) return 0;
    if (text.startsWith(q)) return 1;
    if (typed.every((t) => words.some((w) => w.startsWith(t)))) return words[0].startsWith(typed[0]) ? 2 : 2.6;
    return text.includes(q) ? 4 : 99;
  });
  /* Close spellings only when the plain ones run out. */
  if (scored.length < 4) {
    const found = new Set(scored.map((s) => s.item));
    const before = scored.length;
    scan(({ words }) => {
      let sum = 0;
      for (const t of typed) {
        const allowed = t.length < 4 ? 0 : t.length < 7 ? 1 : 2;
        let best = 99;
        for (const w of words) best = Math.min(best, w.startsWith(t) ? 0 : allowed ? distance(t, w, allowed) + (w[0] === t[0] ? 0 : 0.5) + Math.abs(w.length - t.length) * 0.05 : 99);
        if (best > allowed + 0.9) return 99;
        sum += best;
      }
      return 6 + sum;
    });
    for (let i = scored.length - 1; i >= before; i--) if (found.has(scored[i].item)) scored.splice(i, 1);
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((s) => s.item);
}
