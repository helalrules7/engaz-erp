import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticServer } from './static-server';

const CSP = "default-src 'self'";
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
  symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(webDir, 'leak.txt'));
  writeFileSync(path.join(webDir, 'locked.js'), 'locked');
  chmodSync(path.join(webDir, 'locked.js'), 0o000);
  server = createStaticServer(webDir, { csp: CSP });
  base = await listen(server);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  chmodSync(path.join(webDir, 'locked.js'), 0o600);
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

  it('never follows a link out of the build (M0 review: realpath)', async () => {
    const response = await fetch(`${base}/leak.txt`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('outside the build');
  });

  it.skipIf(process.getuid?.() === 0)('answers 500 for a file it cannot read (M0 review: the 500 branch)', async () => {
    const response = await fetch(`${base}/locked.js`);
    expect(response.status).toBe(500);
    await response.text();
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
