/* The home page: the box, the answer somebody asked for, and the reader's own state on the map. The state comes from /where,
   which reads what Cloudflare attached to the request. Nothing is kept, here or there. */
import { answerHtml, choices, nextHtml, type Answer } from '../../country/answer.ts';
import { calmHtml } from '../../country/help.ts';
import { HOLDS } from '../../country/holds.ts';
import { answerAt, askbox } from '../ask.ts';
import { onLeaving } from '../leaving.ts';
import { locate } from '../places.ts';
import { fly, mark, onMap, outline } from './map.ts';

const sheet = document.querySelector<HTMLElement>('#sheet')!, nexts = document.querySelector<HTMLElement>('#nexts')!, input = document.querySelector<HTMLInputElement>('#your-place')!, box = input.closest<HTMLElement>('.combo')!, hint = box.querySelector<HTMLElement>('.hint span')!;
const phone = matchMedia('(max-width: 960px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), title = document.title;

/* ---------- the place on the map ---------- */
let home: string | undefined, marked = false;
/** Marks the place that the screen is about. When it is about none, the reader's own state has its outline again. */
function point(id = '') { marked = onMap(id); if (marked) mark(id); else outline(home); }
locate().then((state) => { home = state; if (!marked) point(); });

/* ---------- the answer on the sheet ---------- */
const seen = new Set<string>();
let turn = 0, /** What stands on the sheet. An offer brings its answer along. */ shown: Answer | undefined, /** The place of the last answer that somebody asked for. */ about: { id: string; name: string } | undefined, /** The box had guessed it from several of one name, and nobody has said since that it is right. */ guess = false, /** Its address. */ last: string | undefined;
const opening = sheet.parentElement!, head = document.querySelector<HTMLElement>('#first')!, was0 = { sheet: sheet.innerHTML, head: head.textContent!, hint: hint.textContent! };
/** "Which town?" is no answer, so the numbers to call stand above it, too. */
function calmly(a?: Answer) {
  opening.querySelector('.lede > .ans-calm')?.remove();
  if (a) head.insertAdjacentHTML('beforebegin', calmHtml(a.es));
}
/** The page as it opened. */
function begin() {
  turn++;
  shown = helped = undefined;
  calmly();
  asking.forget();
  opening.classList.remove('which', 'several', 'unlit', 'answered');
  sheet.className = 'sheet lamplit';
  sheet.innerHTML = was0.sheet; nexts.replaceChildren(); head.textContent = was0.head; hint.textContent = was0.hint; document.title = title;
  point();
}
/** Somebody chose a question, and all that is left to ask is the town. */
function which(subject: string, n: number, keep = true) {
  const h = HOLDS.find((x) => x.id === subject);
  if (!h) return;
  turn++;
  sheet.innerHTML = was0.sheet; nexts.replaceChildren();
  onlyWhere('Which town?', `${h.here ?? h.asks.replace('{}', '')} `);
  if (keep) stand({ which: subject, n });
}
/** Their own question needs a place. The words aren't on the screen, because we never print what somebody typed. */
function where(a: Answer, n: number, keep = true) {
  turn++;
  input.value = '';
  /* What was asked before is about another town. If they ask something else now, it is about one of these. */
  const [one] = a.choose ?? [], name = one?.name.split(', ')[0], same = !!name && a.choose!.every((c) => c.name.startsWith(name));
  about = same ? { id: one.id, name } : undefined; guess = same; last = undefined;
  onlyWhere(a.question);
  calmly(a);
  /* Under it stand the places to tap, or else what to type, with an example. */
  opening.classList.add('several');
  sheet.className = 'sheet lamplit';
  if (keep) stand({ which: a, n });
  sheet.innerHTML = `${a.say ? `<p class="or">${a.say.replace(/[&<>*]/g, '')}</p>` : ''}${choices(a)}`;
  nexts.replaceChildren();
}
function onlyWhere(asks: string, before = '') {
  calmly();
  point();
  opening.classList.remove('several', 'answered');
  opening.classList.add('which');
  head.replaceChildren(before, Object.assign(document.createElement('b'), { textContent: asks }));
  if (phone.matches) scrollTo({ top: 0, behavior: 'instant' });
}
/** "Which town?" is one step on the way back, however often it is asked again. */
const stand = (past: Past) => ((history.state as Past | null)?.which ? history.replaceState(past, '') : history.pushState(past, '', '/'));
/** Puts an answer on the sheet. The light comes on when it was dark before. */
function put(a: Answer) {
  shown = a;
  const lit = a.kind === 'answer', dark = !sheet.classList.contains('lamplit');
  calmly();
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
/** What the way back holds: the address of an answer, a reply that has none, or the question which town, with what waits for it in this
    page's memory. All of it is in our words. */
type Past = { asked?: string; /** Its town was guessed. */ guess?: boolean; reply?: Answer; which?: string | Answer; n?: number };
/** A number to call never stays in the way back. Whoever takes the phone next, and it can be the one somebody is afraid of, must
    not find it there. */
const stays = (a: Answer) => a.kind !== 'urgent' && a.kind !== 'choose' && !a.help && !a.rest && !a.first && !a.below;
/** Puts back what stood there. */
function restore({ asked: link, reply, guess: guessed, which: town, n = -1 }: Past) {
  if (reply && stays(reply)) { show(reply, false, true); guess = guessed ?? guess; }
  else if (link) open(link, false, !!guessed);
  else if (typeof town === 'string') { which(town, n, false); asking.resume(n, town); }
  else if (town) { where(town, n, false); asking.resume(n, town.choose?.[0]?.link.split('/ask/')[1]); }
  else return false;
  return true;
}
function look() {
  const { top, bottom } = sheet.getBoundingClientRect();
  /* On a phone the heading has made room, so the name of the site stays above the answer. */
  if (phone.matches) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  else if (top < 0 || bottom > innerHeight + 160) box.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  sheet.querySelector<HTMLElement>('.ans-q, .ans-alone')?.focus({ preventScroll: true });
}
/** A number to call stays on the screen until somebody clearly asks something else. */
let helped: Answer | undefined;
/** An answer somebody asked for. Its address goes in the bar, so that it can be passed on and gone back from. */
function show(a: Answer, keep = true, /** An offer brought it along, because it says something that its address doesn't, or has none. */ brought = false, /** It came by a tap on one of our questions, and not by a question of their own. */ offered = brought) {
  helped = a.help ? a : undefined;
  input.value = '';
  /* Under the numbers to call those words are the way on, so the box doesn't say them, too. */
  hint.textContent = a.rest ? was0.hint : 'Ask something else';
  turn++;
  put(a);
  look();
  /* A tap on one of our questions about a town that the box had guessed doesn't say that it is the right one. */
  guess = a.place ? !!a.guess || (offered && guess && about?.id === a.place.id) : guess;
  about = a.place ?? about;
  last = [a.link, a.near?.link].find((l) => l?.includes('/ask/')) ?? (a.place && !last?.startsWith(`${a.place.link}/ask/`) ? undefined : last);
  point(a.place?.id);
  if (a.place) fill(guess ? '' : `${a.place.name}${a.place.id.includes('/') ? `, ${a.place.state}` : ''}`);
  if (a.link?.includes('/ask/')) { if (keep) history.pushState({ asked: a.link, ...(guess && { guess }), ...(brought && { reply: a }) }, '', a.link); document.title = `${a.question} | civic.sh`; return; }
  document.title = title;
  /* Over the address of another answer it would be that answer's page. */
  if (keep && (a.help || a.rest) && location.pathname !== '/') history.pushState(null, '', '/');
  /* What has no address of its own stays in this browser's way back, so that Back leads from an answer to what was offered. It
     holds our words only. */
  if (keep && stays(a)) history.pushState({ reply: a }, '', '/');
}
async function open(link: string, keep = true, /** On the way back: whether its town was guessed then. */ guessed?: boolean) {
  const mine = ++turn;
  const slow = setTimeout(() => sheet.classList.add('slow'), 200);
  /* An address that isn't an answer's, such as /id/boise, gives something else, or nothing. Then its page opens, so no tap ends
     in nothing. */
  const a = await answerAt(link).catch(() => undefined);
  clearTimeout(slow); sheet.classList.remove('slow');
  if (mine !== turn) return;
  try { if (!a?.kind || !a.question) throw new Error('No answer'); show(a, keep, false, true); guess = guessed ?? guess; } catch { location.href = link; }
}
/* A tap on a question asks it here. With a key held down it opens its own page, as any link does. */
for (const part of [sheet, nexts]) {
  part.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-ask], a[data-offer]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const whole = a.dataset.offer && shown?.offers?.[+a.dataset.offer]?.answer; if (whole) show(whole, true, true); else open(a.getAttribute('href')!); });
  for (const near of ['pointerover', 'touchstart'] as const) part.addEventListener(near, (e) => { const a = (e.target as Element).closest('a[data-ask]'); if (a) answerAt(a.getAttribute('href')!).catch(() => {}); }, { passive: true });
}
addEventListener('popstate', (e) => { if (!restore((e.state ?? {}) as Past) && !location.hash) begin(); });

