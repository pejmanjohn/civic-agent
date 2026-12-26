/* How far a number about spending from the Census Bureau's file can be trusted, and what may be done with it. The Bureau asks every
   government and reviews only what whole states add up to. Held against the lists of five states in December 2026, 18% of its
   totals for single places were off by a quarter or more. registry/spending_checked.py makes the list.

   confirmed      A state's own list or an audit is within a quarter of it, for the same year. It is shown like any other number.
   contradicted   It is off by more there, so ours isn't told.
   unchecked      Nobody has held it against anything. It is told as "about", with how often that count is off. It never opens a
                  page, never stands on a picture, and never beside another place.

   Which line is the largest, how much that is, the total, and every other line are questions of their own. Whoever reads one of
   these numbers gets an Amount. It keeps its digits to itself, so a number can't be printed without what is known about it. */
import list from '../../../registry/spending-checked.json' with { type: 'json' };
import { fixed, money, percent, usd } from './amounts.ts';

export type Item = 'spending' | 'offices' | 'parks' | 'roads' | 'police' | 'fire' | /** Is the largest line the right one? */ 'biggest' | /** And is its amount right? */ 'leading';
export type Trust = 'confirmed' | 'contradicted' | 'unchecked';
const ITEMS: Record<string, Item> = { '': 'spending', 'Running the government': 'offices', 'Parks and recreation': 'parks', Roads: 'roads', Police: 'police', Fire: 'fire' };
/** Nobody has held any other part of the count against another list. */
export const itemOf = (category: string): Item | undefined => ITEMS[category];

type Who = { id: string; kind: string };
const places = list.places as Record<string, string>, off = list.off as unknown as Record<string, Partial<Record<Item, [number, number]>>>;
/** What the Bureau does review. */
const reviewed = (kind: string) => kind === 'state' || kind === 'country';

/** `period` is the year of the file, "FY2022". A check of one year says nothing about another. */
export function trust({ id, kind }: Who, item: Item | undefined, period: string): Trust {
  if (reviewed(kind)) return 'confirmed';
  const said = places[id], letter = item && said && period.endsWith(said[0]!) ? said[1 + list.items.indexOf(item)] : '-';
  return letter === 'y' ? 'confirmed' : letter === 'n' ? 'contradicted' : 'unchecked';
}
const ORDER: Trust[] = ['contradicted', 'unchecked', 'confirmed'];
/** What is made of two numbers is as good as the worse of them. */
export const weaker = (...all: Trust[]): Trust => ORDER.find((t) => all.includes(t)) ?? 'unchecked';
/** What an audit says instead, for a single place. */
export const audited = (id: string, item: Item | undefined) => list.by_hand.find((x) => x.place === id && x.item === item);

const ONE: Record<string, [one: string, many: string]> = { city: ['city', 'cities'], town: ['town', 'towns'], county: ['county', 'counties'], district: ['district', 'special districts'], school: ['district', 'school districts'] };
/** "about 1 city in 4". Nothing where too few were held together, or where nearly all are right. */
export function often(kind: string, item: Item): string | undefined {
  const [bad, all] = off[kind]?.[item] ?? [0, 0], share = all ? bad / all : 0, [one, many] = ONE[kind] ?? ['place', 'places'];
  return share < 0.01 ? undefined : share > 0.5 ? `more than half of the ${many}` : `about 1 ${one} in ${Math.round(1 / share)}`;
}
/** The sentence that belongs to an unchecked number, wherever it stands. The shares are of the places that somebody has checked. */
export function caution(kind: string, item: Item | undefined): string {
  const many = (ONE[kind] ?? ['', 'places'])[1], mine = item && off[kind]?.[item];
  if (!off[kind]) return `Nobody has checked that count for ${many}.`;
  if (mine && !often(kind, item)) return `Where somebody checked, that count was right for nearly all ${many}.`;
  if (item === 'biggest' && mine) return `Where somebody checked, that count named the wrong one for ${often(kind, item)}.`;
  return mine ? `Where somebody checked, that count was off by a quarter or more for ${often(kind, item)}.` : `Where somebody checked, the totals of that count were off by a quarter or more for ${often(kind, 'spending')}.`;
}
/** The same, where nothing before it has named the count. */
export const cautionAlone = (kind: string, item: Item | undefined): string => caution(kind, item).replace(/\bthat count\b/, 'the Census Bureau’s count');
export const DISAGREE = 'We can’t say. The Census Bureau’s count and the state’s own list don’t agree.';

/** Two digits are all that such a number can carry: $2,400, $450 million. */
export function rough(n: number): string {
  if (!n) return '$0';
  /* Whole dollars first, because the page has only those: $1,450 is $1,500 there and here. */
  const whole = n >= 10 ? Math.round(n) : n, two = twoDigits(whole);
  return n >= 1000 ? money(two) : `$${n >= 10 ? fixed(two) : fixed(two, 2).replace(/\.00$/, '')}`;
}
const twoDigits = (n: number) => { if (!n) return 0; const size = 10 ** (Math.floor(Math.log10(Math.abs(n))) - 1); return Math.round(n / size) * size; };

