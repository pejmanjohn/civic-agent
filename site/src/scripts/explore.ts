/* The picture of the explorer: every place is a light in a line from least to most, and yours is the bright one. When somebody asks for the years, each light
   keeps its height and draws its line back through time. Two years are the line twice, side by side. country/explore.ts knows the numbers and the words, and
   the tiles and the first sentence are in the page already. scripts/place.ts loads this when somebody comes near. */
import { address, behind, called, dayOf, inOrder, kept, linked, measures, middle, most, order, rank, says, sentence, source, ticks, under, value, view, wanted, when, wideFile, type ExploreFile, type Mode, type Pool, type View, type Want, type Who, type WideFile } from '../country/explore.ts';
import { todayIn, zoneOf } from '../country/council-words.ts';
import { num, upper } from '../country/words.ts';

const root = document.querySelector<HTMLElement>('.ex')!, room = root.querySelector<HTMLElement>('.ex-room')!, still = matchMedia('(prefers-reduced-motion: reduce)').matches, state = root.dataset.ex!.split('/')[0]!;
const who: Who = { id: root.dataset.ex!, pool: root.dataset.pool as Pool, name: root.dataset.name!, ...(root.dataset.s && { s: root.dataset.s }), ...(root.dataset.c && { c: root.dataset.c }) };
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e: HTMLElementTagNameMap[K] = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };
const button = (className: string, label: string, onclick: () => void) => el('button', { type: 'button', className, textContent: label, onclick });
const phone = () => innerWidth < 761;

/* ---------- the parts ---------- */

const beside = el('div', { className: 'ex-beside' }), stage = el('div', { className: 'ex-stage', tabIndex: 0 }), canvas = el('canvas'), names = el('div', { className: 'ex-names' }), tip = el('div', { className: 'ex-tip', hidden: true }), foot = el('div', { className: 'ex-foot' });
const line = el('button', { type: 'button' }), years = el('button', { type: 'button' }), two = el('div', { className: 'ex-two' }, line, years), play = el('button', { type: 'button', className: 'ex-play' }), slide = el('input', { type: 'range', min: '0', step: '1' }), shown = el('output'), run = el('div', { className: 'ex-years' }, play, slide, shown);
const send = el('button', { type: 'button', className: 'btn' }, el('span', { textContent: 'Send this view' })), list = root.querySelector<HTMLDetailsElement>('.ex-from .fold')!, everyone = el('ol', { className: 'ex-all' });
const say = root.querySelector<HTMLElement>('.ex-say')!, sub = root.querySelector<HTMLElement>('.ex-sub')!, [by, holds] = root.querySelectorAll<HTMLElement>('.ex-from p'), tiles = [...root.querySelectorAll<HTMLAnchorElement>('.ex-tile')];
stage.setAttribute('role', 'img'); beside.setAttribute('role', 'group'); beside.setAttribute('aria-label', 'Beside whom'); two.setAttribute('role', 'group'); two.setAttribute('aria-label', 'When'); slide.setAttribute('aria-label', 'Year'); say.setAttribute('aria-live', 'polite');
stage.append(canvas, names, tip);

const ICONS = {
  line: '<svg viewBox="0 0 26 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="13" r="1.8"/><circle cx="8" cy="11.5" r="1.8"/><circle cx="13" cy="9.5" r="1.8"/><circle cx="18" cy="6.5" r="1.8"/><circle cx="23" cy="2.5" r="1.8"/></svg>', years: '<svg viewBox="0 0 26 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12l6-4 5 3 5-6 6-3"/></svg>',
  two: '<svg viewBox="0 0 26 16" fill="currentColor" aria-hidden="true"><circle cx="2" cy="14" r="1.7"/><circle cx="6" cy="10" r="1.7"/><circle cx="10" cy="6" r="1.7"/><circle cx="16" cy="12" r="1.7"/><circle cx="20" cy="7.5" r="1.7"/><circle cx="24" cy="2.5" r="1.7"/></svg>', play: '<svg viewBox="0 0 16 18" aria-hidden="true"><path d="M1 0l15 9L1 18z"/></svg>', stop: '<svg viewBox="0 0 16 18" aria-hidden="true"><path d="M1 1h5v16H1zM10 1h5v16h-5z"/></svg>', find: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5 5"/></svg>',
};

/* ---------- what is looked at ---------- */

let file: ExploreFile, wide: WideFile | undefined, want: Want = {}, v: View, today = todayIn(zoneOf(state));
const at = (i: number, k: number) => value(v, i, k), others = () => v.all.filter((i) => i !== v.me && i !== v.pick);
/** What a view needs over and over while it moves. */
let line1: number[] = [], line0 = new Map<number, number>(), quiet: number[] = [], mids: (number | null)[] = [], grid: number[] = [], alone: number[] = [], step = 1, x0 = 0, x1 = 0, midless = false;

/* ---------- the stage ---------- */

/** The glow of a light at the edge needs room beside the picture. */
const BLEED = 60, DARK = '#10231a', LAMP = '#ffe29a', INK = '#e4eedf', QUIET = '#8fb09c', LIGHT = '#a9c7b4', BAR = '#35594a', PALE = '#d3bd7e';
const c = canvas.getContext('2d')!;
let W = 0, H = 0, L = 0, R = 0, TOP = 30, BOT = 0;
const now = { pool: '', u: 0, lo: 0, hi: 1, bars: 1, x: new Float32Array(), y: new Float32Array(), a: new Float32Array(), l: new Float32Array(), mx: 0, my: 0, seen: false };
interface Goal { x: Float32Array; y: Float32Array; a: Float32Array; l: Float32Array; late: Float32Array; u: number; lo: number; hi: number; bars: number }
let move: { to: Goal; from: Omit<Goal, 'late'>; start: number; ms: number; wave: number; even: boolean } | undefined, peek: { i: number; k: number; x: number } | undefined, frame = 0;

