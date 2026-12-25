/* The example of an agent that keeps going. One record after another, while it can be seen. With motion off it stays a
   finished list. */
import type { Job } from '../../components/home/run.ts';

const box = document.querySelector<HTMLElement>('#running')!, list = box.querySelector('ol')!, next = box.querySelector('.next3 span')!, jobs = JSON.parse(box.dataset.run!) as Job[], calm = matchMedia('(prefers-reduced-motion: reduce)');
let at = 3, step = 0, timer: ReturnType<typeof setTimeout> | undefined;
const make = (tag: string, text = '') => Object.assign(document.createElement(tag), { textContent: text });

function tick() {
  const job = jobs[at], row = list.lastElementChild as HTMLElement, small = row.querySelector('small')!;
  if (step < job.steps.length) { small.textContent = `${job.steps[step]}.`; step++; timer = setTimeout(tick, step === job.steps.length ? 1300 : 900); return; }
  row.className = 'done';
  small.textContent = `${job.found}. ${job.end}.`;
  at = (at + 1) % jobs.length;
  step = 0;
  const li = make('li'), p = make('p'), to = jobs[(at + 1) % jobs.length];
  li.className = 'doing new';
  p.append(make('b', jobs[at].place), ` ${jobs[at].what}`, make('small', `${jobs[at].steps[0]}.`));
  li.append(make('i'), p);
  list.append(li);
  while (list.children.length > 6) list.firstElementChild!.remove();
  next.textContent = `${to.place.replace(/\.$/, '')}, ${to.short}`;
  timer = setTimeout(tick, 700);
}
const run = (seen: boolean) => { clearTimeout(timer); if (seen && !calm.matches && !document.hidden) timer = setTimeout(tick, 600); };
let seen = false;
new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(seen); }, { threshold: 0.3 }).observe(box);
document.addEventListener('visibilitychange', () => run(seen));
