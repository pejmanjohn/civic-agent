/* Exact values on hover, tap and arrow keys, for every chart on the page.
   A chart is any element with data-chart. Its marks are the elements inside with data-tip:
   "value|line|line". Marks that share a data-m light up together. data-href makes a mark a link. */
import { leave } from './screen.ts';

let box: HTMLElement | undefined, live: HTMLElement | undefined;

function show(lines: string[], x: number, y: number) {
  if (!box) {
    box = Object.assign(document.createElement('div'), { className: 'tip' });
    box.setAttribute('aria-hidden', 'true');
    live = Object.assign(document.createElement('div'), { className: 'sr' });
    live.setAttribute('aria-live', 'polite');
    document.body.append(box, live);
    addEventListener('scroll', hide, { passive: true });
  }
  box.replaceChildren(...lines.map((text, i) => Object.assign(document.createElement(i ? 'span' : 'b'), { textContent: text })));
  box.hidden = false;
  const size = box.getBoundingClientRect(), width = document.documentElement.clientWidth;
  const left = Math.max(12, Math.min(width - size.width - 12, x - size.width / 2)), above = y - size.height - 12;
  box.style.transform = `translate(${Math.round(left)}px,${Math.round(above < 8 ? y + 22 : above)}px)`;
}
function hide() { if (box) box.hidden = true; }

const wired = new WeakSet<Element>();

function wire(host: HTMLElement) {
  if (wired.has(host)) return;
  wired.add(host);
  host.tabIndex = 0;
  if (!document.getElementById('chart-keys')) {
    document.body.append(Object.assign(document.createElement('p'), { id: 'chart-keys', hidden: true, textContent: 'Use the arrow keys to hear each value.' }));
  }
  host.setAttribute('aria-describedby', 'chart-keys');
  let now: Element | undefined;
  /* Looked up each time, because a chart can be drawn again. */
  const marks = () => {
    const all = [...host.querySelectorAll<HTMLElement>('[data-tip]')];
    /* Arrow keys walk along the scale, even after circles have moved. */
    return /^(dots|scatter)$/.test(host.dataset.chart!) ? all.sort((a, b) => parseFloat(a.style.left) - parseFloat(b.style.left)) : all;
  };
  const twins = (mark: Element) => { const m = mark.getAttribute('data-m'); return m === null ? [mark] : [...host.querySelectorAll(`[data-m="${m}"]`)]; };
  const off = () => { if (now) twins(now).forEach((n) => n.classList.remove('on')); now = undefined; hide(); };
  const on = (mark: HTMLElement, say = false) => {
    if (mark !== now) { if (now) twins(now).forEach((n) => n.classList.remove('on')); now = mark; twins(mark).forEach((n) => n.classList.add('on')); }
    const lines = mark.dataset.tip!.split('|');
    /* Point at the drawn part of a mark, not at its larger touch area. */
    const at = (mark.querySelector('.tr i, :scope > i') ?? mark).getBoundingClientRect(), low = host.dataset.chart === 'bar' && at.height > 80;
    show(lines, at.left + at.width / 2, low ? at.bottom - 6 : at.top);
    if (say) live!.textContent = lines.join(', ');
  };
  const under = (e: PointerEvent | MouseEvent) => {
    const direct = (e.target as Element).closest?.<HTMLElement>('[data-tip], [data-m]');
    if (direct && host.contains(direct)) return direct.dataset.tip ? direct : host.querySelector<HTMLElement>(`[data-tip][data-m="${direct.dataset.m}"]`)!;
    if (!host.querySelector('.d')) return undefined;
    let best: HTMLElement | undefined, reach = 20;
    for (const mark of marks()) {
      const r = mark.getBoundingClientRect(), d = Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) - r.width / 2;
      if (d < reach) { reach = d; best = mark; }
    }
    return best;
  };
  host.addEventListener('pointermove', (e) => { const mark = under(e); if (mark) on(mark); else off(); });
  host.addEventListener('pointerdown', (e) => { const mark = under(e); if (mark) on(mark); });
  host.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') off(); });
  host.addEventListener('blur', off);
  host.addEventListener('click', (e) => {
    const href = under(e)?.dataset.href;
    if (href && matchMedia('(hover: hover)').matches) leave(href);
  });
  host.addEventListener('keydown', (e) => {
    if (e.target !== host) return;
    const all = marks(), step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], i = now ? all.indexOf(now as HTMLElement) : -1;
    if (step && all.length) { e.preventDefault(); on(all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length], true); }
    else if (e.key === 'Home' && all.length) { e.preventDefault(); on(all[0], true); }
    else if (e.key === 'End' && all.length) { e.preventDefault(); on(all.at(-1)!, true); }
    else if (e.key === 'Escape') off();
    else if (e.key === 'Enter' && now) { const href = (now as HTMLElement).dataset.href ?? now.querySelector('a')?.href; if (href) leave(href); }
  });
}

/** Call again after adding a chart to the page. Charts already wired are skipped. */
export const wireCharts = (root: ParentNode = document) => root.querySelectorAll<HTMLElement>('[data-chart]').forEach(wire);
