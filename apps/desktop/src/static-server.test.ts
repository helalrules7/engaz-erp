import { chmodSync, existsSync, mkdirSync, readdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticServer } from './static-server';

const WINDOWS = process.platform === 'win32';
const CSP = "default-src 'self'";
const FD_DIR = [`/proc/self/fd`, `/dev/fd`].find((dir) => existsSync(dir));
const FD_TESTS = !WINDOWS && FD_DIR !== undefined;
const openFds = (): number => readdirSync(FD_DIR as string).length;
const settle = async (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 200));
let server: http.Server;
let base: string;
let emptyDir: string;
let webDir: string;
let outsideDir: string;

function listen(target: http.Server): Promise<string> {
  return new Promise((resolve) => target.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(target.address() as AddressInfo).port}`)));
}

beforeAll(async () => {
  emptyDir = mkdtempSync(path.join(tmpdir(), 'engaz-empty-'));
  outsideDir = mkdtempSync(path.join(tmpdir(), 'engaz-outside-'));
  webDir = mkdtempSync(path.join(tmpdir(), 'engaz-web-'));
  writeFileSync(path.join(webDir, 'index.html'), '<html>app</html>');
  mkdirSync(path.join(webDir, '@powersync'));
  writeFileSync(path.join(webDir, '@powersync', 'worker.js'), 'self.ready = 1;');
  writeFileSync(path.join(webDir, '@powersync', 'a.WASM'), 'x');
  mkdirSync(path.join(webDir, '_expo', 'static', 'js'), { recursive: true });
  writeFileSync(path.join(webDir, '_expo', 'static', 'js', 'entry-abc.js'), 'run();');
  writeFileSync(path.join(outsideDir, 'secret.txt'), 'outside the build');
  // Only the fd tests read it; 8 MB is enough to outlast the socket buffers.
  if (FD_TESTS) writeFileSync(path.join(webDir, 'big.bin'), Buffer.alloc(8 * 1024 * 1024));
  if (!WINDOWS) {
    symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(webDir, 'leak.txt'));
    symlinkSync(outsideDir, path.join(webDir, 'linked-dir'));
    writeFileSync(path.join(webDir, 'locked.js'), 'locked');
    chmodSync(path.join(webDir, 'locked.js'), 0o000);
  }
  server = createStaticServer(webDir, { csp: CSP });
  base = await listen(server);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  if (!WINDOWS) chmodSync(path.join(webDir, 'locked.js'), 0o600);
  for (const dir of [emptyDir, webDir, outsideDir]) rmSync(dir, { recursive: true, force: true });
});

describe('static server', () => {
  it('serves files with the right content type', async () => {
    const response = await fetch(`${base}/@powersync/worker.js`);
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(await response.text()).toBe('self.ready = 1;');
  });

  it('falls back to index.html for app routes', async () => {
    expect(await (await fetch(`${base}/vouchers/123`)).text()).toBe('<html>app</html>');
  });

  it('serves the app for a route with a dot in it (M0 review)', async () => {
    expect(await (await fetch(`${base}/vouchers/PV.M03`)).text()).toBe('<html>app</html>');
  });

  it('blocks path traversal', async () => {
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(403);
  });

  it('returns 404 for missing assets', async () => {
    const response = await fetch(`${base}/missing.js`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/plain');
    await response.text();
  });

  it('serves wasm with the right content type', async () => {
    const response = await fetch(`${base}/@powersync/a.WASM`);
    expect(response.headers.get('content-type')).toBe('application/wasm');
    await response.arrayBuffer();
  });

  it('returns 400 for malformed encoding', async () => {
    expect((await fetch(`${base}/%E0%A4%A`)).status).toBe(400);
  });

  it('does not serve double-encoded traversal', async () => {
    expect((await fetch(`${base}/%252e%252e%252fetc%252fpasswd`)).status).toBe(400);
  });

  it('sends the CSP and nosniff on every answer (M0 review)', async () => {
    for (const route of ['/', '/@powersync/worker.js', '/missing.js']) {
      const response = await fetch(`${base}${route}`);
      expect(response.headers.get('content-security-policy')).toBe(CSP);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      await response.arrayBuffer();
    }
  });

  it('caches hashed bundles for good and checks everything else on each load (M0 review)', async () => {
    const bundle = await fetch(`${base}/_expo/static/js/entry-abc.js`);
    expect(bundle.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    await bundle.text();
    const index = await fetch(`${base}/`);
    expect(index.headers.get('cache-control')).toBe('no-cache');
    await index.text();
  });

  it.skipIf(WINDOWS)('never follows a link out of the build (M0 review: realpath)', async () => {
    const response = await fetch(`${base}/leak.txt`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('outside the build');
  });

  it.skipIf(WINDOWS || process.getuid?.() === 0)('answers 500 for a file it cannot read (M0 review: the 500 branch)', async () => {
    const response = await fetch(`${base}/locked.js`);
    expect(response.status).toBe(500);
    await response.text();
  });

  it.skipIf(WINDOWS)('never serves through a symlinked directory that leads out of the build', async () => {
    const response = await fetch(`${base}/linked-dir/secret.txt`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('outside the build');
  });

  it('answers 400 for an encoded NUL byte', async () => {
    const response = await fetch(`${base}/index%00.html`);
    expect(response.status).toBe(400);
    await response.text();
  });

  it('answers 421 when the Host header is not the loopback address and port (DNS rebinding)', async () => {
    const port = new URL(base).port;
    const status = (host: string): Promise<number> =>
      new Promise((resolve, reject) => {
        http.get({ host: '127.0.0.1', port, path: '/', headers: { host } }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }).on('error', reject);
      });
    expect(await status('evil.example')).toBe(421);
    expect(await status(`localhost:${port}`)).toBe(421);
    expect(await status(`127.0.0.1:${port}`)).toBe(200);
  });

  it.skipIf(!FD_TESTS)('closes the file when the client aborts a download', async () => {
    await settle();
    const baseline = openFds();
    for (let i = 0; i < 5; i += 1) {
      const controller = new AbortController();
      const response = await fetch(`${base}/big.bin`, { signal: controller.signal });
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      await reader.read();
      controller.abort();
      await reader.read().catch(() => undefined);
    }
    await settle();
    expect(openFds()).toBeLessThanOrEqual(baseline);
  });

  it.skipIf(!FD_TESTS)('survives clients that hang up before the file opens, and leaks no file (round 2)', async () => {
    const port = new URL(base).port;
    await settle();
    const baseline = openFds();
    for (let i = 0; i < 50; i += 1) {
      const socket = net.connect(Number(port), '127.0.0.1');
      socket.on('error', () => undefined);
      socket.write(`GET /big.bin HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\n\r\n`, () => socket.destroy());
    }
    await settle();
    expect((await fetch(`${base}/`)).status).toBe(200);
    await settle();
    expect(openFds()).toBeLessThanOrEqual(baseline);
  });
});

describe('static server without a build', () => {
  it('returns 503 with a hint when index.html is missing', async () => {
    const empty = createStaticServer(emptyDir, { csp: CSP });
    const url = await listen(empty);
    for (const route of ['/', '/some/route']) {
      const response = await fetch(`${url}${route}`);
      expect(response.status).toBe(503);
      expect(await response.text()).toBe('web build missing: run pnpm --filter @engaz/app run export:web');
    }
    await new Promise((resolve) => empty.close(resolve));
  });
});
