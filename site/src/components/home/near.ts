/* What the comparisons know about each state, read out of the sentences of two answers about the country. The numbers are
   the ones printed there, so the home page and the answers can't differ. A sentence in a new shape stops the build. */
import { load } from '../../data.ts';
import { called } from '../../country/words.ts';
import type { PlaceBlock, PlaceRow } from '../../lib/place.ts';
import type { County, District, Near } from './like.ts';

const DISTRICTS = 'us/fewer-students', COUNTIES = 'us/special-districts-where-i-live', WORDS = 'zero one two three four five six seven eight nine ten'.split(' ');
export const block = (slug: string) => Object.values(load<{ places: Record<string, PlaceBlock> }>(`answers/${slug}.json`).places)[0];
const rows = (slug: string, state: string) => (block(slug).held?.[state] ?? []).flatMap((_, i) => load<{ rows: PlaceRow[] }>(`answers/${slug}/${state}-${i}.json`).rows);
const number = (s: string) => (s === 'no' ? 0 : WORDS.includes(s) ? WORDS.indexOf(s) : Number(s.replaceAll(',', '')));
const strange = (slug: string, r: PlaceRow): never => { throw new Error(`The home page can't read what ${slug} says about ${r.id}: "${r.say}". Change src/components/home/near.ts to fit.`); };

function district(r: PlaceRow): District {
  const say = r.say!.replaceAll('**', ''), moved = /: ([\d,]+), (?:down|up) from ([\d,]+)/.exec(say), few = /ha(?:s|ve) ([\d,]+) students?, ([\d,]+) (fewer|more) than/.exec(say), same = /ha(?:s|ve) ([\d,]+) students?, (?:about as many|the same) as/.exec(say);
  const [now, then] = moved ? [number(moved[1]), number(moved[2])] : few ? [number(few[1]), number(few[1]) + number(few[2]) * (few[3] === 'fewer' ? 1 : -1)] : same ? [number(same[1]), number(same[1])] : say.startsWith("We can't say.") ? [0, 0] : strange(DISTRICTS, r);
  return [r.id.slice(3), called(r.name), (r.sub ?? (r.kind === 'county' ? r.name : '')).replace(/ (?:County|Parish|Borough|counties)$/, ''), now, then ? Math.round(1000 * (now / then - 1)) / 10 : null, r.say!.replaceAll(r.name, called(r.name))];
}
function county(r: PlaceRow): County {
  const n = /\*\*([\d,]+|[a-z]+)\*\*/.exec(r.say!)?.[1], typical = /people has ([\d,]+|[a-z]+)\./.exec(r.say!)?.[1];
  return !n || Number.isNaN(number(n)) ? strange(COUNTIES, r) : [r.id.slice(3), r.name, number(n), typical ? number(typical) : 0, r.say!];
}
const made = new Map<string, Near>();
export const near = (state: string): Near => made.get(state) ?? made.set(state, { districts: rows(DISTRICTS, state).map(district), counties: rows(COUNTIES, state).map(county) }).get(state)!;
export const everywhere = () => [...new Set([...Object.keys(block(DISTRICTS).held ?? {}), ...Object.keys(block(COUNTIES).held ?? {})])].sort();
