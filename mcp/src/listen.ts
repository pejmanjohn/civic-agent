import { Buffer } from "node:buffer";
import learned from "./listen.json" with { type: "json" };

/* A second pair of ears. The patterns in asks.ts and unheld.ts know the words that somebody thought of, and people have more:
   "how deep in the hole is Caddo Parish" is about debt. So this learns from written questions in ways/*.tsv which words go
   with which subject. `npm run listen` works the numbers out and writes listen.json. Nothing is learned from what people
   type here: their words are read, weighed and forgotten. */

/** The words of a question, with the names of places gone. */
export function wordsOf(text: string, names: string[] = []): string[] {
  let left = ` ${bare(text)} `;
  for (const name of [...new Set(names.map(bare))].filter(Boolean).sort((a, b) => b.length - a.length))
    left = left.replaceAll(` ${name} `, " ").replaceAll(` ${name}s `, " ");
  return left.trim().split(/ +/).filter(Boolean);
}
/** The parts of a question between its commas and full stops: "whats the crime like, moving there for a nursing job". */
export const partsOf = (text: string) =>
  text
    .split(/[,.;!?]+(?=\s|$)|\s-+\s/)
    .map((part) => part.trim())
    .filter(Boolean);
const bare = (text: string) =>
  text
    .toLowerCase()
    .replace(/\{(?:place|other)\}/g, " ")
    .normalize("NFD")
    .replace(/[’'\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9$%#]+/g, " ")
    .trim();
const root = (word: string) => (word.length > 4 ? word.replace(/(?:ing|ings|ed|es|s|er|ers|ly)$/, "") : word);

/** Words, their roots, pairs of words that stand together, and pieces of three and four letters, which are how "sherriff"
    is still a sheriff. The number says how much each counts. */
export function pieces(words: string[]): Map<string, number> {
  const all = new Map<string, number>();
  words.forEach((word, i) => {
    all.set("w " + word, 1).set("r " + root(word), 1);
    if (i) all.set(`p ${root(words[i - 1])} ${root(word)}`, 1);
    const whole = `<${word}>`;
    for (const n of [3, 4])
      for (let j = 0; j + n <= whole.length; j++) all.set("l " + whole.slice(j, j + n), 0.5);
  });
  return all;
}
/** A piece is kept as a number, so the file holds no list of words. */
export function numberOf(piece: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < piece.length; i++) h = Math.imul(h ^ piece.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** What `npm run listen` writes. */
export type Learned = typeof learned;
/** A copy, because a list of whole numbers has to begin where they do. */
const bytes = (text: string) => new Uint8Array(Buffer.from(text, "base64"));
/** A row of `from` says where the subjects of a piece begin. `rare` is how rare the piece is, and a rare one says more. */
export const earsOf = (from: Learned) => ({
  ...from,
  pieces: new Uint32Array(bytes(from.pieces).buffer),
  rare: bytes(from.rare),
  from: new Uint32Array(bytes(from.from).buffer),
  subject: bytes(from.subject),
  weight: new Int8Array(bytes(from.weight).buffer),
});
export type Ears = ReturnType<typeof earsOf>;
let kept: Ears | undefined;
const ours = () => (kept ??= earsOf(learned));
function placeIn(list: Uint32Array, n: number) {
  let [low, high] = [0, list.length - 1];
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (list[mid] === n) return mid;
    if (list[mid] < n) low = mid + 1;
    else high = mid - 1;
  }
  return -1;
}

export type Heard = { id: string; sure: number };
/** What a question is about, the likeliest first. `sure` runs from 0 to 1 and adds up to 1 over all the subjects. "none" is
    for what belongs to no subject here. */
export function listen(words: string[], ears: Ears = ours()): Heard[] {
  const { pieces: list, rare, from, subject, weight, rarest, step, lean, subjects } = ears;
  const found: [number, number][] = [];
  let size = 0;
  for (const [piece, counts] of pieces(words)) {
    const at = placeIn(list, numberOf(piece));
    if (at < 0) continue;
    const x = (counts * rare[at]) / rarest;
    found.push([at, x]);
    size += x * x;
  }
  const speaks = Float64Array.from(lean);
  for (const [at, x] of found)
    for (let i = from[at]; i < from[at + 1]; i++)
      speaks[subject[i]] += (weight[i] / step) * (x / Math.sqrt(size));
  const most = Math.max(...speaks);
  const each = Array.from(speaks, (z) => Math.exp(z - most));
  const all = each.reduce((a, b) => a + b, 0);
  return each.map((z, i) => ({ id: subjects[i], sure: z / all })).sort((a, b) => b.sure - a.sure);
}
/** The subjects it learned that have a number here, and all of them. */
export const counted: ReadonlySet<string> = new Set(learned.numbers);
export const learnedIds: ReadonlySet<string> = new Set(learned.subjects);
