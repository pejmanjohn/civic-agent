/* Words about places and amounts. Nothing here knows about pages. */
import type { Card, Kind } from './types.ts';

export const num = (n: number) => Math.round(n).toLocaleString('en-US');

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
/** "June 2024" from 2024-06-30. */
export const month = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "September 28, 2026" from 2026-09-28. */
export const day = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}`;

/** A correction in words. A number that was taken out has nothing in its place. */
export const corrected = (c: Record<string, string>) => {
  const said = (n: string) => (/^-?\d{4,}(\.\d+)?$/.test(n) ? n.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ',') : n);
  const why = c.reason + (/[.?!]$/.test(c.reason) ? '' : '.');
  return c.now ? `we had ${said(c.was)}. It is ${said(c.now)}. ${why}` : `we had ${said(c.was)}, and took it out. ${why}`;
};

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A search for exactly one office, where no address of it is known to open. The same one as on an answer's page. */
export const search = (words: string) => `https://duckduckgo.com/?q=${encodeURIComponent(words)}`;
/** The way up to the country, in the header of every page. A phone has room for the short name. */
export const COUNTRY = '<a href="/"><span class="long">United States</span><span class="brief">U.S.</span></a>';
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

/** A title that was cut inside a quote, without the mark that nothing closes. */
export const closed = (title: string) => (title.split('"').length % 2 ? title : title.replace('"', ''));
/** A text as its sentences. The full stop in St. Paul, Mt. Vernon, U.S. or No. 5 ends none of them. */
export const sentences = (text: string) => text.trim().split(/(?<=(?<!\b(?:[A-Z]|St|Ste|Mt|Ft|Dr|Jr|Sr|No|Mr|Ms|Mrs)\.)(?<=[.!?]))\s+(?=["“(]?[A-Z0-9*$])/);
/** A text that can stand in front of another sentence. */
export const whole = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The sentences that go in heavy type, at most 14 words of them, and the rest. The first one always does. */
export function lead(answer: string, most = 14): [heavy: string, rest: string] {
  const all = sentences(answer), count = (x: string) => x.split(/\s+/).length;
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

/** The line to give an agent. It only looks, runs nothing and posts nothing, and it asks before anything more: of nine new
    readers all would paste it, and none would paste "Help me add …". With `what`, the look begins with one document. */
export const promptFor = (place: string, what = '') => `Show me what ${place} is missing on civic.sh${what && `, starting with ${what}`}. Just look, and post nothing. Start here: https://civic.sh/start`;
/** The line everywhere but on a place's own page, exactly as the README has it. The agent asks which town. */
export const ANY = promptFor('my town');
/** The line for anybody with tokens to spare. Their agent takes one thing after another. */
export const KEEP = 'Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/keep-going';
/** What it takes, beside every "Light up your town". */
export const TAKES = 'One pasted line. It takes a minute or two, and posts nothing.';
/** Under the line. docs/start.md has to keep this true: the first look runs no program and needs no account. */
export const LOOKS = 'Paste it into Claude Code or Codex. A look takes a minute or two, runs nothing on your computer and posts nothing.';
/** Under a line that asks to add something at once. Only a look may promise that it runs nothing. It names no time, because
    the heading above it can say five minutes. */
export const ADDS = 'Paste it into Claude Code or Codex. You see it before anything is sent.';
export const AGENT = 'An AI agent is a program like Claude Code or Codex that can read websites and work with files for you.';
/** Beside every copy of KEEP, before anybody copies it. docs/keep-going.md has to say the same: one yes counts for all that
    follow. The measured tokens below are the ones in ASK, engine/session.py. */
export const HOW_LONG = 'You choose how long and see the first record, and after your yes it posts each next one by itself, under your GitHub name.';
export const COSTS_ONE = 'It uses your own agent’s tokens, which is how AI plans count use. In our tests one record took about 250,000.';
export const COSTS = 'It uses your own agent’s tokens, which is how AI plans count use. In our tests that was about 250,000 to add a record and 60,000 to check one.';

const SEVERAL = new Set(['Republican', 'Democrat', 'Independent', 'Progressive']);
/** "28 Republicans", "1 Democrat", "4 with no party". The party's name is the one the state uses. */
export const partyCount = (n: number, party: string) => `${num(n)} ${party === 'Party not listed' ? 'with no party listed' : /^(?:Not affiliated|Unaffiliated|Unenrolled|No party)/.test(party) ? 'with no party' : SEVERAL.has(party) && n !== 1 ? `${party}s` : party}`;
