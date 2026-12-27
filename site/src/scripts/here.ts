/* A number to call, an address to look at before it is sent, or that nothing loaded, right on the page that somebody is on. The page
   knows all of it itself, so this works without a connection, and no page is added that "back" could lead to. */
import type { Answer } from '../country/answer.ts';
import { calmHtml, helpHtml, helpNow, inSpanish, plainly, way } from '../country/help.ts';
import { choices } from '../country/answer.ts';
import { looksUp, lookHtml } from '../country/look.ts';
import { hasStreet } from '../country/typed.ts';
import { esc } from '../country/words.ts';
import { begin } from './screen.ts';
import { lineStood, withStood } from './stood.ts';

/** Whether a number to call can be seen. */
export const onScreen = () => [...document.querySelectorAll('.ans-calm, .ans-call, .ans-first')].some((e) => { const { top, bottom } = e.getBoundingClientRect(); return bottom > top && top >= 0 && bottom <= innerHeight; });
export const nothingHere = () => document.querySelector('.help-now')?.remove();
/** The numbers to call, from the moment somebody pressed Enter. Whatever comes back has them in the same place. */
export function calmHere(typed: string) {
  if (!document.querySelector('.help-now a[href^="tel:"]') || document.querySelector('.help-now .ans-look')) stand(lineStood() || calmHtml(inSpanish(typed)));
  if (!onScreen()) scrollTo({ top: 0, behavior: 'instant' });
}
function stand(html: string) {
  nothingHere();
  const here = Object.assign(document.createElement('section'), { className: 'help-now wrap', innerHTML: html });
  /* Some pages draw their header inside the first section, and there it is above everything. */
  const top = document.querySelector('body > header');
  if (top) top.after(here); else document.body.prepend(here);
  return here;
}
/** What we know that we don't have. Where nothing of ours is what they asked, it comes before what we do have. */
const gap = ({ lacks }: Answer) => (lacks ? `<p class="ans-line">We don’t have this yet: <a href="${esc(lacks.link)}" data-ask>${esc(lacks.question)}</a></p>` : '');
/** The questions we can answer. */
const offers = (a: Answer) => `${a.offers?.length ? `<ul class="ans-which">${a.offers.map((o) => `<li><a href="${esc(o.link)}" data-ask>${esc(o.question)}</a></li>`).join('')}</ul>` : ''}${a.none ? '' : gap(a)}`;
/** Says what is on the screen then, because a number to call that stood here before stays. */
export function sayHere(reply: Answer): Answer {
  const a = withStood(reply);
  const here = stand(a.help ? helpHtml(a, 'h2') : `${a.first ? `<aside class="ans-first">${esc(a.first.says)} <span>${a.first.ways.map((w) => way(w)).join(' ')}</span></aside>` : lineStood() || calmHtml(a.es)}${a.look ? lookHtml(a.question, a.look) : `<h2 class="ans-q" tabindex="-1">${esc(a.question)}</h2>${a.none ? gap(a) : ''}${a.say && `<p class="ans-line">${esc(a.say.replaceAll('**', ''))}</p>`}${offers(a)}${a.link ? `<p class="send-this"><a class="btn" href="${esc(a.link)}">${a.link === '/address' ? 'Type your address' : 'See more'}</a></p>` : ''}${a.kind === 'unsure' && a.choose?.length && a.place ? `<p class="ans-line">Not ${esc(a.place.name)}?</p>` : ''}${choices(a)}`}`);
  scrollTo({ top: 0, behavior: 'instant' });
  /* After a question back they type on, so the cursor stays in the box. */
  if (a.kind !== 'choose') here.querySelector<HTMLElement>('.ans-q')?.focus({ preventScroll: true });
  return a;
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
