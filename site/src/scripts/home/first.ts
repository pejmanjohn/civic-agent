/* The search box and the reader's own state. The state comes from /where, which reads what Cloudflare attached to the
   request. Nothing is kept, here or there. */
import { combo } from '../combo.ts';
import { none, places } from '../places.ts';
import type { Live } from '../../country/live.ts';
import { STATE, tell } from '../../charts/say.ts';
import { adding, fly } from './map.ts';
import { came } from './who.ts';

/* Whatever is in the box also goes into the line for a town, so it is right when somebody copies that instead. */
const line = document.querySelector('#prompt')!, was = line.textContent!, fill = (name: string) => { line.textContent = name ? was.replace(/my town.s public records/, name) : was; };
const input = document.querySelector<HTMLInputElement>('#your-place')!, go = document.querySelector<HTMLButtonElement>('#go')!;
combo(input, {
  items: [], ask: places, none,
  pick: (hit) => {
    fill(hit.label);
    /* The page is on its way while the map moves. */
    document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: hit.href! }));
    fly(hit.href!.split(/[/#]/)[1], () => { location.href = hit.href!; });
  },
});
fetch('/where').then((r) => (r.ok ? (r.json() as Promise<{ state: string }>) : undefined)).then((w) => { if (w?.state) tell(STATE, w.state); }).catch(() => {});
input.addEventListener('input', () => fill(input.value.trim().replace(/[^\p{L}\p{N} ,.'-]/gu, '').slice(0, 60)));
/* The button does what Enter does. It waits a moment for names that are still on their way. */
go.addEventListener('mousedown', (e) => e.preventDefault());
go.addEventListener('click', () => {
  input.focus();
  const list = document.querySelector('#your-place-list')!, enter = (tries: number) => { if (list.querySelector('li[id]')) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); else if (tries && input.value.trim()) setTimeout(() => enter(tries - 1), 150); };
  enter(8);
});
/* What is being added right now. When nothing answers, nothing on the page says so. */
fetch('/live.json').then((r) => (r.ok ? (r.json() as Promise<Live>) : undefined)).then((live) => { if (live) { adding(live.now ?? []); came(live); } }).catch(() => {});
