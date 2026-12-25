/* Presses the map the way people do, in a real Chrome: a thumb on a phone, a mouse and the keyboard on a laptop. It
   goes into states, steps closer, opens towns, and comes back out with Back. Needs a build, or BASE=<a running site>.
   npm run check:map                 SHOTS=<folder> keeps a picture of every step */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { fit } from '../src/country/camera.ts';
import { besideOf, named, ranked, roomAt, townsOf } from '../src/country/closeup.ts';
import { chrome, PHONE } from './chrome.mjs';

const here = import.meta.dirname, shots = process.env.SHOTS, LAPTOP = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(here, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, STATE: 'ca', LIVE: '' } });
  for (let i = 0; !(await fetch(base).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build:fast'); process.exit(1); } await new Promise((done) => setTimeout(done, 100)); }
}
if (shots) mkdirSync(shots, { recursive: true });
const browser = await chrome(), wrong = [], wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** One visitor with a page of their own. */
async function visitor(name, size, work) {
  const tab = await browser.tab(size), finger = size.mobile;
  /* Chrome puts every tab but one to sleep. Asleep, nothing flies and every wait takes seconds. */
  await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
  if (finger) await tab.ask('Emulation.setTouchEmulationEnabled', { enabled: true });
  await tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: "window.wrong = []; addEventListener('error', (e) => wrong.push(e.message)); addEventListener('unhandledrejection', (e) => wrong.push(String(e.reason)));" });
  let step = 0;
  const me = {
    ...tab, wait,
    async until(what, test, most = 6000) { const end = performance.now() + most; while (performance.now() < end) { if (await tab.run(`!!(${test})`).catch(() => false)) return; await wait(60); } throw new Error(`${what}. The page has ${JSON.stringify(await tab.run("[location.pathname + location.hash, document.querySelector('.inside .name1')?.textContent, document.querySelector('#usmap')?.className]"))}`); },
    /** The server says where a visitor is. This one is somewhere else. */
    lives: (state) => tab.ask('Page.addScriptToEvaluateOnNewDocument', { source: `{ const was = fetch; window.fetch = (a, ...r) => (String(a) === '/where' ? Promise.resolve(new Response('{"state":"${state}"}')) : was(a, ...r)); }` }),
    async go(path) { await tab.open(base + path); if (/^\/(?:$|#)/.test(path)) await wait(450); },
    async press(x, y) {
      if (finger) { await tab.ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await tab.ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); return; }
      for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await tab.ask('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    },
    /** A hand on a mouse sends many small moves. */
    async move(x, y) { for (const off of [6, 3, 0]) await tab.ask('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x - off, y: y - off }); },
    key: async (key, code = key) => { for (const type of ['keyDown', 'keyUp']) await tab.ask('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: { Enter: 13, Escape: 27, Tab: 9, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[key] ?? key.toUpperCase().charCodeAt(0), ...(key === 'Enter' ? { text: '\r' } : key.length === 1 ? { text: key } : {}) }); },
    type: (text) => tab.ask('Input.insertText', { text }),
    /** The middle of an element, after it is in view. */
    at: (find, fx = 0.5, fy = 0.5) => tab.run(`(() => { const e = document.querySelector(${JSON.stringify(find)}); if (!e) throw new Error('There is no ${find.replaceAll("'", '')}'); const see = e.getBoundingClientRect(); if (see.top < 0 || see.bottom > innerHeight) e.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = e.getBoundingClientRect(); return [r.x + r.width * ${fx}, r.y + r.height * ${fy}]; })()`),
    async tap(find, fx, fy) { const [x, y] = await me.at(find, fx, fy); await me.press(x, y); },
    async shot() { if (shots) writeFileSync(join(shots, `${name}-${++step}.png`), await tab.picture()); },
    async in(state) { await me.until(`${state} did not open`, `location.hash === '#${state}' && document.querySelector('#usmap').classList.contains('drawn') && document.querySelector('.tags .nm')`); },
  };
  const start = performance.now();
  /* A page that hangs says so, and the others go on. */
  let late; const limit = new Promise((_, fail) => { late = setTimeout(() => fail(new Error('took more than 25 seconds')), 25_000); });
  try { await Promise.race([work(me), limit]); const errors = await tab.run('window.wrong ?? []'); if (errors.length) throw new Error(`Errors on the page: ${errors.join(' | ')}`); console.log(`${name}: fine, ${((performance.now() - start) / 1000).toFixed(1)} seconds`); }
  catch (error) { wrong.push(name); console.error(`${name}: ${error.message}`); if (shots) await Promise.race([tab.picture().then((p) => writeFileSync(join(shots, `${name}-wrong.png`), p), () => {}), wait(3000)]); }
  finally { clearTimeout(late); await Promise.race([tab.close(), wait(2000)]); }
}
const say = (ok, what) => { if (!ok) throw new Error(what); };

const visits = [
  /* A thumb in Texas: the state, one step closer in the west, the town, and Back twice. */
  ['thumb-texas', PHONE, async (v) => {
    await v.go('/'); await v.tap('#m-tx', 0.5, 0.45); await v.in('tx'); await v.shot();
    say(await v.run("document.querySelectorAll('.rows1 a').length === 6 && document.activeElement.textContent === 'Texas'"), 'the list or the place of the keyboard is wrong');
    const small = await v.run("[...document.querySelectorAll('.board :is(button, .rows1 a, .more1 a, input)')].filter((e) => e.offsetParent && e.getBoundingClientRect().height < 44).map((e) => e.textContent || e.id)");
    say(!small.length, `smaller than a thumb: ${small.join(', ')}`);
    await v.tap('.stage', 0.23, 0.63); await v.until('no step closer', "/^#tx\\/./.test(location.hash) && document.querySelector('.tags .nm')"); await v.shot();
    await v.tap('.tags .nm span'); await v.until('the town did not open', "/^\\/tx\\/[a-z-]+$/.test(location.pathname)");
    await v.run('history.back()'); await v.until('Back does not lead to the county', "/^#tx\\//.test(location.hash) && document.querySelector('.tags .nm')");
    await v.run('history.back()'); await v.in('tx'); await v.tap('.back1');
    await v.until('there is no way out', "location.hash === '' && document.querySelector('#usmap').className === 'usmap'"); await v.shot();
  }],
  /* On a phone the word "Houston" lies on Pasadena. Two of five readers landed in the wrong town that way. */
  ['thumb-crowd', PHONE, async (v) => {
    await v.go('/#tx'); await v.in('tx'); await v.tap('.nm[href="/tx/houston"] span'); await v.until('a press on Houston did not go closer', "/^#tx\\/./.test(location.hash) && document.querySelector('.around .nm')"); await v.shot();
    say(await v.run("!!document.querySelector('.nm[href=\"/tx/houston\"]') && !!document.querySelector('.rows1 a[href=\"/tx/pasadena\"]')"), 'Houston has no name, or Pasadena is not on the list');
    await v.tap('.rows1 a[href="/tx/pasadena"]'); await v.until('Pasadena did not open', "location.pathname === '/tx/pasadena'");
  }],
  /* A press on the lake shore where Sandusky is once led to Toledo, because a township there has its point out in the lake. */
  ['thumb-sandusky', PHONE, async (v) => { await v.go('/#oh'); await v.in('oh'); await v.shot(); await v.tap('.stage', 0.488, 0.262); await v.until('no step closer', "document.querySelector('.stepped .nm')"); await v.shot(); say(await v.run("!!document.querySelector('.nm[href=\"/oh/sandusky\"]')"), 'Sandusky has no name after a press beside it'); }],
  /* check-aim.mjs does this for every town without a browser. Readers aimed at their town, missed by a finger's width and got the county next door. Every town here is pressed 18
     pixels off to each side. It has to be named then, or after one more press on the same spot of land. */
  ...['md/takoma-park', 'in/gary'].map((id) => [`miss-${id.slice(3)}`, PHONE, async (v) => {
    const state = id.slice(0, 2), town = townsOf(await fetch(`${base}/map/${state}.json`).then((r) => r.json()), state).find((t) => t.id === id);
    const where = () => v.run(`(() => { const [a, b, c, d, x, y] = document.querySelector('.close1 g').style.transform.match(/-?[\\d.e-]+/g).map(Number), s = document.querySelector('.stage').getBoundingClientRect(); return [s.x + a * ${town.x} + c * ${town.y} + x, s.y + b * ${town.x} + d * ${town.y} + y]; })()`), named = () => v.run(`!!document.querySelector('.around .nm[href="/${id}"]')`), found = [];
    await v.ask('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await v.go(`/#${state}`);
    for (const [dx, dy] of [[18, 0], [-18, 0], [0, 18], [0, -18]]) {
      await v.in(state); await v.until('still one step in', "!document.querySelector('.stepped')");
      let [x, y] = await where();
      /* The way back lies over the corner of the map, and nobody presses right on another town's point. */
      if (await v.run(`!!document.elementFromPoint(${x + dx}, ${y + dy})?.closest('.back1') || [...document.querySelectorAll('.nm')].some((n) => { const r = n.getBoundingClientRect(); return Math.hypot(r.x - ${x + dx}, r.y - ${y + dy}) < 5; })`)) continue;
      await v.press(x + dx, y + dy); await v.until('no step closer', "document.querySelector('.around .nm')", 3000).catch((e) => { throw new Error(`${dx}, ${dy}: ${e.message}`); });
      let n = 1; if (!(await named())) { [x, y] = await where(); await v.press(x + dx / 2, y + dy / 2); await v.wait(150); n = (await v.run('location.pathname')) === `/${id}` ? 2 : (await named()) ? 2 : 0; }
      found.push(n); if (dx === 18) await v.shot();
      /* Back out, from the town's page too. */
      for (let i = 0, at; i < 4 && (at = await v.run('location.pathname + location.hash')) !== `/#${state}`; i++) { await v.run('history.back()'); await v.until('Back leads nowhere', `location.pathname + location.hash !== ${JSON.stringify(at)}`); await v.wait(60); }
    }
    say(found.every(Boolean), `pressed beside ${town.name}, and it had no name after two presses: ${found}`);
  }]),
  /* The words "Washington, D.C." are a landmark on Maryland's map. As a link they once caught a press meant for a town. */
  ['thumb-landmark', PHONE, async (v) => { await v.go('/#md'); await v.in('md'); await v.tap('.nm.mark span'); await v.until('a press on the landmark did not go closer', "document.querySelector('.around .nm')"); await v.shot(); say(/^Around ./.test(await v.run("document.querySelector('.name1').textContent")), 'the heading does not say around what'); }],
  /* Three of twenty readers pressed right on a named point and got a closer map. */
  ['thumb-on-the-point', PHONE, async (v) => { await v.go('/#de'); await v.in('de'); const [x, y] = await v.run("(() => { const r = document.querySelector('.nm[href=\"/de/smyrna\"]').getBoundingClientRect(); return [r.x, r.y]; })()"); await v.press(x + 1, y + 1); await v.until('Smyrna did not open', "location.pathname === '/de/smyrna'"); }],
  /* Rhode Island is four pixels wide on a phone. */
  ['thumb-rhode-island', PHONE, async (v) => {
    await v.go('/'); await v.tap('#m-ri'); await v.until('the Northeast did not open', "location.hash === '#northeast' && !document.querySelector('.corner').hidden"); await v.shot();
    const rows = await v.run("[...document.querySelectorAll('.corner a')].map((a) => { const r = a.getBoundingClientRect(); return [a.textContent, Math.round(r.height), r.right <= innerWidth + 1 && r.top >= 0]; })");
    say(rows.length === 9 && rows.every(([, high, seen]) => high >= 44 && seen), `the nine states: ${JSON.stringify(rows)}`);
    await v.tap('.corner a[href="/ri"]'); await v.in('ri'); await v.shot();
    await v.tap('.rows1 a'); await v.until('the first of the list did not open', "location.pathname === '/ri/providence'");
  }],
  /* The reader's own state opens from its name and from its shape. The words "Rhode Island" once opened New York. */
  ['thumb-own-name', PHONE, async (v) => { await v.lives('ri'); await v.go('/'); await v.until('no name on the map', "document.querySelector('.yours')?.textContent === 'Rhode Island'"); await v.shot(); await v.tap('.yours'); await v.in('ri'); }],
  ['thumb-own-shape', PHONE, async (v) => { await v.lives('md'); await v.go('/'); await v.until('no name on the map', "document.querySelector('.yours')?.textContent === 'Maryland'"); await v.tap('#m-md', 0.42, 0.2); await v.in('md'); }],
  ['thumb-dc', PHONE, async (v) => { await v.go('/'); await v.tap('#m-md'); await v.until('the Northeast did not open', "!document.querySelector('.corner').hidden"); await v.tap('.corner a[href="/dc"]'); await v.until('D.C. did not open', "location.pathname === '/dc'"); }],
  ['thumb-alaska', PHONE, async (v) => { await v.go('/'); await v.tap('#m-ak', 0.62, 0.4); await v.in('ak'); await v.shot(); }],
  /* The box finds a small town by its first letters, and asks no server for it. */
  ['thumb-box', PHONE, async (v) => {
    await v.go('/#tx'); await v.in('tx'); await v.run("window.sent = []; const was = fetch; window.fetch = (...a) => { sent.push(String(a[0])); return was(...a); }; 1");
    await v.tap('#in-box'); await v.type('marf'); await v.until('no Marfa in the list', "[...document.querySelectorAll('#in-box-list li')].some((li) => li.textContent.startsWith('Marfa'))"); await v.shot();
    await v.run("document.querySelector('#in-box').value = ''"); await v.type('12 Oak St, Marfa'); await v.wait(500);
    say(!(await v.run('sent')).length, `the box asked a server: ${await v.run('sent')}`);
    await v.run("document.querySelector('#in-box').value = ''"); await v.type('marfa'); await v.wait(300); await v.tap('.find1 button'); await v.until('Go does not go', "location.pathname === '/tx/marfa'");
  }],
  /* The country has one name on it: the reader's state, then the place of the answer they asked for. */
  ['one-name', LAPTOP, async (v) => {
    const names = "[...document.querySelectorAll('.spots > .yours:not([hidden])')].map((e) => e.textContent).join()";
    await v.go('/'); const first = await v.run(names); say(/^[A-Z][A-Za-z ]+$/.test(first), `the country says "${first}"`);
    await v.tap('.starts [data-blank]'); await v.type('fresno, ca'); await v.until('no Fresno in the list', "[...document.querySelectorAll('#your-place-list li[id]')].some((li) => li.textContent.startsWith('Fresno, CA'))"); await v.key('Enter'); await v.until('the map does not follow the answer', `document.querySelector('.here:not([hidden])') && ${names} !== ${JSON.stringify(first)}`); await v.shot();
  }],
  /* A mouse says the name first. */
  ['mouse-california', LAPTOP, async (v) => {
    await v.go('/'); await v.move(...(await v.at('#m-ca', 0.4, 0.4))); await v.until('no name under the mouse', "!document.querySelector('.maptip').hidden && /^California/.test(document.querySelector('.maptip').textContent)"); await v.shot();
    say(!/record|source|lit\b/i.test(await v.run("document.querySelector('.maptip').textContent")), 'the label says a word about our records');
    await v.tap('#m-ca', 0.4, 0.4); await v.in('ca'); await v.shot();
    /* The first screen got shorter once, and California hung over the words below it. */
    say(await v.run("(() => { const s = document.querySelector('.stage').getBoundingClientRect(), o = document.querySelector('.opening').getBoundingClientRect(); return s.bottom <= o.bottom + 1 && s.height > 560; })()"), 'the state hangs over what comes after the first screen, or has no room');
    await v.tap('.nm[href="/ca/fresno"] span'); await v.until('Fresno did not open', "location.pathname === '/ca/fresno'");
  }],
  /* A mouse that stands still points at nothing, whatever moves under it. */
  ['mouse-still', LAPTOP, async (v) => {
    await v.go('/'); const tip = "!document.querySelector('.maptip').hidden", [x, y] = await v.at('#m-ok', 0.6, 0.5);
    await v.move(x, y); await v.until('no name under the mouse', tip);
    await v.run('scrollBy(0, 60)'); await v.until('the name stays when the page scrolls', `!(${tip})`); await v.run('scrollBy(0, -60)'); await v.wait(400); say(!(await v.run(tip)), 'a name came up under a mouse that stands still');
    await v.move(x + 20, y); await v.until('no name after the mouse moved again', tip); await v.run("document.querySelector('#your-place').focus()"); await v.type('is crime going up in Billings, Montana?'); await v.key('Enter'); await v.until('no answer came', "/Billings/.test(document.querySelector('#sheet').textContent)"); await v.wait(600); say(!(await v.run(tip)), 'the name lies over the map after an answer came');
  }],
  ['mouse-delaware', LAPTOP, async (v) => { await v.go('/'); await v.tap('#m-de'); await v.in('de'); await v.shot(); await v.key('Escape'); await v.until('Escape does not lead out', "location.hash === '' && document.querySelector('#usmap').className === 'usmap'"); }],
  ['keyboard', LAPTOP, async (v) => {
    await v.go('/'); await v.run("document.querySelector('#usmap a[tabindex=\"0\"]').focus()"); await v.wait(100);
    const from = await v.run("document.activeElement.getAttribute('href')"); await v.key('ArrowRight'); const to = await v.run("document.activeElement.getAttribute('href')");
    say(from !== to && to?.length === 3, `the arrow led from ${from} to ${to}`);
    say(await v.run("document.querySelectorAll('.flatmap a[tabindex=\"0\"]').length === 1"), 'the map has more than one stop for the keyboard');
    await v.key('Enter'); await v.in(to.slice(1)); await v.key('Tab'); await v.key('Tab'); say(await v.run("document.activeElement.id === 'in-box'"), 'the box is not the second stop'); await v.shot();
  }],
  ['less-motion', PHONE, async (v) => {
    await v.ask('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await v.go('/'); await v.tap('#m-wa'); await v.in('wa');
  }],
  ['no-script', PHONE, async (v) => { await v.ask('Emulation.setScriptExecutionDisabled', { value: true }); await v.ask('Page.navigate', { url: `${base}/` }); await v.wait(1200); const { root } = await v.ask('DOM.getDocument', { depth: 0 }), { nodeId } = await v.ask('DOM.querySelector', { nodeId: root.nodeId, selector: '#m-tx' }); await v.ask('DOM.scrollIntoViewIfNeeded', { nodeId }); const { model } = await v.ask('DOM.getBoxModel', { nodeId }), [x, y, , , u, w] = model.border; await v.press((x + u) / 2, (y + w) / 2); await v.wait(1200); const { frameTree } = await v.ask('Page.getFrameTree'); say(new URL(frameTree.frame.url).pathname === '/tx', `without a script the press leads to ${frameTree.frame.url}`); await v.ask('Emulation.setScriptExecutionDisabled', { value: false }); }],
  /* The same map on a state's page and on a county's. */
  ['state-page', PHONE, async (v) => {
    await v.go('/tx'); await v.at('.state-map .stage'); await v.until('no map', "document.querySelector('.state-map .close1:not([viewBox])') && document.querySelectorAll('.state-map .nm').length >= 6"); await v.shot();
    await v.tap('.state-map .stage', 0.2, 0.55); await v.until('no step closer', "location.hash.length > 1 && document.querySelector('.stepped .nm')"); await v.wait(500); await v.shot();
    await v.tap('.state-map .back1'); await v.until('no way back', "!location.hash && !document.querySelector('.stepped')");
  }],
  ['county-page', LAPTOP, async (v) => { await v.go('/tx/presidio-county'); await v.at('.state-map'); await v.until('no map', "document.querySelector('.state-map .nm[href=\"/tx/marfa\"]')"); await v.shot(); await v.tap('.state-map .nm[href="/tx/marfa"] span'); await v.until('Marfa did not open', "location.pathname === '/tx/marfa'"); }],
];
/* The names of every state, on a phone and on a laptop: none touches another, none covers a named point, and the largest place always has one. */
async function everyName(state) {
  const c = await fetch(`${base}/map/${state}.json`).then((r) => r.json()), towns = townsOf(c, state).filter((t) => !t.small);
  for (const [w, h, letter] of [[390, 335, 7.9], [925, 824, 9]]) {
    const { placed } = named(ranked(towns, besideOf(c), false), fit(c.box, w, h, roomAt(w)), w, h, { most: 10, width: (n) => n.length * letter, quiet: true }), high = w < 560 ? 19 : 22;
    const box = (p) => [p.left, p.top, p.left + p.wide, p.top + high], hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    for (const p of placed) for (const q of placed) if (p !== q && (hits(box(p), box(q)) || hits(box(p), [q.x - 6, q.y - 6, q.x + 6, q.y + 6]))) wrong.push(`${state} at ${w}: ${p.name} and ${q.name} touch`);
    if (towns.length && !placed.some((p) => p.id === towns[0].id)) wrong.push(`${state} at ${w}: ${towns[0].name}, the largest, has no name`);
    if (placed.length < Math.min(towns.length, 5)) wrong.push(`${state} at ${w}: only ${placed.length} of ${towns.length} places have a name`);
  }
}
/** What the map says about a state has to be what the answer behind it says. */
async function everyLine([, state, says, link]) {
  /* Washington's is taken from the words of its answer when the site is built. */
  if (!link.includes('/ask/')) return;
  const a = await fetch(`${base}${link}.json`).then((r) => r.json()), number = (t) => /([\d.,]*\d)%? (?:more|fewer|since)|(?:up|down) ([\d.]+)%/.exec(t.replaceAll('*', ''))?.slice(1).find(Boolean), way = (t) => (/fewer|down/.test(t) ? 'down' : 'up');
  if (number(says) !== number(a.say) || way(says) !== way(a.say)) wrong.push(`${state}: the map says "${says}" and the answer "${a.say}"`);
}
const began = performance.now(), only = process.argv.slice(2), line = visits.filter(([n]) => !only.length || only.includes(n));
const home = await fetch(base).then((r) => r.text()), LINES = [...home.matchAll(/<a href="\/([a-z]{2})"[^>]*data-says="([^"]+)" data-link="([^"]+)"/g)], ALL = home.match(/id="m-[a-z]{2}"/g).map((m) => m.slice(6, 8));
if (!only.length) { await Promise.all([...ALL.map(everyName), ...LINES.map(everyLine)]); console.log(`names of ${ALL.length} states and ${LINES.length} lines: ${wrong.length ? wrong.join('; ') : 'fine'}`); }
try { await Promise.all(Array.from({ length: 4 }, async () => { for (let next; (next = line.shift());) await visitor(...next); })); }
finally { await Promise.race([browser.close(), wait(4000)]); server?.kill(); }
console.log(`${Math.round((performance.now() - began) / 1000)} seconds`);
if (wrong.length) console.error(`Wrong: ${wrong.join(', ')}`);
/* A browser that is slow to close must not hold up the answer. */
process.exit(wrong.length ? 1 : 0);
