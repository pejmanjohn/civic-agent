/* The slides that ask first. The reader taps a part or slides to an amount, then sees the real one with the guess
   marked on it. Each slide is drawn both ways at build time. This moves from one to the other. */
interface Pick { kind: 'pick'; order: number[]; words: string[]; right: number; replies?: string[] }
interface Count { kind: 'count'; all: number; now: number; unit: string }
const NS = 'http://www.w3.org/2000/svg', W = 1080, H = 1920, EASE = 'cubic-bezier(.6, 0, .1, 1)';
const make = <K extends 'div' | 'button' | 'input'>(tag: K, props: Record<string, string | boolean>, into: Element): HTMLElementTagNameMap[K] => into.appendChild(Object.assign(document.createElement(tag), props));

export interface Place { x: number; y: number; w: number; h: number; fill: string }
export const place = (r: Element): Place => { const n = (k: string) => Number(r.getAttribute(k)); return { x: n('x'), y: n('y'), w: n('width'), h: n('height'), fill: r.getAttribute('fill')! }; };
/** Starts a block where another one is and lets it go to its own place. */
export function carry(block: SVGRectElement, from: Place, duration = 750, delay = 0) {
  const to = place(block), sx = from.w / to.w, sy = from.h / to.h;
  block.style.animation = 'none'; block.style.transformOrigin = '0 0';
  block.animate([{ transform: `translate(${from.x - sx * to.x}px, ${from.y - sy * to.y}px) scale(${sx}, ${sy})`, fill: from.fill }, { transform: 'none', fill: to.fill }], { duration, delay, easing: EASE, fill: 'backwards' });
}

/** `reveal` shows the answer. `leave` puts the question away for another time. */
export interface Asking { reveal: () => void; leave: () => void }

