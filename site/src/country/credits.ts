import { find, folders, github } from './sources.ts';
import type { Hands } from './types.ts';

export function handsOf(state: string): Record<string, Hands> {
  return Object.fromEntries(folders(state).flatMap((id) => {
    const added = github(find(id)?.meta.added_by);
    return added ? [[id, { added }]] : [];
  }));
}
