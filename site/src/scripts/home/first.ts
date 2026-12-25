/* The home page: the box, the answer somebody asked for, and the reader's own state on the map. The state comes from /where,
   which reads what Cloudflare attached to the request. Nothing is kept, here or there. */
import { answerHtml, choices, nextHtml, type Answer } from '../../country/answer.ts';
import { HOLDS } from '../../country/holds.ts';
import { answerAt, askbox } from '../ask.ts';
import { locate } from '../places.ts';
import { fly, mark, outline } from './map.ts';

const sheet = document.querySelector<HTMLElement>('#sheet')!, nexts = document.querySelector<HTMLElement>('#nexts')!, input = document.querySelector<HTMLInputElement>('#your-place')!, box = input.closest<HTMLElement>('.combo')!, hint = box.querySelector<HTMLElement>('.hint span')!;
const phone = matchMedia('(max-width: 960px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), title = document.title;

/* ---------- the answer on the sheet ---------- */
const seen = new Set<string>();
let turn = 0, /** The place of the last answer that somebody asked for. */ about: { id: string; name: string } | undefined, /** Its address. */ last: string | undefined;
const opening = sheet.parentElement!, head = document.querySelector<HTMLElement>('#first')!, was0 = { sheet: sheet.innerHTML, head: head.textContent!, hint: hint.textContent! };
/** The page as it opened. */
function begin() {
  turn++;
  asking.forget();
  opening.classList.remove('which', 'several', 'unlit', 'answered');
  sheet.className = 'sheet lamplit';
  sheet.innerHTML = was0.sheet; nexts.replaceChildren(); head.textContent = was0.head; hint.textContent = was0.hint; document.title = title;
}
/** Somebody chose a question, and all that is left to ask is the town. */
function which(subject: string) {
  const h = HOLDS.find((x) => x.id === subject);
  if (!h) return;
  onlyWhere('Which town?', `${h.here ?? h.asks.replace('{}', '')} `);
}
/** Their own question needs a place. The words aren't on the screen, because we never print what somebody typed. */
function where(a: Answer) {
  turn++;
  input.value = '';
  onlyWhere(a.question);
  opening.classList.toggle('several', !!a.choose?.length);
  sheet.className = 'sheet lamplit';
  sheet.innerHTML = a.choose?.length ? `<p class="or">${a.say.replace(/[&<>*]/g, '')}</p>${choices(a)}` : '';
  nexts.replaceChildren();
}
function onlyWhere(asks: string, before = '') {
  opening.classList.remove('several', 'answered');
  opening.classList.add('which');
  head.replaceChildren(before, Object.assign(document.createElement('b'), { textContent: asks }));
  if (phone.matches) scrollTo({ top: 0, behavior: 'instant' });
  if (!(history.state as { which?: true } | null)?.which) history.pushState({ which: true }, '');
}
/** Puts an answer on the sheet. The light comes on when it was dark before. */
function put(a: Answer) {
  const lit = a.kind === 'answer', dark = !sheet.classList.contains('lamplit');
  sheet.className = `sheet ${lit ? 'lamplit' : 'night'}`;
  sheet.parentElement!.classList.toggle('unlit', a.kind === 'missing');
  opening.classList.remove('which', 'several');
  opening.classList.add('answered');
  head.textContent = was0.head;
  /* What no town has leads back to what we do know. */
  sheet.innerHTML = answerHtml(a) + (a.kind === 'missing' && !a.place ? was0.sheet : '');
  if (a.link) seen.add(a.link);
  nexts.innerHTML = nextHtml(a, seen);
  void sheet.offsetWidth;
  sheet.classList.add('came');
  if (lit && dark) sheet.classList.add('lights-on');
}
function look() {
  const { top, bottom } = sheet.getBoundingClientRect();
  /* On a phone the heading has made room, so the name of the site stays above the answer. */
  if (phone.matches) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  else if (top < 0 || bottom > innerHeight + 160) box.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  sheet.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
}
/** A number to call stays on the screen until somebody clearly asks something else. */
let helped: Answer | undefined;
/** An answer somebody asked for. Its address goes in the bar, so that it can be passed on and gone back from. */
function show(a: Answer, keep = true) {
  helped = a.help ? a : undefined;
  input.value = '';
  hint.textContent = 'Ask something else';
  turn++;
  put(a);
  look();
  about = a.place ?? about;
  last = [a.link, a.near?.link].find((l) => l?.includes('/ask/')) ?? last;
  if (a.place) mark(a.place.id);
  if (a.place) fill(`${a.place.name}${a.place.id.includes('/') ? `, ${a.place.state}` : ''}`);
  if (keep && a.link?.includes('/ask/')) { history.pushState({ asked: a.link }, '', a.link); document.title = `${a.question} | civic.sh`; }
}
async function open(link: string, keep = true) {
  const mine = ++turn;
  const slow = setTimeout(() => sheet.classList.add('slow'), 200);
  try { const a = await answerAt(link); if (mine === turn) show(a, keep); }
  catch { if (mine === turn) location.href = link; }
  finally { clearTimeout(slow); sheet.classList.remove('slow'); }
}
/* A tap on a question asks it here. With a key held down it opens its own page, as any link does. */
for (const part of [sheet, nexts]) {
  part.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-ask]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(a.getAttribute('href')!); });
  for (const near of ['pointerover', 'touchstart'] as const) part.addEventListener(near, (e) => { const a = (e.target as Element).closest('a[data-ask]'); if (a) answerAt(a.getAttribute('href')!).catch(() => {}); }, { passive: true });
}
addEventListener('popstate', (e) => { const link = (e.state as { asked?: string } | null)?.asked; if (link) open(link, false); else if (!location.hash) begin(); });

/* ---------- the box ---------- */
const go = document.querySelector<HTMLButtonElement>('#go')!;
/* The place somebody asked about goes into the line for a town. What they typed never does. */
const line = document.querySelector('#prompt')!, was = line.textContent!;
function fill(name: string) { line.textContent = was.replace('my town', name || 'my town'); }
const idle = go.textContent!;
const asking = askbox(input, {
  place: () => about, last: () => last, helped: () => helped, which, where,
  open: (link) => { open(link); }, show,
  /* The words stay in the box, and the button says what is going on. */
  busy: (on) => { sheet.classList.toggle('slow', on); go.textContent = on ? 'Looking' : idle; if (on) go.setAttribute('aria-busy', 'true'); else go.removeAttribute('aria-busy'); },
  go: (hit) => {
    fill(hit.label);
    /* The page is on its way while the map moves. */
    document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: hit.href! }));
    if (phone.matches) location.href = hit.href!; else fly(hit.href!.split(/[/#]/)[1], () => { location.href = hit.href!; });
  },
});
/* The button does what Enter does. */
go.addEventListener('mousedown', (e) => e.preventDefault());
go.addEventListener('click', () => { input.focus(); if (input.value.trim()) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });

/* A question that was asked on another page, and that has no page of its own to go to. */
if (location.hash === '#reply') try { const kept = sessionStorage.getItem('reply'); sessionStorage.removeItem('reply'); history.replaceState(null, '', '/'); if (kept) show(JSON.parse(kept) as Answer, false); } catch { /* no storage, no reply */ }

locate().then((state) => { if (state) outline(state); });
