/* The names behind the search on /wa/payments. A name is in one small file for the first two letters of
   each of its words, so "children's" finds Seattle Children's Hospital. The page fetches one file as
   the reader types. */
import { listed, payees } from '../../../../lib/payee-data.ts';
import { tidy } from '../../../../lib/payee-names.ts';
import { payeeWords, SKIP } from '../../../../lib/payee-find.ts';

type Row = [name: string, latest: number | null, total: number, slug: string | null, also?: string];
let parts: Map<string, Row[]> | undefined;
function build() {
  if (parts) return parts;
  parts = new Map();
  const also = new Map(payees().filter((p) => p.raw_names.some((n) => tidy(n) !== p.title)).map((p) => [p.name, p.raw_names.join(' ')]));
  for (const [name, total, latest, slug] of listed()) {
    const more = also.get(name), row: Row = [tidy(name), latest === null ? null : Math.round(latest), Math.round(total), slug, ...(more ? [more] as [string] : [] as unknown as [string])];
    const words = payeeWords(`${name} ${more ?? ''}`), kept = words.filter((w) => !SKIP.has(w));
    for (const key of new Set((kept.length ? kept : words).map((w) => w.slice(0, 2)))) { if (!parts.has(key)) parts.set(key, []); parts.get(key)!.push(row); }
  }
  for (const rows of parts.values()) rows.sort((a, b) => b[2] - a[2]);
  return parts;
}
export const getStaticPaths = () => [...build()].map(([part, rows]) => ({ params: { part }, props: { rows } }));
export const GET = ({ props }: { props: { rows: Row[] } }) => new Response(JSON.stringify(props.rows), { headers: { 'content-type': 'application/json' } });
