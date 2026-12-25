/* What the pages of a state's places need beside the database: its map, where the lights stop, how places compare, the
   state's best files, and three examples. The Worker reads this. Tribes have a file of their own, with no map. */
import { states } from '../../country/db.ts';
import { near } from '../../country/near.ts';

export const getStaticPaths = () => [...states().map((s) => s.id), 'tribes'].map((state) => ({ params: { state } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(JSON.stringify(near(params.state)), { headers: { 'content-type': 'application/json' } });
