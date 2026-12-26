/* Somebody typed an address into a box. Nobody can tell for sure which words belong to it, so nothing is sent before they saw what it
   would be: this screen shows the text letter by letter, under the numbers to call, and waits for a tap. The box draws it, and so does
   the Worker, for what it won't send by itself. No Node, no page and no database here. */
import type { Answer } from './answer.ts';
import { inSpanish } from './help.ts';
import { homeIn, LONGEST, postBox } from './typed.ts';
import { esc } from './words.ts';

/** Goes with the form when somebody saw the text. Then the Worker takes it whole, and never cuts it. */
export const SEEN = 'seen';
const SENDS = 'We send this to the Census Bureau, and keep nothing.';

/** The screen for what somebody typed, when there is an address in it. */
export function looksUp(typed: string): Answer | undefined {
  const look = homeIn(typed), es = inSpanish(typed) && { es: true as const };
  if (!look) return undefined;
  if (postBox(look)) return { kind: 'place', question: 'A post office box isn’t where you live.', say: 'Try the street address of your home.', link: '/address', ...es, more: [] };
  if (look.length > LONGEST) return { kind: 'place', question: 'Who decides things at your address?', say: 'Type only the address there: number, street, town, state.', link: '/address', ...es, more: [] };
  return { kind: 'place', question: 'Look up who decides at this address?', say: '', look, ...es, more: [] };
}
const form = (text: string, buttons: string) => `<p class="look-at">${esc(text)}</p><form class="look" method="post" action="/address" autocomplete="off"><input type="hidden" name="address" value="${esc(text)}"><input type="hidden" name="${SEEN}" value="yes">${buttons}</form>`;
export const lookHtml = (question: string, text: string, level = 'h2') => `<div class="ans ans-look" data-kind="place"><${level} class="ans-q" tabindex="-1">${esc(question)}</${level}>${form(text, '<button class="btn">Look it up</button> <button type="button" class="plain" data-retype>Change it</button>')}<p class="ans-line">${SENDS}</p></div>`;
/** On the page for addresses, for what doesn't look like one to us. The field under it holds the same text, to change it. */
export const asItStands = (text: string) => `<div class="ans-look">${form(text, '<button class="btn">It is only an address. Look it up as it stands</button>')}<p class="ans-line">${SENDS}</p></div>`;
