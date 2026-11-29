import { createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function isFile(candidate) {
  try {
    return statSync(candidate).isFile();
  } catch {
    return false;
  }
}

function reply(response, status, text) {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' }).end(text);
}

function sendFile(response, file) {
  response.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' });
  pipeline(createReadStream(file), response, (error) => {
    if (!error) return;
    if (!response.headersSent) reply(response, 500, 'read error');
    else response.destroy();
  });
}

/** Serves a static single-page build. Extensionless unknown paths fall back to index.html. */
export function createStaticServer(rootDir) {
  const root = path.resolve(rootDir);
  return http.createServer((request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
    } catch {
      reply(response, 400, 'bad request');
      return;
    }
    // A second layer of encoding or a NUL byte is never legitimate here.
    if (pathname.includes('\0') || /%[0-9a-f]{2}/i.test(pathname)) {
      reply(response, 400, 'bad request');
      return;
    }
    const candidate = path.resolve(root, `.${pathname}`);
    if (candidate !== root && !candidate.startsWith(root + path.sep)) {
      reply(response, 403, 'forbidden');
      return;
    }
    if (isFile(candidate)) {
      sendFile(response, candidate);
      return;
    }
    if (path.extname(pathname) !== '') {
      reply(response, 404, 'not found');
      return;
    }
    const index = path.join(root, 'index.html');
    if (!isFile(index)) {
      reply(response, 503, 'web build missing: run pnpm --filter @engaz/app run export:web');
      return;
    }
    sendFile(response, index);
  });
}
