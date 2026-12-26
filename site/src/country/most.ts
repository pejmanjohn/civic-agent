/* What a place spent the most on, as far as the Census Bureau's count can tell. Its page, its pictures, the comparison by
   address and every answer ask here, so no two of them name two things. No database here, because the Worker runs this too. */
import { money, percent } from './amounts.ts';
import type { Fact, Kind } from './types.ts';

/** One line of the count for everything that has no name of its own there: trash, airports, parking, benefits of the staff,
    and whatever a place didn't sort. See `classify` in places/us/spending-governments/extract.py. */
export const REST = 'Other services';
/** What the line holds, to go on after "doesn’t name". */
export const INSIDE = 'such as trash, staff benefits or an airport';
export interface Part { category: string; value: number }

export interface Most<T extends Part> {
  /** The parts with a name, the largest first. */
  parts: T[];
  /** The line without names. */
  rest?: T;
  /** So many of `parts` are surely the largest, in this order. One thing in `rest` can be larger than any that comes after
      them, and with 0 nobody can say what the largest is. */
  sure: number;
}
export function most<T extends Part>(all: T[]): Most<T> {
  const has = all.filter((p) => p.category && p.value > 0).sort((a, b) => b.value - a.value);
  const rest = has.find((p) => p.category === REST), parts = has.filter((p) => p !== rest);
  return { parts, rest, sure: parts.filter((p) => p.value >= (rest?.value ?? 0)).length };
}

/* ---------- the fact called biggest ---------- */

/** The words of BIG in engine/facts.py, and the two that it leaves out. */
const NAMES: Record<string, string> = {
  Fire: 'fire protection', 'Water and sewer': 'water and sewers', 'Public assistance': 'help for people with low incomes', 'Payments to other governments': 'payments to other places',
};
const named = (category: string): string => NAMES[category] ?? category.toLowerCase();
/** Numbers that are wrong too often to be named. The same as `unsaid` in engine/facts.py. */
export const DOUBTED: Partial<Record<Kind, string[]>> = { county: ['Fire', 'Roads'], city: ['Fire'], town: ['Fire'] };

/** What a place spent by service and year, as one more column beside its facts. In that query the place is called p. */
export const SPENT = `CASE WHEN p.kind NOT IN ('school','district') THEN (SELECT json_group_array(json_object('category',s.category,'value',s.value,'through',s.through))
  FROM figures s WHERE s.place=p.pk AND s.measure=(SELECT pk FROM measures WHERE id='us/spending-governments/spending')) END spent`;
type Spent = Part & { through: string };
type Told = Pick<Fact, 'id' | 'say' | 'through'> & Partial<Pick<Fact, 'short' | 'label'>>;

/** The facts of a place as they can be told. engine/facts.py chooses the largest part without the line that has no names, and
    without interest and payments to others, so that fact is written again here from the amounts. */
export function settled<F extends Told>(facts: F[], spent: Spent[], kind: Kind): F[] {
  return facts.map((f) => {
    const year = f.id === 'biggest' ? spent.filter((s) => s.through === f.through) : [], all = year.find((s) => !s.category)?.value;
    const { parts: [first, second], rest, sure } = most(year);
    if (!all || !first) return f;
    const share = (p: Part) => percent((100 * p.value) / all), next = second && !DOUBTED[kind]?.includes(second.category) ? named(second.category) : '';
    if (rest && !sure)
      return { ...f, short: share(rest), label: 'of spending went to services that the count doesn’t name',
        say: `We can’t say, because the largest part, ${share(rest)}, is for everything that the Census Bureau’s count doesn’t name, ${INSIDE}. That is ${money(rest.value)}. Of what it names, ${named(first.category)} came first, with ${money(first.value)}.` };
    return { ...f, short: share(first), label: `of spending went to ${named(first.category)}`,
      say: `The largest share of that spending, ${share(first)}, went to ${named(first.category)}: ${money(first.value)}.${next && (sure > 1 ? ` Next came ${next}, with ${money(second.value)}.` : ` Of the other parts that the count names, ${next} came next, with ${money(second.value)}.`)}` };
  });
}
/** The facts of a row that was read with SPENT beside them. */
export const factsOf = <F extends Told>(row: { facts: string | null; spent: string | null }, kind: Kind): F[] => settled(JSON.parse(row.facts ?? '[]') as F[], JSON.parse(row.spent ?? '[]') as Spent[], kind);
