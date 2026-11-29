import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow } from 'electron';
import { createStaticServer } from './static-server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// M0 serves the Expo web export straight from the repo. M1 packages it next to this file.
const WEB_DIR = process.env.ENGAZ_WEB_DIR ?? path.resolve(here, '../app/dist');
// Fixed on purpose: browser storage (PowerSync's SQLite) is tied to the origin, port included.
const PORT = Number(process.env.ENGAZ_DESKTOP_PORT ?? 40031);

app.whenReady().then(() => {
  const server = createStaticServer(WEB_DIR).listen(PORT, '127.0.0.1', () => {
    const window = new BrowserWindow({ width: 1440, height: 900, webPreferences: { contextIsolation: true, sandbox: true } });
    void window.loadURL(`http://127.0.0.1:${PORT}`);
  });
  app.on('quit', () => server.close());
});

app.on('window-all-closed', () => app.quit());
