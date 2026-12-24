/* Plays a story. Tap the right side for the next slide and the left for the one before. Hold to stop and
   clear the screen. Arrow keys, space and Escape work too. The slides are drawn at build time. */
import { askOn } from './guess.ts';

const root = document.documentElement, body = document.body, $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = $('stage'), slides = [...stage.querySelectorAll<HTMLElement>('.slide')], ticks = [...stage.querySelectorAll<HTMLElement>('.ticks i')];
const back = $<HTMLButtonElement>('back'), next = $<HTMLButtonElement>('next'), pause = $<HTMLButtonElement>('pause'), sheet = $<HTMLDialogElement>('send'), said = $('said');
const calm = matchMedia('(prefers-reduced-motion: reduce)'), { name: slug = '', title = '', address = '', home = '/' } = body.dataset;
let at = -1;
/** The guess on this slide, until it is made. */
let guess: { reveal: () => void } | null = null;
const answered = new Set<HTMLElement>();

/* ---------- time ---------- */
/** Everything that is holding the story still. It moves on when nothing is. */
type Why = 'button' | 'finger' | 'away' | 'sheet' | 'guess';
const holding = new Set<Why>();
function hold(why: Why, on: boolean) {
  if (on) holding.add(why); else holding.delete(why);
  root.classList.toggle('waiting', holding.size > 0);
  root.classList.toggle('still', ['finger', 'away', 'sheet'].some((w) => holding.has(w as Why)));
  root.classList.toggle('halted', holding.has('button'));
  root.classList.toggle('held', holding.has('finger'));
  pause.setAttribute('aria-label', holding.has('button') ? 'Play' : 'Pause');
}

/** Runs a number from where it was to where it is, keeping its own signs and decimals. */
function count(el: SVGTextElement) {
  const last = el.dataset.last ??= el.textContent!, [, before, digits, after] = last.match(/^([^\d]*)([\d,.]+)(.*)$/) ?? [];
  if (!digits) return;
  const places = digits.split('.')[1]?.length ?? 0, to = Number(digits.replaceAll(',', '')), from = Number((el.dataset.from ?? '0').replace(/[^\d.]/g, '')) || 0;
  const wait = parseFloat(getComputedStyle(el.closest('.up')!).getPropertyValue('--at')) * 1000 + 100, long = from > to ? 1700 : 900, slide = at, start = performance.now() + wait;
  const show = (v: number) => { el.textContent = before + v.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places }) + after; };
  show(from);
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / long));
    if (at !== slide || t === 1) { el.textContent = last; return; }
    show(from + (to - from) * (1 - (1 - t) ** 3));
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- moving ---------- */
function show(i: number) {
  if (i < 0 || i >= slides.length || i === at) return;
  at = i;
  const slide = slides[i];
  slides.forEach((s, k) => {
    s.classList.toggle('on', k === i); s.classList.toggle('near', Math.abs(k - i) === 1);
    s.style.setProperty('--off', String(k - i)); s.inert = k !== i;
  });
  ticks.forEach((t, k) => { t.className = k < i ? 'past' : k === i ? 'now' : ''; t.style.setProperty('--stay', `${slide.dataset.seconds}s`); });
  root.dataset.ground = slide.dataset.ground;
  back.hidden = i === 0; next.hidden = i === slides.length - 1;
  history.replaceState(null, '', i ? `#${i + 1}` : location.pathname);
  guess = null; hold('guess', false);
  slides.forEach((s) => { if (s !== slide && s.classList.contains('asking')) { s.classList.remove('asking', 'touched'); s.querySelector('.asker')?.remove(); } });
  const numbers = () => { if (!calm.matches) slide.querySelectorAll<SVGTextElement>('.count').forEach(count); };
  if (!slide.dataset.ask || answered.has(slide)) return numbers();
  hold('guess', true);
  guess = askOn(slide, calm.matches, (words) => { answered.add(slide); guess = null; hold('guess', false); numbers(); said.textContent = words; });
}
const go = (by: number) => {
  /* Moving on from a guess shows its answer first. */
  if (by > 0 && guess) return guess.reveal();
  show(at + by);
  said.textContent = `Slide ${at + 1} of ${slides.length}. ${guess ? slides[at].dataset.question : slides[at].querySelector('p')!.textContent}`;
};
const leave = () => { if (document.referrer === location.origin + home && history.length > 1) history.back(); else location.href = home; };

