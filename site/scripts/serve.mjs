/* Serve dist/ the way Cloudflare will: redirects first, then /answers/x is answers/x.html, compressed, with
   404.html for the rest. DIST serves another folder. node scripts/serve.mjs [port] */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { createGzip } from 'node:zlib';

const root = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), port = Number(process.argv[2] ?? 4321);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4' };
/* The same rules Cloudflare reads: a path pattern, then indented headers. */
const rules = [];
for (const line of existsSync(join(root, '_headers')) ? readFileSync(join(root, '_headers'), 'utf8').split('\n') : []) {
  if (/^\//.test(line)) rules.push({ test: new RegExp(`^${line.trim().replaceAll('*', '.*')}$`), headers: {} });
  else if (/^\s+[^\s#]/.test(line)) { const [, k, v] = line.match(/^\s+([^:]+):\s*(.*)$/); rules.at(-1).headers[k.toLowerCase()] = v; }
}
/* public/_redirects: the old address, the new one and the status. */
const moved = new Map((existsSync(join(root, '_redirects')) ? readFileSync(join(root, '_redirects'), 'utf8').split('\n') : []).filter((l) => l.startsWith('/')).map((l) => l.trim().split(/\s+/)).map(([from, to, code]) => [from, { to, code: Number(code ?? 302) }]));
const file = (p) => existsSync(p) && statSync(p).isFile();

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '');
  const go = moved.get(path);
  if (go) { res.writeHead(go.code, { location: go.to }).end(); return; }
  const found = [join(root, path), join(root, `${path}.html`), join(root, path, 'index.html')].find((p) => p.startsWith(root) && file(p));
  const target = found ?? join(root, '404.html'), type = types[extname(target)] ?? 'application/octet-stream';
  const zip = /text|json|xml|javascript|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] ?? '');
  res.writeHead(found ? 200 : 404, { 'content-type': type, 'cache-control': 'public, max-age=0, must-revalidate', ...Object.assign({}, ...rules.filter((r) => r.test.test(path || '/')).map((r) => r.headers)), ...(zip && { 'content-encoding': 'gzip', vary: 'accept-encoding' }) });
  const stream = createReadStream(target);
  (zip ? stream.pipe(createGzip()) : stream).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
