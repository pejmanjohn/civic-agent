/* "How much did the state pay [King County]?" Runs in the build and again in the browser. */
import type { Chart } from '../charts/types.ts';
import { words } from './format.ts';

export type PayeeRow = [name: string, slug: string, amount: number];

export function payeeStory(rows: PayeeRow[], total: number, name: string): { chart: Chart; answer: { text: string; n?: boolean }[] } {
  const i = rows.findIndex((r) => r[0] === name), size = 8;
  /* The largest few, then the one picked with its neighbours. */
  const shown = i < size ? rows.slice(0, size) : [...rows.slice(0, 5), ...rows.slice(i - 1, i + 2)];
  const share = (v: number) => words((v / total) * 100, 'percent');
  return {
    answer: [{ text: words(rows[i][2]), n: true }, { text: ` last fiscal year. That is ${share(rows[i][2])} of all the payments in its checkbook.` }],
    chart: {
      kind: 'bars', unit: 'usd', noun: 'Recipient', title: i < size ? 'The largest recipients' : `The five largest recipients, and ${name} with its neighbors in size`,
      series: [{ name: 'Payments', points: shown.map((r) => ({ label: r[0], value: r[2], highlight: r[0] === name, link: r[1] ? `/wa/payments/${r[1]}` : '', more: [`${share(r[2])} of all payments`] })) }],
    },
  };
}
