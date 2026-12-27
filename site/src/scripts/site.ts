/* On every page: chart values, search, copy buttons and the theme switch. */
import './my-bill.ts';
import type { Answer } from '../country/answer.ts';
import { answerAt, askbox, failed } from './ask.ts';
import type { Item } from './find.ts';
import { calmHere, nothingHere, sayHere } from './here.ts';
import { onLeaving } from './leaving.ts';
import { begin, leave } from './screen.ts';
import { forgetHelp, stays, stood } from './stood.ts';
import { wireCharts } from './wire.ts';

wireCharts();

/* ---------- search ---------- */
const KINDS = ['City or town', 'County', 'School district', 'Answer', 'State', 'Paid by the state', 'Special district'];
const search = document.querySelector<HTMLInputElement>('#find');
const PAPER = /\/(?:officials|meetings|laws|elections|budget|spending|taxes|payments|services|results|audits|lawsuits)(?:-[a-z0-9-]+)?$/;
/** The place this page is about, so that "police" is enough. The page of a document, /ma/rutland-town/meetings, is about its place. */
const here = /^\/((?:[a-z]{2}|tribes)(?:\/(?!(?:ask|answers|stories)(?:\/|$))[a-z0-9-]+){0,2})(?:\/ask\/.+)?$/.exec(location.pathname.replace(PAPER, ''))?.[1];
/** The number to call that is the whole reply. One that stood here before is in stood.ts. */
let helped: Answer | undefined;
if (search) {
  const say = (reply: Answer) => { const a = sayHere(reply); helped = a.help ? a : undefined; search.value = ''; };
  /** The reply on the page of a place. It is in the way back, so that Back takes it away and leads to it again from an answer. */
  const stay = (reply: Answer) => { if (stays(reply)) history.pushState({ reply }, '', '#asked'); say(reply); };
  const again = () => { const { reply } = (history.state ?? {}) as { reply?: Answer }; if (reply && stays(reply)) say(reply); else { helped = undefined; forgetHelp(); nothingHere(); } };
  if (here) {
    addEventListener('popstate', again);
    addEventListener('pageshow', (e) => { if (e.persisted && (history.state as { reply?: Answer } | null)?.reply) again(); });
    /* A click on a link to this page, or an address that somebody was sent, opens it as it is for everybody. */
    if (location.hash === '#asked') { const [how] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]; if (how?.type === 'navigate') history.replaceState(null, '', location.pathname); else again(); }
  }
  onLeaving(() => { helped = undefined; forgetHelp(); nothingHere(); });
  /* Another page would take a number to call away, so an answer comes here, and when it doesn't come, that is said here. */
  const open = (link: string) => { if (!stood()) { leave(link); return; } const now = begin(); answerAt(link).then((a) => { if (now()) say(a); }, (error: Error) => { if (now()) say({ ...failed(error), kind: 'unsure', offers: [{ question: 'Try again', link }] }); }); };
  document.addEventListener('click', (e) => { const a = (e.target as Element).closest<HTMLAnchorElement>('.help-now a[data-ask]'), link = a?.getAttribute('href'); if (!link?.includes('/ask/') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); open(link); });
  askbox(search, {
    asked: calmHere,
    here: !!here,
    place: () => (here ? { id: here, name: (document.querySelector<HTMLElement>(':is(.whose, h1) [data-name]') ?? document.querySelector<HTMLElement>('.trail li:last-child a'))?.textContent?.trim() } : undefined),
    last: () => (/\/ask\//.test(location.pathname) ? location.pathname : undefined),
    more: async () => {
      const reply = await fetch('/data/search.json');
      if (!reply.ok) throw new Error(String(reply.status));
      const rows = (await reply.json()) as [string, number, string, string, string[]][];
      /* These are Washington's names. On the page of a place an answer about another one would lead away from it, and so would whoever that state paid. */
      return rows.filter(([, kind, href]) => !here || (kind === 3 ? href.startsWith(`/${here}/`) : /^wa\b/.test(here) && (kind !== 5 || here === 'wa'))).map(([label, kind, href, county, also]): Item => ({ label, href, also, rank: kind, sub: KINDS[kind] + (kind === 2 || kind === 6 ? (county ? `, ${county}` : '') : '') }));
    },
    helped: () => helped,
    open,
    /* An answer has a page. What has none, such as a question back, is said on the home page. It is in our words, not theirs. */
    show: (reply) => {
      /* A number to call never needs another page, and what didn't load has none. An address stays on the page where somebody typed it. */
      if (reply.help || reply.look || reply.kind === 'choose' || reply.link === '/address' || stood()) { say(reply); return; }
      /* The page of a place keeps whoever asks there. Only what fits exactly opens its own page. */
      const page = reply.kind === 'unsure' ? reply.fits : reply.link?.includes('/ask/') ? reply.link : undefined;
      if (here) { if (page && !reply.first) leave(page); else stay(reply); return; }
      helped = undefined;
      search.value = '';
      if (reply.link?.includes('/ask/') && !reply.first) { leave(reply.link); return; }
      try { sessionStorage.setItem('reply', JSON.stringify(reply)); } catch { sayHere(reply); return; }
      leave('/#reply');
    },
    go: (hit) => { leave(hit.href!); },
  });
}