const Y = (n: number, lo = now.lo, hi = now.hi) => BOT - ((Math.min(n, hi) - lo) / (hi - lo)) * (BOT - TOP), free = (n: number) => BOT - ((n - now.lo) / (now.hi - now.lo)) * (BOT - TOP);
function X(k: number): number {
  const w = R - L, a = when(v.rows.y[0]!), b = when(v.rows.y.at(-1)!);
  return v.two ? L + w * (k ? 0.765 : 0.235) : L + 10 + (w - 20) * ((when(v.rows.y[k]!) - a) / (b - a || 1));
}
/** Where a light stands in one of the two lines. */
const half = (k: number, r: number, n: number) => { const w = (R - L) * 0.47, u = Math.min(w, n * 110); return L + (k ? R - L - w : 0) + (w - u) / 2 + ((r + 0.5) / n) * u; };
function size() {
  const box = stage.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  W = box.width; H = box.height; canvas.width = (W + 2 * BLEED) * dpr; canvas.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, BLEED * dpr, 0);
  L = phone() ? 0 : 74; R = W - (phone() ? 2 : 10); BOT = H - 2; TOP = phone() ? 34 : 46;
}
function goal(): Goal {
  const n = v.places.length, w = Math.min(R - L, line1.length * 190), t: Goal = { x: new Float32Array(n), y: new Float32Array(n), a: new Float32Array(n), l: new Float32Array(n), late: new Float32Array(n), u: v.mode === 'years' ? 1 : 0, lo: v.lo, hi: v.hi, bars: v.m.near ? 0 : 1 };
  /* Few places stand together and not all over a wide screen. */
  step = w / line1.length; x0 = L + (R - L - w) / 2; x1 = x0 + w;
  for (let i = 0; i < n; i++) { t.x[i] = now.x[i] ?? R; t.y[i] = now.y[i] ?? BOT; }
  line1.forEach((i, r) => { t.x[i] = v.mode === 'line' ? x0 + (r + 0.5) * step : v.two ? half(1, r, line1.length) : X(v.k); t.y[i] = Y(at(i, v.k)!, v.lo, v.hi); t.a[i] = 1; t.late[i] = r / line1.length; });
  for (const i of v.all) t.l[i] = 1;
  return t;
}
const ease = (p: number) => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2), mix = (a: number, b: number, p: number) => a + (b - a) * p;
interface Way { /** Its lines unfold anew. */ fresh?: boolean; /** One light after the other. */ wave?: number; even?: boolean }
function go(ms: number, { fresh = false, wave = 0, even = false }: Way = {}) {
  const to = goal(), n = v.places.length, pool = `${v.g.id === 'wide' ? 'wide' : ''}${v.pool}`;
  if (now.pool !== pool || now.x.length !== n) { /* Other places than before come up where they belong, and yours goes there. */
    const had = now.seen;
    Object.assign(now, { pool, x: to.x.slice(), y: to.y.slice(), a: new Float32Array(n), l: new Float32Array(n), u: 0, lo: to.lo, hi: to.hi, bars: to.bars });
    if (had) { now.x[v.me] = now.mx; now.y[v.me] = now.my; }
    now.a[v.me] = 1;
  } else if (fresh) now.u = 0;
  move = { to, from: { x: now.x.slice(), y: now.y.slice(), a: now.a.slice(), l: now.l.slice(), u: now.u, lo: now.lo, hi: now.hi, bars: now.bars }, start: performance.now(), ms: still ? 0 : ms, wave, even };
  stage.classList.toggle('moving', ms > 0 && !still);
  if (!frame) frame = requestAnimationFrame(tick);
}
function pose(p: number) {
  const { to, from: f, wave, even } = move!, e = even ? p : ease(p);
  for (let i = 0; i < to.x.length; i++) { const q = wave ? Math.min(1, Math.max(0, p * (1 + wave) - wave * to.late[i]!)) : p, s = even ? q : ease(q); now.x[i] = mix(f.x[i]!, to.x[i]!, s); now.y[i] = mix(f.y[i]!, to.y[i]!, s); now.a[i] = mix(f.a[i]!, to.a[i]!, s); now.l[i] = mix(f.l[i]!, to.l[i]!, s); }
  now.u = mix(f.u, to.u, e); now.lo = mix(f.lo, to.lo, e); now.hi = mix(f.hi, to.hi, e); now.bars = mix(f.bars, to.bars, e); now.mx = now.x[v.me]!; now.my = now.y[v.me]!; now.seen = true;
}
function tick(t: number) {
  frame = 0;
  if (!move) return draw();
  const p = move.ms ? Math.min(1, (t - move.start) / move.ms) : 1;
  pose(p); draw(); follow();
  if (p < 1) frame = requestAnimationFrame(tick); else { move = undefined; stage.classList.remove('moving'); label(); }
}

