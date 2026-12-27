/* The home page: the box, the answer somebody asked for, and the reader's own state on the map. The state comes from /where,
   which reads what Cloudflare attached to the request. Nothing is kept, here or there. */
import { answerHtml, choices, nextHtml, type Answer } from '../../country/answer.ts';
import { calmHtml, inSpanish } from '../../country/help.ts';
import { HOLDS } from '../../country/holds.ts';
import { esc } from '../../country/words.ts';
import { answerAt, askbox, failed } from '../ask.ts';
import { onScreen } from '../here.ts';
import { onLeaving } from '../leaving.ts';
import { locate } from '../places.ts';
import { begin, leave, still } from '../screen.ts';
import { forgetHelp, lineStood, stood, withStood } from '../stood.ts';
import { fly, mark, outline } from './map.ts';

const sheet = document.querySelector<HTMLElement>('#sheet')!, nexts = document.querySelector<HTMLElement>('#nexts')!, input = document.querySelector<HTMLInputElement>('#your-place')!, box = input.closest<HTMLElement>('.combo')!, hint = box.querySelector<HTMLElement>('.hint span')!;
const phone = matchMedia('(max-width: 960px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), title = document.title;

/* ---------- the answer on the sheet ---------- */
const seen = new Set<string>();
let /** What stands on the sheet. An offer brings its answer along. */ shown: Answer | undefined, /** The place of the last answer that somebody asked for. */ about: { id: string; name: string } | undefined, /** Its address. */ last: string | undefined;
const opening = sheet.parentElement!, head = document.querySelector<HTMLElement>('#first')!, was0 = { sheet: sheet.innerHTML, head: head.textContent!, hint: hint.textContent! };
/** The heading makes room for what stands on the sheet, so a question back stands there, too. */
const asks = (q: string) => `<h2 class="ans-q asks">${esc(q)}</h2>`;
/** The numbers to call, from the moment somebody presses Enter. Every answer that has them has them right here, so nothing moves under a
    finger when it comes. */
function asked(typed: string) {
  const line = calmHtml(inSpanish(typed));
  /* The address before isn't what they mean any more. */
  sheet.querySelector('.ans-look')?.remove();
  if (opening.classList.contains('which') && !opening.classList.contains('several')) { sheet.className = 'sheet lamplit'; sheet.innerHTML = line + asks(head.textContent!); opening.classList.add('several'); }
  else if (!sheet.querySelector('.ans-calm, .ans-call, .ans-first')) sheet.insertAdjacentHTML('afterbegin', line);
  opening.classList.add('answered');
  if (phone.matches) scrollTo({ top: 0, behavior: 'instant' }); else if (!onScreen()) box.scrollIntoView({ block: 'start', behavior: 'instant' });
}
/** The page as it opened. */
function fresh() {
  forgetHelp();
  shown = helped = undefined;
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
  if (stood()) back({ kind: 'choose', question: 'Which town?', say: '', more: [] });
}
/** A question back, with everything that has to stand on the sheet. */
function back(a: Answer) {
  opening.classList.add('several', 'answered');
  sheet.className = 'sheet lamplit';
  sheet.innerHTML = `${lineStood() || calmHtml(a.es)}${asks(a.question)}${a.say && `<p class="or">${a.say.replace(/[&<>*]/g, '')}</p>`}${choices(a)}`;
  nexts.replaceChildren();
}
/** Their own question needs a place. The words aren't on the screen, because we never print what somebody typed. */
function where(a: Answer) {
  input.value = '';
  onlyWhere(a.question);
  back(a);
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
  shown = a;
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
/** What the way back holds: the address of an answer, or a reply that has none. */
type Past = { asked?: string; reply?: Answer };
/** A number to call never stays in the way back. Whoever takes the phone next, and it can be the one somebody is afraid of, must
    not find it there. */
const stays = (a: Answer) => (a.kind === 'unsure' || a.kind === 'answer') && !a.help && !a.first && !a.below && !a.stood;
function look() {
  const { top, bottom } = sheet.getBoundingClientRect();
  /* On a phone the heading has made room, so the name of the site stays above the answer. */
  if (phone.matches) scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  else if (top < 0 || bottom > innerHeight + 160) box.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  sheet.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
}
/** The number to call that is the whole screen. One that stood here before is in stood.ts. */
let helped: Answer | undefined;
/** An answer somebody asked for. Its address goes in the bar, so that it can be passed on and gone back from. */
function show(reply: Answer, keep = true, /** An offer brought it along, because its page has another year or there is none. */ brought = false) {
  const a = withStood(reply);
  helped = a.help ? a : undefined;
  input.value = '';
  hint.textContent = 'Ask something else';
  put(a);
  look();
  about = a.place ?? about;
  last = [a.link, a.near?.link].find((l) => l?.includes('/ask/')) ?? last;
  if (a.place) mark(a.place.id);
  if (a.place) fill(`${a.place.name}${a.place.id.includes('/') ? `, ${a.place.state}` : ''}`);
  if (a.link?.includes('/ask/') && !brought) { if (keep) history.pushState({ asked: a.link }, '', a.link); document.title = `${a.question} | civic.sh`; return; }
  document.title = title;
  /* Over the address of another answer it would be that answer's page. */
  if (keep && a.help && location.pathname !== '/') history.pushState(null, '', '/');
  /* What has no address of its own stays in this browser's way back, so that Back leads from an answer to what was offered. It
     holds our words only, and no number to call. */
  if (keep && stays(reply)) history.pushState({ reply }, '', '/');
}
async function open(link: string, keep = true) {
  /* The page of a place holds no answer to show here. */
  if (!link.includes('/ask/')) { leave(link); return; }
  const now = begin(), slow = setTimeout(() => { if (now()) sheet.classList.add('slow'); }, 200);
  /* A new turn can end the request that this link already had, so one that failed is asked again once. */
  const got = await answerAt(link).catch(() => (now() ? answerAt(link) : undefined)).then((a) => (a?.kind && a.question ? a : new Error('No answer')), (error: Error) => error);
  clearTimeout(slow);
  if (!now()) return;
  sheet.classList.remove('slow');
  if (!(got instanceof Error)) show(got, keep); else show({ ...failed(got), kind: 'unsure', offers: [{ question: 'Try again', link }] }, false);
}
/* A tap on a question asks it here. With a key held down it opens its own page, as any link does. */
for (const part of [sheet, nexts]) {
  part.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-ask], a[data-offer]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const whole = a.dataset.offer && shown?.offers?.[+a.dataset.offer]?.answer; if (whole) show(whole, true, true); else open(a.getAttribute('href')!); });
  for (const near of ['pointerover', 'touchstart'] as const) part.addEventListener(near, (e) => { const a = (e.target as Element).closest('a[data-ask]'); if (a) answerAt(a.getAttribute('href')!).catch(() => {}); }, { passive: true });
}
addEventListener('popstate', (e) => { forgetHelp(); const { asked: link, reply } = (e.state ?? {}) as Past; if (link) open(link, false); else if (reply && stays(reply)) show(reply, false, true); else if (!location.hash) fresh(); });

