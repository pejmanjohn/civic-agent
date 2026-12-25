/* The map on the page of a state or a county. It is the one from the home page, already gone in. On a county's page it
   begins one step closer. A step has an address of its own (/tx#presidio-county), and Back goes back out. */
import { frameOf, type Close } from '../country/closeup.ts';
import { closeup, shapes, type Around } from './closeup.ts';
import '../styles/map.css';

const PARTS = '<svg class="close1" role="group"><g></g></svg><div class="tags"></div><a class="back1" hidden></a><div class="maptip" hidden></div>';
function stand(box: HTMLElement, c: Close) {
  const { state, name, county } = box.dataset as Record<string, string>, stage = box.querySelector<HTMLElement>('.stage')!, fresh = !stage.querySelector('.close1');
  if (fresh) { stage.innerHTML = PARTS; box.append(Object.assign(document.createElement('p'), { className: 'how1', innerHTML: '<span></span> <a hidden></a>' })); }
  const part = <T extends Element>(s: string) => box.querySelector(s) as T, svg = part<SVGSVGElement>('.close1'), back = part<HTMLAnchorElement>('.back1'), says = part<HTMLElement>('.how1 span'), more = part<HTMLAnchorElement>('.how1 a');
  svg.removeAttribute('viewBox');
  svg.setAttribute('aria-label', `Map of ${name}. Each dot is a city or town.`);
  const zoom = closeup(stage, state, c, { group: part('.close1 g'), tags: part('.tags'), tip: part('.maptip'), quiet: () => false, frame: county ? undefined : frameOf(c), stepped: (key, around) => { if (key) history.pushState({ step: key, around }, '', `#${key}`); tell(); } });
  function tell() {
    const { county: at, deep } = zoom.look(), here = at?.page === county && !!county;
    /* The whole state has no way back on the map. The top of the page has one. */
    back.hidden = !at;
    back.textContent = deep ? at!.name : name; back.href = `/${state}`;
    says.textContent = at ? 'Press your town.' : matchMedia('(hover: hover)').matches ? 'Each dot is a town. Point at one to see its name.' : 'Each dot is a town. Press near yours to look closer.';
    more.hidden = !at?.page || here;
    if (at?.page) { more.href = `/${state}/${at.page}`; more.textContent = `More about ${at.name}`; }
  }
  const key = () => decodeURIComponent(location.hash.slice(1)), go = (ms?: number) => { back.hidden = !(key() || county); const done = zoom.to(key() || county || '', (history.state as { around?: Around } | null)?.around, ms) ?? zoom.state(ms); tell(); return done; };
  /* On a state's page one step back is the state, without leaving. On a county's page it is the state's own page. */
  back.addEventListener('click', (e) => { if (zoom.out()) { e.preventDefault(); tell(); return; } if (county || !zoom.look().county || e.metaKey || e.ctrlKey) return; e.preventDefault(); if ((history.state as { step?: string } | null)?.step) history.back(); else { history.replaceState(null, '', location.pathname); go(); } });
  addEventListener('popstate', () => go());
  go(0);
}
for (const box of document.querySelectorAll<HTMLElement>('.state-map[data-state]')) {
  const begin = () => shapes(box.dataset.state!).then((c) => stand(box, c), () => {});
  /* The shapes come when the map is about to be seen. */
  const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); begin(); } }, { rootMargin: '400px' });
  seen.observe(box);
}
