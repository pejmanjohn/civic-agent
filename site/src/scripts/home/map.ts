/* The map on the home page. A name and one line when you point at a state. A press goes in, on the spot: the state fills
   the map, and its name, a box and its largest places stand beside it. The address follows (/#ca, then /#ca/kern-county),
   and Back goes back out. Without this file the map is still a picture with a link on every state. */
import { between, css, fit, onto as after, see, undo, type Camera } from '../../country/camera.ts';
import { roomAt, townsOf } from '../../country/closeup.ts';
import { closeup, fly as run, moved, shapes, type Around, type Closeup } from '../closeup.ts';
import { leave } from '../screen.ts';
import { townBox } from '../town-box.ts';

const box = document.querySelector<HTMLElement>('#usmap')!, board = box.querySelector<HTMLElement>('.board')!, stage = box.querySelector<HTMLElement>('.stage')!, ground = box.querySelector<HTMLElement>('.flatmap')!, tags = box.querySelector<HTMLElement>('.spots')!, tip = box.querySelector<HTMLElement>('.maptip')!, svg = box.querySelector('svg')!, land = svg.querySelector('g')!, view = { x: -60, y: 6, width: 1025, height: 604 };
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
const shape = (state: string) => document.querySelector<SVGPathElement>(`#m-${CSS.escape(state)}`), of = (state: string) => shape(state)!.parentElement as unknown as SVGAElement, link = (e: Event) => (e.target as Element).closest?.('.flatmap a') as SVGAElement | null;
const percent = (x: number, y: number) => `left:${(((x - view.x) / view.width) * 100).toFixed(2)}%;top:${(((y - view.y) / view.height) * 100).toFixed(2)}%`;
const states = [...land.querySelectorAll<SVGAElement>('a')], idOf = (a: SVGAElement) => a.getAttribute('href')!.slice(1);

function show(a: SVGAElement) {
  const p = a.querySelector('path')!.getBoundingClientRect(), b = stage.getBoundingClientRect();
  tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: a.dataset.name }), a.dataset.says ?? '');
  tip.hidden = false;
  const half = tip.offsetWidth / 2, above = p.y - b.y, room = document.documentElement.clientWidth - b.x;
  tip.style.left = `${Math.min(room - half - 8, Math.max(half, p.x + p.width / 2 - b.x))}px`;
  tip.style.top = `${above < 70 ? p.bottom - b.y + tip.offsetHeight + 20 : above}px`;
}

/* ---------- which state somebody means ---------- */

/** The states within reach of a point, the nearest first. Delaware is nine pixels wide on a laptop. */
function around(x: number, y: number, reach: number): SVGAElement[] {
  const found = new Set<SVGAElement>();
  for (let far = 0; far <= reach; far += 4) for (let i = 0; i < (far ? 12 : 1); i++) {
    const a = document.elementFromPoint(x + far * Math.cos((i * Math.PI) / 6), y + far * Math.sin((i * Math.PI) / 6))?.closest('.flatmap a');
    if (a) found.add(a as SVGAElement);
  }
  return [...found];
}
/* Under a thumb the Northeast is one spot, and so are the islands. There the first press brings the corner closer, and
   every state in it has its name beside it. So does a press right beside one: the middle of Maryland is as close to Virginia. */
const CORNERS: Record<string, { name: string; of: string[] }> = {
  northeast: { name: 'the Northeast', of: ['nh', 'vt', 'ma', 'ri', 'ct', 'nj', 'de', 'md', 'dc'] }, caribbean: { name: 'the Caribbean', of: ['pr', 'vi'] }, pacific: { name: 'the Pacific', of: ['gu', 'mp', 'as'] },
};
const cornerOf = (state: string) => Object.keys(CORNERS).find((c) => CORNERS[c].of.includes(state));
/** Where the thumb went down, when nothing tells a thumb from a mouse at the time of the click. */
let thumb = false;
svg.addEventListener('pointerdown', (e) => { thumb = e.pointerType !== 'mouse'; });
let said: SVGAElement | null = null;
const hush = () => { said = null; tip.hidden = true; };
svg.addEventListener('pointermove', (e) => {
  if (!moved() || e.pointerType !== 'mouse') return;
  const a = box.classList.contains('moving') ? null : link(e);
  if (a === said) return;
  hush();
  if (a) { said = a; show(a); shapes(idOf(a)).catch(() => {}); }
});
addEventListener('scroll', () => { if (!at) hush(); }, { passive: true });
svg.addEventListener('pointerleave', hush);
svg.addEventListener('focusin', (e) => { const a = link(e); if (a?.matches(':focus-visible')) show(a); });
svg.addEventListener('focusout', hush);
stage.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey || (box.classList.contains('moving') && !CORNERS[at])) return;
  const hit = link(e), all = e.detail ? around(e.clientX, e.clientY, thumb ? 22 : 12) : [], a = hit ?? all[0];
  if (!a) return;
  e.preventDefault();
  /* The reader's own state has an outline and its name, so a press on it needs no second look. */
  const close = thumb && !at && idOf(a) !== own ? [idOf(a), ...around(e.clientX, e.clientY, 8).map(idOf)].map(cornerOf).find(Boolean) : undefined;
  if (close) step(close); else open(idOf(a));
});
/** A state with towns opens on the map. The District of Columbia and Guam have none to choose from, and open their page. */
function open(state: string) { if ('alone' in of(state).dataset) leave(`/${state}`); else step(state); }

