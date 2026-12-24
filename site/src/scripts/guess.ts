/* The slides that ask first. The reader taps a part or slides to an amount, then sees the real one with the guess
   marked on it. Each slide is drawn both ways at build time. This moves from one to the other. */
interface Pick { kind: 'pick'; order: number[]; words: string[]; right: number; replies?: string[]; answer?: string }
/** With `each`, a square is that much money, and `answer` is the exact amount. */
interface Count { kind: 'count'; all: number; now: number; unit: string; each?: number; answer?: string; /** Where a pile that grows begins. Without it, the pile starts full. */ start?: number }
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
  const ask = JSON.parse(slide.dataset.ask!) as Pick | Count, svg = slide.querySelector('svg')!, shown = svg.querySelector<SVGGElement>('.shown')!, box = make('div', { className: 'asker' }, slide);
  let pending = 0;
  const colored = [...svg.querySelectorAll('.pick rect, .pick text')].map((el) => [el, el.getAttribute('fill')!] as const);
  const leave = () => { clearTimeout(pending); colored.forEach(([el, fill]) => el.setAttribute('fill', fill)); slide.classList.remove('asking', 'touched'); box.remove(); };
  /* The keyboard was on something that is about to go, so it moves to the story's own Next. */
  const finish = (said: string) => { const had = box.contains(document.activeElement); leave(); done(said); if (had) document.querySelector<HTMLElement>('.tools [data-go="1"]')?.focus(); };
  const arrived = performance.now();
  slide.classList.add('asking');

  if (ask.kind === 'pick') {
    const bands = new Map([...svg.querySelectorAll<SVGGElement>('.pick')].map((g) => [Number(g.dataset.row), place(g.querySelector('rect')!)]));
    const reveal = (picked?: number) => {
      const parts = [...shown.querySelectorAll<SVGGElement>('.part')];
      const known = svg.querySelector('.known'), drop = shown.querySelector<SVGRectElement>('.drop');
      if (!calm && known && drop) carry(drop, place(known), 700, 60);
      if (!calm) parts.forEach((g) => { const own = place(g.querySelector('rect')!); carry(g.querySelector('rect')!, bands.get(Number(g.dataset.row)) ?? { ...own, y: own.y + own.h, h: 1 }, 1000); });
      if (picked !== undefined && parts.length) { const p = place(parts[picked].querySelector('rect')!); tag(shown, p.y + Math.min(p.h / 2, 84), 'Your guess'); }
      if (picked !== undefined && ask.replies) { shown.querySelector('.said')?.classList.add('off'); shown.querySelector(`.reply-${picked}`)?.classList.add('mine'); }
      const right = ask.words[ask.right];
      finish(ask.replies ? `${ask.answer}. ${picked === undefined ? '' : ask.replies[picked]}` : picked === undefined ? `The answer is ${right}.` : picked === ask.right ? `Yes, ${right}.` : `You said ${ask.words[picked]}. It was ${right}.`);
    };
    for (const row of ask.order) {
      const { y, h } = bands.get(row)!, button = make('button', { type: 'button', className: 'asker-pick' }, box);
      button.setAttribute('aria-label', ask.words[row]);
      button.style.top = `${(y / H) * 100}%`; button.style.height = `${(h / H) * 100}%`;
      button.addEventListener('click', (e) => {
        /* A press from the keyboard has no detail and is always meant. */
        if (e.detail && performance.now() - arrived < 700) return;
        const band = svg.querySelector<SVGGElement>(`.pick[data-row="${row}"]`)!, ink = getComputedStyle(document.documentElement);
        band.querySelector('rect')!.setAttribute('fill', ink.getPropertyValue('--on').trim()); band.querySelectorAll('text').forEach((t) => t.setAttribute('fill', ink.getPropertyValue('--around').trim()));
        box.style.pointerEvents = 'none';
        /* The tap is felt first, and then the answer comes. */
        pending = window.setTimeout(() => reveal(row), calm || !e.detail ? 0 : 140);
      });
    }
    make('button', { type: 'button', textContent: 'Just show me' }, make('div', { className: 'asker-bar' }, box)).addEventListener('click', () => reveal());
    return { reveal: () => reveal(), leave };
  }

  /* A count: the squares up to the finger stay lit. */
  const { all, now, unit, each } = ask, asked = [...svg.querySelectorAll<SVGRectElement>('.ask .squares rect')], final = [...shown.querySelectorAll<SVGRectElement>('.squares rect')], number = svg.querySelector<SVGTextElement>('.number')!, grip = svg.querySelector<SVGGElement>('.grip')!;
  /* The color of a lit square is read once, because a guess of zero leaves none lit. */
  const lit = svg.dataset.lit ??= place(asked[0]).fill, off = place(final[all - 1]).fill, size = place(asked[0]), pitch = 100, edge = (W - pitch * 10) / 2, rows = Math.ceil(all / 10), bottom = size.y + size.h, top = bottom - rows * pitch;
  const amount = (n: number) => (each ? (!n ? '$0' : n * each >= 1e9 ? `$${((n * each) / 1e9).toFixed(1)} billion` : `$${(n * each) / 1e6} million`) : `${n} ${n === 1 ? unit.replace(/s$/, '') : unit}`);
  const first = ask.start ?? all;
  let guess = first, touched = false, hint: Animation[] = [];
  const range = make('input', { type: 'range', min: '0', max: String(all), step: '1', value: String(first), className: 'asker-range' }, box);
  range.setAttribute('aria-label', `Your guess, in ${each ? 'dollars' : unit}`);
  const bar = make('div', { className: 'asker-bar' }, box), lock = make('button', { type: 'button', textContent: 'That is my guess', className: 'main', hidden: true }, bar), skip = make('button', { type: 'button', textContent: 'Just show me' }, bar);
  const set = (n: number) => {
    hint.forEach((a) => a.cancel()); hint = [];
    guess = Math.min(all, Math.max(0, n));
    asked.forEach((r, k) => r.setAttribute('fill', k < guess ? lit : off));
    grip.setAttribute('transform', `translate(0 ${guess ? bottom + 4 - Math.ceil(guess / 10) * pitch : bottom + 4})`);
    number.textContent = `${amount(guess)}?`; range.value = String(guess); range.setAttribute('aria-valuetext', amount(guess)); slide.dataset.guess = String(guess);
    if (!touched) { touched = true; lock.hidden = false; skip.hidden = true; slide.classList.add('touched'); }
  };
  const reveal = (own = touched) => {
    const start = own ? guess : first, settle = Math.min(110, 500 / Math.max(1, now)), pace = Math.min(34, 2300 / Math.max(1, Math.abs(start - now))), over = Math.abs(start - now) * pace + 250;
    if (!calm) {
      final.forEach((r, k) => {
        const to = place(r).fill, was = k < start ? lit : off;
        /* A pile that grew fills up to where it is. */
        if (k >= start && k < now) r.animate([{ fill: off }, { fill: to }], { duration: 120, delay: 250 + (k - start) * pace, fill: 'backwards' });
        else if (k < now) r.animate([{ fill: was }, { fill: to }], { duration: 160, delay: over + k * settle, fill: 'backwards' });
        else if (k < start) r.animate([{ fill: lit }, { fill: off }], { duration: 90, delay: 250 + (start - 1 - k) * pace, fill: 'backwards' });
      });
      shown.style.setProperty('--wait', `${((over + now * settle) / 1000).toFixed(2)}s`);
    }
    if (own) {
      const at = Math.max(0, guess - 1), square = place(final[at]);
      tag(shown, square.y + square.h / 2, `You said ${each ? amount(guess).replace(' billion', 'B').replace(' million', 'M') : guess}`, at % 10 > (each ? 4 : 6), guess ? square : undefined);
    }
    finish(`${own ? `You said ${amount(guess)}. ` : ''}The answer is ${ask.answer ?? amount(now)}.`);
  };
  const area = make('div', { className: 'asker-area' }, box);
  /* A drag can start anywhere above the buttons, because a finger lands where the words are. */
  area.style.top = '0'; area.style.height = `${(1745 / H) * 100}%`;
  const spot = (e: PointerEvent) => { const r = slide.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; };
  /* On the squares, the one under the finger is the last one lit. From anywhere else, the guess moves as far as the finger. */
  let drag: { id: number; before: number; from: number; on: boolean } | null = null;
  const move = (e: PointerEvent) => {
    const { x, y } = spot(e);
    if (drag!.on) set(y > bottom ? 0 : Math.floor((bottom - y) / pitch) * 10 + Math.min(10, Math.max(1, Math.floor((x - edge) / pitch) + 1)));
    else if (touched || Math.abs(y - drag!.from) > 30) set(drag!.before - Math.round(((y - drag!.from) / pitch) * 10));
  };
  /* One finger guesses. A second one, or any finger on a page that is zoomed in, moves the page instead. A press that
     comes too soon was meant for the slide before. */
  area.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || (window.visualViewport?.scale ?? 1) > 1.05 || performance.now() - arrived < 700) return;
    const { y } = spot(e), on = y > top - 70 && y < bottom + 20;
    drag = { id: e.pointerId, before: guess, from: y, on };
    /* A tap beside the squares still moves through the story. */
    if (on) { e.stopPropagation(); area.setPointerCapture(e.pointerId); move(e); }
  });
  area.addEventListener('pointermove', (e) => { if (drag?.id === e.pointerId) move(e); });
  area.addEventListener('pointerup', () => { drag = null; });
  area.addEventListener('pointercancel', (e) => { if (drag?.id === e.pointerId) { if (touched) set(drag.before); drag = null; } });
  range.addEventListener('input', () => set(Number(range.value)));
  /* Enter is used up here. Left alone, the same press would go on to the button that gets the focus next. */
  range.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); reveal(true); } });
  lock.addEventListener('click', () => reveal(true)); skip.addEventListener('click', () => reveal(false));
  if (slide.dataset.guess !== undefined) set(Number(slide.dataset.guess));
  /* One row changes and changes back once, to show that it can. */
  else if (!calm && ask.start) hint = asked.slice(first, Math.ceil((first + 1) / 10) * 10).map((r) => r.animate([{ fill: off }, { fill: lit, offset: 0.35 }, { fill: lit, offset: 0.65 }, { fill: off }], { duration: 750, delay: 1100 }));
  else if (!calm) hint = asked.slice(-(all % 10 || 10)).map((r) => r.animate([{ fill: lit }, { fill: off, offset: 0.35 }, { fill: off, offset: 0.65 }, { fill: lit }], { duration: 750, delay: 1100 }));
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
