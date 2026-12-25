/* The box that already knows the state. Its cities, towns and counties come from the shapes of the map, so nothing is
   asked of the server for a name. School districts and ZIP codes are. A street address is a home: it goes to /address,
   as from every other box, and nowhere else. */
import { townsOf } from '../country/closeup.ts';
import { PROMISE } from '../country/over.ts';
import { postBox, startsLikeAddress, streetAddress } from '../country/typed.ts';
import { isName } from './ask.ts';
import { shapes } from './closeup.ts';
import { combo } from './combo.ts';
import { find, type Item } from './find.ts';
import { hand } from './over.ts';
import { hint as beside, none, places } from './places.ts';

const lists = new Map<string, Item[]>(), isZip = (typed: string) => /^\s*\d+(?:-\d*)?\s*$/.test(typed), isHome = (typed: string) => startsLikeAddress(typed) || !!streetAddress(typed);
async function items(state: string): Promise<Item[]> {
  const known = lists.get(state);
  if (known) return known;
  const c = await shapes(state), towns = townsOf(c, state).map((t) => ({ label: t.name, sub: c.counties[t.county]?.[0] ?? '', href: `/${t.id}` }));
  lists.set(state, [...towns, ...c.counties.flatMap(([label, , , page]) => (page ? [{ label, sub: 'County', href: `/${state}/${page}`, rank: 1 }] : []))]);
  return lists.get(state)!;
}
export function townBox(input: HTMLInputElement) {
  const shell = input.closest<HTMLElement>('.combo')!, go = shell.querySelector('button');
  let state = '';
  const open = (hit?: Item) => { if (hit?.href) location.href = hit.href; };
  combo(input, {
    items: [], none, pick: open, hint: (typed) => (isHome(typed) ? PROMISE : beside(typed)),
    ask: async (typed) => {
      if (isHome(typed)) return [{ label: 'Press Enter to see who decides at this address.', sub: '' }];
      if (isZip(typed)) return places(typed);
      const mine = find(await items(state).catch(() => []), typed, 8);
      /* /find has what it is asked in its address, so it gets the name of a place and nothing else. */
      return mine.length || !isName(typed) || postBox(typed) ? mine : (await places(`${typed}, ${state.toUpperCase()}`)).filter((p) => p.href!.startsWith(`/${state}/`));
    },
    enter: (typed) => {
      const address = streetAddress(typed), hit = lists.has(state) && !isZip(typed) && !address ? find(lists.get(state)!, typed, 1)[0] : undefined;
      if (address) hand(address); else open(hit);
      return !!(address || hit);
    },
  });
  go?.addEventListener('mousedown', (e) => e.preventDefault());
  go?.addEventListener('click', () => { input.focus(); if (input.value.trim()) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  return { set(to: string, name: string) {
    if (state !== to) input.value = '';
    state = to;
    const says = `Find your town in ${name}`;
    input.labels![0].textContent = says;
    shell.querySelector('.hint')!.textContent = says;
    items(to).catch(() => {});
  } };
}
