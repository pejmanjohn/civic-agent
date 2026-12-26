/* One state up close, in the browser. A press on a name or a point opens that place. A press anywhere else goes one step
   closer. A mouse picks the county under it. A finger means "around here", so it gets what lies around the press, across
   county lines: four of fifteen readers aimed at their town and landed one county too far. The home page and the pages of states and counties
   all use this, so people learn it once. */
import { aim, away, REACH, sightOf, under, widen, type Around, type Sight } from '../country/aim.ts';
import { back, between, css, fit, see, type Camera } from '../country/camera.ts';
import { leave as goTo } from './screen.ts';
import { ACROSS, besideOf, BOLD, drawing, LETTERS, named, ranked, roomAt, SOME, townsOf, type Close, type Town } from '../country/closeup.ts';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Whether the mouse itself has moved. When a page changes or scrolls under a mouse that stands still, the browser reports
    that as pointing too, and a label for Oklahoma came up for a reader in North Carolina. */
let mouse: [number, number] | undefined, real = false;
document.addEventListener('pointermove', (e) => { real = !!mouse && (mouse[0] !== e.screenX || mouse[1] !== e.screenY); mouse = [e.screenX, e.screenY]; }, { capture: true, passive: true });
export const moved = () => real;
const files = new Map<string, Promise<Close>>();
/** The shapes of a state. Asked for once, and again after a failure. */
export const shapes = (state: string): Promise<Close> => files.get(state) ?? files.set(state, fetch(`/map/${state}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Close>; }).catch((error) => { files.delete(state); throw error; })).get(state)!;

/** Runs `draw` with 0 to 1. It starts at full speed and settles, so that something moves with the first frame. */
let flight = 0;
export function fly(ms: number, draw: (e: number) => void): Promise<void> {
  const mine = ++flight;
  if (calm.matches || document.hidden) { draw(1); return Promise.resolve(); }
  return new Promise((done) => {
    let start = 0;
    const step = (now: number) => {
      if (mine !== flight) return;
      start ||= now - 16;
      const t = Math.min(1, (now - start) / ms);
      draw(1 - (1 - t) ** 3);
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
}

const MOST = 10, CROWD = 12, SURE = 6, NEAR = 9, STEP = 460;
export type { Around };
export interface Look { /** The county somebody stepped into, or the one under the middle of what they look at. */ county?: { name: string; page?: string }; /** They look around a press, and not at a county. */ around: boolean; /** Among the nearest towns of a crowded county. */ deep: boolean; /** The place at the finger, when they look around a press. */ of?: string; /** The towns to list, best first. */ towns: Town[] }
interface Options { /** Its own part of the picture, a <g>. It may be drawn already. */ group: SVGGElement; tags: HTMLElement; tip: HTMLElement; /** A list beside the map has the same places, so the names are for the eye. */ quiet(): boolean; /** Each frame, for what else has to move along. */ moved?(cam: Camera): void; /** The part of the drawing that stands for the whole state. */ frame?: number[]; /** Somebody stepped closer: to a county or a town, by the end of its address. Nothing is given when only the crowd spread. */ stepped(key?: string, around?: Around): void }

export function closeup(stage: HTMLElement, state: string, c: Close, { group, tags, tip, quiet, moved: along, frame, stepped }: Options) {
  const all = townsOf(c, state), beside = besideOf(c), pen = document.createElement('canvas').getContext('2d')!;
  let cam: Camera = [1, 0, 0, 0], placed: ReturnType<typeof named>['placed'] = [], at = -1, /** Two steps in, among the nearest towns of a crowded county. */ deep = false, spot0: Around | undefined, view: Town[] = all, others: Town[] = [], target: () => Camera = () => cam;
  const ring = Object.assign(document.createElement('i'), { className: 'ring', hidden: true });
  tags.after(ring);
  if (!group.firstChild) group.innerHTML = drawing(c, state, all);
  const areas = [...group.querySelectorAll<SVGAElement>('.co')], size = () => [stage.clientWidth, stage.clientHeight] as const;
  const width = (name: string) => { pen.font = `700 ${(stage.clientWidth < 560 ? LETTERS.small : LETTERS.large).size}px ${getComputedStyle(document.body).fontFamily}`; return pen.measureText(name).width + 2; };

  const whole = () => { const [w, h] = size(); return frame ? fit(frame, w, h, [0, 0, 0, 0]) : fit(c.box, w, h, roomAt(w)); };
  function put(to: Camera) { cam = to; group.style.transform = css(to); along?.(to); }
  function label() {
    const [w, h] = size(), out = stage.querySelector('.back1')?.getBoundingClientRect(), s = stage.getBoundingClientRect();
    ({ placed, html: tags.innerHTML } = named(at < 0 ? ranked(shown(), beside, !!spot0) : [...view, ...others], cam, w, h, { most: spot0 || at >= 0 ? SOME : MOST, sure: at < 0 ? 0 : view.length > CROWD ? SURE : view.length, bold: spot0 ? BOLD : undefined, aside: at < 0 ? undefined : view.length, width, quiet: quiet(), corner: out?.width ? [{ l: out.left - s.left, r: out.right - s.left, t: out.top - s.top, b: out.bottom - s.top }] : [] }));
  }
  async function go(ms = STEP) {
    tags.replaceChildren(); placed = []; leave();
    stage.classList.toggle('stepped', at >= 0 || !!spot0); stage.classList.toggle('around', !!spot0);
    areas.forEach((a, i) => a.classList.toggle('on', i === at));
    const from = cam, to = target();
    await (ms ? fly(ms, (e) => put(between(from, to, e))) : put(to));
    label();
  }
  const under0 = () => (spot0 ? nearest([spot0.x, spot0.y])?.county ?? -1 : at);
  const look = (): Look => { const i = under0(); return { ...(i >= 0 && { county: { name: c.counties[i][0], page: c.counties[i][3] } }), around: !!spot0, deep, of: spot0 && (all.find((t) => t.id === spot0!.of) ?? nearest([spot0.x, spot0.y]))?.name, towns: view }; };

  /** The whole state. */
  function state0(ms?: number) { at = -1; deep = false; spot0 = undefined; view = all; others = []; target = whole; return go(ms); }
  /** One county, with its neighbors' towns where they lie in the picture. */
  function county(i: number, ms?: number) {
    const [l, t, r, b] = c.counties[i][2];
    at = i; deep = false; spot0 = undefined;
    view = all.filter((x) => x.county === i);
    others = all.filter((x) => x.county !== i && x.x > l && x.x < r && x.y > t && x.y < b);
    target = () => { const [w, h] = size(), m = roomAt(w); return fit([l, t, r, b], w, h, [Math.max(m[0], 44), m[1], 28, m[3]], 40); };
    return go(ms);
  }
  /** What lies around a press. Where few towns are, it goes far enough to hold three. */
  function around(a: Around, ms?: number) {
    const wide = widen(all, a);
    at = -1; deep = false; spot0 = wide; others = [];
    view = all.filter((t) => away(t, wide) <= wide.reach);
    target = () => sightOf(wide, ...size());
    return go(ms);
  }
  /** The nearest towns around a spot in a crowded county, each with its name. */
  function crowd(spot: readonly [number, number]) {
    const far = (x: Town) => Math.hypot(x.x - spot[0], x.y - spot[1]);
    deep = true; others = [];
    view = all.filter((x) => x.county === at).sort((a, b) => far(a) - far(b)).slice(0, NEAR);
    const xs = view.map((x) => x.x), ys = view.map((x) => x.y);
    target = () => { const [w, h] = size(); return fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], w, h, [50, 90, 40, 90], 60); };
    return go();
  }
  const numberOf = (key: string) => c.counties.findIndex(([name, , , page], i) => page === key || (!page && (String(i) === key || name === key)));
  const keyOf = (i: number) => c.counties[i][3] ?? String(i);

  /* ---------- a press ---------- */
  /** Townships show one step in. Before that nobody can mean one. */
  const shown = () => (at < 0 && !spot0 ? all.filter((t) => !t.small) : all);
  const nearest = ([x, y]: readonly [number, number]) => { let best: Town | undefined, far = Infinity; for (const t of shown()) { const d = Math.hypot(t.x - x, t.y - y); if (d < far) { far = d; best = t; } } return best; };
  const sight = (): Sight => { const [wide, high] = size(); return { towns: shown(), placed: placed.filter((p) => p.county !== ACROSS), cam, wide, high, near: at >= 0 || !!spot0 }; };
  const open = (id: string) => { goTo(`/${id}`); };
  /** A mouse picks the county under it, and in a crowded one the nearest towns. */
  function closer(x: number, y: number, i: number) {
    const spot = back(cam, [x, y]), next = nearest(spot);
    if (i !== at) { county(i); stepped(keyOf(i)); return; }
    if (view.length > CROWD && !deep) { crowd(spot); stepped(); return; }
    if (next && Math.hypot(next.x - spot[0], next.y - spot[1]) * cam[0] < 70) open(next.id);
  }
  let finger = false;
  const down = (e: PointerEvent) => { finger = e.pointerType !== 'mouse'; };
  function press(e: MouseEvent) {
    const link = (e.target as Element).closest<Element>('a, button'), s = stage.getBoundingClientRect(), x = e.clientX - s.left, y = e.clientY - s.top;
    if (link?.matches('.back1, .corner *') || e.metaKey || e.ctrlKey || e.shiftKey) return;
    /* Enter on a name comes without a place on the screen, and does what a link does. */
    if (!e.detail && link?.matches('.nm')) return;
    e.preventDefault();
    const { town, sure } = under(sight(), x, y, finger), i = link?.matches('.co') ? Number((link as SVGAElement).dataset.i) : nearest(back(cam, [x, y]))?.county ?? -1, page = c.counties[i]?.[3], mine = all.filter((t) => t.county === i);
    if (town && sure) { open(town.id); return; }
    /* A county without a town leads to its own page. A city that is its own county leads to the city. */
    if (!town && !mine.length) { if (page) open(`${state}/${page}`); return; }
    if (!finger) { if (!page && mine.length === 1) open(mine[0].id); else closer(x, y, i); return; }
    const to = aim(sight(), x, y);
    if ('open' in to) { open(to.open); return; }
    around(to.around);
    const next = nearest([to.around.x, to.around.y]);
    if (next) stepped(next.id.slice(3), to.around);
  }
  const leave = () => { tip.hidden = ring.hidden = true; stage.classList.remove('at-town'); };
  function hover(e: PointerEvent) {
    if (!moved()) return;
    if (e.pointerType !== 'mouse' || !tags.childElementCount) { leave(); return; }
    const s = stage.getBoundingClientRect(), x = e.clientX - s.left, y = e.clientY - s.top, { town: t } = under(sight(), x, y, false), area = (e.target as Element).closest<SVGAElement>('.co'), says = t ? t.name : area && Number(area.dataset.i) !== at ? c.counties[Number(area.dataset.i)][0] : '';
    /* A ring on the point that is meant, and no light on the county around it: a click opens the town. */
    stage.classList.toggle('at-town', !!t);
    ring.hidden = !t;
    if (t) { const [cx, cy] = see(cam, [t.x, t.y]); ring.style.transform = `translate(${cx}px, ${cy}px)`; }
    tip.hidden = !says || !!(t && placed.some((p) => p.id === t.id));
    if (tip.hidden) return;
    tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: says }));
    const [px, py] = t ? see(cam, [t.x, t.y]) : [x, y], half = tip.offsetWidth / 2, high = tip.offsetHeight;
    tip.style.left = `${Math.min(stage.clientWidth - half - 4, Math.max(half + 4, px))}px`;
    tip.style.top = `${py < high + 16 ? py + high + 30 : py}px`;
  }
  stage.addEventListener('pointerdown', down); stage.addEventListener('click', press); stage.addEventListener('pointermove', hover); stage.addEventListener('pointerleave', leave);
  const watch = new ResizeObserver(() => { if (tags.childElementCount) { put(target()); label(); } });
  watch.observe(stage);
  return {
    look, whole, put, state: state0,
    /** To a county, or to what lies around a town. Nothing happens for a name that isn't one. */
    to(key: string, a?: Around, ms?: number) {
      const i = numberOf(key), t = i < 0 ? all.find((x) => x.id === `${state}/${key}`) : undefined;
      return i >= 0 ? county(i, ms) : t ? around(a ?? { x: t.x, y: t.y, reach: REACH / whole()[0] }, ms) : undefined;
    },
    /** Out of a crowd, back to its county. Says whether there was one. */
    out() { if (!deep) return false; county(at); return true; },
    end() { watch.disconnect(); stage.removeEventListener('pointerdown', down); stage.removeEventListener('click', press); stage.removeEventListener('pointermove', hover); stage.removeEventListener('pointerleave', leave); tags.replaceChildren(); leave(); ring.remove(); stage.classList.remove('stepped', 'around'); },
  };
}
export type Closeup = ReturnType<typeof closeup>;