/* The browser keeps this page as it is when somebody leaves it. A number to call isn't on it any more by then. */
onLeaving(() => {
  forgetHelp();
  if (!shown || stays(shown) || !(shown.help || shown.first || shown.below || shown.stood || shown.look)) return;
  helped = undefined;
  if (shown.help || shown.look) fresh(); else put({ ...shown, first: undefined, below: undefined, stood: undefined });
});

/* ---------- the box ---------- */
const go = document.querySelector<HTMLButtonElement>('#go')!;
/* The place somebody asked about goes into the line for a town. What they typed never does. */
const line = document.querySelector('#prompt')!, was = line.textContent!;
function fill(name: string) { line.textContent = was.replace('my town', name || 'my town'); }
const idle = go.textContent!;
const asking = askbox(input, {
  asked,
  place: () => about, last: () => last, helped: () => helped, which, where,
  open: (link) => { open(link); }, show,
  /* The words stay in the box, and the button says what is going on. */
  busy: (on) => { sheet.classList.toggle('slow', on); go.textContent = on ? 'Looking' : idle; if (on) go.setAttribute('aria-busy', 'true'); else go.removeAttribute('aria-busy'); },
  go: (hit) => {
    fill(hit.label);
    /* The page is on its way while the map moves. */
    document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: hit.href! }));
    const now = still();
    if (phone.matches) leave(hit.href!); else fly(hit.href!.split(/[/#]/)[1], () => { const on = now(); if (on) leave(hit.href!); return on; });
  },
});
/* The button does what Enter does. */
go.addEventListener('mousedown', (e) => e.preventDefault());
go.addEventListener('click', () => { input.focus(); if (input.value.trim()) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });

/* A question that was asked on another page, and that has no page of its own to go to. */
if (location.hash === '#reply') try { const kept = sessionStorage.getItem('reply'); sessionStorage.removeItem('reply'); const reply = kept ? (JSON.parse(kept) as Answer) : undefined; history.replaceState(reply && stays(reply) ? { reply } : null, '', '/'); if (reply) show(reply, false); } catch { /* no storage, no reply */ }
/* Back from a place's own page, when the browser didn't keep this one. A click on the name of the site opens the page as it is for everybody, and
   there, too, the browser hands over the last reply. */
else { const { reply } = (history.state ?? {}) as Past, [how] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]; if (reply && how?.type === 'navigate') history.replaceState(null, '', '/'); else if (reply && stays(reply)) show(reply, false, true); }

/* Only a guess, so it comes too late when somebody has done anything, or something stands there already. */
const now = still();
locate().then((state) => { if (state && now() && !shown) outline(state); });
