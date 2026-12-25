/* The map on the home page: a name when you point at a state, your own state outlined, and what is being added now.
   Without this file the map is still a picture with a link on every state. */
import { cone, type Cone } from '../../country/geo.ts';
import type { Now } from '../../country/live.ts';

const box = document.querySelector<HTMLElement>('#usmap')!, ground = box.querySelector<HTMLElement>('.flatmap')!, tags = box.querySelector<HTMLElement>('.spots')!, tip = box.querySelector<HTMLElement>('.maptip')!, svg = box.querySelector('svg')!, view = svg.viewBox.baseVal;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
const shape = (state: string) => document.querySelector<SVGPathElement>(`#m-${CSS.escape(state)}`), link = (e: Event) => (e.target as Element).closest?.('a') as SVGAElement | null;
const percent = (x: number, y: number) => `left:${(((x - view.x) / view.width) * 100).toFixed(2)}%;top:${(((y - view.y) / view.height) * 100).toFixed(2)}%`;

function show(a: SVGAElement) {
  const p = a.querySelector('path')!.getBoundingClientRect(), b = box.getBoundingClientRect();
  tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: a.dataset.name }), a.dataset.says!);
  tip.hidden = false;
  const half = tip.offsetWidth / 2, above = p.y - b.y, room = document.documentElement.clientWidth - b.x;
  tip.style.left = `${Math.min(room - half - 8, Math.max(half, p.x + p.width / 2 - b.x))}px`;
  tip.style.top = `${above < 70 ? p.bottom - b.y + tip.offsetHeight + 20 : above}px`;
}
svg.addEventListener('pointerover', (e) => { const a = link(e); if (a && e.pointerType !== 'touch') show(a); else tip.hidden = true; });
svg.addEventListener('pointerleave', () => { tip.hidden = true; });
svg.addEventListener('focusin', (e) => { const a = link(e); if (a) show(a); });
svg.addEventListener('focusout', () => { tip.hidden = true; });
/* Without a pointer that hovers, the first tap says the name and the second opens it. */
let last: SVGAElement | null = null;
svg.addEventListener('click', (e) => { const a = link(e); if (a && last !== a && matchMedia('(hover: none)').matches) { e.preventDefault(); last = a; show(a); } });

/* ---------- the names ---------- */

/* Every name on the map is placed here, one after another: the reader's own state, then what is being added, the newest
   first, then the names the page came with. A name takes the first side where it touches no other name, no point that
   isn't its own and no words beside the map. One that fits nowhere stays silent, and its point still shows. */
type Side = 'right' | 'left' | 'below' | 'above';
interface Label { node: HTMLElement; /** Where it can hang from, in the map's own units, best first. */ at: { x: number; y: number; side: Side }[]; name: string; /** Shown even over a point. */ sure?: boolean }
interface Edges { left: number; right: number; top: number; bottom: number }
const touch = (a: Edges, b: Edges) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const MOVE: Record<Side, (gap: number) => string> = { right: (g) => `translate(${g}px, -50%)`, left: (g) => `translate(calc(-100% - ${g}px), -50%)`, below: (g) => `translate(-50%, ${g}px)`, above: (g) => `translate(-50%, calc(-100% - ${g}px))` };
let own = '';
const coming: Label[] = [], points = [...ground.querySelectorAll<SVGCircleElement>('.upper circle:not(.halo)')].map((c) => ({ x: c.cx.baseVal.value, y: c.cy.baseVal.value }));
const yours = Object.assign(document.createElement('span'), { className: 'yours', textContent: 'Your state', hidden: true });
tags.append(yours);

