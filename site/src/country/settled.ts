/* The facts of a place as they may be told. engine/facts.py writes them into the database, and those about spending are settled
   again here when somebody reads them: the largest part by most.ts, and every number by whether somebody has confirmed it, by
   checked.ts. Every reader comes through here: the page, the address comparison, the card for programs, the MCP. No database here,
   because the Worker runs this too. */
import { billsRight } from '../../../mcp/src/bills.ts';
import { heldBack } from '../../../mcp/src/corrected.ts';
import { cutFact } from '../../../mcp/src/months.ts';
import { money } from './amounts.ts';
import { Amount, amountOf, caution, DISAGREE, HUGE, trust, type Item, type Sized } from './checked.ts';
import { CLAIMS, withLead } from './lead.ts';
import { INSIDE, most, OTHER, type Part } from './most.ts';
import { seated } from './seats.ts';
import type { Card, Fact, Kind } from './types.ts';
import { sentences } from './words.ts';

/** The words of BIG in engine/facts.py, and the two that it leaves out. */
const NAMES: Record<string, string> = {
  Fire: 'fire protection', 'Water and sewer': 'water and sewers', 'Public assistance': 'help for people with low incomes', 'Payments to other governments': 'payments to other places',
};
const named = (category: string): string => NAMES[category] ?? category.toLowerCase();
type Who = Pick<Card, 'id' | 'kind' | 'population'>;
const DOUBTED: Partial<Record<Kind, string[]>> = { county: ['Fire', 'Roads'] };
/** Is the number for this wrong too often to be named, in places like this one? One county in five has another amount for roads in its
    state's list, and for fire only five counties could be compared. */
export const doubted = (category: string, { kind }: Pick<Who, 'kind'>): boolean => !!DOUBTED[kind]?.includes(category);

/** What a place spent by service and year, and which numbers under its facts the Census Bureau mostly estimated itself, as two more columns beside its facts. In that query the place
    is called p. */
export const SPENT = `CASE WHEN p.kind<>'school' THEN (SELECT json_group_array(json_object('category',s.category,'value',s.value,'through',s.through,'period',s.period))
  FROM figures s WHERE s.place=p.pk AND s.measure=(SELECT pk FROM measures WHERE id='us/spending-governments/spending')) END spent,
  (SELECT json_group_array(e.id||'|'||g.category||'|'||g.through) FROM measures e JOIN figures g ON g.measure=e.pk AND g.place=p.pk
  WHERE e.id IN ('us/spending-governments/spending','us/spending-schools/current','us/services-government-jobs/full_time') AND g.status='estimated') filled`;
/** A line of the national file as the database has it. Nobody prints it: `lines` makes Amounts of it. */
export type Raw = { category: string; value: number; period: string };
type Line = Part & { through: string; period: string };
type Told = Pick<Fact, 'id' | 'say' | 'through'> & Partial<Pick<Fact, 'short' | 'label' | 'rule' | 'bars' | 'apart' | 'trust' | 'careful'>>;

/** Each line with what is known about it. */
export const lines = <T extends Raw>(spent: T[], who: Sized): (Omit<T, 'value'> & { amount: Amount })[] =>
  spent.map(({ value, ...s }) => ({ ...s, amount: amountOf(value, who, s.category, s.period) }));

const COUNT = 'by the Census Bureau’s count', upper = (s: string): string => s[0].toUpperCase() + s.slice(1);
const none = { trust: 'contradicted' as const, say: DISAGREE, short: '', label: '', bars: undefined, apart: undefined };

/** From ten times the middle on, the part that makes a total so large. The largest line, also when it is the one without a name, and only
    when it is half of all. Below that it isn't the reason. Nothing where another count contradicts that line or the total. `each` is what
    stands there for each resident. */
export function partOfIt(year: Part[], all: Part, each: Amount | undefined, who: Pick<Who, 'kind'>): string {
  if (!each?.far || each.far.times < HUGE) return '';
  const { parts: [first], rest } = most(year), top = rest && (!first || rest.amount.over(first.amount) > 1) ? rest : first;
  const share = top && !doubted(top.category, who) && top.amount.over(all.amount) >= 0.5 ? top.amount.of(all.amount).says : undefined;
  return share ? `The Census Bureau’s file puts ${share} of its spending under ${top === rest ? `${OTHER}, ${INSIDE}` : named(top!.category)}.` : '';
}

