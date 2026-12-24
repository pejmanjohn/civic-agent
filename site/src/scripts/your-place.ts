/* Wires every "your place" block. The list of places loads when the block comes near the screen. */
import { chartHtml, chartTable, describe, tableHtml } from '../charts/index.ts';
import { placeChart, sayParts, type PlaceBlock, type PlaceRow } from '../lib/place.ts';
import { marked } from '../lib/text.ts';
import { combo } from './combo.ts';
import { say } from './dom.ts';
import { forget, kindsOf, remember, saved } from './remember.ts';

function setUp(box: HTMLElement) {
  const input = box.querySelector<HTMLInputElement>('input')!, plot = box.querySelector<HTMLElement>('.plot')!, first = box.dataset.id!;
  const part = <T extends HTMLElement>(name: string) => box.querySelector<T>(`[data-${name}]`)!;
  let block: PlaceBlock | undefined, shown = first, loading: Promise<PlaceBlock> | undefined;
  const load = () => (loading ??= fetch(`/data/your-place/${box.dataset.yourPlace}.json`).then(async (reply) => {
    if (!reply.ok) throw new Error(String(reply.status));
    return (block = (await reply.json()) as PlaceBlock);
  }).catch((error) => { loading = undefined; throw error; }));

  function draw(row: PlaceRow) {
    if (row.id === shown) return;
    shown = row.id;
    const chart = placeChart(block!, row.id), { answer, more } = sayParts(row.say), rest = box.querySelector<HTMLElement>('[data-more]');
    say(part('say'), marked(answer));
    if (rest) { rest.textContent = more; rest.hidden = !more; }
    /* A map keeps its shapes and only moves the blue. */
    if (chart.kind === 'map') plot.querySelectorAll('.co').forEach((co) => co.classList.toggle('hi', co.getAttribute('data-k') === row.name.replace(/ County$/, '')));
    else plot.innerHTML = chartHtml(chart);
    if (chart.kind === 'map') plot.querySelectorAll('.co-name').forEach((n) => n.remove());
    plot.setAttribute('aria-label', describe(chart));
    part('title').textContent = chart.title;
    part('table').innerHTML = tableHtml(chartTable(chart));
    const go = box.querySelector<HTMLAnchorElement>('[data-go]');
    if (go && row.link) { go.href = row.link; go.textContent = `See everything on ${row.name}`; }
  }

  const box2 = combo(input, {
    items: async () => (await load()).rows.map((r) => ({ label: r.name, sub: r.sub ?? '' })), keep: true,
    none: 'No place by that name here.', failed: 'The list did not load. Check your connection and try again.',
    pick: (hit) => { const row = block!.rows.find((r) => r.name === hit.label)!; draw(row); remember(row); },
  });
  const follow = async () => {
    const mine = saved(), known = kindsOf(mine), button = part<HTMLButtonElement>('forget');
    button.hidden = !known.length;
    if (!known.length && shown === first) return;
    /* The kind of place picked last comes first. A list with cities and counties shows the county then. */
    const rows = (await load()).rows, row = known.flatMap((kind) => rows.find((r) => r.kind === kind && r.id === mine[kind]) ?? [])[0] ?? rows.find((r) => r.id === first)!;
    draw(row);
    box2.set(row.name);
    part('kept').hidden = Boolean(mine[row.kind]);
  };
  part('forget').addEventListener('click', forget);
  document.addEventListener('my-place', () => { follow().catch(() => {}); });
  new IntersectionObserver((seen, watch) => { if (seen.some((s) => s.isIntersecting)) { watch.disconnect(); load().then(follow, () => {}); } }, { rootMargin: '700px' }).observe(box);
}
document.querySelectorAll<HTMLElement>('[data-your-place]').forEach(setUp);
