/* The twelve records of a place. A missing one opens in place, under its own row. If somebody is already adding one,
   /live.json says so, and if it doesn't answer, the page stays as it is. */
import { calledAfter, onTheWay, type Coming, type Stage } from '../country/coming.ts';
import type { Live } from '../country/live.ts';
import { sendLink, tell } from './send-link.ts';

const all = [...document.querySelectorAll<HTMLButtonElement>('button.leaf')], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const panel = (b: HTMLButtonElement) => document.getElementById(b.getAttribute('aria-controls')!)!, isOpen = (b: HTMLButtonElement) => b.getAttribute('aria-expanded') === 'true';
/** The small arrow points at the record that was picked. */
function point(b: HTMLButtonElement) {
  const p = panel(b);
  if (innerWidth > 760) p.style.setProperty('--at', `${b.offsetLeft - p.offsetLeft + b.offsetWidth / 2}px`); else p.style.removeProperty('--at');
  return p;
}
function toggle(b: HTMLButtonElement) {
  for (const x of all) { const on = x === b && !isOpen(x); x.setAttribute('aria-expanded', String(on)); panel(x).hidden = !on; }
  const p = point(b);
  if (p.hidden) return;
  const wide = innerWidth > 760;
  if (p.getBoundingClientRect().bottom > innerHeight) (wide ? p : b).scrollIntoView({ block: wide ? 'end' : 'start', behavior: calm ? 'auto' : 'smooth' });
}
for (const b of all) b.addEventListener('click', () => toggle(b));
addEventListener('resize', () => all.filter(isOpen).forEach(point));
document.querySelectorAll<HTMLElement>('[data-open]').forEach((a) => a.addEventListener('click', (e) => {
  const b = all.find((x) => x.dataset.rec === a.dataset.open);
  if (!b) return;
  e.preventDefault();
  if (!isOpen(b)) toggle(b);
  b.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  b.focus({ preventScroll: true });
}));

/* A link is sent from where it is typed. Without a script, or when nobody answers, the form opens /send. */
for (const form of document.querySelectorAll<HTMLFormElement>('form.post')) form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const say = form.parentElement!.querySelector<HTMLElement>('[role="status"]')!, button = form.querySelector('button')!;
  button.disabled = true;
  say.textContent = 'Sending';
  const said = await sendLink(new FormData(form)).catch(() => undefined);
  button.disabled = false;
  if (!said) { form.submit(); return; }
  tell(say, said);
  if (said.ok) form.querySelector<HTMLInputElement>('[name="link"]')!.value = '';
});

/* An address such as /or/eugene#budget goes to that record: it opens when it is missing, and is pointed at when it is here. */
function arrive() {
  const id = location.hash.slice(1), b = all.find((x) => x.dataset.rec === id), on = document.querySelector<HTMLElement>(`a.leaf[data-rec="${CSS.escape(id)}"]`);
  if (b && !isOpen(b)) toggle(b);
  (b ?? on)?.scrollIntoView({ block: b ? 'start' : 'center' });
  on?.focus({ preventScroll: true });
}
if (/^#[a-z]+$/.test(location.hash) && !document.getElementById(location.hash.slice(1))) arrive();
addEventListener('hashchange', arrive);

const place = location.pathname.slice(1).replace(/\/$/, ''), leaves = [...document.querySelectorAll<HTMLElement>('.leaf')];
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]>, ...kids: (Node | string)[]) => { const node = Object.assign(document.createElement(tag), props); node.append(...kids); return node; };
const leafOf = (record: string) => leaves.find((x) => x.dataset.rec === record), DONE: Stage[] = ['in', 'here'], TOLD = 3;

