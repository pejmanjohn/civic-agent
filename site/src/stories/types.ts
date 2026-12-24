/* A story: a page's answer told in slides. pipeline/story.py reads it from story.md and checks it. */

import type { Chart } from '../charts/index.ts';

/** The color behind a slide. It changes when the story turns. */
export type Ground = 'ink' | 'paper';
/** `from` names the block on the slide before that becomes this slide's main one, because it is the same money. */
interface Common { head: string; ground: Ground; text?: string; from?: string }
export interface Row { words: string; figure?: string; sign?: 'less' | 'plus' }
export type Slide = Common & (
  | { show: 'cover'; chart: string; label: string }
  | { show: 'level'; figure: string; label: string; line?: string }
  | { show: 'columns'; chart: string; label: string; mark?: string[]; note?: string }
  | { show: 'gap'; chart: string; label: string; mark: string[] }
  | { show: 'steps'; rows: Row[] }
  | { show: 'bars'; chart: string; label: string; mark: string[]; against: string; rest: string }
  | { show: 'dollar'; label: string; rows: Row[] }
  | /** `each` is the money one square stands for. */ { show: 'count'; figure: string; of: string; label: string; key: string; each?: number }
  /** An amount that got bigger. `of` is what it was before. */
  | { show: 'grow'; figure: string; of: string; label: string; key: string; each?: number }
  | { show: 'short'; figure: string; of: string; label: string; line?: string }
  | { show: 'answer'; text: string }
);
export type SlideOf<K extends Slide['show']> = Extract<Slide, { show: K }>;
export interface Story { source: string; teaser: string; /** The slide shown on the answer page, from zero. */ picture: number; slides: Slide[]; /** Charts that only the slides use. */ charts?: Record<string, Chart> }
