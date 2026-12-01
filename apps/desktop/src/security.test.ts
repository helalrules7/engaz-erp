import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, denyPermissions, isAppUrl, navigationGuard, windowOpenHandler } from './security';

const ORIGIN = 'http://127.0.0.1:40031';

describe('desktop hardening (M0 review)', () => {
  it('lets the page run wasm and talk only to the given origins', () => {
    const csp = contentSecurityPolicy(['https://fin.example.com', 'wss://fin.example.com']);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("connect-src 'self' https://fin.example.com wss://fin.example.com");
    expect(csp).toContain("object-src 'none'");
    expect(csp.replace("'wasm-unsafe-eval'", '')).not.toContain('unsafe-eval');
  });

  it("knows the app's own origin from anything else", () => {
    expect(isAppUrl(`${ORIGIN}/vouchers`, ORIGIN)).toBe(true);
    expect(isAppUrl('http://127.0.0.1:40032/', ORIGIN)).toBe(false);
    expect(isAppUrl('not a url', ORIGIN)).toBe(false);
  });

  it('stops every navigation away from the app', () => {
    let stopped = 0;
    const event = { preventDefault: () => (stopped += 1) };
    const guard = navigationGuard(ORIGIN);
    for (const url of [`${ORIGIN}/settings`, 'https://example.com/', 'file:///etc/passwd']) guard(event, url);
    expect(stopped).toBe(2);
  });

  it('opens no window inside the app, and hands only https links to the system browser', () => {
    const opened: string[] = [];
    const handler = windowOpenHandler((url) => opened.push(url));
    expect(handler({ url: 'https://example.com/help' })).toEqual({ action: 'deny' });
    expect(handler({ url: 'http://example.com/' })).toEqual({ action: 'deny' });
    expect(handler({ url: 'javascript:alert(1)' })).toEqual({ action: 'deny' });
    expect(opened).toEqual(['https://example.com/help']);
  });

  it('says no to every permission request and check but the harmless ones', () => {
    let request: ((contents: unknown, permission: string, callback: (granted: boolean) => void) => void) | undefined;
    let check: ((contents: unknown, permission: string) => boolean) | undefined;
    denyPermissions({ setPermissionRequestHandler: (handler) => (request = handler), setPermissionCheckHandler: (handler) => (check = handler) });
    const answers: Record<string, boolean> = {};
    for (const permission of ['media', 'geolocation', 'notifications', 'clipboard-sanitized-write']) request?.(null, permission, (granted) => (answers[permission] = granted));
    expect(answers).toEqual({ media: false, geolocation: false, notifications: false, 'clipboard-sanitized-write': true });
    expect([check?.(null, 'media'), check?.(null, 'fullscreen')]).toEqual([false, true]);
  });
});
