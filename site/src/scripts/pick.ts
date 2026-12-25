/* The twelve records of a place. A missing one opens in place, under its own row. If somebody is already adding one,
   /live.json says so, and if it doesn't answer, the page stays as it is. */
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

const place = location.pathname.slice(1).replace(/\/$/, ''), ago = (since: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(since)) / 6e4)); return m < 60 ? `${m} ${m === 1 ? 'minute' : 'minutes'} ago` : m < 2880 ? `${Math.round(m / 60)} ${Math.round(m / 60) === 1 ? 'hour' : 'hours'} ago` : `${Math.round(m / 1440)} days ago`; };
const NEXT: Record<string, (since: string) => string> = { held: (t) => `It started ${ago(t)}.`, sent: () => 'A machine is looking for its numbers on the page.', checked: () => 'A second agent reads it next.', ready: () => 'It comes on soon.' };
const STEP: Record<string, (who: string, since: string) => string> = { held: (w, t) => `${w} is adding it, ${ago(t)}`, sent: (w, t) => `${w} sent it in ${ago(t)}`, checked: () => 'Waiting for a reader', ready: () => 'Coming on soon' };
if (all.length && place && !place.startsWith('_')) fetch('/live.json').then((r) => (r.ok ? (r.json() as Promise<Live>) : undefined)).then((live) => {
  const name = document.querySelector('.trail [aria-current="page"]')?.textContent?.trim() ?? 'this place';
  for (const n of live?.now ?? []) {
    const b = n.place === place && STEP[n.step] ? all.find((x) => x.dataset.rec === n.record) : undefined;
    if (!b) continue;
    const who = n.by ? `@${n.by}` : 'Someone';
    b.classList.add('busy');
    b.querySelector('.st')!.replaceChildren(Object.assign(document.createElement('span'), { textContent: STEP[n.step](who, n.since) }));
    /* What opens then is who has it and what else is missing, not how to do the same work twice. */
    const p = panel(b), says = NEXT[n.step], other = Object.assign(document.createElement('button'), { type: 'button', className: 'btn lamp', textContent: 'Light another one' }), ask = Object.assign(document.createElement('p'), { className: 'lead', textContent: `Want to help ${name} in the meantime?` });
    p.classList.add('taken');
    p.querySelector('.qa .q')!.textContent = `${who === 'Someone' ? 'Someone’s' : `${who}’s`} agent ${n.step === 'held' ? 'is adding' : 'has sent in'} this.`;
    p.querySelector('.qa .a')!.textContent = says(n.since);
    p.querySelector('.lead')!.replaceWith(ask, other);
    other.addEventListener('click', () => { const free = all.filter((x) => !x.classList.contains('busy')), to = free.find((x) => x.querySelector('.st u')) ?? free[0]; if (to) { toggle(to); to.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); to.focus({ preventScroll: true }); } });
  }
  /* The name of who added a record, when its page was built before the name was known. */
  for (const n of live?.new ?? []) {
    const small = n.place === place && n.by ? document.querySelector(`a.leaf[href="/${CSS.escape(n.id).replaceAll('\\/', '/')}"] small`) : undefined;
    if (small && !small.textContent!.includes('Added by')) small.append(` Added by ${n.by}.`);
  }
}).catch(() => {});
