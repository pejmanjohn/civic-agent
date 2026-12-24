/* The words over the map. They are worked out from what is on, so they stay true as it fills. */
import { dots } from './db.ts';
import { num } from './words.ts';

/** The light half of the headline. No city, county or school board is called a government in words people see. */
export const LIGHT = 'Every light is a place to look up.';

export const lit = () => dots().filter((d) => d.lit).length;
export const litHeadline = () => (lit() ? `${num(lit())} ${lit() === 1 ? 'is' : 'are'} on.` : 'None are on yet.');
