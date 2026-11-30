import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog } from 'electron';
import { desktopOptions, resolvePort } from './config.mjs';
import { createStaticServer } from './static-server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// M0 serves the Expo web export straight from the repo. M1c packages it next to this file.
const WEB_DIR = process.env.ENGAZ_WEB_DIR ?? path.resolve(here, '../app/dist');
// Fixed on purpose: browser storage (PowerSync's SQLite) is tied to the origin, port included.
const PORT = resolvePort(process.env.ENGAZ_DESKTOP_PORT);
const OPTIONS = desktopOptions(process.env);

// Before the single-instance lock: the lock and the browser storage both live in userData.
if (OPTIONS.userData) app.setPath('userData', OPTIONS.userData);

let mainWindow = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || OPTIONS.hidden) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    if (OPTIONS.hidden && process.platform === 'darwin') app.dock?.hide();
    const server = createStaticServer(WEB_DIR);
    server.on('error', (error) => {
      const message = error.code === 'EADDRINUSE' ? `البورت ${PORT} مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.` : error.message;
      if (OPTIONS.hidden) console.error(message);
      else dialog.showErrorBox('إنجاز', message);
      app.exit(1);
    });
    server.listen(PORT, '127.0.0.1', () => {
      mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        show: !OPTIONS.hidden,
        // A hidden window must still run its timers (sync, the lamp) at full speed during checks.
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: !OPTIONS.hidden },
      });
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
      mainWindow.loadURL(`http://127.0.0.1:${PORT}`).catch((error) => {
        console.error(error);
        if (!OPTIONS.hidden) dialog.showErrorBox('إنجاز', error.message);
      });
    });
    app.on('quit', () => server.close());
  });

  app.on('window-all-closed', () => app.quit());
}
