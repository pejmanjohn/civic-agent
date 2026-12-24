/* A text box that lists matches. Used by the site search and by the blank in a question.
   Follows the ARIA combobox pattern: arrow keys move, Enter picks, Escape closes. */
import { find, type Item } from './find.ts';

interface Options {
  /** The list, or a way to fetch it the first time the box is used. */
  items: Item[] | (() => Promise<Item[]>);
  pick(item: Item): void;
  /** Words shown when nothing matches. */
  none: string;
  /** Words shown when the list cannot be fetched. */
  failed?: string;
  /** Keep the picked name in the box and show the whole list on focus. For the blank in a question. */
  keep?: boolean;
}

const make = (tag: string, props: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  node.append(...kids);
  return node;
};

export function combo(input: HTMLInputElement, { items, pick, none, failed = none, keep = false }: Options) {
  const box = input.closest<HTMLElement>('.combo')!, id = `${input.id}-list`, ghost = box.querySelector('.ghost');
  const list = make('ul', { class: 'list', role: 'listbox', id, 'aria-label': input.getAttribute('aria-label') ?? input.labels?.[0]?.textContent ?? 'Matches', hidden: '' });
  const status = make('span', { class: 'sr', role: 'status' });
  box.append(list);
  document.body.append(status);
  for (const [k, v] of Object.entries({ role: 'combobox', autocomplete: 'off', spellcheck: 'false', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id })) input.setAttribute(k, v);
  input.readOnly = false;

  let all: Item[] | undefined = Array.isArray(items) ? items : undefined, loading: Promise<void> | undefined, broken = false;
  let hits: Item[] = [], at = 0, kept = input.value;
  const load = () => (all || loading ? loading : (loading = (items as () => Promise<Item[]>)().then((got) => { all = got; broken = false; }, () => { broken = true; loading = undefined; }).then(() => { if (document.activeElement === input && input.value.trim()) open(); })));
  const fit = () => { if (ghost) { ghost.textContent = input.value || ' '; box.classList.toggle('long', input.value.length > 15); } };
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const mark = (i: number) => {
    at = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    const li = list.children[i];
    if (li?.id) { input.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); }
  };
  const choose = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    input.value = keep ? (kept = hit.label) : '';
    fit(); close(); pick(hit);
  };
  const say = (text: string) => { list.replaceChildren(make('li', { class: 'none', role: 'option', 'aria-disabled': 'true' }, text)); status.textContent = text; };
  function open(everything = false) {
    if (!all) { hits = []; say(broken ? failed : 'Loading names'); }
    else {
      hits = everything ? all : find(all, input.value, keep ? 40 : 12);
      if (hits.length) {
        list.replaceChildren(...hits.map((h, i) => {
          const li = make('li', { role: 'option', id: `${id}-${i}` }, make('span', {}, h.label), make('span', {}, h.sub));
          li.addEventListener('pointerdown', (e) => e.preventDefault());
          li.addEventListener('click', () => choose(i));
          return li;
        }));
        status.textContent = `${hits.length} ${hits.length === 1 ? 'match' : 'matches'}`;
      } else say(none);
    }
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    list.style.marginLeft = '';
    const over = list.getBoundingClientRect().right - document.documentElement.clientWidth + 16;
    if (over > 0) list.style.marginLeft = `${-over}px`;
    if (hits.length) mark(everything ? Math.max(0, hits.findIndex((h) => h.label === kept)) : 0);
  }
  input.addEventListener('focus', () => { load(); if (keep) { kept = input.value; input.select(); open(true); } });
  input.addEventListener('input', () => { fit(); if (input.value.trim()) open(); else close(); });
  input.addEventListener('blur', () => { close(); if (keep) { input.value = kept; fit(); } });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!keep && !input.value.trim()) return;
      e.preventDefault();
      if (list.hidden) open(keep); else if (hits.length) mark((at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!list.hidden) { choose(at); if (keep) input.blur(); }
    } else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); close(); if (keep) { input.value = kept; fit(); } }
  });
  fit();
  return { set(value: string) { input.value = kept = value; fit(); } };
}
