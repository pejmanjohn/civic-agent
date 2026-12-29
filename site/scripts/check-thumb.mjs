/* The explorer with a thumb: opens it on a phone in a real Chrome and touches everything that a person would, with real touches. A tile, a building of the street,
   somebody in the line, the years, the slider, play, the box to type in, the list, and a view's address. A finger that goes up or down has to move the page. Every
   view has to fit the phone, and whatever a thumb is to hit has to be large enough.
   Needs a build, or BASE=http://127.0.0.1:4321 for a site that is up already.   npm run check:thumb [-- /oh/dayton]      WIDTH=1440 on a laptop */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { behind, measures } from '../src/country/explore.ts';
import { chrome, PHONE } from './chrome.mjs';

const asked = process.argv.slice(2).filter((a) => a.startsWith('/')), pages = asked.length ? asked : ['/wa/seattle', '/wa/mercer-island', '/oh/dayton', '/mo/lupus', '/oh/ada', '/mo/marthasville', '/oh/washington-township-montgomery-county', '/nc/chapel-hill', '/il/mendota', '/il/downers-grove'], bad = [], started = performance.now();
let base = process.env.BASE, server;
if (!base) {
  const port = await new Promise((done) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => done(p)); }); });
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [join(import.meta.dirname, 'serve.mjs'), String(port)], { stdio: 'ignore', env: { ...process.env, LIVE: '' } });
  for (let i = 0; !(await fetch(`${base}/_place`).then((r) => r.ok, () => false)); i++) { if (i > 100) { server.kill(); console.error('No pages. Build the site first: npm run build'); process.exit(1); } await new Promise((r) => setTimeout(r, 100)); }
}
/** WIDTH=390, or WIDTH=1440 for a laptop that somebody touches. */
const WIDTH = Number(process.env.WIDTH ?? 402), SIZE = WIDTH < 761 ? { ...PHONE, width: WIDTH, height: 874 } : { width: WIDTH, height: Math.round(WIDTH * 0.625), deviceScaleFactor: 1, mobile: false };
/** Nothing here takes this long. A step that does is named, and the place is given up. */
const MOST = 60_000;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let touches = 0, views = 0;
/** In a town with two school districts the schools have no number in the explorer, so it is hidden under them. Whoever presses them first and then another building has to find its
    picture there, drawn for the room it has, also when the window has changed its height in between, as a phone's does. */