const glow = (() => { const g = el('canvas', { width: 128, height: 128 }), x = g.getContext('2d')!, r = x.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, `${LAMP}cc`); r.addColorStop(0.25, `${LAMP}55`); r.addColorStop(1, `${LAMP}00`); x.fillStyle = r; x.fillRect(0, 0, 128, 128); return g; })();
/** One line through the years, unfolding out of its light. A year without a number is a gap. */
function path(i: number, u: number) {
  const r = v.rows.r[i]!, hx = now.x[i]!, hy = now.y[i]!;
  let on = false;
  for (let k = 0; k < r.length; k++) { const n = r[k] ?? null; if (n === null) { on = false; continue; } const x = mix(hx, X(k), u), y = mix(hy, free(n), u); if (on) c.lineTo(x, y); else c.moveTo(x, y); on = true; }
}
function disc(x: number, y: number, r: number, color: string, open = false) { for (const [q, f] of [[r + 2, DARK], [r, color], ...(open ? [[r * 0.5, DARK] as const] : [])] as [number, string][]) { c.fillStyle = f; c.beginPath(); c.arc(x, y, q, 0, 7); c.fill(); } }
/** "$10,000 or more" has no end, so its bar fades out above its light. */
function endless(x: number, y: number, w: number, color: string) { const g = c.createLinearGradient(0, y - 34, 0, y); g.addColorStop(0, `${color}00`); g.addColorStop(1, color); c.fillStyle = g; c.fillRect(x - w / 2, y - 34, w, 34); }
const DASH = [6, 4];
function draw() {
  const { u } = now, big = !phone(), thick = Math.min(big ? 5 : 3, Math.max(1, step * 0.34)), dot = Math.min(big ? 5 : 3.6, Math.max(big ? 2.2 : 1.7, step * 0.3)), lined = v.two ? 0 : u, open = v.m.id === 'bill';
  c.clearRect(-BLEED, 0, W + 2 * BLEED, H); c.lineCap = c.lineJoin = 'round'; c.globalAlpha = 1;
  c.strokeStyle = '#2b4639'; c.lineWidth = 1;
  for (const n of grid) { const y = Math.round(Y(n)) + 0.5; if (y > 8) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); } }
  /* The bars under the lights start at zero. Those that have less than yours are a little brighter. */
  if (lined < 1 && now.bars > 0.01) { c.fillStyle = BAR; for (const less of [false, true]) { c.globalAlpha = (1 - lined) * now.bars * (less ? 0.95 : 0.55); for (const i of quiet) if (now.a[i]! > 0.02 && now.x[i]! < now.mx === less) c.fillRect(now.x[i]! - thick / 2, now.y[i]!, thick, (BOT - now.y[i]!) * now.a[i]!); } }
  if (lined > 0) { c.strokeStyle = QUIET; c.lineWidth = big ? 1.4 : 1; c.globalAlpha = u * (quiet.length > 400 ? 0.16 : quiet.length > 120 ? 0.24 : quiet.length > 40 ? 0.36 : 0.5); c.beginPath(); for (const i of quiet) if (now.l[i]! > 0.5) path(i, u); c.stroke(); }
  if (v.two && u > 0) {
    const all = quiet.filter((i) => line0.has(i) && now.l[i]! > 0.5).map((i) => [mix(now.x[i]!, line0.get(i)!, u), mix(now.y[i]!, Y(at(i, 0)!), u)] as const);
    if (now.bars > 0.01) { c.globalAlpha = u * now.bars * 0.6; c.fillStyle = BAR; for (const [x, y] of all) c.fillRect(x - thick / 4, y, thick / 2, BOT - y); }
    c.globalAlpha = u * 0.7; c.fillStyle = QUIET; c.beginPath(); for (const [x, y] of all) { c.moveTo(x + dot * 0.8, y); c.arc(x, y, dot * 0.8, 0, 7); } c.fill();
  }
  /* The lights, and an arrow for each that is beyond the picture. */
  const r = mix(dot, v.two ? dot * 0.8 : big ? 2.4 : 1.6, u), over: number[] = [];
  c.fillStyle = LIGHT; c.globalAlpha = v.two ? 0.95 : mix(0.95, 0.5, u); c.beginPath();
  for (const i of quiet) if (now.a[i]! > 0.5) { if ((at(i, v.k) ?? 0) > v.hi) over.push(i); else { c.moveTo(now.x[i]! + r, now.y[i]!); c.arc(now.x[i]!, now.y[i]!, r, 0, 7); } }
  c.fill();
  if (lined < 1) { const z = Math.max(3, dot * 1.25); c.globalAlpha = 1 - lined; c.beginPath(); for (const i of over) { const x = now.x[i]!, y = now.y[i]!; c.moveTo(x, y - z); c.lineTo(x + z, y + z * 0.7); c.lineTo(x - z, y + z * 0.7); } c.fill(); if (open) for (const i of quiet) if (now.a[i]! > 0.9 && most(v, at(i, v.k) ?? 0) && at(i, v.k)! <= v.hi) endless(now.x[i]!, now.y[i]!, Math.max(1, thick * 0.7), QUIET); }
  c.strokeStyle = '#aac0b0'; c.lineWidth = 1.5; c.setLineDash(DASH);
  const m = mids[v.k] ?? null;
  if (u < 1 && m !== null && line1.length > 8 && !midless) { c.globalAlpha = (1 - u) * 0.9; c.beginPath(); c.moveTo(x0, Y(m)); c.lineTo((x0 + x1) / 2, Y(m)); c.stroke(); }
  /* For money the other line is what inflation alone would have made of the first amount. In the two lines it is a mark across the second. */
  if (alone.length && u > 0.4) { c.globalAlpha = (u - 0.4) / 0.6; c.strokeStyle = PALE; c.lineWidth = 2; c.beginPath(); if (v.two) { c.moveTo(half(1, 0, 1e6), Y(alone[1]!)); c.lineTo(R, Y(alone[1]!)); } else for (const k of v.ks) { if (k === v.from) c.moveTo(X(k), Y(alone[k]!)); else if (k > v.from) c.lineTo(X(k), Y(alone[k]!)); } c.stroke(); }
  else if (lined > 0.4) { let on = false; c.globalAlpha = (u - 0.4) / 0.6; c.beginPath(); mids.forEach((n, k) => { if (n === null) { on = false; return; } if (on) c.lineTo(X(k), Y(n)); else c.moveTo(X(k), Y(n)); on = true; }); c.stroke(); }
  c.setLineDash([]);
  if (peek && lined === 1) { c.globalAlpha = 0.8; c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(X(peek.k), 0); c.lineTo(X(peek.k), BOT); c.stroke(); }
  for (const i of new Set([v.pick, peek?.i ?? -1])) if (i >= 0 && i !== v.me) bright(i, INK, 2, 5, false);
  bright(v.me, LAMP, big ? 4 : 3, big ? 8 : 6.5, true);
  c.globalAlpha = 1;
}
/** Yours, the one that somebody chose, and the one under the finger. */
function bright(i: number, color: string, w: number, r: number, mine: boolean) {
  const { u } = now, big = !phone(), looked = peek && u === 1 && !v.two ? at(i, peek.k) : null, x = looked === null ? now.x[i]! : X(peek!.k), y = looked === null ? now.y[i]! : Y(looked), a = mine ? 1 : now.a[i]!, lined = v.two ? 0 : u, bar = mine ? (big ? 5 : 3) : 2;
  c.fillStyle = c.strokeStyle = color;
  if (now.bars > 0.01 && lined < 1) { c.globalAlpha = (1 - lined) * now.bars * a; c.fillRect(x - bar / 2, y, bar, BOT - y); }
  if (u > 0 && !v.two) {
    c.globalAlpha = 1; c.lineWidth = w; if (mine) { c.shadowColor = `${LAMP}88`; c.shadowBlur = 14; } c.beginPath(); path(i, u); c.stroke(); c.shadowBlur = 0;
    if (v.rows.y.length <= 14) v.rows.r[i]!.forEach((n, k) => { if (n !== null) disc(mix(now.x[i]!, X(k), u), mix(now.y[i]!, Y(n), u), r * 0.62, color); });
  }
  if (u > 0 && v.two && line0.has(i)) { const px = mix(now.x[i]!, line0.get(i)!, u), py = mix(now.y[i]!, Y(at(i, 0)!), u); c.globalAlpha = u * now.bars * (mine ? 0.75 : 0.6); c.fillRect(px - bar / 2, py, bar, BOT - py); c.globalAlpha = 1; disc(px, py, r * 0.8, color, true); }
  if (a < 0.05) return;
  c.globalAlpha = 1;
  if (lined < 1 && most(v, at(i, v.k) ?? 0)) endless(x, y, bar, color);
  c.globalAlpha = a;
  if (mine) { const g = big ? 58 : 42; c.drawImage(glow, x - g, y - g, 2 * g, 2 * g); }
  disc(x, y, r, color); if (!mine) { c.fillStyle = DARK; c.beginPath(); c.arc(x, y, r - 2.5, 0, 7); c.fill(); }
}