/* One stop for the keyboard, and the arrows go from state to state. */
const lies = JSON.parse(box.dataset.lies!) as Record<string, number[]>;
const turned = (state: string): Camera => lies[state].slice(0, 4) as unknown as Camera, middle = (state: string) => { const [, , , , l, t, r, b] = lies[state]; return see(turned(state), [(l + r) / 2, (t + b) / 2]); };
function roam(a: SVGAElement) { for (const s of states) s.setAttribute('tabindex', s === a ? '0' : '-1'); }
roam(states[0]);
svg.addEventListener('keydown', (e) => {
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key], a = link(e);
  if (!way || !a) return;
  e.preventDefault();
  const [x, y] = middle(idOf(a)), next = states.filter((s) => s !== a).map((s) => { const [u, v] = middle(idOf(s)), on = (u - x) * way[0] + (v - y) * way[1], off = Math.abs((u - x) * way[1]) + Math.abs((v - y) * way[0]); return { s, on, far: on + off * 2 }; }).filter((n) => n.on > 2).sort((p, q) => p.far - q.far)[0]?.s;
  if (next) { roam(next); next.focus({ preventScroll: true }); }
});

/* ---------- going in and out ---------- */

const inside = box.querySelector<HTMLElement>('.inside')!, title = inside.querySelector<HTMLElement>('.name1')!, worth = inside.querySelector<HTMLAnchorElement>('.worth a')!, how = inside.querySelector<HTMLElement>('.how1')!, rows = inside.querySelector<HTMLElement>('.rows1')!, more = inside.querySelector<HTMLAnchorElement>('.more1 a')!, back = box.querySelector<HTMLButtonElement>('.back1')!, corner = box.querySelector<HTMLElement>('.corner')!, close = box.querySelector<SVGSVGElement>('.close1')!, name1 = document.title;
const phone = matchMedia('(max-width: 960px)'), find = townBox(inside.querySelector<HTMLInputElement>('#in-box')!);
/** What is open: nothing, a corner, a state, or a state and one of its counties. */
let at = '', cam: Camera = [1, 0, 0, 0], zoom: Closeup | undefined, turn = 0, was = 0;
const stateOf = (key: string) => (lies[key.slice(0, 2)] && (key.length === 2 || key[2] === '/') ? key.slice(0, 2) : '');

/** Lays the country on the stage. The camera is the country's own. */
function lay(c: Camera) { cam = c; land.style.transform = css(c); for (const i of ground.querySelectorAll('img')) i.style.transform = css(after([1, 0, view.x, view.y], c)); }
/** Where the country lies when nothing is open, seen from the stage as it is now. */
function rest(): Camera {
  const kept = box.className, s = stage.getBoundingClientRect();
  box.classList.remove('in', 'cornered');
  const r = box.getBoundingClientRect();
  box.className = kept;
  const k = r.width / view.width;
  return [k, 0, r.x - s.x - view.x * k, r.y - s.y - view.y * k];
}
/** Lets go of the page's own way of sizing the picture, with everything where it was. */
function loosen(more: string[] = []) {
  const r = box.getBoundingClientRect(), k = r.width / view.width, fresh = !box.classList.contains('moving');
  tip.hidden = true;
  svg.removeAttribute('viewBox');
  box.classList.add('moving', ...more);
  const s = stage.getBoundingClientRect();
  if (fresh) lay([k, 0, r.x - s.x - view.x * k, r.y - s.y - view.y * k]);
}
function settle() {
  zoom?.end(); zoom = undefined; close.querySelector('g')!.replaceChildren();
  box.classList.remove('moving', 'in', 'drawn', 'cornered');
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  land.style.transform = ''; for (const i of ground.querySelectorAll('img')) i.style.transform = '';
  for (const n of [inside, back, corner]) n.hidden = true;
  arrange();
}

