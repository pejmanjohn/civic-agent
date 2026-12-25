/* The page of a document: the box that finds a place in it, and how it came in, from /live.json, when that was in the last 30 days. */
import type { Live } from '../country/live.ts';

if (document.querySelector('#your-place')) import('./find-place.ts');

const box = document.querySelector<HTMLElement>('[data-story]'), SAY = [['started', 'An agent took it on'], ['sent', 'Sent in'], ['checked', 'Found on the page by a machine'], ['read', 'Read by a second agent'], ['merged', 'Accepted'], ['on', 'On the map']] as const;
if (box) fetch('/live.json').then((r) => (r.ok ? (r.json() as Promise<Live>) : undefined)).then((live) => {
  const n = live?.new.find((x) => x.id === box.dataset.story), steps = SAY.flatMap(([k, says]) => { const at = n?.steps[k]; return at ? [{ says, at: new Date(at) }] : []; });
  if (!n || steps.length < 3) return;
  const minutes = Math.round((steps.at(-1)!.at.getTime() - steps[0].at.getTime()) / 6e4), hours = Math.floor(minutes / 60), took = hours >= 48 ? `${Math.round(hours / 24)} days` : [hours && `${hours} ${hours === 1 ? 'hour' : 'hours'}`, minutes % 60 && `${minutes % 60} minutes`].filter(Boolean).join(' and ');
  box.querySelector('[data-took]')!.textContent = `It took ${took}${n.by ? `, by way of @${n.by}` : ''}.`;
  const days = new Set(steps.map((s) => s.at.toDateString())).size > 1;
  box.querySelector('ol')!.append(...steps.map((s) => Object.assign(document.createElement('li'), { textContent: `${s.at.toLocaleString('en-US', { ...(days && { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' })}. ${s.says}` })));
  box.hidden = false;
}).catch(() => {});
