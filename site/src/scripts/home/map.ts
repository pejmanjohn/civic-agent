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

/** Outlines the reader's own state. */
export function outline(state: string) {
  const p = shape(state), mine = ground.querySelector('.rim2')!;
  if (!p) return;
  mine.setAttribute('d', p.getAttribute('d')!);
  tags.querySelector('.yours')?.remove();
  const { x, y, width, height } = p.getBBox(), name = Object.assign(document.createElement('span'), { className: 'yours', textContent: 'Your state' });
  name.style.cssText = percent(x + width / 2, y + height + 5);
  tags.append(name);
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

const touch = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** Tries the other side when a name touches one that is there. If both sides are taken, the older name steps back. */
function settle(name: HTMLElement) {
  const hits = () => { const mine = name.getBoundingClientRect(), wide = document.documentElement.clientWidth; return mine.left < 4 || mine.right > wide - 4 ? undefined : [...tags.querySelectorAll<HTMLElement>('.spot, .live')].filter((t) => t !== name && t.offsetWidth && touch(mine, t.getBoundingClientRect())); };
  const first = hits();
  if (first && !first.length) return;
  name.classList.toggle('flip');
  const second = hits();
  if (second && !second.length) return;
  if (first && !(second && second.length < first.length)) name.classList.toggle('flip');
  for (const t of hits() ?? []) t.hidden = true;
}

const RECORD: Record<string, string> = { officials: 'people in office', laws: 'votes and laws', payments: 'who gets paid', lawsuits: 'courts and claims' };
/** Places being added right now, at most four. The place leads, and nobody's name is on the map. */
export function adding(now: Now[]) {
  const seen = new Set<string>(), cones = JSON.parse(box.dataset.cones!) as Record<string, Cone>, SAME: Record<string, string> = { vi: 'pr', mp: 'gu' };
  const onMap = (n: Now) => { const st = n.place.split('/')[0]; return n.lat === null || n.lon === null || st === 'tribes' ? undefined : cone(cones[SAME[st] ?? st] ?? cones[''])(n.lon, n.lat); };
  for (const n of now) {
    const at = seen.size < 4 && !seen.has(n.place) && onMap(n);
    if (!at) continue;
    seen.add(n.place);
    const dot = Object.assign(document.createElement('i'), { className: 'beat' }), name = Object.assign(document.createElement('span'), { className: at[0] > view.x + view.width * 0.5 ? 'live flip' : 'live', textContent: n.name.split(',')[0] });
    name.append(Object.assign(document.createElement('small'), { textContent: RECORD[n.record] ?? n.record }));
    dot.style.cssText = name.style.cssText = percent(...at);
    tags.append(dot, name);
    settle(name);
  }
  if (seen.size) document.querySelector<HTMLElement>('#key-now')!.hidden = false;
}