/* ---------- names in the picture ---------- */

type Kind = 'me' | 'was' | 'other' | 'pale' | '';
interface Box { x: number; y: number; w: number; h: number; thin?: boolean }
const TYPE: Record<Kind, [font: string, small: number, large: number]> = { me: ['800 # Besley', 17, 26], was: ['700 # Besley', 17, 17], other: ['700 # "Libre Franklin"', 15, 17], pale: ['600 # "Libre Franklin"', 15, 17], '': ['400 # "Libre Franklin"', 15, 17] };
const tall = (kind: Kind) => TYPE[kind][phone() ? 1 : 2] + (kind === 'me' ? 4 : 3), wideOf = (text: string, kind: Kind) => { c.save(); c.font = TYPE[kind][0].replace('#', `${TYPE[kind][phone() ? 1 : 2]}px`); const w = c.measureText(text).width; c.restore(); return w + 2; };
let boxes: Box[] = [], mine: { e: HTMLElement; n: HTMLElement; dx: number; dy: number; w: number } | undefined;
const hit = (b: Box) => boxes.some((o) => { const gap = o.thin ? 2 : 10; return b.x < o.x + o.w + gap && b.x + b.w + gap > o.x && b.y < o.y + o.h + 2 && b.y + b.h + 2 > o.y; });
function put(b: Box, kind: string, ...parts: (Node | string)[]) { const e = el('div', { className: `ex-name ${kind}` }, ...parts); e.style.transform = `translate(${Math.round(b.x)}px, ${Math.round(b.y)}px)`; names.append(e); boxes.push(b); return e; }
/** All lights as points, in both lines when there are two. */
const points = () => line1.flatMap((i) => [[now.x[i]!, now.y[i]!] as const, ...(v.mode === 'years' && v.two && line0.has(i) ? [[line0.get(i)!, Y(at(i, 0)!)] as const] : [])]);
/** The highest and the lowest thing between two places on the scale: any light in a line, and yours alone among the lines through the years. */
function reach(a: number, b: number): [number, number] {
  const all = v.mode === 'line' || v.two ? points().filter(([x]) => x >= a - 4 && x <= b + 4) : v.rows.r[v.me]!.flatMap((n, k) => (n !== null && X(k) >= a - 14 && X(k) <= b + 14 ? [[X(k), Y(n)] as const] : [])), ys = all.map(([, y]) => y);
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : [BOT, 0];
}
/** The nearest free place around a light where no bars stand: above it, beside it or under it. */
function around(x: number, y: number, w: number, h: number, left: number): Box | undefined {
  const all = points().filter(([a, b]) => Math.abs(a - x) > 1 || Math.abs(b - y) > 1);
  return [[x - w + 14, y - h - 13], [x - w / 2, y - h - 13], [x - 10, y - h - 13], [x + 16, y - h / 2], [x - w - 16, y - h / 2], [x - w / 2, y + 13], [x - 10, y + 13]].map(([bx, by]) => ({ x: bx!, y: by!, w, h })).find((b) => b.x >= left && b.x + w <= W && b.y >= 0 && b.y + h <= H && !hit(b) && !all.some(([a, d]) => a > b.x - 6 && a < b.x + w + 6 && d > b.y - 6 && d < b.y + h + 6));
}
/** A name that fits a phone: "Pierce", and "Bellevue" for its school district. */
const brief = (i: number) => { const name = v.places[i]![1].replace(/, [A-Z]{2}$/, (s) => (phone() ? '' : s)); return v.pool === 'county' ? name.replace(/ (?:County|Parish)$/, '') : v.pool === 'schools' && phone() ? name.replace(/ (?:Unified |City |Local |Independent |Consolidated |Central |Exempted Village )*(?:School District|Public Schools|Community Schools)[^,]*/, '') : name; };
/** A quiet name above its light, with a thin line where it has to stand higher, and nothing where there is no room. */
function spot(text: string, x: number, y: number, kind: Kind, along = false): boolean {
  const w = wideOf(text, kind), h = tall(kind), bx = Math.min(Math.max(x - w + 6, 0), W - w), [top, low] = reach(bx, bx + w);
  if (w > W) return false;
  for (const by of along ? [y - h - 6, y + 7, y - h - 28, y + 28, y + 50, y - h - 50] : [0, 1, 2, 3, 4, 5].map((s) => top - h - 9 - s * (h + 3))) {
    const b = { x: bx, y: by, w, h }, thread = !along && y - (by + h) > 14;
    if (by < 0 || by + h > H || hit(b) || (along && by < low + 8 && by + h > top - 8) || (thread && boxes.some((o) => x > o.x - 4 && x < o.x + o.w + 4 && o.y < y && o.y + o.h > by + h))) continue;
    put(b, kind, text);
    if (thread) { boxes.push({ x: x - 3, y: by + h, w: 6, h: y - by - h, thin: true }); const e = el('div', { className: 'ex-thread' }); Object.assign(e.style, { left: `${Math.round(x)}px`, top: `${by + h + 1}px`, height: `${y - by - h - 8}px` }); names.append(e); }
    return true;
  }
  return false;
}
const plain = (n: number) => v.m.f(n).replace(/\.0(?=$|%)/, '');
function label() {
  names.replaceChildren(); boxes = []; mine = undefined; midless = false;
  const small = phone(), { k, me } = v, x = now.x[me]!, y = now.y[me]!, h = tall('me'), twice = v.two && v.mode === 'years', n = says(v, at(me, k)!), day = v.mode === 'line' ? dayOf(v.rows.y, v.ks, k, today).replace('January', 'Jan') : '', full = small && v.label.length > 16 ? v.label.replace(/ (?:Unified |City |Local |Independent |Consolidated |C-1 )*(?:School District|Public Schools).*/, ' schools') : v.label;
  /* The sentence over the picture says in which county this one of two is. Where there is no room for that, the name stands alone, and where there is none for that, the number does. */
  const fits = (t: string) => wideOf(`${t} ${n}${day && ` ${day}`}`, 'me') <= W, name = fits(full) ? full : full.replace(/, [^,]+ County$/, ''), short = !fits(name) || (small && twice && wideOf(`${name} ${n}`, 'me') > (R - L) / 2), text = short ? n : `${name} ${n}${day && ` ${day}`}`, w = wideOf(text, 'me');
  let bx = Math.min(Math.max(x - w + 14, twice ? half(1, 0, 9) - 14 : 0), W - w);
  if (v.mode === 'line' && x < w * 0.6) bx = Math.min(Math.max(x - 10, small ? 0 : 60), W - w);
  let by = reach(bx, bx + w)[0] - h - (small ? 12 : 16);
  const near = v.m.near && (v.mode === 'line' || v.two) ? around(x, y, w, h, twice ? half(1, 0, 9) - 20 : 0) : undefined;
  if (near) { bx = near.x; by = near.y; } else if (by < 0) by = v.mode === 'years' && !v.two ? reach(bx, bx + w)[1] + 14 : 0;
  const value1 = el('i', { textContent: n }), e = put({ x: bx, y: by, w, h }, 'me', short ? '' : `${name} `, value1, day && ` ${day}`);
  mine = { e, n: value1, dx: bx - x, dy: by - y, w };
  const scale = () => { for (const g of grid) { const gy = Y(g), t = plain(g), b = { x: 0, y: gy - (small ? 18 : 23), w: wideOf(t, ''), h: small ? 18 : 20 }; if (gy > 14 && !hit(b)) put(b, 'y', t); } };
  if (v.mode === 'years') {
    const k0 = v.from, then = at(me, k0)!;
    if (k0 !== k) {
      const t = says(v, then), tw = wideOf(t, 'was'), th = tall('was'), tx = twice ? Math.max(line0.get(me)! - tw + 12, small ? 0 : L) : Math.max(X(k0) - 4, small ? 0 : L), [top, low] = reach(tx, tx + tw), b: Box = (twice && v.m.near && around(line0.get(me)!, Y(then), tw, th, 0)) || { x: tx, y: top - th - 10, w: tw, h: th };
      if ((b.y < 0 || hit(b)) && !twice) b.y = low + 12;
      if (!hit(b)) put(b, 'was', t);
    }
    scale();
    if (v.pick >= 0) {
      let kk = k; while (kk > 0 && at(v.pick, kk) === null) kk--;
      const p = at(v.pick, kk);
      if (twice) { if (at(v.pick, k) !== null) spot(`${brief(v.pick)} ${says(v, at(v.pick, k)!)}`, now.x[v.pick]!, now.y[v.pick]!, 'other'); if (line0.has(v.pick)) spot(says(v, at(v.pick, 0)!), line0.get(v.pick)!, Y(at(v.pick, 0)!), 'other'); } else if (p !== null) spot(`${brief(v.pick)} ${says(v, p)}`, X(kk), Y(p), 'other', true);
    }
    if (!v.two) middleName();
    else {
      if (alone.length) { const t = `${small ? '' : 'with '}inflation alone ${v.m.f(alone[1]!)}`, y1 = Y(alone[1]!), aw = wideOf(t, 'pale'), ah = tall('pale'), ax = half(1, 0, 1e6), free = [y1 - ah - 4, y1 + 6, y1 - ah - 28, y1 + 30].flatMap((by) => [ax, W - aw].map((bx1): Box => ({ x: bx1, y: by, w: aw, h: ah }))).find((b) => b.y >= 0 && b.y + ah <= H && !hit(b)); if (free) put(free, 'pale', t); }
      if (!small) for (const i of quiet.toSorted((a, b) => v.places[b]![2] - v.places[a]![2]).slice(0, 9)) { if (at(i, 1) !== null) spot(`${brief(i)} ${says(v, at(i, 1)!)}`, now.x[i]!, now.y[i]!, ''); if (line0.has(i)) spot(`${brief(i)} ${says(v, at(i, 0)!)}`, line0.get(i)!, Y(at(i, 0)!), ''); }
    }
    return;
  }
  scale();
  const m = mids[k] ?? null, my = m === null ? -99 : Y(m), size = line1.length;
  if (v.pick >= 0 && at(v.pick, k) !== null) spot(`${brief(v.pick)} ${says(v, at(v.pick, k)!)}`, now.x[v.pick]!, now.y[v.pick]!, 'other');
  if (m !== null && size > 8) {
    if (my > by - 8 && my < by + h + 8 && bx < (x0 + x1) / 2) { midless = true; draw(); } else { const left0 = small ? 52 : x0, t = middle1(m, W - left0), b = { x: left0, y: my - 24, w: wideOf(t, ''), h: 20 }; if (!hit(b)) put(b, '', t); }
  }
  /* The highest, the lowest where they are few, and the largest ones, that people know. */
  const line = line1.filter((i) => i !== me && i !== v.pick), some = new Set([line.at(-1), ...(size < 40 ? [line[0]] : []), ...line.toSorted((a, b) => v.places[b]![2] - v.places[a]![2]).slice(0, small ? 5 : 16)]);
  let left = small ? 3 : 14;
  for (const i of some) if (i !== undefined && left && spot((small ? brief(i) : `${brief(i)} ${says(v, at(i, k)!)}`) + (at(i, k)! > v.hi ? ' ↑' : ''), now.x[i]!, now.y[i]!, '')) left--;
}
/** "Typical district in Montgomery County $15,578", and "Typical district $15,578" where a phone has no room for that. The sentence over the picture names the group. */
const middle1 = (n: number, room: number) => { const say = (who: string) => `${upper(who)} ${says(v, n)}`, full = say(v.usual); return wideOf(full, '') <= room ? full : say(v.usual.replace(`${file.state} `, '').replace(/ in .+$/, '')); };
/** The middle one's name stands where your line doesn't run through it: at the end, or farther back. */
function middleName() {
  const money = alone.length > 0, all: (number | null)[] = money ? alone : mids, last = money ? v.ks.at(-1)! : mids.findLastIndex((n) => n !== null), kind = money ? 'pale' : '', h = tall(kind);
  if (last < 0 || (!money && v.g.idx.length <= 8)) return;
  for (const part of [1, 0.62, 0.4]) {
    const begin = money ? v.from : 0; let k = begin + Math.round((last - begin) * part); while (k > begin && all[k] === null) k--;
    const n = all[k]; if (n === null || n === undefined) continue;
    const t = money ? `with inflation alone ${v.m.f(n)}` : middle1(n, W - (phone() ? 52 : L)), w = wideOf(t, kind), x = Math.min(Math.max(X(k) - w + 6, phone() ? 52 : L), W - w), near = all.flatMap((q, j) => (q !== null && X(j) >= x - 20 && X(j) <= x + w + 20 ? [Y(q)] : [])), [top, low] = reach(x, x + w);
    for (const y of [Math.max(...near) + 6, Math.min(...near) - h - 5, Math.max(...near) + 28, Math.min(...near) - h - 28]) { const b = { x, y, w, h }; if (y < 0 || y + h > H || hit(b) || (y < low + 9 && y + h > top - 9)) continue; put(b, kind, t); return; }
  }
}
function follow() { if (!mine) return; const x = Math.min(Math.max(now.mx + mine.dx, 0), W - mine.w), y = Math.max(0, now.my + mine.dy); mine.e.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; mine.n.textContent = says(v, at(v.me, v.k)!); }

