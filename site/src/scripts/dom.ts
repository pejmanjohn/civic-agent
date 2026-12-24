/* Small helpers for scripts that write words into a page. */
import type { Part } from '../lib/text.ts';
import { TOGETHER } from '../lib/format.ts';

/** Text as nodes, with years such as 2025-26 kept on one line. The build does the same in middleware.ts. */
export function wordsIn(text: string): (Node | string)[] {
  const out: (Node | string)[] = [];
  let at = 0;
  for (const m of text.matchAll(TOGETHER)) {
    const words = m[0].startsWith('$') ? m[0].replace(' ', '\u00a0') : Object.assign(document.createElement('span'), { className: 'nb', textContent: m[0] });
    out.push(text.slice(at, m.index), words);
    at = m.index + m[0].length;
  }
  return [...out, text.slice(at)];
}

/** An answer, with its number in blue. */
export function say(node: Element, parts: Part[]) {
  node.replaceChildren(...parts.flatMap((p) => {
    if (!p.n) return wordsIn(p.text);
    const number = Object.assign(document.createElement('span'), { className: 'n' });
    number.append(...wordsIn(p.text));
    return [number];
  }));
}
