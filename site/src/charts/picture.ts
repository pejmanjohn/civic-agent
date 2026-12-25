/* The 1200 by 630 picture people see when the address of an answer about the country is pasted into a message. The
   words are on the left and the page's own chart is on the right, drawn from the same shapes as on the page.
   Phones show it at a third of its size, so nothing here is set smaller than 22. */
import sharp from 'sharp';
import { site } from '../../site.config.ts';
import { drawn, quickParts } from '../answers.ts';
import { source, type Answer } from '../data.ts';
import { exact } from '../lib/format.ts';
import { balance, besley, franklin, shape, wide as wideOf, type Style } from '../lib/lettering.ts';
import { BOX, PAINT } from './dotmap.ts';
import { dotsOf } from './dotmap-files.ts';
import { ground, stencils } from './dotmap-ink.ts';
import { across, apart, reach, strands } from './strands.ts';
import { counts, marksOf, STEP, type Mark } from './tally.ts';
import type { Chart } from './types.ts';

const W = 1200, H = 630, EDGE = 56;
const INK = '#10231a', INK2 = '#3d5347', PAPER = '#dfe9da', MID = '#5c7c67', LINE = '#b3c7b2', PLATE = '#ebf2e6', [BLUE, OTHER] = PAINT.light;
const small: Style = { font: franklin[500], size: 22, color: INK2 };

interface Picture { /** How much of the width the words get. */ words: number; svg: string }

/** The last place some words can start and still end by `right`. */
const ending = (text: string, right: number, s: Style) => shape(text, right - wideOf(text, s), 0, s);
const lower = (svg: string, y: number) => `<g transform="translate(0 ${y})">${svg}</g>`;

function lines(chart: Chart): Picture {
  const x0 = 618, x1 = 962, y0 = 100, y1 = 520, scale = reach(chart), x = across(chart), y = (v: number) => y1 - scale.at(v) * (y1 - y0), px = (l: string) => x0 + x(l) * (x1 - x0), all = strands(chart), named = all.filter((s) => s.look !== 'quiet'), labels = chart.series[0].points.map((p) => p.label);
  const color = { quiet: MID, pick: BLUE, own: INK }, d = (s: (typeof all)[number]) => `M${s.series.points.map((p) => `${px(p.label).toFixed(1)} ${y(p.value).toFixed(1)}`).join('L')}`;
  const grid = scale.marks.map((m) => `<path d="M${x0} ${y(m).toFixed(1)}H${x1}" stroke="${LINE}"/>${lower(ending(String(m), x0 - 12, small), y(m) + 8)}`).join('');
  const paths = all.map((s) => (s.look === 'quiet' ? `<path d="${d(s)}" stroke="${MID}" stroke-opacity=".5" stroke-width="2.2"/>` : `<path d="${d(s)}" stroke="${PAPER}" stroke-width="13" stroke-opacity=".9"/><path d="${d(s)}" stroke="${color[s.look]}" stroke-width="6.5"/>`)).join('');
  const at = apart(named.map((s) => ({ y: y(s.last) - y0, high: s.note ? 84 : 58 })), y1 - y0, 8);
  const ends = named.map((s, i) => {
    const here = y(s.last), top = at[i] + y0 - (s.note ? 13 : 0);
    return `<path d="M${x1 + 12} ${here.toFixed(1)}L${x1 + 28} ${(top - 10).toFixed(1)}" stroke="${INK2}" stroke-width="1.5"/>${s.mine ? `<path d="M${x1 - 11} ${here - 11}h22v22h-22z" fill="${color[s.look]}" stroke="none"/>` : `<circle cx="${x1}" cy="${here}" r="11" fill="${BLUE}" stroke="none"/>`}` +
      shape(s.series.name, x1 + 36, top - 3, { font: franklin[700], size: 28, color: INK }) + shape(s.moved, x1 + 36, top + 24, { ...small, size: 24, color: INK }) + (s.note ? shape(s.note, x1 + 36, top + 50, { ...small, size: 23 }) : '');
  }).join('');
  const years = shape(labels[0], x0, y1 + 34, { ...small, size: 24 }) + lower(ending(labels.at(-1)!, x1 + 12, { ...small, size: 24 }), y1 + 34);
  return { words: 470, svg: `<g fill="none" stroke-linejoin="round" stroke-linecap="round">${grid}${paths}${ends}</g>${years}` };
}

