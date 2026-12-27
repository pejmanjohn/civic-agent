/* An answer about the country, for one state and one place. The state comes from /where, which reads what Cloudflare
   attached to the request. Nothing is stored, here or there. */
import type { Answer } from '../country/answer.ts';
import type { Item } from './find.ts';
import { placeChart, sayParts, type PlaceBlock, type PlaceRow } from '../lib/place.ts';
import { marked } from '../lib/text.ts';
import { combo } from './combo.ts';
import { say } from './dom.ts';
import { drawPlace } from './place-chart.ts';
import { hasStreet } from '../country/typed.ts';
import { findPlaces } from './places.ts';
import { order, still } from './screen.ts';
import { STATE, tell, TOWN } from '../charts/say.ts';

interface Found { id: string; name: string; kind: string; county?: string }
const json = async <T>(address: string): Promise<T> => { const reply = await fetch(address); if (!reply.ok) throw new Error(String(reply.status)); return (await reply.json()) as T; };
const titled = (id: string) => id.split('/').at(-1)!.split('-').map((w) => (w === 'of' || w === 'and' ? w : w[0].toUpperCase() + w.slice(1))).join(' ');
const KIND: Record<string, string> = { county: 'County', city: 'City or town', town: 'Town or township', school: 'School district', district: 'Special district' };

