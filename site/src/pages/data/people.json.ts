/* Everybody named beside a record. The Worker shows a profile photo only for these. */
import { states } from '../../country/db.ts';
import { handsOf } from '../../country/credits.ts';

export const GET = () => new Response(JSON.stringify([...new Set([...states().map((s) => s.id), 'us', 'tribes'].flatMap((id) => Object.values(handsOf(id)).flatMap((h) => [h.added ?? [], h.read ?? []].flat())))].sort()), { headers: { 'content-type': 'application/json' } });
