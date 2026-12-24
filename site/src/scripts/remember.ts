/* The reader's own city, county and school district, kept in this browser and nowhere else. */
import type { PlaceKind } from '../lib/place.ts';

const KEY = 'my-place';
/** One place of each kind, and which kind was picked last. */
type Saved = Partial<Record<PlaceKind, string>> & { last?: PlaceKind };
const KINDS: PlaceKind[] = ['city', 'school', 'county'];

/** The choice when the browser will not store it. It lasts as long as the page. */
let unsaved: Saved | undefined;

export function saved(): Saved {
  if (unsaved) return unsaved;
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Saved; } catch { return {}; }
}

/** The kinds of place the reader has saved, with the one picked last in front. */
export const kindsOf = (mine: Saved) => [...new Set([...(mine.last ? [mine.last] : []), ...KINDS])].filter((k) => mine[k]);

/** Remember a place. Picking a city or a school district also answers for its county, unless the
    reader already picked a county themselves. */
export function remember(place: { id: string; kind: PlaceKind; county?: string }) {
  const now = saved();
  now[place.kind] = place.id;
  now.last = place.kind;
  if (place.kind === 'city' && place.county) now.county = place.county;
  else if (place.county && !now.county) now.county = place.county;
  try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { unsaved = now; }
  document.dispatchEvent(new CustomEvent('my-place', { detail: now }));
}

export function forget() {
  unsaved = undefined;
  try { localStorage.removeItem(KEY); } catch { /* private window */ }
  document.dispatchEvent(new CustomEvent('my-place', { detail: {} }));
}
