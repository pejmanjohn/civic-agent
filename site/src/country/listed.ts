/* The places whose pages the Worker draws and that say something a person would look for. They go in the sitemap beside the
   pages that are built, so that a town in Ohio can be found as well as one in Washington. */
import { rows } from './db.ts';

/** What makes a page worth opening. How many people live or work there, and what the place is called, don't. */
const TELLS = ['police', 'spending', 'biggest', 'tax-bill', 'property-tax', 'per-student', 'students', 'teachers', 'water', 'debt', 'crime', 'voted'];
const ENOUGH = 2;

/** Every place with a record of its own, or with two things to tell. The rest are asked for by name, and nobody is sent there. */
export function listed(): string[] {
  const asked = rows<{ id: string; lit: number; facts: string | null }>(`SELECT p.id, json_extract(c.json, '$.lit') AS lit, f.json AS facts FROM places p JOIN cards c ON c.id = p.id
    LEFT JOIN facts f ON f.place = p.pk WHERE p.active = 1 AND p.kind NOT IN ('state', 'country') ORDER BY p.id`);
  return asked.filter(({ lit, facts }) => lit > 0 || TELLS.filter((t) => facts?.includes(`"id":"${t}"`)).length >= ENOUGH).map(({ id }) => id);
}
