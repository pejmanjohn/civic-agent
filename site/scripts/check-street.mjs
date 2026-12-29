/* Walks through the street on a town's page as a visitor does, on phones of three widths, with letters twice as large, and on a laptop: a press on a
   building opens it, a press on a dark window leads to exactly that missing thing, and selects it, the arrow keys do the same, no
   number breaks in two, addresses that people sent before still open what they opened, and when somebody else has the town's website by now, no link leads
   there. Once every building was dead, because the picture lay over the doors. Needs a build. npm run check:street [-- /oh/dayton ...] */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chrome } from './chrome.mjs';

const pages = process.argv.slice(2).length ? process.argv.slice(2) : ['/wa/mercer-island', '/oh/dayton', '/mo/lupus', '/oh/lucas-county', '/wa/schools/mercer-island', '/tribes/cherokee-nation', /* "a teacher" and "a student" are the widest words on a door. */ '/il/long-point', '/nc/grifton'];
const port = Number(process.env.PORT ?? 4670), base = `http://127.0.0.1:${port}`, folder = mkdtempSync(join(tmpdir(), 'civic-street-')), live = join(folder, 'live.json');
writeFileSync(live, '{}');
const server = spawn(process.execPath, ['scripts/serve.mjs', String(port)], { env: { ...process.env, LIVE: live }, stdio: 'ignore' });
let bad = 0, doors = 0, windows = 0, signs = 0;
const no = (says) => { bad++; console.error(says); }, browser = await chrome();
/** The narrowest phones, usual ones, one whose owner reads letters twice as large, and a laptop. */
const SCREENS = [[320, 'narrow'], [360, 'narrow'], [402, 'narrow'], [402, 'narrow', 2], [1280, 'broad']];
/* Every word of a sign stands whole on one line and inside its door, and so does its number. "$2,50" with a 9 below it is another number. */
const SIGNS = `[...document.querySelectorAll('.stage1 .door')].flatMap((door) => { const box = door.getBoundingClientRect(), out = []; for (const e of door.querySelectorAll('b, .num1, small')) { if (!e.offsetParent) continue; const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let t; (t = walk.nextNode()); ) { if (!t.parentElement.offsetParent) continue; for (const w of t.data.matchAll(e.matches('.num1') ? /\\S.*/g : /\\S+/g)) { const r = document.createRange(); r.setStart(t, w.index); r.setEnd(t, w.index + w[0].length); const all = [...r.getClientRects()]; if (new Set(all.map((x) => Math.round(x.top))).size > 1) out.push(w[0] + ' is cut in two'); else if (all[0].left < box.left - 1 || all[0].right > box.right + 1) out.push(w[0] + ' sticks out of its door'); } } } return out; })`;
/* The doors of one row begin on one line, also where the street is made of two pieces. */
const LEVEL = `(() => { if (innerWidth >= 360 && !document.documentElement.style.webkitTextSizeAdjust && document.querySelector('.stage1:is(.rows1, .ones1)')) return ['six doors don’t fit beside each other']; const tops = [...document.querySelectorAll('.stage1:not(.rows1) .door')].map((e) => Math.round(e.getBoundingClientRect().top)); return innerWidth >= 360 && document.querySelector('.stage1:not(.rows1)') && Math.max(...tops) - Math.min(...tops) > 1 ? ['the doors stand on different steps'] : []; })()`;
/* A bar's name and its number stand beside or under each other, never on top of each other. The boxes of two lines may touch. And how many questions are answered is there to see. */
const BARS = `[...document.querySelectorAll('.bar-top')].filter((e) => e.offsetParent).flatMap((e) => { const of = (x) => { const r = document.createRange(); r.selectNodeContents(e.querySelector(x)); return [...r.getClientRects()]; }; return of('.bar-name').some((a) => of('.bar-here').some((b) => a.right > b.left && a.left < b.right && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > b.height / 2)) ? [e.textContent + ' run into each other'] : []; }).concat((() => { scrollTo(0, 0); const p = document.querySelector('.lit1'), k = p.querySelector('a'); p.scrollIntoView({ block: 'center' }); if (!p.checkVisibility() || p.getBoundingClientRect().height < 14) return ['nobody says what a lit window is']; if (!k) return []; const q = k.getBoundingClientRect(); return k.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)) ? [] : ['something lies over how many windows are dark']; })())`;
/* Whatever the finger can reach has to be on the screen, and the words in the box of the header have to end before the box does. */
const BOX = `[...document.querySelectorAll('.mast .hint span')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > e.closest('.combo').querySelector('input').getBoundingClientRect().right).map((e) => e.textContent)`;
/** Addresses that people have sent to each other, from the page as it was before there was a street: what each one opens now. */
const ANCHORS = [['/id/boise#taxes', '#line-first'], ['/oh/dayton#add', '#add'], ['/oh/dayton#ask', '.stage1'], ['/oh/dayton#budget', '#line-first'], ['/il/chicago#receipt', '.slip'], ['/wa/king-county#who-spends', '.slip-spent'], ['/oh/dayton#no-school-closings', '#no-school-closings']];
try {
  for (let i = 0; i < 100; i++) if (await fetch(`${base}/live.json`).then((r) => r.ok, () => false)) break; else await new Promise((done) => setTimeout(done, 100));
  const walk = async ([width, as, large = 1]) => {
    const tab = await browser.tab({ width, height: 874, deviceScaleFactor: 1, mobile: width < 700 }), wrong = [];
    tab.hear((m) => { if (m.method === 'Runtime.exceptionThrown') wrong.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); });
    await tab.ask('Emulation.setFocusEmulationEnabled', { enabled: true });
    const press = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await tab.ask('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const key = async (name, code) => { for (const type of ['keyDown', 'keyUp']) await tab.ask('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code }); };
    for (const path of pages) {
      const at = `${path} at ${width}${large > 1 ? ' with large letters' : ''}`;
      await tab.open(base + path);
      if (!(await tab.run(`!!document.querySelector('.town1')`))) { no(`${at}: no street`); continue; }
      if (large > 1) { await tab.run(`document.documentElement.style.webkitTextSizeAdjust = '${large * 100}%'; dispatchEvent(new Event('resize'))`); await new Promise((done) => setTimeout(done, 250)); }
      const wide = await tab.run('document.documentElement.scrollWidth');
      if (wide > width) no(`${at}: the page is ${wide} wide`);
      const cut = [...(await tab.run(SIGNS)), ...(await tab.run(BARS)), ...(await tab.run(LEVEL))], over = await tab.run(BOX);
      signs++;
      if (cut.length) no(`${at}: ${cut.slice(0, 3).join(', ')}`);
      if (over.length) no(`${at}: "${over[0]}" leaves the box`);
      const rooms = await tab.run(`[...document.querySelectorAll('.stage1 input[name=room]')].map((i) => i.value)`), opened = `[...document.querySelectorAll('.room1')].filter((r) => r.offsetParent).map((r) => r.dataset.room).join()`;
      /* With the largest letters the buildings stand in a list, each with its picture in a street above, so the door is what opens it. */
      for (const room of rooms) {
        doors++;
        const [x, y] = await tab.run(`(() => { scrollTo(0, 0); const e = ${large > 1 ? `document.querySelector('.stage1 input[value=${room}]').closest('label').querySelector('.door')` : `document.querySelector('.st-${as} [data-house=${room}] .st-roof')`}; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        await press(x, y);
        const open = await tab.run(opened);
        if (open !== room) no(`${at}: a press on the building ${room} opens ${open}`);
      }
      if (large > 1) continue;
      const gone = await tab.run(`(() => { scrollTo(0, 0); return [...document.querySelectorAll('.st-${as} .st-gone a')].map((a) => { const r = a.getBoundingClientRect(); return [a.getAttribute('href'), r.x + r.width / 2, r.y + r.height / 2]; }); })()`);
      /* A phone of 360 has the same windows as one of 402. */
      for (const [href, x, y] of width === 360 ? [] : gone) {
        windows++;
        await tab.run('scrollTo(0, 0)');
        const [px, py] = await tab.run(`(() => { scrollTo(0, Math.max(0, ${y} - innerHeight / 2)); return [${x}, ${y} - scrollY]; })()`);
        await press(px, py); await new Promise((done) => setTimeout(done, 60));
        const seen = await tab.run(`(() => { const li = document.querySelector('${href}'), r = li?.getBoundingClientRect(), pick = li?.querySelector('input'); return (!pick || (pick.checked && pick.dataset.line === document.querySelector('#line-first').textContent)) && !!r && r.height > 0 && r.top >= -2 && r.top < innerHeight; })()`);
        if (!seen) no(`${at}: a press on the dark window ${href} doesn't show it`);
      }
      if (width !== 1280 && width !== 402) continue;
      /* The street is one stop for somebody with a keyboard. The arrows go from door to door, and no window is a stop. */
      await tab.run(`document.activeElement?.blur(); scrollTo(0, 0); [...document.querySelectorAll('a[href], button, input')].filter((e) => e.offsetParent && e.tabIndex >= 0 && e.compareDocumentPosition(document.querySelector('.stage1')) & 4).at(-1).focus()`);
      await key('Tab', 9);
      const first = await tab.run(`document.activeElement.closest('.stage1') ? document.activeElement.value : ''`);
      if (!first) { no(`${at}: Tab doesn't come to the buildings`); continue; }
      const seen = [first];
      for (let i = 1; i < rooms.length; i++) { await key('ArrowRight', 39); seen.push(await tab.run('document.activeElement.value')); if ((await tab.run(opened)) !== seen.at(-1)) no(`${at}: the arrow comes to ${seen.at(-1)} and it stays closed`); }
      if (seen.toSorted().join() !== rooms.toSorted().join()) no(`${at}: the arrows come to ${seen}, and there are ${rooms}`);
      await key('Tab', 9);
      /* Where windows are dark, the way to what is missing is the next stop, and then the street ends. */
      if (await tab.run(`!!document.querySelector('.lit1 a')`)) { if (!(await tab.run(`document.activeElement.matches('.lit1 a')`))) no(`${at}: a second Tab doesn't come to the dark windows`); await key('Tab', 9); }
      if (await tab.run(`!!document.activeElement.closest('.stage1')`)) no(`${at}: Tab doesn't leave the street`);
      const { nodes } = await tab.ask('Accessibility.getFullAXTree'), named = (role) => nodes.filter((n) => !n.ignored && n.role?.value === role).map((n) => n.name?.value ?? '');
      const choices = await tab.run(`[...document.querySelectorAll('.mi-chips label')].map((l) => l.innerText)`), radios = named('radio');
      for (const choice of choices) {
        const at = radios.indexOf(choice);
        if (at < 0) no(`${path}: no radio called ${choice}`); else radios.splice(at, 1);
      }
      if (radios.length !== rooms.length || radios.some((n) => !/\S: .*\d|: No /.test(n))) no(`${at}: a building doesn't say what it is: ${radios.join(' | ')}`);
      if ([...named('link'), ...named('button')].some((n) => !n.trim())) no(`${at}: a link has no name`);
    }
    if (wrong.length) no(`${width}: ${wrong[0]}`);
    await tab.close();
  };
  await Promise.all(SCREENS.map(walk));
  if (!process.argv[2]) {
    const tab = await browser.tab();
    for (const [path, shows] of ANCHORS) {
      await tab.ask('Page.navigate', { url: 'about:blank' });
      await tab.open(base + path); await new Promise((done) => setTimeout(done, 200));
      const seen = await tab.run(`[...document.querySelectorAll('${shows}')].some((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.top < innerHeight && r.bottom > 0 && (!e.checkVisibility || e.checkVisibility()); })`);
      if (!seen) no(`${path} doesn't show ${shows}`);
    }
    await tab.close();
  }
  writeFileSync(live, JSON.stringify({ website_lost: true }));
  const tab = await browser.tab(), [path] = pages;
  await tab.open(base + path); await new Promise((done) => setTimeout(done, 300));
  const left = await tab.run(`[...document.querySelectorAll('main [data-look], main [data-website]')].map((a) => a.textContent + ' ' + decodeURIComponent(a.href)).filter((x) => /Search (?!the web)|site:/.test(x) || !/duckduckgo/.test(x))`);
  if (left.length) no(`${path}: somebody else has its website by now, and still it says ${left[0]}`);
} finally { await browser.close(); server.kill(); rmSync(folder, { recursive: true }); }
if (!doors || !windows || !signs) no('Nothing was pressed.');
console.log(bad ? `${bad} wrong` : `${doors} buildings open and ${windows} dark windows lead to what is missing, on four phones and a laptop, by finger and by keyboard. On ${signs} streets every number is whole. ${ANCHORS.length} old addresses still open what they opened, and no link leads to a lost website.`);
process.exit(bad ? 1 : 0);
