/* On a wide screen the colors run to the edges and the words stay in a column in the middle (--gut in tokens.css). Opens every kind of page at 1920, 2560 and
   3440 wide in a real Chrome and stops when a word stands outside of the column, is cut or squeezed, or the page can be pushed sideways.
   Then it makes a window lower and looks whether the explorer draws its picture again.
   Needs a build.   npm run check:wide [-- /oh /tx/marfa]      BASE=https://civic.sh looks at a site that is up already */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const WIDTHS = [1920, 2560, 3440], TABS = 6, asked = process.argv.slice(2).filter((a) => a.startsWith('/'));
const pages = asked.length ? asked : ['/', '/about', '/ask', '/build', '/how', '/send', '/us', '/us/answers', '/us/answers/is-crime-going-up', '/wa', '/wa/spending', '/wa/compare', '/wa/payments', '/wa/places', '/wa/answers/why-washington-has-a-deficit', '/oh', '/id/boise', '/id/boise/budget', '/ca/fresno', '/ca/fresno/laws', '/il/chicago', '/vt/rutland', '/wa/seattle', '/oh/dayton', '/mo/lupus', '/no-such-page'];
/** Words that belong to a picture as wide as the screen. The lights of the explorer run toward the edges on every town's page, and names stand at them. */
const MAY = { '/wa/spending': '.hero .in' }, PICTURE = '.ex-stage, .ex-foot';

let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build'); process.exit(1); } await new Promise((r) => setTimeout(r, 100)); }
}

/* Runs in the page. 18 pixels are the scroll bar, which the column doesn't know. */
const look = (may) => {
  const probe = document.body.appendChild(document.createElement('i')), W = document.documentElement.clientWidth, bad = [], range = document.createRange();
  probe.style.cssText = 'position:absolute;width:var(--gut)'; const gut = probe.getBoundingClientRect().width; probe.remove();
  const over = document.documentElement.scrollWidth - W; if (over > 0) bad.push(`it can be pushed ${over} pixels sideways`);
  if (W - 2 * gut > 1800) bad.push(`its column is ${Math.round(W - 2 * gut)} wide`);
  for (const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const n = walk.currentNode, e = n.parentElement;
    /* What only a screen reader gets is a pixel wide. */
    const seen = (x) => { for (; x && x !== document.body; x = x.parentElement) if (getComputedStyle(x).clipPath === 'inset(50%)') return false; return true; };
    /* A picture goes on to the edges of the screen, and a word on it has to stand inside of them. */
    if (n.data.trim() && e.closest('.band2') && e.checkVisibility()) { range.selectNodeContents(n); const cut = [...range.getClientRects()].find((r) => r.width > 2 && (r.left < 0 || r.right > W)); if (cut) bad.push(`"${n.data.trim().slice(0, 50)}" is cut at the edge of the screen: ${Math.round(cut.left)} to ${Math.round(cut.right)}`); continue; }
    if (!n.data.trim() || !seen(e) || e.closest(`svg, script, style, noscript, .sr${may ? `, ${may}` : ''}`) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    range.selectNodeContents(n);
    const all = [...range.getClientRects()].filter((r) => r.width > 2), out = all.find((r) => r.left < gut - 3 || r.right > W - gut + 18);
    if (out) bad.push(`"${n.data.trim().slice(0, 50)}" stands at ${Math.round(out.left)} to ${Math.round(out.right)}, and the column is ${Math.round(gut)} to ${Math.round(W - gut)}`);
    /* A long text with a word or two on each line is squeezed. */
    else if (n.data.trim().length > 60 && all.length > 8 && n.data.trim().length / all.length < 14) bad.push(`"${n.data.trim().slice(0, 50)}" is squeezed into ${all.length} lines`);
  }
  return JSON.stringify(bad.slice(0, 3));
};

const c = await chrome(), jobs = WIDTHS.flatMap((w) => pages.map((p) => [w, p])), bad = [], started = performance.now();
await Promise.all(Array.from({ length: TABS }, async () => {
  for (let job; (job = jobs.shift());) {
    const [w, p] = job, t = await c.tab({ width: w, height: Math.round(w * 0.56), deviceScaleFactor: 1, mobile: false });
    await t.open(base + p); await new Promise((r) => setTimeout(r, 250));
    for (const what of JSON.parse(await t.run(`(${look})(${JSON.stringify([MAY[p], PICTURE].filter(Boolean).join())})`))) bad.push(`${p} at ${w}: ${what}`);
    await t.close();
  }
}));
/* The explorer's picture is as tall as the window allows. Somebody makes theirs lower with the page open: is it drawn again, so that each number stands beside its line? */
if (pages.includes('/wa/seattle')) {
  const size = { width: 1440, height: 1300, deviceScaleFactor: 1, mobile: false }, t = await c.tab(size), high = () => t.run(`(() => { const s = document.querySelector('.ex-stage'); return [Math.round(s.getBoundingClientRect().height), s.querySelector('canvas').height]; })()`), until = async (js) => { for (let i = 0; i < 100 && !(await t.run(js)); i++) await new Promise((r) => setTimeout(r, 100)); };
  await t.open(`${base}/wa/seattle`); await t.run(`document.querySelector('.ex').scrollIntoView()`); await until(`document.querySelector('.ex.on') !== null`);
  const [before] = await high(); await t.resize({ ...size, height: 1000 }); await until(`document.querySelector('.ex-stage').getBoundingClientRect().height < ${before - 50}`); await new Promise((r) => setTimeout(r, 300));
  const [room, drawn] = await high(); if (room >= before - 50) bad.push(`/wa/seattle: its picture stays ${room} high in a lower window, so nothing was tried`); if (Math.abs(room - drawn) > 1) bad.push(`/wa/seattle: in a lower window its picture is ${room} high and was drawn for ${drawn}, so its numbers stand beside the wrong lines`);
  await t.close();
}
await c.close(); server?.kill();
for (const b of bad) console.error(b);
console.log(`${pages.length} pages at ${WIDTHS.join(', ')} wide in ${Math.round((performance.now() - started) / 1000)} seconds. ${bad.length ? `${bad.length} wrong.` : 'Every word stands in the column.'}`);
process.exit(bad.length ? 1 : 0);
