import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog } from 'electron';
import { resolvePort } from './config.mjs';
import { createStaticServer } from './static-server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// M0 serves the Expo web export straight from the repo. M1 packages it next to this file.
const WEB_DIR = process.env.ENGAZ_WEB_DIR ?? path.resolve(here, '../app/dist');
// Fixed on purpose: browser storage (PowerSync's SQLite) is tied to the origin, port included.
const PORT = resolvePort(process.env.ENGAZ_DESKTOP_PORT);

let mainWindow = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    const server = createStaticServer(WEB_DIR);
    server.on('error', (error) => {
      const message = error.code === 'EADDRINUSE' ? `البورت ${PORT} مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.` : error.message;
      dialog.showErrorBox('إنجاز', message);
      app.exit(1);
    });
    server.listen(PORT, '127.0.0.1', () => {
      mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
      });
      mainWindow.loadURL(`http://127.0.0.1:${PORT}`).catch((error) => {
        console.error(error);
        dialog.showErrorBox('إنجاز', error.message);
      });
    });
    app.on('quit', () => server.close());
  });

  app.on('window-all-closed', () => app.quit());
}
