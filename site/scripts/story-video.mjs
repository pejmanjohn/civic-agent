/* Films every story that has no video of itself as it is now: 1080 by 1920, 30 frames a second, no sound.
     npm run build:fast && npm run video
     node scripts/story-video.mjs --check     only says whether each built page offers its own video
     node scripts/story-video.mjs --fetch     downloads the videos that are missing here, before a build
   It opens the built page, plays each slide one frame at a time, and holds it long enough to read. Needs
   agent-browser and ffmpeg. The videos go in public/video, which Git ignores. */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

process.chdir(resolve(import.meta.dirname, '..'));
const { answers } = await import('../src/data.ts'), { videoOf } = await import('../src/stories/video.ts');
const W = 1080, H = 1920, FPS = 30, PORT = 4397, CAMERAS = 5;
/* Smaller than the frame, so the bars that apps lay over the top and bottom of a video don't cover words. Bands of color
   still reach the edges. */
const STAGE = { width: 950, height: 1689, top: 124 };
/** Seconds a slide stays, from the words on it. Nobody reads the sixth line of a slide that stays ten seconds longer. */
const stay = (words, moving) => Math.max(moving + 1.8, Math.min(10.5, 1.6 + words / 5));

const stories = answers().filter((a) => a.story).map((a) => ({ slug: a.slug, slides: a.story.slides.length, ...videoOf(a, a.story) }));
if (process.argv.includes('--check')) {
  const missing = stories.filter((s) => { const page = `dist/wa/stories/${s.slug}.html`; return !existsSync(`dist/video/${s.name}`) || !existsSync(page) || !readFileSync(page, 'utf8').includes(`/video/${s.name}`); });
  if (missing.length) { console.error(`No current video of ${missing.map((s) => s.slug).join(', ')}. In site/, run: npm run build:fast && npm run video`); process.exit(1); }
  console.log(`${stories.length} ${stories.length === 1 ? 'story has' : 'stories have'} a video of the slides as they are now.`);
  process.exit(0);
}

/* A maintainer films on their own computer and puts the file on this release, because a runner has no camera. */
const RELEASE = process.env.VIDEO_FROM ?? 'https://github.com/pejmanjohn/civic-agent/releases/download/videos';
if (process.argv.includes('--fetch')) {
  mkdirSync('public/video', { recursive: true });
  for (const { slug, name, filmed } of stories) {
    if (filmed) { console.log(`${name} is here already.`); continue; }
    const reply = await fetch(`${RELEASE}/${name}`).catch((error) => ({ ok: false, status: error.message })), film = reply.ok ? Buffer.from(await reply.arrayBuffer()) : undefined;
    /* An mp4 says so in its fifth to eighth bytes. A sign-in page or an error page does not. */
    if (film?.subarray(4, 8).toString() === 'ftyp') { writeFileSync(join('public/video', name), film); console.log(`Downloaded ${name}, ${(film.length / 1e6).toFixed(1)} MB.`); }
    else console.log(`No video of ${slug}. ${name} is not on the "videos" release (${film ? 'what came back is not a video' : reply.status}). The story still works, without a video to download. To film it: npm run build:fast && npm run video`);
  }
  process.exit(0);
}

const browser = (session, ...args) => execFileSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8' }).trim();
async function camera(session) {
  browser(session, 'open', 'about:blank');
  const root = new URL(browser(session, 'get', 'cdp-url')).host, page = (await (await fetch(`http://${root}/json/list`)).json()).find((p) => p.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl), waiting = new Map(), loaded = [];
  await new Promise((done) => { socket.onopen = done; });
  let id = 0;
  socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) { const [yes, no] = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : yes(m.result); } else if (m.method === 'Page.loadEventFired') loaded.splice(0).forEach((f) => f()); };
  const send = (method, params = {}) => new Promise((yes, no) => { waiting.set(++id, [yes, no]); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (f, ...args) => { const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  return {
    run, close: () => { socket.close(); browser(session, 'close'); },
    open: async (url) => { await send('Page.navigate', { url: 'about:blank' }); const done = new Promise((f) => loaded.push(f)); await send('Page.navigate', { url }); await done; },
    shoot: async (file) => writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64')),
  };
}

/* ---------- these three run in the page ---------- */
const dress = async (stage, slide) => {
  for (let n = 0; document.querySelector('.playing .slide.on')?.id !== slide; n++) { if (n > 200) throw new Error(`slide ${slide} never opened`); await new Promise((f) => setTimeout(f, 25)); }
  const style = document.createElement('style');
  style.textContent = `.tools, .end { display: none !important } .playing .stage { width: ${stage.width}px !important; height: ${stage.height}px !important; margin-left: ${-stage.width / 2}px !important; top: ${stage.top}px !important }
    .playing .more { position: absolute; z-index: 2; left: 7.8%; top: 81.5%; color: #fff; font: 800 43px/1.25 var(--head); letter-spacing: -.02em; visibility: hidden } .slide.on:last-of-type ~ .more { visibility: visible; animation: up .45s 1.2s both }`;
  document.head.append(style);
  const more = Object.assign(document.createElement('p'), { className: 'more' });
  more.innerHTML = 'Read the whole answer<br>at civic.sh';
  document.getElementById('stage').append(more);
  await document.fonts.ready;
};
/** Moves on, stops every clock, and says how long the slide takes to arrive and how many words it has. */
const roll = (first) => {
  const film = (window.film = { timers: [] });
  if (!first) {
    document.getAnimations().forEach((a) => a.finish());
    window.setTimeout = (f, ms = 0) => film.timers.push({ f, ms });
    document.querySelector('[data-go="1"]').click();
  }
  film.all = document.getAnimations();
  film.all.forEach((a) => { a.pause(); a.currentTime = 0; });
  const words = [...document.querySelectorAll('.slide.on svg text')].filter((t) => !t.closest('.source')).map((t) => t.textContent).join(' ').split(/\s+/).filter(Boolean).length;
  return { on: document.querySelector('.slide.on').id, moving: Math.max(0, ...film.all.map((a) => a.effect.getComputedTiming().endTime)), words };
};
const frame = (at) => {
  window.film.timers = window.film.timers.filter(({ f, ms }) => (ms > at ? true : (f(), false)));
  window.film.all.forEach((a) => { a.currentTime = at; });
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));
};

