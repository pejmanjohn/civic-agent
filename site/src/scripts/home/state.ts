/* The state the reader seems to be in, or the one they picked, in words and as a shape. The chart listens to the same event. */
import { STATE } from '../../charts/say.ts';
import { outline } from './map.ts';

const said = JSON.parse(document.querySelector('#yours-data')!.textContent!) as Record<string, [name: string, say: string]>, holder = document.querySelector<HTMLElement>('#outline1')!, shape = holder.querySelector('svg')!;

document.addEventListener(STATE, (e) => {
  const state = (e as CustomEvent<string>).detail, [name, say] = said[state] ?? [];
  outline(state);
  const link = document.querySelector<HTMLElement>(`#m-${CSS.escape(state)}`)?.parentElement;
  document.querySelector('#dim-in')!.textContent = link && link.dataset.bright === undefined ? `, like ${link.dataset.name}` : '';
  if (!name || !say) return;
  document.querySelector('#yours-in')!.textContent = ` in ${name}`;
  /* Three states spend less than they did after inflation, and in two the reading scores went up. Eighth-grade math fell in every state. */
  const up = /reading scores rose/.test(say), chance = /reading scores rose[^.]*chance/.test(say);
  document.querySelector('#yours-more')!.textContent = /spending per student in [^%]*? rose/.test(say) ? 'We spend more on schools.' : '';
  document.querySelector('#yours-a')!.textContent = chance ? 'Not clearly.' : up ? 'In fourth-grade reading, yes. In eighth-grade math, no.' : 'Not on the national test.';
  /* The dollars are blue, and how far things moved is heavy. */
  document.querySelector('#yours-say')!.replaceChildren(...say.split(/(\*\*[^*]+\*\*|\b\d+(?:%| points?)|\b(?:rose|fell) \d+(?=\.))/).map((part) => (part.startsWith('**') ? Object.assign(document.createElement('span'), { className: 'n', textContent: part.slice(2, -2) }) : /^(?:\d|rose|fell)/.test(part) ? Object.assign(document.createElement('b'), { textContent: part }) : part)));
  const from = document.querySelector<SVGPathElement>(`#m-${CSS.escape(state)}`), to = shape.querySelector('path')!;
  if (!from) return;
  const { x, y, width, height } = from.getBBox(), pad = Math.max(width, height) * 0.02;
  to.setAttribute('d', from.getAttribute('d')!);
  shape.setAttribute('viewBox', [x - pad, y - pad, width + 2 * pad, height + 2 * pad].map((v) => v.toFixed(1)).join(' '));
  holder.hidden = false;
});
