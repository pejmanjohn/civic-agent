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
export const list = (names: string[]) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Some official names have a long dash in them. The site never prints one. */
export const plainName = (name: string) => name.replace(/\s*[\u2013\u2014]\s*/g, ', ');

const KINDS: Record<Kind, string> = { country: 'country', state: 'state', county: 'county', city: 'city', town: 'town', school: 'district', district: 'district', tribe: 'tribe' };
const TERRITORIES = new Set(['pr', 'gu', 'vi', 'as', 'mp']);
type Who = Pick<Card, 'id' | 'kind' | 'name'>;

/** What to call it in the middle of a sentence. */
export function noun({ id, kind, name }: Who): string {
  if (id === 'dc') return 'city';
  if (TERRITORIES.has(id)) return 'territory';
  return kind === 'county' ? (/(parish|borough)$/i.exec(name)?.[1] ?? 'county').toLowerCase() : KINDS[kind];
}
/** "Portland, Oregon". A state is only its own name. */
export const full = ({ kind, name }: Who, stateName: string) => (['state', 'country', 'tribe'].includes(kind) || !stateName ? name : `${name}, ${stateName}`);

/** The words to give an agent, exactly as the README has them. A place that has records already needs another one. */
export const promptFor = (place: string, on = false) => `Help me add ${on ? `a record for ${place}` : place} to civic.sh. Start here: https://civic.sh/start`;
export const AGENT = 'An AI agent is a program like Claude Code or Codex that can read websites and work with files for you.';
