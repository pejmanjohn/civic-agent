/* Every form that sends an address. The pages work without this. With it, the numbers to call stand over the form for as long as it is
   looking, and a page never gives way to the browser's own when there is no connection. */
import { calmHtml, inSpanish } from '../country/help.ts';
import { onTurn, begin, opens } from './screen.ts';

/** Puts the form back as it was. */
let back = () => {};
onTurn(() => { back(); back = () => {}; });
const seen = (e: Element) => { const { top, bottom } = e.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; };
/** The numbers to call, right over the form, unless they are on the screen already. Then what happened, when there is something to say. */
function over(form: HTMLFormElement, typed: string, say = '') {
  form.previousElementSibling?.matches('.look-says') && form.previousElementSibling.remove();
  const calm = [...document.querySelectorAll('.ans-calm')].some(seen) ? '' : calmHtml(inSpanish(typed));
  if (calm || say) form.insertAdjacentHTML('beforebegin', `<div class="look-says" role="status">${calm}${say && `<p><b>${say}</b></p>`}</div>`);
}
const sure = new WeakSet<HTMLFormElement>();
document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement, button = (e.submitter ?? form.querySelector('button')) as HTMLButtonElement;
  if (form.getAttribute('action') !== '/address') return;
  if (sure.delete(form)) { opens(); return; }
  const typed = button.value || form.querySelector<HTMLInputElement>('[name=address]')!.value;
  over(form, typed);
  /* An old browser sends it at once. */
  if (!form.requestSubmit) { opens(); return; }
  e.preventDefault();
  const now = begin(), said = button.textContent!;
  form.classList.add('busy');
  if (!button.value) button.textContent = 'Looking it up';
  back = () => { form.classList.remove('busy'); if (!button.value) button.textContent = said; };
  /* Asks first whether anybody is there. The browser has a page of its own for a dead connection, and no number stands on it. */
  fetch('/where', { cache: 'no-store', signal: AbortSignal.timeout?.(8000) }).then(() => { if (now()) { sure.add(form); form.requestSubmit(e.submitter); } }, () => { if (now()) { back(); over(form, typed, 'That didn’t load. Check your connection, and try again.'); } });
});
/* Back from the list, the browser shows the page as it was left. */
addEventListener('pageshow', () => { back(); document.querySelectorAll('.look-says').forEach((x) => x.remove()); });
