/* /share/places/or.png: a state at night, for its own page and for every place in it. */
import { states } from '../../../country/db.ts';
import { statePicture } from '../../../lib/pictures.ts';

export const getStaticPaths = () => states().map((s) => ({ params: { state: s.id } }));
export const GET = async ({ params }: { params: { state: string } }) => new Response(new Uint8Array(await statePicture(params.state)), { headers: { 'content-type': 'image/png' } });
