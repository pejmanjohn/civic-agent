/* An address goes to our server from here, and the reply stands on the page where somebody was. The page asks, and not the browser:
   the browser has a page of its own for a dead connection, and no number to call stands on that. Without a script the form works by itself. */
import { SEEN } from '../country/look.ts';
import { calmOver } from './calm.ts';
import { onTop } from './here.ts';
import { onLeaving } from './leaving.ts';
import { begin, onTurn } from './screen.ts';

/** Ends the lookup that is on its way and puts its button back. */
let drop: (() => void) | undefined;
onTurn(() => { drop?.(); drop = undefined; });
/* Whoever types on means another address, or none. */
document.addEventListener('input', () => { if (drop) begin(); }, true);
document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  if (form.getAttribute('action') !== '/address') return;
  const button = (e.submitter ?? form.querySelector('button')) as HTMLButtonElement, field = form.querySelector<HTMLInputElement>('input[name=address]');
  /* An old browser doesn't say which of several was tapped, and sends it itself. */
  if (!e.submitter && !field) return;
  e.preventDefault();
  /* What they see at this moment is what is sent, whatever happens to the field after it. */
  const text = field?.value ?? button.value, seen = !!form.querySelector(`[name=${SEEN}]`), now = begin(), off = new AbortController(), said = button.textContent!;
  calmOver(form, text);
  form.classList.add('busy');
  if (field) button.textContent = 'Looking it up';
  drop = () => { off.abort(); form.classList.remove('busy'); button.textContent = said; };
  const late = setTimeout(() => off.abort(), 15_000);
  const reply = await fetch('/address', { method: 'POST', headers: { accept: 'text/html' }, body: new URLSearchParams({ address: text, ...(seen && { [SEEN]: 'yes' }) }), signal: off.signal })
    .then(async (r) => ({ ok: r.status < 429 && r.status !== 403, doc: new DOMParser().parseFromString(await r.text(), 'text/html') })).catch(() => undefined);
  clearTimeout(late);
  if (!now()) return;
  if (reply?.ok && reply.doc.querySelector('main h1')) { await dressed(reply.doc); if (now()) { begin(); stand(reply.doc); } return; }
  begin();
  /* It stays here, with the numbers and the same text. */
  calmOver(form, text, reply?.doc.querySelector('main h1')?.textContent || 'That didn’t load. Check your connection, and try again.');
  if (field) button.textContent = 'Try again';
});

/* ---------- the reply, in the place of the page ---------- */
interface Layer { main: HTMLElement; help?: Element | null; title: string; at: number }
/** The page as it was, and then each reply. Back leads through them. */
const layers: Layer[] = [];
let on = 0;
const here = (): Layer => ({ main: document.querySelector('main')!, help: document.querySelector('.help-now'), title: document.title, at: scrollY });
/** Waits a moment for the styles of the page that comes. */
const dressed = (doc: Document) => Promise.race([
  new Promise((done) => setTimeout(done, 2000)),
  Promise.all([...doc.querySelectorAll<HTMLLinkElement | HTMLStyleElement>('head link[rel=stylesheet], head style')].filter((s) => ![...document.head.querySelectorAll('link[rel=stylesheet], style')].some((o) => o.outerHTML === s.outerHTML)).map((s) => new Promise((done) => { const mine = document.importNode(s, true); mine.onload = mine.onerror = done; document.head.append(mine); if (mine.tagName === 'STYLE') done(0); }))),
]);
function put(to: number) {
  layers[on] = here();
  const next = layers[to];
  layers[on].main.replaceWith(next.main);
  layers[on].help?.remove();
  if (next.help) onTop(next.help);
  document.title = next.title;
  on = to;
  scrollTo({ top: next.at, behavior: 'instant' });
}
function stand(doc: Document) {
  const main = document.importNode(doc.querySelector('main')!, true), head = main.querySelector<HTMLElement>('h1')!;
  layers.length = on + 1;
  layers.push({ main, title: doc.title, at: 0 });
  put(on + 1);
  /* The address is neither in the bar nor in the way back. */
  history.pushState({ list: on }, '');
  head.tabIndex = -1;
  head.focus({ preventScroll: true });
}
addEventListener('popstate', (e) => {
  const to = (e.state as { list?: number } | null)?.list ?? 0;
  if (to === on || !layers[to]) return;
  put(to);
  /* The page that was here before has its screen again, and nothing on it begins anew. */
  e.stopImmediatePropagation();
}, true);
/* Whoever takes the phone next finds no address: not in a field, and not in a reply. */
onLeaving(() => {
  if (on && layers[on].main.querySelector('.look, .pick')) put(0);
  for (const { main } of [here(), ...layers]) { main.querySelectorAll('.read, .check').forEach((x) => x.remove()); main.querySelectorAll<HTMLInputElement>('input[name=address]:not([type=hidden])').forEach((x) => { x.value = ''; }); }
  for (const l of layers) l.help = null;
  document.querySelectorAll('.look-says').forEach((x) => x.remove());
});
