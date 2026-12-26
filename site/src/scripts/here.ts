/* A number to call, an address to look at before it is sent, or that nothing loaded, right on the page that somebody is on. The page
   knows all of it itself, so this works without a connection, and no page is added that "back" could lead to. */
import type { Answer } from '../country/answer.ts';
import { calmHtml, helpHtml, helpNow, inSpanish, plainly, way } from '../country/help.ts';
import { choices } from '../country/answer.ts';
import { looksUp, lookHtml } from '../country/look.ts';
import { hasStreet } from '../country/typed.ts';
import { esc } from '../country/words.ts';
import { calmOver, onScreen } from './calm.ts';
import { begin } from './screen.ts';

export const nothingHere = () => document.querySelector('.help-now')?.remove();
/** The numbers to call, from the moment somebody pressed Enter. Whatever comes back has them in the same place. */
export function calmHere(typed: string) {
  if (!document.querySelector('.help-now a[href^="tel:"]') || document.querySelector('.help-now .ans-look')) stand(calmHtml(inSpanish(typed)));
  if (!onScreen()) scrollTo({ top: 0, behavior: 'instant' });
}
function stand(html: string) {
  nothingHere();
  return onTop(Object.assign(document.createElement('section'), { className: 'help-now wrap', innerHTML: html }));
}
/** Right under the header. Some pages draw theirs inside the first section, and there it is above everything. */
export function onTop<T extends Element>(e: T): T {
  const top = document.querySelector('body > header');
  if (top) top.after(e); else document.body.prepend(e);
  return e;
}
export function sayHere(a: Answer) {
  const here = stand(a.help ? helpHtml(a, 'h2') : `${a.first ? `<aside class="ans-first">${esc(a.first.says)} <span>${a.first.ways.map((w) => way(w)).join(' ')}</span></aside>` : calmHtml(a.es)}${a.look ? lookHtml(a.question, a.look) : `<h2 class="ans-q" tabindex="-1">${esc(a.question)}</h2><p class="ans-line">${esc(a.say)}</p>${a.link ? `<p class="send-this"><a class="btn" href="${esc(a.link)}">${a.link === '/address' ? 'Type your address' : 'See more'}</a></p>` : ''}${choices(a)}`}`);
  scrollTo({ top: 0, behavior: 'instant' });
  /* After a question back they type on, so the cursor stays in the box. */
  if (a.kind !== 'choose') here.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
}

/* ---------- the boxes that are for something else ---------- */

/** An address is somebody's home, and a cry for help is no town, whatever box it is typed into. */
export const notForHere = (typed: string) => hasStreet(typed) || !!plainly(typed);
/** Hands the words to the page's own box, which listens to all of them. When there is none, the page still knows an address and the plainest
    cries for help itself. Says whether somebody took them. */
export function hearOut(from: HTMLInputElement, typed: string): boolean {
  const main = [...document.querySelectorAll<HTMLInputElement>('input[data-asks]')].find((x) => x !== from && !x.readOnly), need = plainly(typed), said = need ? helpNow(need, inSpanish(typed)) : looksUp(typed);
  if (!main && (!said || from.dataset.asks !== undefined)) return false;
  from.value = '';
  if (main) {
    main.focus();
    main.value = typed;
    main.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  } else { begin(); from.blur(); sayHere(said!); }
  return true;
}
/** Every other box of a page: a link to send, the numbers of a bill. A list and the search for a company have a place of their own for this. */
export function hearEverywhere() {
  addEventListener('keydown', (e) => {
    const box = e.target as HTMLInputElement, typed = box.value?.trim();
    if (e.key !== 'Enter' || !typed || !box.matches('input:is([type=text], [type=search]):not([role=combobox], [name=address])')) return;
    if (notForHere(typed) && hearOut(box, typed)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (/\p{L}/u.test(typed) && !box.matches('[data-find], [type=search]')) calmOver(box.closest('form') ?? box, typed);
  }, true);
}
