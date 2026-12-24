/* The slides that ask first. The reader drags an amount or taps a part, then sees the real one beside the guess.
   The slide is drawn both ways at build time. This moves from one to the other. */
import { words, type Unit } from '../lib/format.ts';

interface LevelAsk { kind: 'level'; most: number; now: number; unit: Unit; floor: number; tall: number; label: string }
interface DollarAsk { kind: 'dollar'; rows: string[]; order: number[] }
const NS = 'http://www.w3.org/2000/svg', H = 1920;
const make = <K extends 'div' | 'button' | 'input'>(tag: K, props: Record<string, string | boolean>, into: Element): HTMLElementTagNameMap[K] => into.appendChild(Object.assign(document.createElement(tag), props));

/** Sets a slide up to be guessed. `done` runs once, when its answer shows, with the words to say aloud. */
export function askOn(slide: HTMLElement, calm: boolean, done: (said: string) => void): { reveal: () => void } {
  const ask = JSON.parse(slide.dataset.ask!) as LevelAsk | DollarAsk, svg = slide.querySelector('svg')!, box = make('div', { className: 'asker' }, slide);
  const finish = (said: string) => { slide.classList.remove('asking'); box.remove(); done(said); };
  const bar = make('div', { className: 'asker-bar' }, box);
  slide.classList.add('asking');

  if (ask.kind === 'dollar') {
    const from = new Map([...svg.querySelectorAll<SVGGElement>('.pick')].map((g) => { const r = g.querySelector('rect')!; return [Number(g.dataset.row), { y: +r.getAttribute('y')!, h: +r.getAttribute('height')!, fill: r.getAttribute('fill')! }]; }));
    const reveal = (picked?: number) => {
      svg.querySelectorAll<SVGGElement>('.shown .part').forEach((g) => {
        const rect = g.querySelector('rect')!, y = +g.dataset.y!, h = +g.dataset.h!, was = from.get(Number(g.dataset.row)) ?? { y: ask.order.length ? 1740 : y, h: 1, fill: rect.getAttribute('fill')! }, s = was.h / h;
        rect.classList.remove('grow');
        if (!calm) rect.animate([{ transform: `translateY(${was.y - s * y}px) scaleY(${s})`, fill: was.fill }, { transform: 'none', fill: rect.getAttribute('fill')! }], { duration: 1100, easing: 'cubic-bezier(.6, 0, .1, 1)', fill: 'backwards' });
      });
      if (picked !== undefined) {
        const part = svg.querySelector<SVGGElement>(`.shown .part[data-row="${picked}"]`)!, y = +part.dataset.y!, h = +part.dataset.h!, near = part.querySelector('rect')!.getAttribute('fill')!;
        tag(svg, y + Math.min(h / 2, 90), 'Your guess', near);
      }
      finish(`${picked === undefined ? '' : picked === 0 ? 'Yes. ' : `You guessed ${ask.rows[picked]}. `}The largest part was ${ask.rows[0]}.`);
    };
    for (const row of ask.order) {
      const at = from.get(row)!, button = make('button', { type: 'button', className: 'asker-pick' }, box);
      button.setAttribute('aria-label', ask.rows[row]);
      button.style.top = `${(at.y / H) * 100}%`; button.style.height = `${(at.h / H) * 100}%`;
      button.addEventListener('click', () => reveal(row));
    }
    make('button', { type: 'button', textContent: 'Just show me' }, bar).addEventListener('click', () => reveal());
    return { reveal };
  }

  /* An amount: the height of the color follows the finger. */
  const { most, now, unit, floor, tall } = ask, fill = svg.querySelector<SVGRectElement>('.fill')!, grip = svg.querySelector<SVGGElement>('.grip')!, number = svg.querySelector<SVGTextElement>('.number')!;
  const say = (v: number) => words(v, unit), big = (v: number) => say(v).split(' ')[0];
  let guess = most, touched = false;
  const range = make('input', { type: 'range', min: '0', max: String(most), step: String(unit === 'count' ? 1 : most / 100), value: String(most), className: 'asker-range' }, box);
  range.setAttribute('aria-label', `${slide.dataset.question} Move to your guess.`);
  const lock = make('button', { type: 'button', textContent: 'That is my guess', className: 'main', hidden: true }, bar), skip = make('button', { type: 'button', textContent: 'Just show me' }, bar);
  const set = (v: number) => {
    guess = Math.min(most, Math.max(0, unit === 'count' ? Math.round(v) : v));
    const h = (guess / most) * tall;
    fill.setAttribute('y', String(floor - h)); fill.setAttribute('height', String(h)); grip.setAttribute('transform', `translate(0 ${floor - h})`);
    number.textContent = big(guess); range.value = String(guess); range.setAttribute('aria-valuetext', `${say(guess)} ${ask.label}`);
    if (!touched) { touched = true; lock.hidden = false; skip.hidden = true; slide.classList.add('touched'); }
  };
  const reveal = (own = touched) => {
    const level = svg.querySelector<SVGRectElement>('.shown .grow')!, count = svg.querySelector<SVGTextElement>('.shown .count')!;
    level.style.setProperty('--was', String((own ? guess : most) / now)); level.style.setProperty('--at', '.1s'); count.dataset.from = String(own ? guess : most);
    if (own) tag(svg, Math.max(floor - tall + 130, Math.min(floor - 40, floor - (guess / most) * tall)), `You said ${big(guess)}`, undefined, floor - (guess / most) * tall);
    finish(`${own ? `You said ${say(guess)}. ` : ''}The answer is ${say(now)} ${ask.label}.`);
  };
  const area = make('div', { className: 'asker-area' }, box);
  area.style.top = `${((floor - tall - 70) / H) * 100}%`; area.style.height = `${((tall + 90) / H) * 100}%`;
  const move = (e: PointerEvent) => { const r = slide.getBoundingClientRect(); set(((floor - ((e.clientY - r.top) / r.height) * H) / tall) * most); };
  area.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); area.setPointerCapture(e.pointerId); move(e); });
  area.addEventListener('pointermove', (e) => { if (area.hasPointerCapture(e.pointerId)) move(e); });
  range.addEventListener('input', () => set(Number(range.value)));
  range.addEventListener('keydown', (e) => { if (e.key === 'Enter') reveal(); });
  lock.addEventListener('click', () => reveal(true)); skip.addEventListener('click', () => reveal(false));
  return { reveal: () => reveal() };
}

/** The reader's own guess, marked on the answer. */
function tag(svg: SVGSVGElement, y: number, text: string, on?: string, line = y) {
  svg.querySelector('.mine')?.remove();
  const g = document.createElementNS(NS, 'g'), w = 60 + text.length * 25, ink = getComputedStyle(document.documentElement).getPropertyValue('--on').trim(), back = svg.querySelector('rect')!.getAttribute('fill')!;
  g.setAttribute('class', 'mine up'); g.setAttribute('style', '--at:.5s');
  g.innerHTML = `${on ? '' : `<path d="M${1080 - w} ${line}H1680" stroke="${ink}" stroke-width="6"/>`}<rect x="${1080 - w}" y="${y - 36}" width="${w + 600}" height="72" fill="${ink}"/><text class="f7" x="${1080 - w + 28}" y="${y + 14}" font-size="40" fill="${back}"></text>`;
  g.querySelector('text')!.textContent = text;
  svg.querySelector('.shown')!.append(g);
}
