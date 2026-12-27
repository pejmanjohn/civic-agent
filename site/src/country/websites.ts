/* Whose website a finished page can lead to: that of its place, its county and its state. The page of a document, such as /id/boise/budget, is about Boise. */
import { card } from './db.ts';
import { sitesLine } from './gate.ts';

const lines = new Map<string, string>();
/** For the head of a page, by its path. Nothing for a page that is about no place. */
export function websitesOf(path: string): string {
  if (!/^\/(?:[a-z]{2}|tribes)(?:\/|$)/.test(path)) return '';
  const parts = path.slice(1).split('/'), place = parts.map((_, i) => parts.slice(0, parts.length - i).join('/')).find((id) => card(id));
  if (!place) return '';
  if (!lines.has(place)) { const mine = card(place)!; lines.set(place, sitesLine([...new Set([place, place.split('/')[0]!, ...mine.county.split('|')])].flatMap((id) => { const c = id && card(id); return c && c.website ? [{ id, website: c.website }] : []; }))); }
  return lines.get(place)!;
}
