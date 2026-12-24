/* The words over the map. They are worked out from what is on, so they stay true as it fills. */
import type { Tally } from './db.ts';
import { its, num } from './words.ts';

/** While one state is on, it is named. After that the number of governments is, because every merge makes it grow. */
export function litHeadline(all: Pick<Tally, 'name' | 'lit' | 'all'>[]): string {
  const some = all.filter((s) => s.lit), total = some.reduce((n, s) => n + s.lit, 0);
  if (!total) return 'None are on yet.';
  if (some.length === 1) return some[0].lit * 2 >= some[0].all ? `${its(some[0].name)} are on.` : `${num(total)} of ${its(some[0].name)} ${total === 1 ? 'is' : 'are'} on.`;
  return `${num(total)} are on.`;
}
