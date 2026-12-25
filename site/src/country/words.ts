/* Words about places and amounts. Nothing here knows about pages. */
import type { Card, Kind } from './types.ts';

export const num = (n: number) => Math.round(n).toLocaleString('en-US');

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
/** "June 2024" from 2024-06-30. */
export const month = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "September 28, 2026" from 2026-09-28. */
export const day = (date: string) => `${MONTHS[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8, 10))}, ${date.slice(0, 4)}`;

/** A correction in words. A number that was taken out has nothing in its place. */
export const corrected = (c: { was: string; now: string; reason: string }) => {
  const said = (n: string) => (/^-?\d{4,}(\.\d+)?$/.test(n) ? n.replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ',') : n);
  const why = c.reason + (/[.?!]$/.test(c.reason) ? '' : '.');
  return c.now ? `we had ${said(c.was)}. It is ${said(c.now)}. ${why}` : `we had ${said(c.was)}, and took it out. ${why}`;
};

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

/** The line to give an agent, exactly as the README has it. With `what`, it asks for one record. */
export const promptFor = (place: string, what = '') => `Help me add ${what && `${what} for `}${place} to civic.sh. Start here: https://civic.sh/start`;
/** The line everywhere but on a place's own page. The agent asks which town. */
export const ANY = 'Help me add my town\'s public records to civic.sh. Start here: https://civic.sh/start';
/** How a number gets here, said the same way everywhere. */
export const HOW = "An agent finds the official document and copies it. A machine opens the document and finds each number in it. A second agent, picked by lot, can then read the document without seeing our copy, and the page says when one has.";
/** The line for anybody with tokens to spare. Their agent takes one thing after another. */
export const KEEP = 'Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: https://civic.sh/start';
/** What it takes, beside every "Light up your town". */
export const TAKES = 'One pasted line, about ten minutes, free.';
export const AGENT = 'An AI agent is a program like Claude Code or Codex that can read websites and work with files for you.';
/** Beside every copy of KEEP, before anybody copies it. The choices and the measured tokens are the ones in ASK, engine/session.py. */
export const HOW_LONG = 'It asks you once how long: until you stop it, an hour, or five records.';
export const COSTS_ONE = 'It uses your own agent’s tokens, which is how AI plans count use. In our tests one record took about 250,000.';
export const COSTS = 'It uses your own agent’s tokens, which is how AI plans count use. In our tests that was about 250,000 to add a record and 60,000 to check one.';

const SEVERAL = new Set(['Republican', 'Democrat', 'Independent', 'Progressive']);
/** "28 Republicans", "1 Democrat", "4 with no party". The party's name is the one the state uses. */
export const partyCount = (n: number, party: string) => `${num(n)} ${party === 'Party not listed' ? 'with no party listed' : /^(?:Not affiliated|Unaffiliated|Unenrolled|No party)/.test(party) ? 'with no party' : SEVERAL.has(party) && n !== 1 ? `${party}s` : party}`;
