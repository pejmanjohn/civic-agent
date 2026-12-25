/* The last step of a build that will be published. It stops while a page still has a place held for the owner's
   words, such as [name], or while /start or /keep-going names no commit. A check of a pull request publishes nothing, so it only says so. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '../dist'), only = process.env.GITHUB_EVENT_NAME === 'pull_request' || process.env.CIVIC_DRAFT === '1';
const held = readdirSync(dist).filter((f) => f.endsWith('.html')).flatMap((f) => [...readFileSync(join(dist, f), 'utf8').matchAll(/>\s*(\[[a-z][^\]<]{2,80}\])/g)].map((m) => `  ${f}: ${m[1]}`));
if (held.length) {
  console.error(`${only ? 'Before this is published' : 'Not ready to publish'}, fill in site/site.config.ts:\n${held.join('\n')}`);
  if (!only) process.exit(1);
}
if (!['start.md', 'keep-going.md'].every((f) => /civic-agent\/tree\/[0-9a-f]{40}\b/.test(readFileSync(join(dist, f), 'utf8')))) {
  console.error(`${only ? 'Before this is published' : 'Not ready to publish'}: /start and /keep-going have to name one commit on GitHub's main that has docs/start.md. Merge this to main first, then run ./civic build in a clone that knows origin/main.`);
  if (!only) process.exit(1);
}
