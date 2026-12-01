import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { check } from './check.mjs';
import { electronEnv } from './env.mjs';

const DESKTOP = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const EXTRA_ARGS = (process.env.E2E_ELECTRON_ARGS ?? '').split(' ').filter(Boolean);

/** Launches the built desktop app, hidden, with a profile and Documents folder of its own and a clean environment. */
export function launchDesktop({ userData, documents }) {
  if (!existsSync(join(DESKTOP, 'dist', 'main.cjs'))) throw new Error('Build the desktop app first: pnpm --filter @engaz/desktop build');
  const electronBinary = createRequire(join(DESKTOP, 'package.json'))('electron');
  return electron.launch({
    executablePath: electronBinary,
    args: [...EXTRA_ARGS, DESKTOP],
    env: electronEnv({ ENGAZ_DESKTOP_HIDDEN: '1', ENGAZ_DESKTOP_USER_DATA: userData, ENGAZ_DESKTOP_DOCUMENTS: documents, ENGAZ_DESKTOP_KEYSTORE: 'test-file' }),
  });
}

/** Every console message the page has logged so far (also the ones from before a listener could be attached). */
export async function cspErrors(page) {
  const messages = await page.consoleMessages({ filter: 'all' });
  return messages.map((message) => message.text()).filter((text) => text.includes('Content Security Policy')).map((text) => text.slice(0, 200));
}

export async function checkNoCspError(page, label) {
  const errors = await cspErrors(page);
  check(errors.length === 0, `${label}: no Content-Security-Policy error${errors.length ? `: ${errors.join(' | ')}` : ''}`);
}

export async function checkNoWindow(app, label) {
  const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((window) => window.isVisible()));
  check(!visible, `${label}: no window on the screen`);
}
