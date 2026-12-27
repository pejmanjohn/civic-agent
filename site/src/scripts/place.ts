/* The page of a place. The line to copy at its end changes when somebody picks another document, or when somebody's agent
   already has the first one. Without a script, or when /live.json doesn't answer, the page stays as it is. */
import { gave, onTheWay, RECORDS } from '../country/coming.ts';
import { todayIn, zoneOf } from '../country/council-words.ts';
import type { Live } from '../country/live.ts';
import { search } from '../country/words.ts';
import { townBox } from './town-box.ts';

const add = document.getElementById('add'), line = document.getElementById('line-first'), page = document.querySelector<HTMLAnchorElement>('[data-send-page]'), every = [...document.querySelectorAll<HTMLAnchorElement>('[data-rec]')];
/* The Worker sends the page of today (country/gate.ts). A tab that was left open, or comes back, can be older than its day. */
const today = todayIn(zoneOf(location.pathname.slice(1, 3)));
for (const e of document.querySelectorAll<HTMLElement>('[data-until]')) if (e.dataset.until! < today || Date.parse(e.dataset.begins ?? '') <= Date.now()) e.remove();

/** Does a word or a number stick out of its own box? */
const over = (all: Iterable<HTMLElement>) => [...all].some((e) => e.offsetParent && e.scrollWidth > Math.ceil(e.getBoundingClientRect().width));
/* A question in the header's box is about the place whose page it stands on. On a town's page it says so, where the name fits. */
const its = document.querySelector('.town1 h1 [data-name]')?.textContent?.trim(), stage = document.querySelector<HTMLElement>('.stage1');
function fit() {
  for (const words of its ? document.querySelectorAll<HTMLElement>('.mast .hint span') : []) {
    if (!words.offsetParent) continue;
    const room = words.closest('.combo')!.querySelector('input')!.getBoundingClientRect().right - 14;
    for (const says of [`Ask about ${its}`, 'Ask about this place', 'Ask a question', 'Ask', '']) { words.textContent = says; if (words.getBoundingClientRect().right <= room) break; }
  }
  /* Large letters: three buildings in a row, and then one. The line about the windows has a strip of one height between the houses and the doors, and must not grow over the doors. */
  stage?.classList.remove('rows1', 'ones1');
  const lit = stage?.querySelector<HTMLElement>('.lit1');
  for (const as of ['rows1', 'ones1']) if (stage && (over(stage.querySelectorAll<HTMLElement>('.door b, .door .num1, .door small')) || (lit && lit.scrollHeight > lit.clientHeight + 1))) stage.classList.add(as);
}
if (its) { fit(); void document.fonts.ready.then(fit); addEventListener('resize', fit); }

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Puts one document into the line, and lists the others. */
function offer(a: HTMLAnchorElement) {
  if (!line) return;
  line.textContent = a.dataset.line!;
  add!.querySelector<HTMLElement>('.soon-how')?.toggleAttribute('hidden', a !== every[0]);
  if (page) page.href = a.href;
  for (const x of every) x.closest('li')!.hidden = x === a;
}
for (const a of every) a.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  offer(a);
  add!.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
  [...add!.querySelectorAll<HTMLElement>('[data-copy], [data-send]')].find((x) => x.offsetParent)?.focus({ preventScroll: true });
});

/** Opens everything around an element, its building too, and brings it onto the screen. */
function show(e: Element) {
  const room = e.closest<HTMLElement>('[data-room]')?.dataset.room, door = room && document.querySelector<HTMLInputElement>(`.stage1 input[value="${room}"]`);
  if (door) door.checked = true;
  for (let shut = e.closest<HTMLDetailsElement>('details'); shut; shut = shut.parentElement!.closest('details')) shut.open = true;
  (e.getClientRects().length ? e : e.closest('details') ?? e).scrollIntoView({ block: 'start' });
}
/* An address such as /or/eugene#budget goes to that document: to its line when it isn't here. People have sent such addresses to each other, so each
   that ever worked still does. */
const CALLED: Record<string, string> = { ask: '.stage1', receipt: '.slip', 'who-spends': '.slip-spent' };
/** What follows the # of the address. Somebody can cut it off in the middle of a sign, and then it is read as it is. */
const hash = () => { const text = location.hash.slice(1); try { return decodeURIComponent(text); } catch { return text; } };
function arrive() {
  const id = hash(), a = every.find((x) => x.dataset.rec === id), at = id && (document.getElementById(id) ?? document.querySelector(CALLED[id] ?? 'never'));
  if (at) show(at);
  else if (a) { offer(a); show(line ?? a); }
}
arrive();
addEventListener('hashchange', arrive);

