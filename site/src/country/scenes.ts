/* What is different here: the words a place's page opens with. Each kind of surprise, and each ordinary thing, has a few forms, so that neighbors don't
   read the same sentence. scripts/scenes.mjs works out the numbers and who stands beside whom, and picks. scripts/check-scenes.mjs holds every printed
   number against /ask. Only what somebody in office decided, pays for or answers for is here. Every number is told in the past, as of its year, so that
   nobody at that office can say "that isn't so". No Node, no Astro and no database. */
import type { Dollar } from './dollar.ts';
import { LEAD } from './lead.ts';
import { fixed } from './amounts.ts';
import { make, type Made } from './whole.ts';
import letters from './letters.json' with { type: 'json' };
import { num, upper } from './words.ts';

/* ---------- what the page gets ---------- */

/** /homes/scenes/<state>/<nn>.json, in the same sixty-four groups as the answers. What many places share stands once in `said`, and its number in each of them. */
export interface ScenesFile { v: string; said: string[]; places: Record<string, Packed[]> }
export type Packed = (Omit<Scene, 'unit' | 'from' | 'who'> & { unit: number; from: number; who?: Omit<NonNullable<Scene['who']>, 'say'> & { say: number }; whole?: undefined }) | { kind: string; /** A whole dollar stands there with its numbers alone, and whole.ts makes the words. */ whole: Made };
export interface Scene {
  /** "bill.high": the number, and what is said about it. */ kind: string;
  /** Close to the middle one. The page can say so over it. */ plain?: 1;
  /** The sentence, with the part to light up between ** marks. */ head: string;
  /** What stands under it. {W} is a place that the reader can change, and {V} is its number. */ line: string;
  /** The lights: a file under /homes/, the rows in it, and the year. scenes/numbers/oh has the rows that explore/oh doesn't, for the same places. */ set: [file: string, rows: string, year: string];
  /** Of a change, the year it is counted from. The sentence counts only who has a number for both years, and so do the lights. */ since?: string;
  /** Whose light is ours, by its number in the file's list of places, and who {W} is first. */ me: number; w?: number;
  /** Neighbors of about our size, the best first. The picture of the first scene names those that fit. */ near?: number[];
  /** Our own number as it is printed, what it counts, which office says so, and for when. The last two stand under every sentence: "Census Bureau survey, 2020 to 2024". */ own: string; unit: string; from: string; when: string;
  /** The explorer's address with the same number, and the name of the answer that has it. */ more?: string; ask?: string;
  /** What the answers don't have and this does, such as "debt". The page never lists it as missing. */ fills?: string[];
  /** Who decides this in this state, and the next meeting, which holds until the moment `until`. /who/<place> says who they are. */ who?: { say: string; next?: string; until?: string; /** Where it is told, when that isn't /who/<place>. */ link?: string };
  /** Behind "How we know": whose dollar it is, and what else has to be said about it. */ how?: string;
  /** From this day on, other words hold. Only a tax that changes has them. */ day?: string; then?: [head: string, line: string]; /** The last day on which it is news. After it, the next one opens the page. */ until?: string;
  /** The sentence is about a whole dollar. Then the sky shows its hundred cents, and no light of anybody else. */ dollar?: Dollar;
}
export const SCENES = 's2';
/** The scenes of one place, with all of their words. */
export const scenesIn = ({ said, places }: ScenesFile, id: string): Scene[] => (places[id] ?? []).map((p) => { if (p.whole) return make(p.whole); const { unit, from, who, whole: _, ...c } = p; return { ...c, unit: said[unit]!, from: said[from]!, ...(who && { who: { ...who, say: said[who.say]! } }) }; });

/* ---------- what the words are made of ---------- */

/** One number of one place among all that have it. */
export interface Fact {
  kind: string; /** Its number, the middle one's, and both as they are printed. */ v: number; mid: number; own: string; middle: string;
  /** How many have clearly less, the same or too close to tell, and clearly more. */ less: number; same: number; more: number; n: number;
  /** "cities and villages in Ohio", and "cities and villages". */ of: string; many: string; state: string;
  /** The place, or its county or its schools when the number is theirs. */ name: string; /** Set when the number is the county's and the page isn't. */ county?: string;
  /** "City hall", "The township", "The county", and what the place is. */ hall: string; what: string;
  year: string; from: string; /** What else a kind needs. */ x: Record<string, string | number>;
}
/** A headline that begins with ~ has no verb, so it can't stand without its year. */
type Form = (f: Fact) => string | undefined;
export interface Kind {
  topic: 'taxes' | 'schools' | 'safety' | 'hall' | 'water' | 'voting'; /** How much it matters to somebody who lives there, and how surely it is news. */ weight: number;
  /** Never the first thing on a page. */ later?: true; /** Shows a town worse than others. Only one of these is on a page. */ hard?: true;
  /** Nothing unusual: chosen last. */ plain?: true; /** A number that is told without saying how it stands beside the others. */ fact?: true;
  /** The sentence or the line under it names its years itself. */ dated?: true;
  /** A tax is "for 2025" and not "in 2025": in many states it is paid in the next year. */ levied?: true;
  heads: Form[]; line: Form;
  /** From a day on. */ then?: [Form[], Form];
}

