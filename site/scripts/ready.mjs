/* The last step of a build that will be published. It stops while a page still has a place held for the owner's
   words, such as [name]. A check of a pull request publishes nothing, so it only says so. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = join(import.meta.dirname, '../dist'), only = process.env.GITHUB_EVENT_NAME === 'pull_request' || process.env.CIVIC_DRAFT === '1';
const held = readdirSync(dist).filter((f) => f.endsWith('.html')).flatMap((f) => [...readFileSync(join(dist, f), 'utf8').matchAll(/>\s*(\[[a-z][^\]<]{2,80}\])/g)].map((m) => `  ${f}: ${m[1]}`));
if (held.length) {
  console.error(`${only ? 'Before this is published' : 'Not ready to publish'}, fill in site/site.config.ts:\n${held.join('\n')}`);
  if (!only) process.exit(1);
}
