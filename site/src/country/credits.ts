/* Who added each record of a state, and who read it again. Names come from `added_by` in each folder and from the
   reads kept in the `ledger` branch, whose folder is in CIVIC_LEDGER. Without either there is nothing to say. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { find, folders, github } from './sources.ts';
import type { Hands } from './types.ts';

export function readers(id: string): string[] {
  const file = process.env.CIVIC_LEDGER && join(process.env.CIVIC_LEDGER, 'reads', `${id.replaceAll('/', '__')}.jsonl`);
  if (!file || !existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return github((JSON.parse(l) as { reader?: string }).reader) ?? []; } catch { return []; } });
}
export function handsOf(state: string): Record<string, Hands> {
  return Object.fromEntries(folders(state).flatMap((id) => {
    const added = github(find(id)?.meta.added_by), read = [...new Set(readers(id))].filter((r) => r !== added);
    return added || read.length ? [[id, { ...(added && { added }), ...(read.length && { read }) }]] : [];
  }));
}
