import path from 'node:path';

export const DEFAULT_PORT = 40031;

/** Integer 1024..65535 from an env-style value, else null. The one parser behind the port and its warning. */
export function parsePort(value: string | undefined): number | null {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  const port = Number(value);
  return port >= 1024 && port <= 65535 ? port : null;
}

export function resolvePort(value: string | undefined): number {
  return parsePort(value) ?? DEFAULT_PORT;
}

/** M0 review: a port that was set but cannot be used no longer falls back in silence. */
export function portWarning(value: string | undefined): string | null {
  if (value === undefined || value.trim() === '' || parsePort(value) !== null) return null;
  return `ENGAZ_DESKTOP_PORT=${value} is not a port from 1024 to 65535; using ${DEFAULT_PORT}`;
}

/** Hidden mode: only in an unpackaged app, so an installed app can never be told to hide. */
export function isHiddenRun(env: Record<string, string | undefined>, isPackaged: boolean): boolean {
  return !isPackaged && env.ENGAZ_DESKTOP_HIDDEN === '1';
}

export interface DesktopOptions {
  hidden: boolean;
  userData: string | null;
  documents: string | null;
  testKeyStore: boolean;
  connectOrigins: string[] | null;
}

const INSTALLED: DesktopOptions = { hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null };

/**
 * Test seams, off by default and never in an installed app (final review T20-m3). ENGAZ_DESKTOP_HIDDEN=1: the window
 * never shows (checks must not open windows on the developer's screen). ENGAZ_DESKTOP_USER_DATA and
 * ENGAZ_DESKTOP_DOCUMENTS: a separate profile and backups folder, absolute paths only. ENGAZ_DESKTOP_KEYSTORE=test-file:
 * the database key in a plain file instead of the OS keychain, so a check never meets a keychain prompt.
 * ENGAZ_CONNECT_ORIGINS: the API and sync origins of a test stack, separated by spaces.
 */
export function desktopOptions(env: Record<string, string | undefined>, isPackaged: boolean): DesktopOptions {
  if (isPackaged) return INSTALLED;
  const absolute = (name: string): string | null => {
    const value = env[name]?.trim();
    if (!value) return null;
    if (!path.isAbsolute(value)) throw new Error(`${name} must be an absolute path, not ${value}`);
    return value;
  };
  const origins = env.ENGAZ_CONNECT_ORIGINS?.trim();
  return {
    hidden: isHiddenRun(env, isPackaged),
    userData: absolute('ENGAZ_DESKTOP_USER_DATA'),
    documents: absolute('ENGAZ_DESKTOP_DOCUMENTS'),
    testKeyStore: env.ENGAZ_DESKTOP_KEYSTORE === 'test-file',
    connectOrigins: origins ? origins.split(/\s+/) : null,
  };
}

export interface WindowOptions {
  width: number;
  height: number;
  show: boolean;
  title: string;
  webPreferences: {
    contextIsolation: true;
    sandbox: true;
    nodeIntegration: false;
    webviewTag: false;
    spellcheck: false;
    backgroundThrottling: boolean;
    preload?: string;
  };
}

/** Final review T20-m1: the window's options in one tested place. */
export function windowOptions(options: Pick<DesktopOptions, 'hidden'>, preload: string | null, title: string): WindowOptions {
  return {
    width: 1440,
    height: 900,
    show: !options.hidden,
    title,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      // A hidden window must still run its timers (sync, the lamp) at full speed during checks.
      backgroundThrottling: !options.hidden,
      ...(preload ? { preload } : {}),
    },
  };
}