/* ---------- the words around it ---------- */

const linkOf = (i: number) => (v.g.id === 'wide' ? `/${v.places[i]![0]}` : `/${state}/${v.places[i]![0]}`);
function write() {
  const [a, n, b] = sentence(v), { k, ks, from } = v, y = v.rows.y;
  say.replaceChildren(a, el('span', { className: /\d/.test(n) ? 'n' : 'n soft', textContent: n }), b); stage.setAttribute('aria-label', `${a}${n}${b}`); [by!.textContent, holds!.textContent] = source(v);
  sub.replaceChildren();
  if (v.pick >= 0) {
    const p = v.places[v.pick]!, x = at(v.pick, k), was = at(v.pick, from), there = v.mode === 'years' && was !== null && from !== k ? `: ${says(v, was)} in ${y[from]}, ${x === null ? 'and nothing' : says(v, x)} in ${y[k]}.` : x === null ? ' has no number for this year.' : `: ${says(v, x)}.`, to = new URL(linkOf(v.pick), location.href);
    to.hash = address({ ...v, pick: -1, g: v.g.id === 'wide' ? v.gs[0]! : v.g });
    sub.append(el('b', { textContent: p[1] }), there, ' ', ...(linked(file, v, v.pick) ? [el('a', { href: to.href, textContent: `See it from ${p[1].replace(/, [A-Z]{2}$/, '')}` }), ' '] : []), button('ex-clear', 'Clear', () => show({ pick: '' }, 300)));
  } else sub.textContent = under(v);
  /* Under the picture: how many have less and more, or the years. */
  foot.replaceChildren();
  const w = (t: string) => wideOf(t, ''), stand = (parts: (Node | string)[], where: string) => { const e = el('span', {}, ...parts); e.style.cssText = where; foot.append(e); }, r = rank(v);
  if (v.mode === 'line') {
    const part = (q: number, words: string) => [el('b', { textContent: num(q) }), ` ${words}`];
    stand(part(r.less, 'lower'), `left:${x0 > L + 1 ? x0 : 0}px`); stand(part(r.more, 'higher'), `right:${x1 < R - 1 ? W - x1 : 0}px`);
    if (r.same) stand(part(r.same, v.rows.m ? 'about the same' : 'the same'), 'left:50%;transform:translateX(-50%)');
  } else {
    const word = (q: number) => { const t = called(v, q), ww = w(t); return { t, l: Math.min(Math.max(X(q) - ww / 2, 0), W - ww), w: ww }; }, gap = phone() ? 16 : 26, A = word(0), Z = word(y.length - 1), span = when(y.at(-1)!) - when(y[0]!), every = [1, 2, 5, 10].find((q) => ((R - L) / (span || 1)) * q > A.w + gap) ?? 10;
    let end = A.l + A.w;
    const rest = v.two ? [] : y.map((_, q) => q).filter((q) => q && q < y.length - 1 && (every === 1 || when(y[q]!) % every === 0 || y.length < 6)).map(word).filter((o) => { if (o.l < end + gap || o.l + o.w + gap > Z.l) return false; end = o.l + o.w; return true; });
    for (const o of [A, ...rest, Z]) stand([o.t], `left:${o.l}px`);
  }
  for (const t of tiles) if (t.dataset.m === v.m.id) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
  groupsOf();
  const rates = /Q/.test(y[0]!), pair = ks.length === 2;
  two.hidden = ks.length < 2; run.hidden = ks.length < 3;
  line.innerHTML = ICONS.line; line.append(rates ? 'Beside others' : `In ${y[k]}`); years.innerHTML = v.two ? ICONS.two : ICONS.years; years.append(rates ? 'Before and after' : pair ? `${y[ks[0]!]} and ${y[ks[1]!]}` : `Since ${y[from]}`);
  line.setAttribute('aria-pressed', String(v.mode === 'line')); years.setAttribute('aria-pressed', String(v.mode === 'years'));
  const seat = ks.indexOf(k); slide.max = String(ks.length - 1); slide.value = String(seat); slide.style.setProperty('--p', `${(100 * seat) / (ks.length - 1 || 1)}%`); slide.setAttribute('aria-valuetext', y[k]!); shown.textContent = y[k]!;
  list.querySelector('summary')!.textContent = `What is in it, and all ${num(line1.length)}`; if (list.open) all();
}
/** Whom to stand beside, and the box to type somebody in. They are made once for each number, so that nobody's typing is lost. */
let made = '';
function groupsOf() {
  const key = `${v.m.id} ${v.gs.map((g) => g.id).join()}`;
  if (key !== made) {
    made = key;
    const found = el('ul', { className: 'ex-found' }), box = el('input', { type: 'text', className: 'ex-type', autocomplete: 'off', placeholder: `or type a ${v.pool === 'schools' ? 'district' : v.pool === 'county' ? 'county' : v.pool === 'town' ? 'town' : 'city'}` }), sign = button('ex-pick ex-sign', '', () => { beside.classList.add('open'); box.focus(); });
    sign.innerHTML = ICONS.find; sign.setAttribute('aria-label', 'Type a name'); box.setAttribute('aria-label', 'Compare with one place');
    const shut = () => { box.value = ''; found.replaceChildren(); beside.classList.remove('open'); };
    box.oninput = () => {
      const q = box.value.trim().toLowerCase(), name = (i: number) => v.places[i]![1].toLowerCase(), some = Object.keys(v.rows.r).map(Number).filter((i) => i !== v.me), hits = q ? [...some.filter((i) => name(i).startsWith(q)), ...some.filter((i) => !name(i).startsWith(q) && name(i).includes(` ${q}`))].slice(0, 5) : [];
      found.replaceChildren(...hits.map((i) => { const b = button('', v.places[i]![1], () => { shut(); box.blur(); show({ pick: v.places[i]![0] }, 400); }); if (at(i, v.k) !== null) b.append(el('span', { textContent: says(v, at(i, v.k)!) })); return el('li', {}, b); }), ...(q && !hits.length ? [el('li', { textContent: 'None by that name has this number.' })] : []));
    };
    box.onkeydown = (e) => { if (e.key === 'Enter') found.querySelector('button')?.click(); if (e.key === 'Escape') { shut(); box.blur(); } };
    box.onblur = () => setTimeout(() => { if (!beside.contains(document.activeElement)) shut(); }, 150);
    beside.classList.remove('open');
    beside.replaceChildren(...v.gs.map((g) => Object.assign(button('ex-pick', g.name, () => void show({ g: g.id }, 700)), { value: g.id })), sign, box, found);
  }
  for (const b of beside.querySelectorAll<HTMLButtonElement>('.ex-pick:not(.ex-sign)')) b.setAttribute('aria-pressed', String(b.value === v.g.id));
}
function all() {
  everyone.replaceChildren(...inOrder(v).map(({ i, place }) => { const b = button(i === v.me ? 'mine' : '', '', () => { if (i !== v.me) { void show({ pick: v.places[i]![0] }, 300); stage.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); } }); b.append(el('span', { textContent: place ? num(place) : '' }), v.places[i]![1], el('b', { textContent: says(v, at(i, v.k)!) })); return el('li', {}, b); }));
}

