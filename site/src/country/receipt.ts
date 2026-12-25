/* The receipt: where a place's property tax goes, as a slip from a till. The words and numbers are finished by
   engine/receipts.py. Here they are only printed: on the page, in the Worker and in the share picture. No Node, no Astro and no database here. */
import type { Fact, View } from './types.ts';
import { esc } from './words.ts';

export interface Line { name: string; who: string; amount: number; cents: number; hall?: true }
export interface Receipt {
  /** A town divides its own bill. A county divides $100, and never says "your bill". */
  of: 'town' | 'county' | 'state'; /** Dollars spent for each resident, in place of tax. */ spends?: true; /** The bill is what homeowners told the Census Bureau, not the state's own average. */ estimate?: true; total: number; each: string; lines: Line[]; foot: string; /** One line at the foot of the paper. */ small: string; /** How the numbers were worked out, behind one tap. */ how?: string; by: string; year: string; url: string;
  /** For a town, the middle one of the towns like it in its state. For a county, all of its state together. */
  beside?: { who: string; n: number; middle: number } | { who: string; whole: number };
}
/** The paper itself: whose it is, what it asks, and the numbers. Without numbers there is none. */
export interface Slip { name: string; state: string; question: string; receipt: Receipt; /** The town that was asked about, when the slip is its county's or its state's. */ asked?: string }

const paper = (facts: Fact[], id: 'receipt' | 'who-spends') => facts.find((f) => f.id === id)?.receipt;

/** The slip of a city, a town or a county: its own, or else its county's, or else its state's. Other kinds of places have none. */
export function slipOf({ card, facts, stateName, counties, countySlips, stateSlip }: Pick<View, 'card' | 'facts' | 'stateName' | 'counties' | 'countySlips' | 'stateSlip'>): Slip | undefined {
  if (!['city', 'town', 'county'].includes(card.kind)) return undefined;
  const own = paper(facts, 'receipt'), county = paper(countySlips, 'receipt'), state = stateSlip?.receipt, theirs = { asked: card.name, question: 'Where does property tax go?' };
  if (own) return { name: card.name, state: stateName, receipt: own, question: card.kind === 'county' ? 'Where does property tax go here?' : 'Where does my property tax go?' };
  if (county) return { ...theirs, name: counties[0]?.name ?? card.name, state: stateName, receipt: county };
  return state && { ...theirs, name: stateName, state: '', receipt: state };
}

export const money = (r: Receipt, v: number) => (r.total === 100 && !r.spends ? `$${v.toFixed(2)}` : `$${v.toLocaleString('en-US')}`);
/** A county's number is easily quoted as its largest city's, so the slip says whose it is. */
export const whose = (s: Slip) => (s.receipt.of !== 'town' && !s.receipt.spends ? `In all of ${s.name}, ${/^City /.test(s.receipt.foot) ? 'c' + s.receipt.foot.slice(1) : s.receipt.foot}` : s.receipt.foot);
/** "City hall got **11 cents** of every dollar." */
const footed = (foot: string) => esc(foot).replace(/less than a cent|every cent|nothing|\d+ cents?/, '<b>$&</b>');
/** One bar for each cent, in the order of the lines. True is city hall's. */
export const bars = (r: Receipt): boolean[] => r.lines.flatMap((l) => Array<boolean>(l.cents).fill(!!l.hall));
function barcode(r: Receipt): string {
  const all = bars(r), path = (hot: boolean) => all.map((h, i) => (h === hot ? `M${i * 3} 0h2v${hot ? 40 : 34}h-2z` : '')).join('');
  return `<svg class="slip-code" viewBox="0 0 299 40" preserveAspectRatio="none" aria-hidden="true"><path d="${path(false)}"/>${all.includes(true) ? `<path class="hot" d="${path(true)}"/>` : ''}</svg>`;
}

/** The second slip: who spends the money there. The county's, on the page of its cities and towns too. */
export function spendsOf({ card, facts, stateName, counties, countySlips }: Pick<View, 'card' | 'facts' | 'stateName' | 'counties' | 'countySlips'>): Slip | undefined {
  const mine = card.kind === 'county', receipt = paper(mine ? facts : countySlips, 'who-spends');
  return receipt && { name: mine ? card.name : counties[0]?.name ?? '', state: stateName, receipt, question: 'Who spends the money where I live?' };
}