async function map(chart: Chart): Promise<Picture> {
  const wide = 764, high = (wide * BOX[3]) / BOX[2], left = 424, top = 76, { dots } = await dotsOf(chart), none = { light: '', dark: '' }, g = ground(dots, { s: none, w: none });
  const { sides, wide: w, high: h } = stencils(dots, { wide: wide * 2, dot: 2.3 }), rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const pixels = Buffer.alloc(w * h * 4), [a, b] = [rgb(BLUE), rgb(OTHER)];
  for (let i = 0; i < w * h; i++) {
    const cover = sides[0][i] + sides[1][i];
    if (cover) { for (let c = 0; c < 3; c++) pixels[i * 4 + c] = Math.round((a[c] * sides[0][i] + b[c] * sides[1][i]) / cover); pixels[i * 4 + 3] = Math.round(Math.min(1, cover) * 255); }
  }
  const ink = (await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer()).toString('base64'), at = `x="${left}" y="${top}" width="${wide}" height="${high.toFixed(1)}"`, view = `<svg ${at} viewBox="${BOX.join(' ')}">`;
  const own = g.states.find((s) => s.id === chart.own), line = { ...small, size: 24, color: INK }, y = top + high + 48, second = left + 150 + wideOf(chart.sides![0], line);
  return { words: 384, svg: `${view}${g.states.map((s) => `<path d="${s.d}" fill="${PLATE}"/>`).join('')}</svg><image ${at} href="data:image/png;base64,${ink}"/>${view}${g.states.map((s) => `<path d="${s.d}" fill="none" stroke="${PAPER}" stroke-width="1.8"/>`).join('')}${own ? `<path d="${own.d}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>` : ''}</svg>` +
    `<circle cx="${left + 66}" cy="${y - 8}" r="9" fill="${BLUE}"/>${shape(chart.sides![0], left + 84, y, line)}<circle cx="${second - 18}" cy="${y - 8}" r="9" fill="${OTHER}"/>${shape(chart.sides![1], second, y, line)}` };
}

const FILL: Record<Mark, string> = { disc: `fill="${BLUE}"`, block: `fill="${INK}"`, gem: `fill="${MID}"`, ring: `fill="none" stroke="${INK}" stroke-width="1.5"` };
function squares(chart: Chart): Picture {
  const all = counts(chart), left = 560, top = 250, most = Math.max(...all.map((c) => c.across)), dot = 344 / most;
  const svg = all.map((c, i) => {
    const x = i ? left + 350 + 48 : left, name = { font: besley[400], size: 26, color: INK, tracking: -0.012 }, words = balance([{ text: c.name, style: name }], i ? 200 : 350);
    return shape(exact(c.total, chart.unit), x - 4, 164, { font: besley[900], size: 98, color: INK, tracking: -0.04 }) +
      words.map((line, k) => { let at = x; return line.map((w) => { at += w.space; const out = shape(w.text, at, 200 + k * 29, w.style); at += w.width; return out; }).join(''); }).join('') +
      `<g transform="translate(${x} ${top}) scale(${dot / STEP})">${c.parts.map((p) => `<path d="${marksOf(c, p)}" ${FILL[p.mark]}/>`).join('')}</g>`;
  }).join('');
  /* The shapes are named in the room the smaller square leaves. */
  const x = left + 350 + 48, style = { ...small, size: 23, color: INK };
  let y = 402;
  const key = all[0].parts.map((p) => {
    const words = balance([{ text: p.label, style }], W - 24 - x - 32), out = `<g transform="translate(${x} ${y - 17}) scale(2)"><path d="${marksOf({ ...all[0], across: 1 }, { ...p, value: 1, from: 0 })}" ${FILL[p.mark]}/></g>` + words.map((line, k) => { let at = x + 32; return line.map((w) => { at += w.space; const s = shape(w.text, at, y + k * 27, w.style); at += w.width; return s; }).join(''); }).join('');
    y += words.length * 27 + 13;
    return out;
  }).join('');
  return { words: 450, svg: svg + key };
}

/** Undefined when the page doesn't open with one of these three charts. Then the usual picture is used. */
export async function chartPicture(a: Answer, own?: string): Promise<Buffer | undefined> {
  const first = a.body.find((b) => 'chart' in b), chart = first && { ...drawn(a, (first as { chart: string }).chart), own };
  if (!chart || !['strands', 'dotmap', 'tally'].includes(chart.kind)) return undefined;
  const { words, svg } = chart.kind === 'strands' ? lines(chart) : chart.kind === 'dotmap' ? await map(chart) : squares(chart);
  let set: ReturnType<typeof balance> = [], size = 60;
  for (; size > 26; size -= 1) {
    const q = { font: besley[400], size, color: INK, tracking: -0.024 }, bold = { ...q, font: besley[800] };
    set = [[{ text: a.question, style: q }], quickParts(a).map((p) => ({ text: p.text.replace(/(\d) (million|billion)/g, '$1\u00a0$2'), style: { ...bold, color: p.n ? BLUE : INK } }))].flatMap((b) => balance(b, words));
    if (set.length * size * 1.08 <= 400 && set.every((l) => l.reduce((n, w) => n + w.space + w.width, 0) <= words)) break;
  }
  const title = shape(chart.title, { strands: 562, dotmap: 474, tally: 560 }[chart.kind as 'strands'], 60, { ...small, color: INK });
  const text = set.map((line, i) => { let x = EDGE; return line.map((w) => { x += w.space; const out = shape(w.text, x, 112 + size * 0.95 + i * size * 1.08, w.style); x += w.width; return out; }).join(''); }).join('');
  /* The words have sources of their own. */
  const said = [...a.answer.matchAll(/\{([a-z0-9_]+)\}/g)].map(([, k]) => a.figures[k].source_id), all = [...new Set([...(chart.source_ids ?? []), ...said].map((id) => source(id).publisher))], from = all.filter((p) => !all.some((q) => q !== p && q.includes(p))).join(', '), foot = shape(from, EDGE, H - 40, small);
  const mark = shape(site.name, EDGE, 70, { font: besley[900], size: 36, color: INK, tracking: -0.035 });
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${PAPER}"/>${svg}${title}${mark}${text}${foot}</svg>`)).png({ palette: true, colours: 128, compressionLevel: 9 }).toBuffer();
}
