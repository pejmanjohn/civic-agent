/* One school district's figures for /wa/compare, fetched when someone picks it. */
import { choices, comparePlace } from '../../../lib/compareData.ts';

export const getStaticPaths = () => choices('school').map(([, code]) => ({ params: { code } }));
export const GET = ({ params }: { params: { code: string } }) => new Response(JSON.stringify(comparePlace('school', params.code)), { headers: { 'content-type': 'application/json' } });
