/* One decision of a council: in words, and as a mark for each member. Free of Node, Astro and the database, because the question box draws
   the same picture in the browser. */
import { day, esc } from './words.ts';

export type Side = 'yes' | 'no' | 'abstained' | 'recused' | 'absent';
export const SIDES: Side[] = ['yes', 'no', 'abstained', 'recused', 'absent'];
/** What a resident would say. Somebody who was away didn't vote no. */
export const SAYS: Record<Side, string> = { yes: 'yes', no: 'no', abstained: 'abstained', recused: 'stepped aside', absent: 'away' };
export interface Decision { id: string; /** The id of the meeting it belongs to. */ at: string; date: string; title: string; /** The words before the count: "Passed", "Put off". */ what: string; count?: [yes: number, no: number]; /** What stands after the count, such as "It needs another one." */ more: string; /** The whole line, for a decision without a picture. */ text: string; url?: string; /** The same thing, decided on a later day. */ later?: Decision; votes: { member: string; name: string; side: Side }[] }
export const AGAIN = /It needs another one\.|The vote that counts comes later\./;

/* ---------- the pictures ---------- */

/** Everyone's vote as one mark each, sorted by side, with each side named and counted under its own marks. */
export function tally(d: Pick<Decision, 'votes'>): string {
  const by = SIDES.map((side) => ({ side, who: d.votes.filter((v) => v.side === side) })).filter((s) => s.who.length);
  return `<div class="tally-row${d.votes.length > 20 ? ' many' : d.votes.length > 12 ? ' mid' : ''}" role="img" aria-label="${by.map((s) => `${s.who.length} ${SAYS[s.side]}`).join(', ')}">${by.map((s) => `<span class="side"><span class="ms">${s.who.map((v) => `<i class="v-${s.side}" title="${esc(v.name)}"></i>`).join('')}</span><span class="lbl">${s.who.length} ${SAYS[s.side]}</span></span>`).join('')}</div>`;
}
/** "Mark Chambers Jr." ends a list with one period, not two. */
const ended = (names: string[]) => `${esc(names.join(', ')).replace(/\.$/, '')}.`;
/** "No: Hart, Lee. Away: Cruz." Those who voted yes open in place, with a form that knows which vote it is about, beside the way to the city's own page. */
export function voters(d: Decision, whose: string, wrong = ''): string {
  const of = (side: Side) => d.votes.filter((v) => v.side === side).map((v) => v.name), yes = of('yes');
  const line = SIDES.slice(1).filter((s) => of(s).length).map((s) => `<span><b>${SAYS[s].replace(/^./, (x) => x.toUpperCase())}:</b> ${ended(of(s))}</span>`).join(' ');
  const wrongs = wrong && `<a class="quiet-link" href="${esc(wrong)}">Say it’s wrong</a>`;
  return `<p class="against-it">${line}${meant(d) && ` A yes was a vote for ${meant(d)}.`}</p><div class="foot-it">${yes.length ? `<details><summary>Who voted yes</summary><p>${ended(yes)}</p>${wrongs}</details>` : wrongs}${d.url ? `<a href="${esc(d.url)}">The ${esc(whose)}’s own record</a>` : ''}</div>`;
}
/** "Passed, 6 to 1." with the count in blue. */
export const result = (d: Decision) => (d.count ? `${esc(d.what)}, <span class="n">${d.count[0]} to ${d.count[1]}</span>.${d.more ? ` <span class="after">${esc(since(d, d.more))}</span>` : ''}` : esc(d.text));
/** "On November 10: passed on its second reading, 7 to 0." in place of "It needs another one." */
const since = (d: Decision, text: string) => { const l = d.later; return l ? text.replace(AGAIN, `On ${day(l.date).split(',')[0]}: ${l.what.replace(/^./, (x) => x.toLowerCase())}${l.count ? `, ${l.count[0]} to ${l.count[1]}.` : ''}`) : text; };
/* What a yes was for, when it wasn't for the thing itself. A try that failed says it in its own words: "A try to put it off failed". So does a motion in quotes. */
const FOR: [RegExp, string][] = [[/^Turned down/, 'turn it down'], [/^Put off/, 'put it off'], [/^Taken off/, 'take it off the agenda'], [/^Sent to/, 'send it there'], [/^Changed before/, 'change it'], [/overr(?:ode|ide) the veto/, 'override the veto'], [/^The veto stands/, 'let the veto stand'], [/vote on it again$/, 'vote on it again'], [/^Received/, 'receive it'], [/^Put on file/, 'put it on file']];
const doing = (what: string) => what.replace(/^\w+/, (verb) => `${/^(?:put|let)$/.test(verb) ? verb + verb.at(-1) : verb.replace(/e$/, '')}ing`);
/** "turning it down", or nothing when a yes was a yes to the thing. */
export const meant = (d: Decision) => doing(/^A try to (.+) failed/.exec(d.what)?.[1] ?? FOR.find(([test]) => test.test(d.what))?.[1] ?? '');
/** The line of a decision without a picture, in the same words as the others. */
export const plainly = (d: Decision) => since(d, d.text).replace(/\bAbsent: /, 'Away: ').replace(/\bRecused: /, 'Stepped aside: ');
const LONG = 80;
export const asked = (d: Decision, size = 's') => `qa ${size}${d.title.length > LONG ? ' long' : ''}`;

/* ---------- what the question box draws ---------- */

/** A council's answer as something to draw: the next meeting, one vote, or who is on it. mcp/src/council-answer.ts makes it. */
export type CouncilDraw =
  | { as: 'meeting'; body: string; date: string; time?: string; room?: string; agenda: 'out' | 'not yet'; items?: number; url: string }
  | { as: 'vote'; title: string; date: string; what: string; yes: number; no: number; /** The names on each side. Those who said yes are named only when somebody said no. */ sides: Record<Side, string[]>; /** The line above the picture names who voted no. */ named?: true; url: string }
  | { as: 'people'; rows: { name: string; seat: string; until?: string }[]; url: string };

const link = (url: string, says: string) => `<p class="ans-to"><a href="${/^https:\/\//.test(url) ? esc(url) : '#'}">${says}</a></p>`;
export function councilHtml(c: CouncilDraw): string {
  if (c.as === 'meeting') return link(c.url, c.agenda === 'out' ? 'See the agenda' : 'See the meeting’s own page');
  if (c.as === 'people') return c.rows.length < 2 ? '' : `<ul class="ans-people">${c.rows.map((p) => `<li><b>${esc(p.name)}</b> <span>${esc(p.seat)}</span></li>`).join('')}</ul>${link(c.url, 'The council’s own site')}`;
  const votes = SIDES.flatMap((side) => c.sides[side].map((name) => ({ member: name, name, side }))), all = c.sides.yes.length === c.yes && c.sides.no.length === c.no && c.no > 0;
  const sides = SIDES.filter((s) => c.sides[s].length && (all || s !== 'yes') && !(c.named && s === 'no')).map((s) => `<span><b>${SAYS[s].replace(/^./, (x) => x.toUpperCase())}:</b> ${ended(c.sides[s])}</span>`).join(' ');
  return `${all ? tally({ votes }) : ''}${sides && `<p class="against-it">${sides}</p>`}${link(c.url, 'The council’s own record')}`;
}