/** Whoever read about crime goes on to the crime of their own town, and not to its page. The property tax receipt is on the page itself. */
const SAME: Record<string, string> = { 'is-crime-going-up': 'crime', 'is-my-water-safe': 'water', 'what-my-city-owes': 'debt', 'what-cities-spend-most-on': 'biggest', 'is-my-town-shrinking': 'people-over-time', 'fewer-students': 'students-over-time' };
function setUp(box: HTMLElement) {
  const slug = box.dataset.countryPlace!, kinds = new Set((box.dataset.kinds ?? '').split(' ')), few = JSON.parse(box.dataset.few ?? '{}') as Record<string, string[]>, chart = box.dataset.chartOf && (JSON.parse(box.dataset.chartOf) as PlaceBlock['chart']);
  const part = <T extends HTMLElement>(name: string) => box.querySelector<T>(`[data-${name}]`)!, st = (id: string) => id.split('/')[0];
  /* The chart has an order of its own. It stands under whatever the screen says, and takes nothing away. */
  const turns = order();
  let here = st(box.dataset.id!);
  /* The places of a state are in one file or several, in the order of their addresses. `firsts` has the first in each. */
  const firsts = JSON.parse(box.dataset.held ?? '{}') as Record<string, string[]>, files = new Map<string, Promise<PlaceRow[]>>();
  const held = (state: string, id = ''): Promise<PlaceRow[]> => {
    if (!firsts[state]) return Promise.resolve([]);
    const file = `${state}-${Math.max(0, firsts[state].findLastIndex((first) => first <= id))}`;
    return files.get(file) ?? files.set(file, json<{ rows: PlaceRow[] }>(`/data/your-place/${slug}/${file}.json`).then((f) => f.rows, (error) => { files.delete(file); throw error; })).get(file)!;
  };

  /* Until the reader picks a place, the box shows one from their own state and says it is an example. */
  const examples = JSON.parse(box.dataset.examples ?? '{}') as Record<string, string>;
  let picked = false, place: { set(value: string): void } | undefined;
  const example = async (state: string) => {
    const id = examples[state];
    if (picked) return;
    /* A town in Illinois is no example for somebody in Hawaii. */
    if (!id) { if (box.dataset.examples) blank(); return; }
    const now = turns.begin();
    const row = (await held(state, id).catch(() => [])).find((r) => r.id === id);
    if (!row || !now() || picked) return;
    draw(id, row.name, row);
    place?.set(`${row.name}, ${state.toUpperCase()}`);
    const note = box.querySelector('[data-example]');
    if (note) note.textContent = `An example in ${select?.selectedOptions[0]?.textContent ?? 'your state'}. Tap its name to pick your own.`;
  };

  /* The reader's own state. */
  const line = box.querySelector<HTMLElement>('[data-state-line]'), select = line?.querySelector('select');
  if (line && select) {
    const said = JSON.parse(part('states').textContent!) as Record<string, string>;
    const show = (state: string) => {
      if (!said[state]) return;
      here = state;
      select.value = state;
      line.querySelector('.ghost')!.textContent = select.selectedOptions[0].textContent;
      say(part('state-say'), marked(said[state]));
      example(state);
    };
    /* The chart above speaks of the same state. */
    select.addEventListener('change', () => { show(select.value); tell(STATE, select.value); });
    document.addEventListener(STATE, (e) => { const { detail } = e as CustomEvent<string>; if (detail !== select.value) show(detail); });
    /* Only a guess, so it comes too late when somebody has done anything. */
    const now = still();
    json<{ state: string }>('/where').then(({ state }) => { if (now() && !select.value) { show(state); tell(STATE, state); } }, () => {});
  }

  /** No place is picked, and none stands there. */
  function blank() {
    say(part('say'), []);
    part('more').hidden = part('go').hidden = true;
    const figure = box.querySelector<HTMLElement>('.fig'), note = box.querySelector('[data-example]');
    if (figure) figure.hidden = true;
    if (note) note.textContent = '';
    place?.set(box.dataset.yours!);
  }

  /** What the page of the place itself says about its property tax: its own receipt, or its county's, or its state's, each with its name. The file behind this story has
      the towns of a few states only, and "We don’t have that" was the answer for Yakima, whose county is on its page. */
  const receipt = async (id: string, name: string): Promise<PlaceRow | undefined> => {
    if (slug !== 'us/who-gets-my-property-tax') return undefined;
    const a = await json<Pick<Answer, 'kind' | 'instead' | 'say' | 'line' | 'slip'>>(`/${id}/ask/receipt.json`).catch(() => undefined), r = a?.kind === 'answer' ? a.slip?.receipt : undefined;
    if (!a || !r) return undefined;
    const bars = r.lines.map((l, i) => ({ label: l.name, value: l.amount, size: l.cents, sub: l.who, note: i ? '' : r.each, highlight: !!l.hall, partial: false, link: '' }));
    return { id, kind: 'county', name: a.slip!.name, say: [a.say, a.line, a.instead].filter(Boolean).join(' '), bars };
  };

  /* Any place in the country. */
  function draw(id: string, name: string, row?: PlaceRow) {
    const { answer, more } = row ? sayParts(row.say) : { answer: `We don’t have that for ${name} yet.`, more: '' };
    say(part('say'), marked(answer));
    part('more').textContent = more;
    part('more').hidden = !more;
    const figure = box.querySelector<HTMLElement>('.fig'), go = part<HTMLAnchorElement>('go');
    /* A page can leave a place without bars, when its number changed too much to call growth or loss, or nothing is near enough to compare. Then there is no picture to draw. */
    const drawn = !!row && !(chart && (chart.kind === 'bars' || chart.kind === 'versus') && !row.bars?.length);
    if (figure) figure.hidden = !drawn;
    if (chart && row && drawn) drawPlace(box, placeChart({ chart, rows: [row] } as PlaceBlock, row.id), row.name);
    go.href = row && SAME[slug] ? `/${id}/ask/${SAME[slug]}` : `/${id}`;
    go.textContent = `See more about ${name}`;
    go.hidden = false;
    tell(TOWN, { id, name, at: row?.at, value: row?.value });
  }
  const item = ({ id, name, kind, county }: Found): Item => {
    const near = (county ?? '').split('|').filter(Boolean).map((c) => titled(c).replace(/ County$/, ''));
    return { label: `${name}, ${st(id).toUpperCase()}`, href: `/${id}`, sub: kind === 'county' || !county ? KIND[kind] ?? '' : near.length > 1 ? `${near.slice(0, 2).join(', ')}${near.length > 2 ? ' and more' : ''}` : titled(county) };
  };
  /* A question that only counties can answer still takes a town's name. Houston is in four, and the reader knows which is theirs. */
  const fits = (found: Found): Item[] => {
    if (kinds.has(found.kind)) return !few[found.kind] || few[found.kind].includes(found.id) ? [item(found)] : [];
    if (kinds.size > 1 || !kinds.has('county') || !found.county || !['city', 'town', 'school'].includes(found.kind)) return [];
    const counties = found.county.split('|');
    return counties.map((id) => ({ ...item({ id, name: titled(id), kind: 'county' }), sub: `includes ${counties.length > 1 ? 'part of ' : ''}${found.name}` }));
  };
  const only = kinds.has('school') ? ' school' : '';
  const ask = async (typed: string): Promise<Item[]> => {
    /* A street is somebody's home. Enter shows what would be sent. */
    if (hasStreet(typed)) return [{ label: 'Press Enter to see who decides at this address.', sub: '', enter: true }];
    const tries = await Promise.all([typed, ...(only && !/school/i.test(typed) ? [typed.replace(/(,|$)/, `${only}$1`)] : [])].map((q) => findPlaces<{ places: Found[] }>(q).catch(() => ({ places: [] }))));
    const found = tries.flatMap((t) => t.places);
    /* A question about schools is about the district first, and then the few cities and counties that run their own. */
    const all = (only ? [...found.filter((f) => f.kind === 'school'), ...found.filter((f) => f.kind !== 'school')] : found).flatMap(fits);
    return all.filter((a, i) => all.findIndex((b) => b.href === a.href) === i);
  };
  place = combo(box.querySelector<HTMLInputElement>('#cp-place')!, {
    /* The place that was here first stays in the list, whatever state the reader is in. */
    items: async () => [...(box.dataset.examples ? [item({ id: box.dataset.id!, name: box.dataset.name!, kind: box.dataset.kind! })] : []), ...(await held(here)).filter((r) => !box.dataset.examples || r.id !== box.dataset.id).map((r) => ({ ...item({ id: r.id, name: r.name, kind: r.kind }), sub: r.sub || KIND[r.kind] || '' }))], keep: true, ask,
    none: 'No place by that name. Try fewer letters, or add the state.', failed: 'The list did not load. Check your connection and try again.',
    pick: async (hit) => {
      const id = hit.href!.slice(1), name = hit.label.replace(/, [A-Z]{2}$/, ''), now = turns.begin();
      picked = true;
      box.querySelector('[data-example]')?.remove();
      try { const row = (await held(st(id), id)).find((r) => r.id === id) ?? (await receipt(id, name)); if (now()) draw(id, name, row); }
      catch { if (now()) { say(part('say'), [{ text: 'That did not load. Check your connection and pick it again.' }]); part('more').hidden = true; } }
    },
  });
}
document.querySelectorAll<HTMLElement>('[data-country-place]').forEach(setUp);
