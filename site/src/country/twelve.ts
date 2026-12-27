/* What isn't here yet, and the one line that adds it, at the end of a place's page. Twelve kinds of document are worth
   having about a city. And the people behind those that are here. No Node, no Astro and no database here, because the
   Worker runs this too. */
import { oneBox } from './onebox.ts';
import { firstFor, order, record, thing } from './records.ts';
import type { Card, Kind, RecordId, View } from './types.ts';
import { esc, full, inWords, its, promptFor } from './words.ts';

/** One file from the state that holds a record for many places at once. From registry/wanted/. */
export interface StateFile { title: string; where: string; lights: number; kinds: Kind[] }

export const kinds = (card: Pick<Card, 'squares'>) => order.filter((r) => card.squares[r]);
const here = (card: Pick<Card, 'squares'>) => kinds(card).filter((r) => card.squares[r]!.own === 'loaded');
/** Those that nobody has added, the good ones to begin with for this kind of place first. The people who run civic.sh add payments. */
export function gone({ card, does }: Pick<View, 'card' | 'does'>): RecordId[] {
  const all = kinds(card).filter((r) => r !== 'payments' && card.squares[r]!.own !== 'loaded' && !card.squares[r]!.elsewhere);
  return [...new Set([...firstFor(card.kind, does).map((f) => f.record).filter((r) => all.includes(r)), ...all])];
}
/* ---------- the easiest good deed ---------- */

/* Counties have boards, commissions, courts and councils, and a city can have a commission, as Dayton has. "Governing body" is true of each. The line to paste keeps the word that /next knows. */
const body = (card: Pick<Card, 'kind'>) => (card.kind === 'county' ? 'governing board' : 'governing body');
const board = (card: Pick<Card, 'kind'>) => (card.kind === 'county' ? 'governing board' : 'council'), home = (card: Pick<Card, 'kind'>) => (card.kind === 'county' ? 'county' : card.kind === 'town' ? 'town' : 'city');
const EASY: Partial<Record<RecordId, { what: (whose: string) => string; ask: (who: string) => string; time: string }>> = {
  meetings: { what: (w) => `The meeting calendar of ${w}`, ask: (w) => `${w} meetings`, time: 'five minutes' },
  officials: { what: (w) => `Who is on ${w}`, ask: (w) => `${w} members`, time: 'five minutes' },
  laws: { what: (w) => `How ${w} votes`, ask: () => 'council votes', time: 'a quarter of an hour' },
};
/** The one line to paste that does the most for the least: a program can read this council's own calendar, and an agent only has to start it. Nothing where
    no program can, or where it is all here. `says` and `how` are finished HTML, and `line` is plain text. */
export function offer(v: Pick<View, 'card' | 'stateName'>): { record: RecordId; says: string; how: string; line: string } | undefined {
  const { card } = v, r = card.easy?.[0], e = r && EASY[r];
  return e && { record: r, says: `${esc(e.what(`${its(card.name)} ${body(card)}`))} can be here in ${e.time}.`, how: `A program reads it from the ${home(card)}’s own site, now and every day after that. An AI agent only has to start it once.`, line: promptFor(full(card, v.stateName), e.ask(board(card))) };
}

/** What to call it when asking for it: "the budget", "council votes". */
export const asked = (r: RecordId) => record(r).ask ?? thing(r);
const bare = (r: RecordId) => asked(r).replace(/^the /, '');
/** A school district and a county have no council, and not every city has one. */
const named = (r: RecordId, { kind }: Pick<Card, 'kind'>) => (r === 'laws' ? (kind === 'school' || kind === 'county' ? 'board votes' : 'votes in public meetings') : bare(r));

/** Most people who read about their town won't add to it, and six of six would skip this. So it is one closed line, for those who will. */
export const helping = (says: string, first: RecordId | '', box: string, send: string, more = '') => `<details class="fold" data-give="${first}"><summary>${says}</summary>${box}<p class="ways" data-ways><a href="${send}" data-send-page>No agent? Send us the page</a></p>${more}</details>`;