const mouse = matchMedia('(hover: hover)');
function panel(state: string) {
  const a = of(state), look = zoom?.look(), county = look?.county, closer = !!county, name = !closer ? a.dataset.name! : look!.around ? `Around ${look!.of ?? county.name}` : county.name, about = county ?? { name, page: '' };
  /* A heading from the moment it has words. An empty one says nothing to anybody. */
  title.textContent = name; title.setAttribute('role', 'heading'); title.setAttribute('aria-level', '2');
  worth.parentElement!.hidden = closer || !a.dataset.says;
  if (a.dataset.says) { worth.textContent = a.dataset.says; worth.href = a.dataset.link!; }
  find.set(state, a.dataset.name!);
  how.textContent = closer ? 'Press your town.' : mouse.matches ? 'Each dot is a town. Point at one to see its name.' : 'Each dot is a town. Press near yours to look closer.';
  rows.replaceChildren(...(look?.towns ?? []).slice(0, closer ? 8 : 6).map((t) => { const li = document.createElement('li'); li.append(Object.assign(document.createElement('a'), { href: `/${t.id}`, textContent: t.name })); return li; }));
  more.parentElement!.hidden = about.page === undefined;
  more.href = `/${state}${about.page && `/${about.page}`}`; more.textContent = `More about ${about.name}`;
  back.textContent = look?.deep ? name : closer ? a.dataset.name! : 'United States';
  back.hidden = inside.hidden = false;
  document.title = `${name} | civic.sh`;
}
async function goIn(state: string, key: string, ms: number, around?: Around) {
  const mine = ++turn, from = stateOf(at);
  if (from === state && zoom) {
    const done = (key ? zoom.to(key, around, ms) : undefined) ?? zoom.state(ms);
    panel(state); title.focus({ preventScroll: true });
    await done;
    return;
  }
  zoom?.end(); zoom = undefined;
  corner.hidden = true;
  if (!box.classList.contains('in')) was = scrollY;
  loosen(['in']);
  box.classList.remove('cornered', 'drawn');
  panel(state);
  const w = stage.clientWidth, h = stage.clientHeight, up = undo(turned(state)), start = after(turned(state), cam), end = fit(lies[state].slice(4), w, h, roomAt(w));
  if (phone.matches && board.getBoundingClientRect().bottom > innerHeight) board.scrollIntoView({ block: 'start', behavior: ms && !calm.matches ? 'smooth' : 'auto' });
  title.focus({ preventScroll: true });
  const loading = shapes(state).catch(() => undefined);
  const move = (e: number) => lay(after(up, between(start, end, e)));
  if (ms) await run(ms, move); else move(1);
  const c = await loading;
  if (mine !== turn || !c) return;
  close.setAttribute('aria-label', `Map of ${of(state).dataset.name}. Each dot is a city or town.`);
  const g = close.querySelector('g')!;
  g.replaceChildren();
  zoom = closeup(stage, state, c, { group: g, tags: box.querySelector('.tags')!, tip, quiet: () => phone.matches, moved: (k) => { cam = after(up, k); }, stepped: (key, a) => { if (key) push(`${state}/${key}`, a); panel(state); title.focus({ preventScroll: true }); } });
  await zoom.state(0);
  if (mine !== turn) return;
  box.classList.add('drawn');
  if (key) await zoom.to(key, around, ms);
  panel(state);
}
async function goCorner(key: string, ms: number) {
  const mine = ++turn, { of: some } = CORNERS[key];
  zoom?.end(); zoom = undefined;
  if (!box.classList.contains('in')) was = scrollY;
  loosen(['in', 'cornered']);
  for (const s of states) s.classList.toggle('near2', some.includes(idOf(s)));
  box.classList.remove('drawn');
  inside.hidden = true;
  back.textContent = 'United States'; back.hidden = false;
  const w = stage.clientWidth, h = stage.clientHeight, [re, im] = turned(some[Math.min(4, some.length - 1)]), size = Math.hypot(re, im), up: Camera = [re / size, -im / size, 0, 0];
  const pts = some.flatMap((s) => { const [, , , , l, t, r, b] = lies[s]; return [[l, t], [r, t], [l, b], [r, b]].map((p) => see(up, see(turned(s), p as [number, number]))); }), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const start = cam, end = after(up, fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], w, h, [40, 150, 14, 14]));
  if (phone.matches && board.getBoundingClientRect().bottom > innerHeight) board.scrollIntoView({ block: 'nearest', behavior: ms && !calm.matches ? 'smooth' : 'auto' });
  corner.hidden = true;
  if (ms) await run(ms, (e) => lay(between(start, end, e))); else lay(end);
  if (mine !== turn) return;
  const line = some.map((s) => ({ s, p: see(end, middle(s)) })).sort((a, b) => a.p[1] - b.p[1]), tall = 43, top = Math.max(4, (h - tall * line.length) / 2), side = w - 138;
  /* No two lines cross. Two that do change places, which makes both shorter, until none do. */
  const side1 = (p: readonly number[], q: readonly number[], r: readonly number[]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), end1 = (i: number) => [side, top + tall * (i + 0.5)];
  const cross = (i: number, j: number) => { const [a, b, c, d] = [line[i].p, end1(i), line[j].p, end1(j)]; return side1(a, b, c) !== side1(a, b, d) && side1(c, d, a) !== side1(c, d, b); };
  for (let again = true; again;) { again = false; for (let i = 0; i < line.length; i++) for (let j = i + 1; j < line.length; j++) if (cross(i, j)) { [line[i], line[j]] = [line[j], line[i]]; again = true; } }
  corner.innerHTML = `<svg aria-hidden="true">${line.map(({ s, p }, i) => `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${side}" y2="${(top + tall * (i + 0.5)).toFixed(1)}"/><circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3"/>`).join('')}</svg>`;
  for (const [i, { s }] of line.entries()) { const a = Object.assign(document.createElement('a'), { href: `/${s}`, textContent: of(s).dataset.name!.replace('District of Columbia', 'D.C.').replace('U.S. ', '').replace(' Mariana', '') }); a.style.cssText = `top:${top + tall * i}px;left:${side}px`; a.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); e.stopPropagation(); open(s); }); corner.append(a); }
  corner.hidden = false;
  corner.querySelector<HTMLElement>('a')!.focus({ preventScroll: true });
}
async function goOut(ms: number) {
  const mine = ++turn, from = stateOf(at);
  document.title = name1;
  if (!box.classList.contains('moving')) return;
  zoom?.end(); zoom = undefined;
  corner.hidden = true;
  lay(cam);
  box.classList.remove('drawn');
  const start = cam, end = rest();
  if (ms) await run(ms, (e) => lay(between(start, end, e)));
  if (mine !== turn) return;
  settle();
  if (phone.matches && ms) scrollTo({ top: was, behavior: 'auto' });
  if (from) { roam(of(from)); of(from).focus({ preventScroll: true }); tip.hidden = true; }
}
const FLIGHT = 520;
function render(key: string, ms = FLIGHT, around?: Around) {
  const state = stateOf(key), done = CORNERS[key] ? goCorner(key, ms) : state ? goIn(state, key.slice(3), ms, around) : goOut(ms);
  at = CORNERS[key] || state ? key : '';
  return done;
}
/* The address: /#ca. It stands behind a slash, because the box above may have put an answer's own address in the bar. */
const push = (key: string, around?: Around) => { history.pushState({ map: key, up: at, around }, '', `/#${key}`); at = key; };
function step(key: string) { const from = at; render(key); at = from; push(key); }
const upFrom = (key: string) => (key.includes('/') ? key.slice(0, 2) : '');
/** One step back out. It is the browser's own Back when that leads there. */
function out() { if (zoom?.out()) { panel(stateOf(at)); return; } const up = upFrom(at), s = history.state as { map?: string; up?: string } | null; if (s?.map === at && (s.up ?? '') === up) history.back(); else { render(up); history.replaceState(up ? { map: up } : null, '', up ? `/#${up}` : '/'); } }
back.addEventListener('click', (e) => { e.stopPropagation(); out(); });
box.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && at) { e.preventDefault(); out(); } });
const asked = () => decodeURIComponent(location.pathname === '/' ? location.hash.slice(1) : '');
addEventListener('popstate', (e) => { const key = asked(); if (key || at) render(key, FLIGHT, (e.state as { around?: Around } | null)?.around); });
if (stateOf(asked()) || CORNERS[asked()]) {
  render(asked(), 0, (history.state as { around?: Around } | null)?.around);
  /* Somebody opened a link into a state. The answer above still comes in and grows, so the map holds its place on a phone
     until they touch something. */
  const hold = new ResizeObserver(() => { if (phone.matches && at) board.scrollIntoView({ block: 'start', behavior: 'auto' }); }), free = () => hold.disconnect();
  hold.observe(document.body);
  for (const e of ['pointerdown', 'wheel', 'keydown', 'touchmove'] as const) addEventListener(e, free, { once: true, passive: true });
}

