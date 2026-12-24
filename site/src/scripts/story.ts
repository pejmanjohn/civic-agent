/* Plays a story at the reader's own pace. Tap the right side for the next slide and the left for the one before,
   or swipe, or use the arrows. Until this runs, the page is a column of slides to scroll. */
import { askOn, carry, place, type Asking, type Place } from './guess.ts';

const root = document.documentElement, body = document.body, $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), slides = [...stage.querySelectorAll<HTMLElement>('.slide')], ticks = [...document.querySelectorAll<HTMLElement>('.ticks i')];
const backs = [...document.querySelectorAll<HTMLButtonElement>('[data-go="-1"]')], nexts = [...document.querySelectorAll<HTMLButtonElement>('[data-go="1"]')];
const said = $('said'), end = $('end');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), { title = '', address = '', home = '/' } = body.dataset;
let at = -1;

/* ---------- the slide ---------- */
/** The guess on this slide, until it is made. */
let guess: Asking | null = null;
const answered = new Set<HTMLElement>();
/** Until then, taps are the tail of the one that made a guess. */
let settled = 0;
const seen = (el?: HTMLElement | null) => !!el && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0;
const headline = (slide: HTMLElement) => (guess ? slide.dataset.question! : slide.dataset.head!);

/* Two movements, and only two. A block that moves is the same money. A new color that rises over the old one means the
   story has turned. The slide that is leaving stays underneath until it is covered. */
const WIPE = 380;
const union = (all: Place[]): Place => { const x = Math.min(...all.map((p) => p.x)), y = Math.min(...all.map((p) => p.y)); return { x, y, w: Math.max(...all.map((p) => p.x + p.w)) - x, h: Math.max(...all.map((p) => p.y + p.h)) - y, fill: all[0].fill }; };
function follow(before: HTMLElement, slide: HTMLElement) {
  const ground = slide.querySelector('.ground')!, state = guess ? '.ask ' : slide.querySelector('.shown') ? '.shown ' : '', find = (what: string) => [...slide.querySelectorAll<SVGRectElement>(`${state}${what}`)];
  const turns = place(ground).fill !== place(before.querySelector('.ground')!).fill;
  before.classList.add('leaving'); setTimeout(() => before.classList.remove('leaving'), WIPE + 40);
  slide.style.setProperty('--wait', turns ? '.2s' : '.12s');
  slide.classList.add('arriving'); setTimeout(() => slide.classList.remove('arriving'), 700);
  if (turns) ground.animate([{ transform: 'translateY(4700px)' }, { transform: 'translateY(2100px)' }], { duration: WIPE, easing: 'cubic-bezier(.3, 0, .15, 1)' });
  else ground.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 130 });
  /* The line at zero is on both slides, so it travels, and what stands on it goes with it. */
  const zero = slide.querySelector<SVGRectElement>('.zero'), was = before.querySelector('.zero');
  if (zero && was) carry(zero, { ...place(was), fill: place(zero).fill }, 560);
  /* Squares arrive as one block and come apart. */
  const squares = guess && slide.querySelector<SVGGElement>('.ask .squares');
  if (squares) {
    squares.animate([{ transform: 'translateY(1400px)' }, { transform: 'none' }], { duration: WIPE + 60, easing: 'cubic-bezier(.3, 0, .15, 1)' });
    squares.querySelectorAll('rect').forEach((r) => { const p = place(r); carry(r, { ...p, x: p.x - 4, y: p.y - 4, w: p.w + 8, h: p.h + 8 }, 260, WIPE + 60); });
  }
  const from = [...before.querySelectorAll(`[data-key="${CSS.escape(slide.dataset.from ?? '')}"]`)].map(place), lands = find('.lands');
  if (!from.length || !lands.length) return turns;
  const start = union(from), last = lands.find((r) => r.classList.contains('last'));
  if (last) runOut(last, start);
  else if (lands.length > 1) comeApart(lands, start);
  else carry(lands[0], start, 620);
  return turns;
}

