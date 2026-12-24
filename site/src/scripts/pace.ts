/* The switch between dollars as spent, after inflation, and per person. One choice for the whole
   site, kept in this browser. The shapes glide from one view to the next. */
import { paceChart } from '../charts/pace.ts';
import { modes, pace, paceWords, type Mode } from '../charts/pace-math.ts';
import type { Chart } from '../charts/types.ts';

const KEY = 'dollars', still = matchMedia('(prefers-reduced-motion: reduce)');
const kept = () => { try { return localStorage.getItem(KEY) as Mode | null; } catch { return null; } };
const NUMBER = /-?\d+(?:\.\d+)?/g;

/** Move every drawn part from its old place to its new one. Both views have the same parts. */
function glide(plot: HTMLElement, from: Map<string, string>) {
  const moves = [...plot.querySelectorAll<HTMLElement | SVGPathElement>('[data-g]')].flatMap((el) => {
    const attribute = el.tagName === 'path' ? 'd' : 'style', to = el.getAttribute(attribute)!, start = from.get(el.dataset.g!);
    const a = start?.match(NUMBER)?.map(Number), b = to.match(NUMBER)?.map(Number);
    return a && b && a.length === b.length ? [{ el, attribute, to, a, b }] : [];
  });
  const begin = performance.now(), length = 520;
  const step = (now: number) => {
    const t = Math.min(1, (now - begin) / length), ease = 1 - (1 - t) ** 3;
    for (const m of moves) {
      let i = 0;
      m.el.setAttribute(m.attribute, t === 1 ? m.to : m.to.replace(NUMBER, () => { const v = m.a[i] + (m.b[i] - m.a[i]) * ease; i++; return v.toFixed(2); }));
    }
    if (t < 1 && plot.isConnected) requestAnimationFrame(step);
  };
  step(begin);
}

const charts = [...document.querySelectorAll<HTMLElement>('[data-pace]')].map((box) => {
  const chart = JSON.parse(box.querySelector('script')!.textContent!) as Chart;
  return { box, chart, plot: box.querySelector<HTMLElement>('.plot')!, views: modes(chart).map((m) => m.id), now: 'spent' as Mode };
});

function show(mode: Mode, move: boolean) {
  for (const c of charts) {
    /* A chart without population has no per-person view. It keeps the closest one it has. */
    const next = c.views.includes(mode) ? mode : c.views.at(-1)!;
    const input = c.box.querySelector<HTMLInputElement>(`input[value="${next}"]`);
    if (input) input.checked = true;
    if (next === c.now) continue;
    const from = new Map([...c.plot.querySelectorAll<HTMLElement>('[data-g]')].map((el) => [el.dataset.g!, el.getAttribute(el.tagName === 'path' ? 'd' : 'style')!]));
    c.plot.innerHTML = paceChart(c.chart, next);
    c.plot.setAttribute('aria-label', `Money over time. ${c.chart.title}. ${paceWords(pace(c.chart, next), c.chart)}`);
    c.now = next;
    if (move && !still.matches) glide(c.plot, from);
  }
}

const status = Object.assign(document.createElement('p'), { className: 'sr' });
status.setAttribute('role', 'status');
document.body.append(status);

for (const { box } of charts) {
  box.querySelector('form')?.addEventListener('change', (e) => {
    const mode = (e.target as HTMLInputElement).value as Mode, here = charts.find((c) => c.box === box)!;
    /* Every chart is drawn again, and Safari moves the page as the ones above fill up. Put the switch back under the finger. */
    const { top } = box.getBoundingClientRect();
    show(mode, true);
    scrollBy(0, box.getBoundingClientRect().top - top);
    status.textContent = paceWords(pace(here.chart, here.now), here.chart);
    try { localStorage.setItem(KEY, mode); } catch { /* private window */ }
  });
}
const saved = kept();
if (saved && saved !== 'spent') show(saved, false);
