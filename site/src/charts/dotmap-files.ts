/* The pictures behind each dotmap, as files of the site. The name of each has a stamp of what is in it, so a
   browser keeps it until the dots change. */
import { createHash } from 'node:crypto';
import { load, nationalAnswers } from '../data.ts';
import { ground, picture, type Dots, type Ink } from './dotmap-ink.ts';
import type { Ground, Theme } from './dotmap.ts';
import type { Chart } from './types.ts';

interface File { name: string; body: Buffer }
interface Drawn { dots: Dots; files: Record<Ink, Record<Theme, File>> }
const drawn = new Map<string, Promise<Drawn>>();

const draw = (slug: string, id: string) => drawn.get(`${slug} ${id}`) ?? drawn.set(`${slug} ${id}`, (async () => {
  const dots = load<Record<string, Dots>>(`answers/${slug}/dots.json`)[id];
  const file = async (ink: Ink, theme: Theme): Promise<File> => {
    const body = await picture(dots, ink, theme);
    return { name: `${slug.split('/').at(-1)}-${id}-${ink === 's' ? 'phone' : 'wide'}-${theme}-${createHash('sha256').update(body).digest('hex').slice(0, 8)}`, body };
  };
  const both = async (ink: Ink) => { const [light, dark] = await Promise.all([file(ink, 'light'), file(ink, 'dark')]); return { light, dark }; }, [s, w] = await Promise.all([both('s'), both('w')]);
  return { dots, files: { s, w } };
})()).get(`${slug} ${id}`)!;

/** Every dotmap in the answers about the country. */
const all = () => nationalAnswers().flatMap((a) => Object.entries(a.charts).filter(([, c]) => c.kind === 'dotmap').map(([id, c]) => ({ slug: a.slug, id, title: c.title })));

export async function dotsOf(chart: Chart): Promise<Drawn> {
  /* A chart arrives here without its address, and a title belongs to one chart. */
  const mine = all().filter((x) => x.title === chart.title);
  if (mine.length !== 1) throw new Error(`"${chart.title}" has no dots of its own`);
  return draw(mine[0].slug, mine[0].id);
}
export async function groundOf(chart: Chart): Promise<Ground> {
  const { dots, files } = await dotsOf(chart), at = (ink: Ink) => ({ light: `/map/dots/${files[ink].light.name}.webp`, dark: `/map/dots/${files[ink].dark.name}.webp` });
  return ground(dots, { s: at('s'), w: at('w') });
}
export const dotFiles = async (): Promise<File[]> => (await Promise.all(all().map((x) => draw(x.slug, x.id)))).flatMap(({ files: { s, w } }) => [s.light, s.dark, w.light, w.dark]);