async function film(story, page, folder) {
  const shots = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CAMERAS, story.slides) }, async (_, k) => {
    const cam = await camera(`film-${k}`);
    try {
      for (let i = next++; i < story.slides; i = next++) {
        const first = i === 0, dir = join(folder, String(i)); mkdirSync(dir);
        await cam.open(`${page}#${first ? 1 : i}`); await cam.run(dress, STAGE, String(first ? 1 : i));
        const { on, moving, words } = await cam.run(roll, first);
        if (on !== String(i + 1) || moving < 400 || words < 5) throw new Error(`${story.slug}, slide ${i + 1}: filmed slide ${on}, ${words} words, moving for ${moving} ms`);
        /* The first picture is the one an app shows before the video plays, so its headline and most of its chart are there. */
        const start = first ? 1100 : 0, files = [];
        for (let at = start; at < moving + 1000 / FPS; at += 1000 / FPS) { await cam.run(frame, at); const file = join(dir, `${String(files.length).padStart(4, '0')}.png`); await cam.shoot(file); files.push(file); }
        shots[i] = { files, words, moving, seconds: stay(words, (moving - start) / 1000) };
      }
    } finally { cam.close(); }
  }));
  return shots;
}

const todo = stories.filter((s) => !s.filmed);
if (!todo.length) { console.log('Every story has its video.'); process.exit(0); }
mkdirSync('public/video', { recursive: true });
const server = spawn('node', ['scripts/serve.mjs', String(PORT)], { stdio: 'ignore' });
try {
  for (let n = 0; n < 50; n++) { try { await fetch(`http://127.0.0.1:${PORT}/`); break; } catch { await new Promise((f) => setTimeout(f, 100)); } }
  for (const story of todo) {
    const page = `http://127.0.0.1:${PORT}/wa/stories/${story.slug}`;
    if (!(await (await fetch(page)).text()).includes(`data-video="${story.name}"`)) throw new Error(`The built page of ${story.slug} is not the story as it is now. Run npm run build:fast first.`);
    const folder = mkdtempSync(join(tmpdir(), 'story-video-')), shots = await film(story, page, folder), list = join(folder, 'list.txt'), made = join(folder, story.name);
    /* Each frame for its thirtieth of a second, and the last one of a slide until the slide has had its time. */
    const lines = shots.flatMap(({ files, seconds }) => files.map((f, k) => `file '${f}'\nduration ${(k < files.length - 1 ? 1 / FPS : Math.max(1 / FPS, seconds - (files.length - 1) / FPS)).toFixed(5)}`));
    writeFileSync(list, `${lines.join('\n')}\nfile '${shots.at(-1).files.at(-1)}'\n`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-fps_mode', 'cfr', '-r', String(FPS),
      '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-tune', 'animation', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', made], { stdio: 'inherit' });
    readdirSync('public/video').filter((f) => f.startsWith(`${story.slug}-`) && f.endsWith('.mp4')).forEach((f) => rmSync(join('public/video', f)));
    execFileSync('cp', [made, join('public/video', story.name)]); rmSync(folder, { recursive: true });
    console.log(`${story.name}: ${Math.round(shots.reduce((n, s) => n + s.seconds, 0))} seconds, ${(statSync(join('public/video', story.name)).size / 1e6).toFixed(1)} MB. Seconds for each slide: ${shots.map((s) => s.seconds.toFixed(1)).join(', ')}.`);
  }
} finally { server.kill(); }
