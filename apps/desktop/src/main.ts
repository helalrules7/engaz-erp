import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from 'electron';
import { createBackups } from './backups';
import { desktopOptions, isHiddenRun, portWarning, resolvePort, windowOptions } from './config';
import { DEV_CONNECT_ORIGINS, readEndpoints } from './endpoints';
import { registerIpc } from './ipc';
import { createKeyStore, safeStorageCipher, testFileCipher } from './key-store';
import { desktopText } from './messages';
import { contentSecurityPolicy, denyPermissions, downloadSavePath, externalLinkOpener, navigationGuard, windowOpenHandler } from './security';
import { createStaticServer } from './static-server';

// Before desktopOptions (which can throw): a hidden check must never meet Electron's native error dialog.
if (isHiddenRun(process.env, app.isPackaged)) {
  process.on('uncaughtException', (error) => {
    console.error(error);
    app.exit(1);
  });
}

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

const openLink = externalLinkOpener(OPTIONS.hidden, (url) => shell.openExternal(url), (message) => console.log(message));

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
    const guard = navigationGuard(ORIGIN);
    contents.on('will-navigate', guard);
    contents.on('will-redirect', guard);
    contents.on('will-frame-navigate', guard);
    // Review I1: a preload that is missing or throws leaves the page without its bridge; stop instead of running on.
    contents.on('preload-error', (_event, preloadPath, error) => {
      console.error(`ENGAZ: preload failed (${preloadPath})`, error);
      showError(desktopText('desktop.preloadFailed'));
      app.exit(1);
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(windowOpenHandler(openLink));
  });

  void app.whenReady().then(() => {
    denyPermissions(session.defaultSession);
    // Spec 5.12 + A16: the database key in the OS keychain; M1b m8: export copies the app writes and can confirm.
    const keys = createKeyStore(app.getPath('userData'), OPTIONS.testKeyStore ? testFileCipher : safeStorageCipher(safeStorage, process.platform));
    registerIpc(ipcMain, { appOrigin: ORIGIN, keys, backups: createBackups(() => path.join(app.getPath('documents'), 'ENGAZ', 'backups')) });
    // Hidden checks only (no native window may open): downloads go to the documents folder or the profile's own downloads folder, never the profile root.
    // Installed and normal runs keep Electron's own Save dialog, so the user picks where the sync file goes.
    if (OPTIONS.hidden) {
      const downloads = OPTIONS.documents ?? path.join(app.getPath('userData'), 'downloads');
      session.defaultSession.on('will-download', (_event, item) => {
        mkdirSync(downloads, { recursive: true });
        item.setSavePath(downloadSavePath(downloads, item.getFilename()));
      });
    }
    const server = createStaticServer(WEB_DIR, { csp: contentSecurityPolicy(CONNECT) });
    server.on('error', (error: NodeJS.ErrnoException) => {
      showError(error.code === 'EADDRINUSE' ? desktopText('desktop.portInUse', { port: PORT }) : desktopText('desktop.loadFailed', { reason: error.message }));
      app.exit(1);
    });
    server.listen(PORT, '127.0.0.1', () => {
      mainWindow = new BrowserWindow(windowOptions(OPTIONS, path.join(__dirname, 'preload.cjs'), TITLE));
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
