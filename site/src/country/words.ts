/* Words about places and amounts. Nothing here knows about pages. */
import type { Card, Kind } from './types.ts';

export const num = (n: number) => Math.round(n).toLocaleString('en-US');

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
/** "June 2024" from 2024-06-30. */
export const month = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "September 28, 2026" from 2026-09-28. */
export const day = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}`;

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Text with a number between ** marks, as HTML. */
export const marked = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<span class="n">$1</span>');
export const its = (name: string) => name + (name.endsWith('s') ? '’' : '’s');
export const list = (names: string[]) => (names.length < 3 ? names.join(names.some((n) => n.includes(' and ')) ? ', and ' : ' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Some official names have a long dash in them. The site never prints one. */
export const plainName = (name: string) => name.replace(/\s*[\u2013\u2014]\s*/g, ', ');

/** The Census Bureau lists thirteen places in Massachusetts as "Amherst Town". People there say Amherst. In these four the word is part of the name. */
const TOWN = /(?<!^(?:Charles|New|Boys|Old)) Town$/;
export const called = (name: string) => name.replace(TOWN, '');

/** The first number of an answer that isn't a year goes between ** marks, which draws it in blue. */
const NUMBER = /(?<![\w.,$-])(?:\d+ to \d+(?! (?:years|days|months))|-?\$\d[\d,.]*\d(?: (?:thousand|million|billion|trillion))?|-?\$\d(?: (?:thousand|million|billion|trillion))?|\d[\d,.]*%|(?!(?:19|20)\d\d\b)\d[\d,.]*\d(?: (?:thousand|million|billion|trillion))?|\d(?=\s))/;
export const blue = (answer: string) => (answer.includes('**') ? answer : answer.replace(NUMBER, '**$&**'));

/** The sentences that go in heavy type, at most 14 words of them, and the rest. The first one always does. */
export function lead(answer: string, most = 14): [heavy: string, rest: string] {
  const all = answer.match(/.+?[.!?](?=\s+[A-Z0-9*$]|\s*$)|.+$/g)?.map((x) => x.trim()) ?? [answer], count = (x: string) => x.split(/\s+/).length;
  let n = 1;
  while (n < all.length && count(all.slice(0, n + 1).join(' ')) <= most) n++;
  return [all.slice(0, n).join(' '), all.slice(n).join(' ')];
}

const UP_TO = 'zero one two three four five six seven eight nine ten eleven twelve'.split(' ');
/** "eleven", and "13" from there on. */
export const inWords = (n: number) => UP_TO[n] ?? num(n);
export const upper = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());

const KINDS: Record<Kind, string> = { country: 'country', state: 'state', county: 'county', city: 'city', town: 'town', school: 'district', district: 'district', tribe: 'tribe' };
const TERRITORIES = new Set(['pr', 'gu', 'vi', 'as', 'mp']);
type Who = Pick<Card, 'id' | 'kind' | 'name'>;

/** What to call it in the middle of a sentence. `does` is what the registry says it is: "Village", "Charter Township". */
export function noun({ id, kind, name }: Who, does = ''): string {
  if (id === 'dc') return 'city';
  if (TERRITORIES.has(id)) return 'territory';
  if (kind === 'city' || kind === 'town') return /^ma\/.+-town$/.test(id) ? 'town' : id.startsWith('pr/') ? 'municipality' : /^(?:charter |civil )?(town|village|borough|township|plantation|municipality)$/i.exec(does)?.[1].toLowerCase() ?? KINDS[kind];
  return kind === 'county' ? (/(parish|borough)$/i.exec(name)?.[1] ?? 'county').toLowerCase() : KINDS[kind];
}
/** "Portland, Oregon". A state is only its own name. */
export const full = ({ kind, name }: Who, stateName: string) => (['state', 'country', 'tribe'].includes(kind) || !stateName ? name : `${name}, ${stateName}`);

/** The words to give an agent, exactly as the README has them. A place that has records already needs another one. */
export const promptFor = (place: string, on = false) => `Help me add ${on ? `a record for ${place}` : place} to civic.sh. Start here: https://civic.sh/start`;
/** The line everywhere but on a place's own page. The agent asks which town. */
export const ANY = 'Help me add my town\'s public records to civic.sh. Start here: https://civic.sh/start';
/** How a number gets here, said the same way everywhere. */
export const HOW = "A machine opens each document and finds our numbers in it. One person decides every merge. Readers picked by lot read records again, before and after.";
/** What it takes, beside every "Light up your town". */
export const TAKES = 'One pasted line, about ten minutes, free.';
export const AGENT = 'An AI agent is a program like Claude Code or Codex that can read websites and work with files for you.';
