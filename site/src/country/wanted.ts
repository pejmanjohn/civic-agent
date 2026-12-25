/* What is needed most, from the lists ./civic build writes to build/site/wanted/. Without a list the pages say nothing about it. */
import { has, load } from '../data.ts';
import { rows } from './db.ts';
import { record, thing } from './records.ts';
import { web } from './sources.ts';
import type { RecordId } from './types.ts';
import { called, full, promptFor } from './words.ts';
import type { Kind } from './types.ts';

interface Item { id: string; place: string; record: RecordId; kind: 'load' | 'link' | 'check'; title: string; lights: number; where: string }
/** Something an agent can take, with the line that asks for it. */
export interface Job { title: string; place: string; name: string; lights: number; where?: string; line: string }

function jobs(items: Item[]): Job[] {
  return items.flatMap((i) => {
    const [p] = rows<{ name: string; kind: Kind; state: string }>('SELECT p.name, p.kind, s.name AS state FROM places p JOIN places s ON s.id = p.state WHERE p.id = ? AND p.active = 1', i.place);
    if (!p) return [];
    const name = full({ id: i.place, kind: p.kind, name: called(p.name) }, p.state);
    return [{ title: i.title, place: i.place, name, lights: i.lights, where: web(i.where), line: promptFor(name, record(i.record).ask ?? (i.record === 'budget' ? 'the budget' : thing(i.record))) }];
  });
}
const list = (file: string) => (has(`wanted/${file}.json`) ? load<Item[]>(`wanted/${file}.json`) : []);
/** Files from one state that would light many places at once, the most first. */
export const stateFiles = (state: string, most = 9) => jobs(list(state).filter((i) => i.kind === 'load' && i.place === state && i.lights >= 10).toSorted((a, b) => b.lights - a.lights).slice(0, most));
/** The best of the whole country, one from each state. */
export const best = (most = 8) => jobs([...Map.groupBy(list('us').filter((i) => i.kind === 'load' && i.lights >= 10), (i) => i.place.split('/')[0]).values()].map(([first]) => first).slice(0, most));
