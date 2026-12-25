/* The closed parts of a page. An address that points into one opens it, and paper shows them all. The newest
   browsers do some of this by themselves. */
const folds = () => [...document.querySelectorAll<HTMLDetailsElement>('[data-fold], .proof')];

function reveal() {
  const at = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!at) return;
  const shut = folds().filter((d) => !d.open && d.contains(at));
  for (const d of shut) d.open = true;
  if (shut.length) at.scrollIntoView();
}
addEventListener('hashchange', reveal);
/* A second press on the same link changes no address, and the part may have been closed since. */
document.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]'); if (a && a.hash === location.hash) reveal(); });
reveal();

/* The line of an open part stays at the top of the screen, so it can be closed from anywhere in it. Closing it leaves
   the reader at that line and not somewhere below. */
for (const d of document.querySelectorAll<HTMLDetailsElement>('[data-fold]')) d.querySelector('summary')!.addEventListener('click', () => { if (d.open && d.getBoundingClientRect().top < 0) requestAnimationFrame(() => d.scrollIntoView()); });

let opened: HTMLDetailsElement[] = [];
addEventListener('beforeprint', () => { opened = folds().filter((d) => !d.open); for (const d of opened) d.open = true; });
addEventListener('afterprint', () => { for (const d of opened) d.open = false; opened = []; });