/* A press on a building opens its answer right under the street. Where that lies below the edge of the screen, the street goes to the top, so both are in sight. The building
   that is open already does the same. */
for (const door of document.querySelectorAll<HTMLInputElement>('.stage1 input[name=room]')) door.addEventListener('click', () => {
  const answer = [...document.querySelectorAll<HTMLElement>('.ex-top, .room1')].find((e) => e.offsetParent), top = Math.min(...[...stage!.querySelectorAll('.st-flag, .st-roof')].map((e) => e.getBoundingClientRect()).filter((r) => r.height).map((r) => r.top)) - 10;
  if (answer && (top < 0 || answer.getBoundingClientRect().top + Math.min(answer.offsetHeight, 320) > innerHeight)) scrollBy({ top, behavior: calm ? 'auto' : 'smooth' });
});

/* A part of the dollar over the street, for whoever touches it. */
for (const part of document.querySelectorAll<HTMLButtonElement>('.names3 button')) part.addEventListener('click', () => void import('./dollar.ts').then((d) => d.open(part)).catch(() => {}));
/* The lights over the street. */
const lights = document.querySelector<HTMLElement>('.sky2');
if (lights) {
  let who: Promise<(x: number, y: number) => void> | undefined;
  const say = ({ clientX: x, clientY: y }: MouseEvent) => (who ??= import('./sky.ts').then((s) => s.ready(lights))).then((tell) => tell(x, y)).catch(() => { who = undefined; });
  for (const svg of lights.querySelectorAll('.band2 svg')) { svg.addEventListener('click', (e) => void say(e as MouseEvent)); svg.addEventListener('pointermove', (e) => { if ((e as PointerEvent).pointerType === 'mouse') void say(e as PointerEvent); }); }
}

/* The explorer. Its numbers and its first sentence are in the page, and the picture comes when somebody is near it, opens a view by its address, or presses a
   building or a number. */
const numbers = document.querySelector<HTMLElement>('.ex');
if (numbers) {
  let loading: Promise<typeof import('./explore.ts')> | undefined;
  const draw = (hash = '') => (loading ??= import('./explore.ts').then(async (x) => { await x.start(x.wanted(hash)); return x; }).then((x) => { numbers.classList.remove('off'); return x; }, (error) => { loading = undefined; numbers.classList.add('off'); throw error; }));
  /* "#tax-bill/in-2024/ohio" is a view, and so is "#tax-bill" alone, unless something else on the page has that name. */
  const asked = () => { const [key = '', span] = hash().split('/'), other = document.getElementById(key); return numbers.querySelector(`[data-key="${CSS.escape(key)}"]`) !== null && (span !== undefined || !other || numbers.contains(other)); }, go = () => numbers.scrollIntoView({ block: 'start' });
  if (asked()) { go(); void draw(location.hash).then(go, () => {}); }
  addEventListener('hashchange', () => { if (asked()) void draw(location.hash).then((x) => { go(); return x.open(x.wanted(location.hash) ?? {}, 700); }, () => {}); });
  /* The room for the picture is what has to be near, because on a phone the numbers above it stand on the first screen, and most people go no further. Where only its upper
     edge is on the first screen it waits, too, until somebody moves the page. */
  const place = numbers.querySelector('.ex-room')!, near = new IntersectionObserver((all, me) => { if (all.some((x) => x.isIntersecting)) { me.disconnect(); draw().catch(() => {}); } }, { rootMargin: '100px' });
  if (place.getBoundingClientRect().top < innerHeight - 200) near.observe(place); else addEventListener('scroll', () => near.observe(place), { once: true, passive: true });
  /* The picture can come after somebody has pressed the next building already, and then that one stays open. */
  for (const door of document.querySelectorAll<HTMLInputElement>('.stage1 input[name=room]')) door.addEventListener('change', () => { numbers.classList.remove('all', 'live'); void draw().then(async (x) => { const m = door.checked && x.inRoom(door.value, door.dataset.ask); if (!m) return; await x.open({ m }); if (door.checked) numbers.classList.add('live'); }, () => {}); });
  /* A number opens its building, too. */
  numbers.addEventListener('view', (e) => { const door = document.querySelector<HTMLInputElement>(`.stage1 input[value="${(e as CustomEvent<{ room: string }>).detail.room}"]`); if (door) { door.checked = true; numbers.classList.remove('all'); numbers.classList.add('live'); } });
}
/* A second press, after somebody has closed it again, doesn't change the address. */
document.querySelector('[data-deeper]')?.addEventListener('click', () => setTimeout(arrive));

