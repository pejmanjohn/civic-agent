/* A story: a page's answer told in slides. pipeline/story.py reads it from story.md and checks it. */

/** With `ask`, the reader guesses before the slide shows its answer. */
interface Common { head: string; text?: string; ask?: string }
export type Slide = Common & (
  | { show: 'cover'; chart: string; label: string }
  | { show: 'level'; figure: string; label: string; from?: string; before?: string }
  | { show: 'short'; figure: string; of: string; label: string }
  | { show: 'columns' | 'bars'; chart: string; label: string; blue?: string[] }
  | { show: 'dollar'; rows: { words: string; figure?: string }[] }
  | { show: 'choices'; rows: { name: string; words: string }[] }
  | { show: 'answer' }
);
export interface Story { source: string; slides: Slide[] }

/** The color behind a slide. Slides take turns, and only the last one is blue, because blue is the answer. */
export type Ground = 'ink' | 'paper' | 'blue';
export const groundOf = (slides: Slide[], i: number): Ground => (slides[i].show === 'answer' ? 'blue' : i % 2 ? 'paper' : 'ink');
