/* A text box that lists matches. Used by the site search and by the blank in a question.
   Follows the ARIA combobox pattern: arrow keys move, Enter picks, Escape closes. */
import { calmHtml, inSpanish } from '../country/help.ts';
import { isName } from '../country/typed.ts';
import { find, type Item } from './find.ts';
import { hearOut, notForHere } from './here.ts';
import { begin, still } from './screen.ts';

interface Options {
  /** The list, or a way to fetch it the first time the box is used. */
  items: Item[] | (() => Promise<Item[]>);
  pick(item: Item): void;
  /** Words shown when nothing matches. */
  none: string | ((typed: string) => string);
  /** Words under the matches, for what a person should know before picking one. */
  hint?: (typed: string) => string;
  /** Words shown when the list cannot be fetched. */
  failed?: string;
  /** Also ask the server, once typing pauses. Its matches come first, and the list still works without them. */
  ask?: (typed: string) => Promise<Item[]>;
  /** Lines that need no server, shown at the first letters and kept while the server is asked. */
  now?: (typed: string) => Item[];
  /** What Enter does with the words themselves, unless somebody moved to a line of the list. Says whether it took them. */
  enter?: (typed: string) => boolean;
  /** Keep the picked name in the box, and show the whole list on a click. For the blank in a question. */
  keep?: boolean;
}

const make = (tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
};

