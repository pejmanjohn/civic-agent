/* A number to call, an address to look at before it is sent, or that nothing loaded, right on the page that somebody is on. The page
   knows all of it itself, so this works without a connection, and no page is added that "back" could lead to. */
import type { Answer } from '../country/answer.ts';
import { aloneHtml, calmHtml, helpHtml, helpNow, inSpanish, plainly, way } from '../country/help.ts';
import { choices } from '../country/answer.ts';
import { looksUp, lookHtml } from '../country/look.ts';
import { hasStreet } from '../country/typed.ts';
import { esc } from '../country/words.ts';
import { begin, still } from './screen.ts';

/** Whether a number to call can be seen. */
export const onScreen = () => [...document.querySelectorAll('.ans-calm, .ans-call, .ans-first')].some((e) => { const { top, bottom } = e.getBoundingClientRect(); return bottom > top && top >= 0 && bottom <= innerHeight; });
export const nothingHere = () => document.querySelector('.help-now')?.remove();
/** The numbers to call, from the moment somebody pressed Enter. Whatever comes back has them in the same place. */
export function calmHere(typed: string) {
  if (!document.querySelector('.help-now a[href^="tel:"]') || document.querySelector('.help-now .ans-look')) stand(calmHtml(inSpanish(typed)));
  if (!onScreen()) scrollTo({ top: 0, behavior: 'instant' });
}
function stand(html: string) {
  nothingHere();
  shown = undefined;
  const here = Object.assign(document.createElement('section'), { className: 'help-now wrap', innerHTML: html });
  /* Some pages draw their header inside the first section, and there it is above everything. */
  const top = document.querySelector('body > header');
  if (top) top.after(here); else document.body.prepend(here);
  return here;
}
/** What stands here, unless it is only the numbers to call. */
let shown: Answer | undefined;
/** Before the page is put away. An offer can stay, so that Back leads from an answer to it, but no number to call, no address, and no line
    that repeats a year or a ZIP code of theirs. */
export function leaveHere() {
  if (!shown || shown.help || shown.rest || shown.look || shown.first || shown.below) { nothingHere(); return; }
  document.querySelectorAll('.help-now :is(.ans-instead, .ans-q + .ans-line)').forEach((x) => x.remove());
}
/** A reply, under the header. `offered` gets the answer that an offer brought along, when somebody taps it. */
export async function sayHere(a: Answer, offered: (a: Answer) => void = () => {}) {
  if (!(a.help || a.rest || a.look || a.kind === 'choose' || a.link === '/address')) {
    const now = still(), whole = await import('./reply.ts').catch(() => undefined);
    if (!now()) return;
    if (whole) {
      const here = stand(whole.replyHtml(a));
      shown = a;
      here.addEventListener('click', (e) => { const n = (e.target as Element).closest<HTMLElement>('[data-offer]')?.dataset.offer, one = n && a.offers?.[+n]?.answer; if (one) { e.preventDefault(); offered(one); } });
      scrollTo({ top: 0, behavior: 'instant' });
      here.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
      return;
    }
  }
  const here = stand(a.help ? helpHtml(a, 'h2') : a.rest ? aloneHtml(a.es) : `${a.first ? `<aside class="ans-first">${esc(a.first.says)} <span>${a.first.ways.map((w) => way(w)).join(' ')}</span></aside>` : calmHtml(a.es)}${a.look ? lookHtml(a.question, a.look) : `<h2 class="ans-q" tabindex="-1">${esc(a.question)}</h2><p class="ans-line">${esc(a.say)}</p>${a.link ? `<p class="send-this"><a class="btn" href="${esc(a.link)}">${a.link === '/address' ? 'Type your address' : 'See more'}</a></p>` : ''}${choices(a)}`}`);
  shown = a;
  scrollTo({ top: 0, behavior: 'instant' });
  /* After a question back they type on, so the cursor stays in the box. */
  if (a.kind !== 'choose') here.querySelector<HTMLElement>('.ans-q, .ans-alone')?.focus({ preventScroll: true });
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
