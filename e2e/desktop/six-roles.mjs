// M1b delivery criterion 2 on the desktop, in the repo: every role in Arabic then English inside Electron with no window
// on the screen (ENGAZ_DESKTOP_HIDDEN), each as a new device (its own profile). M1c on top: the database key is in the
// desktop key store, the web profile holds no PIN-wrapped copy of it (A16) but the desktop's escrow copy (D2), the page
// meets no Content-Security-Policy error, and the engineer's export leaves its copy in Documents/ENGAZ/backups (M1b m8).
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { check } from '../lib/check.mjs';
import { password } from '../lib/env.mjs';
import { checkRole, ROLES } from '../lib/roles.mjs';

const DESKTOP = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronBinary = createRequire(join(DESKTOP, 'package.json'))('electron');
const EXTRA_ARGS = (process.env.E2E_ELECTRON_ARGS ?? '').split(' ').filter(Boolean);
const PASSWORD = password();
if (!existsSync(join(DESKTOP, 'dist', 'main.cjs'))) throw new Error('Build the desktop app first: pnpm --filter @engaz/desktop build');

async function poll(read, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return undefined;
}

for (const entry of ROLES) {
  const root = mkdtempSync(join(tmpdir(), 'engaz-e2e-'));
  const userData = join(root, 'profile');
  const documents = join(root, 'documents');
  const app = await electron.launch({
    executablePath: electronBinary,
    args: [...EXTRA_ARGS, DESKTOP],
    env: { ...process.env, ENGAZ_DESKTOP_HIDDEN: '1', ENGAZ_DESKTOP_USER_DATA: userData, ENGAZ_DESKTOP_DOCUMENTS: documents, ENGAZ_DESKTOP_KEYSTORE: 'test-file' },
  });
  try {
    const page = await app.firstWindow();
    const cspErrors = [];
    page.on('console', (message) => {
      if (message.text().includes('Content Security Policy')) cspErrors.push(message.text().slice(0, 200));
    });
    const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((window) => window.isVisible()));
    check(!visible, `desktop ${entry.role}: no window on the screen`);
    await checkRole(page, entry, { desktop: true }, PASSWORD);
    console.log(`PASS desktop ${entry.role}: ${entry.ar} / ${entry.en}`);
    check(existsSync(join(userData, 'engaz-db-key.bin')), `desktop ${entry.role}: the database key is in the desktop key store`);
    const copies = await page.evaluate(() => ({
      browser: localStorage.getItem('engaz.db.key.wrapped') !== null || localStorage.getItem('engaz.db.key.escrow') !== null,
      escrow: localStorage.getItem('engaz.desktop.key.escrow') !== null,
    }));
    check(!copies.browser, `desktop ${entry.role}: no PIN-wrapped key in the web profile (A16)`);
    check(copies.escrow, `desktop ${entry.role}: the escrow copy a password login reopens is in the profile (D2)`);
    if (entry.role === 'engineer') {
      // checkRole left the app in English.
      await page.getByRole('button', { name: 'Sync files', exact: true }).click();
      await page.getByRole('button', { name: 'Export a sync file', exact: true }).click();
      const backups = join(documents, 'ENGAZ', 'backups');
      const copy = await poll(() => (existsSync(backups) ? readdirSync(backups).find((name) => name.endsWith('.ezsync')) : undefined), 60_000);
      check(copy !== undefined, `desktop engineer: the export left its copy in Documents/ENGAZ/backups (${copy})`);
    }
    check(cspErrors.length === 0, `desktop ${entry.role}: no Content-Security-Policy error${cspErrors.length ? `: ${cspErrors.join(' | ')}` : ''}`);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
}
