/* Any government in the country, asked of the server: /find?q=boise. */
import type { Item } from './find.ts';

const KIND: Record<string, string> = { state: 'State', county: 'County', city: 'City or town', town: 'Town or township', school: 'School district', district: 'Special district', tribe: 'Tribe' };
const words = (id: string) => id.split('-').map((w) => (w === 'of' || w === 'and' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');

/** A ZIP code covers parts of several towns, so nobody can be taken to the right one from it. */
export const none = (typed: string) => (/^\d{4,}/.test(typed) ? 'Type the town’s name. ZIP codes don’t work here.' : 'No match. Try fewer letters, or add the state.');

export async function places(typed: string): Promise<Item[]> {
  const reply = await fetch(`/find?q=${encodeURIComponent(typed)}`);
  if (!reply.ok) throw new Error(String(reply.status));
  const found = ((await reply.json()) as { places: { id: string; name: string; kind: string; county?: string }[] }).places;
  return found.map(({ id, name, kind, county }) => {
    const st = id.split('/')[0].toUpperCase(), near = county?.split('|')[0].split('/')[1];
    return { label: kind === 'state' || kind === 'tribe' ? name : `${name}, ${st}`, href: `/${id}`, sub: kind === 'county' || !near ? KIND[kind] ?? '' : words(near) };
  });
}