/* A slide moves on by itself when its bar is full. The last one stays. */
stage.addEventListener('animationend', (e) => { if (e.animationName === 'tick' && at < slides.length - 1) show(at + 1); });

/* ---------- fingers, mouse and keys ---------- */
let down: { x: number; y: number; held: boolean; timer: number } | null = null;
const tool = (e: Event) => (e.target as Element).closest('a, button, input');
stage.addEventListener('pointerdown', (e) => {
  if (tool(e) || !e.isPrimary || e.button) return;
  down = { x: e.clientX, y: e.clientY, held: false, timer: window.setTimeout(() => { if (down) { down.held = true; hold('finger', true); } }, 220) };
});
const lift = (e: PointerEvent, cancelled: boolean) => {
  if (!down) return;
  const { x, y, held, timer } = down, dx = e.clientX - x, dy = e.clientY - y;
  down = null; clearTimeout(timer); hold('finger', false);
  if (cancelled) return;
  if (dy > 90 && dy > Math.abs(dx)) return leave();
  if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) return go(dx < 0 ? 1 : -1);
  if (held || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
  const box = stage.getBoundingClientRect();
  go(x < box.left + box.width * 0.3 ? -1 : 1);
};
addEventListener('pointerup', (e) => lift(e, false));
addEventListener('pointercancel', (e) => lift(e, true));
stage.addEventListener('contextmenu', (e) => e.preventDefault());
back.addEventListener('click', () => go(-1));
next.addEventListener('click', () => go(1));
pause.addEventListener('click', () => hold('button', !holding.has('button')));
$('close').addEventListener('click', (e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); leave(); } });
addEventListener('keydown', (e) => {
  if (sheet.open || e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof HTMLInputElement && e.key.startsWith('Arrow'))) return;
  if (e.key === 'ArrowRight') go(1);
  else if (e.key === 'ArrowLeft') go(-1);
  else if (e.key === 'Escape') leave();
  else if (e.key === ' ' && !tool(e)) { e.preventDefault(); hold('button', !holding.has('button')); }
});
document.addEventListener('visibilitychange', () => hold('away', document.hidden));

/* ---------- sharing ---------- */
const picture = () => `/stories/${slug}/${at + 1}.png`, fileName = () => `civic.sh ${slug} ${at + 1}.png`;
let file: Promise<File> | null = null;
const act = (what: string) => sheet.querySelector<HTMLElement>(`[data-do="${what}"]`)!;
const canSend = (() => { try { return navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }) ?? false; } catch { return false; } })();
const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
/* A phone's own share sheet can save and copy, so it gets one button for all of it. */
const phone = canSend && matchMedia('(pointer: coarse)').matches;
act('send').hidden = !phone; act('copy').hidden = phone || !canCopy; act('save').hidden = phone;
$('share').addEventListener('click', () => {
  hold('sheet', true);
  /* Fetched now, because a phone opens its share sheet only right after a tap. */
  file = fetch(picture()).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); }).then((b) => new File([b], fileName(), { type: 'image/png' }));
  file.catch(() => {});
  const save = act('save') as HTMLAnchorElement; save.href = picture(); save.download = fileName();
  sheet.showModal();
});
sheet.addEventListener('close', () => hold('sheet', false));
sheet.addEventListener('click', async (e) => {
  if (e.target === sheet) return sheet.close();
  const button = (e.target as Element).closest<HTMLElement>('[data-do]'), what = button?.dataset.do;
  if (!button || !what) return;
  if (what === 'done') return sheet.close();
  const words = button.dataset.words ??= button.textContent!, say = (t: string) => { button.textContent = t; setTimeout(() => { button.textContent = words; }, 1600); };
  try {
    if (what === 'send') await navigator.share({ files: [await file!], title, text: `${title} ${address}` });
    if (what === 'copy') { await navigator.clipboard.write([new ClipboardItem({ 'image/png': file! })]); say('Copied'); }
    if (what === 'link') { await navigator.clipboard.writeText(address); say('Copied'); }
  } catch (error) { if ((error as Error).name !== 'AbortError') say(what === 'send' ? 'That did not work. Take a screenshot.' : 'That did not work'); }
});

/* ---------- start ---------- */
$('top').hidden = false;
hold('away', document.hidden);
const asked = Number(location.hash.slice(1));
show(Number.isInteger(asked) && asked >= 1 && asked <= slides.length ? asked - 1 : 0);
addEventListener('hashchange', () => show(Number(location.hash.slice(1)) - 1));
