/* Who voted how, read out of an entry's own words the way engine/entries.py reads them, and the picture every
   vote record has: one line for each vote, one column for each member. No Node, no Astro and no database here. */
import { day, esc } from './words.ts';

const SIDES = { yes: String.raw`ayes?|yeas?|yes|in favor|for`, no: String.raw`nays?|noes|no|opposed|against`, abstained: String.raw`abstain\w*|abstentions?|present(?: \(abstain\))?|recused?|recusals?`, absent: String.raw`absent|excused|not voting` };
export type Side = keyof typeof SIDES;
const HEADS = new RegExp(`\\b(?:${Object.entries(SIDES).map(([side, words]) => `(?<${side}>${words})`).join('|')})\\s*:\\s*([^.]*)(?:\\.(?=\\s|$)|$)`, 'gi');
const SAID: Record<Side, string> = { yes: 'yes', no: 'no', abstained: 'abstained', absent: 'absent' };

/** Everyone the words put on a side. Nothing when no names are listed. */
export function sides(text: string): Map<string, Side> | undefined {
  const who = new Map<string, Side>();
  for (const m of text.matchAll(HEADS)) {
    const side = (Object.keys(SIDES) as Side[]).find((s) => m.groups![s])!;
    for (const n of m[5].split(/,| and /).map((x) => x.trim())) if (n && !/^(none|nobody|no one)$/i.test(n)) who.set(n, side);
  }
  return who.size ? who : undefined;
}
/** The words that are left once the names are in the picture. */
export const without = (text: string) => text.replace(HEADS, '').replace(/\bNo abstentions\.\s*/g, '').replace(/\s+/g, ' ').trim();

export interface Vote { id: string; date: string; title: string; text: string; url?: string; where?: string }
/** One line for each vote, newest first. Members stand in the order of their names, so anyone can find theirs. */
export function grid(votes: Vote[], { small = false } = {}): string {
  const read = votes.flatMap((v) => { const who = sides(v.text); return who ? [{ v, who }] : []; });
  if (!read.length) return '';
  const names = [...new Set(read.flatMap((r) => [...r.who.keys()]))].sort((a, b) => a.localeCompare(b)), used = new Set(read.flatMap((r) => [...r.who.values()]));
  const key = ([['yes', 'Yes'], ['no', 'No'], ['abstained', 'Abstained'], ['absent', 'Absent']] as const).filter(([s]) => used.has(s)).map(([s, says]) => `<span><i class="v-${s}"></i>${says}</span>`).join('');
  const row = ({ v, who }: (typeof read)[number]) => `<tr><th scope="row">${small ? '' : `<b>${esc(v.title)}</b>`}<span>${small ? '' : `${day(v.date)}. `}${esc(without(v.text))}</span>${v.url && !small ? ` <a href="${esc(v.url)}">Open the record</a>${v.where ? `<span>. ${esc(v.where)}</span>` : ''}` : ''}</th>${names.map((n) => { const s = who.get(n); return `<td>${s ? `<i class="v-${s}"></i><span class="sr">${SAID[s]}</span>` : ''}</td>`; }).join('')}</tr>`;
  return `<div class="votes${small ? ' small' : ''}" style="--who:${names.length}"><p class="vkey" aria-hidden="true">${key}</p><table><thead><tr><th scope="col"><span class="sr">What they voted on</span></th>${names.map((n) => `<th scope="col"><span>${esc(n)}</span></th>`).join('')}</tr></thead><tbody>${read.map(row).join('')}</tbody></table></div>`;
}
