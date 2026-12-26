/* A real Chrome without a package: it starts, opens pages the size of a phone, and runs a script in each.
   CHROME names another one. Closing it takes its folder with it. */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const found = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => p && existsSync(p));
export const PHONE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };

export async function chrome() {
  if (!found) throw new Error('No Chrome here. CHROME=<its path> names one.');
  const folder = mkdtempSync(join(tmpdir(), 'civic-chrome-'));
  const child = spawn(found, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${folder}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--hide-scrollbars', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise((done) => child.once('exit', done));
  const address = await new Promise((done, fail) => {
    let said = '';
    child.stderr.on('data', (d) => { said += d; const at = /DevTools listening on (ws:\S+)/.exec(said); if (at) done(at[1]); });
    child.once('exit', () => fail(new Error(`Chrome stopped: ${said.slice(-300)}`)));
  });
  const socket = new WebSocket(address), waiting = new Map(), heard = new Set();
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('Chrome does not answer')); });
  let last = 0;
  socket.onmessage = ({ data }) => { const m = JSON.parse(data), ask = waiting.get(m.id); if (ask) { waiting.delete(m.id); if (m.error) ask.fail(new Error(m.error.message)); else ask.done(m.result); } else for (const h of heard) h(m); };
  const send = (method, params = {}, sessionId = undefined) => new Promise((done, fail) => { const id = ++last; waiting.set(id, { done, fail }); socket.send(JSON.stringify({ id, method, params, sessionId })); });

  return {
    /** One tab, where nothing moves. `open` waits for the page, its letters and whatever its scripts add. */
    async tab(size = PHONE) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }), { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), ask = (method, params) => send(method, params, sessionId);
      await Promise.all([ask('Page.enable'), ask('Runtime.enable'), ask('Emulation.setDeviceMetricsOverride', size), ask('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })]);
      const run = async (expression) => { const { result, exceptionDetails } = await ask('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; };
      return {
        run,
        /** Anything else Chrome can do, such as a finger on the glass. */
        ask,
        /** What Chrome tells about this tab, such as each request it sends. */
        hear: (each) => heard.add((m) => { if (m.sessionId === sessionId) each(m); }),
        resize: (to) => ask('Emulation.setDeviceMetricsOverride', to),
        async open(url) {
          const loaded = new Promise((done) => { const h = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') { heard.delete(h); done(); } }; heard.add(h); });
          const { errorText } = await ask('Page.navigate', { url });
          if (errorText) throw new Error(`${url}: ${errorText}`);
          let late;
          await Promise.race([loaded, new Promise((done) => { late = setTimeout(done, 15000); })]);
          clearTimeout(late);
          /* Still is a page that is there and has kept its height for a moment. While one page gives way to the next there is none, and that isn't
             still yet. Some never are, because something moves on them. */
          for (let from = performance.now(), was = -1, same = 0; same < 4; await new Promise((done) => setTimeout(done, 100))) {
            const now = await run(`document.fonts.ready.then(() => document.documentElement?.scrollHeight ?? -1)`).catch(() => -1), took = performance.now() - from;
            same = now >= 0 && now === was ? same + 1 : 0;
            was = now;
            if (now >= 0 && took > 4000) break;
            if (took > 30_000) throw new Error(`${url} never came`);
          }
        },
        /** What the screen shows. */
        picture: async () => Buffer.from((await ask('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
        close: () => send('Target.closeTarget', { targetId }),
      };
    },
    /* It can be gone before it answers. A helper of its own can stay behind and hold on to what we listen to. */
    async close() { send('Browser.close').catch(() => {}); const late = setTimeout(() => child.kill('SIGKILL'), 2000); await gone; clearTimeout(late); child.stderr.destroy(); socket.close(); rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); },
  };
}
