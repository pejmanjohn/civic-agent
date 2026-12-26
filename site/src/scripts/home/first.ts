/* The home page: the box, the answer somebody asked for, and the reader's own state on the map. The state comes from /where,
   which reads what Cloudflare attached to the request. Nothing is kept, here or there. */
import { answerHtml, choices, nextHtml, type Answer } from '../../country/answer.ts';
import { calmHtml, inSpanish } from '../../country/help.ts';
import { HOLDS } from '../../country/holds.ts';
import { esc } from '../../country/words.ts';
import { answerAt, askbox, failed, thread } from '../ask.ts';
import { onScreen } from '../here.ts';
import { onLeaving } from '../leaving.ts';
import { locate } from '../places.ts';
import { begin, leave, newName, still } from '../screen.ts';
import { fly, mark, onMap, outline } from './map.ts';

const sheet = document.querySelector<HTMLElement>('#sheet')!, nexts = document.querySelector<HTMLElement>('#nexts')!, input = document.querySelector<HTMLInputElement>('#your-place')!, box = input.closest<HTMLElement>('.combo')!, hint = box.querySelector<HTMLElement>('.hint span')!;
const phone = matchMedia('(max-width: 960px)'), calm = matchMedia('(prefers-reduced-motion: reduce)'), title = document.title;

/* ---------- the place on the map ---------- */
let home: string | undefined, marked = false;
/** Marks the place that the screen is about. When it is about none, the reader's own state has its outline again. */
function point(id = '') { marked = onMap(id); if (marked) mark(id); else outline(home); }
/* Only a guess, so it comes too late when somebody has done anything, or something stands there already. */
const now = still();
locate().then((state) => { home = state; if (now() && !marked && !shown) point(); });

/* ---------- the answer on the sheet ---------- */
const seen = new Set<string>();
let /** What stands on the sheet. An offer brings its answer along. */ shown: Answer | undefined;
const talk = thread();
/** Replies that have no address, as long as this page is there. The way back holds their number here, and ids of ours for the time after. */
const replies = new Map<string, Answer>(), held = (a: Answer) => { const n = newName(); replies.set(n, a); return n; };
const opening = sheet.parentElement!, head = document.querySelector<HTMLElement>('#first')!, was0 = { sheet: sheet.innerHTML, head: head.textContent!, hint: hint.textContent! };
/** On a phone the heading makes room for what stands on the sheet, so a question back stands there, too. */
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
  shown = helped = undefined;
  asking.forget();
  opening.classList.remove('which', 'several', 'unlit', 'answered');
  sheet.className = 'sheet lamplit';
  sheet.innerHTML = was0.sheet; nexts.replaceChildren(); head.textContent = was0.head; hint.textContent = was0.hint; document.title = title;
  point();
}
/** Somebody chose a question, and all that is left to ask is the town. */
function which(subject: string, n: string, keep = true) {
  const h = HOLDS.find((x) => x.id === subject);
  if (!h) return;
  sheet.innerHTML = was0.sheet; nexts.replaceChildren();
  onlyWhere('Which town?', `${h.here ?? h.asks.replace('{}', '')} `);
  if (keep) stand({ which: subject, w: n });
}
/** Their own question needs a place. The words aren't on the screen, because we never print what somebody typed. */
function where(a: Answer, n: string, keep = true) {
  input.value = '';
  talk.among(a);
  onlyWhere(a.question);
  /* Under it stand the places to tap, or else what to type, with an example. */
  opening.classList.add('several', 'answered');
  sheet.className = 'sheet lamplit';
  if (keep) stand({ which: a.choose?.[0]?.link.split('/')[a.choose[0].link.split('/').indexOf('ask') + 1] ?? '', w: n, n: held(a) });
  sheet.innerHTML = `${calmHtml(a.es)}${asks(a.question)}${a.say ? `<p class="or">${a.say.replace(/[&<>*]/g, '')}</p>` : ''}${choices(a)}`;
  nexts.replaceChildren();
}
function onlyWhere(asks: string, before = '') {
  point();
  opening.classList.remove('several', 'answered');
  opening.classList.add('which');
  head.replaceChildren(before, Object.assign(document.createElement('b'), { textContent: asks }));
  if (phone.matches) scrollTo({ top: 0, behavior: 'instant' });
}
/** "Which town?" is one step on the way back, however often it is asked again. */
const stand = (past: Past) => ((history.state as Past | null)?.which !== undefined ? history.replaceState(past, '') : history.pushState(past, '', '/'));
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
/** What the way back holds: the address of an answer, or those of the questions we offered, or the subject that a town is missing for. Nothing
    but ids of ours. A reply can repeat a year or a ZIP code that somebody typed, so it stays in this page's memory, and `n` and `w` are its
    number there and that of the words that wait. */
type Past = { asked?: string; /** Its town was guessed. */ guess?: boolean; offers?: string[]; which?: string; n?: string; w?: string };
/** A number to call never stays in the way back, and neither does an address somebody typed. Whoever takes the phone next, and it can be
    the one somebody is afraid of, must not find it there. */
