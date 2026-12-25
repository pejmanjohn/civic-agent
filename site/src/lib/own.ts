/* Washington's own records are newer than the national ones, and the page of an answer uses them. So a row there says what
   its own page says: a list with $483 may not lead to a page with $732. The answers come from the Worker's code, while the
   site is built, so the packages in mcp/ have to be there. Only a draft goes without. Build time only. */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Answer } from '../country/answer.ts';
import type { Row } from '../country/rows.ts';

const { at, ready } = (await import(/* @vite-ignore */ pathToFileURL(resolve('scripts/answers.mjs')).href)) as { ready: boolean; at(path: string): Promise<Answer | undefined> };
if (!ready && !process.env.CIVIC_DRAFT) throw new Error('The packages in mcp/ are missing. Run npm ci there first, or build with CIVIC_DRAFT=1.');
const number = (answer: string) => /\$?\d[\d,.]*\d|\d/.exec(answer.split('**')[1] ?? '')?.[0];
export async function own(rows: Row[]): Promise<Row[]> {
  if (!ready) return rows;
  return Promise.all(rows.map(async (r) => {
    const a = r.href.includes('/ask/') ? await at(r.href) : undefined, n = number(r.answer);
    if (a?.kind !== 'answer' || !n || [a.word, a.say, a.line, ...(a.draw?.rows ?? []).map((x) => x.says)].join(' ').includes(n)) return r;
    return { ...r, question: a.question, answer: [a.word, a.say].filter(Boolean).join(' '), when: '' };
  }));
}
