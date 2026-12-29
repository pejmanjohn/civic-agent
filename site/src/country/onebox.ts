/* The one box for helping. A tab for each line, the line, and one button: Copy on a computer, and on a phone a button that
   sends it to one. It stands on the home page, on /build, on a place's page and on the page for what we don't have, so
   nobody meets two sets of instructions. The Worker and the browser draw it too: no Node, no Astro and no database here.
   Without a script the tabs still work. */
import { ADDS, ANY, esc, HOW_LONG, KEEP } from './words.ts';

const buttons = (id: string) => `<button type="button" class="ob-near" data-copy="#${id}"><span data-words>Copy</span></button><button type="button" class="ob-far" data-send="#${id}"><span data-words>Send it to myself</span></button>`;

/** The choice is above this box on a place’s page. */
export function oneLine(id: string, line: string): string {
  return `<div class="onebox"><div class="ob"><div class="ob-in"><pre id="${id}">${esc(line)}</pre>${buttons(id)}</div></div><p class="ob-say">${esc(ADDS)}</p></div>`;
}

interface Box { /** One word, different for each box on a page. */ id?: string; /** What the first tab says: "My town", or the place itself. */ tab?: string; /** What the first tab copies. */ line?: string }
export function oneBox({ id = 'prompt', tab = 'One record', line = ANY }: Box = {}): string {
  const lines = [{ is: 'mine', tab, line, says: ADDS }, { is: 'most', tab: 'Keep going', line: KEEP, says: HOW_LONG }];
  const both = (each: (l: (typeof lines)[number], i: number) => string) => lines.map(each).join('');
  return `<div class="onebox" id="${id}-box"><div class="ob"><div class="ob-tabs" role="radiogroup" aria-label="What to add">${both((l, i) => `<label><input type="radio" name="${id}-for" value="${l.is}"${i ? '' : ' checked'} /><span>${esc(l.tab)}</span></label>`)}</div>
<div class="ob-in">${both((l) => `<pre class="ob-${l.is}"${l.is === 'mine' ? ` id="${id}"` : ''}>${esc(l.line)}</pre>`)}${buttons(id + '-box')}</div></div>
${both((l) => `<p class="ob-say ob-${l.is}">${esc(l.says)}</p>`)}</div>`;
}
