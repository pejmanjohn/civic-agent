/* The sentences about a whole dollar: where a property tax dollar goes, by the place's own receipt, and who pays for the schools. Every part is named with its cents in one
   sentence, the largest first, and none that is left for "others" is larger than one that has a name. Nobody is compared here. scripts/dollars.mjs picks what opens a page and
   writes only the numbers, and this makes the words of them, for the page and for whoever checks them. No Node, no Astro and no database. */
import type { Dollar, Part } from './dollar.ts';
import { lines, type Scene } from './scenes.ts';
import { num, upper } from './words.ts';

/** One line of a receipt: its name there, its cents, and which body it is. "with": what it pays for besides, as in "Fire and library". */
export type Line = [name: string, cents: number, kind: 'hall' | 'schools' | 'county' | 'halls' | '', withs?: string];
export interface Tax {
  /** Where it is said to be: "Mendota", or "Adams County" where the town has no receipt of its own. */ in: string;
  lines: Line[]; year: string; /** A tax for 2023 that is due in 2024. */ due?: string;
  /** How sure the cents are: as charged, by the rates of a year, or going by how all of it was divided. */ by: 'charged' | 'rates' | 'divided';
  /** Whose dollar it is, where a home's differs from a store's, and where only a home with its owner in it has these rates. */ of?: 'home' | 'owner'; /** Of a whole county. */ all?: 1;
  /** What isn't in it: "fire districts". */ without?: string; /** Only outside a village that lies in it. */ outside?: string;
  /** "It charges no property tax", or less than a cent of each dollar. */ hall?: 'none' | 'little'; /** The county pays for the schools out of its part, or city hall does. */ schools?: 'county' | 'hall';
  /** In Vermont many pay the schools less by income. In Michigan the community college is with the schools, and in South Dakota fire and water districts are with the county. */ note?: 'income' | 'college' | 'fire';
  from: string; /** The file with the same part in the other places, the year in it, and our number there. */ set?: [file: string, pool: string, me: number, years: Partial<Record<'hall' | 'schools' | 'county', string>>];
  /** Each of them sets its own part. In California, Connecticut, Oregon and Vermont the law or one body does, and nothing is said. */ each?: 1;
}
export interface Paid {
  /** "Dayton’s schools", and "Dayton City School District". */ schools: string; name: string; /** On the page of a town or a county, and not on that of the district itself. */ here?: 1;
  /** Vermont sets a property tax for the whole state's schools, and in Texas some districts have to share. The answer "Who pays for the schools?" (places/us/answers) has both. */ note?: 'vt' | 'tx';
  /** Cents, or 0 where it is less than one. "none" where it is nothing at all. */ state: number; local: number; federal: number; none?: ('state' | 'local' | 'federal')[];
  year: string; /** The Census Bureau's own count of the tax is more than half of the local part. */ mostly?: 1; from: string; set?: [file: string, me: number]; who?: string;
}

const cents = (n: number) => `**${n ? `${n}¢` : 'less than 1¢'}**`;
/** The question over the picture, or the short one where a name is too long for four lines on a phone. The page has the name over it. */
const fits = (head: string, short: string) => (lines(head, 34) <= 4 ? head : short);
/** "Schools, city hall and the county", and "the county, schools, and cities and towns". */
const list = (all: string[]) => (all.length < 3 ? all.join(' and ') : `${all.slice(0, -1).join(', ')}${all.some((a) => / and /.test(a.replace(/\*\*.*/, ''))) && !all.some((a) => a.includes('¢')) ? ',' : ''} and ${all.at(-1)}`);
const COUNT = ['', 'one other', 'two others', 'three others', 'four others', 'five others'];
/** A receipt's name inside a sentence, with its article. A county keeps its capital. */
export function named([name, , , withs]: Line): string {
  const one = withs && /^[A-Z][a-z]+$/.test(withs) ? `the ${withs.toLowerCase()} district` : undefined;
  return { Schools: 'schools', 'Special districts': one ?? 'special districts', 'Community college': 'the community college', 'State school tax': 'the state school tax', 'City halls': 'city halls', 'Cities and towns': 'cities and towns', Townships: 'townships' }[name] ?? (/^The /.test(name) || / hall$/.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name);
}
/** Under its number in the sky. */
const short = (l: Line) => (l[2] === 'county' ? 'county' : { 'Special districts': l[3] && /^[A-Z][a-z]+$/.test(l[3]) ? `${l[3].toLowerCase()} district` : 'districts', 'Community college': 'college', 'State school tax': 'state, for schools' }[l[0]] ?? named(l).replace(/^the /, ''));
/** One, or more than one: "schools get", "city hall gets". */
const many = (l: Line) => /^(?:schools|special districts|city halls|cities and towns|townships)$/.test(named(l));

/** Which lines have a name in the sentence, and which are left for "others": the place's own three, and whatever is larger than the smallest of them. */
export function split(lines: Line[]): { shown: Line[]; others: Line[] } {
  const some = lines.filter((l) => l[1] > 0).toSorted((a, b) => b[1] - a[1]), own = some.filter((l) => l[2]), least = Math.min(...own.map((l) => l[1]));
  const shown = some.filter((l) => l[2] || l[1] > least), others = some.filter((l) => !shown.includes(l));
  return others.length === 1 ? { shown: some, others: [] } : { shown, others };
}

