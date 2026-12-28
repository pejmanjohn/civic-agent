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
  const all = kinds(card).filter((r) => r !== 'payments' && (card.squares[r]!.own !== 'loaded' || card.squares[r]!.partial) && !card.squares[r]!.elsewhere);
  return [...new Set([...firstFor(card.kind, does).map((f) => f.record).filter((r) => all.includes(r)), ...all])];
}
/** What to call it when asking for it: "the budget", "council votes". */
export const asked = (r: RecordId) => record(r).ask ?? thing(r);
const bare = (r: RecordId) => asked(r).replace(/^the /, '');
/** A school district and a county have no council, and not every city has one. */
const named = (r: RecordId, { kind }: Pick<Card, 'kind'>) => (r === 'laws' ? (kind === 'school' || kind === 'county' ? 'board votes' : 'votes in public meetings') : bare(r));

export const helping = (says: string, missing: RecordId[], box: string) => `<details class="fold" data-give="${missing.join(' ')}"><summary>${says}</summary>${box}</details>`;

export function agents(v: Pick<View, 'card' | 'does' | 'stateName'>, says: string): string {
  const all = gone(v);
  if (!all.length) return '';
  return helping(says, all, oneBox({ id: 'line-first', tab: v.card.name, line: promptFor(full(v.card, v.stateName)) }));
}

export function missing(v: Pick<View, 'card' | 'does' | 'stateName' | 'hands' | 'facts'>): string {
  const { card } = v, left = gone(v), [first, second, ...rest] = left, name = card.name, by = credit(v);
  if (!first) return by && `<h2>Who added this</h2>${by}`;
  /* Only two states count what each place owes. The Census Bureau's number is wrong too often to stand here. */
  const owes = left.includes('audits') && card.kind !== 'state' && card.kind !== 'tribe' && !v.facts.some((f) => f.id === 'debt');
  const more = rest.length ? `${second && `, its ${named(second, card)}`} and ${inWords(rest.length)} other ${rest.length === 1 ? 'kind' : 'kinds'} of document` : second ? ` and its ${named(second, card)}` : '', many = !!second || (!!first && /s$/.test(bare(first)));
  const partial = left.filter((r) => card.squares[r]?.partial);
  const says = partial.length ? `We still need the rest of ${its(name)} ${partial.map((r) => named(r, card)).join(', ')}.` : card.kind === 'tribe' ? 'If its documents are public, an AI agent can bring them here, with somebody who knows the tribe.' : first ? `${its(name)} own ${named(first, card)}${more} ${many ? 'aren’t' : 'isn’t'} here yet. ${many ? 'They are' : 'It is'} public.${owes ? ` ${its(name)} audit says what it owes.` : ''}` : '';
  return `<h2>Not here yet</h2>${by}<p data-says>${esc(says)}</p>${agents(v, left.length > 1 || many ? 'Help add them' : 'Help add it')}`;
}

/* ---------- the people behind what is here ---------- */

/** A profile photo, from our own address. When it doesn't load it goes away, and the name stands alone. */
const face = (n: string) => `<img class="face" src="/people/${esc(n.toLowerCase())}" alt="" width="24" height="24" loading="lazy" onerror="this.remove()">`;
export const person = (n: string) => `<a class="who-is" href="https://github.com/${esc(n)}">${face(n)}@${esc(n)}</a>`;
const SHOWN = 2;
const people = (names: string[]) => `${names.slice(0, SHOWN).map(person).join(names.length === SHOWN ? ' and ' : ', ')}${names.length > SHOWN ? ` and ${names.length - SHOWN === 1 ? 'one other' : `${names.length - SHOWN} others`}` : ''}`;
export function credit({ card, hands }: Pick<View, 'card' | 'hands'>): string {
  const added = hands.filter((h) => h.added.length), adders = [...new Set(added.flatMap((h) => h.added))];
  if (!adders.length) return '';
  const what = added.length === 1 ? bare(added[0].record) : '', whose = its(card.name);
  return `<p class="credit">${what ? `${esc(whose)} ${esc(what)} ${/s$/.test(what) ? 'were' : 'was'}` : `${esc(whose)} ${here(card).length === added.length ? '' : added.length ? `${inWords(added.length)} ` : ''}documents were`} added by ${people(adders)}.</p>`;
}
