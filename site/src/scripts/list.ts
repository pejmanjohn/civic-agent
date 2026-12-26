/* The box over a list. It finds a row, and a question inside one, by words that are nearly right. While somebody types, what
   it found stands where the list was. */
import { calmHtml, inSpanish } from '../country/help.ts';
import { find, type Item } from './find.ts';

for (const list of document.querySelectorAll<HTMLElement>('[data-list]')) {
  const box = list.querySelector<HTMLInputElement>('[data-find]');
  if (!box) continue;
  const all = list.querySelector<HTMLElement>('[data-all]')!, hits = list.querySelector<HTMLElement>('[data-hits]')!, tell = list.querySelector<HTMLElement>('[data-tell]')!, MOST = 12;
  type Hit = Item & { row?: HTMLElement };
  let items: Hit[] | undefined;
  const ready = () => (items ??= [
    /* Among names that fit equally well, the list's own order decides: the largest first, or the newest. */
    ...[...all.querySelectorAll<HTMLElement>('.lrows > li')].map((row, i, rows): Hit => { const link = row.querySelector('a')!; return { label: (row.querySelector('.q') ?? link).textContent!, sub: '', also: [...(row.dataset.also ? [row.dataset.also] : []), row.textContent!], row, rank: (i / rows.length) * 5 }; }),
    ...(JSON.parse(list.querySelector('[data-deep]')?.textContent ?? '[]') as [string, string, string][]).map(([label, href, sub]): Hit => ({ label, href, sub, rank: 6 })),
  ]);
  /** Somebody pressed Enter, and the numbers to call stand there until they type again. */
  let pressed = false;
  const show = () => {
    const typed = box.value.trim(), found = typed ? (find(ready(), typed, MOST + 1) as Hit[]) : [];
    all.hidden = !!typed; hits.hidden = !found.length; tell.hidden = !typed;
    tell.textContent = found.length > MOST ? `The ${MOST} closest. Type more to narrow it down.` : found.length ? `${found.length} found.` : 'No match. Try fewer letters.';
    /* Nothing is there for what they typed, and nobody knows what they need. */
    if (typed && (pressed || !found.length)) tell.insertAdjacentHTML('afterbegin', calmHtml(inSpanish(typed)));
    hits.replaceChildren(...found.slice(0, MOST).map(({ row, label, href, sub }) => {
      const li = document.createElement('li');
      if (row) { li.append(...[...row.childNodes].map((n) => n.cloneNode(true))); return li; }
      li.append(Object.assign(document.createElement('a'), { href: href!, textContent: label }), Object.assign(document.createElement('span'), { className: 'part', textContent: `In: ${sub}` }));
      return li;
    }));
  };
  box.addEventListener('input', () => { pressed = false; show(); });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && box.value) { box.value = ''; show(); }
    if (e.key !== 'Enter' || !box.value.trim()) return;
    pressed = true;
    show();
    hits.querySelector<HTMLAnchorElement>('a')?.click();
  });
  /* The browser fills a box in again when somebody comes back to the page. */
  if (box.value) show();
}
