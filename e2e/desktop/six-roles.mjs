// M1b delivery criterion 2 on the desktop, in the repo: every role in Arabic then English inside Electron with no window
// on the screen (ENGAZ_DESKTOP_HIDDEN), each as a new device (its own profile). M1c on top: the database key is in the
// desktop key store, the web profile holds no PIN-wrapped copy of it (A16) but the desktop's escrow copy (D2), the page
// meets no Content-Security-Policy error (also none logged while it loaded), and the engineer's export leaves its copy in
// Documents/ENGAZ/backups (M1b m8).
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check } from '../lib/check.mjs';
import { checkNoCspError, checkNoWindow, launchDesktop } from '../lib/desktop.mjs';
import { password } from '../lib/env.mjs';
import { checkRole, ROLES } from '../lib/roles.mjs';

const PASSWORD = password();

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
  let app = null;
  try {
    app = await launchDesktop({ userData, documents });
    const page = await app.firstWindow();
    // The messages logged while the page loaded are read back here: a listener attached now would have missed them.
    await checkNoCspError(page, `desktop ${entry.role} (while loading)`);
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
    await checkNoWindow(app, `desktop ${entry.role}`);
    await checkNoCspError(page, `desktop ${entry.role}`);
  } finally {
    try {
      await app?.close();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
}
