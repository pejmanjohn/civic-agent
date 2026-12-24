import type { Answer } from './data.ts';

/** Every "your place" block on the site, for the files in /data/your-place. */
export const allBlocks = (all: Answer[]) => all.flatMap((a) => Object.values(a.places ?? {}));
