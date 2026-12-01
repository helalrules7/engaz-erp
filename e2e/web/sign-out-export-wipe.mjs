// The local-work rule end to end (M1a A7, M1b final review I2): the accountant signs out with a voucher that never
// reached the server -> export first -> an explicit yes -> wipe. The exported file still holds the voucher, and the
// owner's import posts it on the server as the accountant's device (a signed-out device's file applies, A7 round 2).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { check } from '../lib/check.mjs';
import { OUT, password, PIN, WEB_URL } from '../lib/env.mjs';
import { fillSecret } from '../lib/secret.mjs';
import { apiJson, isLogin, readLogin, sql } from '../lib/stack.mjs';

const USER = 'accountant@engaz.test';
const PASSWORD = password();
const browser = await chromium.launch({ headless: true });
let owner = null;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  const dialogs = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.accept();
  });

  await page.goto(WEB_URL);
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(USER, { timeout: 180_000 });
  await fillSecret(page.getByLabel('الباسورد', { exact: true }), PASSWORD);
  const login = page.waitForResponse(isLogin);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  const device = await readLogin(login);
  check(device.status === 200 && device.deviceId !== null, `signed in as ${USER} on new web device ${device.deviceCode}`);
  await page.getByLabel('PIN', { exact: true }).fill(PIN);
  await page.getByRole('button', { name: 'حفظ الـ PIN', exact: true }).click();
  await page.getByTestId('home-accountant').waitFor({ timeout: 90_000 });

  owner = await apiJson('POST', '/api/auth/login', null, { identifier: 'owner@engaz.test', password: PASSWORD, device: { kind: 'web' } });
  const boxName = `cash SO ${device.deviceCode}`;
  const box = await apiJson('POST', '/api/admin/cash-boxes', owner.accessToken, { name: boxName, kind: 'cash', accountCode: `1101-${device.deviceCode}` });
  await apiJson('PUT', `/api/admin/cash-boxes/${box.id}/owner`, owner.accessToken, { deviceId: device.deviceId });
  await page.getByRole('button', { name: 'سندات الصرف', exact: true }).click();
  await page.getByRole('button', { name: boxName, exact: true }).waitFor({ timeout: 90_000 });

  // The voucher stays in the upload queue: this page cannot upload.
  await page.route('**/api/sync/upload', (route) => route.abort());
  await page.getByLabel('المبلغ', { exact: true }).fill('777.25');
  // M1b T12-m6: a double click posts one voucher (the screen's single-flight guard); the server count below proves it.
  await page.getByRole('button', { name: 'ترحيل سند صرف', exact: true }).dblclick();
  const posted = page.getByText(/^اترحّل: PV-/);
  await posted.waitFor({ timeout: 30_000 });
  const number = (await posted.textContent()).replace('اترحّل: ', '').trim();
  check(sql(`select count(*) from payment_vouchers where doc_number = '${number}'`) === '0', `voucher ${number} posted on the device only`);

  await page.getByRole('button', { name: 'الإعدادات', exact: true }).click();
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: 'تسجيل خروج', exact: true }).click();
  const file = await download;
  const saved = join(OUT, file.suggestedFilename());
  await file.saveAs(saved);
  await page.getByText('اتسجّل الخروج', { exact: true }).waitFor({ timeout: 60_000 });
  check(dialogs.length === 2 && dialogs[0].startsWith('فيه شغل ماترفعش') && dialogs[1].startsWith('اتصدّر ملف فيه'), 'sign-out asked to export first, then for an explicit yes after the export');
  check(sql(`select count(*) from payment_vouchers where doc_number = '${number}'`) === '0', 'the wipe sent nothing: the voucher lives only in the exported file');

  // The wipe is real: after a reload the app asks for the email and password (a fresh device), it does not open with the PIN.
  await page.reload();
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).waitFor({ timeout: 120_000 });
  check(
    (await page.getByLabel('الباسورد', { exact: true }).count()) === 1 && (await page.getByLabel('PIN', { exact: true }).count()) === 0 && (await page.getByRole('button', { name: 'فتح', exact: true }).count()) === 0,
    'after the wipe and a reload the email and password screen shows, not the PIN unlock',
  );

  const result = await apiJson('POST', '/api/sync/import-file', owner.accessToken, { file: readFileSync(saved, 'utf8') });
  check(result.applied >= 1 && result.quarantined === 0, `the owner imported the exported file: ${JSON.stringify(result)}`);
  const row = sql(`select status || ' ' || (device_id = '${device.deviceId}') from payment_vouchers where doc_number = '${number}'`);
  check(row === 'posted true', `${number} reached the server as posted, from the accountant's device`);
  check(sql(`select count(*) from payment_vouchers where device_id = '${device.deviceId}'`) === '1', 'the double click posted one voucher, not two (T12-m6)');
  await context.close();
} finally {
  if (owner) await apiJson('POST', '/api/auth/logout', null, { refreshToken: owner.refreshToken, deviceId: owner.device.id }).catch(() => undefined);
  await browser.close();
}
