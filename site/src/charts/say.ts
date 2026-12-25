/* How the parts of a page about the country tell each other which state and which town the reader picked. */

/** detail: the id of a state, such as "oh". */
export const STATE = 'country-state';
/** detail: a Town. */
export const TOWN = 'country-town';
export interface Town { id: string; name: string; at?: number[]; value?: number }
export const tell = (name: string, detail: string | Town) => document.dispatchEvent(new CustomEvent(name, { detail }));