/** The last of the money: it settles on the line at zero, waits, and runs down through it. */
function runOut(block: SVGRectElement, from: Place) {
  const to = place(block), sx = from.w / to.w, sy = from.h / to.h, rest = 'translate(0px, 0px) scale(1, 1)';
  block.style.transformOrigin = '0 0';
  block.animate([
    { transform: `translate(${from.x - sx * to.x}px, ${from.y - sy * to.y}px) scale(${sx}, ${sy})`, opacity: 1, easing: 'cubic-bezier(.6, 0, .1, 1)' },
    { transform: rest, opacity: 1, offset: 0.45 }, { transform: rest, opacity: 1, offset: 0.78, easing: 'cubic-bezier(.5, 0, .9, .6)' },
    { transform: `translate(0px, ${to.y + to.h}px) scale(1, 0)`, opacity: 1 },
  ], { duration: 1120 });
}

/** One block that comes apart into the parts it is made of. */
function comeApart(parts: SVGRectElement[], from: Place) {
  const whole = parts.reduce((n, p) => n + place(p).h, 0);
  let done = 0;
  parts.forEach((part, k) => {
    const to = place(part), share = to.h / whole, h = from.h * share, sx = from.w / to.w, full = `scale(1, ${(to.h + 6) / to.h})`;
    const joined = `translate(0px, ${to.y - ((to.h + 6) / to.h) * to.y}px) ${full}`;
    part.style.animation = 'none'; part.style.transformOrigin = '0 0';
    part.animate([
      { transform: `translate(${from.x - sx * to.x}px, ${from.y + done - (h / to.h) * to.y}px) scale(${sx}, ${h / to.h})`, fill: from.fill, easing: 'cubic-bezier(.6, 0, .1, 1)' },
      { transform: joined, fill: from.fill, offset: 0.5 }, { transform: joined, fill: from.fill, offset: 0.55 + k * 0.08 },
      { transform: 'none', fill: to.fill, offset: Math.min(1, 0.75 + k * 0.08) }, { transform: 'none', fill: to.fill },
    ], { duration: 950 });
    done += h;
  });
}

function show(i: number) {
  if (i < 0 || i >= slides.length || i === at) return false;
  const slide = slides[i], before = i === at + 1 ? slides[at] : null, back = i < at, focused = document.activeElement;
  slides.forEach((s, k) => {
    s.classList.toggle('on', k === i); s.inert = k !== i;
  });
  at = i;
  ticks.forEach((t, k) => t.classList.toggle('past', k <= i));
  backs.forEach((b) => { b.disabled = i === 0; }); nexts.forEach((b) => { b.disabled = i === slides.length - 1; });
  end.hidden = i !== slides.length - 1;
  history.replaceState(null, '', i ? `#${i + 1}` : location.pathname);
  guess?.leave(); guess = null;
  if (slide.dataset.ask && !answered.has(slide)) guess = askOn(slide, calm.matches, (words) => { answered.add(slide); guess = null; settled = performance.now() + 450; said.textContent = words; });
  /* A tap meant for the slide before must not make a guess on this one. */
  if (guess) settled = performance.now() + 700;
  slides.forEach((s) => { s.style.removeProperty('--wait'); s.classList.remove('leaving', 'arriving'); });
  const turns = before && !calm.matches && follow(before, slide), paint = () => { root.dataset.ground = slides[at].dataset.ground; };
  if (turns) setTimeout(paint, WIPE - 80); else paint();
  /* Going back is for another look, so the slide is simply there. */
  if (back) slide.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch { a.cancel(); } });
  /* Whatever had the keyboard and is gone now hands it on. */
  if (focused instanceof HTMLElement && focused !== document.body && (!seen(focused) || focused.closest('[inert]'))) (i === slides.length - 1 ? [end.querySelector<HTMLElement>('a')!, ...backs] : back ? [...backs, ...nexts] : nexts).find(seen)?.focus();
  return true;
}
const go = (by: number) => {
  /* Moving on from a guess shows its answer first. */
  if (by > 0 && guess) return guess.reveal();
  if (show(at + by)) said.textContent = `Slide ${at + 1} of ${slides.length}. ${headline(slides[at])}`;
};
const leave = () => { if (document.referrer.split('#')[0] === location.origin + home && history.length > 1) history.back(); else location.href = home; };

