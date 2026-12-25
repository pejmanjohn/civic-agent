/* How the readings of the last 90 days came out: each number a second agent looked up, whether it matched ours, and
   what it said of our words. From the `ledger` branch, whose folder is in CIVIC_LEDGER. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Read { source: string; read: string; rows?: { matches?: boolean | null }[]; words?: { says?: string }[] }
export interface Tally { records: number; numbers: number; matched: number; labels: number; misleading: number }

export function tally(days = 90, folder = process.env.CIVIC_LEDGER && join(process.env.CIVIC_LEDGER, 'reads')): Tally | undefined {
  if (!folder || !existsSync(folder)) return undefined;
  const since = new Date(Date.now() - days * 864e5).toISOString(), lines = readdirSync(folder).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return JSON.parse(l) as Read; } catch { return []; } })).filter((r) => r.read >= since);
  /* A row without a number, or whose document wouldn't open, says nothing either way. */
  const rows = lines.flatMap((r) => r.rows ?? []).filter((r) => typeof r.matches === 'boolean'), words = lines.flatMap((r) => r.words ?? []).filter((w) => /^(fair|misleads)/.test(w.says ?? ''));
  return { records: new Set(lines.map((r) => r.source)).size, numbers: rows.length, matched: rows.filter((r) => r.matches).length, labels: words.length, misleading: words.filter((w) => w.says!.startsWith('misleads')).length };
}