type Unit = /** $4.4 million */ 'all' | /** $387, for one resident */ 'each' | /** 32% of all */ 'share';
const EXACT: Record<Unit, (n: number) => string> = { all: money, each: usd, share: percent };
/** Police and fire are right more often than the rest, so in a sentence with its caution they keep their digits. */
const KEEPS = new Set<Item | undefined>(['police', 'fire']);

/** An amount with what is known about it. `exact` is there only where somebody has confirmed it. */
export class Amount {
  readonly trust: Trust;
  readonly kind: string;
  readonly item: Item | undefined;
  readonly unit: Unit;
  readonly #n: number;
  constructor(n: number, trust: Trust, kind = '', item?: Item, unit: Unit = 'all') {
    this.#n = n;
    this.trust = trust;
    this.kind = kind;
    this.item = item;
    this.unit = unit;
  }
  /** The number itself, and only where it is confirmed. */
  get exact(): number | undefined { return this.trust === 'confirmed' ? this.#n : undefined; }
  /** "$14.2 million", or "about $14 million", or nothing where another count contradicts it. */
  get says(): string | undefined {
    return this.trust === 'contradicted' ? undefined : this.trust === 'confirmed' ? EXACT[this.unit](this.#n) : `about ${this.unit === 'share' ? percent(this.#n) : rough(this.#n)}`;
  }
  /** Does it keep its digits: because it is confirmed, or as police and fire do in a sentence with its caution? */
  get digits(): boolean { return this.trust === 'confirmed' || KEEPS.has(this.item); }
  /** Whole sentences about it, with the caution behind them, for "says" of this one and of others beside it. Nothing where one of them is
      contradicted. This is the only way to print an unchecked number of police and fire with its digits. */
  tell(words: (says: string, ...others: string[]) => string, ...others: Amount[]): string | undefined {
    const all = [this, ...others], known = weaker(...all.map((a) => a.trust));
    if (known === 'contradicted') return;
    const said = words(...(all.map((a) => (KEEPS.has(this.item) ? EXACT[a.unit](a.#n) : a.says!)) as [string, ...string[]]));
    return known === 'confirmed' ? said : `${said} ${(/\bcount\b/.test(said) ? caution : cautionAlone)(this.kind, this.item)}`;
  }
  /** A bar in a drawing. An unchecked one is as long as what it says. */
  get bar(): { value: number; says: string } | undefined {
    return this.says ? { value: this.trust === 'confirmed' ? this.#n : twoDigits(this.#n), says: this.says } : undefined;
  }
  /** For each of so many people. */
  each(people: number): Amount { return new Amount(this.#n / people, this.trust, this.kind, this.item, 'each'); }
  /** The same in the dollars of another year. */
  times(worth: number): Amount { return new Amount(this.#n * worth, this.trust, this.kind, this.item, this.unit); }
  /** As a part of another one. */
  of(all: Amount): Amount { return new Amount((100 * this.#n) / all.#n, weaker(this.trust, all.trust), this.kind, this.item, 'share'); }
  /** The same with the word of whoever checked something else, too. */
  as(trust: Trust, item = this.item): Amount { return new Amount(this.#n, trust, this.kind, item, this.unit); }
  /** From an older one to this one: 12 for 12% more. It has no direction when one of the two is contradicted. */
  since(old: Amount): { trust: 'confirmed' | 'unchecked'; percent: number } | undefined {
    const trust = weaker(this.trust, old.trust);
    return trust === 'contradicted' || old.#n <= 0 || this.#n <= 0 ? undefined : { trust, percent: (100 * (this.#n - old.#n)) / old.#n };
  }
  /** What can be asked about it without learning it. */
  get some(): boolean { return this.#n > 0; }
  /** More came back than was paid out, or an older year was corrected. It is no answer to "how much does it spend". */
  get below(): boolean { return this.#n < 0; }
  /** So many times another one. It puts lines in order and finds a year that can't be right. */
  over(other: Amount): number { return other.#n ? this.#n / other.#n : Infinity; }
  above(n: number): boolean { return this.#n > n; }
  /** For a program. It gets no digits that nobody has confirmed. */
  toJSON(): number | { about: number; careful: string } | { careful: string } {
    return this.trust === 'confirmed' ? this.#n : this.trust === 'contradicted' ? { careful: DISAGREE } : { about: twoDigits(this.#n), careful: `Nobody has checked this number. ${cautionAlone(this.kind, this.item)} Say “about”, and say this with it.` };
  }
}
/** The line whose amount was compared as the largest one of its year. */
const led = (id: string) => list.lines[Number(places[id]?.[1 + list.items.length] ?? -1)];
/** A line of the national file with what is known about it. */
export function amountOf(value: number, who: Who, category: string, period: string): Amount {
  const item = itemOf(category), known = [trust(who, item, period), ...(category && led(who.id) === category ? [trust(who, 'leading', period)] : [])];
  return new Amount(value, known.includes('contradicted') ? 'contradicted' : known.includes('confirmed') ? 'confirmed' : 'unchecked', who.kind, item);
}
