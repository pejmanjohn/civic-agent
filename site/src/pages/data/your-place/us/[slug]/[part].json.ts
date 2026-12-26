/* What one answer about the country says for each place: a few hundred places in a file, one state at a time. */
import { lineOf } from '../../../../../country/unsettled.ts';
import { load, nationalAnswers } from '../../../../../data.ts';
import type { PlaceRow } from '../../../../../lib/place.ts';

export const getStaticPaths = () => nationalAnswers().flatMap((a) => Object.values(a.places ?? {}).flatMap((block) => Object.entries(block.held ?? {}).flatMap(([state, firsts]) => firsts.map((_, i) => ({ params: { slug: a.slug.slice(3), part: `${state}-${i}` }, props: { slug: a.slug, file: `answers/${a.slug}/${state}-${i}.json` } })))));
export const GET = ({ props }: { props: { slug: string; file: string } }) => {
  const kept = load<{ rows: PlaceRow[] }>(props.file);
  return new Response(JSON.stringify({ ...kept, rows: kept.rows.map((r) => lineOf(props.slug, r)) }), { headers: { 'content-type': 'application/json' } });
};