/* Charts take their size from the room they have, and a closed part has none. */
document.querySelector('.deep1 details')?.addEventListener('toggle', () => dispatchEvent(new Event('resize')));

const place = location.pathname.slice(1).replace(/\/$/, '');
const HOME = /^https?:\/\/[a-z0-9.-]+\/$/;
/* What people gave for this place, with no account. The newest stands above everything else, because whoever sent it comes back to see if it arrived. */
function arrived(live: Live | undefined, name: string) {
  const line = (says: string, website?: string) => {
    const p = Object.assign(document.createElement('p'), { className: 'gave1', textContent: says });
    p.setAttribute('role', 'status');
    if (website) p.append(' ', Object.assign(document.createElement('a'), { href: website, rel: 'nofollow', textContent: new URL(website).hostname.replace(/^www\./, '') }));
    return p;
  };
  const link = document.querySelector<HTMLAnchorElement>('[data-website]');
  /* Somebody else has that address now, and this page was written before. */
  if (link?.dataset.website && live?.website_lost) {
    Object.assign(link, { href: link.dataset.search, textContent: `Search the web for ${link.textContent}` });
    link.dataset.website = '';
  }
  /* Our own list is newer than the federal one, because people correct it. */
  const given = (live?.given ?? []).filter((g) => g.state !== 'shown' || (HOME.test(g.website ?? '') && !(g.by === 'list' && link?.dataset.website)))
    .map((g) => (link?.dataset.website && !g.with ? { ...g, needs: undefined } : g));
  const site = given.find((g) => g.state === 'shown')?.website;
  if (link && site) Object.assign(link, { href: site, textContent: link.textContent!.replace(/^Search the web for /, '') });
  /* Each thing that is missing has a way to look for it on the town's own website. When that isn't the town's any more, none of them may lead there. What the county that runs its schools has (`data-of`) stays on the county's. */
  if (live?.website_lost || site) for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-look]:not([data-of])')) {
    const host = site && new URL(site).hostname.replace(/^www\./, '');
    Object.assign(a, host ? { href: search(`site:${host} ${a.dataset.look}`), textContent: `Search ${host}` } : { href: a.dataset.search, textContent: 'Search the web' });
  }
  for (const { fresh, says, website } of gave(given, name)) {
    if (fresh) document.querySelector(':is(.place-top, .town1) h1')?.before(line(says, website));
    else (add?.querySelector('[data-says]')?.closest('p') ?? add?.querySelector('h2'))?.after(line(says, website));
  }
}
if (add && place && !place.startsWith('_')) fetch('/live.json?place=' + place).then((r) => (r.ok ? (r.json() as Promise<Live>) : undefined)).then((live) => {
  const name = document.querySelector(':is(.whose, h1) [data-name]')?.textContent?.trim() ?? 'This place', open = new Set([...every.map((x) => x.dataset.rec), add.querySelector<HTMLElement>('[data-give]')?.dataset.give]), [first] = onTheWay(live ?? {}, place, name, RECORDS.filter((r) => !open.has(r)));
  arrived(live, name);
  if (!first) return;
  /* What somebody's agent has already isn't offered a second time. */
  const taken = new Set((live?.now ?? []).filter((n) => n.place === place).map((n) => n.record).concat(first.record)), says = add.querySelector('[data-says]');
  const now = Object.assign(document.createElement('p'), { className: 'now1', textContent: `${first.title} ${first.says}` });
  now.setAttribute('role', 'status');
  if (says) says.closest('p')!.before(now); else add.querySelector('h2')?.after(now);
  if (taken.has(every[0]?.dataset.rec ?? '')) add.querySelector('[data-soon]')?.remove();
  const free = every.find((x) => !taken.has(x.dataset.rec!));
  if (free && line && taken.has(add.querySelector<HTMLElement>('[data-give]')?.dataset.give ?? '')) offer(free);
}).catch(() => {});

if (document.querySelector('[data-week]')) void import('./week.ts');

/* On a state's page: a box that knows its towns. */
const box = document.querySelector<HTMLInputElement>('#your-place'), state = document.querySelector<HTMLElement>('.find1')?.dataset.in;
if (box && state) townBox(box).set(state, document.querySelector(':is(.whose, h1) [data-name]')!.textContent!);