export function combo(input: HTMLInputElement, { items, pick, none, failed = 'Search did not load. Check your connection and try again.', keep = false, ask, now, enter, hint }: Options) {
  const box = input.closest<HTMLElement>('.combo')!, id = `${input.id}-list`, ghost = box.querySelector('.ghost');
  const list = make('ul', { class: 'list', role: 'listbox', id, 'aria-label': input.getAttribute('aria-label') ?? input.labels?.[0]?.textContent ?? 'Matches', hidden: '' });
  const status = make('span', { class: 'sr', role: 'status' });
  box.append(list);
  document.body.append(status);
  for (const [k, v] of Object.entries({ role: 'combobox', autocomplete: 'off', spellcheck: 'false', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id })) input.setAttribute(k, v);
  if (keep) input.placeholder = 'Type to search';
  input.readOnly = false;

  let all: Item[] | undefined = Array.isArray(items) ? items : undefined, loading: Promise<void> | undefined, broken = false;
  let answered = { typed: '', items: [] as Item[] }, timer: ReturnType<typeof setTimeout> | undefined;
  let hits: Item[] = [], at = 0, moved = false, kept = input.value, whole = false;
  /** The turn that the open list belongs to. Names that come later don't open it again over what stands there by then. */
  let mine = still();
  /** A line above what was offered, which stays as long as the offer: the numbers to call. */
  let over = '';
  /** Somebody pressed Enter and nothing fits. Then nobody knows what they need, so the numbers to call stand there. A box for places shows
      them as soon as it found nothing. */
  let lost = false;
  const load = () => (all || loading ? loading : (loading = (items as () => Promise<Item[]>)().then((got) => { all = got; broken = false; }, () => { broken = true; loading = undefined; }).then(() => { if (mine() && !list.hidden) open(whole); })));
  /* The ghost gives the box its size. Closed, it is the name people read, and it can wrap. Open, it follows the typing. */
  const fit = () => {
    if (!ghost) return;
    ghost.textContent = list.hidden ? kept : input.value || input.placeholder;
    if (list.hidden) box.classList.toggle('long', kept.length > 15);
  };
  /** Keep the open box and its list inside what can be seen, which is less when a phone shows its keyboard. */
  const place = () => {
    const view = visualViewport!, start = view.pageTop - scrollY, least = Math.min(all?.length ?? 1, 5) * 45 + 12, gap = 14;
    const room = () => { const { top, bottom } = input.getBoundingClientRect(); return { above: top - start - gap, below: start + view.height - bottom - gap }; };
    let { above, below } = room();
    if (Math.max(above, below) < least) { box.scrollIntoView({ block: 'start' }); ({ above, below } = room()); }
    const up = below < least && above > below;
    list.classList.toggle('up', up);
    list.style.setProperty('--room', `${Math.max(up ? above : below, 100)}px`);
    const over = input.getBoundingClientRect().right - (parseFloat(box.style.left) || 0) - document.documentElement.clientWidth + 16;
    box.style.left = `${Math.min(0, -over)}px`;
  };
  const close = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    visualViewport!.removeEventListener('resize', again);
    if (!keep) return;
    input.value = kept;
    box.classList.remove('open');
    box.removeAttribute('style');
    fit();
    if (document.activeElement === input) input.select();
  };
  const mark = (i: number) => {
    at = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    const li = list.children[i];
    if (li?.id) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
  };
  const again = () => { place(); if (hits.length) mark(at); };
  /** Whether a line leads anywhere. */
  const picks = (hit: Item) => keep || !!(hit.href || hit.subject || hit.enter);
  const choose = (i: number) => {
    const hit = hits[i];
    if (hit?.enter) { if (takes(input.value.trim())) { clearTimeout(timer); close(); } return; }
    if (!hit || !picks(hit)) { if (input.value.trim()) nothing(); return; }
    begin();
    over = ''; lost = false;
    if (keep) kept = hit.label; else input.value = '';
    close();
    /* A phone's keyboard would stay up and cover the answer. */
    if (keep && !matchMedia('(hover: hover)').matches) input.blur();
    pick(hit);
  };
  const say = (text: string) => { list.replaceChildren(make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }, text)); status.textContent = text; input.removeAttribute('aria-activedescendant'); };
  function open(everything = false) {
    whole = everything;
    if (everything) input.value = '';
    const typed = input.value.trim(), first = answered.typed === typed ? answered.items : now?.(typed) ?? [], waiting = ask && answered.typed !== typed;
    if (!all && !first.length) { hits = []; say(broken ? failed : 'Loading names'); }
    else {
      const near = everything ? all! : find(all ?? [], input.value, keep ? 40 : 12);
      hits = [...first, ...near.filter((n) => !first.some((f) => f.href === n.href))].slice(0, keep ? 40 : 14);
      if (hits.length) {
        list.replaceChildren(...hits.map((h, i) => {
          const li = make('li', { role: 'option', id: `${id}-${i}`, ...(h.head && { 'data-head': h.head }) }, make('span', {}, h.label), make('span', {}, h.sub));
          li.addEventListener('click', () => choose(i));
          return li;
        }));
        const more = hint?.(typed);
        if (more) list.append(make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }, more));
        status.textContent = `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`;
      } else say(waiting ? 'Looking' : typeof none === 'string' ? none : none(typed));
    }
    /* It is last in the page and first on the screen, so the keys count only what can be picked. */
    const nobody = !hits.some(picks) && (lost || (!!typed && !!all && !waiting && input.dataset.asks === undefined)), line = over || (nobody ? calmHtml(inSpanish(typed)) : '');
    list.classList.toggle('over', !!line);
    if (line) { const li = make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }); li.innerHTML = line; if (hits.length || !over) list.append(li); else list.replaceChildren(li); status.textContent = `${li.textContent} ${status.textContent}`; }
    if (keep && list.hidden) {
      /* The sentence keeps the room the old name had, so it stays still while the box grows over it. */
      const { width, height } = box.getBoundingClientRect();
      box.style.setProperty('--was', `${width}px`);
      box.style.height = `${height}px`;
      box.classList.add('open');
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    visualViewport!.addEventListener('resize', again);
    fit();
    place();
    if (!hits.length) return;
    mark(everything ? Math.max(0, hits.findIndex((h) => h.label === kept)) : 0);
    /* The name in use sits in the middle, so it is plain that the list goes on. */
    list.scrollTop = (list.children[at] as HTMLElement).offsetTop - list.clientHeight / 2;
  }
  const onArrow = (e: MouseEvent) => e.offsetX > input.offsetWidth - parseFloat(getComputedStyle(input).paddingRight);
  /* Focus moves on mousedown. Safari on a phone sends that after a tap even when pointerdown was cancelled. */
  list.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('focus', () => { mine = still(); load(); if (keep) input.select(); });
  input.addEventListener('click', (e) => { if (keep && (list.hidden || onArrow(e))) { mine = still(); load(); open(true); } });
  const later = () => {
    moved = false;
    clearTimeout(timer);
    const typed = input.value.trim(), now = mine = still();
    if (!ask || typed.length < 2) return;
    timer = setTimeout(() => { ask(typed).catch(() => []).then((items) => { if (!now()) return; answered = { typed, items }; if (input.value.trim() !== typed || list.hidden) return; open(); if (lost && elsewhere(typed)) close(); }); }, 140);
  };
  /** Enter, and nothing to pick. It is a new turn, so the list is asked for again. */
  function nothing() { const typed = input.value.trim(); begin(); mine = still(); lost = true; if (answered.typed !== typed) later(); open(); }
  /** "Will County" is a name and no question, because the list has it. */
  const flat = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^\p{L}\d]+/gu, ' ').trim(), named = (typed: string) => hits.some((h) => flat(h.label).startsWith(flat(typed)));
  /** An address, a cry for help or a whole sentence in a box for the name of a place. The box that takes questions hears all of it. A long
      name can look like a sentence, so the list is asked for that one first. */
  const elsewhere = (typed: string) => input.dataset.asks === undefined && !named(typed) && (notForHere(typed) || (typed.split(/\s+/).length > 3 && !isName(typed.replace(/\d/g, '')) && (!ask || answered.typed === typed))) && hearOut(input, typed);
  const takes = (typed: string) => elsewhere(typed) || !!enter?.(typed);
  input.addEventListener('input', () => { over = ''; lost = false; later(); if (input.value.trim()) open(); else if (keep) open(true); else close(); });
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!keep && !input.value.trim()) return;
      e.preventDefault();
      moved = true;
      if (list.hidden) { mine = still(); open(keep); } else if (hits.length) mark((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const typed = input.value.trim();
      if (typed && !(moved && !list.hidden) && takes(typed)) { clearTimeout(timer); close(); }
      else if (!list.hidden) choose(at); else if (keep) open(true); else if (typed) nothing();
    } else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); }
  });
  fit();
  return {
    set(value: string) { kept = value; if (list.hidden) { input.value = value; fit(); } },
    /** Nothing typed is left, and no line that was offered for it. */
    clear() { clearTimeout(timer); over = ''; lost = false; answered = { typed: '', items: [] }; hits = []; close(); if (!keep) input.value = ''; list.replaceChildren(); status.textContent = ''; },
    /** Opens the list on these lines, under the words that are in the box. */
    offer(items: Item[], first = '') { clearTimeout(timer); mine = still(); answered = { typed: input.value.trim(), items }; over = first; lost = false; open(); },
  };
}
