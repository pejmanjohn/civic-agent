/* The points of the country map: the governments that are off, and those that are on. */
import { dots } from '../../country/db.ts';
import { lights } from '../../country/map.ts';

export const getStaticPaths = () => ['lights-off', 'lights-on'].map((file) => ({ params: { file } }));
export const GET = async ({ params }: { params: { file: string } }) => new Response(new Uint8Array(await lights(dots(), params.file === 'lights-on')), { headers: { 'content-type': 'image/webp' } });
