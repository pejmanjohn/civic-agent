/* Is there an empty picture on the page of a town? Presses each building on a phone and on a laptop, opens whatever is folded, and looks for a colored box with nothing in it, for a
   picture that has no size, and for one in which nothing is drawn. Under Schools in Seattle stood a black bar where a dollar should have been: its picture for phones was hidden on a
   wide screen, and nobody looked there.
   Needs a build, or BASE=http://127.0.0.1:4321 for a site that is up already.   npm run check:empty [-- /oh/dayton] */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const asked = process.argv.slice(2).filter((a) => a.startsWith('/')), pages = asked.length ? asked : ['/wa/seattle', '/wa/mercer-island', '/oh/dayton', '/mo/lupus', '/il/mendota', '/in/greencastle', '/il/junction', '/in/perry-county', '/oh/schools/dayton-city'];
const SCREENS = [{ width: 390, height: 844, deviceScaleFactor: 2, mobile: true }, { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }], bad = [], started = performance.now(), wait = (ms) => new Promise((done) => setTimeout(done, ms));
let base = process.env.BASE, server, looks = 0, pictures = 0;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(`${base}/_place`).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build'); process.exit(1); } await wait(100); }
}

/* Runs in the page. */
const look = () => {
  const out = [], seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 0, size = (e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)} by ${Math.round(r.height)}`; }, name = (e) => `${e.tagName.toLowerCase()}.${[...e.classList].join('.')}`;
  const color = (e) => { const c = getComputedStyle(e).backgroundColor; return /, 0\)$|^transparent$/.test(c) ? '' : c; }, under = (e) => { for (let p = e.parentElement; p; p = p.parentElement) if (color(p)) return color(p); return ''; };
  const DRAWN = 'svg, canvas, img, video, input, button, select, textarea'; let pictures = 0;
  for (const e of document.querySelectorAll('main *')) {
    /* Washington's longer pages have charts of their own, and check:pace looks at them. */
    if (e.closest('.deep1')) continue;
    if (e.closest('svg') && e.tagName !== 'svg') continue;
    const r = e.getBoundingClientRect();
    if (e.matches('svg, canvas')) {
      /* Small signs beside words are no pictures. */
      const box = e.parentElement?.getBoundingClientRect(); if (!seen(e) || !box || (r.width && r.width < 60)) continue;
      pictures++;
      if (r.height < 4) out.push(`${name(e)} has no height`);
      else if (e.matches('canvas')) { const d = e.width && e.height ? e.getContext('2d').getImageData(0, 0, e.width, e.height).data : []; let n = 0; for (let i = 3; i < d.length; i += 16) if (d[i]) n++; if (n < 40) out.push(`${name(e)}, ${size(e)}, has nothing on it`); }
      else if (![...e.querySelectorAll('path, circle, rect, line, text, polyline, polygon, ellipse, use')].some((q) => { if (q.closest('defs')) return false; const b = q.getBoundingClientRect(); return b.width + b.height > 3 && b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom; })) out.push(`${name(e)}, ${size(e)}, has nothing in it`);
      continue;
    }
    /* A box of another color than its ground, and neither a word nor a picture in it. A bar of a chart is an <i>, in a row of its own. */
    if (e.matches('i, .bar-row') || !seen(e) || r.width < 80 || r.height < 16 || !color(e) || color(e) === under(e)) continue;
    if (e.innerText?.trim() || e.matches(DRAWN) || [...e.querySelectorAll(DRAWN)].some((q) => seen(q) && q.getBoundingClientRect().height > 4)) continue;
    out.push(`${name(e)}, ${size(e)}, is an empty box`);
  }
  return { out, pictures };
};

const jobs = SCREENS.flatMap((s) => pages.map((p) => [s, p]));
try {
  await Promise.all(Array.from({ length: 3 }, async () => {
    /* A window for each at a time: a tab that nobody sees draws nothing. */
    const c = await chrome();
    try {
      for (let job; (job = jobs.shift());) {
        const [screen, p] = job, t = await c.tab(screen), at = (what) => `${p} at ${screen.width}, ${what}`;
        await t.ask('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await t.open(base + p);
        const doors = await t.run(`[...document.querySelectorAll('.stage1 input[name=room]')].map((e) => e.value)`);
        if (!doors.length) bad.push(at('has no buildings'));
        for (const door of doors) {
          await t.run(`(() => { document.querySelector('.stage1 input[value="${door}"]').click(); for (const d of document.querySelectorAll('main details')) if (d.checkVisibility()) d.open = true; document.querySelector('.ex-room')?.scrollIntoView(); })()`);
          for (let i = 0; i < 60 && (await t.run(`!!document.querySelector('.ex')?.checkVisibility() && !document.querySelector('.ex-stage canvas')?.height`)); i++) await wait(50);
          /* Down the page once, because a map comes when somebody is near it. */
          await t.run(`(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); } })()`);
          for (let i = 0; i < 40 && (await t.run(`[...document.querySelectorAll('.state-map')].some((e) => e.checkVisibility() && !e.querySelector('svg, canvas'))`)); i++) await wait(50);
          await wait(150);
          const found = await t.run(`(${look})()`); looks++; pictures += found.pictures;
          for (const what of found.out) bad.push(at(`${door} pressed: ${what}`));
        }
        /* Each part of a dollar opens a picture of its own. */
        for (let i = 0, n = await t.run(`[...document.querySelectorAll('.names3 button')].filter((b) => b.checkVisibility()).length`); i < n; i++) {
          await t.run(`[...document.querySelectorAll('.names3 button')].filter((b) => b.checkVisibility())[${i}]?.click()`); for (let j = 0; j < 40 && !(await t.run(`!!document.querySelector('.tap3')`)); j++) await wait(50);
          const found = await t.run(`document.querySelector('.tap3') ? (${look})() : { out: ['a pressed part of the dollar opens nothing'], pictures: 0 }`); looks++; pictures += found.pictures;
          for (const what of found.out) bad.push(at(`part ${i + 1} pressed: ${what}`));
          await t.run(`document.querySelector('.shut3')?.click()`);
        }
        await t.close();
      }
    } finally { await c.close(); }
  }));
} finally { server?.kill(); }
const all = [...new Set(bad)];
for (const b of all.slice(0, Number(process.env.SHOW ?? 20))) console.error(b);
console.log(`${pages.length} places on a phone and at 1440 in ${Math.round((performance.now() - started) / 1000)} seconds: ${looks} looks at ${pictures} pictures. ${all.length ? `${all.length} are empty.` : 'None is empty.'}`);
process.exit(all.length || !pictures ? 1 : 0);
