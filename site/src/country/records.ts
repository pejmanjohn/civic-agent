/* The twelve squares, straight from records/. Three questions, four squares each. */
import audits from '../../../records/audits.json';
import budget from '../../../records/budget.json';
import elections from '../../../records/elections.json';
import laws from '../../../records/laws.json';
import lawsuits from '../../../records/lawsuits.json';
import meetings from '../../../records/meetings.json';
import officials from '../../../records/officials.json';
import payments from '../../../records/payments.json';
import questions from '../../../records/questions.json';
import results from '../../../records/results.json';
import services from '../../../records/services.json';
import spending from '../../../records/spending.json';
import taxes from '../../../records/taxes.json';
import type { RecordId } from './types.ts';

export interface Look { id: string; name: string; question: string; where_to_look: string; misleads: string }
export interface Topic { id: RecordId; name: string; question: string; opens: string[]; where_to_look: string; usually: string; misleads: string; look_for: Look[]; who_has_it: string[] }

const all = { officials, meetings, laws, elections, budget, spending, taxes, payments, services, results, audits, lawsuits } as unknown as Record<RecordId, Topic>;
export const rows = questions as { id: string; question: string; records: RecordId[] }[];
export const order = rows.flatMap((r) => r.records);
export const record = (id: RecordId) => all[id];