/* ---------- fingers, mouse and keys ---------- */
let down: { x: number; y: number; when: number } | null = null;
const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.05, control = (e: Event) => (e.target as Element).closest('a, button, input');
const playing = () => root.classList.contains('playing');
addEventListener('pointerdown', (e) => {
  if (!playing() || zoomed() || control(e) || !e.isPrimary || e.button || performance.now() < settled) return;
  down = { x: e.clientX, y: e.clientY, when: e.timeStamp };
});
const lift = (e: PointerEvent, cancelled: boolean) => {
  if (!down) return;
  const { x, y, when } = down, dx = e.clientX - x, dy = e.clientY - y;
  down = null;
  if (cancelled || zoomed()) return;
  if (dy > 90 && dy > Math.abs(dx)) return guess ? undefined : leave();
  if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1);
  /* Someone holding a finger down is reading, not moving on. */
  if (Math.abs(dx) > 12 || Math.abs(dy) > 12 || e.timeStamp - when > 500) return;
  const box = stage.getBoundingClientRect();
  go(x < box.left + box.width * 0.3 ? -1 : 1);
};
addEventListener('pointerup', (e) => lift(e, false));
addEventListener('pointercancel', (e) => lift(e, true));
stage.addEventListener('contextmenu', (e) => e.preventDefault());
[...backs, ...nexts].forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.go))));
$('close').addEventListener('click', (e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); leave(); } });
addEventListener('keydown', (e) => {
  if (!playing() || e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow'))) return;
  if (e.key === 'ArrowRight' || (e.key === ' ' && !control(e))) { e.preventDefault(); go(1); } else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === 'Escape') leave();
});
/* Someone who has zoomed in is reading, so their finger moves the page and not the story. */
window.visualViewport?.addEventListener('resize', () => root.classList.toggle('zoomed', zoomed()));

/* ---------- sharing ---------- */
document.querySelectorAll<HTMLButtonElement>('[data-share]').forEach((button) => {
  const word = button.querySelector('span')!, was = word.textContent;
  button.addEventListener('click', async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title, url: address });
      await navigator.clipboard.writeText(address); word.textContent = said.textContent = 'Link copied';
    } catch (error) { if ((error as Error).name === 'AbortError') return; word.textContent = 'Not copied'; }
    setTimeout(() => { word.textContent = was; }, 1800);
  });
});

/* ---------- start ---------- */
const asked = () => { const n = Number(location.hash.slice(1)); return Number.isInteger(n) && n >= 1 && n <= slides.length ? n - 1 : 0; };
/** A phone on its side has no room for a tall slide, so there it is a column to scroll. */
const roomy = () => Math.min(innerWidth, ((innerHeight - 32) * 9) / 16) >= 270;
/** The slide in the middle of the screen, when they are a column. It is noted while someone scrolls, because by the time
    the screen says it has turned, everything has already moved. */
let reading = 0, wide = innerWidth;
addEventListener('scroll', () => {
  if (playing() || innerWidth !== wide) return;
  const mid = innerHeight / 2, far = slides.map((s) => { const r = s.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); });
  reading = far.indexOf(Math.min(...far));
}, { passive: true });
/** In a column, the questions nobody has answered yet keep their answers until they are asked for. */
let open: Asking[] = [], mode: 'play' | 'column' | null = null;
function start() {
  const next = roomy() ? 'play' : 'column', first = mode === null;
  if (next === mode) return;
  mode = next; wide = innerWidth;
  open.forEach((a) => a.leave()); open = [];
  if (next === 'play') {
    const i = first ? asked() : reading;
    root.classList.add('playing'); at = -1; show(i);
    return;
  }
  guess?.leave(); guess = null; root.classList.remove('playing'); end.hidden = false; said.textContent = '';
  reading = first ? asked() : at;
  slides.forEach((s) => { s.inert = false; s.classList.remove('on', 'leaving', 'arriving'); });
  open = slides.filter((s) => s.dataset.ask && !answered.has(s)).map((s) => askOn(s, true, (words) => { answered.add(s); said.textContent = words; }));
  slides[reading].scrollIntoView();
}
/* On a slow connection the column has been on the screen for a while. Don't ask what it has already told. */
const painted = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Infinity;
if (performance.now() - painted > 600) answered.add(slides[asked()]);
start();
addEventListener('resize', start);
addEventListener('hashchange', () => { if (playing()) show(asked()); });
