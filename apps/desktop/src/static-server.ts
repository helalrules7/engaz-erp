import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pipeline } from 'node:stream';

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export interface StaticServerOptions {
  /** The Content-Security-Policy every answer carries (security.ts contentSecurityPolicy). */
  csp: string;
}

/** Hashed bundles under /_expo/static/ never change; everything else is checked again on every load. */
function cacheControl(pathname: string): string {
  return pathname.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** The real path of a file inside root, or null: a link that leads out of the build is never served (M0 review). */
async function fileInside(root: string, candidate: string): Promise<string | null> {
  try {
    const real = await realpath(candidate);
    if (real !== root && !real.startsWith(root + path.sep)) return null;
    return (await stat(real)).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** Serves a static single-page build. A path that is not a known asset type falls back to index.html. */
export function createStaticServer(rootDir: string, options: StaticServerOptions): http.Server {
  const rootReady = realpath(path.resolve(rootDir)).catch(() => path.resolve(rootDir));
  const headers = { 'content-security-policy': options.csp, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

  const reply = (response: http.ServerResponse, status: number, text: string): void => {
    response.writeHead(status, { ...headers, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(text);
  };

  const sendFile = (response: http.ServerResponse, file: string, pathname: string): void => {
    const stream = createReadStream(file);
    // M0 review: open first, so a file that cannot be read answers 500, not a 200 with no body.
    stream.once('error', () => {
      if (!response.headersSent) reply(response, 500, 'read error');
      else response.destroy();
    });
    stream.once('open', () => {
      // The client may have hung up while the file was opening: pipeline would throw synchronously on a destroyed response.
      if (response.destroyed) {
        stream.destroy();
        return;
      }
      response.writeHead(200, { ...headers, 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': cacheControl(pathname) });
      // pipeline, not pipe: a client that goes away destroys the read stream, so the file descriptor is closed.
      pipeline(stream, response, () => undefined);
    });
  };

  return http.createServer((request, response) => {
    void (async () => {
      // DNS rebinding: only a request addressed to this exact loopback origin is answered.
      if (request.headers.host !== `127.0.0.1:${request.socket.localPort}`) {
        reply(response, 421, 'misdirected request');
        return;
      }
      let pathname: string;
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
      const root = await rootReady;
      const candidate = path.resolve(root, `.${pathname}`);
      if (candidate !== root && !candidate.startsWith(root + path.sep)) {
        reply(response, 403, 'forbidden');
        return;
      }
      const file = await fileInside(root, candidate);
      if (file) {
        sendFile(response, file, pathname);
        return;
      }
      // M0 review: only a known asset type is a missing file; any other path (a route, even with a dot) is the app.
      if (MIME[path.extname(pathname).toLowerCase()] !== undefined) {
        reply(response, 404, 'not found');
        return;
      }
      const index = await fileInside(root, path.join(root, 'index.html'));
      if (!index) {
        reply(response, 503, 'web build missing: run pnpm --filter @engaz/app run export:web');
        return;
      }
      sendFile(response, index, '/index.html');
    })().catch(() => {
      if (!response.headersSent) reply(response, 500, 'server error');
    });
  });
}
