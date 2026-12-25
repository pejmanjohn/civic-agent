/* Reads the one thing the map says about each state, in the server's own words, and stops when one of them isn't a clear
   answer with a number. npm run check:first     LIST=1 prints them all. Needs a build of the site and the packages in
   mcp/. The three questions of the first screen are read by npm run check:typed. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { at, ready } from './answers.mjs';

if (!ready) { console.log('The packages in mcp/ are not installed, so nothing was read. Run npm ci there first.'); process.exit(0); }
const html = readFileSync(join(resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), 'index.html'), 'utf8'), near = Object.fromEntries([...html.matchAll(/<a href="\/([a-z]{2})"[^>]*? data-link="(\/[^"]+)"/g)].map(([, state, link]) => [state, link]));
const bad = [], plain = (s = '') => s.replaceAll('**', '');
for (const [state, link] of Object.entries(near)) {
  /* A state with answers of its own leads to one of them. check:data reads those. */
  if (!link.includes('/ask/')) continue;
  const a = await at(link), say = `${state.toUpperCase()}  ${a?.question ?? link}  ${a?.word ?? '(no word)'} ${plain(a?.say)} ${plain(a?.line)}`;
  if (a?.kind !== 'answer' || !a.word || !/\d/.test(a.say) || !a.source) bad.push(say);
  if (process.env.LIST) console.log(say);
}
const states = Object.keys(near).length;
if (states < 51) bad.push(`Only ${states} states have an opening.`);
for (const b of bad) console.log(`Not clear enough: ${b}`);
console.log(bad.length ? `${bad.length} wrong` : `All ${states} states open on a clear answer`);
process.exit(bad.length ? 1 : 0);