/* The browser keeps this page as it is when somebody leaves it. A number to call isn't on it any more by then. */
onLeaving(() => {
  if (!shown || stays(shown) || !(shown.help || shown.rest || shown.first || shown.below)) return;
  helped = undefined;
  if (shown.help || shown.rest) begin(); else put({ ...shown, first: undefined, below: undefined });
});

/* ---------- the box ---------- */
const go = document.querySelector<HTMLButtonElement>('#go')!;
/* The place somebody asked about goes into the line for a town. What they typed never does. */
const line = document.querySelector('#prompt')!, was = line.textContent!;
function fill(name: string) { line.textContent = was.replace('my town', name || 'my town'); }
const idle = go.textContent!;
const asking = askbox(input, {
  place: () => (guess ? undefined : about), maybe: () => (guess ? about?.id : undefined), last: () => last, helped: () => helped, which, where,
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
if (location.hash === '#reply') try { const kept = sessionStorage.getItem('reply'); sessionStorage.removeItem('reply'); const reply = kept ? (JSON.parse(kept) as Answer) : undefined; history.replaceState(reply && stays(reply) ? { reply } : null, '', '/'); if (reply) show(reply, false); } catch { /* no storage, no reply */ }
/* Back from a place's own page, when the browser didn't keep this one. */
else restore((history.state ?? {}) as Past);
