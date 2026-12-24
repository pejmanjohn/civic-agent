/* On every page: chart values, search, copy buttons and the theme switch. */
import { combo } from './combo.ts';
import type { Item } from './find.ts';
import { places } from './places.ts';
import { wireCharts } from './wire.ts';

wireCharts();

/* ---------- search ---------- */
const KINDS = ['City or town', 'County', 'School district', 'Answer', 'State', 'Paid by the state', 'Special district'];
const search = document.querySelector<HTMLInputElement>('#find');
if (search) {
  combo(search, {
    items: async () => {
      const reply = await fetch('/data/search.json');
      if (!reply.ok) throw new Error(String(reply.status));
      const rows = (await reply.json()) as [string, number, string, string, string[]][];
      return rows.map(([label, kind, href, county, also]): Item => ({ label, href, also, rank: kind, sub: KINDS[kind] + (kind === 2 || kind === 6 ? (county ? `, ${county}` : '') : '') }));
    },
    ask: places,
    pick: (hit) => { location.href = hit.href!; },
    none: 'No match. Try fewer letters, or add the state.',
    failed: 'Search did not load. Check your connection and try again.',
  });
}

/* ---------- copy ---------- */
document.querySelectorAll<HTMLElement>('button[data-copy]').forEach((button) => {
  const words = button.querySelector('[data-words]') ?? button, was = words.textContent;
  button.addEventListener('click', async () => {
    const from = button.dataset.copy!.startsWith('#') ? document.querySelector(button.dataset.copy!) : null;
    const text = from ? from.textContent!.trim() : button.dataset.copy!;
    try { await navigator.clipboard.writeText(text); words.textContent = 'Copied'; }
    catch { if (from) getSelection()?.selectAllChildren(from); words.textContent = from ? 'Selected' : 'Not copied'; }
    setTimeout(() => { words.textContent = was; }, 1800);
  });
});

/* ---------- send this page to somebody ---------- */
document.querySelectorAll<HTMLButtonElement>('[data-send]').forEach((button) => {
  const words = button.querySelector('[data-words]')!, was = words.textContent, url = location.origin + location.pathname, text = `Could you help add ${button.dataset.send} to civic.sh? It takes an AI agent like Claude Code or Codex.`;
  button.addEventListener('click', async () => {
    try {
      if (navigator.share) { await navigator.share({ title: document.title, text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      words.textContent = 'Copied. Paste it in a message';
    } catch (error) { if ((error as Error).name === 'AbortError') return; words.textContent = 'Not copied'; }
    setTimeout(() => { words.textContent = was; }, 2400);
  });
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
