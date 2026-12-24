/* /stories/<slug>/<n>.png: each slide as a picture to save or send. */
import sharp from 'sharp';
import { answer, answers } from '../../../data.ts';
import { drawSlide } from '../../../stories/draw.ts';

export const getStaticPaths = () => answers().flatMap((a) => a.story?.slides.map((_, i) => ({ params: { slug: a.slug, slide: String(i + 1) } })) ?? []);

export async function GET({ params }: { params: { slug: string; slide: string } }) {
  const a = answer(params.slug), data = await sharp(Buffer.from(drawSlide(a, a.story!, Number(params.slide) - 1, 'picture'))).png({ palette: true, colours: 64, compressionLevel: 9 }).toBuffer();
  return new Response(new Uint8Array(data), { headers: { 'content-type': 'image/png' } });
}
