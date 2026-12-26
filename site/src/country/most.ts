/* What a place spent the most on, as far as the Census Bureau's count can tell. Its page, its pictures, the comparison by
   address and every answer ask here, so no two of them name two things. No database here, because the Worker runs this too. */
import type { Amount } from './checked.ts';

/** One line of the count for everything that has no name of its own there: trash, airports, parking, benefits of the staff,
    and whatever a place didn't sort. See `classify` in places/us/spending-governments/extract.py. */
export const REST = 'Other services';
/** What people read for it. */
export const OTHER = '“other costs”', INSIDE = 'such as trash, staff benefits or an airport';
export interface Part { category: string; amount: Amount }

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
  const has = all.filter((p) => p.category && p.amount.some).sort((a, b) => (b.amount.over(a.amount) > 1 ? 1 : b.amount.over(a.amount) < 1 ? -1 : 0));
  const rest = has.find((p) => p.category === REST), parts = has.filter((p) => p !== rest);
  return { parts, rest, sure: parts.filter((p) => !rest || p.amount.over(rest.amount) >= 1).length };
}
