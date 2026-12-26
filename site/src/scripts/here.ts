/* A number to call, an address to look at before it is sent, or that nothing loaded, right on the page that somebody is on. The page
   knows all of it itself, so this works without a connection, and no page is added that "back" could lead to. */
import type { Answer } from '../country/answer.ts';
import { calmHtml, helpHtml, helpNow, inSpanish, plainly, way } from '../country/help.ts';
import { looksUp, lookHtml } from '../country/look.ts';
import { homeIn } from '../country/typed.ts';
import { esc } from '../country/words.ts';
import { begin } from './screen.ts';

export const nothingHere = () => document.querySelector('.help-now')?.remove();
export function sayHere(a: Answer) {
  nothingHere();
  const here = document.createElement('section');
  here.className = 'help-now wrap';
  here.innerHTML = a.help ? helpHtml(a, 'h2') : `${a.first ? `<aside class="ans-first">${esc(a.first.says)} <span>${a.first.ways.map((w) => way(w)).join(' ')}</span></aside>` : calmHtml(a.es)}${a.look ? lookHtml(a.question, a.look) : `<h2 class="ans-q" tabindex="-1">${esc(a.question)}</h2><p class="ans-line">${esc(a.say)}</p>${a.link ? `<p class="send-this"><a class="btn" href="${esc(a.link)}">${a.link === '/address' ? 'Type your address' : 'See more'}</a></p>` : ''}`}`;
  /* A story draws its header inside its first section. */
  const top = document.querySelector('body > header');
  if (top) top.after(here); else document.body.prepend(here);
  scrollTo({ top: 0, behavior: 'instant' });
  here.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
}

/* ---------- the boxes that are for something else ---------- */

/** An address is somebody's home, and a cry for help is no town, whatever box it is typed into. */
export const notForHere = (typed: string) => !!homeIn(typed) || !!plainly(typed);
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
/** Every box of a page that isn't a list of places: a search for a company, a link to send, the numbers of a bill. */
export function hearEverywhere() {
  const caught = (e: Event, boxes: Element[]) => {
    for (const box of boxes) if (box.matches('input:is([type=text], [type=search]):not([role=combobox], [data-asks], [name=address])') && notForHere((box as HTMLInputElement).value) && hearOut(box as HTMLInputElement, (box as HTMLInputElement).value.trim())) { e.preventDefault(); e.stopImmediatePropagation(); return; }
  };
  addEventListener('keydown', (e) => { if (e.key === 'Enter') caught(e, [e.target as Element]); }, true);
  addEventListener('submit', (e) => caught(e, [...(e.target as HTMLFormElement).elements]), true);
}