/** The slip as HTML. Each part has its place in the line, for a printer that prints one after the other. */
export function slip(s: Slip): string {
  const r = s.receipt;
  let n = 0;
  const at = () => `style="--i:${n++}"`, first = at();
  const lines = r.lines.map((l) => `<li ${at()}${l.hall ? ' class="hall"' : ''}><b>${esc(l.name)}</b><span class="amount">${money(r, l.amount)}</span>${l.who ? `<small>${esc(l.who)}</small>` : ''}</li>`);
  return `<article class="slip${r.lines.length > 6 ? ' many' : ''}" id="${r.spends ? 'who-spends' : 'receipt'}"><div class="slip-paper">
<header ${first}><h2>${esc(s.name)}</h2>${under(s) && `<p>${esc(under(s))}</p>`}<p class="slip-q">${esc(s.question)}</p></header>
<ul>${lines.join('')}</ul>
<p class="slip-total" ${at()}><b>Total</b><span class="amount">${money(r, r.total)}</span><small>${esc(r.each)}</small></p>
<p class="slip-foot" ${at()}>${footed(whose(s))}</p>
<div class="slip-end" ${at()}>${barcode(r)}<p class="slip-key"><span>One bar for each cent</span><span>civic.sh</span></p>
<p class="slip-small">${esc(r.small)}</p></div>
</div></article>`;
}

/** "Illinois. 2025 taxes", under the name. */
export const under = (s: Slip) => [s.asked ? `The whole ${s.receipt.of}, not only ${s.asked}` : s.state, s.receipt.year && (s.receipt.spends ? `Spent in ${s.receipt.year}, for each resident` : `${s.receipt.estimate ? 'Estimate, ' : ''}${s.receipt.year}${s.asked ? '' : ' taxes'}`)].filter(Boolean).join('. ');

/** What people paste when they send it. */
export const passed = (s: Slip) => { const where = `${/^(Town|Village|City) of /.test(s.name) ? 'the ' : ''}${s.name}${s.state && `, ${s.state}`}`; return `Where does property tax go in ${where}? ${s.receipt.foot}`; };

/** So many cents apart is about the same. */
const CLOSE = 2;
/** City hall's part of a dollar, held against the middle one of the towns like it, or against the county's whole state. */
export function against(s: Slip): string {
  const r = s.receipt, b = r.beside, own = r.lines.find((l) => l.hall);
  /* Where city hall charges the whole tax, it does so in nearly every town of the state. */
  if (!b || !own || own.cents === 100) return '';
  const all = 'whole' in b, other = all ? b.whole : b.middle, most = Math.max(own.cents, other, 1), cent = (n: number) => `${n} cent${n === 1 ? '' : 's'}`, row = (who: string, n: number, here: boolean) => `<li${here ? ' class="here"' : ''}><span class="who">${esc(who)}</span><i style="width:${((n / most) * 100).toFixed(1)}%"></i><b>${cent(n)}</b></li>`;
  return `<h2 class="qa m"><span class="q">Is that a lot for ${esc(own.name[0].toLowerCase() + own.name.slice(1))}?</span> <span class="a">${Math.abs(own.cents - other) <= CLOSE ? (all ? 'About the same as in the whole state.' : 'About the middle.') : `${own.cents > other ? 'More' : 'Less'} than in ${all ? 'the whole state' : 'most'}.`}</span></h2>
<ul class="against">${row(s.name, own.cents, true)}${row(all ? b.who : `The middle of ${b.n.toLocaleString('en-US')} ${b.who}`, other, false)}</ul>`;
}

const link = (url: string, words: string) => `<a href="${/^(https:\/\/|\/)/.test(url) ? esc(url) : '#'}">${esc(words)}</a>`;
/** Somebody's own bill, divided the same way, on their own screen. scripts/slip.ts does it, and sends it nowhere. */
export const MINE = '<form class="slip-mine" hidden><label for="my-bill">What does your own bill say?</label><span><i>$</i><input id="my-bill" inputmode="decimal" autocomplete="off" maxlength="10" placeholder="A year"></span><p>It stays on your screen.</p></form>';

/** Behind one tap: where the numbers are from, and what the one line at the foot of the slip leaves out. */
export const worked = ({ receipt: r }: Slip) => `<details class="slip-how"><summary>How we worked this out</summary><p>${esc(r.how ?? r.small)}</p>
<p>From the ${link(r.url, r.by)}, ${esc(r.year)}. <a href="/us/answers/who-gets-my-property-tax">More about how we do it, and other places</a></p></details>`;

/** The second slip, folded away under a question of its own: next to the first one, most readers took it for another bill. */
export function spent(s: Slip): string {
  return `<details class="slip-spent"><summary><span class="q">Tax is only a part.</span> <span class="a">Who spends all the money in ${esc(s.name)}?</span></summary>
<p>This isn’t anybody’s bill. It counts every dollar that all local bodies here spent, whether it came from taxes, water bills or the state. City halls are all of them together.</p>${slip(s)}${worked(s)}</details>`;
}
