/* The search on /wa/payments. It fetches one small file for the first two letters of a word and does the
   rest here. The best match is answered in a sentence. Every match is an ordinary link. */
import { words } from '../lib/format.ts';
import { payeeWords, SKIP, withThe } from '../lib/payee-find.ts';
import { calmHtml, inSpanish } from '../country/help.ts';
import { find, plainName, type Item } from './find.ts';
import { leave, order } from './screen.ts';

type Row = [name: string, latest: number | null, total: number, slug: string | null, also?: string];
interface Hit extends Item { row: Row }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>('look'), input = $<HTMLInputElement>('q'), found = $('found'), before = $('before'), list = $('found-list'), more = $('found-more'), box = $('found-answer'), said = $('look-said');
const { least, start, year, end, pages } = document.querySelector<HTMLElement>('.search')!.dataset as Record<string, string>;
const SHOWN = 12, files = new Map<string, Promise<Hit[]>>(), title = document.title;

function load(part: string): Promise<Hit[]> {
  if (!files.has(part)) {
    files.set(part, fetch(`/wa/payments/find/${part}.json`).then(async (r) => {
      if (r.status === 404) return [];
      if (!r.ok) throw new Error(String(r.status));
      const rows = (await r.json()) as Row[];
      /* Among equal matches, the one with more money comes first. */
      return rows.map((row, i) => ({ label: row[0], sub: '', also: row[4] ? [row[4]] : undefined, rank: (i / rows.length) * 8, row }));
    }).catch((e) => { files.delete(part); throw e; }));
  }
  return files.get(part)!;
}

/** Words worth looking under, the most telling first. */
const keys = (query: string) => {
  const all = payeeWords(query).filter((w) => w.length > 1), kept = all.filter((w) => !SKIP.has(w));
  return [...new Set((kept.length ? kept : all).sort((a, b) => b.length - a.length).map((w) => w.slice(0, 2)))];
};

const el = (tag: string, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const money = (v: number | null) => (v === null ? 'Nothing' : words(v));

function answer(row: Row) {
  const [name, latest, total, slug] = row;
  const q = el('span', `How much ${latest === null ? 'did' : 'does'} the state pay ${withThe(name)}?`, 'q'), a = el('span', '', 'a');
  if (latest === null) a.append('Nothing under this name in ', year, '.'); else a.append(el('span', words(latest), 'n'), ` in ${year}.`);
  const note = el('p', latest !== null && total - latest < 1 ? `That is everything it got from ${start} through ${end}.` : `From ${start} through ${end} it got ${words(total)} in all.`), next = el('p');
  if (slug) next.append(Object.assign(el('a', `See every year`, 'btn'), { href: `/wa/payments/${slug}` }));
  else next.textContent = `It is not one of the ${pages} largest, so it has no page of its own.`;
  box.replaceChildren(q, ' ', a, note, next);
}

/* The list has an order of its own. It stands under whatever the screen says, and takes nothing away. */
const turns = order();
/** The numbers to call, over whatever stands there: when nothing was found, and from the moment somebody presses Enter. */
const calm = () => { if (!box.querySelector('.ans-calm')) box.insertAdjacentHTML('afterbegin', calmHtml(inSpanish(input.value))); };
async function search(query: string, push = true) {
  const now = turns.begin(), text = query.trim();
  if (push) { const url = new URL(location.href); if (text) url.searchParams.set('q', text); else url.searchParams.delete('q'); history.replaceState(null, '', url); }
  document.title = text ? `${text}: ${title}` : title;
  const look = keys(text), on = look.length > 0;
  /* On a phone the keyboard covers half the screen, so the box moves to the top and the answer shows. */
  if (on && found.hidden && document.activeElement === input && innerWidth < 760) form.scrollIntoView({ block: 'start' });
  found.hidden = !on; before.hidden = on;
  if (!on) { said.textContent = text ? 'Keep typing' : ''; return; }
  let hits: Hit[] = [];
  try {
    for (const key of look) {
      const all = await load(key);
      if (!now()) return;
      hits = find(all, text, 400) as Hit[];
      if (hits.length) break;
    }
  } catch {
    if (!now()) return;
    list.replaceChildren(); more.textContent = '';
    box.replaceChildren(el('span', 'The names did not load.', 'q'), ' ', el('span', 'Check your connection and try again.', 'a')); calm();
    said.textContent = 'The names did not load.';
    return;
  }
  /* The same name first, then real matches before close spellings, then the most money. A name that
     starts with the words typed counts for more, and so does a name the state still pays. */
  const exact = plainName(text), typed = exact.split(' ');
  const weigh = (h: Hit) => {
    const name = plainName(h.label), all = [name, ...(h.also ?? []).map(plainName)].join(' ').split(' ');
    return [Number(name === exact), Number(typed.every((t) => all.some((w) => w.startsWith(t)))), h.row[2] * (name.startsWith(exact) ? 8 : 1) * (h.row[1] === null ? 1 : 4)];
  };
  const weights = new Map(hits.map((h) => [h, weigh(h)]));
  hits.sort((a, b) => { const x = weights.get(a)!, y = weights.get(b)!; return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]; });
  list.previousElementSibling!.toggleAttribute('hidden', !hits.length);
  if (!hits.length) {
    list.replaceChildren(); more.textContent = '';
    box.replaceChildren(el('span', 'Nothing by that name on our list.', 'q'), ' ', el('span', 'That does not mean nobody was paid.', 'a'),
      el('p', `We leave out names that could belong to a private person, and names that got less than ${least} in all since ${start}. Try fewer letters, or the name on the invoice instead of the brand.`)); calm();
    said.textContent = 'No match. That does not mean nobody was paid.';
    return;
  }
  list.replaceChildren(...hits.slice(0, SHOWN).map((h, i) => {
    const [name, latest, total, slug] = h.row, li = el('li', '', i ? '' : 'on');
    li.append(slug ? Object.assign(el('a', name), { href: `/wa/payments/${slug}` }) : el('span', name), el('b', money(latest)), el('i', words(total)));
    const pick = () => { list.querySelector('.on')?.classList.remove('on'); li.classList.add('on'); answer(h.row); };
    li.addEventListener('focusin', pick);
    li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') pick(); });
    return li;
  }));
  more.textContent = hits.length > SHOWN ? `${hits.length === 400 ? 'Hundreds' : words(hits.length - SHOWN, 'count')} more. Keep typing to narrow it down.` : '';
  answer(hits[0].row);
  said.textContent = `${hits.length === 1 ? 'One match' : `${hits.length} matches`}. ${hits[0].label}: ${money(hits[0].row[1])} in ${year}.`;
}

input.addEventListener('input', () => search(input.value));
form.addEventListener('submit', (e) => { e.preventDefault(); if (!input.value.trim()) return; found.hidden = false; calm(); const to = list.querySelector('a'); if (to) leave(to.href); });
/* Down from the box into the list, and up again. */
form.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !found.hidden) { const to = list.querySelector('a'); if (to) { e.preventDefault(); to.focus(); } } });
list.addEventListener('keydown', (e) => {
  const links = [...list.querySelectorAll('a')], at = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); links[Math.min(at + 1, links.length - 1)]?.focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); if (at > 0) links[at - 1].focus(); else input.focus(); }
  if (e.key === 'Escape') input.focus();
});
document.querySelectorAll<HTMLButtonElement>('[data-try]').forEach((b) => b.addEventListener('click', () => { input.value = b.dataset.try!; input.focus(); search(input.value); }));
const asked = new URL(location.href).searchParams.get('q') ?? '';
if (asked || input.value) { input.value ||= asked; search(input.value, false); }
