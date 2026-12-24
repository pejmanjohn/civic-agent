/* The search index, trimmed to what the search box needs. Fetched when someone uses the box. */
import { has, load } from '../../data.ts';

const KINDS = ['city', 'county', 'school', 'answer', 'state', 'vendor', 'special'];
interface Entry { name: string; kind: string; path: string; county?: string; aliases?: string[] }

export function GET() {
  const rows = has('search.json') ? load<Entry[]>('search.json') : [];
  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return new Response(JSON.stringify(rows.map((r) => {
    const kind = KINDS.indexOf(r.kind);
    if (kind < 0) throw new Error(`Search has a new kind: ${r.kind}`);
    return [r.name, kind, r.path, r.county ?? '', (r.aliases ?? []).filter((a) => plain(a) !== plain(r.name))];
  })), { headers: { 'content-type': 'application/json' } });
}
