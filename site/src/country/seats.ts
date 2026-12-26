/* Who speaks for a place in Congress, on the day somebody reads it. engine/facts.py writes the members of its own day into the database,
   and a new Congress begins on January 3 of an odd year. From that hour until new data comes, no member of the old one may stand there
   as if it were today's: the district stays, in the lines that hold from then on, and the senators whose term goes on. No database here,
   because the Worker runs this too. */
import { todayIn, zoneOf } from './council-words.ts';
import type { Fact } from './types.ts';
import { sentences, upper } from './words.ts';

/** The next Congress that we don't have the members of. After new data for it, this moves on by two years, and ENDS gets new names. */
export const NEXT = { congress: 120, from: '2027-01-03' };
/** The day in the calendar of Congress. A term begins and ends at noon in Washington (20th Amendment), which is 17:00 in UTC. */
export const termDay = (now: number = Date.now()): string => new Date(now - 17 * 3_600_000).toISOString().slice(0, 10);
/** The day in the calendar of a place, from its id or its state's. In the evening it is already tomorrow in UTC. */
export const dayAt = (id: string, now: number = Date.now()): string => todayIn(zoneOf(id.slice(0, 2)), new Date(now));
/** What a kept copy of a page about a place is good for. It changes at midnight there, when a tax rate or a term on a council ends, and at
    noon in Washington, when a term in Congress does. */
export const copyDay = (id: string, now: number = Date.now()): string => `${dayAt(id, now)}.${termDay(now)}`;
/** The last day of the Congress before it. What we have of votes is about the people who held the seats then. */
export const EVE = '2027-01-02';

/** The senators whose term ends on that day, by state, as they stand in us/officials-congress. Some of them won another term. The records
    don't say who. */
export const ENDS: Record<string, string> = {
  ak: 'Dan Sullivan', al: 'Tommy Tuberville', ar: 'Tom Cotton', co: 'John W. Hickenlooper', de: 'Christopher A. Coons', ga: 'Jon Ossoff', ia: 'Joni Ernst', id: 'James E. Risch',
  il: 'Richard J. Durbin', ks: 'Roger Marshall', ky: 'Mitch McConnell', la: 'Bill Cassidy', ma: 'Edward J. Markey', me: 'Susan M. Collins', mi: 'Gary C. Peters', mn: 'Tina Smith',
  ms: 'Cindy Hyde-Smith', mt: 'Steve Daines', nc: 'Thom Tillis', ne: 'Pete Ricketts', nh: 'Jeanne Shaheen', nj: 'Cory A. Booker', nm: 'Ben Ray Lujan', ok: 'Kevin Hern', or: 'Jeff Merkley',
  ri: 'Jack Reed', sc: 'Darline Graham', sd: 'Mike Rounds', tn: 'Bill Hagerty', tx: 'John Cornyn', va: 'Mark R. Warner', wv: 'Shelley Moore Capito', wy: 'Cynthia M. Lummis',
};
/** Puerto Rico elects its member for four years. */
const LONGER = new Set(['pr']);
export const NEW = "A new Congress began on January 3, 2027, and we don't have its members yet.";

/** The same in a line. */
export const NOBODY = 'A new Congress began on January 3, 2027. We don’t have its members yet.';

/** The page with the whole list of members, from that day on. */
export const CONGRESS = 'us/officials-congress';
export const OLD_LIST = 'This is the list from before January 3, 2027. A new Congress began that day, and we don’t have its members yet. The official lists are at house.gov and senate.gov.';

/** "the 2nd (J. French Hill)" without the name. */
const unnamed = (s: string) => s.replace(/(\d+(?:st|nd|rd|th)) \([^()]*\)/g, '$1');
type Told = Pick<Fact, 'say'> & Partial<Pick<Fact, 'short' | 'label' | 'through'>>;

/** The sentence about Congress as it is true on `day`. `state` is "ar". */
export function seated<F extends Told>(f: F, state: string, day: string = termDay()): F {
  const as_of = /\bAs of ([A-Z][a-z]+ \d+, \d{4}), /.exec(f.say)?.[1];
  // A sentence of the new Congress has a newer day, and needs nothing.
  if (day < NEXT.from || !as_of || new Date(`${as_of} UTC`).toISOString().slice(0, 10) >= NEXT.from || LONGER.has(state)) return f;
  const all = sentences(f.say).map((s) => s.replace(/^As of [A-Z][a-z]+ \d+, \d{4}, /, ''));
  const senate = all.find((s) => /['’]s senators are /.test(s)), [, where, both] = /^(.+?)['’]s senators are (.+)\.$/.exec(senate ?? '') ?? [];
  const stay = both?.split(' and ').filter((n) => n !== ENDS[state]) ?? [];
  const senators = !both ? '' : ENDS[state] ? `${stay.join(' and ')} is one of ${where}'s senators. The other seat began a new term that day, and we don't have the name yet.` : senate!;
  /* "Alabama drew new districts. From January 3, 2027, Abbeville is in the 2nd." */
  const [, name, parts] = /^From January 3, 2027, (.+?) is in (the .+)\.$/.exec(all.find((s) => s.startsWith('From January 3, 2027, ')) ?? '') ?? [];
  const districts = parts?.match(/\d+(?:st|nd|rd|th)/g) ?? [], many = /and (\d+) more$/.exec(parts ?? '')?.[1];
  const [head] = all, alone = /represents all of (.+?) in the U\.S\. House\.$/.exec(head)?.[1], mute = /speaks for (.+?) in the U\.S\. House, and can't vote/.exec(head)?.[1];
  const n = parts ? districts.length + Number(many ?? 0) : Number(/split between (\d+) U\.S\. House/.exec(head)?.[1] ?? 1);
  const house = alone ? `All of ${alone} is one U.S. House district.`
    : mute ? `${mute} has one member in the U.S. House, who can't vote when it passes a bill.`
    : parts ? `${name} is ${n > 1 ? `split between ${n} U.S. House districts` : 'in one U.S. House district'}: ${parts}.${n > 1 ? " Land isn't people." : ''} ${all.find((s) => / drew new districts\.$/.test(s)) ?? ''}`.trim()
    : [unnamed(head), all.find((s) => s === "Land isn't people.")].filter(Boolean).join(' ');
  const said = [upper(house), NEW, senators].filter(Boolean).join(' ');
  return { ...f, say: said, short: alone || mute ? 'one seat' : / seats in the U\.S\. House\.$/.test(head) ? f.short : n > 1 ? `${n} U.S. House districts` : (districts[0] ?? /\d+(?:st|nd|rd|th)/.exec(house)?.[0] ?? f.short), label: 'since January 3, 2027' };
}
/** The last day on which the sentence names the right people, or "" when it goes on. */
export const lastOf = (f: Told, state: string): string => (seated(f, state, NEXT.from) === f ? '' : EVE);