/** The closed line for somebody with an agent, alone: what to paste, without a page to send, and the other documents to pick from. */
export function agents(v: Pick<View, 'card' | 'does' | 'stateName'>, says: string): string {
  const { card } = v, o = offer(v), left = gone(v).filter((r) => r !== o?.record), all = o ? [o.record, ...left] : left, where = full(card, v.stateName);
  if (!all.length) return '';
  const to = (r: RecordId) => `/send?place=${esc(card.id)}&amp;record=${r}`, line = (r: RecordId) => (r === o?.record ? o.line : promptFor(where, asked(r)));
  return helping(says, all[0]!, `${o ? `<p class="soon-how">${o.how}</p>` : ''}${oneBox({ id: 'line-first', tab: card.name, line: o?.line ?? promptFor(where) })}`, to(all[0]!), all.length > 1 ? others(all, to, line) : '');
}
const others = (all: RecordId[], to: (r: RecordId) => string, line: (r: RecordId) => string) => `<h3>Or another kind of document</h3><ul class="rows3">${all.map((r, i) => `<li${i ? '' : ' hidden'}><a href="${to(r)}" data-rec="${r}" data-line="${esc(line(r))}"><span class="a">${esc(record(r).name)}</span> <span class="q">${esc(record(r).line)}</span></a></li>`).join('')}</ul>`;

export function missing(v: Pick<View, 'card' | 'does' | 'stateName' | 'hands' | 'facts'>): string {
  const { card } = v, o = offer(v), left = gone(v).filter((r) => r !== o?.record), all = o ? [o.record, ...left] : left, [first, second, ...rest] = left, name = card.name, where = full(card, v.stateName), by = credit(v);
  if (!first && !o) return by && `<h2>Who added this</h2>${by}`;
  /* Only two states count what each place owes. The Census Bureau's number is wrong too often to stand here. */
  const owes = left.includes('audits') && card.kind !== 'state' && card.kind !== 'tribe' && !v.facts.some((f) => f.id === 'debt');
  const more = rest.length ? `${second && `, its ${named(second, card)}`} and ${inWords(rest.length)} other ${rest.length === 1 ? 'kind' : 'kinds'} of document` : second ? ` and its ${named(second, card)}` : '', many = !!second || (!!first && /s$/.test(bare(first)));
  const says = card.kind === 'tribe' ? 'If its documents are public, an AI agent can bring them here, with somebody who knows the tribe.' : first ? `${its(name)} own ${named(first, card)}${more} ${many ? 'aren’t' : 'isn’t'} here yet. ${many ? 'They are' : 'It is'} public.${owes ? ` ${its(name)} audit says what it owes.` : ''}` : '';
  const to = (r: RecordId) => `/send?place=${esc(card.id)}&amp;record=${r}`, line = (r: RecordId) => (r === o?.record ? o.line : promptFor(where, asked(r))), box = oneBox({ id: 'line-first', tab: name, line: o?.line ?? promptFor(where) });
  return `<h2>Not here yet</h2>${by}<p>${o ? `<span data-soon>${o.says} </span>` : ''}<span data-says>${esc(says)}</span></p>${helping(all.length > 1 || many ? 'Help add them' : 'Help add it', all[0], `${o ? `<p class="soon-how">${o.how}</p>` : ''}${box}`, to(first ?? all[0]), all.length > 1 ? others(all, to, line) : '')}`;
}

/* ---------- the people behind what is here ---------- */

/** A profile photo, from our own address. When it doesn't load it goes away, and the name stands alone. */
const face = (n: string) => `<img class="face" src="/people/${esc(n.toLowerCase())}" alt="" width="24" height="24" loading="lazy" onerror="this.remove()">`;
export const person = (n: string) => `<a class="who-is" href="https://github.com/${esc(n)}">${face(n)}@${esc(n)}</a>`;
const SHOWN = 2;
const people = (names: string[]) => `${names.slice(0, SHOWN).map(person).join(names.length === SHOWN ? ' and ' : ', ')}${names.length > SHOWN ? ` and ${names.length - SHOWN === 1 ? 'one other' : `${names.length - SHOWN} others`}` : ''}`;
/** "Boise’s budget was added by @a. Read again by @b." The document comes first and the person after it. */
export function credit({ card, hands }: Pick<View, 'card' | 'hands'>): string {
  const added = hands.filter((h) => h.added.length), adders = [...new Set(added.flatMap((h) => h.added))], readers = [...new Set(hands.flatMap((h) => h.read))].filter((n) => !adders.includes(n));
  if (!adders.length && !readers.length) return '';
  const what = added.length === 1 ? bare(added[0].record) : '', whose = its(card.name);
  return `<p class="credit">${[adders.length && `${what ? `${esc(whose)} ${esc(what)} ${/s$/.test(what) ? 'were' : 'was'}` : `${esc(whose)} ${here(card).length === added.length ? '' : added.length ? `${inWords(added.length)} ` : ''}documents were`} added by ${people(adders)}.`, readers.length && `Read again by ${people(readers)}.`].filter(Boolean).join(' ')}</p>`;
}
