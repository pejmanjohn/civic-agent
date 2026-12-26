/* A number to call, or that nothing loaded, right on the page that somebody is on. The page knows the numbers itself, so this
   works without a connection, and no page is added that "back" could lead to. */
import type { Answer } from '../country/answer.ts';
import { aloneHtml, calmHtml, helpHtml } from '../country/help.ts';
import { esc } from '../country/words.ts';

export const nothingHere = () => document.querySelector('.help-now')?.remove();
export function sayHere(a: Answer) {
  nothingHere();
  const here = document.createElement('section');
  here.className = 'help-now wrap';
  here.innerHTML = a.help ? helpHtml(a, 'h2') : a.rest ? aloneHtml(a.es) : `${calmHtml(a.es)}<h2 class="ans-q" tabindex="-1">${esc(a.question)}</h2><p class="ans-line">${esc(a.say)}</p>`;
  /* A story draws its header inside its first section. */
  const top = document.querySelector('body > header');
  if (top) top.after(here); else document.body.prepend(here);
  scrollTo({ top: 0, behavior: 'instant' });
  here.querySelector<HTMLElement>('.ans-q, .ans-alone')?.focus({ preventScroll: true });
}
