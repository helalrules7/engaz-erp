import { readFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { desktopOptions, portWarning, resolvePort, windowOptions } from './config';
import { DEV_CONNECT_ORIGINS, readEndpoints } from './endpoints';
import { desktopText } from './messages';
import { contentSecurityPolicy, denyPermissions, navigationGuard, windowOpenHandler } from './security';
import { createStaticServer } from './static-server';

const OPTIONS = desktopOptions(process.env, app.isPackaged);
// Fixed on purpose: browser storage (PowerSync's SQLite) is tied to the origin, port included.
const PORT = resolvePort(process.env.ENGAZ_DESKTOP_PORT);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const WEB_DIR = app.isPackaged ? path.join(process.resourcesPath, 'web') : (process.env.ENGAZ_WEB_DIR ?? path.resolve(app.getAppPath(), '../app/dist'));
const CONNECT = app.isPackaged ? readEndpoints(readFileSync(path.join(process.resourcesPath, 'endpoints.json'), 'utf8')) : (OPTIONS.connectOrigins ?? DEV_CONNECT_ORIGINS);
const TITLE = `ENGAZ ${app.getVersion()}`;

const warning = portWarning(process.env.ENGAZ_DESKTOP_PORT);
if (warning) console.warn(warning);
// Before the single-instance lock: the lock and the browser storage both live in userData.
if (OPTIONS.userData) app.setPath('userData', OPTIONS.userData);
if (OPTIONS.documents) app.setPath('documents', OPTIONS.documents);
// Final review T20-m2: hide the Dock icon before ready, so a hidden check does not flash it.
if (OPTIONS.hidden && process.platform === 'darwin') app.dock?.hide();

let mainWindow: BrowserWindow | null = null;

function showError(message: string): void {
  if (OPTIONS.hidden) console.error(message);
  else dialog.showErrorBox('ENGAZ', message);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || OPTIONS.hidden) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  // M0 review: every web contents stays on the app's origin, opens no window and attaches no webview.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', navigationGuard(ORIGIN));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(windowOpenHandler((url) => void shell.openExternal(url)));
  });

  void app.whenReady().then(() => {
    denyPermissions(session.defaultSession);
    const server = createStaticServer(WEB_DIR, { csp: contentSecurityPolicy(CONNECT) });
    server.on('error', (error: NodeJS.ErrnoException) => {
      showError(error.code === 'EADDRINUSE' ? desktopText('desktop.portInUse', { port: PORT }) : desktopText('desktop.loadFailed', { reason: error.message }));
      app.exit(1);
    });
    server.listen(PORT, '127.0.0.1', () => {
      mainWindow = new BrowserWindow(windowOptions(OPTIONS, null, TITLE));
      // The page sets its own title; the window keeps the app name and version, which the owner reads after an update.
      mainWindow.on('page-title-updated', (event) => event.preventDefault());
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
      mainWindow.loadURL(ORIGIN).catch((error: Error) => showError(desktopText('desktop.loadFailed', { reason: error.message })));
    });
    app.on('quit', () => server.close());
  });

  app.on('window-all-closed', () => app.quit());
}
