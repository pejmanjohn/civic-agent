/* The numbers to call stand on the screen from the moment somebody presses Enter, in every box and whatever they typed, until an answer
   or a page stands there. So nobody has to understand it first, and no answer has to come. */
import { calmHtml, inSpanish } from '../country/help.ts';

const seen = (e: Element) => { const { top, bottom } = e.getBoundingClientRect(); return bottom > top && top >= 0 && bottom <= innerHeight; };
export const onScreen = () => [...document.querySelectorAll('.ans-calm, .ans-call, .ans-first')].some(seen);
/** Right over a form, unless they are on the screen already. Then what happened, when there is something to say. */
export function calmOver(form: Element, typed: string, say = '') {
  if (form.previousElementSibling?.matches('.look-says')) form.previousElementSibling.remove();
  const calm = onScreen() ? '' : calmHtml(inSpanish(typed));
  if (!calm && !say) return;
  form.insertAdjacentHTML('beforebegin', `<div class="look-says" role="status">${calm}</div>`);
  if (say) form.previousElementSibling!.append(Object.assign(document.createElement('p'), { textContent: say }));
}
