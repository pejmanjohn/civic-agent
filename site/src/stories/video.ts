/* The video of a story, for people who want to post it. scripts/story-video.mjs films it from the story's own page. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { Answer } from '../data.ts';
import { drawSlide } from './draw.ts';
import type { Story } from './types.ts';

const SHAPES = ['src/scripts/story.ts', 'src/styles/player.css', 'src/styles/stories.css', 'scripts/story-video.mjs'];
/** The name comes from everything that shapes the video, so an old one can never pass for the story as it is now. */
export function videoOf(a: Answer, story: Story) {
  const hash = createHash('sha256');
  story.slides.forEach((_, i) => hash.update(drawSlide(a, story, i, 'play')));
  SHAPES.forEach((file) => hash.update(readFileSync(file)));
  const name = `${a.slug}-${hash.digest('hex').slice(0, 10)}.mp4`;
  return { name, filmed: existsSync(`public/video/${name}`) };
}
