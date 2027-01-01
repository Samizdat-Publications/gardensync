// Serve a built copy with the same headers the live site sends: node tools/serve.mjs DIR PORT
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const [dir, port] = process.argv.slice(2);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const headers = {};
let on = false;
for (const l of readFileSync(join(dir, '_headers'), 'utf8').split('\n')) {
  if (/^\//.test(l)) on = l.trim() === '/*';
  else if (on && l.includes(':')) { const i = l.indexOf(':'); headers[l.slice(0, i).trim()] = l.slice(i + 1).trim(); }
}
createServer((q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)).replace(/^[\\/]+/, '');
  let f = join(dir, p || 'index.html');
  if (!f.startsWith(normalize(dir)) || !existsSync(f) || statSync(f).isDirectory()) f = join(dir, 'index.html');
  r.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(f)] ?? 'application/octet-stream' });
  r.end(readFileSync(f));
}).listen(+port, '127.0.0.1', () => console.log('serving', dir, port));