const stays = (a: Answer) => !a.look && a.link !== '/address' && a.kind !== 'urgent' && a.kind !== 'choose' && !a.help && !a.rest && !a.first && !a.below;
/** Puts back what stood there. */
function restore({ asked: link, guess, offers, which: subject, n = '', w = '' }: Past) {
  const reply = replies.get(n);
  if (subject !== undefined) {
    if (reply) where(reply, w, false); else if (HOLDS.some((h) => h.id === subject)) which(subject, w, false); else return false;
    asking.resume(w, subject);
  } else if (reply && stays(reply)) { show(reply, false, true); talk.guess = !!guess; }
  else if (link) open(link, false, !!guess);
  else if (offers?.length) again(offers, !!guess);
  else return false;
  return true;
}
/** The questions we had offered, when only their addresses are left. */
async function again(links: string[], guess: boolean) {
  const now = begin(), all = (await Promise.all(links.slice(0, 4).map((l) => answerAt(l).catch(() => undefined)))).filter((a): a is Answer => !!a?.question);
  if (!now()) return;
  if (!all.length) { fresh(); return; }
  const { place } = all[0];
  show({ kind: 'unsure', question: place ? `About ${place.name}${place.id.includes('/') ? `, ${place.state}` : ''} we have:` : 'We have:', say: '', offers: all.map(({ question, link }) => ({ question, link: link! })), more: [], ...(place && { place }) }, false, true);
  talk.guess = guess;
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
function show(a: Answer, keep = true, /** An offer brought it along, because it says something that its address doesn't, or has none. */ brought = false, /** It came by a tap on one of our questions, and not by a question of their own. */ offered = brought, /** What was tapped. */ link = '') {
  helped = a.help ? a : undefined;
  input.value = '';
  /* Under the numbers to call those words are the way on, so the box doesn't say them, too. */
  hint.textContent = a.rest ? was0.hint : 'Ask something else';
  put(a);
  look();
  talk.heard(a, offered, link);
  point(a.place?.id);
  if (a.place) fill(talk.guess ? '' : `${a.place.name}${a.place.id.includes('/') ? `, ${a.place.state}` : ''}`);
  if (a.link?.includes('/ask/')) { if (keep) history.pushState({ asked: a.link, ...(talk.guess && { guess: true }), ...(brought && { n: held(a) }) } satisfies Past, '', a.link); document.title = `${a.question} | civic.sh`; return; }
  document.title = title;
  /* Over the address of another answer it would be that answer's page. */
  if (keep && (a.help || a.rest) && location.pathname !== '/') history.pushState(null, '', '/');
  /* Back leads from an answer to what was offered. A year stands in an address only when our own question names it. */
  if (keep && stays(a)) history.pushState({ n: held(a), offers: (a.offers ?? []).flatMap((o) => { const [plain, year] = /^\/.+?\/ask\/[a-z-]+(?:\/(\d{4}(?:-\d\d)?)$)?/.exec(o.link) ?? []; return !plain ? [] : year && !named(o) ? plain.slice(0, -year.length - 1) : plain; }), ...(talk.guess && { guess: true }) } satisfies Past, '', '/');
}
async function open(link: string, keep = true, /** On the way back: whether its town was guessed then. */ guessed?: boolean) {
  /* The page of a place holds no answer to show here. */
  if (!link.includes('/ask/')) { leave(link); return; }
  const now = begin(), slow = setTimeout(() => { if (now()) sheet.classList.add('slow'); }, 200);
  /* A new turn can end the request that this link already had, so one that failed is asked again once. */
  const got = await answerAt(link).catch(() => (now() ? answerAt(link) : undefined)).then((a) => (a?.kind && a.question ? a : new Error('No answer')), (error: Error) => error);
  clearTimeout(slow);
  if (!now()) return;
  sheet.classList.remove('slow');
  if (got instanceof Error) { show({ ...failed(got), kind: 'unsure', offers: [{ question: 'Try again', link }] }, false); return; }
  show(got, keep, false, true, link);
  if (guessed !== undefined) talk.guess = guessed;
}
/** An address with a year is asked for at the tap, and not before. */
const YEAR = /\/\d{4}(?:-\d\d)?$/;
/** Whether an offer says a year. It is the one that its number has: "in fall 2020" for the school year 2021. */
const named = ({ question }: { question: string }) => /\b(?:19|20)\d\d\b/.test(question);
/* A tap on a question asks it here. With a key held down it opens its own page, as any link does. */
for (const part of [sheet, nexts]) {
  part.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-ask], a[data-offer]'); if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); const whole = a.dataset.offer && shown?.offers?.[+a.dataset.offer]?.answer; if (whole) show(whole, true, true); else open(a.getAttribute('href')!); });
  for (const near of ['pointerover', 'touchstart'] as const) part.addEventListener(near, (e) => { const link = (e.target as Element).closest('a[data-ask]')?.getAttribute('href'); if (link && !YEAR.test(link)) answerAt(link).catch(() => {}); }, { passive: true });
}
addEventListener('popstate', (e) => { if (!restore((e.state ?? {}) as Past) && !location.hash) fresh(); });

/* The browser keeps this page as it is when somebody leaves it. A number to call isn't on it any more by then, no address, and no line that
   repeats a year or a ZIP code of theirs. */
onLeaving(() => {
  replies.clear();
  sheet.querySelectorAll('.ans-instead, .asks + .or').forEach((x) => x.remove());
  if (!shown || stays(shown) || !(shown.help || shown.rest || shown.first || shown.below || shown.look)) return;
  helped = undefined;
  if (shown.help || shown.rest || shown.look) fresh(); else put({ ...shown, first: undefined, below: undefined });
});

/* ---------- the box ---------- */
const go = document.querySelector<HTMLButtonElement>('#go')!;
/* The place somebody asked about goes into the line for a town. What they typed never does. */
const line = document.querySelector('#prompt')!, was = line.textContent!;
function fill(name: string) { line.textContent = was.replace('my town', name || 'my town'); }
const idle = go.textContent!;
const asking = askbox(input, {
  asked,
  place: talk.place, maybe: talk.maybe, last: talk.last, meant: talk.meant, helped: () => helped, which, where,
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

/* Back from a place's own page, when the browser didn't keep this one. */
restore((history.state ?? {}) as Past);
