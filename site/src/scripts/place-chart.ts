/* Redraws the chart of a "your place" block for the place somebody picked. */
import { chartHtml, chartTable, describe, tableHtml, type Chart } from '../charts/index.ts';

export function drawPlace(box: HTMLElement, chart: Chart, name: string) {
  const plot = box.querySelector<HTMLElement>('.plot')!, part = (key: string) => box.querySelector<HTMLElement>(`[data-${key}]`)!;
  /* A map keeps its shapes and only moves the blue. */
  if (chart.kind === 'map') {
    plot.querySelectorAll('.co').forEach((co) => co.classList.toggle('hi', co.getAttribute('data-k') === name.replace(/ County$/, '')));
    plot.querySelectorAll('.co-name').forEach((n) => n.remove());
  } else plot.innerHTML = chartHtml(chart);
  plot.setAttribute('aria-label', describe(chart));
  part('title').textContent = chart.title;
  part('table').innerHTML = tableHtml(chartTable(chart));
}
