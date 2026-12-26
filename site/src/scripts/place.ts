/* The page of a place. The line to copy at its end changes when somebody picks another document, or when somebody's agent
   already has the first one. Without a script, or when /live.json doesn't answer, the page stays as it is. */
import { gave, onTheWay, RECORDS } from '../country/coming.ts';
import type { Live } from '../country/live.ts';
import { townBox } from './town-box.ts';

const add = document.getElementById('add'), line = document.getElementById('line-first'), page = document.querySelector<HTMLAnchorElement>('[data-send-page]'), every = [...document.querySelectorAll<HTMLAnchorElement>('[data-rec]')];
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

/* An address such as /or/eugene#budget goes to that document: to its line when it isn't here. Something inside a closed
   part opens it. */
function arrive() {
  const id = decodeURIComponent(location.hash.slice(1)), a = every.find((x) => x.dataset.rec === id), at = id && document.getElementById(id), shut = at && at.closest('details:not([open])');
  if (a && !at) { offer(a); add!.querySelector('details')!.open = true; add!.scrollIntoView({ block: 'start' }); }
  if (shut) { (shut as HTMLDetailsElement).open = true; at.scrollIntoView({ block: 'start' }); }
}
arrive();
addEventListener('hashchange', arrive);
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
  for (const { fresh, says, website } of gave(given, name)) {
    if (fresh) document.querySelector('.place-top h1')?.before(line(says, website));
    else add?.querySelector('[data-says]')?.closest('p')?.after(line(says, website));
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
  says?.closest('p')!.before(now);
  if (taken.has(every[0]?.dataset.rec ?? '')) add.querySelector('[data-soon]')?.remove();
  const free = every.find((x) => !taken.has(x.dataset.rec!));
  if (free && line && taken.has(add.querySelector<HTMLElement>('[data-give]')?.dataset.give ?? '')) offer(free);
}).catch(() => {});

if (document.querySelector('[data-week]')) void import('./week.ts');

/* On a state's page: a box that knows its towns. */
const box = document.querySelector<HTMLInputElement>('#your-place'), state = document.querySelector<HTMLElement>('.find1')?.dataset.in;
if (box && state) townBox(box).set(state, document.querySelector(':is(.whose, h1) [data-name]')!.textContent!);