/* ---------- from one view to the next ---------- */

const load = async <T>(path: string): Promise<T> => { const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json() as Promise<T>; };
/** Goes to a view. What isn't named stays as it is. When a file was on its way and somebody has asked for something else by then, the newer one counts. */
let asks_ = 0;
async function show(more: Want, ms: number, way: Way = {}, told = true) {
  const mine = ++asks_;
  if (told) halt();
  peek = undefined; tip.hidden = true;
  want = { ...want, ...more };
  let next = view(file, who, want, today, wide);
  if (!next) return;
  /* A plain count can have nobody else to stand beside than places of the whole country. */
  if (want.g === 'wide' || want.g === 'its-size-in-the-country' || (next.g.id === 'wide' && next.g.idx.length < 2)) {
    const asks = view(file, who, { ...want, g: 'state' }, today)!;
    if ((next.g.id !== 'wide' || next.g.idx.length < 2) && asks.gs.some((g) => g.id === 'wide')) { wide = await load<WideFile>(wideFile(asks, file)).catch(() => undefined); if (mine !== asks_) return; next = view(file, who, want, today, wide)!; }
  }
  v = next; want = { m: v.m.id, mode: want.mode, g: v.g.id, year: want.year, from: want.from, pick: v.pick >= 0 ? v.places[v.pick]![0] : '' };
  line1 = order(v); quiet = others(); mids = v.rows.y.map((_, k) => middle(v, k)); grid = ticks(v, phone() ? 3.6 : 5); alone = v.mode === 'line' || kept(v, 0) === null ? [] : v.rows.y.map((_, k) => kept(v, k)!);
  const first = v.two ? order(v, 0) : []; line0 = new Map(first.map((i, r) => [i, half(0, r, first.length)]));
  go(ms, way); write();
  if (told) { spoken = true; history.replaceState(history.state, '', `#${address(v)}`); root.dispatchEvent(new CustomEvent('view', { bubbles: true, detail: { room: v.m.room } })); }
}
/** Has somebody asked for a view? Until then its address isn't in the bar, and the street stays as it is. */
let spoken = false, timer: ReturnType<typeof setTimeout> | undefined;
function halt() { clearTimeout(timer); timer = undefined; play.innerHTML = ICONS.play; play.setAttribute('aria-label', 'Play the years'); }
line.onclick = () => { if (v.mode === 'line') return; const newest = v.k === v.ks.at(-1); void show({ mode: 'line', year: newest ? undefined : v.rows.y[v.k] }, 1300, { wave: 0.35 }); };
years.onclick = () => { if (v.mode === 'years') return; void show({ mode: 'years', year: undefined }, 1500, { wave: 0.25 }); };
slide.oninput = () => { halt(); void show({ year: v.rows.y[v.ks[Number(slide.value)]!] }, 260); };
play.onclick = () => {
  if (timer) return void show({}, 0);
  let n = v.ks.indexOf(v.k); if (n >= v.ks.length - 1) n = -1;
  const ms = Math.max(240, Math.min(900, 7000 / v.ks.length)), next = () => { n++; void show({ year: v.rows.y[v.ks[n]!] }, ms, { even: true }, false); timer = setTimeout(n < v.ks.length - 1 ? next : () => { halt(); void show({}, 0); }, ms); };
  play.innerHTML = ICONS.stop; play.setAttribute('aria-label', 'Stop'); next();
};
send.onclick = () => { const { dataset } = send; dataset.share = `${location.pathname}#${address(v)}`; dataset.title = document.title; dataset.text = say.textContent!; };