/** Moves the map to a state, then calls back. When somebody did something else by then, the map goes back as well. */
export function fly(state: string, then: () => boolean) {
  if (!shape(state) || calm.matches || at) { then(); return; }
  loosen();
  const start = after(turned(state), cam), end = fit(lies[state].slice(4), stage.clientWidth, stage.clientHeight, [20, 20, 20, 20]), up = undo(turned(state));
  run(700, (e) => lay(after(up, between(start, end, e)))).then(() => { if (!then()) settle(); });
}
/* A page kept by the browser comes back as it was before the flight. */
addEventListener('pageshow', (e) => { if (e.persisted && !at && box.classList.contains('moving')) settle(); });

/* ---------- the one name on the country ---------- */

/* The reader's own state, or the place the answer above is about. Nothing else is named until somebody touches the map. */
let own = '', spot: { id: string; name: string; x: number; y: number } | undefined, marks = 0;
const label = Object.assign(document.createElement('a'), { className: 'yours', hidden: true, tabIndex: -1 }), dot = Object.assign(document.createElement('i'), { className: 'here', hidden: true });
tags.append(dot, label);
/* It is what a thumb goes for. A state opens on the map, a place opens its page. */
label.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey) return; e.stopPropagation(); if (!spot) { e.preventDefault(); open(own); } });
function arrange() {
  const shaped = own && shape(own), b = box.getBoundingClientRect();
  if (!shaped || !b.width || box.classList.contains('moving')) return;
  const { x, y, width, height } = shaped.getBBox(), k = b.width / view.width, wide = document.documentElement.clientWidth, X = (v: number) => (v - view.x) * k, Y = (v: number) => (v - view.y) * k;
  label.textContent = spot?.name ?? of(own).dataset.name!; label.href = `/${spot?.id ?? own}`;
  label.hidden = false; dot.hidden = !spot;
  if (spot) dot.style.cssText = percent(spot.x, spot.y);
  /* Below, beside or above: the first side where it stays on the screen and off the words beside the map. */
  const words = [...document.querySelectorAll('.opening h1, .opening .find, .head > *')].map((e) => e.getBoundingClientRect()), w = label.offsetWidth, h = label.offsetHeight, [cx, cy] = spot ? [X(spot.x), Y(spot.y)] : [X(x + width / 2), Y(y + height / 2)], [dx, dy] = spot ? [12, 10] : [(width * k) / 2 + 6, (height * k) / 2 + 4];
  const sides = [[cx - w / 2, cy + dy], [cx + dx, cy - h / 2], [cx - w / 2, cy - dy - h], [cx - dx - w, cy - h / 2]], fits = ([l, t]: number[]) => l + b.x >= 4 && l + w + b.x <= wide - 4 && t >= -14 && t + h <= b.height + 6 && !words.some((o) => o.left < l + b.x + w && l + b.x < o.right && o.top < t + b.y + h && t + b.y < o.bottom);
  const [l, t] = sides.find(fits) ?? sides[0];
  label.style.cssText = `left:${((l / b.width) * 100).toFixed(2)}%;top:${((t / b.height) * 100).toFixed(2)}%`;
}
new ResizeObserver(arrange).observe(box);
document.fonts.ready.then(arrange);