/** The largest part. Which one it is, how much it is, the total and what comes next are decided one by one. */
function largest<F extends Told>(f: F, year: Line[], all: Line, who: Who): F {
  const { parts: [first, second], rest, sure } = most(year);
  if (!first) return f;
  const known = trust(who, 'biggest', first.period);
  if (known === 'contradicted') return { ...f, ...none };
  if (rest && !sure) {
    const share = rest.amount.of(all.amount), much = share.exact === undefined ? undefined : rest.amount.exact, then = first.amount.exact;
    if (!share.says) return { ...f, ...none };
    return { ...f, ...(much === undefined && { trust: 'unchecked' as const }), short: share.says, label: `of spending went to ${OTHER}, such as trash or an airport`,
      say: `We can’t say, because the largest part, ${share.says}, is ${OTHER}, ${INSIDE}.${much === undefined ? '' : ` That is ${money(much)}.${then === undefined ? '' : ` Then came ${named(first.category)}, with ${money(then)}.`}`}` };
  }
  const share = first.amount.of(all.amount), name = named(first.category), much = first.amount.exact;
  if (known === 'unchecked') {
    const about = share.as('unchecked').says;
    return share.says ? { ...f, trust: known, short: about, label: `of spending probably went to ${name}`, say: `Probably ${name}: ${about} of its spending, ${COUNT}. ${caution(who.kind, 'biggest')}` } : { ...f, ...none };
  }
  /* The winner is confirmed. A share needs its amount and the total, too. */
  if (share.exact === undefined || much === undefined)
    return { ...f, trust: 'unchecked', short: '', label: '', say: `${upper(name)}. ${much !== undefined ? `That was ${money(much)}${share.says ? `, ${share.says} of its spending. Nobody has confirmed the total.` : '. What share of its money that is we can’t say, because the state’s own list has another total.'}` : first.amount.trust === 'contradicted' ? 'The state’s own list says so, too. It has another amount, so we can’t say how much.' : 'The state’s own list says so, too.'}` };
  const next = second && !doubted(second.category, who) ? second.amount.exact : undefined, between = rest && sure < 2 ? rest.amount.exact : undefined;
  return { ...f, short: share.says!, label: `of spending went to ${name}`,
    say: `The largest share of that spending, ${share.says}, went to ${name}: ${money(much)}.${next === undefined || (rest && sure < 2 && between === undefined) ? '' : ` Next came ${between === undefined ? '' : `${OTHER}, with ${money(between)}, and `}${named(second.category)}, with ${money(next)}.`}` };
}

