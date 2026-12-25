/* "Share this", for an answer and for a place, and the address of an answer. On a phone it opens the phone's own sheet. On a
   computer it copies the words and the address, and shows what was copied. scripts/site.ts does that for every button here.
   No Node, no Astro and no database, because the browser and the Worker draw it. */
import { esc } from './words.ts';

/** Where an answer is: linkTo('oh/toledo', 'crime') is /oh/toledo/ask/crime. The subjects are in mcp/src/asks.ts. */
export const linkTo = (place: string, subject: string) => `/${place}/ask/${subject}`;
/** The button. `link` is an address of ours, `text` is what goes with it: the answer whole, and what it stands beside. `label` when
    "Share this" isn't what to call it. */
export const sendThis = ({ link, title, text, label = 'Share this' }: { link: string; title: string; text: string; label?: string }) => `<p class="send-this"><button type="button" class="btn" data-share="${esc(link)}" data-title="${esc(title)}" data-text="${esc(text)}"><span data-words>${esc(label)}</span></button></p>`;
