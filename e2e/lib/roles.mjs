import { PIN } from './env.mjs';
import { fillSecret } from './secret.mjs';

export const ROLES = [
  { email: 'owner@engaz.test', role: 'owner', ar: 'نظرة عامة', en: 'Overview' },
  { email: 'accountant@engaz.test', role: 'accountant', ar: 'مهام النهارده', en: "Today's tasks" },
  { email: 'treasurer@engaz.test', role: 'treasurer', ar: 'الخزائن والبنوك', en: 'Cash and banks' },
  { email: 'storekeeper@engaz.test', role: 'storekeeper', ar: 'المخازن', en: 'Stores' },
  { email: 'engineer1@engaz.test', role: 'engineer', ar: 'عهدتي', en: 'My custody' },
  { email: 'auditor@engaz.test', role: 'auditor', ar: 'فهرس التقارير', en: 'Reports index' },
];

/** Sign in, set the PIN, pass the owner's A10 screen if it shows, and wait for the role's home. Labels are exact (M1b review C2). */
export async function signIn(page, { email, role }, password) {
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(email, { timeout: 180_000 });
  await fillSecret(page.getByLabel('الباسورد', { exact: true }), password);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.getByLabel('PIN', { exact: true }).fill(PIN);
  await page.getByRole('button', { name: 'حفظ الـ PIN', exact: true }).click();
  const limits = page.getByLabel('حد اعتماد المحاسب', { exact: true });
  const home = page.getByTestId(`home-${role}`);
  await Promise.race([limits.waitFor({ timeout: 90_000 }), home.waitFor({ timeout: 90_000 })]);
  if (await limits.isVisible()) {
    for (const [label, value] of [['حد اعتماد المحاسب', '100000'], ['حد اعتماد أمين الخزنة', '20000'], ['حد اعتماد أمين المخزن', '0'], ['حد اعتماد مهندس الموقع', '5000']]) {
      await page.getByLabel(label, { exact: true }).fill(value);
    }
    await page.getByRole('button', { name: 'حفظ الحدود', exact: true }).click();
  }
  await home.waitFor({ timeout: 90_000 });
}

/** Signed in, then the Arabic home, settings, English, and the English home. */
export async function checkRole(page, entry, { desktop }, password) {
  const { role, ar, en } = entry;
  await signIn(page, entry, password);
  await page.getByRole('heading', { name: ar, exact: true }).waitFor({ timeout: 30_000 });
  if ((await page.evaluate(() => document.documentElement.dir)) !== 'rtl') throw new Error(`${role}: Arabic is not right-to-left`);
  if (desktop) await page.getByRole('button', { name: 'الإعدادات', exact: true }).click();
  else await page.getByRole('tab', { name: 'حسابي', exact: true }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  if (desktop) await page.getByRole('button', { name: 'Home', exact: true }).click();
  else await page.getByRole('tab', { name: 'Home', exact: true }).click();
  await page.getByRole('heading', { name: en, exact: true }).waitFor({ timeout: 30_000 });
  if ((await page.evaluate(() => document.documentElement.dir)) !== 'ltr') throw new Error(`${role}: English is not left-to-right`);
}
