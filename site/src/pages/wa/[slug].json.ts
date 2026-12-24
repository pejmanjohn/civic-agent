/* One place's figures for /wa/compare, fetched when someone picks it. */
import { choices, comparePlace } from '../../lib/compareData.ts';
import type { CompareKind } from '../../lib/compareTable.ts';

export const getStaticPaths = () => (['city', 'county'] as const).flatMap((kind) => choices(kind).map(([, slug]) => ({ params: { slug }, props: { kind } })));
export const GET = ({ params, props }: { params: { slug: string }; props: { kind: CompareKind } }) => new Response(JSON.stringify(comparePlace(props.kind, params.slug)), { headers: { 'content-type': 'application/json' } });
