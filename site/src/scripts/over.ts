/* The form for an address. The browser sends it by itself in the same moment, so nothing can change on the way, and the list is a page of
   its own. The page works without this. */
import { calmHtml, inSpanish } from '../country/help.ts';
import { onScreen } from './here.ts';
import { begin, onTurn, opens } from './screen.ts';

/** Puts the form back as it was. */
let back = () => {};
onTurn(() => { back(); back = () => {}; });
document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement, button = (e.submitter ?? form.querySelector('button')) as HTMLButtonElement | null;
  if (form.getAttribute('action') !== '/address' || !button) return;
  begin();
  opens();
  /* The numbers to call stand there while it is looking. */
  if (!onScreen()) form.insertAdjacentHTML('beforebegin', `<div class="look-says">${calmHtml(inSpanish(button.value || form.querySelector<HTMLInputElement>('[name=address]')!.value))}</div>`);
  const said = button.textContent;
  form.classList.add('busy');
  if (!button.value) button.textContent = 'Looking it up';
  back = () => { form.classList.remove('busy'); button.textContent = said; document.querySelectorAll('.look-says').forEach((x) => x.remove()); };
});
/* Back from the list, the browser shows the page as it was left. */
addEventListener('pageshow', () => back());
