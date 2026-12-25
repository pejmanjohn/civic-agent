/* /share/id/boise.png, for every place with a folder of its own. It is what its link looks like in a message. */
import { elsewhere } from '../../country/sources.ts';
import { placePicture } from '../../lib/pictures.ts';

export const getStaticPaths = () => [...new Set(elsewhere().map((id) => id.slice(0, id.lastIndexOf('/'))))].filter((id) => id.includes('/')).map((place) => ({ params: { place } }));
export const GET = async ({ params }: { params: { place: string } }) => new Response(new Uint8Array(await placePicture(params.place)), { headers: { 'content-type': 'image/png' } });
