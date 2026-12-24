/* One state at night, for the page of a place that has nothing yet. The page shows the part it needs. */
import { states } from '../../country/db.ts';
import { nightFile } from '../../country/map.ts';
import { mapOf } from '../../country/near.ts';

export const getStaticPaths = () => states().map((s) => ({ params: { state: s.id } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(nightFile(mapOf(params.state)), { headers: { 'content-type': 'image/svg+xml' } });