/* ---------- a finger or a mouse on the picture ---------- */

function look(e: PointerEvent) {
  if (move) return;
  const box = stage.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
  let i = -1, k = v.k, near = Infinity;
  if (v.mode === 'line' || v.two) for (const j of line1) { let d = Math.abs(now.x[j]! - x); if (v.mode === 'years' && line0.has(j)) d = Math.min(d, Math.abs(line0.get(j)! - x)); if (d < near) { near = d; i = j; } }
  else { for (const j of v.ks) { const d = Math.abs(X(j) - x); if (d < near) { near = d; k = j; } } near = 30; for (const j of v.all) { const n = at(j, k), d = n === null || j === v.me ? Infinity : Math.abs(Y(n) - y); if (d < near) { near = d; i = j; } } }
  peek = { i, k, x }; tell(); draw();
}
function tell() {
  const { i, k, x } = peek!, row = (j: number, color: string) => { const key = el('u'); key.style.setProperty('--c', color); return el('div', {}, key, el('b', { textContent: says(v, at(j, k)!) }), v.places[j]![1]); };
  let px = 0, py = 0;
  if (v.mode === 'line') { if (i < 0) return; px = now.x[i]!; py = now.y[i]!; tip.replaceChildren(el('div', {}, el('b', { textContent: says(v, at(i, k)!) }), v.places[i]![1])); }
  else if (v.two) { if (i < 0) return; const left = line0.has(i) && Math.abs(line0.get(i)! - x) < Math.abs(now.x[i]! - x); px = left ? line0.get(i)! : now.x[i]!; py = left ? Y(at(i, 0)!) : now.y[i]!; tip.replaceChildren(el('div', { textContent: v.places[i]![1] }), el('div', {}, el('b', { textContent: `${at(i, 0) === null ? 'no number' : says(v, at(i, 0)!)}, then ${says(v, at(i, 1)!)}` }))); }
  else {
    px = X(k); tip.replaceChildren(el('div', { textContent: v.rows.y[k]! }), row(v.me, '#a87a00'));
    if (v.pick >= 0 && at(v.pick, k) !== null) tip.append(row(v.pick, DARK));
    if (i >= 0 && i !== v.pick) tip.append(row(i, DARK)); else if (alone.length && k >= v.from) { const key = el('u'); key.style.setProperty('--c', '#d3bd7e'); tip.append(el('div', {}, key, el('b', { textContent: v.m.f(alone[k]!) }), 'with inflation alone')); } else if (mids[k] !== null && v.g.idx.length > 8) { const key = el('u'); key.style.setProperty('--c', '#7d9786'); tip.append(el('div', {}, key, el('b', { textContent: says(v, mids[k]!) }), upper(v.usual))); }
  }
  tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight, over = v.mode === 'line' || v.two, left = over ? px - w / 2 : px + 14 + w > W ? px - w - 14 : px + 14;
  tip.style.transform = `translate(${Math.round(Math.min(Math.max(left, 0), W - w))}px, ${Math.round(over ? Math.max(-h * 0.4, py - h - 22) : 4)}px)`;
}
const away = () => { if (!peek) return; peek = undefined; tip.hidden = true; draw(); };
function choose() { const i = peek?.i ?? -1; if (i < 0) return away(); void show({ pick: i === v.me ? '' : v.places[i]![0] }, 220); }
let down = false;
stage.onpointerdown = (e) => { halt(); down = true; look(e); };
stage.onpointermove = (e) => { if (e.pointerType === 'mouse' || down) look(e); };
stage.onpointerup = () => { down = false; choose(); };
/* A finger that goes up or down moves the page, and then this isn't about a light. */
stage.onpointercancel = stage.onpointerleave = () => { down = false; away(); };
stage.onkeydown = (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (e.key === 'Enter' && peek) return choose();
  if (!d || move) return;
  e.preventDefault();
  if (v.mode === 'line' || v.two) { const n = line1.indexOf(peek?.i ?? v.me), i = line1[Math.min(line1.length - 1, Math.max(0, n + d))]!; peek = { i, k: v.k, x: now.x[i]! }; } else { const n = v.ks.indexOf(peek?.k ?? v.k), k = v.ks[Math.min(v.ks.length - 1, Math.max(0, n + d))]!; peek = { i: -1, k, x: X(k) }; }
  tell(); draw();
};
list.ontoggle = () => { if (list.open) all(); };

