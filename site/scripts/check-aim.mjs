/* Presses beside every town in the country on a phone, without a browser: 15 pixels off to each side, then 8, then 4, the
   way a finger gets surer. Counts the presses until the town has its name or opens, and how often another town opens
   instead. Reads the maps in dist/. npm run check:aim [-- md in] */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { aim, sightOf, widen } from '../src/country/aim.ts';
import { fit, see } from '../src/country/camera.ts';
import { ACROSS, besideOf, BOLD, named, ranked, roomAt, SOME, townsOf } from '../src/country/closeup.ts';

const maps = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist', 'map'), W = 390, H = 335, width = (n) => n.length * 7.9, OFF = [15, 8, 4, 2, 1];
const states = process.argv.slice(2).length ? process.argv.slice(2) : readFileSync(join(maps, '../index.html'), 'utf8').match(/id="m-[a-z]{2}"/g).map((m) => m.slice(6, 8));
const tally = [0, 0, 0, 0, 0, 0], other = [], lost = [];
let left = 0;
for (const state of states) {
  const c = JSON.parse(readFileSync(join(maps, `${state}.json`), 'utf8')), all = townsOf(c, state), beside = besideOf({ beside: [], ...c }), large = all.filter((t) => !t.small && t.x > -999), cam0 = fit(c.box, W, H, roomAt(W));
  const show = all.filter((t) => !t.small), first = { towns: show, placed: named(ranked(show, beside, false), cam0, W, H, { most: 10, width, quiet: true }).placed.filter((p) => p.county !== ACROSS), cam: cam0, wide: W, high: H, near: false };
  /* The best known 60 of a state are who most people are. */
  for (const town of large.slice(0, 60)) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let sight = first, n = 0, done = false;
    /* These presses are blind. Somebody who sees "Bowie" there doesn't press right on its point to get to Takoma Park. */
    const [sx, sy] = see(cam0, [town.x, town.y]);
    if (first.placed.some((p) => p.id !== town.id && Math.hypot(p.x - sx - dx * OFF[0], p.y - sy - dy * OFF[0]) < 3)) { left++; continue; }
    for (const off of OFF) {
      const [x, y] = see(sight.cam, [town.x, town.y]), to = aim(sight, Math.min(W - 2, Math.max(2, x + dx * off)), Math.min(H - 2, Math.max(2, y + dy * off)));
      n++;
      if ('open' in to) { done = true; if (to.open !== town.id) other.push(`${town.id} -> ${to.open} (${n})`); else tally[n]++; break; }
      const cam = sightOf(widen(all, to.around), W, H), { placed } = named(ranked(all, beside, true), cam, W, H, { most: SOME, bold: BOLD, width, quiet: true });
      if (placed.some((p) => p.id === town.id)) { done = true; tally[n]++; break; }
      sight = { towns: all, placed: placed.filter((p) => p.county !== ACROSS), cam, wide: W, high: H, near: true };
    }
    if (!done) lost.push(town.id);
  }
}
const sum = tally.reduce((a, b) => a + b, 0) + other.length + lost.length, part = (n) => `${((100 * n) / sum).toFixed(1)}%`;
console.log(`${sum} presses beside ${Math.round((sum + left) / 4)} towns (${left} more would be right on another name). Named or open after one: ${part(tally[1])}, two: ${part(tally[2])}, three: ${part(tally[3])}, more: ${part(tally[4] + tally[5])}. Another town opened: ${part(other.length)}. Never: ${part(lost.length)}`);
if (process.env.SHOW) console.log(other.slice(0, 40).join('\n'), '\n', [...new Set(lost)].slice(0, 30).join(' '));
if (sum && (tally[1] + tally[2]) / sum < 0.95 || other.length / sum > 0.03) { console.error('Too many people would miss their town.'); process.exit(1); }
