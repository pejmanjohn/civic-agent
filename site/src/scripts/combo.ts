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
  /** What it returns comes when the answer stands there. */
  pick(item: Item): unknown;
  /** Words shown when nothing matches. */
  none: string | ((typed: string) => string);
  /** Words under the matches, for what a person should know before picking one. */
  hint?: (typed: string) => string;
  /** Words shown when the list cannot be fetched. */
  failed?: string;
  /** Also ask the server, once typing pauses. Its matches come first, and the list still works without them. */
  ask?: (typed: string) => Promise<Item[]>;
  /** Nothing is shown before the server has said what is there. What it said last stays while somebody types on, and a question brings up no names. */
  steady?: boolean;
  /** Lines that need no server, shown at the first letters and kept while the server is asked. */
  now?: (typed: string) => Item[];
  /** Somebody pressed Enter, whatever they typed. */
  asked?: (typed: string) => void;
  /** What Enter does with the words themselves, unless somebody moved to a line of the list. Says whether it took them. */
  enter?: (typed: string) => boolean;
  /** The box of a form that is about something else. Enter only picks. */
  form?: boolean;
  /** Keep the picked name in the box, and show the whole list on a click. For the blank in a question. */
  keep?: boolean;
}

const make = (tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
};

const flat = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^\p{L}\d]+/gu, ' ').trim();

export function combo(input: HTMLInputElement, { items, pick, none, failed = 'Search did not load. Check your connection and try again.', keep = false, form = false, steady = false, ask, now, asked, enter, hint }: Options) {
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
  /** Somebody pressed Enter. From then on the numbers to call stand over the list, until they type again. A box for places shows them as soon
      as it found nothing, too. */
  let pressed = false;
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
  const choose = (i: number, entered = false) => {
    const hit = hits[i], typed = input.value.trim();
    if (hit?.enter) { if (takes(typed)) { clearTimeout(timer); close(); } return; }
    if (!hit || !picks(hit)) { if (typed && !form) nothing(); return; }
    begin();
    if (keep) kept = hit.label; else input.value = '';
    /* A phone's keyboard would stay up and cover the answer. */
    const done = () => { close(); if (keep && !matchMedia('(hover: hover)').matches) input.blur(); };
    /* A box that takes questions has the numbers on its page. */
    if (!entered || asked || form) { done(); pick(hit); return; }
    hits = [];
    if (keep) input.value = kept;
    list.replaceChildren(calmLine(typed));
    /* A page stands there when this one is gone. An answer on this page has to be about what they typed: "crime" isn't Cridersville. */
    const mine = still(), right = /^\d{5}/.test(typed) || flat(typed).split(' ').every((w) => ` ${flat(hit.label)}`.includes(` ${w.replace(/s$/, '')}`));
    Promise.resolve(pick(hit)).then(() => { if (mine() && right) done(); });
  };
  const calmLine = (typed: string) => { const li = make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }); li.innerHTML = calmHtml(inSpanish(typed)); list.classList.add('over'); return li; };
  const say = (text: string) => { list.replaceChildren(make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }, text)); status.textContent = text; input.removeAttribute('aria-activedescendant'); };
  function open(everything = false) {
    whole = everything;
    if (everything) input.value = '';
    const typed = input.value.trim(), waiting = ask && answered.typed !== typed, still = steady && waiting && typed.length > 1, was = still && answered.typed && (typed.startsWith(answered.typed) || answered.typed.startsWith(typed));
    const first = !waiting || was ? answered.items : now?.(typed) ?? [];
    if (!all && !first.length && !still) { hits = []; say(broken ? failed : 'Loading names'); }
    else {
      const near = everything ? all! : still || (steady && !isName(typed)) ? [] : find(all ?? [], input.value, keep ? 40 : 12);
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
    list.classList.remove('over');
    if (pressed || (!asked && !form && typed && all && !waiting && !hits.some(picks))) { const li = calmLine(typed); list.append(li); status.textContent = `${li.textContent} ${status.textContent}`; }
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
    timer = setTimeout(() => { ask(typed).catch(() => []).then((items) => { if (!now()) return; answered = { typed, items }; if (input.value.trim() !== typed || list.hidden) return; open(); if (pressed && elsewhere(typed)) close(); }); }, 140);
  };
  /** Enter, and nothing to pick. It is a new turn, so the list is asked for again. */
  function nothing() { const typed = input.value.trim(); begin(); mine = still(); if (answered.typed !== typed) later(); open(); }
  /** "Will County" is a name and no question, because the list has it. */
  const named = (typed: string) => hits.some((h) => flat(h.label).startsWith(flat(typed)));
  /** An address, a cry for help or a whole sentence in a box for the name of a place. The box that takes questions hears all of it. A long
      name can look like a sentence, so the list is asked for that one first. */
  const elsewhere = (typed: string) => !asked && !form && !named(typed) && (notForHere(typed) || (typed.split(/\s+/).length > 3 && !isName(typed.replace(/\d/g, '')) && (!ask || answered.typed === typed))) && hearOut(input, typed);
  const takes = (typed: string) => elsewhere(typed) || !!enter?.(typed);
  input.addEventListener('input', () => { pressed = false; later(); if (input.value.trim()) open(); else if (keep) open(true); else close(); });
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
      if (typed && !form) { pressed = true; asked?.(typed); }
      if (typed && !(moved && !list.hidden) && takes(typed)) { clearTimeout(timer); close(); }
      else if (!list.hidden) choose(at, true); else if (keep) open(true); else if (typed && !form) nothing();
    } else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); }
  });
  fit();
  return {
    set(value: string) { kept = value; if (list.hidden) { input.value = value; fit(); } },
    /** Nothing typed is left, and no line that was offered for it. */
    clear() { clearTimeout(timer); pressed = false; answered = { typed: '', items: [] }; hits = []; close(); if (!keep) input.value = ''; list.replaceChildren(); status.textContent = ''; },
  };
}