const b = (t: string | number) => `**${t}**`;
/** "9 of 10". It never says more than was counted: 87% are 8 of 10. */
const tenths = (part: number, all: number) => Math.min(9, Math.floor((10 * part) / all));
const up = (f: Fact) => b(`${tenths(f.less, f.n)} of 10`), down = (f: Fact) => b(`${tenths(f.more, f.n)} of 10`);
const FEW = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
export const few = (n: number) => FEW[n] ?? num(n);
/** "Twice", "three times", "nearly four times". Nothing below 1.9. */
export function times(r: number): string | undefined {
  if (r < 1.9) return undefined;
  const near = Math.round(r), off = r - near, name = near === 2 ? 'twice' : `${few(near)} times`;
  return r >= 10.5 ? `more than ${few(Math.floor(r / 10) * 10)} times` : Math.abs(off) <= 0.06 ? name : Math.abs(off) <= 0.15 ? `about ${name}` : off < 0 && off > -0.3 ? `nearly ${name}` : `more than ${Math.floor(r) === 2 ? 'twice' : `${few(Math.floor(r))} times`}`;
}
/** "Half", "a third", "less than a quarter". Nothing above 0.53, which is more than half. */
export function part(r: number): string | undefined {
  if (r > 0.53 || r <= 0) return undefined;
  for (const [x, name] of [[0.5, 'half'], [1 / 3, 'a third'], [0.25, 'a quarter'], [0.2, 'a fifth'], [0.1, 'a tenth']] as const) if (Math.abs(r - x) <= x * 0.06) return name; else if (r > x) return `less than ${x === 0.5 ? 'half' : x === 1 / 3 ? 'half' : x === 0.25 ? 'a third' : x === 0.2 ? 'a quarter' : 'a fifth'}`;
  return 'less than a tenth';
}
const pct = (r: number) => Math.round(Math.abs(r - 1) * 100), ratio = (f: Fact) => f.v / f.mid;
const people = (n: number) => num(Math.round(1000 / n));
const lower = (t: string) => t[0]!.toLowerCase() + t.slice(1);
const its = (n: string) => (/s$/.test(n) ? `${n}’` : `${n}’s`);
const s = (n: number, one: string, many = `${one}s`) => `${few(n)} ${n === 1 ? one : many}`;
const list = (all: string[]) => (all.length < 3 ? all.join(' and ') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
const was = (f: Fact) => (f.x.w ? ' In {W} it was {V}.' : '');
/** Whom a place stands beside: "Wisconsin’s towns", or "Ohio’s districts". Where a survey or a count has reached fewer than six of ten, it says how many. */
const those = (f: Fact) => (f.x.some ? `${num(f.n + 1)} ${f.many} counted in ${f.state}` : `${its(f.state)} ${f.many}`).replace('school districts', 'districts');
/** " In the middle of Wisconsin’s towns it was 12 cents. In {W} it was {V}." Half have more, and half have less. "The usual" isn't said: half of the readers asked "for whom?". */
const beside = (f: Fact) => ` In the middle of ${those(f)} it was ${f.middle}.${was(f)}`;
/** What the picture under a sentence shows, too: the middle one, the other place, and how many have the same. A phone leaves it out. How others changed isn't in the picture. */
export const inPicture = (sentence: string): boolean => /\{W\}| such votes since |^More than half of |^\S+ of the other /.test(sentence) || (/^In the middle of .+? it (?:was|is) /.test(sentence) && !/ (?:more|less|about the same)\.$/.test(sentence));
/** "The typical tax bill was", or "In Lane County, the typical tax bill was". */
const bill = (f: Fact, rest: string) => `${f.county ? `In ${f.county}, the` : 'The'} typical tax bill ${rest}`;
/** Whether the headline has our number already. Then the line under it says something else. */
const told = (f: Fact) => !!f.x.told;
/** "Paoli schools", or "Schools" where there is no short name and one district serves the place. */
const schools = (f: Fact) => upper(String(f.x.sub || 'Schools'));
const inCounty = (f: Fact) => (f.county ? ` in ${f.county}` : ''), here = (f: Fact) => (f.county ? `in ${f.county}` : 'here');

/* ---------- the lines under the headlines ---------- */

/* A headline, at most two short sentences, and one comparison. What only a specialist needs stands behind the number. */

/** The sentences that are there. */
const say = (...all: (string | false | undefined | '')[]) => all.filter(Boolean).join(' ').trim();
/** The year stands once: in the headline, or here. */
const yearIn = (f: Fact) => (String(f.x.head).includes(f.year) ? '' : ` in ${f.year}`);
const billLine: Form = (f) => `${told(f) ? (/property tax/i.test(String(f.x.head)) ? 'That was for a year' : 'That was a year’s property tax') : `A year’s property tax was ${b(f.own)}`}, for schools and everybody else.${f.x.off ? ` It could be off by ${f.x.off}.` : ''}${beside(f)}`;
const rateLine: Form = (f) => `${told(f) ? 'That was a year’s property tax' : `The middle property tax bill was about ${b(f.own)} for each $100,000`} ${told(f) ? 'beside the middle home’s value' : 'of the middle home’s value'}.${beside(f)}`;
/** "For 2025, without fire districts, schools got 59, and LaSalle County got 10." A tax is for a year, and in some states it is due in the next one. */
const centsLine: Form = (f) => {
  const head = String(f.x.head), year = yearIn(f).replace(' in ', 'for '), of100 = f.own.endsWith('%'), theirs = f.x.owned && !of100, due = f.x.due && `due in ${f.x.due}`, zero = f.x.zero;
  const rest = String(f.x.rest).replace(/ got (\d+)/g, of100 ? ' got $1%' : ' got $1'), first = zero ? rest.replace(/ got (\d+)/, ' got $1 cents of each dollar') : rest, parts = (theirs || f.x.out) && !zero ? rest.split(', and ')[0]! : first;
  const what = [!due && [!/property tax/.test(head) && 'of property tax', year].filter(Boolean).join(' '), f.x.out && `outside ${f.x.out}`, theirs && !zero && [year && due && year, due, 'if the owner lived there'].filter(Boolean).join(', '), zero && f.x.rates && (f.x.owned ? 'on a homeowner’s bill' : 'on a home'), f.x.without && `without ${f.x.without}`, parts].filter(Boolean).join(', ');
  return say(!!due && (!theirs || !!zero) && `It was ${year && `${year}, and `}${due}.`, parts ? `${upper(what)}.` : what && `That was ${what}.`, !!f.x.income && 'By income, many paid the schools less.') + beside(f);
};
/** Whose dollar it is. Where homes have rates of their own, it is a home's, and where only those with their owners in them do, a homeowner's. */
const gets = (f: Fact) => b(f.v === 0 ? (f.own.endsWith('%') ? 'less than 1%' : 'less than a cent') : f.own), whose = (f: Fact) => (f.own.endsWith('%') ? 'a homeowner’s property tax' : f.x.rates ? 'a home’s property tax dollar' : '');
const centsHeads: Form[] = [
  (f) => (f.x.zero ? `${f.hall} charged ${b('no property tax.')}` : undefined),
  (f) => (f.x.zero ? undefined : `${f.hall} got ${gets(f)} of ${whose(f) || 'each property tax dollar'}.`),
  (f) => (f.x.zero ? undefined : `${b(upper(gets(f).replaceAll('**', '')))} of ${whose(f) || 'a property tax dollar'} went to ${lower(f.hall)}.`),
  (f) => (f.x.zero || whose(f) ? undefined : `Of each property tax dollar, ${gets(f)} went to ${lower(f.hall)}.`),
  /* Too long for a phone: then the line says that it is the property tax. */
  (f) => (f.x.zero || !f.x.rates || f.own.endsWith('%') || lines(`${f.hall} got ${gets(f)} of a home’s property tax dollar.`, 34) <= 3 ? undefined : `${f.hall} got ${gets(f)} of a home’s tax dollar.`)];
const charged = (f: Fact) => (f.x.paid ? 'It paid for the schools, too.' : 'Schools and others charged their own.');
/** What a town's own tax is for each resident isn't what each of them paid: a town with many shops and offices has more of it. When it is paid differs: Illinois's tax for 2025 is paid in 2026. */
const taxLine: Form = (f) => `${yearIn(f) ? `It was for ${f.year}, on homes and businesses` : 'It fell on homes and businesses'}. ${charged(f)}${beside(f)}`;
const levyLine: Form = (f) => `It was ${b(f.x.now!)}${yearIn(f).replace(' in ', ' for ')}, after ${f.x.was} for ${f.x.prev}. ${f.x.paid ? `${charged(f)} ` : ''}More than half of ${its(f.state)} ${f.many} ${f.x.range}.`;
const salesLine: Form = (f) => `${f.x.out ? `${f.x.at}, that` : 'That'} was ${b(f.x.cents!)} on $100 of most things, all parts together.${beside(f)}`;
const salesWas = (f: Fact) => (f.x.out ? `Outside the cities, the sales tax was ${b(`${f.own}.`)}` : `${f.x.at}, the sales tax here was ${b(`${f.own}.`)}`);
const studentLine: Form = (f) => `${f.name} spent ${told(f) ? 'that' : b(f.own)}${yearIn(f)}, without construction.${beside(f)}`;
const classLine: Form = (f) => `${f.name} had ${b(f.own)}${yearIn(f)}.${beside(f)}`;
const fedLine: Form = (f) => `${f.name} got the rest from the state and local sources in ${f.year}.${beside(f)}`;
const pupilsLine: Form = (f) => `${f.name} had ${b(f.own)} in fall ${f.year}, and ${num(Number(f.x.before))} in ${f.x.since}. In the middle of ${those(f)} it was ${f.x.others}.`;
const policeLine: Form = (f) => `That was ${b(f.own)} for every 1,000 people${yearIn(f)}.${beside(f)}`;
const jobsLine: Form = (f) => `That was ${b(f.own)} full-time workers for every 1,000 people${yearIn(f)}. Some ${f.many} also run water, power or schools.${beside(f)}`;
const oweLine: Form = (f) => `${told(f) ? `That was its ${f.x.owed}` : `Its ${f.x.owed} came to ${b(f.own)} a person`}${yearIn(f)}.${beside(f)}`;
const planLine: Form = (f) => say(yearIn(f) && `That was its budget for ${f.year}.`) + beside(f);
const spendLine: Form = (f) => `${told(f) ? yearIn(f) && `That was${yearIn(f)}. ` : `It was ${b(f.own)} a person${yearIn(f)}. `}Some ${f.many} also run water, power or fire service.${f.x.bare ? ' Construction isn’t in it.' : ''}${beside(f)}`;
const shareSaid = (f: Fact) => /of 100/.test(String(f.x.head));
const wayLine: Form = (f) => { const at = /in the (?:county|parish|borough)/.test(String(f.x.head)) ? f.county : ''; return say(shareSaid(f) ? (at || yearIn(f)) && `That was${at && ` ${at}`}${yearIn(f)}.` : `It was ${b(f.own)}${at && ` in ${at}`}${yearIn(f)}.`) + beside(f); };
/** Where the county's name is too long for a phone, the line below has it. */
const ways = (rest: Form, some = 'votes'): Form[] => [(f: Fact) => here(f), (f: Fact) => (f.county ? `in the ${f.x.seat}` : undefined)].map((at) => (f: Fact) => at(f) && `${b(f.v < 99.5 ? `${fixed(f.v)} of 100 ${some}` : `Nearly ${some === 'votes' ? 'every vote' : `all ${some}`}`)} ${at(f)} ${rest(f)}.`);
/** The count is of mail ballots, and many of those come through a drop box: 6,325 of 9,434 in Mariposa County, California. */
const onMail: Form = (f) => (f.v < 99.5 ? 'were on mail ballots' : 'was on a mail ballot');
/** The counties of some states keep their lists of active voters alike, and only those are counted there. The others count everybody registered. */
const came: Form = (f) => `${b(`${fixed(f.v)} of 100`)} ${f.x.active ? 'active' : 'registered'} voters came out.`;
const voteLine: Form = (f) => `It was the election for president${yearIn(f)}.${f.x.active ? ' Registered voters listed as inactive aren’t counted.' : ''}${beside(f)}`;
/** What the police counted, in both years. Where many people have moved in, a rate falls faster than the reports, so the percent is that of the counts. */
const countLine: Form = (f) => `Police counted ${num(Number(f.x.before))}${f.kind.startsWith('theft') ? ' thefts and break-ins' : f.kind.startsWith('violent') ? ' violent crimes' : ''} in 2022 and ${b(num(Number(f.x.count)))} in 2025. That was ${f.own} for every 1,000 people.${beside(f)}`;
const bodiesLine: Form = (f) => `Cities, school districts and fire districts count, among others. In the middle of ${those(f)} it is ${f.middle}.${f.x.w ? ' In {W} it’s {V}.' : ''}`;

/* ---------- changes ---------- */

/** Amounts of two years are what was paid in each of them. What inflation leaves of the change stands in the line below, and it says so. */
const went = (f: Fact, what: string, per = ''): string => `${what} went from ${f.x.was} to ${b(f.own)}${per}.`;
/** More dollars than before, and less money after inflation. */
const mixed = (f: Fact) => Number(f.x.change) < 0 && f.v >= Number(f.x.before);
const slower = (f: Fact, what: string): string | undefined => (mixed(f) ? `${what} ${f.x.was === f.own ? 'didn’t grow, and inflation did.' : `grew ${b('less than inflation.')}`}` : undefined);
/** "After inflation, property tax was 25% less than six years before. In the middle of New York’s towns it was 5% less." More dollars that buy less aren't in the headline, so they stand here. */
const after = (f: Fact) => b(`${Math.abs(Number(f.x.change))}% ${Number(f.x.change) > 0 ? 'more' : 'less'}`), /** "Than in 2021". The two surveys of a bill lie five years apart. */
  before = (f: Fact) => (f.kind.startsWith('bill') ? `than ${s(Number(f.x.years), 'year')} before` : `than in ${f.x.since}`), others = (f: Fact) => ` In the middle of ${those(f)} it was ${f.x.others}.`;
const changed = (f: Fact, what = 'property tax was', more = ''): string => (mixed(f) ? `It went from ${f.x.was} to ${b(f.own)}. After inflation, that was ${after(f)} ${before(f)}.` : `After inflation, ${what} ${after(f)} ${before(f)}.`) + (more && ` ${more}`) + others(f);
/** "This city's debt" alone doesn't say what was counted, so the line does. */
const oweChange: Form = (f) => changed(f, String(f.x.head).toLowerCase().includes(String(f.x.brief)) || String(f.x.head).startsWith(upper(String(f.x.owed))) ? 'that was' : `${f.x.owed} came to`);
/** "Net debt went from $1,754 to $2,736 a person." Where that is too long, the line says what was counted. */
const owed = (f: Fact) => { const t = went(f, upper(String(f.x.owed)), ' a person'); return lines(t, 34) <= 3 ? t : undefined; };
const kept = (t: string) => (lines(t, 34) <= 3 ? t : undefined);
const billChange: Form = (f) => changed(f), taxChange: Form = (f) => changed(f, f.kind === 'tax.up' ? 'that was' : undefined);
const studentChange: Form = (f) => (mixed(f) ? `${f.name} went from ${f.x.was} to ${b(f.own)}. After inflation, that was ${after(f)} ${before(f)}.` : `${f.name} spent ${after(f)} a student ${before(f)}, after inflation.`) + others(f);

/* ---------- teachers, and water ---------- */

/** "Eight", or "12 or 13" where a rounded number would say too much. */
const teacherOf = (v: number) => { const a = Math.floor(v), q = v - a; return q > 0.35 && q < 0.65 ? `${few(a)} or ${few(a + 1)}` : few(Math.round(v)); };
/** One of several districts has to be named. */
const classHeads: Form[] = [
  (f) => (f.x.several ? `${schools(f)} had ${b(`${teacherOf(f.v)} students`)} for each teacher.` : `In ${f.year}, ${b(`${teacherOf(f.v)} students`)} for each teacher.`)];
/** What the EPA's list says became of them. An archived one isn't called resolved. */
function fate(f: Fact): string {
  const done = Number(f.x.resolved);
  return !f.x.known ? '' : done === f.v ? `The EPA lists ${f.v === 1 ? 'it' : 'all'} as resolved.` : done ? `The EPA lists ${few(done)} as resolved, ${few(Number(f.x.archived))} as archived.` : `The EPA’s list doesn’t say if ${f.v === 1 ? 'it was' : 'they were'} fixed.`;
}
/** What changed here comes first, where it is the lowest in the four years that the FBI's file has. Else the number for 1,000 people, with the middle one in the line under it. "316% higher than
    usual" stood here, and people heard that crime had just gone up by that. */
const thefts: Form[] = [(f) => (f.x.lowest ? `Property crime was ${b('the lowest in four years.')}` : undefined), (f) => (f.x.lowest ? undefined : `~${b(f.own)} ${f.own === '1.0' ? 'theft or break-in' : 'thefts and break-ins'} for every 1,000 people.`)];
/** "Police counted 5,407 in 2025, 8% fewer than in 2022. That was 39.6 for every 1,000 people. In the middle of 267 cities and villages counted in Ohio it was 9.5." */
const theftLine: Form = (f) => `Police counted ${b(String(f.x.count))}${f.x.lowest ? ' thefts and break-ins' : ''}${yearIn(f)}${f.x.trend ? `, ${f.x.trend}` : ''}.${f.x.lowest ? ` That was ${f.own} for every 1,000 people.` : ''}${beside(f)}`;
/* Every one about water says that lead isn't among the rules (lead.ts), and none says "safe". */
const none = (f: Fact, had: string, n: number | string = f.same) => `${Number(n) ? upper(few(Number(n))) : 'None'} of the other ${num(f.n)} ${f.of} had ${had}.`;

/* ---------- the kinds ---------- */

export const KINDS: Record<string, Kind> = {
  /* ----- property tax ----- */
  'bill.high': { topic: 'taxes', weight: 1, dated: true, line: billLine, heads: [
    (f) => (f.county ? bill(f, `was ${b(`${f.own}.`)}`) : `The typical property tax bill was ${b(`${f.own}.`)}`),
    (f) => (f.county ? undefined : `Property tax on the typical home was ${b(`${f.own}.`)}`),
    (f) => (f.county ? undefined : `The typical tax bill was higher than in ${up(f)} ${f.many}.`)] },
  'bill.low': { topic: 'taxes', weight: 1, dated: true, line: billLine, heads: [
    (f) => (f.county ? bill(f, `was ${b(`${f.own}.`)}`) : `The typical property tax bill was ${b(`${f.own}.`)}`),
    (f) => (f.county ? undefined : `Property tax on the typical home was ${b(`${f.own}.`)}`),
    (f) => (f.county ? undefined : `The typical tax bill was lower than in ${down(f)} ${f.many}.`)] },
  'bill.mid': { topic: 'taxes', weight: 0.8, dated: true, plain: true, line: billLine, heads: [
    (f) => (f.x.near ? bill(f, `was ${b(f.own)}, close to the middle.`) : undefined),
    (f) => (f.county ? bill(f, `was ${b(`${f.own}.`)}`) : `The typical property tax bill was ${b(`${f.own}.`)}`),
    (f) => (f.county || f.x.near ? undefined : `Property tax on the typical home was ${b(`${f.own}.`)}`)] },
  'bill.top': { topic: 'taxes', weight: 1.1, dated: true, heads: [
    () => `The typical tax bill was ${b('$10,000 or more.')}`],
    line: (f) => `The Census Bureau stops counting a year’s property tax there. ${none(f, 'as much', f.x.tops)}${beside(f)}` },
  'bill.topmid': { topic: 'taxes', weight: 0.9, dated: true, plain: true, fact: true, heads: [
    () => `The typical tax bill was ${b('$10,000 or more.')}`],
    line: (f) => `The Census Bureau stops counting a year’s property tax there. ${none(f, 'as much', f.x.tops)}${beside(f)}` },
  'bill.up': { topic: 'taxes', weight: 1, dated: true, line: billChange, heads: [
    (f) => bill(f, `went from ${f.x.was} to ${b(`${f.own}.`)}`),
    (f) => bill(f, `rose from ${f.x.was} to ${b(`${f.own}.`)}`)] },
  'bill.down': { topic: 'taxes', weight: 1, dated: true, line: billChange, heads: [
    (f) => slower(f, 'The typical tax bill') ?? bill(f, `went from ${f.x.was} to ${b(`${f.own}.`)}`)] },
  'homerate.high': { topic: 'taxes', weight: 0.95, dated: true, line: rateLine, heads: [
    () => `The typical tax bill was ${b('big for what homes were worth.')}`,
    (f) => `The typical bill was ${b(f.own)} for each $100,000 of value.`] },
  'homerate.low': { topic: 'taxes', weight: 0.95, dated: true, line: rateLine, heads: [
    () => `The typical tax bill was ${b('small for what homes were worth.')}`,
    (f) => `The typical bill was ${b(f.own)} for each $100,000 of value.`] },
  'homerate.smallbill': { topic: 'taxes', weight: 1.15, dated: true, heads: [
    () => `The bill was small, and ${b('big for what homes were worth.')}`],
    line: (f) => `The property tax was ${b(f.x.bill!)}, less than in ${f.x.below} ${f.many}, about ${b(f.own)} for each $100,000 of value.${beside(f)}` },
  'homerate.bigbill': { topic: 'taxes', weight: 1.15, dated: true, heads: [
    () => `The bill was big, and ${b('small for what homes were worth.')}`],
    line: (f) => `The property tax was ${b(f.x.bill!)}, more than in ${f.x.below} ${f.many}, about ${b(f.own)} for each $100,000 of value.${beside(f)}` },

  /* ----- who gets the property tax ----- */
  'cents.high': { topic: 'taxes', levied: true, weight: 1.4, line: centsLine, heads: centsHeads },
  'cents.low': { topic: 'taxes', levied: true, weight: 1.4, line: centsLine, heads: centsHeads },
  'cents.mid': { topic: 'taxes', levied: true, weight: 1.4, plain: true, fact: true, line: centsLine, heads: centsHeads },

  /* ----- what city hall charges ----- */
  'tax.high': { topic: 'taxes', levied: true, weight: 1, line: taxLine, heads: [
    (f) => `${its(f.hall)} property tax was ${b(f.own)} a person.`,
    (f) => `${f.hall} charged ${b(f.own)} a person in property tax.`] },
  'tax.low': { topic: 'taxes', levied: true, weight: 1, line: taxLine, heads: [
    (f) => `${its(f.hall)} property tax was ${b(f.own)} a person.`,
    (f) => `${f.hall} charged ${b(f.own)} a person in property tax.`] },
  'tax.mid': { topic: 'taxes', levied: true, weight: 0.95, plain: true, line: taxLine, heads: [
    (f) => `${its(f.hall)} property tax was ${b(f.own)} a person.`,
    (f) => `${f.hall} charged ${b(f.own)} a person in property tax.`] },
  'tax.up': { topic: 'taxes', weight: 1.05, dated: true, line: taxChange, heads: [
    (f) => `${its(f.hall)} tax went from ${f.x.was} to ${b(f.own)} a person.`] },
  'tax.down': { topic: 'taxes', weight: 1.05, dated: true, line: taxChange, heads: [
    (f) => slower(f, `${its(f.hall)} property tax`) ?? `${its(f.hall)} tax went from ${f.x.was} to ${b(f.own)} a person.`] },
  'levy.high': { topic: 'taxes', weight: 1.1, dated: true, line: levyLine, heads: [
    (f) => `${its(f.hall)} property tax went up ${b(f.own)} from ${f.x.prev} to ${f.year}.`,
    (f) => `${f.hall} took ${b(`${f.own} more`)} property tax for ${f.year}.`] },
  'levy.low': { topic: 'taxes', weight: 1.1, dated: true, line: levyLine, heads: [
    (f) => (f.v <= -0.5 ? `${its(f.hall)} property tax went down ${b(`${fixed(-f.v)}%`)} from ${f.x.prev} to ${f.year}.` : undefined),
    (f) => (f.v <= -0.5 ? `${f.hall} took ${b(`${fixed(-f.v)}% less`)} property tax for ${f.year}.` : undefined),
    (f) => (f.v > -0.5 ? `${f.hall} took ${b(f.v === 0 ? 'the same' : 'about the same')} property tax as for ${f.x.prev}.` : undefined)] },
  'levy.mid': { topic: 'taxes', weight: 1, dated: true, plain: true, fact: true, line: levyLine, heads: [
    (f) => (f.v >= 0.5 ? `${its(f.hall)} property tax went up ${b(f.own)} from ${f.x.prev} to ${f.year}.` : undefined),
    (f) => (f.v >= 0.5 ? `${f.hall} took ${b(`${f.own} more`)} property tax for ${f.year}.` : undefined),
    (f) => (f.v <= -0.5 ? `${f.hall} took ${b(`${fixed(-f.v)}% less`)} property tax for ${f.year}.` : undefined),
    (f) => (Math.abs(f.v) < 0.5 ? `${f.hall} took ${b(f.v ? 'about the same' : 'the same')} property tax as for ${f.x.prev}.` : undefined)] },

  /* ----- sales tax: a rate has the day it holds from, or the quarter it was read for ----- */
  /* What a county page has is the rate outside its cities. */
  'sales.high': { topic: 'taxes', weight: 0.9, dated: true, line: salesLine, heads: [
    (f) => salesWas(f)] },
  'sales.low': { topic: 'taxes', weight: 0.9, dated: true, line: salesLine, heads: [
    (f) => salesWas(f)] },
  'sales.mid': { topic: 'taxes', weight: 0.75, dated: true, plain: true, line: salesLine, heads: [
    (f) => (f.x.near ? `${f.x.at}, the sales tax was ${b(f.own)}, close to the middle.` : undefined),
    (f) => salesWas(f)] },

  /* ----- schools ----- */
  'student.high': { topic: 'schools', weight: 1, line: studentLine, heads: [
    (f) => `${schools(f)} spent ${b(f.own)} on a student.`,
    (f) => (f.x.sub ? `${schools(f)} spent more on a student than ${up(f)} districts.` : `~More spent on a student than in ${up(f)} districts.`)] },
  'student.low': { topic: 'schools', weight: 1, line: studentLine, heads: [
    (f) => `${schools(f)} spent ${b(f.own)} on a student.`,
    (f) => (f.x.sub ? `${schools(f)} spent less on a student than ${down(f)} districts.` : `~Less spent on a student than in ${down(f)} districts.`)] },
  'student.mid': { topic: 'schools', weight: 0.9, plain: true, line: studentLine, heads: [
    (f) => `${schools(f)} spent ${b(f.own)} on a student${f.x.near ? ', close to the middle.' : '.'}`,
    (f) => `${schools(f)} spent ${b(f.own)} on a student.`] },
  'student.up': { topic: 'schools', weight: 0.95, dated: true, line: studentChange, heads: [
    (f) => `${schools(f)} spent ${b(f.own)} a student, up from ${f.x.was}.`,
    (f) => `Spending on a student went from ${f.x.was} to ${b(`${f.own}.`)}`] },
  'student.down': { topic: 'schools', weight: 0.95, dated: true, line: studentChange, heads: [
    (f) => slower(f, f.x.sub ? `${its(schools(f))} spending for a student` : 'Spending on a student') ?? `Spending on a student went from ${f.x.was} to ${b(`${f.own}.`)}`,
    (f) => (mixed(f) ? undefined : `${schools(f)} spent ${b(f.own)} a student, down from ${f.x.was}.`)] },
  'class.low': { topic: 'schools', weight: 0.95, dated: true, line: classLine, heads: classHeads },
  'class.high': { topic: 'schools', weight: 0.95, dated: true, line: classLine, heads: classHeads },
  'class.mid': { topic: 'schools', weight: 0.85, dated: true, plain: true, line: classLine, heads: classHeads },
  'pupils.down': { topic: 'schools', weight: 0.95, dated: true, line: pupilsLine, heads: [
    (f) => `${schools(f)} had ${b(`${num(Number(f.x.before) - f.v)} fewer students`)} than in ${f.x.since}.`,
    (f) => `${schools(f)} had ${b(`${-Number(f.x.change)}% fewer students`)} than in ${f.x.since}.`] },
  'pupils.up': { topic: 'schools', weight: 0.95, dated: true, line: pupilsLine, heads: [
    (f) => `${schools(f)} had ${b(`${num(f.v - Number(f.x.before))} more students`)} than in ${f.x.since}.`,
    (f) => `${schools(f)} had ${b(`${f.x.change}% more students`)} than in ${f.x.since}.`] },
  'pupils.mid': { topic: 'schools', weight: 0.8, dated: true, plain: true, fact: true, line: pupilsLine, heads: [
    (f) => `${schools(f)} had ${b('about as many students')} as in ${f.x.since}.`] },
  'fed.high': { topic: 'schools', weight: 0.85, line: fedLine, heads: [
    (f) => `${b(`${upper(f.own)} of every $100`)} for ${f.x.sub || 'schools'} was federal money.`] },
  'fed.low': { topic: 'schools', weight: 0.85, line: fedLine, heads: [
    (f) => `${b(`${upper(f.own)} of every $100`)} for ${f.x.sub || 'schools'} was federal money.`] },
  'grad.high': { topic: 'schools', weight: 0.9, line: (f) => `${f.name} counted ${shareSaid(f) || f.v >= 99.95 ? 'that' : b(f.own)} in ${f.year}.${beside(f)}`, heads: [
    (f) => { const n = f.v < 99.5 ? `${fixed(f.v)} of 100` : f.v < 100 ? 'Nearly all' : 'All students'; return f.x.sub ? `${b(n)} at ${f.x.sub} finished in four years.` : `${b(n)} finished high school in four years.`; }] },
  'votes.lost': { topic: 'schools', weight: 1.4, dated: true, heads: [
    /* What was voted on, and never "yes to the schools": it was about borrowing. */
    (f) => `${b(`${fixed(f.v)} of 100`)} voted to borrow for ${f.x.sub || 'schools'}. It needed ${f.x.need}.`,
    (f) => (f.x.several ? `${b(`${fixed(f.v)} of 100`)} voted to borrow for ${f.x.sub}.` : undefined)], line: (f) => `${/It needed/.test(String(f.x.head)) ? '' : `It needed ${f.x.need}. `}In ${f.x.when}, ${f.name} asked to borrow ${b(f.x.asked!)}. In ${f.state}, ${f.x.odd} of ${f.x.all} such votes since ${f.x.since} got more than half and less than ${f.x.need} of 100.` },
  'bus.high': { topic: 'schools', weight: 1.1, heads: [(f) => `${b(`${fixed(f.v)} of 100`)} riders on the school bus went to a private school.`], line: (f) => `${f.name} bused them with its own students in ${f.year}.${beside(f)}` },

  /* ----- police, and what they count ----- */
  'police.high': { topic: 'safety', weight: 0.95, line: policeLine, heads: [
    (f) => `~More police ${f.x.officers ? 'officers' : 'jobs'} for each resident than in ${up(f)} ${f.many}.`,
    (f) => `~One police ${f.x.officers ? 'officer' : 'job'} for every ${b(`${people(f.v)} people.`)}`] },
  'police.low': { topic: 'safety', weight: 0.95, line: policeLine, heads: [
    (f) => `~Fewer police ${f.x.officers ? 'officers' : 'jobs'} for each resident than in ${down(f)} ${f.many}.`,
    (f) => `~One police ${f.x.officers ? 'officer' : 'job'} for every ${b(`${people(f.v)} people.`)}`] },
  'police.mid': { topic: 'safety', weight: 0.8, plain: true, line: policeLine, heads: [
    (f) => `~One police ${f.x.officers ? 'officer' : 'job'} for every ${b(`${people(f.v)} people`)}${f.x.near ? ', close to the middle.' : '.'}`,
    (f) => `~One police ${f.x.officers ? 'officer' : 'job'} for every ${b(`${people(f.v)} people.`)}`] },
  'theft.down': { topic: 'safety', weight: 1, dated: true, line: countLine, heads: [
    (f) => `Property crime fell ${b(`${-Number(f.x.change)}%`)} from ${f.x.since} to 2025.`,
    (f) => `Thefts and break-ins fell ${b(`${-Number(f.x.change)}%`)} from ${f.x.since} to 2025.`] },
  'cars.down': { topic: 'safety', weight: 1.05, dated: true, line: countLine, heads: [
    (f) => { const n = Number(f.x.count); return n > 10 ? undefined : n ? `${b(`${upper(few(n))} stolen ${n === 1 ? 'car' : 'cars'}`)} ${n === 1 ? 'was' : 'were'} reported here in 2025.` : `${b('No car')} was reported stolen here in 2025.`; },
    (f) => `Car thefts fell ${b(`${-Number(f.x.change)}%`)} from ${f.x.since} to 2025.`,
    (f) => `Police counted ${b(`${-Number(f.x.change)}% fewer`)} stolen cars than in ${f.x.since}.`] },
  'burglary.down': { topic: 'safety', weight: 1, dated: true, line: countLine, heads: [
    (f) => `Burglaries fell ${b(`${-Number(f.x.change)}%`)} from ${f.x.since} to 2025.`,
    (f) => `Police counted ${b(`${-Number(f.x.change)}% fewer`)} burglaries than in ${f.x.since}.`] },
  'violent.down': { topic: 'safety', weight: 1, dated: true, line: countLine, heads: [(f) => `Violent crime fell ${b(`${-Number(f.x.change)}%`)} from ${f.x.since} to 2025.`] },
  'theft.low': { topic: 'safety', weight: 0.85, heads: thefts, line: theftLine },
  'theft.high': { topic: 'safety', weight: 0.9, later: true, hard: true, heads: thefts, line: theftLine },
  'violent-few.none': { topic: 'safety', weight: 0.9, dated: true, heads: [() => `${b('No violent crime')} was reported here in 2025.`, () => `Police counted ${b('no violent crime')} here in 2025.`],
    line: (f) => `They counted ${f.x.thefts}. ${upper(few(Number(f.x.also)))} of the other ${num(f.n)} small ${f.many} counted in ${f.state} had no violent crime, either.` },
  'theft-few.none': { topic: 'safety', weight: 1, dated: true, heads: [() => `${b('No theft or break-in')} was reported here in 2025.`, () => `Police counted ${b('no theft')} or break-in here in 2025.`],
    line: (f) => `A crime that nobody reported isn’t in it. ${upper(few(Number(f.x.also)))} of the other ${num(f.n)} small ${f.many} counted in ${f.state} had none, either.` },

  /* ----- who works for the place, and its money ----- */
  'staff.none': { topic: 'hall', weight: 0.95, heads: [
    (f) => `${b('Nobody worked full time')} for this ${f.what}.`,
    (f) => `This ${f.what} had ${b('no full-time workers.')}`,
    (f) => (Number(f.x.part) > 0 ? `This ${f.what} ran on ${b(`${s(Number(f.x.part), 'part-time worker')}.`)}` : undefined)],
    line: (f) => `${f.x.runs ? 'Nobody worked full time' : Number(f.x.part) > 0 ? `${upper(s(Number(f.x.part), 'person', 'people'))} worked part time` : 'Nobody worked part time'}${yearIn(f)}${f.x.runs || Number(f.x.part) > 0 ? '' : ', either'}. ${none(f, 'nobody full time, either')}${f.x.w ? ' {W} had {V}.' : ''}` },
  'staff.one': { topic: 'hall', weight: 1.2, heads: [(f) => `${b('One person')} worked full time for this ${f.what}.`, (f) => `This ${f.what} had ${b('one full-time worker.')}`],
    line: (f) => say(Number(f.x.part) > 0 ? `${upper(few(Number(f.x.part)))} more worked part time${yearIn(f)}.` : yearIn(f) && `That was${yearIn(f)}.`) + beside(f) },
  'staff.some': { topic: 'hall', weight: 1.15, plain: true, fact: true, heads: [(f) => `${b(`${upper(few(f.v))} people`)} worked full time for this ${f.what}.`, (f) => `This ${f.what} had ${b(`${few(f.v)} full-time workers.`)}`],
    line: (f) => say(Number(f.x.part) > 0 ? `${upper(few(Number(f.x.part)))} more worked part time${yearIn(f)}.` : yearIn(f) && `That was${yearIn(f)}.`) + beside(f) },
  'jobs.high': { topic: 'hall', weight: 0.9, line: jobsLine, heads: [
    (f) => `~More ${f.what} workers for each resident than in ${up(f)} ${f.many}.`,
    (f) => `~One ${f.what} worker for every ${b(`${people(f.v)} people.`)}`] },
  'jobs.low': { topic: 'hall', weight: 0.9, line: jobsLine, heads: [
    (f) => `~Fewer ${f.what} workers for each resident than in ${down(f)} ${f.many}.`,
    (f) => `~One ${f.what} worker for every ${b(`${people(f.v)} people.`)}`] },
  'jobs.mid': { topic: 'hall', weight: 0.8, plain: true, line: jobsLine, heads: [
    (f) => `~One ${f.what} worker for every ${b(`${people(f.v)} people`)}${f.x.near ? ', close to the middle.' : '.'}`,
    (f) => `~One ${f.what} worker for every ${b(`${people(f.v)} people.`)}`] },
  'owe.high': { topic: 'hall', weight: 1, line: oweLine, heads: [
    (f) => `~More debt for each resident than in ${up(f)} ${f.many}.`,
    (f) => `This ${f.what} owed ${b(f.own)} a person.`] },
  'owe.low': { topic: 'hall', weight: 1, line: oweLine, heads: [
    (f) => `~Less debt for each resident than in ${down(f)} ${f.many}.`,
    (f) => `This ${f.what} owed ${b(f.own)} a person.`] },
  'owe.none': { topic: 'hall', weight: 1, heads: [
    (f) => `This ${f.what} had ${b(`no ${f.x.nothing}.`)}`],
    line: (f) => `It told the state so for ${f.year}. ${none(f, 'none, either')}${beside(f)}` },
  'owe.mid': { topic: 'hall', weight: 0.85, plain: true, line: oweLine, heads: [
    (f) => `This ${f.what} owed ${b(f.own)} a person.`] },
  'owe.up': { topic: 'hall', weight: 1, dated: true, line: oweChange, heads: [(f) => owed(f) ?? kept(went(f, `This ${its(f.what)} ${f.x.brief}`, ' a person')) ?? went(f, `This ${its(f.what)} debt`, ' a person')] },
  'owe.down': { topic: 'hall', weight: 1, dated: true, line: oweChange, heads: [(f) => slower(f, `This ${its(f.what)} ${f.x.brief}`) ?? owed(f) ?? kept(went(f, `This ${its(f.what)} ${f.x.brief}`, ' a person')) ?? went(f, `This ${its(f.what)} debt`, ' a person')] },
  'plan.high': { topic: 'hall', weight: 1, dated: true, line: planLine, heads: [
    (f) => `For ${f.year}, this ${f.what} planned to spend ${b(f.own)} a person.`,
    (f) => `This ${f.what} planned to spend ${b(f.own)} a person.`] },
  'plan.low': { topic: 'hall', weight: 1, dated: true, line: planLine, heads: [
    (f) => `For ${f.year}, this ${f.what} planned to spend ${b(f.own)} a person.`,
    (f) => `This ${f.what} planned to spend ${b(f.own)} a person.`] },
  'plan.mid': { topic: 'hall', weight: 0.85, dated: true, plain: true, line: planLine, heads: [
    (f) => `For ${f.year}, this ${f.what} planned to spend ${b(f.own)} a person.`,
    (f) => `This ${f.what} planned to spend ${b(f.own)} a person.`] },
  'spend.high': { topic: 'hall', weight: 0.9, line: spendLine, heads: [
    (f) => `~More spending for each resident than in ${up(f)} ${f.many}.`,
    (f) => `This ${f.what} spent ${b(f.own)} a person.`] },
  'spend.low': { topic: 'hall', weight: 0.9, line: spendLine, heads: [
    (f) => `~Less spending for each resident than in ${down(f)} ${f.many}.`,
    (f) => `This ${f.what} spent ${b(f.own)} a person.`] },
  'spend.mid': { topic: 'hall', weight: 0.8, plain: true, line: spendLine, heads: [
    (f) => `This ${f.what} spent ${b(f.own)} a person.`] },

  /* ----- water: violations as the EPA counts them ----- */
  'water.open': { topic: 'water', weight: 1.25, dated: true, heads: [
    (f) => `${b(upper(s(Number(f.x.open), 'violation')))} at the water system ${Number(f.x.open) === 1 ? 'wasn’t' : 'weren’t'} resolved.`],
    line: (f) => say(f.x.open !== f.v ? `The EPA lists ${b(s(f.v, 'health violation'))} in five years.` : f.v === 1 ? 'It was the one health violation in five years.' : 'Those were all of its health violations in five years.', LEAD, none(f, 'none', f.x.none)) },
  'water.broken': { topic: 'water', weight: 1, dated: true, heads: [
    /* The years stand in the headline. Where "eight" doesn't fit, "8" does. */
    (f) => `${b(upper(s(f.v, 'health violation')))} at the water system in five years.`,
    (f) => `${b(`${num(f.v)} health violation${f.v === 1 ? '' : 's'}`)} at the water system in five years.`,
    (f) => `In five years, the water system had ${b(`${num(f.v)} health violation${f.v === 1 ? '' : 's'}.`)}`],
    line: (f) => say(f.v > 2 ? 'One problem can count many times.' : f.v === 2 && 'One problem can count twice.', fate(f), LEAD, none(f, 'none', f.x.none)) },
  /* "No violation" sounds like "safe", so no page opens with it. */
  'water.clean': { topic: 'water', weight: 0.8, later: true, dated: true, plain: true, fact: true, heads: [
    () => `${b('No health violation')} at the water system in five years.`,
    () => `In five years, the water system had ${b('no health violation.')}`],
    line: (f) => say('The EPA lists no missed or late test, either.', LEAD, none(f, 'a health violation', f.more)) },

  /* ----- voting ----- */
  'turnout.high': { topic: 'voting', weight: 0.9, line: wayLine, heads: [
    (f) => (f.county ? `${b(`${fixed(f.v)} of 100`)} adult citizens in ${f.county} voted.` : `${b(`${fixed(f.v)} of 100`)} adult citizens voted here.`),
    (f) => (f.county ? `${b(`${fixed(f.v)} of 100`)} adult citizens in the ${f.x.seat} voted.` : undefined),
    (f) => (f.county ? undefined : `A larger share of citizens voted than in ${up(f)} ${f.many}.`)] },
  'vote.high': { topic: 'voting', weight: 0.95, line: voteLine, heads: [
    came] },
  'vote.mid': { topic: 'voting', weight: 0.9, plain: true, fact: true, line: voteLine, heads: [came] },
  'polls.high': { topic: 'voting', weight: 0.85, line: wayLine, heads: ways(() => 'came on election day') },
  'early.high': { topic: 'voting', weight: 0.85, line: wayLine, heads: ways(() => 'came early, in person') },
  'mail.high': { topic: 'voting', weight: 0.85, line: wayLine, heads: ways(onMail) },
  'ways.mid': { topic: 'voting', weight: 0.7, plain: true, fact: true, line: wayLine, heads: ways((f) => (f.x.way === 'by mail' ? onMail(f) : `came ${f.x.way}`)) },
  'bodies.high': { topic: 'hall', weight: 0.9, dated: true, line: bodiesLine, heads: [
    (f) => `${b(`${upper(few(f.v))} public bodies`)} tax or serve people ${here(f)}.`,
    (f) => `${f.county ?? `This ${f.what}`} has ${b(`${few(f.v)} public bodies.`)}`,
    (f) => `${f.county ?? `This ${f.what}`} has ${b(`${few(f.v)} public bodies.`)}`] },
  'bodies.mid': { topic: 'hall', weight: 0.9, dated: true, plain: true, fact: true, line: bodiesLine, heads: [
    (f) => `${b(`${upper(few(f.v))} public bodies`)} tax or serve people ${here(f)}.`,
    (f) => `${f.county ?? `This ${f.what}`} has ${b(`${few(f.v)} public bodies.`)}`,
    (f) => `${f.county ?? `This ${f.what}`} has ${b(`${few(f.v)} public bodies.`)}`] },
};

/* ---------- does it fit ---------- */

const WIDE = (letters as unknown as { heavy: Record<string, [number, string]> }).heavy;
/** The page's headline is a little heavier than the letters that were measured, and so a little wider. */
const HEAVIER = 1.022;
/** How wide a headline is, in its own height. */
export const heavy = (t: string): number => [...t].reduce((n, c) => n + ((WIDE[c]?.[0] ?? 600) * HEAVIER) / 1000 - 0.034, 0);
/** How many lines a headline takes on a phone 402 pixels wide, in the page's letters. */
export function lines(head: string, size = 40, room = 366): number {
  const wide = (t: string) => heavy(t) * size;
  let n = 1, x = 0;
  for (const word of head.replaceAll('**', '').split(' ')) { const w = wide(word), gap = x ? wide(' ') : 0; if (x && x + gap + w > room) { n++; x = w; } else x += gap + w; }
  return n;
}
/** "In 2022, this village had no full-time workers." A name keeps its capital. */
export const dated = (head: string, year: string, names: string[] = [], levied = false): string => `${levied ? 'For' : 'In'} ${year}, ${names.some((n) => n && head.replaceAll('**', '').startsWith(n)) ? head : head.replace(/^(\**)([A-Z])/, (_, stars: string, c: string) => stars + c.toLowerCase())}`;
/** The first form from `at` on that can be said here and fits into three lines, in the page's smaller size when it has to. Its year stands in it, or in the
    line below when there is no room and the headline has a verb that says it was then. A district with a long name is "Schools", where it is the only one. */
export function headOf(kind: Kind, f: Fact, at: number, forms = kind.heads): [head: string, form: number] | undefined {
  return headFor(kind, f, at, forms) ?? (f.x.sub && !f.x.several ? headFor(kind, { ...f, x: { ...f.x, sub: '' } }, at, forms) : undefined);
}
function headFor(kind: Kind, f: Fact, at: number, forms: Form[]): [head: string, form: number] | undefined {
  type Said = readonly [head: string, form: number];
  /* Where several districts serve a place, the sentence has to say which one. */
  const all: Said[] = forms.map((_, i) => (at + i) % forms.length).flatMap((i) => { const t = forms[i]!(f); return t && !(f.x.several && !t.includes(String(f.x.sub))) ? [[t, i] as const] : []; });
  const fits = (some: Said[]) => some.find(([t]) => lines(t) <= 3) ?? some.find(([t]) => lines(t, 34) <= 3), names = [String(f.x.sub ?? ''), f.county ?? ''];
  const fit = kind.dated ? fits(all) : fits(all.map(([t, i]) => [dated(t.replace(/^~/, ''), f.year, names, kind.levied), i])) ?? fits(all.filter(([t]) => !t.startsWith('~')));
  return fit && [fit[0], fit[1]];
}