/* A reply on its way to the home page, when somebody went back before that opened. */
addEventListener('pageshow', () => { try { if (location.hash !== '#reply') sessionStorage.removeItem('reply'); } catch { /* no storage, no reply */ } });

/* ---------- copy, send a line to a computer, and pass on an answer ----------
   One listener for all of them, because an answer brings its own buttons after the page is there. */
const waits = new WeakMap<HTMLElement, { was: string; timer: ReturnType<typeof setTimeout> }>();
/** Says how it went on the button for a moment. */
function tellOn(button: HTMLElement, text: string, long = 1800) {
  const words = button.querySelector<HTMLElement>('[data-words]') ?? button, before = waits.get(words), was = before?.was ?? words.textContent!;
  clearTimeout(before?.timer);
  words.textContent = text;
  waits.set(words, { was, timer: setTimeout(() => { words.textContent = was; waits.delete(words); }, long) });
}
/** The clipboard, or the older way where a browser keeps it closed or never answers. */
async function copyText(text: string) {
  try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(no, 500))]); return; } catch { /* the older way */ }
  const box = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
  box.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(box);
  box.select();
  const done = document.execCommand('copy');
  box.remove();
  if (!done) throw new Error('Not copied');
}
/** True when the words were copied, and not handed to the phone. */
async function pass(button: HTMLElement, data: ShareData, copied: string): Promise<boolean> {
  try {
    /* A phone has its own sheet for this. On a computer a copy is what people expect. */
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share(data); return false; }
    await copyText([data.text, data.url].filter(Boolean).join('\n'));
    tellOn(button, copied, 6000);
    return true;
  } catch (error) { if ((error as Error).name !== 'AbortError') tellOn(button, 'Not copied'); return false; }
}
/** The line itself, or the one of a box that its tab shows. */
const lineAt = (at: string) => { const x = document.querySelector<HTMLElement>(at); return x?.matches('.onebox') ? [...x.querySelectorAll('pre')].find((p) => p.offsetParent) ?? null : x; };
document.addEventListener('click', async (e) => {
  const button = (e.target as Element).closest<HTMLElement>('button[data-copy], [data-send], [data-share]');
  if (!button) return;
  const { copy, send, share, text = '', title } = button.dataset;
  if (share) {
    const url = new URL(share, location.origin).href;
    if (!(await pass(button, { title, text, url }, 'Copied. Paste it in a message'))) return;
    /* People want to see what they are about to send. */
    const row = button.closest('p')!, said = row.parentElement!.querySelector('.copied-words') ?? row.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'copied-words' }))!;
    said.setAttribute('role', 'status');
    said.textContent = `“${text} ${url.replace(/^https?:\/\//, '')}”`;
    return;
  }
  if (send) { await pass(button, { text: lineAt(send)!.textContent!.trim() }, 'Copied. Paste it in a message to yourself'); return; }
  const from = copy!.startsWith('#') ? lineAt(copy!) : null;
  try { await copyText(from ? from.textContent!.trim() : copy!); tellOn(button, 'Copied'); }
  catch { if (from) getSelection()?.selectAllChildren(from); tellOn(button, from ? 'Selected' : 'Not copied'); }
});

/* ---------- light and dark ---------- */
const root = document.documentElement, toggle = document.querySelector<HTMLButtonElement>('#theme'), system = matchMedia('(prefers-color-scheme: dark)');
if (toggle) {
  const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches);
  const say = () => { toggle.textContent = dark() ? 'Use light page' : 'Use dark page'; };
  toggle.hidden = false;
  say();
  system.addEventListener('change', say);
  toggle.addEventListener('click', () => {
    const next = dark() ? 'light' : 'dark';
    /* Matching the system again means following it again. */
    const follow = (next === 'dark') === system.matches;
    if (follow) delete root.dataset.theme; else root.dataset.theme = next;
    try { if (follow) localStorage.removeItem('theme'); else localStorage.setItem('theme', next); } catch { /* private window */ }
    say();
  });
}
