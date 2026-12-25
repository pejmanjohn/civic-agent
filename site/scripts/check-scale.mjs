/* Holds every chart in the answers to its numbers. The size of each drawn mark, over the size its value
   should have, is what Edward Tufte calls the lie factor. It has to be 1. Also checks that every bar and
   column starts at zero, and that words on a chart are both on it, or in its list, and never too tall.
   node scripts/check-scale.mjs */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { withTotals } from '../src/charts/bars.ts';
import { chartHtml, chartTable } from '../src/charts/index.ts';

const root = process.env.SITE_DATA ?? '../build/site', read = (p) => JSON.parse(readFileSync(`${root}/${p}`, 'utf8'));
const numbers = (html, pattern) => [...html.matchAll(pattern)].map((m) => Number(m[1]));
let marks = 0, worst = 1; const wrong = [];

/** Every drawn size must stand in the same proportion to its value. Hairlines keep a tiny value in sight, so they are let off. */
function hold(name, sizes, values, whole) {
  if (sizes.length !== values.length) return wrong.push(`${name}: ${sizes.length} marks for ${values.length} values`);
  const big = values.map(Math.abs), most = big.indexOf(Math.max(...big)), scale = sizes[most] / big[most];
  sizes.forEach((size, i) => {
    if (!big[i] || size < whole * 0.004) return;
    const factor = size / (big[i] * scale); marks++;
    if (Math.abs(factor - 1) > Math.abs(worst - 1)) worst = factor;
    if (Math.abs(factor - 1) > 0.02) wrong.push(`${name}: ${values[i]} is drawn ${factor.toFixed(2)} times its size`);
  });
}

const pages = ['answers', 'answers/us'].flatMap((folder) => (existsSync(`${root}/${folder}`) ? readdirSync(`${root}/${folder}`).filter((f) => f.endsWith('.json')).map((f) => `${folder}/${f}`) : [])).filter((f) => !/^answers\/us(-sources)?\.json$/.test(f));
for (const file of pages) {
  const a = read(file);
  for (const [id, raw] of Object.entries(a.charts)) {
    if (raw.kind === 'map' || raw.kind === 'dotmap') continue;
    const chart = { ...raw, callouts: raw.callouts?.map((c) => ({ ...c, text: c.text.replace(/\{([a-z0-9_]+)\}/g, (_, k) => a.figures[k].display) })) }, html = chartHtml(chart), name = `${a.slug} ${id}`, points = chart.series[0].points, values = points.map((p) => p.value);
    if (chart.kind === 'bars') hold(name, numbers(html, /--w:([\d.]+)/g), withTotals(points).map((r) => r.point.value), 1);
    if (chart.kind === 'tally') { const [a, b] = [...html.matchAll(/<svg class="field-of"[\s\S]*?<\/svg>/g)].map(([svg]) => (svg.match(/M/g) ?? []).length); hold(name, [a, b], chart.series.map((s) => s.points.reduce((n, p) => n + p.value, 0)), 1); }
    if (chart.kind === 'strands') {
      /* These don't start at zero, so hold every line to the numbers on the scale. */
      const lines = [...html.matchAll(/class="gl" style="bottom:([\d.]+)%"><em>([\d.]+)</g)].map(([, at, v]) => [Number(v), Number(at)]), [[v0, y0], [v1, y1]] = [lines[0], lines.at(-1)], drawn = [...html.matchAll(/class="d [^"]*" data-m="\d+"[^>]*top:([\d.]+)%/g)].map((m) => v0 + ((100 - Number(m[1]) - y0) * (v1 - v0)) / (y1 - y0));
      hold(name, drawn, chart.series.map((s) => s.points.at(-1).value).sort((x, y) => y - x), 1);
    }
    if (chart.kind === 'shares') hold(name, numbers(html, /<i class="[^"]*" data-m="\d+" style="left:[\d.]+%;width:([\d.]+)%/g), values, 100);
    if (chart.kind === 'columns') {
      hold(name, numbers(html, /<i style="bottom:[\d.]+%;height:([\d.]+)%"/g), values, 100);
      const base = [...html.matchAll(/<i style="bottom:([\d.]+)%;height:([\d.]+)%"/g)].map(([, b, h], i) => (values[i] < 0 ? Number(b) + Number(h) : Number(b)));
      if (Math.max(...base) - Math.min(...base) > 0.01) wrong.push(`${name}: the columns do not share a base`);
      /* No scale means every value is written out. */
      for (const [key, width] of [['s', 'phone'], ['m', 'middle'], ['w', 'wide']]) if (html.includes(`${key}-clean`)) {
        const written = [...html.matchAll(/class="cap([^"]*)"/g)].filter(([, c]) => !c.includes(` ${key}-x`)).length;
        if (written !== points.length) wrong.push(`${name}: on a ${width} chart ${points.length - written} columns have no value and no scale`);
      }
    }
    if (chart.kind === 'lines') {
      const zero = html.match(/class="gl zero" style="bottom:([\d.]+)%/), dots = [...html.matchAll(/class="dot [^"]*" style="left:[\d.]+%;top:([\d.]+)%/g)].map((m) => 100 - Number(m[1]));
      if (!zero) wrong.push(`${name}: the scale has no zero`);
      const ends = chart.series.map((s) => s.points.at(-1).value).sort((x, y) => x - y), heights = dots.map((d) => d - Number(zero?.[1] ?? 0)).sort((x, y) => x - y);
      if (dots.length === ends.length) hold(name, heights.map(Math.abs), ends, 100);
    }
    if (chart.callouts?.length && /columns|lines/.test(chart.kind)) {
      const list = html.slice(html.indexOf('<ol class="told-list')), up = numbers(html, /--[smw]-up:(\d+)px/g);
      for (const c of chart.callouts) if (!c.text.split(/\s+/).every((word) => list.includes(word.replace('&', '&amp;')))) wrong.push(`${name}: the list leaves out "${c.text}"`);
      if (up.some((v) => v > 190)) wrong.push(`${name}: the words on the chart need ${Math.max(...up)} pixels above it`);
    }
    assert.ok(chartTable(chart).rows.length, `${name} has no table`);
  }
}
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${marks.toLocaleString('en-US')} marks are drawn to scale. The furthest off is ${worst.toFixed(3)} times its size.`);
