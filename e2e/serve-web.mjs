// The web export served on localhost with the single-page fallback, for the E2E checks only (on the server the web
// root is served by the hosting panel's web server). Both loopback addresses, so "localhost" works either way.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const [root = 'apps/app/dist', port = '8081'] = process.argv.slice(2);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
};
const base = path.resolve(root);

async function handle(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  let file = path.resolve(base, `.${pathname}`);
  if (file !== base && !file.startsWith(base + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  const isFile = await stat(file).then((entry) => entry.isFile(), () => false);
  if (!isFile) file = path.join(base, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(file).pipe(response);
}

for (const host of ['127.0.0.1', '::1']) {
  http
    .createServer((request, response) => void handle(request, response))
    .on('error', (error) => {
      // A busy port means another server would be tested instead of this export: stop. A missing IPv6 loopback is fine.
      if (error.code === 'EADDRINUSE') {
        console.error(`port ${port} is already in use on ${host}`);
        process.exit(1);
      }
      console.warn(`not listening on ${host}: ${error.message}`);
    })
    .listen(Number(port), host);
}
console.log(`serving ${base} on http://localhost:${port}`);
