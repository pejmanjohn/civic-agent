/* Plays a story at the reader's own pace. Tap the right side for the next slide and the left for the one before,
   or swipe, or use the arrows. Until this runs, the page is a column of slides to scroll. */
import { askOn, carry, place, type Asking } from './guess.ts';

const root = document.documentElement, body = document.body, $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), slides = [...stage.querySelectorAll<HTMLElement>('.slide')], ticks = [...document.querySelectorAll<HTMLElement>('.ticks i')];
const backs = [...document.querySelectorAll<HTMLButtonElement>('[data-go="-1"]')], nexts = [...document.querySelectorAll<HTMLButtonElement>('[data-go="1"]')];
const said = $('said'), end = $<HTMLAnchorElement>('end');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), { title = '', address = '', home = '/' } = body.dataset;
let at = -1;

/* ---------- the slide ---------- */
/** The guess on this slide, until it is made. */
let guess: Asking | null = null;
const answered = new Set<HTMLElement>();
const headline = (slide: HTMLElement) => (guess ? slide.dataset.question! : slide.dataset.head!);

/** When this slide's main block is the same money as one on the slide before, it starts from there. */
function follow(before: HTMLElement, slide: HTMLElement) {
  const ground = slide.querySelector('.ground')!, seen = guess ? '.ask ' : slide.querySelector('.shown') ? '.shown ' : '';
  ground.animate([{ fill: place(before.querySelector('.ground')!).fill }, { fill: place(ground).fill }], { duration: 500 });
  const from = [...before.querySelectorAll(`[data-key="${CSS.escape(slide.dataset.from ?? '')}"]`)].map(place), lands = [...slide.querySelectorAll<SVGRectElement>(`${seen}.lands`)];
  if (!from.length || !lands.length) return;
  const x = Math.min(...from.map((p) => p.x)), y = Math.min(...from.map((p) => p.y)), w = Math.max(...from.map((p) => p.x + p.w)) - x, h = (Math.max(...from.map((p) => p.y + p.h)) - y) / lands.length;
  lands.forEach((block, k) => carry(block, { x, y: y + k * h, w, h, fill: from[0].fill }));
}

function show(i: number) {
  if (i < 0 || i >= slides.length || i === at) return false;
  const slide = slides[i], before = i === at + 1 ? slides[at] : null, back = i < at, focused = document.activeElement;
  slides.forEach((s, k) => {
    s.classList.toggle('on', k === i); s.inert = k !== i;
  });
  at = i;
  ticks.forEach((t, k) => t.classList.toggle('past', k <= i));
  root.dataset.ground = slide.dataset.ground;
  backs.forEach((b) => { b.disabled = i === 0; }); nexts.forEach((b) => { b.disabled = i === slides.length - 1; });
  end.hidden = i !== slides.length - 1;
  /* A button that has nothing left to do hands the keyboard on. */
  if (focused instanceof HTMLButtonElement && focused.disabled) (i === 0 ? nexts : [end, ...backs]).find((b) => b.offsetParent)?.focus();
  history.replaceState(null, '', i ? `#${i + 1}` : location.pathname);
  guess?.leave(); guess = null;
  if (slide.dataset.ask && !answered.has(slide)) guess = askOn(slide, calm.matches, (words) => { answered.add(slide); guess = null; said.textContent = words; });
  if (before && !calm.matches) follow(before, slide);
  /* Going back is for another look, so the slide is simply there. */
  if (back) slide.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch { a.cancel(); } });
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
  if (!playing() || zoomed() || control(e) || !e.isPrimary || e.button) return;
  down = { x: e.clientX, y: e.clientY, when: e.timeStamp };
});
const lift = (e: PointerEvent, cancelled: boolean) => {
  if (!down) return;
  const { x, y, when } = down, dx = e.clientX - x, dy = e.clientY - y;
  down = null;
  if (cancelled || zoomed()) return;
  if (dy > 90 && dy > Math.abs(dx)) return leave();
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
const share = $<HTMLButtonElement>('share'), word = share.querySelector('span')!;
share.addEventListener('click', async () => {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) return await navigator.share({ title, url: address });
    await navigator.clipboard.writeText(address); word.textContent = 'Link copied'; said.textContent = 'Link copied';
  } catch (error) { if ((error as Error).name === 'AbortError') return; word.textContent = 'Not copied'; }
  setTimeout(() => { word.textContent = 'Share'; }, 1800);
});

/* ---------- start ---------- */
const asked = () => { const n = Number(location.hash.slice(1)); return Number.isInteger(n) && n >= 1 && n <= slides.length ? n - 1 : 0; };
/** A phone on its side has no room for a tall slide, so there it stays a column to scroll. */
const roomy = () => innerHeight >= 440;
function start() {
  const fits = roomy(), was = Math.max(0, at);
  if (fits === playing()) return;
  root.classList.toggle('playing', fits);
  if (fits) { at = -1; show(slides[was] && was ? was : asked()); } else { guess?.leave(); guess = null; slides.forEach((s) => { s.inert = false; }); at = was; slides[was].scrollIntoView(); }
}
addEventListener('resize', start);
addEventListener('hashchange', () => { if (playing()) show(asked()); });
/* Words are placed for the site's own type, so wait for it, but not for long. */
void Promise.race([document.fonts.ready, new Promise((done) => { setTimeout(done, 900); })]).then(start);
