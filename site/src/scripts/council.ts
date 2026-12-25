/* What is next and what is over, worked out from today's date in the city. Without this the page says the full dates. */
import { agendaLine, nextUp, short, todayIn, type Facts } from '../country/council-words.ts';

const data = document.querySelector('[data-council]');
if (data) {
  const f = JSON.parse(data.textContent!) as Facts, today = todayIn(f.zone), at = (name: string) => document.querySelector<HTMLElement>(`[data-c="${name}"]`);
  const say = (name: string, text: string) => { const e = at(name); if (e && e.textContent !== text) e.textContent = text; };
  if (f.next.length) say('next', nextUp(f, today) ?? 'Its next meeting isn’t known yet.');
  for (const box of document.querySelectorAll<HTMLElement>('[data-calendar]')) {
    const all = [...box.querySelectorAll<HTMLElement>('li[data-date]')], left = all.filter((li) => li.dataset.date! >= today), most = Number(box.dataset.calendar), [list, more] = box.querySelectorAll('ol'), fold = box.querySelector('details');
    all.filter((li) => !left.includes(li)).forEach((li) => li.remove());
    left.forEach((li, i) => {
      li.querySelectorAll('.when span').forEach((s, k) => { s.textContent = `${short(li.dataset.date!, today)[k]} `; });
      if (i < most && li.parentElement !== list) list.append(li);
    });
    if (more && !more.children.length) fold?.remove();
    say('left', String(more?.children.length ?? 0));
    if (!left.length) { box.remove(); document.querySelector<HTMLElement>('[data-over]')!.hidden = false; }
  }
  for (const p of document.querySelectorAll<HTMLElement>('[data-agenda]')) agendaLine(p.dataset.agenda!, p.dataset.looked!, today).forEach((words, i) => { p.children[i].textContent = words; });
}