/** The first thing on the page: which record is on its way, since when, and what comes next. Its square blinks until it is in. */
function top(coming: Coming[]) {
  const squares = make('span', { className: 'm', ariaHidden: 'true' }, ...leaves.map((x) => { const c = coming.find((n) => n.record === x.dataset.rec); return make('i', { className: c && !DONE.includes(c.stage) ? 'blink' : c || x.classList.contains('on') ? 'on' : '' }); }));
  const more = coming.length - TOLD;
  document.querySelector('main h1')?.before(make('div', { className: 'night coming', role: 'status' }, squares, make('div', {}, ...coming.slice(0, TOLD).map((c) => make('p', {}, make('b', {}, c.title), ` ${c.says}`)), ...(more > 0 ? [make('p', {}, `${more} more ${more === 1 ? 'is' : 'are'} on the way.`)] : []))));
  /* The page has one row of squares, and it can't count what it doesn't show. */
  document.querySelectorAll('.acts .marks').forEach((m) => { m.querySelector('.m')?.remove(); if (coming.some((c) => DONE.includes(c.stage))) m.querySelector('b')?.remove(); });
}
/** The dot on the small map. It is on when the record is in, and not before. */
function pin(name: string, coming: Coming[]) {
  const mine = [...document.querySelectorAll<HTMLElement>('.pin.off')].find((x) => x.querySelector('b')?.textContent === name), done = coming.some((c) => DONE.includes(c.stage));
  if (!mine) return;
  mine.classList.replace('off', done ? 'on' : 'soon');
  mine.lastChild!.textContent = done ? 'On' : 'On its way';
}
/** The page offers one record to begin with. When somebody has it, it offers the next one nobody has. */
function start(busy: string[]) {
  const box = document.querySelector<HTMLElement>('.start'), free = box?.dataset.order!.split(' ').find((r) => !busy.includes(r)), line = free && document.getElementById(`line-${free}`);
  if (!box || !line || box.dataset.order!.startsWith(`${free} `)) return;
  box.querySelectorAll('[data-its]').forEach((x) => (x.textContent = `its ${calledAfter(free)}`));
  box.querySelector('pre')!.textContent = line.textContent;
  box.querySelector<HTMLInputElement>('[name="record"]')!.value = free;
  box.querySelector('[name="link"]')!.setAttribute('aria-label', `Address of the page with its ${calledAfter(free)}`);
}
if (leaves.length && place && !place.startsWith('_')) fetch('/live.json').then((r) => (r.ok ? (r.json() as Promise<Live>) : undefined)).then((live) => {
  const name = document.querySelector('.trail [aria-current="page"]')?.textContent?.trim() ?? 'This place';
  const coming = onTheWay(live ?? {}, place, name, leaves.filter((x) => x.classList.contains('on')).map((x) => x.dataset.rec!));
  if (coming.length) { top(coming); pin(name, coming); start(coming.map((c) => c.record)); }
  for (const c of coming) {
    const b = all.find((x) => x === leafOf(c.record));
    if (!b) continue;
    b.classList.add('busy');
    b.querySelector('.st')!.replaceChildren(make('span', { textContent: c.short }));
    /* What opens then is where it stands and what else is missing, not how to do the same work twice. */
    const p = panel(b), other = make('button', { type: 'button', className: 'btn lamp', textContent: 'Light another one' });
    p.classList.add('taken');
    p.querySelector('.qa .q')!.textContent = c.title;
    p.querySelector('.qa .a')!.textContent = c.says;
    p.querySelector('.lead')!.replaceWith(make('p', { className: 'lead', textContent: `Want to help ${name} in the meantime?` }), other);
    other.addEventListener('click', () => { const free = all.filter((x) => !x.classList.contains('busy')), to = free.find((x) => x.querySelector('.st u')) ?? free[0]; if (to) { toggle(to); to.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); to.focus({ preventScroll: true }); } });
  }
  /* The name of who added a record, when its page was built before the name was known. */
  for (const n of live?.new ?? []) {
    const small = n.place === place && n.by ? document.querySelector(`a.leaf[href="/${CSS.escape(n.id).replaceAll('\\/', '/')}"] small`) : undefined;
    if (small && !small.textContent!.includes('Added by')) small.append(` Added by ${n.by}.`);
  }
}).catch(() => {});
