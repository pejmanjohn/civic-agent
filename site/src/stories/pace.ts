/* How long a slide stays. Long enough to read it at an easy pace and see it move. */
import type { Answer } from '../data.ts';
import { slideWords } from './draw.ts';
import type { Story } from './types.ts';

/* A chart's values are read at a glance, so they count for less than words. */
export const seconds = (a: Answer, story: Story, i: number) => {
  const slide = story.slides[i], chart = slide.show === 'columns' || slide.show === 'bars' ? 8 : 0;
  const count = slideWords(a, story, i).split(/\s+/).length;
  return Math.round(Math.min(12, Math.max(4.2, 1.6 + (chart ? Math.min(count, 26) : count) * 0.23)) * 10) / 10;
};
export function minutes(a: Answer, story: Story): string {
  const all = story.slides.reduce((n, _, i) => n + seconds(a, story, i), 0);
  return all < 50 ? 'under a minute' : all < 80 ? 'about a minute' : 'a minute and a half';
}