/* ---------- it begins ---------- */

/** From so many years on, the first view goes from the line to its years by itself, once somebody sees it. */
const LONG = 8;
/** Opens a view from outside: an address, a tile, or a building of the street. */
export function open(more: Want, ms = 800) { return show({ year: undefined, from: undefined, ...more }, ms, { fresh: true }); }
/** The number that a building opens. */
export const inRoom = (name: string, sign?: string): string | undefined => behind(tiles.map((t) => measures.get(t.dataset.m!)!), name, sign)?.id;
export async function start(first?: Want) {
  file = await load<ExploreFile>(`/homes/explore/${state}.json`);
  room.replaceChildren(el('div', { className: 'wrap' }, beside), el('div', { className: 'ex-wide' }, stage, foot), el('div', { className: 'wrap ex-when' }, two, run), el('div', { className: 'wrap ex-end' }, el('p', { className: 'send-this' }, send)));
  list.append(everyone);
  await document.fonts.ready; halt(); size();
  await show(first ?? { m: tiles.find((t) => t.hasAttribute('aria-current'))?.dataset.m }, 0, {}, !!first);
  root.classList.add('on');
  /* A number that an address opened can stand far along the row. */
  const row = root.querySelector<HTMLElement>('.ex-rows')!, tile = tiles.find((t) => t.hasAttribute('aria-current'));
  if (tile) row.scrollLeft = tile.offsetLeft - (row.clientWidth - tile.offsetWidth) / 2;
  for (const t of tiles) t.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const m = t.dataset.m!; void open({ m, pick: measures.get(m)!.room === 'schools' === (v.pool === 'schools') ? want.pick : '' }); t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: still ? 'auto' : 'smooth' }); });
  /* The picture is drawn for the room it has. A wide window's is taller in a taller one. While a building without numbers is open, the explorer is hidden and has none:
     it can even come at that moment, and then it is drawn once somebody opens another building. */
  let sharp = devicePixelRatio;
  const fit = () => { const { width, height } = stage.getBoundingClientRect(); if (!height || (width === W && height === H && sharp === devicePixelRatio)) return; sharp = devicePixelRatio; size(); now.pool = ''; now.seen = false; void show({}, 0, {}, false); };
  new ResizeObserver(fit).observe(stage); addEventListener('resize', fit);
  if (first || still || v.ks.length < LONG) return;
  const seen = new IntersectionObserver((all) => { if (!all.some((x) => x.isIntersecting)) return; seen.disconnect(); setTimeout(() => { if (!spoken && !timer) void show({ mode: 'years' as Mode }, 1700, { wave: 0.3 }, false); }, 1200); }, { threshold: 0.5 });
  seen.observe(stage);
}
export { wanted };