export function tax(t: Tax): Scene {
  const { shown, others } = split(t.lines), guess = t.by !== 'charged', left = others.reduce((n, l) => n + l[1], 0), whose = t.of === 'owner' ? 'a homeowner’s dollar' : t.of === 'home' ? 'a home’s dollar' : t.all ? 'each dollar charged in the county' : 'each dollar';
  const verb = (l: Line) => (guess ? (many(l) ? 'get about' : 'gets about') : 'got'), when = t.due ? (t.by === 'rates' ? `${t.year}, for the tax due in ${t.due}` : `${t.year}, due in ${t.due}`) : t.year;
  const parts = [...shown.map((l, i) => `${named(l)} ${i ? '' : `${verb(l)} `}${cents(l[1])}${i || !guess ? '' : ` of ${whose}`}`), ...(others.length ? [`${COUNT[others.length]} ${cents(left)}`] : [])];
  const first = guess ? `${t.by === 'rates' ? 'By the rates of' : 'Going by what was charged in'} ${when}, ${list(parts)}.` : `Of ${whose} ${t.due ? 'for' : 'in'} ${when}, ${list(parts)}.`;
  /* Only who stands in the sentence above, by name: "them" would be the lights. */
  const deciders = shown.filter((l) => l[2]).map((l) => (l[2] === 'county' ? 'the county' : named(l)));
  const hall = t.lines.find((l) => l[2] === 'hall'), own = hall && upper(named(hall));
  /* What somebody would look for in the picture and not find: the schools, or city hall. It stands over the picture. The rest is behind "How we know". */
  const line = [t.hall === 'none' && `${own} charged no property tax.`, t.hall === 'little' && `${own} ${guess ? 'gets' : 'got'} less than a cent.`, t.schools === 'county' && 'The county’s part pays for the schools, too.', t.schools === 'hall' && `${own}’s part pays for the schools, too.`].filter(Boolean).join(' ');
  const more = [t.outside && `That is outside ${t.outside}.`, t.without && `That is without ${t.without}.`, t.note === 'income' && 'By income, many pay the schools less.', t.note === 'fire' && 'Fire and water districts are in the county’s part.', t.all && 'That is all property tax in the county, and not one home’s bill.'].filter(Boolean);
  const [file, pool, me, years] = t.set ?? [], ofIt = `of ${t.of ? `${whose.replace('dollar', 'property tax dollar')}` : 'each property tax dollar'}${t.all ? ` in ${t.in}` : ''}`, key = { hall: 'tohall', schools: 'toschools', county: 'tocounty' } as const;
  const dollar: Dollar = { parts: shown.map((l): Part => { const k = l[2] === 'halls' ? '' : l[2], y = k && years?.[k]; return { name: short(l), cents: l[1], ...(!t.all && k === 'hall' && { room: 'hall' as const }), ...(k === 'schools' && { room: 'schools' as const }), says: `${upper(t.note === 'college' && k === 'schools' ? 'schools and community colleges' : named(l))} ${t.note === 'college' && k === 'schools' && guess ? 'get about' : verb(l)} ${cents(l[1])} ${ofIt}.`, ...(file && y && !t.all && { set: [file, `${key[k as keyof typeof key]}.${pool}`, y] as Part['set'], me: me! }) }; }) };
  if (others.length) dollar.parts.push({ name: 'others', cents: left, says: `${upper(others.map((l, i) => `${named(l)} ${i ? '' : `${verb(l)} `}${cents(l[1])}`).reduce((a, b, i) => a + (i === others.length - 1 ? ' and ' : ', ') + b))}.` });
  return { kind: 'dollar.tax', head: fits(`Where a property tax dollar goes in ${t.in}`, `Where a property tax dollar goes ${t.all ? 'in this county' : 'here'}`), line, how: [first, ...more].join(' '), set: ['', 'dollar.', ''], me: 0, own: '', unit: '', from: t.from, when: '', ...(t.each && deciders.length > 1 && { who: { say: `${upper(list(deciders))} each decide on their own part.` } }), dollar };
}

const PAYS = { state: 'the state', local: 'local taxes and fees', federal: 'the federal government' } as const;
export function paid(p: Paid): Scene {
  const all = (['state', 'local', 'federal'] as const).filter((k) => !p.none?.includes(k)).toSorted((a, b) => p[b] - p[a]);
  const how = `Of each dollar that ${p.name} got in ${p.year}, ${list(all.map((k, i) => `${PAYS[k]} ${i ? '' : 'paid '}${cents(p[k])}`))}.${p.mostly ? ' The local part was mostly property tax.' : ''}${p.note === 'vt' ? ' In Vermont, more than half of the state’s part is property tax, too.' : p.note === 'tx' ? ' In Texas, some districts have to pass a part of the local money on to the state, for other districts.' : ''}`, [file, me] = p.set ?? [];
  return { kind: 'dollar.schools', head: fits(`Who pays for ${p.schools}`, p.here ? 'Who pays for the schools here' : 'Who pays for these schools'), line: '', how, set: ['', 'dollar.', ''], me: 0, own: '', unit: '', from: p.from, when: '', ...(p.who && { who: { say: p.who } }),
    dollar: { into: 'schools', parts: (['state', 'local', 'federal'] as const).filter((k) => !p.none?.includes(k)).map((k): Part => ({ name: k, cents: p[k], says: `${upper(PAYS[k])} paid ${cents(p[k])} of each dollar for these schools.`, ...(file && { set: [file, `from${k}.schools`, p.year] as Part['set'], me: me! }) })) } };
}

/** "Three towns" and such: how many a number is, as a word up to ten. */
export const counted = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
/** What a page's file holds of an opening. */
export type Made = { tax: Tax } | { paid: Paid };
export const make = (m: Made): Scene => ('tax' in m ? tax(m.tax) : paid(m.paid));