/** Sets a slide up to be guessed. `done` runs once, when its answer shows, with the words to say aloud. */
export function askOn(slide: HTMLElement, calm: boolean, done: (said: string) => void): Asking {
  const ask = JSON.parse(slide.dataset.ask!) as Pick | Count, svg = slide.querySelector('svg')!, shown = svg.querySelector<SVGGElement>('.shown')!, box = make('div', { className: 'asker' }, slide), bar = make('div', { className: 'asker-bar' }, box);
  const leave = () => { slide.classList.remove('asking', 'touched'); box.remove(); };
  /* The keyboard was on something that is about to go, so it moves to the story's own Next. */
  const finish = (said: string) => { const had = box.contains(document.activeElement); leave(); done(said); if (had) document.querySelector<HTMLElement>('.tools [data-go="1"]')?.focus(); };
  slide.classList.add('asking');

  if (ask.kind === 'pick') {
    const bands = new Map([...svg.querySelectorAll<SVGGElement>('.pick')].map((g) => [Number(g.dataset.row), place(g.querySelector('rect')!)]));
    const reveal = (picked?: number) => {
      const parts = [...shown.querySelectorAll<SVGGElement>('.part')];
      if (!calm) parts.forEach((g) => { const own = place(g.querySelector('rect')!); carry(g.querySelector('rect')!, bands.get(Number(g.dataset.row)) ?? { ...own, y: own.y + own.h, h: 1 }, 1000); });
      if (picked !== undefined && parts.length) { const p = place(parts[picked].querySelector('rect')!); tag(shown, p.y + Math.min(p.h / 2, 84), 'Your guess'); }
      if (picked !== undefined && ask.replies) { shown.querySelector('.said')?.classList.add('off'); shown.querySelector(`.reply-${picked}`)?.classList.add('mine'); }
      const right = ask.words[ask.right];
      finish(picked === undefined ? `The answer is ${right}.` : ask.replies ? `You said ${ask.words[picked]}. ${ask.replies[picked]}` : picked === ask.right ? `Yes, ${right}.` : `You said ${ask.words[picked]}. It was ${right}.`);
    };
    for (const row of ask.order) {
      const { y, h } = bands.get(row)!, button = make('button', { type: 'button', className: 'asker-pick' }, box);
      button.setAttribute('aria-label', ask.words[row]);
      button.style.top = `${(y / H) * 100}%`; button.style.height = `${(h / H) * 100}%`;
      button.addEventListener('click', () => reveal(row));
    }
    make('button', { type: 'button', textContent: 'Just show me' }, bar).addEventListener('click', () => reveal());
    return { reveal: () => reveal(), leave };
  }

  /* A count: the squares up to the finger stay lit. */
  const { all, now, unit } = ask, asked = [...svg.querySelectorAll<SVGRectElement>('.ask .squares rect')], final = [...shown.querySelectorAll<SVGRectElement>('.squares rect')], number = svg.querySelector<SVGTextElement>('.number')!;
  const lit = place(asked[0]).fill, off = place(final[all - 1]).fill, size = place(asked[0]), pitch = W / 10, rows = Math.ceil(all / 10), bottom = size.y + size.h, top = bottom - rows * pitch;
  let guess = all, touched = false;
  const range = make('input', { type: 'range', min: '0', max: String(all), step: '1', value: String(all), className: 'asker-range' }, box);
  range.setAttribute('aria-label', `${slide.dataset.question} Move to your guess, then press Enter.`);
  const lock = make('button', { type: 'button', textContent: 'That is my guess', className: 'main', hidden: true }, bar), skip = make('button', { type: 'button', textContent: 'Just show me' }, bar);
  const set = (n: number) => {
    guess = Math.min(all, Math.max(0, n));
    asked.forEach((r, k) => r.setAttribute('fill', k < guess ? lit : off));
    number.textContent = `${guess} ${unit}?`; range.value = String(guess); range.setAttribute('aria-valuetext', `${guess} ${unit}`);
    if (!touched) { touched = true; lock.hidden = false; skip.hidden = true; slide.classList.add('touched'); }
  };
  const reveal = (own = touched) => {
    const start = own ? guess : all, pace = Math.min(34, 2300 / Math.max(1, Math.abs(start - now))), over = Math.abs(start - now) * pace + 250;
    if (!calm) {
      final.forEach((r, k) => {
        const to = place(r).fill, was = k < start ? lit : off;
        if (k < now) r.animate([{ fill: was }, { fill: to }], { duration: 160, delay: over + k * 110, fill: 'backwards' });
        else if (k < start) r.animate([{ fill: lit }, { fill: off }], { duration: 90, delay: 250 + (start - 1 - k) * pace, fill: 'backwards' });
      });
      shown.style.setProperty('--wait', `${((over + now * 110) / 1000).toFixed(2)}s`);
    }
    if (own) {
      const at = Math.max(0, guess - 1), square = place(final[at]);
      tag(shown, square.y + square.h / 2, `You said ${guess}`, at % 10 > 6, square);
    }
    finish(`${own ? `You said ${guess} ${unit}. ` : ''}The answer is ${now} ${unit}.`);
  };
  const area = make('div', { className: 'asker-area' }, box);
  area.style.top = `${((top - 30) / H) * 100}%`; area.style.height = `${((bottom - top + 60) / H) * 100}%`;
  const move = (e: PointerEvent) => {
    const r = slide.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
    set(y > bottom ? 0 : Math.floor((bottom - y) / pitch) * 10 + Math.min(10, Math.max(1, Math.floor(x / pitch) + 1)));
  };
  area.addEventListener('pointerdown', (e) => { if (e.button) return; e.stopPropagation(); area.setPointerCapture(e.pointerId); move(e); });
  area.addEventListener('pointermove', (e) => { if (area.hasPointerCapture(e.pointerId)) move(e); });
  range.addEventListener('input', () => set(Number(range.value)));
  range.addEventListener('keydown', (e) => { if (e.key === 'Enter') reveal(); });
  lock.addEventListener('click', () => reveal(true)); skip.addEventListener('click', () => reveal(false));
  return { reveal: () => reveal(), leave };
}

/** The reader's own guess, marked on the answer. */
function tag(into: SVGGElement, y: number, words: string, left = false, square?: Place) {
  const g = document.createElementNS(NS, 'g'), w = 64 + words.length * 23, ink = getComputedStyle(document.documentElement).getPropertyValue('--on').trim(), back = getComputedStyle(document.documentElement).getPropertyValue('--around').trim();
  g.setAttribute('class', 'mine up'); g.setAttribute('style', '--at:.3s;--wait:0s');
  g.innerHTML = `${square ? `<rect x="${square.x + 4}" y="${square.y + 4}" width="${square.w - 8}" height="${square.h - 8}" fill="none" stroke="${ink}" stroke-width="8"/>` : ''}<rect x="${left ? 0 : W - w}" y="${y - 37}" width="${w}" height="74" fill="${ink}"/><text class="f7" x="${(left ? 0 : W - w) + 30}" y="${y + 14}" font-size="40" fill="${back}"></text>`;
  g.querySelector('text')!.textContent = words;
  into.append(g);
}