/** What a sentence of engine/facts.py says beside its number: other places and other years, which nobody has checked either. */
const BESIDE = /^(?:The middle among|This is far from|We don't know why yet)|^In [^,]*\d{4} it was /;
const alone = (say: string) => sentences(say).filter((s) => !BESIDE.test(s)).join(' ');
/** The amount for each resident that stands in a sentence. */
const printed = <F extends Told>(f: F, all: Amount): Amount | undefined => (/^for each resident/.test(f.label ?? '') ? all.printed(Number((f.short ?? '').replace(/[$,]/g, ''))) : undefined);
/** In all, or for police. */
function amount<F extends Told>(f: F, { amount: a }: Line, item: Item): F {
  const { bars: _, ...rest } = f;
  if (a.trust === 'contradicted') return { ...f, ...none };
  /* Two counts of the Bureau don't fit together. The sentence names both, and it may not sound surer than it is. */
  if (f.apart) return a.exact !== undefined ? f : { ...f, say: f.say.replace(f.short ?? '', a.says!), short: a.says };
  if (a.trust === 'confirmed') return { ...(rest as F), say: alone(f.say) };
  /* Police are right more often, so they keep their digits. */
  if (item === 'police') return { ...(rest as F), trust: a.trust, say: a.tell(() => alone(f.say))! };
  const each = printed(f, a);
  const date = / (in (?:the year ending \w+ )?\d{4})/.exec(` ${(f.label ?? '').replace(/^for each resident(?: on police)?, |^spent (?:on police, )?/, '')}`)?.[1] ?? '', why = /^The Census Bureau's file for \d{4} .+?\.(?= In )/.exec(f.say)?.[0];
  return { ...(rest as F), trust: a.trust, careful: (each ?? a).careful(), short: (each ?? a).says!, say: `${why ? `${why} ` : ''}${a.tell((says) => `${upper(says)}${each ? `, or ${each.says!.replace('about ', '')} for each resident` : ''}, ${date}, ${COUNT}.`, ...(each ? [each] : []))}` };
}

/** "It is one of 11 special districts in Walker County. It spent $971,000 in 2021." The second half only where it is confirmed. */
function opened<F extends Told>(f: F, spent: Line[], who: Who): F {
  const sure = (s: string) => !/^It spent \$/.test(s) || who.kind === 'state' || spent.some((x) => !x.category && x.amount.exact !== undefined && s.includes(money(x.amount.exact)));
  return { ...f, say: sentences(f.say).filter(sure).join(' ') };
}

/** Washington has a second total, its auditor's, and the answer about spending gives that one. "$2,090 for each resident, in 2021" stood on
    the page of an address, beside $2,509 one tap further. So the first says whose it is, and what makes the two differ. */
const BUILT = 'It counts construction, which the state auditor’s total doesn’t.';
function whose<F extends Told>(f: F, { id, kind }: Who): F {
  if (!id.startsWith('wa/') || !['city', 'county'].includes(kind) || !f.short || !f.label || f.label.includes(COUNT)) return f;
  const [first = '', ...rest] = sentences(f.say);
  return { ...f, label: `${f.label}, ${COUNT}`, say: [first.replace(/\.$/, `, ${COUNT}.`), ...rest, BUILT].join(' ') };
}

/** The facts about drinking water. */
const WET = new Set(['water', 'water-system', 'water-systems']);
/** What the Census Bureau prints for the highest bills. It asks for the amount, and gives nothing closer. */
export const TOP = 'The Census Bureau says only that it is $10,000 or more, so it can be much more.';
/** The number that a fact stands on. An estimate of the Census Bureau is told as one in the answer, and is no fact about the place. engine/facts.py leaves it out since December 26,
    2026. The databases keep the older facts until the data is published again, and after that nothing here finds any. */
const STANDS: Partial<Record<string, string>> = { spending: 'us/spending-governments/spending|', police: 'us/spending-governments/spending|Police', staff: 'us/services-government-jobs/full_time|', 'per-student': 'us/spending-schools/current|' };
/** Is the largest part an estimate, or could one be larger? */
const unknown = (year: Line[], guess: (category: string) => boolean): boolean => { const { parts: [first] } = most(year.filter((s) => !guess(s.category))); return year.some((s) => s.category && guess(s.category) && (!first || s.amount.over(first.amount) > 1)); };
export function settled<F extends Told>(facts: F[], raw: (Raw & { through: string })[], who: Who, filled: readonly string[] = []): F[] {
  const spent = lines(raw, who), estimates = new Set(filled);
  return facts.flatMap((f) => {
    if (heldBack(who.id, f)) return [];
    if (estimates.has(`${STANDS[f.id]}|${f.through}`)) return [];
    if (WET.has(f.id) && CLAIMS.test(f.say)) return [{ ...f, say: withLead(f.say) }];
    if (f.id === 'crime') return [cutFact(who.id, f)];
    if (f.id === 'congress') return [seated(f, who.id.split('/')[0]!)];
    /* These hold the place against others by what it spent. */
    if (f.id === 'opening') return who.kind !== 'state' && (f.rule === 'runs' || f.rule === 'police') ? [] : [opened(f, spent, who)];
    if (f.id === 'tax-bill' && /^\$10,000 or more/.test(f.short ?? '')) return [{ ...f, say: f.say.replace('The survey gives no closer number.', TOP) }];
    if (!['spending', 'police', 'biggest'].includes(f.id)) return [f];
    const year = spent.filter((s) => s.through === f.through), all = year.find((s) => !s.category), row = f.id === 'police' ? year.find((s) => s.category === 'Police') : all;
    if (!all || !row) return [f];
    if (f.id === 'biggest') {
      const guess = (category: string) => estimates.has(`us/spending-governments/spending|${category}|${f.through}`);
      /* Only what is larger than every estimate has its place in the order. */
      const kept = year.filter((s) => !guess(s.category) && (!s.category || !year.some((g) => g.category && guess(g.category) && g.amount.over(s.amount) > 1)));
      return guess('') || unknown(year, guess) ? [] : [largest(f, kept, all, who)];
    }
    if (who.kind === 'state') return [f];
    const told = amount(f, row, f.id === 'police' ? 'police' : 'spending'), part = f.id === 'spending' && told.trust !== 'contradicted' && partOfIt(year, all, printed(f, all.amount), who);
    const mine = f.id === 'spending' && !told.trust && !f.apart ? whose(told, who) : told;
    return [part ? { ...mine, say: `${mine.say} ${part}` } : mine];
  });
}
/** The facts of a row that was read with SPENT beside them. */
export const factsOf = <F extends Told>(row: { facts: string | null; spent: string | null; filled: string | null }, who: Who): F[] => settled(JSON.parse(billsRight(who.id, row.facts ?? '[]')) as F[], JSON.parse(row.spent ?? '[]') as (Raw & { through: string })[], who, JSON.parse(row.filled ?? '[]') as string[]);
