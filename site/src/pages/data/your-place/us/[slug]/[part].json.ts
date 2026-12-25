/* What one answer about the country says for each place: a few hundred places in a file, one state at a time. */
import { load, nationalAnswers } from '../../../../../data.ts';

export const getStaticPaths = () => nationalAnswers().flatMap((a) => Object.values(a.places ?? {}).flatMap((block) => Object.entries(block.held ?? {}).flatMap(([state, firsts]) => firsts.map((_, i) => ({ params: { slug: a.slug.slice(3), part: `${state}-${i}` }, props: { file: `answers/${a.slug}/${state}-${i}.json` } })))));
export const GET = ({ props }: { props: { file: string } }) => new Response(JSON.stringify(load(props.file)), { headers: { 'content-type': 'application/json' } });
