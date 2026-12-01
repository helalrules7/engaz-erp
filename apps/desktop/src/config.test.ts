import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, desktopOptions, isHiddenRun, parsePort, portWarning, resolvePort, windowOptions } from './config';

describe('resolvePort', () => {
  it.each([
    [undefined, 40031],
    ['40031', 40031],
    ['abc', 40031],
    ['0', 40031],
    ['70000', 40031],
    ['80', 40031],
    ['1023', 40031],
    ['1024', 1024],
    ['8080', 8080],
  ])('%s -> %s', (value, expected) => {
    expect(resolvePort(value)).toBe(expected);
  });

  it('warns only when a port was set but cannot be used (M0 review)', () => {
    expect([undefined, '', '8080', ' 8080 ', String(DEFAULT_PORT)].map(portWarning)).toEqual([null, null, null, null, null]);
    expect(portWarning('abc')).toContain('ENGAZ_DESKTOP_PORT=abc');
    expect(portWarning('70000')).toContain(String(DEFAULT_PORT));
    expect(portWarning('80')).toContain(String(DEFAULT_PORT));
  });

  it('uses one parser, so the warning never names a port the app does not use', () => {
    expect(parsePort('08080')).toBe(8080);
    expect(parsePort(' 8080 ')).toBe(8080);
    expect([parsePort('abc'), parsePort('0'), parsePort('80'), parsePort('70000'), parsePort(undefined)]).toEqual([null, null, null, null, null]);
    expect(resolvePort('08080')).toBe(8080);
    expect(portWarning('08080')).toBeNull();
  });
});

describe('isHiddenRun', () => {
  it('is true only for ENGAZ_DESKTOP_HIDDEN=1 in an unpackaged app', () => {
    expect([isHiddenRun({ ENGAZ_DESKTOP_HIDDEN: '1' }, false), isHiddenRun({ ENGAZ_DESKTOP_HIDDEN: '1' }, true), isHiddenRun({}, false)]).toEqual([true, false, false]);
  });
});

describe('desktopOptions (final review T20-m3)', () => {
  const seams = {
    ENGAZ_DESKTOP_HIDDEN: '1',
    ENGAZ_DESKTOP_USER_DATA: '/tmp/engaz-e2e-1',
    ENGAZ_DESKTOP_DOCUMENTS: '/tmp/engaz-docs-1',
    ENGAZ_DESKTOP_KEYSTORE: 'test-file',
    ENGAZ_CONNECT_ORIGINS: 'http://localhost:3110  ws://localhost:8110',
  };

  it('turns every seam off in an installed app', () => {
    expect(desktopOptions(seams, true)).toEqual({ hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null });
  });

  it('reads the seams in development, and nothing that is not set', () => {
    expect(desktopOptions(seams, false)).toEqual({
      hidden: true,
      userData: '/tmp/engaz-e2e-1',
      documents: '/tmp/engaz-docs-1',
      testKeyStore: true,
      connectOrigins: ['http://localhost:3110', 'ws://localhost:8110'],
    });
    expect(desktopOptions({}, false)).toEqual({ hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null });
    expect(desktopOptions({ ENGAZ_DESKTOP_HIDDEN: 'yes', ENGAZ_DESKTOP_USER_DATA: ' /tmp/engaz-e2e-2 ' }, false)).toMatchObject({ hidden: false, userData: '/tmp/engaz-e2e-2' });
  });

  it('refuses a relative profile or backups path', () => {
    expect(() => desktopOptions({ ENGAZ_DESKTOP_USER_DATA: 'profile' }, false)).toThrow('ENGAZ_DESKTOP_USER_DATA must be an absolute path');
    expect(() => desktopOptions({ ENGAZ_DESKTOP_DOCUMENTS: './docs' }, false)).toThrow('ENGAZ_DESKTOP_DOCUMENTS');
  });
});

describe('windowOptions (final review T20-m1)', () => {
  it('shows a sandboxed, isolated window with no webview by default, throttled as usual', () => {
    expect(windowOptions({ hidden: false }, null, 'ENGAZ 0.1.0')).toEqual({
      width: 1440,
      height: 900,
      show: true,
      title: 'ENGAZ 0.1.0',
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: true },
    });
  });

  it('keeps a hidden window hidden and unthrottled, with the preload when given', () => {
    const hidden = windowOptions({ hidden: true }, '/app/dist/preload.cjs', 'ENGAZ 0.1.0');
    expect([hidden.show, hidden.webPreferences.backgroundThrottling, hidden.webPreferences.preload]).toEqual([false, false, '/app/dist/preload.cjs']);
  });
});
