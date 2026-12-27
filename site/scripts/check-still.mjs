/* Does anything move while the page of a place loads for the first time? A slow connection, an empty cache and the headers of the live site. Every move that Chrome sees
   counts, however small. It also stops when a page loads a whole font file, or when the headers refuse something. Needs a build. npm run check:still
     -- /oh/dayton /mo/lupus    only these pages */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const here = import.meta.dirname, scenes = join(here, '../dist/homes/scenes'), asked = process.argv.slice(2).filter((a) => a.startsWith('/')), wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Names with other letters, numbers too wide for a narrow phone, the shortest and the longest headlines, and one place of each state. */
const pages = asked.length ? asked : ['/wa/seattle', '/wa/king-county', '/wa/mercer-island', '/mo/lupus', '/il/mendota', '/il/carbon-cliff', '/in/dupont', '/nm/clayton', '/ga/camak', '/az/schools/colorado-river-union', ...readdirSync(scenes).filter((d) => d.length === 2).flatMap((st) => readdirSync(join(scenes, st)).slice(0, 1).map((file) => `/${Object.keys(JSON.parse(readFileSync(join(scenes, st, file), 'utf8')).places)[0]}`))];
const WIDTHS = [320, 360, 390, 402, 1440], looks = pages.flatMap((path, i) => (asked.length ? WIDTHS : i < 10 ? [WIDTHS[i % 4], i % 2 ? 402 : 1440] : [WIDTHS[i % 5]]).map((width) => ({ path, width })));
/* Runs before the page does. */
const WATCH = `window.moved = []; window.refused = []; addEventListener('securitypolicyviolation', (e) => refused.push(e.violatedDirective + ' ' + e.blockedURI.slice(0, 60)));
new PerformanceObserver((all) => { for (const e of all.getEntries()) if (!e.hadRecentInput) for (const s of e.sources) moved.push([s.node?.className?.baseVal ?? s.node?.className ?? s.node?.nodeName, [s.previousRect, s.currentRect].map((r) => [r.x, r.y].map(Math.round).join()).join(' to ')].join(' from ')); }).observe({ type: 'layout-shift', buffered: true });`;

const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); }), base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } }), bad = [], began = performance.now();
let seen = 0;
try {
  for (let i = 0; !(await fetch(`${base}/_place`).then((r) => r.ok, () => false)); i++) { if (i > 100) throw new Error('No pages. Build the site first: npm run build:fast'); await wait(100); }
  /* Only the tab in front is painted, so each has a browser of its own. */
  await Promise.all([0, 1, 2].map(async () => {
    const browser = await chrome();
    try {
      for (let next; (next = looks.shift());) {
        const { path, width } = next, tab = await browser.tab({ width, height: 874, deviceScaleFactor: 1, mobile: width < 761 });
        await tab.ask('Network.enable'); await tab.ask('Network.setCacheDisabled', { cacheDisabled: true });
        await tab.ask('Network.emulateNetworkConditions', { offline: false, latency: 100, downloadThroughput: 400_000, uploadThroughput: 90_000 });
        await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
        await tab.open(base + path); await wait(400);
        const got = JSON.parse(await tab.run(`JSON.stringify({ moved, refused, files: performance.getEntriesByType('resource').filter((e) => /\\.woff2/.test(e.name)).length, painted: performance.getEntriesByName('first-contentful-paint').length })`)), say = (what) => bad.push(`${path} at ${width}: ${what}`);
        if (!got.painted) say('it was never painted, so nothing is known'); else seen++;
        if (got.moved.length) say(`${got.moved.length} things moved, such as ${got.moved.slice(0, 2).join(' and ')}`);
        if (got.refused.length) say(`the headers refuse ${got.refused[0]}`);
        if (got.files) say(`it loads ${got.files} whole font files`);
        await tab.close();
      }
    } finally { await browser.close(); }
  }));
} finally { server.kill(); }
if (bad.length) { console.error(bad.slice(0, 30).join('\n')); console.error(`${bad.length} of ${seen} looks aren't still.`); process.exit(1); }
console.log(`${seen} first visits in ${Math.round((performance.now() - began) / 1000)} seconds, and nothing moved.`);
