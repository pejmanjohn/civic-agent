/* What stands under "Why is my property tax going up?": who is on the bill and how much more each one charges, what to look for on
   one's own two bills, and the five years before. The Worker sends it and the browser draws it: no Node, no Astro, no database. */
import { mineHtml, type Mine } from './my-bill.ts';
import { esc, marked } from './words.ts';

export interface Rise {
  /** What the changes are of: the tax rate, or all that is charged, where the state prints no rate that stands on a bill. */
  of?: 'rate' | 'levy'; was?: string; now?: string; dollar?: string;
  /** `change` is 0.14 for 14% more, and nothing where nobody can say it. `cents` is the part of each dollar. */
  rows?: { name: string; change?: number; cents?: number; /** When it isn't everybody's: "2025-26". */ year?: string; /** Some homes here pay another district. */ some?: true; /** Its own rate for each $100, last year and this year, where it is a part of a printed one. */ rate?: [number, number]; /** What it charged in both years: "$8.1 million and then $10.3 million". */ paid?: string }[];
  /** What somebody asks themselves with two bills on the table, and the two things to look for. */
  /** Two boxes for two bills. What somebody types there stays on their screen. */
  mine?: Mine;
  /** What follows for one bill, or what somebody has to know about the number: right under the answer. */
  note?: string; ask: string; home: { what: string; say: string; /** Our own page where somebody can help with what is missing. */ help?: string; /** Our own page that says it at length. */ see?: { say: string; href: string } }[];
  /** One tap away: the five years before, or what little we know where the rates are missing. */
  more?: { what: string; say: string };
  /** Who counted each part of it, for "How we know". */
  how?: string;
}
/** The same thing as the engine writes it on a place, with the numbers behind the words. */
export interface RiseFact {
  /** So many letters of the fact's `say` are the answer, and the rest is about the five years before. */
  lead: number;
  /** So many with what belongs to it. */
  note: number;
  rates?: { of: 'rate' | 'levy'; was: string; now: string; whole?: number; /** Both whole rates for each $100, where the state prints one for everybody. */ printed?: [number, number]; /** Of everything taxed here together. */ value?: number; later?: true; /** The bill year that the cents are of, when it isn't `now`. */ dollar?: string; /** Who prints them. */ by?: string; rows: NonNullable<Rise['rows']> };
  school?: { name: string; change: number; was: string; now: string; beside: string };
  bill?: { way: 'more' | 'about' | 'less' | 'fell' | 'same' | 'limit'; was: number | null; now: number | null; alone?: number; of?: string; why?: 'small' | 'land' };
}

/** "up 14%", "down 8%". Under one percent nobody sees it on a bill. */
export const moved = (change?: number) => (change === undefined ? 'unknown' : Math.abs(change) < 0.01 ? 'about the same' : `${change > 0 ? 'up' : 'down'} ${Math.round(Math.abs(change) * 100)}%`);

export function riseHtml(r: Rise): string {
  const rows = r.rows ?? [], cents = rows.some((x) => x.cents), left = 100 - rows.reduce((n, x) => n + (x.cents ?? 0), 0);
  const head = `<tr><th scope="col">On the bill</th>${cents ? `<th scope="col">Of each tax dollar${r.dollar ? ` in ${esc(r.dollar)}` : ''}</th>` : ''}<th scope="col">${r.of === 'levy' ? 'Charges' : 'Tax rate'} since ${esc(r.was ?? '')}</th></tr>`;
  const row = (x: (typeof rows)[number]) => `<tr><th scope="row">${esc(x.name)}${x.some ? '<small>Not for every home</small>' : ''}</th>${cents ? `<td>${x.cents ? `${x.cents}¢` : ''}</td>` : ''}<td${Math.abs(x.change ?? 0) < 0.01 ? '' : ` class="${x.change! > 0 ? 'up' : 'down'}"`}>${moved(x.change)}</td></tr>`;
  const table = rows.length > 1 || cents ? `<table class="rise-who"><thead>${head}</thead><tbody>${rows.map(row).join('')}${cents && left > 0 ? `<tr class="rest"><th scope="row">Others</th><td>${left}¢</td><td>unknown</td></tr>` : ''}</tbody></table>` : '';
  const home = `<div class="rise-home"><p class="ans-h">${esc(r.ask)}</p><ul>${r.home.map((h) => `<li><b>${esc(h.what)}</b> ${esc(h.say)}${h.help && /^\/(?!\/)/.test(h.help) ? ` <a href="${esc(h.help)}">Help us get the answer</a>` : ''}${h.see && /^\/(?!\/)/.test(h.see.href) ? ` <a href="${esc(h.see.href)}">${esc(h.see.say)}</a>` : ''}</li>`).join('')}</ul></div>`;
  return `<section class="rise">${r.note ? `<p>${marked(r.note)}</p>` : ''}${r.mine ? mineHtml(r.mine) : ''}${table}${home}${r.more ? `<details class="ans-how"><summary>${esc(r.more.what)}</summary><p>${marked(r.more.say)}</p></details>` : ''}</section>`;
}