/** Outlines a state and says its name. Without one, nothing is marked. */
export function outline(state = '') {
  const p = state && shape(state);
  hush();
  own = p ? state : ''; spot = undefined; marks++;
  ground.querySelector('.rim2')!.setAttribute('d', p ? p.getAttribute('d')! : '');
  label.hidden = dot.hidden = true;
  if (p) roam(of(state));
  arrange();
}
/** Whether a place lies on the map. The country itself and a tribal nation don't. */
export const onMap = (id: string) => !!shape(id.split('/')[0]);
/** Marks the place an answer is about, by its address: "tx/amarillo". A school district only gets its state. */
export async function mark(id: string) {
  const state = id.slice(0, 2);
  outline(state);
  const mine = marks, c = shape(state) && id.includes('/') ? await shapes(state).catch(() => undefined) : undefined;
  if (!c || mine !== marks) return;
  const town = townsOf(c, state).find((t) => t.id === id), county = c.counties.find(([, , , page]) => page === id.slice(3)), at = town ?? (county && { name: county[0], x: (county[2][0] + county[2][2]) / 2, y: (county[2][1] + county[2][3]) / 2 });
  if (!at) return;
  const [x, y] = see(turned(state), [at.x, at.y]);
  spot = { id, name: at.name, x, y };
  arrange();
}
