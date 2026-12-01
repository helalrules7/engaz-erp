// M1b delivery criterion 2 on the web, now in the repo (M1b final review, recommendation 1): every role signs in and
// sees its home in Arabic (RTL), then in English (LTR), at desktop width, and the engineer also at phone width. Then two
// files for the Android import check: a real export of a web device, and a file that is not a sync file.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { checkSyncFile } from '../lib/check.mjs';
import { OUT, password, WEB_URL } from '../lib/env.mjs';
import { checkRole, ROLES, signIn } from '../lib/roles.mjs';

const PASSWORD = password();
const browser = await chromium.launch({ headless: true });
try {
  const runs = [...ROLES.map((entry) => ({ entry, viewport: { width: 1280, height: 800 } })), { entry: ROLES[4], viewport: { width: 390, height: 844 } }];
  for (const { entry, viewport } of runs) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    await page.goto(WEB_URL);
    const desktop = viewport.width >= 900;
    await checkRole(page, entry, { desktop }, PASSWORD);
    console.log(`PASS web ${desktop ? 'desktop-width' : 'phone-width'} ${entry.role}: ${entry.ar} / ${entry.en}`);
    await context.close();
  }

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  await page.goto(WEB_URL);
  await signIn(page, ROLES[4], PASSWORD);
  await page.getByRole('button', { name: 'ملفات المزامنة', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تصدير ملف مزامنة', exact: true }).click();
  const exportPath = join(OUT, 'import-ok.ezsync');
  await (await download).saveAs(exportPath);
  checkSyncFile(readFileSync(exportPath, 'utf8'), 'web export: import-ok.ezsync is a non-empty sync file with a valid v2 header');
  writeFileSync(join(OUT, 'import-bad.ezsync'), 'not a sync file\n');
  console.log('PASS web export: two files for the Android import check');
  await context.close();
} finally {
  await browser.close();
}
