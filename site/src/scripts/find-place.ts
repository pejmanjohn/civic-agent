/* The large box that finds any government in the country. */
import { combo } from './combo.ts';
import { hint, none, places } from './places.ts';

/* Whatever is in the box also goes into the line for an agent, so it is right when somebody copies it instead. */
const box = document.querySelector<HTMLInputElement>('#your-place')!, prompt = document.querySelector('#prompt'), was = prompt?.textContent ?? '';
const fill = (name: string) => { if (prompt) prompt.textContent = was.replace('my town', name || 'my town'); };
box.addEventListener('input', () => fill(box.value.trim().replace(/[^\p{L}\p{N} ,.'-]/gu, '').slice(0, 60)));

combo(box, {
  items: [], ask: places, hint, pick: (hit) => { fill(hit.label); location.href = hit.href!; }, none,
});
