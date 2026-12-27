/* Serve dist/ the way Cloudflare will: redirects first, then /wa/answers/x is answers/x.html, compressed. A place
   with no page of its own is drawn from build/us.db, and 404.html is for the rest. DIST serves another folder.
   FROM=http://127.0.0.1:4321 takes the pages from a running `astro dev`. SILENT=1 is a site where
   nothing answers questions. node scripts/serve.mjs [port] */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import * as answers from './answers.mjs';
import { answerPage, answerPicture, built, find, page, picture, whoPage, zipCode } from './place.mjs';

const root = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), port = Number(process.argv[2] ?? 4321);
const types = { '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8', '.mp4': 'video/mp4' };
/* The same rules Cloudflare reads: a path pattern, then indented headers. */
const rules = [];
for (const line of existsSync(join(root, '_headers')) ? readFileSync(join(root, '_headers'), 'utf8').split('\n') : []) {
  if (/^\//.test(line)) rules.push({ test: new RegExp(`^${line.trim().replaceAll('*', '.*')}$`), headers: {} });
  else if (/^\s+[^\s#]/.test(line)) { const [, k, v] = line.match(/^\s+([^:]+):\s*(.*)$/); rules.at(-1).headers[k.toLowerCase()] = v; }
}
/* public/_redirects: the old address, the new one and the status. */
const moved = new Map((existsSync(join(root, '_redirects')) ? readFileSync(join(root, '_redirects'), 'utf8').split('\n') : []).filter((l) => l.startsWith('/')).map((l) => l.trim().split(/\s+/)).map(([from, to, code]) => [from, { to, code: Number(code ?? 302) }]));
const file = (p) => existsSync(p) && statSync(p).isFile();

const FROM = process.env.FROM, place = /^\/(?:[a-z]{2}|tribes)(?:\/[a-z0-9-]+){0,2}$/;
/* The development server closes a connection now and then while it is still in use here. */
const fetched = (path) => fetch(FROM + path).catch(() => fetch(FROM + path));
const text = async (path) => (FROM ? (await fetched(path)).text() : readFileSync(join(root, path.includes('.') ? path : `${path}.html`), 'utf8'));

createServer((req, res) => answer(req, res).catch((error) => { console.error(req.url, error); res.writeHead(500).end(String(error)); }))
  .listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));

async function answer(req, res) {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/find') { const q = (req.method === 'POST' ? JSON.parse(await new Response(req).text()).q : url.searchParams.get('q')) ?? '', said = JSON.stringify({ places: find(q), ...(await zipCode(q)) }); res.writeHead(200, { 'content-type': 'application/json' }).end(said); return; }
  /* A question, an answer's own page, the same as JSON, and its picture, from the Worker's own code. */
  const asked = /^(?:\/card)?(\/[a-z]{2}(?:\/[a-z0-9-]+){0,2}\/ask\/[a-z0-9/-]+?)(\.json|\.png)?$/.exec(url.pathname);
  if (answers.ready && !process.env.SILENT && (url.pathname === '/answer' || asked)) {
    const a = await (asked ? answers.at(asked[1]) : answers.to(req.method === 'POST' ? await new Response(req).text() : JSON.stringify(Object.fromEntries(url.searchParams))));
    if (a && asked && asked[2] === '.png') { const png = await answerPicture(a); res.writeHead(200, { 'content-type': 'image/png' }).end(png); return; }
    if (a && asked && !asked[2]) { const html = answerPage({ link: asked[1], ...a }, await text('/_answer')); res.writeHead(200, { 'content-type': types['.html'] }).end(html); return; }
    if (a || !asked || asked[2]) { res.writeHead(a ? 200 : asked ? 404 : 400, { 'content-type': 'application/json' }).end(JSON.stringify(a ?? { error: 'No such answer.' })); return; }
  }
  /* The Worker answers with the state Cloudflare attached to the request. STATE= tries another one, or none. */
  if (url.pathname === '/where') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'private, no-store' }).end(JSON.stringify({ state: process.env.STATE ?? 'oh' })); return; }
  /* An address goes to nobody here. The page is the one for an address that the Census Bureau doesn't have. */
  if (url.pathname === '/address' && req.method === 'POST') { await new Response(req).text(); res.writeHead(404, { 'content-type': types['.html'], 'cache-control': 'no-store' }).end(whoPage({ ok: false, why: 'unknown', say: 'The Census Bureau doesn’t have that address.' }, await text('/_who'))); return; }
  /* What the Worker says is being added right now. LIVE is a made-up file in its shape, for trying the pages. */
  if (url.pathname === '/live.json' && process.env.LIVE) { res.writeHead(200, { 'content-type': 'application/json' }).end(readFileSync(process.env.LIVE)); return; }
  /* The picture of a place, drawn as the Worker draws it. */
  const card = /^\/card\/(.+)\.png$/.exec(url.pathname);
  if (card) { const png = await picture(card[1]); if (png) res.writeHead(200, { 'content-type': 'image/png' }).end(png); else res.writeHead(404).end(); return; }
  /* A link somebody sends. Nothing is kept here. With LIVE set it answers in the Worker's shape, so the page can be tried. */
  if (url.pathname === '/send' && req.method === 'POST') {
    const given = process.env.LIVE && JSON.parse(await new Response(req).text()), host = given && new URL(given.link).hostname;
    if (!given) { res.writeHead(404).end(); return; }
    const ok = /\.(gov|us|org)$/.test(host), said = ok ? { ok, waiting: 1, say: 'Thank you. The next agent that takes this record opens your link.' } : { ok, why: 'official', say: `We can’t tell if ${host} belongs to this place. Send a page from its own website. Or send it with GitHub, where a person looks at it.`, github: 'https://github.com/pejmanjohn/civic-agent/issues/new?template=link.yml' };
    res.writeHead(ok ? 200 : 422, { 'content-type': 'application/json' }).end(JSON.stringify(said));
    return;
  }
  /* Profile photos, from a folder with a file for each name. Without PEOPLE nobody has one, and names stand alone. */
  if (url.pathname.startsWith('/people/')) {
    const photo = join(resolve(process.env.PEOPLE ?? 'none'), normalize(url.pathname).slice(8));
    if (process.env.PEOPLE && file(photo)) res.writeHead(200, { 'content-type': 'image/png' }).end(readFileSync(photo)); else res.writeHead(404).end();
    return;
  }
  let path = normalize(decodeURIComponent(url.pathname)).replace(/\/$/, '');
  const go = moved.get(path);
  if (go && go.code !== 200) { res.writeHead(go.code, { location: go.to }).end(); return; }
  if (go) path = go.to;
  const proxied = FROM && await fetch(FROM + req.url, { headers: { accept: req.headers.accept ?? '*/*' } });
  if (proxied?.ok) { res.writeHead(200, { 'content-type': proxied.headers.get('content-type') ?? 'text/html' }).end(Buffer.from(await proxied.arrayBuffer())); return; }
  const found = FROM ? [join(import.meta.dirname, '../.astro', path)].find((p) => path.startsWith('/homes/') && file(p)) : [join(root, path), join(root, path ? `${path}.html` : 'index.html')].find((p) => p.startsWith(root) && file(p));
  if (!found && place.test(path)) {
    const filled = await page(path.slice(1), await text('/_place'), JSON.parse(await text(`/near/${path.split('/')[1]}.json`)), undefined, process.env.TODAY);
    if (filled) { res.writeHead(200, { 'content-type': types['.html'] }).end(filled); return; }
  }
  /* TODAY=2027-01-04 is the site as it will be on that day, when nobody has built it again. */
  if (found?.endsWith('.html') && place.test(path)) { res.writeHead(200, { 'content-type': types['.html'] }).end(built(readFileSync(found, 'utf8'), path.slice(1), process.env.TODAY)); return; }
  const target = found ?? join(root, '404.html'), type = types[extname(target)] ?? 'application/octet-stream';
  const zip = /text|json|xml|javascript|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] ?? '');
  res.writeHead(found ? 200 : 404, { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', ...Object.assign({}, ...rules.filter((r) => r.test.test(path || '/')).map((r) => r.headers)), ...(zip && { 'content-encoding': 'gzip', vary: 'accept-encoding' }) });
  const stream = createReadStream(target);
  (zip ? stream.pipe(createGzip()) : stream).pipe(res);
}
