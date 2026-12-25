/* How the readings of the last 90 days came out: each number a second agent looked up, whether it matched ours, and
   what it said of our words. From the `ledger` branch, whose folder is in CIVIC_LEDGER. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readers } from './credits.ts';
import { elsewhere } from './sources.ts';
import { num } from './words.ts';

interface Read { source: string; read: string; rows?: { matches?: boolean | null }[]; words?: { says?: string }[] }
export interface Tally { records: number; numbers: number; matched: number; labels: number; misleading: number }

export function tally(days = 90, folder = process.env.CIVIC_LEDGER && join(process.env.CIVIC_LEDGER, 'reads')): Tally | undefined {
  if (!folder || !existsSync(folder)) return undefined;
  const since = new Date(Date.now() - days * 864e5).toISOString(), lines = readdirSync(folder).filter((f) => f.endsWith('.jsonl')).flatMap((f) => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return JSON.parse(l) as Read; } catch { return []; } })).filter((r) => r.read >= since);
  /* A row without a number, or whose document wouldn't open, says nothing either way. */
  const rows = lines.flatMap((r) => r.rows ?? []).filter((r) => typeof r.matches === 'boolean'), words = lines.flatMap((r) => r.words ?? []).filter((w) => /^(fair|misleads)/.test(w.says ?? ''));
  return { records: new Set(lines.map((r) => r.source)).size, numbers: rows.length, matched: rows.filter((r) => r.matches).length, labels: words.length, misleading: words.filter((w) => w.says!.startsWith('misleads')).length };
}

const WAY = 'A second agent, picked by lot, reads the document without seeing our copy.';
/** What is true today about second readings, counted from the records and not remembered by anybody. With an id, about that record. */
export function again(id = ''): string {
  if (id) return readers(id).length ? 'A second agent, picked by lot, read the document without seeing our copy.' : 'No second agent has read this one yet.';
  const all = elsewhere(), read = all.filter((r) => readers(r).length > 0).length;
  if (!all.length || read === all.length) return WAY;
  return read ? `${WAY} That has happened for ${num(read)} of the ${num(all.length)} newest records so far.` : `${WAY.replace(' reads ', ' is to read ')} None of the ${num(all.length)} newest records has had that yet.`;
}
/** How a number gets here, said the same way everywhere. */
export const how = (id = '') => `An agent finds the official document and copies it. A machine opens the document and finds each number in it. ${again(id)}`;
