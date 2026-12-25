/* Two pictures for every place with a folder of its own, and the first for a state with one. /share/id/boise.png is what its link looks like in a message:
   the one thing worth knowing. /share/id/boise-lit.png is for the person who lit it, to pass on. */
import { elsewhere } from '../../country/sources.ts';
import { litPicture, newsPicture, statePicture } from '../../lib/pictures.ts';

export const getStaticPaths = () => [...new Set(elsewhere().map((id) => id.slice(0, id.lastIndexOf('/'))))].flatMap((place) => [{ params: { place } }, { params: { place: `${place}-lit` } }]).filter(({ params }) => params.place.includes('/') || /^[a-z]{2}$/.test(params.place) && params.place !== 'us');
export async function GET({ params: { place } }: { params: { place: string } }) {
  const data = place.endsWith('-lit') ? await litPicture(place.slice(0, -4)) : (await newsPicture(place)) ?? (await statePicture(place.split('/')[0]));
  return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/png' } });
}
