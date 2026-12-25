/* /share/us/<slug>.png for every answer about the country. */
import { site } from '../../../../site.config.ts';
import { answerBar, quickParts } from '../../../answers.ts';
import { nationalAnswers, type Answer } from '../../../data.ts';
import { chartPicture } from '../../../charts/picture.ts';
import { shareImage } from '../../../lib/share.ts';

export const getStaticPaths = () => nationalAnswers().map((a) => ({ params: { slug: a.slug.slice(3) }, props: { a } }));
export const GET = async ({ props: { a } }: { props: { a: Answer } }) =>
  new Response(new Uint8Array(await chartPicture(a) ?? await shareImage({ name: site.name, question: a.question, answer: quickParts(a), bar: answerBar(a) })), { headers: { 'content-type': 'image/png' } });
