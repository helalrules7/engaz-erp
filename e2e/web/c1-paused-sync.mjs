// M1b final review C1, by name (M1b carry-forward): the session ends, or the user is disabled and enabled again, while
// the device is out of reach -> the paused-sync banner on every screen and layout -> local work and an export while
// paused -> a password login from the banner -> the SAME device uploads its queued vouchers -> the lamp says synced.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { check } from '../lib/check.mjs';
import { OUT, password, PIN, WEB_URL } from '../lib/env.mjs';
import { fillSecret } from '../lib/secret.mjs';
import { apiJson, docker, isLogin, readLogin, sql, syncContainer, waitHealthy } from '../lib/stack.mjs';

const USER = 'accountant@engaz.test';
const PASSWORD = password();
const SHOTS = join(OUT, 'shots');
mkdirSync(SHOTS, { recursive: true });
const EXPIRED = 'الجلسة خلصت. شغلك المحلي محفوظ على الجهاز. سجّل دخول بالباسورد عشان المزامنة ترجع.';
const PAUSED = 'المزامنة واقفة';
const SYNCED = 'متزامن';

const lampLabel = (page) => page.getByTestId('sync-lamp').getAttribute('aria-label');

async function waitLamp(page, predicate, timeoutMs) {
  const end = Date.now() + timeoutMs;
  const seen = [];
  while (Date.now() < end) {
    const label = (await lampLabel(page).catch(() => null)) ?? '';
    if (seen.at(-1) !== label) seen.push(label);
    if (predicate(label)) return seen;
    await page.waitForTimeout(250);
  }
  throw new Error(`FAIL: the lamp went ${JSON.stringify(seen)}`);
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Posts a voucher on the open vouchers screen; returns its number once the screen says it posted. */
async function postVoucher(page, amount, previous) {
  await page.getByLabel('المبلغ', { exact: true }).fill(amount, { timeout: 30_000 });
  await page.getByRole('button', { name: 'ترحيل سند صرف', exact: true }).click();
  const note = page.getByText(/^اترحّل: PV-/);
  const end = Date.now() + 30_000;
  while (Date.now() < end) {
    const text = (await note.textContent({ timeout: 1000 }).catch(() => null))?.replace('اترحّل: ', '').trim();
    if (text && text !== previous) return text;
    await page.waitForTimeout(250);
  }
  throw new Error('FAIL: the voucher did not post');
}

// Console errors this run expects: the stopped sync service, the cut upload route and the refresh the server rejects.
// Anything else, and any uncaught page error, fails the check.
const EXPECTED_CONSOLE_ERRORS = [
  { why: 'PowerSync cannot reach the stopped sync service', matches: (error) => /powersync/i.test(error.text) || /\/sync\/stream/.test(error.url) },
  { why: 'the cut upload route', matches: (error) => error.text.includes('ERR_FAILED') && error.url.endsWith('/api/sync/upload') },
  { why: 'the rejected refresh (401)', matches: (error) => error.text.includes('401') && error.url.endsWith('/api/auth/refresh') },
];

const browser = await chromium.launch({ headless: true });
const pageErrors = [];
const consoleErrors = [];
let owner = null;
let disabledUser = null;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (error) => pageErrors.push(error.message.slice(0, 200)));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push({ text: message.text().slice(0, 200), url: message.location().url ?? '' });
  });

  // 1. A new web device for the accountant, synced.
  await page.goto(WEB_URL);
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(USER, { timeout: 180_000 });
  await fillSecret(page.getByLabel('الباسورد', { exact: true }), PASSWORD);
  const firstLogin = page.waitForResponse(isLogin);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  const first = await readLogin(firstLogin);
  check(first.status === 200 && first.deviceId !== null, `signed in as ${USER} on new web device ${first.deviceCode}`);
  await page.getByLabel('PIN', { exact: true }).fill(PIN);
  await page.getByRole('button', { name: 'حفظ الـ PIN', exact: true }).click();
  await page.getByTestId('home-accountant').waitFor({ timeout: 90_000 });
  await waitLamp(page, (label) => label === SYNCED, 120_000);
  check((await page.getByTestId('sync-block').count()) === 0, 'no paused-sync banner while sync runs');

  // 2. A cash box owned by this device, so a voucher can wait in the upload queue while sync is paused.
  owner = await apiJson('POST', '/api/auth/login', null, { identifier: 'owner@engaz.test', password: PASSWORD, device: { kind: 'web' } });
  const boxName = `cash C1 ${first.deviceCode}`;
  const box = await apiJson('POST', '/api/admin/cash-boxes', owner.accessToken, { name: boxName, kind: 'cash', accountCode: `1101-${first.deviceCode}` });
  await apiJson('PUT', `/api/admin/cash-boxes/${box.id}/owner`, owner.accessToken, { deviceId: first.deviceId });
  await page.getByRole('button', { name: 'سندات الصرف', exact: true }).click();
  await page.getByRole('heading', { name: 'سندات الصرف', exact: true }).waitFor({ timeout: 30_000 });
  await page.getByRole('button', { name: boxName, exact: true }).waitFor({ timeout: 90_000 });

  // 3. Out of reach: the sync service stops and the page's upload route is cut; a voucher posted now waits in the queue.
  await page.route('**/api/sync/upload', (route) => route.abort());
  docker('stop', syncContainer());
  await waitLamp(page, (label) => label !== '' && label !== SYNCED, 90_000);
  const firstVoucher = await postVoucher(page, '1234.50', null);
  check(/^PV-[A-Z0-9]+-\d{4}-\d{6}$/.test(firstVoucher), `voucher ${firstVoucher} posted on the device while it cannot reach the server`);
  check(sql(`select count(*) from payment_vouchers where doc_number = '${firstVoucher}'`) === '0', `${firstVoucher} is not on the server`);

  // 4. M1b review R1, while the device is away: the owner disables the accountant, then enables them again.
  disabledUser = first.userId;
  await apiJson('PATCH', `/api/admin/users/${first.userId}`, owner.accessToken, { disabled: true });
  await apiJson('PATCH', `/api/admin/users/${first.userId}`, owner.accessToken, { disabled: false });
  disabledUser = null;
  check(sql(`select count(*) from refresh_sessions where device_id = '${first.deviceId}' and revoked_at is null`) === '0', 'disabled and enabled again: the device has no live refresh session');
  docker('start', syncContainer());
  await waitHealthy(syncContainer(), 120_000);

  // 5. Next start: the PIN opens local work, the refresh gets a quiet invalid_refresh, and sync pauses.
  await page.reload();
  await page.getByLabel('PIN', { exact: true }).fill(PIN, { timeout: 120_000 });
  await page.getByRole('button', { name: 'فتح', exact: true }).click();
  const banner = page.getByTestId('sync-block');
  await banner.waitFor({ timeout: 90_000 });
  await waitLamp(page, (label) => label === PAUSED, 30_000);
  check(await page.getByRole('heading', { name: 'سندات الصرف', exact: true }).isVisible(), 'desktop: the banner shows on the open screen (vouchers), and the lamp says paused');
  check(await banner.getByText(EXPIRED, { exact: true }).isVisible(), 'desktop: the banner gives the reason from the catalog (state.block.expired)');
  const loginButton = page.getByRole('button', { name: 'دخول بالباسورد', exact: true });
  const exportButton = banner.getByRole('button', { name: 'تصدير ملف المزامنة', exact: true });
  check((await loginButton.isVisible()) && (await exportButton.isVisible()), 'desktop: the banner offers "دخول بالباسورد" and "تصدير ملف المزامنة"');
  const bannerBox = await banner.boundingBox();
  const lampBox = await page.getByTestId('sync-lamp').boundingBox();
  const navBoxes = await Promise.all(['الرئيسية', 'سندات الصرف', 'ملفات المزامنة', 'الإعدادات'].map((name) => page.getByRole('button', { name, exact: true }).first().boundingBox()));
  check(bannerBox.y >= lampBox.y + lampBox.height && navBoxes.every((nav) => nav !== null && !overlaps(bannerBox, nav)), 'desktop: the banner sits in the content, below the top bar and clear of the sidebar');
  await page.screenshot({ path: join(SHOTS, 'c1-desktop-vouchers-banner.png') });
  await page.getByRole('button', { name: 'الرئيسية', exact: true }).first().click();
  await page.getByTestId('home-accountant').waitFor({ timeout: 30_000 });
  check(await banner.isVisible(), 'desktop: the sidebar still navigates, and the banner stays on the home screen');

  // 6. Local work goes on while sync waits: a second voucher posts and joins the upload queue.
  await page.getByRole('button', { name: 'سندات الصرف', exact: true }).first().click();
  await page.getByRole('heading', { name: 'سندات الصرف', exact: true }).waitFor({ timeout: 30_000 });
  const secondVoucher = await postVoucher(page, '250.00', firstVoucher);
  check(/^PV-[A-Z0-9]+-\d{4}-\d{6}$/.test(secondVoucher) && sql(`select count(*) from payment_vouchers where doc_number = '${secondVoucher}'`) === '0', `local work goes on while paused: voucher ${secondVoucher} posted behind the banner and is not on the server`);
  await page.waitForTimeout(4000);
  check((await lampLabel(page)) === PAUSED, 'the lamp stays paused while both vouchers wait');

  // 7. Export from the banner: the sync-file export, single-flight, with its note.
  const download = page.waitForEvent('download', { timeout: 60_000 });
  await exportButton.click();
  const file = await download;
  const note = page.getByText(/^اتصدّر ملف فيه \d+ عملية$/);
  await note.waitFor({ timeout: 30_000 });
  const exported = Number((await note.textContent()).match(/\d+/)[0]);
  check(exported >= 2 && file.suggestedFilename().endsWith('.ezsync'), `the banner's export wrote ${file.suggestedFilename()} with the ${exported} waiting ops`);

  // 8. Phone width: header and bottom tabs; the banner is in the content and the tabs still work.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('tab', { name: 'الرئيسية', exact: true }).waitFor({ timeout: 30_000 });
  const tabBoxes = await page.getByRole('tab').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }),
  );
  const phoneBanner = await banner.boundingBox();
  const phoneLamp = await page.getByTestId('sync-lamp').boundingBox();
  check(phoneBanner !== null && tabBoxes.length === 4 && tabBoxes.every((tab) => !overlaps(phoneBanner, tab)) && phoneBanner.y >= phoneLamp.y + phoneLamp.height, 'phone: the banner sits in the content, below the header and clear of the four tabs');
  check(phoneBanner.x >= 16 && phoneBanner.x + phoneBanner.width <= 390 - 16 + 0.5, 'phone: the banner keeps the page padding');
  await page.screenshot({ path: join(SHOTS, 'c1-phone-vouchers-banner.png') });
  await page.getByRole('tab', { name: 'الرئيسية', exact: true }).click();
  await page.getByTestId('home-accountant').waitFor({ timeout: 30_000 });
  check((await banner.isVisible()) && (await loginButton.isVisible()), 'phone: the tabs still navigate, and the banner with its buttons stays on the home screen');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'الرئيسية', exact: true }).first().waitFor({ timeout: 30_000 });

  // 9. Password login from the banner: the same device, the banner goes, the queue uploads, the lamp says synced.
  check(sql(`select count(*) from payment_vouchers where doc_number in ('${firstVoucher}', '${secondVoucher}')`) === '0', 'both vouchers are still absent on the server until the password login (the upload route is still cut)');
  await page.unroute('**/api/sync/upload');
  await loginButton.click();
  await page.getByLabel('الباسورد', { exact: true }).waitFor({ timeout: 30_000 });
  check(await page.getByText(EXPIRED, { exact: true }).isVisible(), 'the password screen repeats why sync waits');
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(USER);
  await fillSecret(page.getByLabel('الباسورد', { exact: true }), PASSWORD);
  const secondLogin = page.waitForResponse(isLogin);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  const second = await readLogin(secondLogin);
  check(second.status === 200 && second.deviceId === first.deviceId, `the password login resumed as the same device (${second.deviceCode})`);
  await page.getByTestId('home-accountant').waitFor({ timeout: 90_000 });
  check((await page.getByTestId('sync-block').count()) === 0, 'the banner is gone after the password login');
  // The lamp may read "synced" before its first queue read (pending starts at 0, T17-m1), so the server decides.
  const expected = `${firstVoucher} posted true, ${secondVoucher} posted true`;
  let rows = '';
  const end = Date.now() + 180_000;
  while (Date.now() < end) {
    rows = sql(
      `select coalesce(string_agg(doc_number || ' ' || status || ' ' || (device_id = '${first.deviceId}'), ', ' order by doc_number), '') from payment_vouchers where doc_number in ('${firstVoucher}', '${secondVoucher}')`,
    );
    if (rows === expected) break;
    await page.waitForTimeout(500);
  }
  check(rows === expected, `both queued vouchers reached the server as posted, from the same device (${rows})`);
  const settled = await waitLamp(page, (label) => label === SYNCED, 60_000);
  check(!settled.includes(PAUSED), `the lamp left the paused state and settled on synced: ${settled.join(' -> ')}`);
  check(sql(`select count(*) from devices where user_id = '${first.userId}' and created_at > (select created_at from devices where id = '${first.deviceId}')`) === '0', 'no device was registered for the accountant after this one');
  await page.screenshot({ path: join(SHOTS, 'c1-desktop-after-login.png') });
  await context.close();
  const unexpected = consoleErrors.filter((error) => !EXPECTED_CONSOLE_ERRORS.some((expected) => expected.matches(error)));
  const lines = [...new Set([...pageErrors.map((message) => `pageerror: ${message}`), ...unexpected.map((error) => `console: ${error.text} (${error.url})`)])];
  check(lines.length === 0, `no page error and no unexpected console error${lines.length ? `:\n${lines.join('\n')}` : ''}`);
  console.log(`INFO expected console errors seen: ${consoleErrors.length - unexpected.length}`);
} finally {
  try {
    docker('start', syncContainer());
  } catch {
    console.log('WARN could not start the sync container');
  }
  if (owner && disabledUser) await apiJson('PATCH', `/api/admin/users/${disabledUser}`, owner.accessToken, { disabled: false }).catch(() => undefined);
  // The owner's script device is retired (A7 sign-out), so no live owner session is left behind.
  if (owner) await apiJson('POST', '/api/auth/logout', null, { refreshToken: owner.refreshToken, deviceId: owner.device.id }).catch(() => undefined);
  await browser.close();
}
