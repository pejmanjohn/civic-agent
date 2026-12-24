/* Draws every slide of every story and measures it: marks to scale, and blocks that carry on from the slide before
   there to be found. A slide whose words do not fit has already stopped the drawing. */
import { answers } from '../src/data.ts';
import { chartOf, compared, counted, drawSlide, partOf, roomFor, TALL } from '../src/stories/draw.ts';

const wrong = [];
let marks = 0, slides = 0, stories = 0;
const rects = (svg) => [...svg.matchAll(/<rect ([^>]*)\/>/g)].map(([, t]) => Object.fromEntries([...t.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, ['x', 'y', 'width', 'height'].includes(k) ? +v : v])));
/* Every mark over its value has to give the same number, within the width of a line. */
const toScale = (name, sizes, values) => {
  if (sizes.length !== values.length) return wrong.push(`${name}: ${sizes.length} marks for ${values.length} values`);
  const top = Math.max(...values.map(Math.abs)), unit = sizes[values.findIndex((v) => Math.abs(v) === top)] / top;
  values.forEach((v, i) => { marks++; if (Math.abs(sizes[i] - Math.abs(v) * unit) > 1.5) wrong.push(`${name}: mark ${i + 1} is ${sizes[i]} and should be ${(Math.abs(v) * unit).toFixed(1)}`); });
};
for (const a of answers()) {
  if (!a.story) continue;
  stories++;
  let before = '';
  a.story.slides.forEach((s, i) => {
    slides++;
    const name = `${a.slug}, slide ${i + 1}`, f = (k) => a.figures[k].value, play = drawSlide(a, a.story, i, 'play'), shown = play.includes('class="shown"') ? play.slice(play.indexOf('class="shown"')) : play;
    const all = rects(shown).filter((r) => r.class !== 'ground' && r.height !== 6 && r.width !== 6 && r.class !== 'last' && r.class !== 'swatch'), keyed = all.filter((r) => 'data-key' in r), points = 'chart' in s ? chartOf(a, s.chart).series[0].points : [];
    if (s.show === 'cover' || s.show === 'columns') toScale(name, keyed.map((r) => r.height), points.map((p) => p.value));
    if (s.show === 'gap') { const [took, spent] = chartOf(a, s.chart).series.map((x) => s.mark.map((y) => x.points.find((p) => p.label === y).value)); toScale(name, all.map((r) => r.height), s.mark.flatMap((_, k) => [took[k], Math.min(took[k], spent[k]), ...(spent[k] > took[k] ? [spent[k] - took[k]] : [])])); }
    if (s.show === 'steps') toScale(name, keyed.map((r) => r.height), s.rows.map((r) => f(r.figure)));
    if (s.show === 'bars') { const up = compared(s, points); toScale(name, up.flatMap((p, k) => all[k + (k > up.findIndex((q) => s.mark.includes(q.label)) ? 1 : 0)].width + all[0].x), up.map((p) => p.value)); }
    if (s.show === 'level') toScale(name, [keyed[0].height, TALL], [f(s.figure), f(s.figure)]);
    if (s.show === 'short') toScale(name, [keyed[0].height, TALL], [f(s.figure), f(s.of)]);
    if (s.show === 'dollar') { const cents = s.rows.map((r) => (r.figure ? f(r.figure) : 0)), rest = 100 - cents.reduce((n, c) => n + c, 0); toScale(name, all.map((r) => r.height + 6), cents.map((c, k) => (s.rows[k].figure ? c : rest))); }
    if (s.show === 'count') { marks++; const bit = keyed.filter((r) => r.class === 'part-square'), whole = keyed.length - bit.length; if (bit.some((r) => Math.abs(r.width / r.height - partOf(a, s)) > 0.01) || bit.length !== Math.ceil(partOf(a, s))) wrong.push(`${name}: the last square is not to scale`); if (whole !== counted(a, s, s.figure) || all.length - bit.length !== counted(a, s, s.of)) wrong.push(`${name}: ${keyed.length} of ${all.length - 2} squares`); }
    if (s.show === 'grow') { marks++; const now = counted(a, s, s.figure); if (keyed.length !== now || all.length !== roomFor(now)) wrong.push(`${name}: ${keyed.length} of ${all.length} squares`); }
    if (s.from && !before.includes(`data-key="${s.from}"`)) wrong.push(`${name}: the slide before has no block called ${s.from}`);
    if (s.from && !play.includes('lands')) wrong.push(`${name}: this slide has no block to carry ${s.from} on to`);
    if (/\{[a-z_0-9]+\}|undefined|NaN/.test(play)) wrong.push(`${name}: something is not filled in`);
    before = play;
  });
  drawSlide(a, a.story, a.story.picture, 'question');
}
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${stories} ${stories === 1 ? 'story' : 'stories'}, ${slides} slides, ${marks} marks to scale. No words off a slide or on top of each other.`);
