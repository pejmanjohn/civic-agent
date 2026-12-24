/* The large box that finds any government in the country. */
import { combo } from './combo.ts';
import { places } from './places.ts';

/* Whatever is in the box also goes into the words for an agent, so they are right when somebody copies them instead. */
const box = document.querySelector<HTMLInputElement>('#your-place')!, prompt = document.querySelector('#prompt'), was = prompt?.textContent ?? '';
const fill = (name: string) => { if (prompt) prompt.textContent = name ? was.replace(/_{3,}/, name) : was; };
box.addEventListener('input', () => fill(box.value.trim().replace(/[^\p{L}\p{N} ,.'-]/gu, '').slice(0, 60)));

combo(box, {
  items: [], ask: places, pick: (hit) => { fill(hit.label); location.href = hit.href!; }, none: 'No place by that name. Try fewer letters, or add the state.',
});
