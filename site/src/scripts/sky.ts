/* A press on a light says whose it is. The cloud is worked out again from the same files, so the page itself carries no list of names. It comes only when somebody
   touches the sky, and a swipe that begins there moves the page as everywhere else. */
import { band, beside, BOXES, keyOf, lightsOf, paged, poolOf, type MoreFile, type Set3, type Spot } from '../country/lights.ts';
import type { ExploreFile } from '../country/explore.ts';
import { day } from '../country/words.ts';

const load = async <T>(path: string): Promise<T> => { const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json() as Promise<T>; };
const MONTH = (s: string) => day(s).replace(/ \d+,/, '');
/** How near a finger has to be, in pixels. */
const NEAR = 26;

export async function ready(sky: HTMLElement) {
  const set = sky.dataset.set!.split(' ') as Set3, me = Number(sky.dataset.me), state = /([a-z]{2})(?:-votes)?$/.exec(set[0])![1]!, pool = poolOf(set), said = beside(keyOf(set), sky.querySelector('.own2 small')?.textContent ?? '');
  const base = await load<ExploreFile>(`/homes/explore/${state}.json`), more = set[0].startsWith('explore/') ? undefined : await load<MoreFile>(`/homes/${set[0]}.json`), all = lightsOf(set, base, more, sky.dataset.since), clouds = new Map<string, Spot[]>();
  return (x: number, y: number) => {
    const part = [...sky.querySelectorAll<HTMLElement>('.band2')].find((p) => p.offsetParent)!, svg = part.querySelector('svg')!, at = svg.getBoundingClientRect(), as = part.classList.contains('is-wide') ? 'wide' : 'phone', k = at.width / BOXES[as].width;
    let cloud = clouds.get(as);
    if (!cloud) clouds.set(as, (cloud = band(all, me, BOXES[as], pool)));
    const far = (s: Spot) => Math.hypot(at.left + s.x * k - x, at.top + s.y * k - y) - s.r * k, best = cloud.reduce((a, b) => (far(b) < far(a) ? b : a));
    part.querySelector('.tip2')?.remove();
    if (far(best) > NEAR) return;
    /* Votes have a day where places have their people. */
    const when = pool ? '' : `, ${MONTH(String(best.size))}`, tip = document.createElement(paged(best.tail) ? 'a' : 'span');
    tip.className = 'tip2';
    if (tip instanceof HTMLAnchorElement) tip.href = `/${state}/${best.tail}`;
    tip.append(`${best.name} `, Object.assign(document.createElement('b'), { textContent: `${said(best.v)}${when}` }));
    part.append(tip);
    const wide = tip.offsetWidth, top = at.top - part.getBoundingClientRect().top + (best.y - best.r) * k - tip.offsetHeight - 8;
    Object.assign(tip.style, { left: `${Math.min(part.clientWidth - wide - 8, Math.max(8, best.x * k - wide / 2))}px`, top: `${top}px` });
  };
}
