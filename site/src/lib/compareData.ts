/* The figures the compare page needs for one place, as small as they can be. Build time only. */
import { load } from '../data.ts';
import type { CompareKind, ComparePlace } from './compareTable.ts';
import { rows, table, type SchoolFile, type TableName } from './placeData.ts';

export const TABLES: Record<CompareKind, TableName> = { city: 'cities', county: 'counties', school: 'schools' };
const cents = (v: number) => Math.round(v * 100) / 100;

export function comparePlace(kind: CompareKind, slug: string): ComparePlace {
  const entry = table(TABLES[kind]).rows.find((r) => r.slug === slug);
  if (!entry) throw new Error(`Nothing to compare for ${kind} ${slug}`);
  return {
    slug, name: entry.name, kind, ...(kind === 'school' ? { type: load<SchoolFile>(`schools/${slug}.json`).type } : {}),
    years: rows(TABLES[kind], slug).map((r) => {
      const jumped = r.services.filter((s) => s.flagged).map((s) => s.name);
      return {
        year: r.year, ...(r.provisional ? { early: true as const } : {}), ...(r.wrong ? { wrong: true as const } : {}), people: cents(r.people), all: cents(r.all), core: cents(r.core),
        each: Object.fromEntries(r.services.map((s) => [s.name, cents(s.each)])), ...(jumped.length ? { jumped } : {}),
      };
    }),
  };
}

/** Everything that can be picked: name, address and county. Leaves out places with no figures at all. */
export const choices = (kind: CompareKind): [string, string, string][] =>
  table(TABLES[kind]).rows.filter((r) => rows(TABLES[kind], r.slug).length).map((r) => [r.name, r.slug, r.county]);
