/* What came on lately, from /live.json: the place first, then what it holds, then who added it, small. */
import type { Live } from '../../country/live.ts';
import { STATE } from '../../charts/say.ts';

const get = (id: string) => document.getElementById(id)!, tiles = get('tiles'), MANY = 25;
const ago = (since: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(since)) / 6e4)), h = Math.round(m / 60), d = Math.round(m / 1440); return m < 60 ? `${m} ${m === 1 ? 'minute' : 'minutes'} ago` : h < 48 ? `${h} ${h === 1 ? 'hour' : 'hours'} ago` : `${d} days ago`; };
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, ...kids: (Node | string)[]) => { const node = document.createElement(tag); node.append(...kids); return node; };

export function came(live: Live) {
  const news = live.new.filter((n) => n.steps?.on && n.says).slice(0, 6);
  if (!news.length) return;
  get('who-h').replaceChildren(Object.assign(make('span', live.counts.people >= MANY ? `${live.counts.people.toLocaleString('en-US')} people have added a record.` : 'What just came on?'), { className: 'q' }));
  get('who-h').append(' ', Object.assign(make('span', live.counts.people >= MANY ? 'These just came on.' : 'These did.'), { className: 'a' }));
  get('who-says').textContent = 'Each of these is one record, from the place’s own official documents.';
  const list = get('came');
  list.replaceChildren(...news.map((n) => { const place = Object.assign(make('a', n.name), { href: `/${n.id}` }); return make('li', make('b', place, '.'), ` ${n.says}.`.replace(/\.\.$/, '.'), make('small', [n.by && `Added by ${n.by}`, n.test && 'In our launch test', `Came on ${ago(n.steps.on!)}`].filter(Boolean).join('. ') + '.')); }));
  list.hidden = false;
}
document.addEventListener(STATE, (e) => {
  const tile = tiles.querySelector<HTMLElement>(`[data-st="${CSS.escape((e as CustomEvent<string>).detail)}"]`);
  tiles.querySelector('.ours1')?.classList.remove('ours1');
  if (!tile) return;
  tile.classList.add('ours1');
  get('tile-says').replaceChildren(make('b', `${tile.dataset.name}.`), ` ${tile.dataset.says}`);
});
