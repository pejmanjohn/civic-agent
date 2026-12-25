/* One state up close: its counties, cities and towns. The browser loads it when somebody presses the state. */
import { closer } from '../../country/closer.ts';
import { states } from '../../country/db.ts';

export const getStaticPaths = () => states().map((s) => ({ params: { state: s.id } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(JSON.stringify(closer(params.state)), { headers: { 'content-type': 'application/json' } });
