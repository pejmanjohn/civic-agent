/* One small file for each "your place" block. */
import { answers } from '../../../data.ts';
import type { PlaceBlock } from '../../../lib/place.ts';
import { allBlocks } from '../../../places.ts';

export const getStaticPaths = () => allBlocks(answers()).map((block) => ({ params: { id: block.id }, props: { block } }));
export const GET = ({ props }: { props: { block: PlaceBlock } }) => new Response(JSON.stringify(props.block), { headers: { 'content-type': 'application/json' } });
