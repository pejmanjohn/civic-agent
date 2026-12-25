/* The trail for a page that is built ahead: worked out from its address, with names from the registry. */
import { rows, states } from './db.ts';
import { trail } from './slots.ts';
import type { Card, Named } from './types.ts';
import { called, COUNTRY, esc } from './words.ts';

/** A state is one step below the whole country. */
export const stateTrail = () => `<ol><li>${COUNTRY}</li></ol>`;

const PARTS: Record<string, string> = { answers: 'Answers', stories: 'Stories', compare: 'Compare', payments: 'Who got paid', sources: 'Sources', places: 'Places' };
const line = (steps: Named[]) => `<ol><li>${COUNTRY}</li>${steps.map((s) => `<li><a href="/${s.id}">${esc(s.name)}</a></li>`).join('')}</ol>`;

/** The steps above a page. The page says its own name itself. */
export function trailFor(path: string): string | undefined {
  const [, st, part, ...rest] = path.split('/'), state = states().find((s) => s.id === st);
  if (!state) return undefined;
  if (!part) return stateTrail();
  if (PARTS[part]) return line(rest.length ? [state, { id: `${st}/${part}`, name: PARTS[part] }] : [state]);
  /* A source sits inside its place: civic.sh/id/boise/budget. */
  const inner = rows<{ place: string; name: string }>('SELECT p.id AS place, p.name FROM sources s JOIN places p ON p.pk = s.place WHERE s.id = ?', path.slice(1))[0];
  if (inner) return line(inner.place === st ? [state] : [state, { id: inner.place, name: called(inner.name) }]);
  const [row] = rows<{ json: string }>('SELECT json FROM cards WHERE id = ?', path.slice(1));
  return row ? trail(JSON.parse(row.json) as Card, state.name) : line([state]);
}
