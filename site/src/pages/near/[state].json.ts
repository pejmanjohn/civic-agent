/* For each place in a state, the nearest one with records and what it can say. The Worker reads this. */
import { states } from '../../country/db.ts';
import { near } from '../../country/near.ts';

export const getStaticPaths = () => states().map((s) => ({ params: { state: s.id } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(JSON.stringify(near(params.state)), { headers: { 'content-type': 'application/json' } });
