/* When somebody leaves a page, the browser can keep it as it was and show it again after Back or Forward. Whoever takes the phone
   next can be the one that somebody is afraid of. So what was typed, and a number to call, are gone before the page is put away.
   Only the one who taps a number and comes back from the call finds the same screen: some phones say that the page is left when a
   call begins. */

/** When a number was tapped, as long as nothing else was touched since and nobody came back yet. */
let called = -Infinity;
const isCall = (e: Event) => !!(e.target as Element | null)?.closest?.('a[href^="tel:"], a[href^="sms:"]');
addEventListener('keydown', () => { called = -Infinity; }, true);
addEventListener('click', (e) => { called = isCall(e) ? performance.now() : -Infinity; }, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') called = -Infinity; });
/** A page that is left for another one is still visible when it hears so. A phone that calls has already covered it, or does so at once. */
const calling = () => performance.now() - called < 2000 || (called > 0 && document.visibilityState === 'hidden');

/** Runs before the page is put away. */
export function onLeaving(clean: () => void) {
  addEventListener('pagehide', () => { if (!calling()) clean(); });
  /* Chrome doesn't call it leaving when a call begins. There a page that comes back was really left, also within those two seconds. */
  if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes('back-forward-cache-restoration')) addEventListener('pageshow', (e) => { if (e.persisted) clean(); });
}
