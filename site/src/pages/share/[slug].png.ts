/* /share/<slug>.png for every answer, plus the map of the country and the icon. */
import { site } from '../../../site.config.ts';
import { answerBar, answerParts } from '../../answers.ts';
import { answer, answers } from '../../data.ts';
import { countryPicture, paperPicture } from '../../lib/pictures.ts';
import { icon, shareImage } from '../../lib/share.ts';

export const getStaticPaths = () => ['home', 'place', 'build', 'map', 'icon', ...answers().map((a) => a.slug)].map((slug) => ({ params: { slug } }));

export async function GET({ params }: { params: { slug: string } }) {
  if (params.slug === 'icon') return png(await icon());
  if (params.slug === 'home') return png(await countryPicture());
  if (params.slug === 'build') return png(await countryPicture('How do I light up my place?', 'Give one line to your AI agent.'));
  if (params.slug === 'map') return png(await paperPicture());
  if (params.slug === 'place') return png(await countryPicture('Every light is a government.', 'This one is waiting.'));
  const a = answer(params.slug);
  return png(await shareImage({ name: site.name, question: a.question, answer: answerParts(a, answerParts(a).map((p) => p.text).join('').length > 190), bar: answerBar(a) }));
}
const png = (data: Buffer) => new Response(new Uint8Array(data), { headers: { 'content-type': 'image/png' } });
