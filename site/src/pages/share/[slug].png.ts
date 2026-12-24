/* /share/<slug>.png for every answer, plus home, answers and the icon. */
import { site } from '../../../site.config.ts';
import { answerBar, answerParts } from '../../answers.ts';
import { answer, answers } from '../../data.ts';
import { icon, shareImage } from '../../lib/share.ts';

export const getStaticPaths = () => ['home', 'icon', ...answers().map((a) => a.slug)].map((slug) => ({ params: { slug } }));

export async function GET({ params }: { params: { slug: string } }) {
  if (params.slug === 'icon') return png(await icon());
  if (params.slug === 'home') {
    return png(await shareImage({ name: site.name, question: 'Where does public money go in Washington State?', answer: [{ text: 'Every answer comes from ' }, { text: 'official records', n: true }, { text: '.' }], bar: answerBar(answer('who-the-state-pays-most')) }));
  }
  const a = answer(params.slug);
  return png(await shareImage({ name: site.name, question: a.question, answer: answerParts(a, answerParts(a).map((p) => p.text).join('').length > 190), bar: answerBar(a) }));
}
const png = (data: Buffer) => new Response(new Uint8Array(data), { headers: { 'content-type': 'image/png' } });
