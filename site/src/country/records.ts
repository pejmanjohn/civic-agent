/* The twelve kinds of record, straight from records/. Three questions, four records each. */
import audits from '../../../records/audits.json' with { type: 'json' };
import budget from '../../../records/budget.json' with { type: 'json' };
import elections from '../../../records/elections.json' with { type: 'json' };
import firsts from '../../../records/first.json' with { type: 'json' };
import laws from '../../../records/laws.json' with { type: 'json' };
import lawsuits from '../../../records/lawsuits.json' with { type: 'json' };
import meetings from '../../../records/meetings.json' with { type: 'json' };
import officials from '../../../records/officials.json' with { type: 'json' };
import payments from '../../../records/payments.json' with { type: 'json' };
import questions from '../../../records/questions.json' with { type: 'json' };
import results from '../../../records/results.json' with { type: 'json' };
import services from '../../../records/services.json' with { type: 'json' };
import spending from '../../../records/spending.json' with { type: 'json' };
import taxes from '../../../records/taxes.json' with { type: 'json' };
import type { Kind, RecordId } from './types.ts';

export interface Look { id: string; name: string; question: string; where_to_look: string; misleads: string }
export interface Topic { id: RecordId; name: string; /** What is in it, in a few words. */ line: string; /** What to ask an agent for, such as "council votes". */ ask?: string; question: string; opens: string[]; where_to_look: string; usually: string; misleads: string; look_for: Look[]; who_has_it: string[] }

const all = { officials, meetings, laws, elections, budget, spending, taxes, payments, services, results, audits, lawsuits } as unknown as Record<RecordId, Topic>;
export const rows = questions as { id: string; question: string; records: RecordId[] }[];
export const order = rows.flatMap((r) => r.records);
export const record = (id: RecordId) => all[id];
/** What it is called inside a sentence: "Cuyahoga County’s payments". */
export const thing = (id: RecordId) => ({ laws: 'votes and laws', spending: 'spending', payments: 'payments' } as Partial<Record<RecordId, string>>)[id] ?? all[id].name.toLowerCase();

/** A good record to look for first, as a question a resident would ask. */
export interface First { record: RecordId; asks: string; look: string }
const first = firsts as unknown as { kinds: Partial<Record<Kind, First[]>>; does: Record<string, First[]> };
/* What a special government does, from the Census Bureau's words for it. */
const DOES: [RegExp, string][] = [[/post-secondary/i, 'Colleges'], [/fire/i, 'Fire'], [/librar/i, 'Libraries'], [/transit/i, 'Transit'], [/highway/i, 'Roads'], [/park(?!ing)/i, 'Parks'], [/water supply|water\/sewer/i, 'Water'], [/sewer/i, 'Sewers'], [/hospital/i, 'Hospitals'], [/housing/i, 'Housing']];
export const firstFor = (kind: Kind, does = ''): First[] => [...(first.does[DOES.find(([test]) => test.test(does))?.[1] ?? ''] ?? []), ...(first.kinds[kind] ?? [])];
