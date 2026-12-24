/* Draws every slide of every story and measures it: marks to scale, a last slide in blue, and the same words on
   the page and in the picture. A slide whose words do not fit has already stopped the drawing. */
import { answers } from '../src/data.ts';
import { drawn } from '../src/answers.ts';
import { drawSlide } from '../src/stories/draw.ts';

const wrong = [];
let marks = 0, slides = 0, stories = 0;
const rects = (svg, colors) => [...svg.matchAll(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)" fill="(#\w+)"/g)].map(([, x, y, w, h, fill]) => ({ x: +x, y: +y, w: +w, h: +h, fill })).filter((r) => !colors || colors.includes(r.fill));
/* Every mark over its value has to give the same number, within the width of a line. */
const toScale = (name, sizes, values) => {
  if (sizes.length !== values.length) return wrong.push(`${name}: ${sizes.length} marks for ${values.length} values`);
  const top = Math.max(...values.map(Math.abs)), unit = sizes[values.findIndex((v) => Math.abs(v) === top)] / top;
  values.forEach((v, i) => { marks++; if (Math.abs(sizes[i] - Math.abs(v) * unit) > 1.5) wrong.push(`${name}: mark ${i + 1} is ${sizes[i]} and should be ${(Math.abs(v) * unit).toFixed(1)}`); });
};
for (const a of answers()) {
  if (!a.story) continue;
  stories++;
  a.story.slides.forEach((s, i) => {
    slides++;
    const name = `${a.slug}, slide ${i + 1}`, svg = drawSlide(a, a.story, i, 'still'), blocks = rects(svg).filter((r) => r.h !== 1920 && r.h !== 6);
    if (s.show === 'cover' || s.show === 'columns') toScale(name, blocks.map((r) => r.h), drawn(a, s.chart).series[0].points.map((p) => p.value));
    if (s.show === 'bars') toScale(name, blocks.map((r) => r.w + r.x), drawn(a, s.chart).series[0].points.map((p) => p.value));
    if (s.show === 'level') toScale(name, [blocks[0].h, 1130], [a.figures[s.figure].value, a.figures[s.from ?? s.figure].value]);
    if (s.show === 'short') toScale(name, [blocks[0].h, 1130], [a.figures[s.figure].value, a.figures[s.of].value]);
    if (s.show === 'dollar') { const cents = s.rows.map((r) => (r.figure ? a.figures[r.figure].value : 0)), rest = 100 - cents.reduce((n, c) => n + c, 0); toScale(name, blocks.map((r) => r.h + 5), cents.map((c, k) => (s.rows[k].figure ? c : rest))); }
    if ((s.show === 'answer') !== svg.includes('height="1920" fill="#1f35d6"')) wrong.push(`${name}: only the answer is blue`);
    if (/\{[a-z_0-9]+\}|undefined|NaN/.test(svg)) wrong.push(`${name}: something is not filled in`);
    drawSlide(a, a.story, i, 'picture');
  });
}
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${stories} ${stories === 1 ? 'story' : 'stories'}, ${slides} slides, ${marks} marks to scale. No words off a slide or on top of each other.`);
