/* The big search box on /wa/places. Uses the site's search file and shows places only. */
import { combo } from './combo.ts';
import { leave } from './screen.ts';

const KINDS: Record<number, string> = { 0: 'City or town', 1: 'County', 2: 'School district', 6: 'Special district' };

combo(document.querySelector<HTMLInputElement>('#place-find')!, {
  items: async () => {
    const reply = await fetch('/data/search.json');
    if (!reply.ok) throw new Error(String(reply.status));
    const rows = (await reply.json()) as [string, number, string, string, string[]][];
    return rows.filter(([, kind]) => kind in KINDS).map(([label, kind, href, county, also]) => ({
      label, href, also, rank: kind, sub: kind === 1 ? KINDS[1] : `${KINDS[kind]}, ${county}`,
    }));
  },
  pick: (hit) => { leave(hit.href!); },
  none: 'No place by that name. Try fewer letters, or your county.',
  failed: 'The list did not load. Check your connection, or look in the lists below.',
});
