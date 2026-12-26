/* One counter for the page. Whatever somebody does begins a new turn: a question, a tap, the way back. Whoever waited for something,
   an answer, a list or an error, asks whether it is still the same turn before it changes the screen. So nothing older ever replaces
   something newer, in whatever order it comes. A page that is on its way is as late as any answer, so a new turn stops it, too. */

/** Says whether nothing newer has begun since. */
export type Still = () => boolean;
/** An order of things. The screen has the one below. A part of a page that can't stand in the way of an answer, such as a chart or the
    map, has one of its own. */
export function order() {
  let turn = 0;
  const still = (): Still => { const mine = turn; return () => mine === turn; };
  return { still, begin: (): Still => { turn++; return still(); } };
}
const screen = order(), ends: (() => void)[] = [];
/** A page of ours was asked for, and isn't there yet. */
let opening = false;
/** A name that nothing else has, also not after the page was loaded again. The way back keeps it, and finds one reply by it or none. It has only
    letters, so it never looks like a number that somebody typed. */
const letters = (n: number) => String(n).replace(/\d/g, (d) => 'abcdefghij'[+d]), since = letters(Date.now());
let count = 0;
export const newName = () => `${since}-${letters(count++)}`;
/** For what belongs to the turn that is there now, such as the list under a box. */
export const still = screen.still;
/** Somebody does something new. */
export function begin(): Still {
  const now = screen.begin();
  /* This also ends every request that is on its way, so it never runs when no page is. */
  if (opening) { opening = false; stop(); }
  for (const end of ends) end();
  return now;
}
/** Runs when a new turn begins, for what only the old one said: "Looking", on a button. */
export const onTurn = (end: () => void) => { ends.push(end); };
/** The browser itself is opening a page, for a form. */
export const opens = () => { opening = true; };
/** Opens a page. What it returns never comes, so whoever waits for it stays as it is until the page is gone. */
export function leave(to: string): Promise<never> { begin(); opening = true; location.href = to; return new Promise(() => {}); }

/** The first thing somebody does is a turn of its own. What the page only guessed, such as the reader's state, comes too late after it. */
const FIRST = ['pointerdown', 'keydown', 'input'] as const;
const touched = () => { for (const e of FIRST) removeEventListener(e, touched, true); begin(); };
for (const e of FIRST) addEventListener(e, touched, true);

/** A tap on something that leads on. One that opens another window changes nothing here. */
const tapped = (e: MouseEvent) => (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ? null : ((e.target as Element | null)?.closest?.('a[href]:not([target="_blank"], [download]), [data-subject], [data-change], [data-blank], [data-retype]') ?? null));
addEventListener('click', (e) => { if (tapped(e)) begin(); }, true);
addEventListener('click', (e) => { const to = tapped(e)?.getAttribute('href'); if (to && !e.defaultPrevented && !/^(?:#|[a-z]+:(?!\/))/i.test(to)) opening = true; });
/* These come first, because every script with something to say about them loads this one before. */
addEventListener('popstate', () => { begin(); }, true);
addEventListener('pagehide', () => { opening = false; begin(); }, true);
