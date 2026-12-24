/* The trail for a page that is built ahead: worked out from its address, with names from the registry. */
import { rows, states } from './db.ts';
import { home } from './map.ts';
import { record } from './records.ts';
import { trail } from './slots.ts';
import type { Card, Named, Other, RecordId } from './types.ts';
import { esc } from './words.ts';

const stateMenu = (here: string) => `<div class="hop-list wide"><p>Bold means some lights are on.</p><ul>${states().map((s) => `<li${s.lit ? ' class="on"' : ''}><a href="/${s.id}"${s.id === here ? ' aria-current="page"' : ''}>${esc(s.name)}</a></li>`).join('')}</ul></div>`;
/** The step for a state, with a menu of all the others. */
export const stateTrail = (id: string) => `<ol><li><a href="/"><span class="long">United States</span><span class="brief">U.S.</span></a></li><li class="here"><details class="hop"><summary aria-current="page">${esc(states().find((s) => s.id === id)!.name)}</summary>${stateMenu(id)}</details></li></ol>`;

const PARTS: Record<string, string> = { answers: 'Answers', stories: 'Stories', compare: 'Compare', payments: 'Who got paid', sources: 'Sources', places: 'Places' };
const line = (steps: Named[], last: string) => `<ol>${[{ id: '', name: '' }, ...steps].map((s) => `<li><a href="/${s.id}">${s.name ? esc(s.name) : '<span class="long">United States</span><span class="brief">U.S.</span>'}</a></li>`).join('')}<li class="here"><span aria-current="page">${esc(last)}</span></li></ol>`;

export function trailFor(path: string, title = ''): string | undefined {
  const [, st, part, ...rest] = path.split('/'), state = states().find((s) => s.id === st);
  if (!state) return undefined;
  if (!part) return stateTrail(st);
  if (PARTS[part]) return rest.length ? line([state, { id: `${st}/${part}`, name: PARTS[part] }], part === 'answers' || part === 'stories' ? 'This one' : title) : line([state], PARTS[part]);
  /* A source sits inside its place: civic.sh/id/boise/budget. */
  const inner = rows<{ place: string; name: string }>('SELECT p.id AS place, p.name FROM sources s JOIN places p ON p.pk = s.place WHERE s.id = ?', path.slice(1))[0];
  if (inner) {
    const word = path.slice(path.lastIndexOf('/') + 1).split('-')[0];
    return line(inner.place === st ? [state] : [state, { id: inner.place, name: inner.name }], word === 'about' ? 'About' : record(word as RecordId).name);
  }
  const id = path.slice(1), [row] = rows<{ json: string; county: string; lat: number | null; lon: number | null }>('SELECT c.json, p.county, p.lat, p.lon FROM places p JOIN cards c ON c.id = p.id WHERE p.id = ?', id);
  if (!row) return line([state], title);
  const card = JSON.parse(row.json) as Card, county = home(rows<Named & { geoid: string }>('SELECT id, name, geoid FROM places WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(row.county.split('|'))), row.lat, row.lon), first = county?.id ?? '';
  const beside = card.kind === 'county'
    ? rows<Other>(`SELECT id, name, kind, function FROM places WHERE state = ? AND kind = 'county' AND active = 1 ORDER BY name`, st)
    : rows<Other>(`SELECT p.id, p.name, p.kind, p.function FROM counties c JOIN places p ON p.pk = c.place WHERE c.county = (SELECT pk FROM places WHERE id = ?) AND p.kind = ? AND p.active = 1 AND p.id != ? ORDER BY p.population DESC, p.name`, first, card.kind, id);
  return trail(card, state.name, county ? [county] : [], beside, card.kind === 'county' ? `Counties in ${state.name}` : `Also in ${county?.name ?? state.name}`);
}
