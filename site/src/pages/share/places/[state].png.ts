/* /share/places/or.png: a state, by name, with the number most people would repeat. */
import { states } from '../../../country/db.ts';
import { statePicture } from '../../../lib/pictures.ts';

export const getStaticPaths = () => states().map((s) => ({ params: { state: s.id } }));
export const GET = ({ params }: { params: { state: string } }) => new Response(new Uint8Array(statePicture(params.state)), { headers: { 'content-type': 'image/png' } });
