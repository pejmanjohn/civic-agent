/* On a place with missing records. Picking one changes the line to copy. If somebody is already working on a
   record, GitHub's public list says so: branches named add/<place>/<record>. Nothing else is read from it,
   and if GitHub doesn't answer, the page stays as it is. */
const picked = document.querySelector<HTMLElement>('#picked'), first = picked?.textContent ?? '';
export {};
const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-pick]')];

for (const b of buttons) b.addEventListener('click', () => {
  const on = b.getAttribute('aria-pressed') !== 'true';
  /* A question to begin with and its record further down are the same, so both show it. */
  for (const x of buttons) x.setAttribute('aria-pressed', String(x.dataset.pick === b.dataset.pick && on));
  if (picked) picked.textContent = on ? `${first}\nStart with this record: ${b.dataset.pick}.` : first;
});

const REPO = 'pejmanjohn/civic-agent', WEEK = 7 * 864e5, place = location.pathname.slice(1).replace(/\/$/, ''), busy = document.querySelector<HTMLElement>('#busy');
if (busy && place && !place.startsWith('_')) {
  fetch(`https://api.github.com/repos/${REPO}/pulls?state=open&per_page=100`, { headers: { accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : []))
    .then((pulls: { updated_at: string; head: { ref: string } }[]) => {
      const records = new Set(pulls.filter((p) => Date.now() - Date.parse(p.updated_at) < WEEK).map((p) => p.head.ref).filter((ref) => /^add\/[a-z0-9/-]+$/.test(ref) && ref.startsWith(`add/${place}/`)).map((ref) => ref.slice(place.length + 5).split('-')[0]));
      const names = buttons.filter((b) => records.has((b.parentElement as HTMLElement).dataset.record ?? ''));
      for (const b of names) b.querySelector('.top')!.append(Object.assign(document.createElement('span'), { textContent: 'Someone is on it' }));
      if (!names.length) return;
      busy.textContent = `Somebody is working on this place now: ${names.map((b) => b.dataset.pick!.toLowerCase()).join(', ')}.`;
      busy.hidden = false;
    }).catch(() => {});
}
