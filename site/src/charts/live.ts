/* What a reader can change on the charts of a page about the country: their own state on strands and on a dotmap, and
   the town they picked on a dotmap. The parts of a page tell each other with two events on the document, so the
   chart and the box under it always speak of the same place. Nothing is stored. */
import { still } from '../scripts/screen.ts';
import { chartHtml, describe } from './index.ts';
import { PAINT, pin, type Ground } from './dotmap.ts';
import { unpack, type Packed } from './own.ts';
import { STATE, tell, TOWN, type Town } from './say.ts';

function own(line: HTMLElement) {
  const figure = line.closest<HTMLElement>('.fig')!, plot = figure.querySelector<HTMLElement>('.plot')!, select = line.querySelector('select')!, say = line.querySelector<HTMLElement>('[data-own-say]');
  const data = figure.querySelector('[data-strands]'), chart = data && unpack(JSON.parse(data.textContent!) as Packed), says = say && (JSON.parse(line.dataset.says!) as Record<string, string>);
  const show = (state: string) => {
    if (![...select.options].some((o) => o.value === state)) return;
    select.value = state;
    if (say) say.textContent = says![state] ?? '';
    if (chart) {
      const now = { ...chart, own: state };
      plot.innerHTML = chartHtml(now);
      plot.setAttribute('aria-label', describe(now));
      plot.querySelector('g.mine')?.classList.add('fresh');
    } else plot.querySelectorAll('.lines .st').forEach((st) => { const mine = st.getAttribute('data-place') === state; st.classList.toggle('own', mine); if (mine) st.parentNode!.append(st); });
  };
  select.addEventListener('change', () => { show(select.value); tell(STATE, select.value); });
  /* A line or a state can be picked where it is drawn. */
  plot.addEventListener('click', (e) => {
    const mark = (e.target as Element).closest('[data-place], [data-m]'), state = mark?.getAttribute('data-place') ?? plot.querySelector(`[data-place][data-m="${mark?.getAttribute('data-m')}"]`)?.getAttribute('data-place');
    if (state && state !== select.value) { show(state); tell(STATE, state); }
  });
  document.addEventListener(STATE, (e) => { const state = (e as CustomEvent<string>).detail; if (state !== select.value) show(state); });
  /* The box about the reader's place asks where they are and tells everybody. Without one on the page, ask here. */
  if (!document.querySelector('[data-country-place]')) { const now = still(); fetch('/where').then((r) => r.json()).then(({ state }: { state?: string }) => { if (now() && state && !select.value) show(state); }).catch(() => {}); }
}

function towns(map: HTMLElement) {
  const cones = JSON.parse(map.dataset.cones!) as Ground['cones'], figure = map.closest<HTMLElement>('.fig')!;
  let mark: HTMLElement | undefined;
  /* Paper is always light, and somebody reading in the dark never loaded the light picture. It would print as an empty
     map, so the page keeps the picture and the two colors it has. */
  const dots = map.querySelector<HTMLElement>('.ink')!, plot = map.closest<HTMLElement>('.plot')!, kept = matchMedia('(prefers-color-scheme: dark)');
  const now = () => ({ picture: getComputedStyle(dots).backgroundImage, theme: kept.matches ? 'dark' as const : 'light' as const });
  let shown = now();
  new ResizeObserver(() => { if (!matchMedia('print').matches) shown = now(); }).observe(map);
  kept.addEventListener('change', () => { if (!matchMedia('print').matches) shown = now(); });
  addEventListener('beforeprint', () => { dots.style.backgroundImage = shown.picture; plot.style.setProperty('--blue', PAINT[shown.theme][0]); plot.style.setProperty('--other', PAINT[shown.theme][1]); });
  addEventListener('afterprint', () => { dots.style.removeProperty('background-image'); plot.style.removeProperty('--blue'); plot.style.removeProperty('--other'); });
  document.addEventListener(TOWN, (e) => {
    const { id, name, at, value } = (e as CustomEvent<Town>).detail, box = document.querySelector<HTMLElement>('[data-country-place] .links');
    mark?.remove();
    document.getElementById('on-the-map')?.remove();
    if (!at) return;
    const { left, top } = pin(cones, id.split('/')[0], at[0], at[1]), words = document.createElement('span');
    if (left < 0 || left > 1 || top < 0 || top > 1) return;
    mark = document.createElement('div');
    mark.className = `dm-town${left > 0.55 ? ' left' : ''}${top < 0.2 ? ' under' : ''}`;
    mark.style.cssText = `left:${left * 100}%;top:${top * 100}%`;
    words.append(Object.assign(document.createElement('b'), { textContent: name }), value === undefined ? '' : Math.abs(value) < 0.05 ? ', the same' : `, ${value < 0 ? 'down' : 'up'} ${Math.abs(value).toFixed(1)}%`);
    mark.append(words);
    map.append(mark);
    /* The map is above the box where people pick, so give them a way back to it. */
    const go = Object.assign(document.createElement('button'), { id: 'on-the-map', type: 'button', className: 'plain', textContent: 'See it on the map' });
    go.addEventListener('click', () => figure.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }));
    box?.querySelector('a')?.after(go);
  });
}
document.querySelectorAll<HTMLElement>('[data-own]').forEach(own);
document.querySelectorAll<HTMLElement>('.dotmap[data-cones]').forEach(towns);