function arrange() {
  const b = box.getBoundingClientRect(), wide = document.documentElement.clientWidth, phone = wide <= 760, gap = phone ? 8 : 12, most = phone ? 4 : 6, X = (x: number) => ((x - view.x) / view.width) * b.width, Y = (y: number) => ((y - view.y) / view.height) * b.height;
  if (!b.width) return;
  const words = [...document.querySelectorAll('.opening h1, .opening .sub1, .opening .find, .head > *')].map((w) => w.getBoundingClientRect()).map((w) => ({ left: w.left - b.left, right: w.right - b.left, top: w.top - b.top, bottom: w.bottom - b.top }));
  const taken: Edges[] = [], said = new Set<string>();
  const place = ({ node, at, name, sure }: Label) => {
    const w = node.offsetWidth, h = node.offsetHeight, spots = said.has(name) ? [] : at.map(({ x, y, side }) => {
      const px = X(x), py = Y(y), left = side === 'right' ? px + gap : side === 'left' ? px - gap - w : px - w / 2, top = side === 'below' ? py + gap : side === 'above' ? py - gap - h : py - h / 2, edges = { left: left - 3, right: left + w + 3, top: top - 1, bottom: top + h + 1 };
      const fits = edges.left + b.left >= 4 && edges.right + b.left <= wide - 4 && ![...taken, ...words].some((t) => touch(t, edges));
      return { x, y, side, edges, fits, clear: !points.some((p) => { const qx = X(p.x), qy = Y(p.y); return Math.hypot(p.x - x, p.y - y) > 0.5 && touch({ left: qx - 6, right: qx + 6, top: qy - 6, bottom: qy + 6 }, edges); }) };
    });
    const spot = spots.find((s) => s.fits && s.clear) ?? (sure ? spots.find((s) => s.fits) : undefined);
    node.classList.toggle('silent', !spot);
    if (!spot) return false;
    node.style.cssText = `${percent(spot.x, spot.y)};transform:${MOVE[spot.side](gap)}`;
    taken.push(spot.edges);
    said.add(name);
    return true;
  };
  const drawn = [...tags.querySelectorAll<HTMLElement>('.spot')].filter((s) => s.offsetWidth), home = drawn.find((s) => own && s.dataset.state === own);
  for (const s of tags.querySelectorAll<HTMLElement>('.spot')) { s.querySelector('small')?.remove(); s.dataset.at ??= [parseFloat(s.style.left), parseFloat(s.style.top), s.classList.contains('flip') ? 'left' : 'right'].join(' '); }
  /* A name the page came with stands on one of two sides of a place. Beside a state it has only the one. */
  const came = (s: HTMLElement): Label => { const [l, t, side] = s.dataset.at!.split(' '), x = view.x + (Number(l) / 100) * view.width, y = view.y + (Number(t) / 100) * view.height; return { node: s, name: s.firstChild!.textContent!, sure: s === home, at: [{ x, y, side: side as Side }, ...(s.dataset.state ? [] : [{ x, y, side: (side === 'left' ? 'right' : 'left') as Side }])] }; };
  yours.hidden = true;
  const shaped = own && shape(own);
  if (home) { home.append(Object.assign(document.createElement('small'), { textContent: 'Your state' })); place(came(home)); }
  if (shaped && (!home || home.classList.contains('silent'))) {
    const { x, y, width, height } = shaped.getBBox();
    yours.hidden = false;
    place({ node: yours, name: 'Your state', sure: true, at: [{ x: x + width / 2, y: y + height, side: 'below' }, { x: x + width, y: y + height / 2, side: 'right' }, { x: x + width / 2, y, side: 'above' }, { x, y: y + height / 2, side: 'left' }] });
  }
  let named = 0;
  for (const c of coming) if (named < most) named += Number(place(c)); else c.node.classList.add('silent');
  for (const s of drawn) if (s !== home) place(came(s));
}
new ResizeObserver(arrange).observe(box);
document.fonts.ready.then(arrange);

/** Outlines the reader's own state, and says that it is theirs. */
export function outline(state: string) {
  const p = shape(state);
  if (!p) return;
  own = state;
  ground.querySelector('.rim2')!.setAttribute('d', p.getAttribute('d')!);
  arrange();
}
/** Moves the map to a state, then calls back. */
export function fly(state: string, then: () => void) {
  const p = shape(state);
  if (!p || calm.matches) { then(); return; }
  const { x, y, width, height } = p.getBBox(), k = Math.min(5, view.width / (width * 1.9), view.height / (height * 1.9)), at = (v: number, from: number, all: number) => (50 - ((v - from) / all) * 100 * k).toFixed(2);
  outline(state);
  tip.hidden = true;
  box.classList.add('going');
  ground.style.transform = `translate(${at(x + width / 2, view.x, view.width)}%, ${at(y + height / 2, view.y, view.height)}%) scale(${k.toFixed(3)})`;
  setTimeout(then, 1000);
}
/* A page kept by the browser comes back as it was before the flight. */
addEventListener('pageshow', () => { box.classList.remove('going'); ground.style.transform = ''; });

/* After "adding". "Oregon, taxes" was read as a new tax. */
const RECORD: Record<string, string> = { officials: 'people in office', laws: 'votes and laws', taxes: 'tax records', lawsuits: 'courts and claims' };
/** Places being added right now. Each has a point that pulses, and the newest have their names, as far as there is room.
    The place leads, and nobody's name is on the map. */
export function adding(now: Now[]) {
  const seen = new Set<string>(), cones = JSON.parse(box.dataset.cones!) as Record<string, Cone>, SAME: Record<string, string> = { vi: 'pr', mp: 'gu' };
  const onMap = (n: Now) => { const st = n.place.split('/')[0]; return n.lat === null || n.lon === null || st === 'tribes' ? undefined : cone(cones[SAME[st] ?? st] ?? cones[''])(n.lon, n.lat); };
  for (const n of now.toSorted((a, b) => b.since.localeCompare(a.since))) {
    const at = seen.size < 60 && !seen.has(n.place) && onMap(n);
    if (!at) continue;
    seen.add(n.place);
    const [x, y] = at, dot = Object.assign(document.createElement('i'), { className: 'beat' }), text = n.name.split(',')[0], node = Object.assign(document.createElement('span'), { className: 'live', textContent: text }), sides: Side[] = x > view.x + view.width * 0.5 ? ['left', 'right', 'above', 'below'] : ['right', 'left', 'above', 'below'];
    node.append(Object.assign(document.createElement('small'), { textContent: `adding ${RECORD[n.record] ?? n.record}` }));
    dot.style.cssText = percent(x, y);
    tags.append(dot, node);
    coming.push({ node, name: text, at: sides.map((side) => ({ x, y, side })) });
    points.push({ x, y });
  }
  if (seen.size) document.querySelector<HTMLElement>('#key-now')!.hidden = false;
  arrange();
}
