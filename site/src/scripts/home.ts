/* The question on the front page with a payee to change. */
import { chartHtml, describe } from '../charts/index.ts';
import { payeeStory, type PayeeRow } from '../lib/payees.ts';
import { combo } from './combo.ts';
import { say } from './dom.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const { total, rows } = JSON.parse($('payee-data').textContent!) as { total: number; rows: PayeeRow[] }, plot = $('payee-plot'), slug = Object.fromEntries(rows.map((r) => [r[0], r[1]]));
combo($('payee'), {
  items: rows.map((r) => ({ label: r[0], sub: '' })), keep: true, none: 'Not among the largest. Search every recipient on the Who got paid page.',
  pick: ({ label }) => {
    const story = payeeStory(rows, total, label), go = $<HTMLAnchorElement>('payee-go');
    say($('payee-answer'), story.answer);
    plot.innerHTML = chartHtml(story.chart);
    plot.setAttribute('aria-label', describe(story.chart));
    $('payee-title').textContent = story.chart.title;
    go.href = slug[label] ? `/wa/payments/${slug[label]}` : '/wa/payments';
    go.textContent = `See every year for ${label}`;
  },
});