async function hidden(browser, path, now) {
  for (const moved of [false, true]) {
    const size = SIZE, t = await browser.tab(size), wrong = (what) => bad.push(`${path}${moved ? ', in a window that moved' : ''}: ${what}`); now.step = 'pressing a building without a number first';
    await t.open(base + path);
    const doors = await t.run(`[...document.querySelectorAll('.stage1 input[name=room]')].map((e) => [e.value, !!document.querySelector('.ex-what[data-of="' + e.value + '"]')])`), press = (room) => t.run(`document.querySelector('.stage1 input[value="${room}"]').nextElementSibling.click()`), none = doors.filter(([, has]) => !has).map(([room]) => room), some = doors.filter(([, has]) => has).map(([room]) => room);
    if (path === '/il/mendota' && !none.includes('schools')) wrong('its schools have a number now, so nothing was tried here');
    for (const empty of none) { await press(empty); await wait(500); if (moved) { await t.resize({ ...size, height: size.height - 84 }); await wait(100); await t.resize(size); }
      for (const room of some) { await press(room); let seen; for (let i = 0; i < 40 && !seen?.[2]; i++) { await wait(50); seen = await t.run(`(() => { const s = document.querySelector('.ex-stage'), c = s?.querySelector('canvas'); if (!c || !s.clientHeight) return [0, 0, false]; const d = c.getContext('2d').getImageData(0, 0, c.width || 1, c.height || 1).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return [s.clientHeight, c.height, c.height === Math.floor(s.clientHeight * devicePixelRatio) && n > 500 && !!document.querySelector('.ex-name.me')?.getBoundingClientRect().width]; })()`); } if (!seen[2]) { wrong(`${empty} and then ${room}: the picture is empty (${seen[0]} high, drawn for ${seen[1]})`); break; } } }
    await t.close();
  }
}
async function thumb(browser, path, now) {
  const t = await browser.tab(SIZE), wrong = (what) => bad.push(`${path}: ${what}`), broken = [];
  t.hear((m) => { if (m.method === 'Runtime.exceptionThrown') broken.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text); });
  await t.ask('Emulation.setTouchEmulationEnabled', { enabled: true });
  await t.open(base + path);
  const until = async (test, what, times = 60) => { for (let i = 0; i < times; i++) { if (await t.run(test)) return true; await wait(50); } wrong(`${what} never came (${await t.run("document.querySelector('.ex')?.className + ', ' + Math.round(document.querySelector('.ex')?.getBoundingClientRect().top ?? -1) + ' from the top, ' + performance.getEntriesByType('resource').filter((e) => /explore/.test(e.name)).map((e) => e.name.split('/').pop() + ' ' + e.responseStatus).join(', ')")})`); return false; };
  /** Brings something into the middle of the screen and touches it, or a place in it. */
  const touch = async (find, dx = 0.5, dy = 0.5) => {
    touches++; now.step = find;
    const at = await t.run(`(() => { const e = ${find}; if (!e) return; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width * ${dx}, r.top + r.height * ${dy}, r.width, r.height]; })()`);
    if (!at) { wrong(`nothing to touch: ${find}`); return; }
    const [x, y] = at;
    await t.ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await t.ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(50);
  };
  const $ = (s) => `document.querySelector(${JSON.stringify(s)})`, hash = () => t.run('decodeURIComponent(location.hash)'), says = () => t.run(`${$('.ex-say')}.textContent`);
  /** To a number: its building first, when another one is open, and then its tile, unless it is the only one there. */
  const number = async (m) => {
    const room = await t.run(`${$(`.ex-tile[data-m="${m}"]`)}.dataset.room`), there = `${$(`.ex-tile[data-m="${m}"]`)}.offsetParent !== null`;
    if (!(await t.run(there)) && (await t.run(`${$(`.stage1 input[value="${room}"]`)}?.checked === false`))) await touch(`${$(`.stage1 input[value="${room}"]`)}.nextElementSibling`);
    if (await t.run(there)) await touch($(`.ex-tile[data-m="${m}"] b`));
  };
  /** What has to be true of every view. */
  const fits = async (what) => {
    views++; now.step = `looking at ${what}`;
    const found = await t.run(`(() => { const out = [], root = document.querySelector('.ex'), W = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > W) out.push('the page can be pushed ' + (document.documentElement.scrollWidth - W) + ' pixels sideways');
      const hole = /.{0,30}\\b(?:undefined|NaN|null|Infinity)\\b.{0,30}/.exec(root.innerText); if (hole) out.push('"' + hole[0] + '"');
      for (const e of root.querySelectorAll('.ex-name, .ex-foot span, .ex-say, .ex-sub, .ex-two button, .ex-pick')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > W + 1)) out.push('"' + e.textContent + '" stands at ' + Math.round(r.left) + ' to ' + Math.round(r.right)); }
      const names = [...root.querySelectorAll('.ex-name')].map((e) => [e.textContent, e.getBoundingClientRect()]); for (const [i, [a, p]] of names.entries()) for (const [b, q] of names.slice(i + 1)) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 5) out.push('"' + a + '" lies over "' + b + '"');
      const row = [...root.querySelectorAll('.ex-tile')].filter((e) => e.offsetParent), door = document.querySelector('.stage1 input[name=room]:checked')?.value; if (row.length === 1) out.push('a row with one number'); if (door && row.some((e) => e.dataset.room !== door) && !root.classList.contains('all')) out.push('a number of another building stands under ' + door);
      for (const e of root.querySelectorAll('.ex-pick, .ex-two button, .ex-play, .ex-tile')) { const r = e.getBoundingClientRect(); if (r.width && (r.height < 40 || r.width < 40)) out.push('"' + e.textContent + '" is only ' + Math.round(r.width) + ' by ' + Math.round(r.height)); }
      /* The tip under a finger that goes over the picture, however long the name of a school district is. */
      const stage = root.querySelector('.ex-stage'), s = stage?.getBoundingClientRect(), go = (type, x, y) => stage.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y })); for (const fx of s?.width ? [0.05, 0.25, 0.5, 0.75, 0.95] : []) { go('pointermove', s.left + s.width * fx, s.top + s.height * 0.6); const tip = root.querySelector('.ex-tip'), r = tip?.getBoundingClientRect(); if (r?.width && (r.left < -1 || r.right > W + 1)) { out.push('the tip "' + tip.textContent + '" stands at ' + Math.round(r.left) + ' to ' + Math.round(r.right)); break; } } if (s?.width) go('pointerleave', 0, 0);
      if (!root.querySelector('.ex-name.me')) out.push('your place has no name in the picture'); if (!document.querySelector('.ex-from p').textContent.trim()) out.push('nobody says who counted it');
      return out; })()`);
    for (const f of found) wrong(`${what}: ${f}`);
  };
  /* Towns, schools, counties and tribes all have the choices. Some have no explorer. */
  const choices = await t.run(`[...document.querySelectorAll('.mi-chips input')].map((e) => e.value)`);
  for (const id of choices.reverse()) {
    const radio = $(`.mi-chips input[value="${id}"]`);
    await touch(radio);
    const right = await t.run(`(() => { const e = ${radio}, r = e.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && e.checked && e.dataset.line === document.getElementById('line-first').textContent && document.querySelector('.mi-q').hidden === !e.value && (document.querySelector('.mi-self:not([hidden])')?.dataset.for ?? '') === e.value; })()`);
    if (!right) wrong(`touching ${id || 'Everything'} did not show its line and its question`);
  }
  if (choices.length) { await t.open('about:blank'); await t.open(base + path); }
  if (!(await t.run(`!!document.querySelector('.ex')`))) {
    if (!asked.length || !choices.length) wrong('expected an explorer to touch');
    for (const b of new Set(broken)) wrong(`a script stopped: ${b}`);
    await t.close();
    return;
  }
  /* The first screen ends with something whole: the row of numbers, or a sentence that is all there. Under a sky it ends with the street or its beginning, so there the lights with
     their names have to be whole, and the street has to look in. */
  const cut = await t.run(`(() => { const sky = document.querySelector('.sky2')?.getBoundingClientRect(); if (sky) return sky.bottom > innerHeight - 60 ? 'the sky, to ' + Math.round(sky.bottom) + ' of ' + innerHeight : ''; const say = ${$('.ex-say')}.getBoundingClientRect(), row = ${$('.ex-rows')}.getBoundingClientRect(); return [row, say].some((r) => r.height && r.top < innerHeight - 4 && r.bottom > innerHeight + 1) ? [row, say].map((r) => Math.round(r.top) + ' to ' + Math.round(r.bottom)).join(', ') + ' of ' + innerHeight : ''; })()`);
  if (cut) wrong(`the first screen ends in the middle of something: ${cut}`);
  /* It loads when somebody comes near, and not before. */
  if (await t.run(`performance.getEntriesByType('resource').some((e) => /\\/homes\\/explore\\//.test(e.name))`)) wrong('the numbers of the whole state were loaded for somebody who hasn’t moved the page');
  /* The answer is where the finger is: a press on a building, from the top of the page, shows its answer right under its door, on the same screen and with the same number. That needs
     neither the program of the explorer nor its numbers, so it is there at once. Four of seven residents pressed one and saw nothing happen (December 26, 2026). */
  for (const room of await t.run(`[...document.querySelectorAll('.stage1 input[name=room]')].map((e) => e.value)`)) {
    now.step = `pressing ${room}`; touches++;
    await t.run('scrollTo(0, 0)');
    const [x, y] = await t.run(`(() => { const r = ${$(`.stage1 input[value="${room}"]`)}.nextElementSibling.getBoundingClientRect(); return [r.left + r.width / 2, Math.min(innerHeight - 6, r.top + r.height / 2)]; })()`);
    await t.ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await t.ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(120);
    const seen = await t.run(`(() => { const input = ${$(`.stage1 input[value="${room}"]`)}, door = input.nextElementSibling.getBoundingClientRect(), answer = [...document.querySelectorAll('.ex-top, .room1')].find((e) => e.offsetParent), r = answer?.getBoundingClientRect(), n = / (\\$?\\d[\\d.,]*%?) /.exec(input.getAttribute('aria-label').replace(/^[^:]*:/, ''))?.[1];
      if (!input.checked) return 'it isn’t open'; if (!r) return 'it has no answer'; if (door.top < 0 || door.bottom > innerHeight) return 'its door left the screen'; if (Math.abs(r.top - door.bottom) > 3) return 'its answer begins ' + Math.round(r.top - door.bottom) + ' pixels under its door';
      if (r.top + Math.min(r.height, 150) > innerHeight) return 'its answer begins at ' + Math.round(r.top) + ' of ' + innerHeight; return answer.matches('.ex-top') && n && !/^Water: .* answers$/.test(input.getAttribute('aria-label')) && !answer.textContent.includes(n) ? 'its door says ' + n + ', and the answer: ' + answer.textContent.slice(0, 120) : ''; })()`);
    if (seen) wrong(`somebody presses ${room}, and ${seen}`);
  }
  await t.open('about:blank'); await t.open(base + path);
  /* Somebody can press two buildings before the picture is there. The last one stays open. */
  const [one, two] = await t.run(`(() => { const all = [...document.querySelectorAll('.stage1 input[name=room]')], has = (e) => !!document.querySelector('.ex-what[data-of="' + e.value + '"]'), some = all.filter((e) => !e.checked && has(e)), last = all.find((e) => !has(e)) ?? all.find((e) => e.checked); if (!some.length) return []; some[0].click(); last.click(); return [some[0].value, last.value]; })()`);
  if (two) { await until(`${$('.ex')}.classList.contains('on')`, 'the picture after two presses', 200); await wait(100); if ((await t.run(`${$('.stage1 input[name=room]:checked')}.value`)) !== two) wrong(`${one} and then ${two} were pressed before the picture came, and ${one} is open`); await t.open('about:blank'); await t.open(base + path); }
  await t.run(`${$('.ex')}.scrollIntoView()`);
  if (!(await until(`${$('.ex')}.classList.contains('on')`, 'the picture', 200))) return;
  if (await hash()) wrong(`its address is ${await hash()} before anybody asked for anything`);
  await fits('the first view');
  const tiles = await t.run(`[...document.querySelectorAll('.ex-tile')].map((e) => e.dataset.m)`);
  for (const m of tiles) {
    await number(m);
    if (!(await until(`${$('.ex-tile[aria-current]')}?.dataset.m === ${JSON.stringify(m)}`, `the number ${m}`))) continue;
    await fits(m);
    if (!(await t.run(`${$('.stage1 input[name=room]:checked')}.value === ${$('.ex-tile[aria-current]')}.dataset.room`)) && (await t.run(`!!document.querySelector('.stage1 input[value="' + ${$('.ex-tile[aria-current]')}.dataset.room + '"]')`))) wrong(`${m} doesn't open its building`);
    if (!(await t.run(`${$('.ex-two')}.hidden`))) { const before = await says(); await touch($('.ex-two button:last-child')); await fits(`${m} through the years`); if (!/\/since-/.test(await hash())) wrong(`${m}: the years have the address ${await hash()}`); if ((await says()) === before) wrong(`${m}: the years say the same as the line`); await touch($('.ex-two button:first-child')); if (!/\/in-/.test(await hash())) wrong(`${m}: the line has the address ${await hash()}`); }
    const groups = await t.run(`[...document.querySelectorAll('.ex-pick:not(.ex-sign)')].map((e) => e.value)`);
    for (const g of groups.slice(1)) { await touch($(`.ex-pick[value="${g}"]`)); if (await until(`${$(`.ex-pick[value="${g}"]`)}.getAttribute('aria-pressed') === 'true'`, `${m} beside ${g}`)) await fits(`${m} beside ${g}`); }
  }
  /* Somebody in the line. */
  await number(tiles[0]); await touch($('.ex-pick')); await touch($('.ex-stage'), 0.3, 0.7);
  if (!/ /.test(await t.run(`${$('.ex-sub a')}?.textContent ?? ''`))) wrong('touching a light says nobody’s name'); else { await fits('with somebody chosen'); const to = await t.run(`${$('.ex-sub a')}.href`), there = await fetch(to.replace(/#.*/, '')); if (!there.ok) wrong(`${to} leads nowhere`); }
  await touch($('.ex-clear')); if (await t.run(`!!${$('.ex-sub a')}`)) wrong('Clear doesn’t clear');
  /* A finger that goes down the picture moves the page. */
  await t.run(`${$('.ex-stage')}.scrollIntoView({ block: 'center' })`); const y0 = await t.run('scrollY'), h0 = await hash();
  now.step = 'moving the page';
  await t.ask('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] }); for (let y = 580; y >= 340; y -= 20) await t.ask('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y }] }); await t.ask('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(300);
  if (Math.abs((await t.run('scrollY')) - y0) < 150) wrong('a finger on the picture doesn’t move the page'); if ((await hash()) !== h0) wrong('moving the page chose somebody');
  /* The box, the list, the slider and play. */
  await touch($('.ex-sign')); await t.run(`(() => { const e = ${$('.ex-type')}; e.focus(); e.value = 'co'; e.dispatchEvent(new Event('input')); })()`); await wait(60);
  if (await t.run(`${$('.ex-found button')} !== null`)) { await touch($('.ex-found button')); if (!(await t.run(`!!${$('.ex-sub a')}`))) wrong('typing a name chooses nobody'); await touch($('.ex-clear')); }
  await touch($('.ex-from summary')); if (!(await t.run(`document.querySelectorAll('.ex-all li').length > 4`))) wrong('the list is empty'); if (!(await t.run(`!!${$('.ex-all .mine')}`))) wrong('your place isn’t in the list');
  if (!(await t.run(`${$('.ex-years')}.hidden`))) {
    await touch($('.ex-years input'), 0.1); const early = await hash(); if (!/in-\d/.test(early)) wrong(`the slider has the address ${early}`); await fits('in an early year');
    await touch($('.ex-play')); await wait(700); const moving = await t.run(`${$('.ex-years output')}.textContent`); await touch($('.ex-play')); if (!early || early.includes(moving.toLowerCase())) wrong('play doesn’t move the years');
  }
  /* The same view by its address, on a page that is opened new, and from a building of the street. */
  const view = await hash(), sentence = await says(); await t.open('about:blank'); await t.open(`${base}${path}${view}`); if (await until(`${$('.ex')}?.classList.contains('on')`, 'a view by its address', 200)) { await wait(150); if ((await says()) !== sentence) wrong(`${view} says "${await says()}" and not "${sentence}"`); if (await t.run(`(() => { const r = ${$('.ex-tile[aria-current]')}.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); })()`)) wrong(`${view} is open, and its number stands outside of the screen`); if (await t.run(`Math.abs(${$('.ex')}.getBoundingClientRect().top) > 60`)) wrong(`${view} doesn't come onto the screen`); }
  /* A building opens the number that stands on it. */
  const some = await t.run(`[...document.querySelectorAll('.ex-tile')].map((e) => e.dataset.m)`);
  for (const [door, sign] of await t.run(`[...document.querySelectorAll('.stage1 input[name=room]')].map((e) => [e.value, e.dataset.ask ?? ''])`)) { const first = behind(some.map((m) => measures.get(m)), door, sign)?.id; if (!first) { await touch(`document.querySelector('.stage1 input[value="${door}"]').nextElementSibling`); if (await t.run(`${$('.ex')}.offsetParent !== null && !${$('.ex')}.classList.contains('all')`)) wrong(`${door} has no number, and the explorer stands under it`); continue; } await touch(`document.querySelector('.stage1 input[value="${door}"]').nextElementSibling`); await until(`${$('.ex-tile[aria-current]')}?.dataset.m === ${JSON.stringify(first)}`, `the number of the building ${door}`); }
  for (const b of new Set(broken)) wrong(`a script stopped: ${b}`);
  await t.close();
}
/* A window for each at a time: a tab that nobody sees draws nothing, and then nothing comes near. */
try { const line = [...pages]; await Promise.all(Array.from({ length: 3 }, async () => { const browser = await chrome(); try { for (let p; (p = line.shift());) { const at = { step: 'opening it' }; let late; await Promise.race([hidden(browser, p, at).then(() => thumb(browser, p, at)), new Promise((_, fail) => { late = setTimeout(() => fail(new Error(`it stopped at ${at.step}`)), MOST); })]).catch((e) => bad.push(`${p}: ${e.message}`)).finally(() => clearTimeout(late)); } } finally { await browser.close(); } })); } finally { server?.kill(); }
for (const b of [...new Set(bad)].slice(0, Number(process.env.SHOW ?? 20))) console.error(b);
console.log(`${pages.length} places at ${WIDTH} in ${Math.round((performance.now() - started) / 1000)} seconds: ${touches} touches and ${views} views. ${bad.length ? `${new Set(bad).size} things are wrong.` : 'All of them do what they should.'}`);
process.exit(bad.length ? 1 : 0);
