import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticServer } from './static-server.mjs';

let server;
let base;
let emptyDir;
let webDir;

beforeAll(async () => {
  emptyDir = mkdtempSync(path.join(tmpdir(), 'engaz-empty-'));
  const dir = (webDir = mkdtempSync(path.join(tmpdir(), 'engaz-web-')));
  writeFileSync(path.join(dir, 'index.html'), '<html>app</html>');
  mkdirSync(path.join(dir, '@powersync'));
  writeFileSync(path.join(dir, '@powersync', 'worker.js'), 'self.ready = 1;');
  writeFileSync(path.join(dir, '@powersync', 'a.WASM'), 'x');
  server = createStaticServer(dir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const dir of [emptyDir, webDir]) rmSync(dir, { recursive: true, force: true });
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

  it('blocks path traversal', async () => {
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(403);
  });

  it('returns 404 for missing assets', async () => {
    const response = await fetch(`${base}/missing.js`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/plain');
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
    expect((await fetch(`${base}/%252e%252e%252fetc%252fpasswd`)).status).not.toBe(200);
  });
});

describe('static server without a build', () => {
  it('returns 503 with a hint when index.html is missing', async () => {
    const empty = createStaticServer(emptyDir);
    await new Promise((resolve) => empty.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${empty.address().port}`;
    for (const route of ['/', '/some/route']) {
      const response = await fetch(`${url}${route}`);
      expect(response.status).toBe(503);
      expect(await response.text()).toBe('web build missing: run pnpm --filter @engaz/app run export:web');
    }
    await new Promise((resolve) => empty.close(resolve));
  });
});
