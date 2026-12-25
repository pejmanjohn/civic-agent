/* What the home page knows about each state's school districts, read out of the sentences of the answer about the country.
   The numbers are the ones printed there, so the two can't differ. A sentence in a new shape stops the build. */
import { load } from '../../data.ts';
import { called } from '../../country/words.ts';
import type { PlaceBlock, PlaceRow } from '../../lib/place.ts';
import type { District } from './like.ts';

const DISTRICTS = 'us/fewer-students';
export const block = (slug: string) => Object.values(load<{ places: Record<string, PlaceBlock> }>(`answers/${slug}.json`).places)[0];
const rows = (state: string) => (block(DISTRICTS).held?.[state] ?? []).flatMap((_, i) => load<{ rows: PlaceRow[] }>(`answers/${DISTRICTS}/${state}-${i}.json`).rows);
const number = (s: string) => Number(s.replaceAll(',', ''));
const strange = (r: PlaceRow): never => { throw new Error(`The home page can't read what ${DISTRICTS} says about ${r.id}: "${r.say}". Change src/components/home/near.ts to fit.`); };

function district(r: PlaceRow): District {
  const say = r.say!.replaceAll('**', ''), moved = /: ([\d,]+), (?:down|up) from ([\d,]+)/.exec(say), few = /ha(?:s|ve) ([\d,]+) students?, ([\d,]+) (fewer|more) than/.exec(say), same = /ha(?:s|ve) ([\d,]+) students?, (?:about as many|the same) as/.exec(say);
  const [now, then] = moved ? [number(moved[1]), number(moved[2])] : few ? [number(few[1]), number(few[1]) + number(few[2]) * (few[3] === 'fewer' ? 1 : -1)] : same ? [number(same[1]), number(same[1])] : say.startsWith("We can't say.") ? [0, 0] : strange(r);
  return [r.id.slice(3), called(r.name), (r.sub ?? (r.kind === 'county' ? r.name : '')).replace(/ (?:County|Parish|Borough|counties)$/, ''), now, then ? Math.round(1000 * (now / then - 1)) / 10 : null, r.say!.replaceAll(r.name, called(r.name))];
}
const made = new Map<string, District[]>();
export const near = (state: string): District[] => made.get(state) ?? made.set(state, rows(state).map(district)).get(state)!;
export const everywhere = () => Object.keys(block(DISTRICTS).held ?? {}).sort();
