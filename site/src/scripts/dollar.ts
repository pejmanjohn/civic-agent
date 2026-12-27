/* A touch on a part of the dollar: whose it is, and the same part in the other places of the state. It comes only when somebody asks for it. */
import type { ExploreFile } from '../country/explore.ts';
import { lightsOf, poolOf, type MoreFile, type Set3 } from '../country/lights.ts';
import { alike, among, beside } from '../country/middle.ts';
import { esc } from '../country/words.ts';

const kept = new Map<string, Promise<unknown>>();
const load = <T>(path: string): Promise<T> => { if (!kept.has(path)) kept.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); }).catch((e) => { kept.delete(path); throw e; })); return kept.get(path) as Promise<T>; };

export async function open(part: HTMLButtonElement) {
  const sky = part.closest<HTMLElement>('.cents3')!, was = part.getAttribute('aria-expanded') === 'true';
  shut(sky);
  if (was) return;
  const set = part.dataset.set?.split(' ') as Set3 | undefined, box = Object.assign(document.createElement('div'), { className: 'tap3' });
  let more = '', usual = '';
  if (set) {
    const state = /([a-z]{2})-parts$/.exec(set[0])![1]!, [base, file] = await Promise.all([load<ExploreFile>(`/homes/explore/${state}.json`), load<MoreFile>(`/homes/${set[0]}.json`)]), me = Number(part.dataset.me), { some, size } = alike(lightsOf(set, base, file), me, poolOf(set));
    if (some.length) { usual = ` ${beside(some, me, size, set, base)}`; more = among(some, me, set, sky.classList.contains('is-wide') ? 'wide' : 'phone'); }
  }
  box.setAttribute('role', 'status');
  box.innerHTML = `<p>${esc(part.dataset.says!).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}${esc(usual)}</p><button type="button" class="shut3" aria-label="Close">×</button>${more}`;
  box.querySelector('.shut3')!.addEventListener('click', () => { shut(sky); part.focus(); });
  part.setAttribute('aria-expanded', 'true'); sky.append(box);
}
export function shut(sky: Element) { sky.querySelector('.tap3')?.remove(); for (const b of sky.querySelectorAll('[aria-expanded=true]')) b.setAttribute('aria-expanded', 'false'); }
