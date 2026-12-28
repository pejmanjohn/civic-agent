/* What the page of an official document says, whoever described it: a folder in places/, or Washington's older data. Both
   become one Doc, and components/Document.astro draws it. Build time only. */
import { onItsDay, sentences } from '../country/words.ts';
import { rows } from '../country/db.ts';
import { record } from '../country/records.ts';
import { find, reach as covered, web, yearly, type Source as Folder } from '../country/sources.ts';
import type { RecordId } from '../country/types.ts';
import type { Answer, Source } from '../data.ts';
import { dateWords } from './format.ts';
import { about, basis, means, problems, reach, readable, span, spanWords, usedIn } from './source-words.ts';

export interface Doc {
  /** The address of its folder, and of its page when that is another one. */
  id: string; path: string;
  kinds: string[]; title: string; publisher: string;
  url?: string;
  /** "PDF", when the original is a file. */
  file?: string;
  /** What it holds, in a sentence or two. `more` is the rest of it. */
  what: string; more: string[];
  leaves: string[];
  /** What to know before using a number. */
  watch: { title: string; items: { about?: string; text: string; when?: string }[]; others: number }[];
  dates: [name: string, says: string][];
  measures: { id?: string; label: string; says: string; terms?: string; note?: string }[];
  /** How many places it says something about. */
  places: number;
  uses: Answer[];
  /** Where else to look: the page that shows it, or the place that stands in for this one. */
  see?: { href: string; label: string };
  folder?: Folder;
}

const count = (t: string) => t.split(/\s+/).length;
/** As many whole sentences as fit in so many words, and at least one. Then the rest. */
export function fit(all: string[], most: number): [string, string[]] {
  let n = 1;
  while (n < all.length && count(all.slice(0, n + 1).join(' ')) <= most) n++;
  return [all.slice(0, n).join(' '), all.slice(n)];
}
const kindsOf = (ids: string[]) => ids.map((r) => (r === 'about' ? 'About the place' : record(r as RecordId).name));
const upper = (t: string) => t.replace(/^./, (c) => c.toUpperCase());

/** A document from its folder: civic.sh/id/boise/budget. */
export function fromFolder(s: Folder): Doc {
  const { meta } = s, covers = onItsDay(meta.covers, meta.retrieved), [what, more] = fit(sentences(meta.none ?? covers), 24), [instead] = meta.none && meta.see ? rows<{ id: string; name: string }>('SELECT id, name FROM places WHERE id = ? AND active = 1', meta.see) : [];
  const notes = [...new Map(s.notes.filter((n) => n.note).map((n) => [`${n.category}|${n.period}|${n.note}`, { about: [n.category, n.period && yearly(n.period)].filter(Boolean).join(', ') || undefined, text: n.note }])).values()];
  return {
    id: s.id, path: `/${s.id}`, kinds: kindsOf(meta.records), title: meta.title, publisher: meta.publisher, url: web(meta.url), what, more: meta.none ? sentences(covers) : more, leaves: sentences(meta.leaves_out),
    watch: notes.length ? [{ title: 'Before you use a number', items: notes.slice(0, 12), others: Math.max(0, notes.length - 12) }] : [],
    dates: [...(meta.updates ? [['New data comes', upper(meta.updates.replace(/\.$/, ''))] as [string, string]] : []), [meta.adapter ? 'Last change' : 'We copied it on', dateWords(meta.retrieved)]],
    measures: Object.values(meta.measures ?? {}).filter((m) => !/margin/i.test(m.label)).map((m) => ({ label: m.label, says: m.definition })),
    places: covered(s.id) - s.withheld, uses: usedIn(s.id), see: instead && { href: `/${instead.id}`, label: `See ${instead.name}` }, folder: s,
  };
}

const KINDS = [
  { kind: 'likely_error', title: 'Probably wrong as filed, so we keep these out of comparisons' },
  { kind: 'series_break', title: 'Places where the count changed, so a jump may not be real' },
  { kind: 'context', title: 'Worth knowing' },
] as const;
/** One of Washington's sources, from the older data. The map's own list of cities has no folder, because no number comes from it. */
export function fromWashington(s: Source): Doc {
  const local = s.id.split('/').length > 2 && find(s.id);
  if (local) return fromFolder(local);
  const me = about(s.id), folder = find(s.id), back = reach(s), known = problems(s.id), kind = s.url.match(/\.(pdf|xlsx?|csv|txt)(?=\?|$)/i)?.[1];
  return {
    id: s.id, path: s.id === 'wa/payments' ? '/wa/sources/payments' : `/${s.id}`, kinds: folder ? kindsOf(folder.meta.records) : [], title: s.title, publisher: s.publisher, url: s.url, file: kind?.toUpperCase().replace(/XLSX?/, 'Excel'),
    what: me.what, more: sentences(readable(onItsDay(s.covers, s.retrieved_at))).filter((x) => !me.what.includes(x)), leaves: sentences(readable(s.leaves_out)),
    watch: KINDS.flatMap(({ kind, title }) => { const list = known.filter((p) => p.kind === kind); return list.length ? [{ title, items: list.slice(0, 6).map((p) => ({ about: p.about, text: p.text, when: p.when })), others: Math.max(0, list.length - 6) }] : []; }),
    dates: [...(back ? [['Goes back to', back[0]] as [string, string]] : []), ['Data through', dateWords(s.data_through)], ['New data comes', s.update_cadence.replace(/\.$/, '')], [folder?.meta.adapter ? 'Last change' : 'We copied it on', dateWords(s.retrieved_at)]],
    measures: s.measures.map((m) => ({ id: m.id, label: m.label, says: means(m.id) ?? readable(m.definition), terms: means(m.id) && readable(m.definition), note: [basis(m.basis), spanWords(span(m))].filter(Boolean).join('. ') })),
    places: 1, uses: usedIn(s.id), see: me.see, folder,
  };
}
