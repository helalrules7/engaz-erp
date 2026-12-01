import path from 'node:path';

/** M0 review: the page's Content-Security-Policy. Its own files, wasm for SQLite, and only the given API and sync origins. */
export function contentSecurityPolicy(connectOrigins: readonly string[]): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    ["connect-src 'self'", ...connectOrigins].join(' '),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function isAppUrl(url: string, appOrigin: string): boolean {
  try {
    return new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

/** will-navigate, will-redirect and will-frame-navigate (M0 review): never leaves the app's own origin. Reads details.url. */
export function navigationGuard(appOrigin: string): (details: { url: string; preventDefault(): void }) => void {
  return (details) => {
    if (!isAppUrl(details.url, appOrigin)) details.preventDefault();
  };
}

/** An https link goes to the system browser; in hidden mode it is only logged, so a check never opens a browser. */
export function externalLinkOpener(hidden: boolean, openExternal: (url: string) => Promise<void>, log: (message: string) => void): (url: string) => void {
  return (url) => {
    if (hidden) {
      log(`external link not opened (hidden mode): ${url}`);
      return;
    }
    openExternal(url).catch((error: unknown) => log(`could not open ${url}: ${error instanceof Error ? error.message : String(error)}`));
  };
}

/** Where a download goes: the given folder and the bare file name, so no Save dialog opens and no name escapes the folder. */
export function downloadSavePath(folder: string, fileName: string): string {
  const name = path.basename(fileName.replaceAll('\\', '/'));
  return path.join(folder, name === '' || name === '.' || name === '..' ? 'download' : name);
}

/** setWindowOpenHandler (M0 review): no new window inside the app; an https link opens in the system browser. */
export function windowOpenHandler(openExternal: (url: string) => void): (details: { url: string }) => { action: 'deny' } {
  return ({ url }) => {
    if (url.startsWith('https://')) openExternal(url);
    return { action: 'deny' };
  };
}

/** The app needs no camera, location or notification; copying text and full screen are harmless. */
const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set(['clipboard-sanitized-write', 'fullscreen']);

interface PermissionSession {
  setPermissionRequestHandler(handler: (contents: unknown, permission: string, callback: (granted: boolean) => void) => void): void;
  setPermissionCheckHandler(handler: (contents: unknown, permission: string) => boolean): void;
}

/** M0 review: a permission handler; every request and check outside the harmless ones says no. */
export function denyPermissions(session: PermissionSession): void {
  session.setPermissionRequestHandler((_contents, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)));
  session.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission));
}
