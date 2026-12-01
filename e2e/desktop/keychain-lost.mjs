// D2 (review I5), end to end: the desktop's keychain copy of the database key can no longer be read (Windows after an
// administrator reset the account password, a profile copied to another computer). The next start shows the password
// login, not the error screen; the online password login reopens the SAME database with the escrow copy, as the same
// device, and seals the same key into the keychain store again. No window on the screen (ENGAZ_DESKTOP_HIDDEN).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { check } from '../lib/check.mjs';
import { password } from '../lib/env.mjs';
import { ROLES, signIn } from '../lib/roles.mjs';
import { isLogin, readLogin } from '../lib/stack.mjs';

const DESKTOP = fileURLToPath(new URL('../../apps/desktop/', import.meta.url));
const electronBinary = createRequire(join(DESKTOP, 'package.json'))('electron');
const EXTRA_ARGS = (process.env.E2E_ELECTRON_ARGS ?? '').split(' ').filter(Boolean);
const PASSWORD = password();
/** state.keychainLost in the Arabic catalog (Task 13). */
const KEYCHAIN_LOST = 'مفتاح بياناتك اللي محفوظ على الجهاز مابقاش يتقري (باسورد النظام اتغيّر من الإدارة، أو البرنامج اتنقل لجهاز تاني). سجّل دخول بالباسورد وهيفتح نفس البيانات.';
const entry = ROLES[3];
if (!existsSync(join(DESKTOP, 'dist', 'main.cjs'))) throw new Error('Build the desktop app first: pnpm --filter @engaz/desktop build');

const root = mkdtempSync(join(tmpdir(), 'engaz-e2e-'));
const userData = join(root, 'profile');
const keyFile = join(userData, 'engaz-db-key.bin');
const env = { ...process.env, ENGAZ_DESKTOP_HIDDEN: '1', ENGAZ_DESKTOP_USER_DATA: userData, ENGAZ_DESKTOP_DOCUMENTS: join(root, 'documents'), ENGAZ_DESKTOP_KEYSTORE: 'test-file' };
const launch = () => electron.launch({ executablePath: electronBinary, args: [...EXTRA_ARGS, DESKTOP], env });
let app = null;
try {
  // 1. A new desktop device with its PIN: the key in the keychain store, the escrow copy in the profile.
  app = await launch();
  let page = await app.firstWindow();
  const firstLogin = page.waitForResponse(isLogin);
  await signIn(page, entry, PASSWORD);
  const first = await readLogin(firstLogin);
  check(first.status === 200 && first.deviceId !== null, `desktop: ${entry.email} signed in on new device ${first.deviceCode}`);
  const sealed = readFileSync(keyFile, 'utf8');
  check(await page.evaluate(() => localStorage.getItem('engaz.desktop.key.escrow') !== null), 'desktop: the escrow copy is in the profile');
  await app.close();
  app = null;

  // 2. The keychain copy cannot be read any more: the next start asks for the password, not the error screen.
  writeFileSync(keyFile, 'not a key');
  app = await launch();
  page = await app.firstWindow();
  await page.getByLabel('الباسورد', { exact: true }).waitFor({ timeout: 120_000 });
  check(await page.getByText(KEYCHAIN_LOST, { exact: true }).isVisible(), 'desktop: the next start shows the password login and says why (state.keychainLost)');

  // 3. The password login reopens the same database as the same device, and the same key goes back into the keychain.
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(entry.email);
  await page.getByLabel('الباسورد', { exact: true }).fill(PASSWORD);
  const secondLogin = page.waitForResponse(isLogin);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  const second = await readLogin(secondLogin);
  check(second.status === 200 && second.deviceId === first.deviceId, `desktop: the password login resumed as the same device (${second.deviceCode})`);
  await page.getByTestId(`home-${entry.role}`).waitFor({ timeout: 90_000 });
  check(await page.getByTestId(`home-${entry.role}`).isVisible(), 'desktop: the same database opened, with no new PIN (its PIN hash is inside it)');
  check(readFileSync(keyFile, 'utf8') === sealed, 'desktop: the same key is sealed into the keychain store again');
} finally {
  await app?.close();
  rmSync(root, { recursive: true, force: true });
}
