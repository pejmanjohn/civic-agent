/* The large box that finds any government in the country. */
import { combo } from './combo.ts';
import { hint, none, places } from './places.ts';
import { leave } from './screen.ts';

/* On a page with a line for an agent, the place goes into that line and the reader stays there. Elsewhere it opens its page. */
const box = document.querySelector<HTMLInputElement>('#your-place')!, prompt = document.querySelector('#prompt'), was = prompt?.textContent ?? '';
const mine = document.querySelector<HTMLInputElement>('#prompt-box [value=mine]');
const fill = (name: string) => { if (!prompt) return; prompt.textContent = was.replace('my town', name || 'my town'); if (name && mine) mine.checked = true; };
box.addEventListener('input', () => fill(box.value.trim().replace(/[^\p{L}\p{N} ,.'-]/gu, '').slice(0, 60)));

combo(box, {
  items: [], ask: places, hint, pick: (hit) => { if (!prompt) { leave(hit.href!); return; } fill(hit.label); box.value = hit.label; box.blur(); }, none,
});
