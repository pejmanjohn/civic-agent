/* The school districts that serve each town of a state, by the ends of their addresses. A link that somebody passes on names
   one of these and no other, so it never points at a few homes. See registry/town_schools.py. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { states } from '../../country/db.ts';

const towns = () => readFileSync(resolve('../registry/evidence/town-schools.tsv'), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t'));
export const getStaticPaths = () => {
  const all = Object.groupBy(towns(), ([town]) => town.slice(0, 2));
  return states().map((s) => ({ params: { state: s.id }, props: { towns: Object.fromEntries((all[s.id] ?? []).map(([town, schools]) => [town.slice(3), schools.split(' ')])) } }));
};
export const GET = ({ props }: { props: { towns: Record<string, string[]> } }) => new Response(JSON.stringify(props.towns), { headers: { 'content-type': 'application/json' } });
