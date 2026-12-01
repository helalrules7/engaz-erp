// D2 (review I5), end to end: the desktop's keychain copy of the database key can no longer be read (Windows after an
// administrator reset the account password, a profile copied to another computer). The next start shows the password
// login, not the error screen; the online password login reopens the SAME database with the escrow copy, as the same
// device, and seals the same key into the keychain store again. No window on the screen (ENGAZ_DESKTOP_HIDDEN).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check } from '../lib/check.mjs';
import { checkNoCspError, checkNoWindow, launchDesktop } from '../lib/desktop.mjs';
import { password } from '../lib/env.mjs';
import { fillSecret } from '../lib/secret.mjs';
import { ROLES, signIn } from '../lib/roles.mjs';
import { isLogin, readLogin } from '../lib/stack.mjs';

const PASSWORD = password();
/** state.keychainLost in the Arabic catalog (Task 13). */
const KEYCHAIN_LOST = 'مفتاح بياناتك اللي محفوظ على الجهاز مابقاش يتقري (باسورد النظام اتغيّر من الإدارة، أو البرنامج اتنقل لجهاز تاني). سجّل دخول بالباسورد وهيفتح نفس البيانات.';
const entry = ROLES[3];
const root = mkdtempSync(join(tmpdir(), 'engaz-e2e-'));
const userData = join(root, 'profile');
const keyFile = join(userData, 'engaz-db-key.bin');
const launch = () => launchDesktop({ userData, documents: join(root, 'documents') });
const dbName = (page) => page.evaluate(() => localStorage.getItem('engaz.db.name'));
let app = null;
try {
  // 1. A new desktop device with its PIN: the key in the keychain store, the escrow copy in the profile.
  app = await launch();
  let page = await app.firstWindow();
  const firstLogin = page.waitForResponse(isLogin, { timeout: 300_000 });
  await signIn(page, entry, PASSWORD);
  const first = await readLogin(firstLogin);
  check(first.status === 200 && first.deviceId !== null, `desktop: ${entry.email} signed in on new device ${first.deviceCode}`);
  const sealed = readFileSync(keyFile, 'utf8');
  const databaseBefore = await dbName(page);
  check(typeof databaseBefore === 'string' && databaseBefore.length > 0, 'desktop: the device has a named local database');
  check(await page.evaluate(() => localStorage.getItem('engaz.desktop.key.escrow') !== null), 'desktop: the escrow copy is in the profile');
  await checkNoWindow(app, 'desktop keychain-lost, first run');
  await checkNoCspError(page, 'desktop keychain-lost, first run');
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
  await fillSecret(page.getByLabel('الباسورد', { exact: true }), PASSWORD);
  const secondLogin = page.waitForResponse(isLogin, { timeout: 300_000 });
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  const second = await readLogin(secondLogin);
  check(second.status === 200 && second.deviceId === first.deviceId, `desktop: the password login resumed as the same device (${second.deviceCode})`);
  await page.getByTestId(`home-${entry.role}`).waitFor({ timeout: 90_000 });
  check(readFileSync(keyFile, 'utf8') === sealed, 'desktop: the same key is sealed into the keychain store again');
  check((await dbName(page)) === databaseBefore, 'desktop: the same local database name as before (no new database, no rekey)');
  await checkNoWindow(app, 'desktop keychain-lost, second run');
  await checkNoCspError(page, 'desktop keychain-lost, second run');
} finally {
  try {
    await app?.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
