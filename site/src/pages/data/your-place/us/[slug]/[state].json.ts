/* What one answer about the country says for each place in one state. A reader downloads only their own state. */
import { load, nationalAnswers } from '../../../../../data.ts';

export const getStaticPaths = () => nationalAnswers().flatMap((a) => Object.values(a.places ?? {}).flatMap((block) => Object.keys(block.held ?? {}).map((state) => ({ params: { slug: a.slug.slice(3), state }, props: { file: `answers/${a.slug}/${state}.json` } }))));
export const GET = ({ props }: { props: { file: string } }) => new Response(JSON.stringify(load(props.file)), { headers: { 'content-type': 'application/json' } });
