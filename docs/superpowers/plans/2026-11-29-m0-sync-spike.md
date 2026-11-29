# M0: تجربة المزامنة والمنصات (Sync Spike) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** نثبت إن PowerSync (self-hosted) + Postgres + تطبيق Expo Universal + Electron بيحققوا معايير النجاح السبعة في قسم 5.14 من المخطط، محلياً وعلى `fin.ahmedhelal.dev`، ونطلع بأساس monorepo هنكمل عليه في M1.

**Architecture:** monorepo بـ pnpm + Turborepo. قواعد المحاسبة (الفلوس، الترقيم، الترحيل) في `packages/domain` كدوال صافية بتشتغل على الجهاز والسيرفر. الجهاز بيكتب في SQLite محلي مشفّر عن طريق PowerSync، وطابور الرفع بيروح لـ `POST /api/sync/upload` في Fastify، والسيرفر بيعيد حساب القيد ومابيرفضش أي بيانات (بيحجز المخالف ويرد 2xx). PowerSync بيرجّع البيانات للأجهزة بـ Sync Streams حسب `company_id` في التوكن.

**Tech Stack:** Node 24، pnpm، Turborepo، TypeScript strict، Vitest، fast-check، decimal.js، uuid، @noble/ciphers، Fastify، jose، zod، Drizzle ORM + drizzle-kit، node-postgres، Testcontainers، PostgreSQL 18، PowerSync Service (`journeyapps/powersync-service`)، `@powersync/common` و`node` و`web` و`react-native` و`react`، Expo SDK 58 + Expo Router، OP-SQLite (SQLCipher)، Electron، ولوحة التحكم + nginx + Cloudflare على السيرفر المشترك الحالي (التفاصيل في `SERVER.md` المحلي).

**Spec:** `docs/superpowers/specs/2026-11-29-contracting-erp-design.md` · **Roadmap:** `docs/superpowers/plans/2026-11-29-roadmap.md`

## Global Constraints

- TypeScript `strict` في كل الـ packages، وممنوع `any` في كود الإنتاج.
- ممنوع float في أي حسبة فلوس: decimal.js بس. المبلغ نص عشري برقمين (`"48600.00"`)، والتقريب `ROUND_HALF_UP`.
- Postgres: المبالغ `numeric(18,2)`، والكميات `numeric(18,3)`، والفئات `numeric(18,4)`.
- كل صف `id` بتاعه UUIDv7 بيتولد على الجهاز (`newId()`)، وأرقام القيود وسطورها UUIDv5 ثابتة (`journalEntryId` و`journalLineId`).
- رقم المستند: `{TYPE}-{DEVICE}-{YYYY}-{SEQ6}` زي `PV-M03-2026-000412`. كود الجهاز حرف من `D` أو `W` أو `M` + رقمين على الأقل.
- المستند المترحّل مابيتعدلش. السيرفر مابيرفضش بيانات: بيخزن ويحجز (`quarantined`) ويرد 2xx. الـ 5xx للأعطال المؤقتة بس.
- كل جدول على السيرفر فيه `company_id`.
- شركة التطوير الثابتة: `DEV_COMPANY_ID = "00000000-0000-4000-8000-000000000001"`.
- باكدجات Expo بتتسطب بـ `expo install` عشان تبقى متوافقة مع SDK 58.
- السيرفر مشترك مع مواقع تانية (قواعد `SERVER.md`): نسخة احتياطية قبل أي تعديل، وممنوع نلمس أي دومين أو كونتينر مش بتاعنا، و`nginx -t` قبل أي reload. عنوان السيرفر ومسار المفتاح بييجوا من متغيرات البيئة `ENGAZ_SERVER` و`ENGAZ_SSH_KEY`، ومايتكتبوش في أي ملف في الـ repo.
- كود M0 مش للرمي: نفس الأسماء والحدود بين الـ packages هتكمل في M1.

## File Map

| المسار | المسؤولية |
|---|---|
| `package.json`، `pnpm-workspace.yaml`، `turbo.json`، `tsconfig.base.json` | الـ monorepo |
| `packages/domain/src/money.ts` | الفلوس بـ decimal.js |
| `packages/domain/src/numbering.ts` | أكواد الأجهزة وأرقام المستندات |
| `packages/domain/src/ids.ts` | UUIDv7 وUUIDv5 الثابتة |
| `packages/domain/src/posting.ts` | قيد سند الصرف + التوازن |
| `packages/sync/src/sync-file.ts` | ملف المزامنة المشفّر |
| `infra/dev/*` | Postgres + PowerSync محلي |
| `packages/db/src/schema.ts` | جداول السيرفر (Drizzle) |
| `packages/db/src/client-schema.ts` | جداول الأجهزة (PowerSync) |
| `apps/api/src/*` | Fastify: التوكن، الأجهزة، الرفع، الاستيراد |
| `packages/data/src/*` | connector، سندات الصرف على الجهاز، التصدير |
| `tools/spike/src/converge.ts` | محاكاة 3 أجهزة |
| `apps/app/*` | تطبيق Expo (Android + iOS + Web) |
| `apps/desktop/*` | Electron |
| `infra/staging/*` | النشر على `fin.ahmedhelal.dev` |
| `docs/superpowers/spikes/2026-11-29-m0-report.md` | تقرير التجربة |

---

### Task 1: الـ monorepo

**Files:**
- Create: `package.json`، `pnpm-workspace.yaml`، `.npmrc`، `.nvmrc`، `turbo.json`، `tsconfig.base.json`
- Modify: `.gitignore`
- Create: `packages/domain/package.json`، `packages/domain/tsconfig.json`، `packages/domain/vitest.config.ts`، `packages/domain/src/index.ts`

**Interfaces:**
- Produces: workspaces `apps/*` و`packages/*` و`tools/*`. أي package داخلي بيصدّر الـ TypeScript مباشرة: `"exports": { ".": "./src/index.ts" }`. الأوامر الموحدة: `pnpm test` و`pnpm typecheck`.

- [ ] **Step 1: اكتب ملفات الجذر**

`package.json`:
```json
{
  "name": "engaz",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "turbo run test",
    "typecheck": "turbo run typecheck",
    "stack:up": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env up -d",
    "stack:down": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env down",
    "stack:logs": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env logs -f powersync"
  },
  "op-sqlite": {
    "sqlcipher": true
  }
}
```

`pnpm-workspace.yaml`:
```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "tools/*"
onlyBuiltDependencies:
  - better-sqlite3
  - electron
  - esbuild
```

`.npmrc`:
```
node-linker=hoisted
```

`.nvmrc`:
```
24
```

`turbo.json`:
```json
{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "test": { "outputs": [] },
    "typecheck": { "outputs": [] }
  }
}
```

`tsconfig.base.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "lib": ["ES2022", "DOM"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "types": []
  }
}
```

ضيف على آخر `.gitignore`:
```
dist/
.turbo/
*.db
*.db-wal
*.db-shm
.env
infra/dev/.env
infra/staging/.env
apps/app/ios/
apps/app/android/
apps/app/public/@powersync/
*.mp4
```

- [ ] **Step 2: ثبّت pnpm وأدوات الجذر**

Run:
```bash
corepack enable && corepack use pnpm@latest
pnpm add -Dw turbo typescript vitest
```
Expected: `package.json` بقى فيه `"packageManager": "pnpm@..."` و`devDependencies` فيها `turbo` و`typescript` و`vitest`.

- [ ] **Step 3: اعمل `packages/domain`**

`packages/domain/package.json`:
```json
{
  "name": "@engaz/domain",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`packages/domain/tsconfig.json`:
```json
{ "extends": "../../tsconfig.base.json", "include": ["src"] }
```

`packages/domain/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

`packages/domain/src/index.ts`:
```ts
export {};
```

- [ ] **Step 4: اتأكد إن الـ workspace شغال**

Run: `pnpm install && pnpm typecheck`
Expected: `@engaz/domain:typecheck` بيخلص من غير أخطاء، و`Tasks: 1 successful`.

- [ ] **Step 5: Commit**

```bash
git add package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc .nvmrc turbo.json tsconfig.base.json .gitignore packages/domain
git commit -m "chore: set up pnpm/turbo monorepo with domain package"
```

---

### Task 2: الفلوس (`money.ts`)

**Files:**
- Create: `packages/domain/src/money.ts`، `packages/domain/src/money.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Produces:
  - `type MoneyString = string`
  - `toMoney(value: string | number): MoneyString`
  - `addMoney(...values: MoneyString[]): MoneyString`
  - `lineAmount(quantity: string, unitPrice: string): MoneyString`
  - `isZero(value: MoneyString): boolean`
  - `compareMoney(a: MoneyString, b: MoneyString): -1 | 0 | 1`

- [ ] **Step 1: اكتب الاختبار الفاشل**

`packages/domain/src/money.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { addMoney, compareMoney, isZero, lineAmount, toMoney } from './money';

describe('money', () => {
  it('normalizes to two decimals', () => {
    expect(toMoney('48600')).toBe('48600.00');
    expect(toMoney(0.1)).toBe('0.10');
  });

  it('rounds half up, away from zero', () => {
    expect(toMoney('2.345')).toBe('2.35');
    expect(toMoney('-2.345')).toBe('-2.35');
  });

  it('adds without floating point drift', () => {
    expect(addMoney('0.10', '0.20')).toBe('0.30');
    expect(addMoney()).toBe('0.00');
  });

  it('computes a line amount as quantity x unit price rounded to 2 decimals', () => {
    expect(lineAmount('1350', '210')).toBe('283500.00');
    expect(lineAmount('12.375', '3400.5')).toBe('42081.19');
  });

  it('rejects values that are not numbers', () => {
    expect(() => toMoney('abc')).toThrow();
  });

  it('compares amounts and detects zero', () => {
    expect(isZero(addMoney('10.00', '-10.00'))).toBe(true);
    expect(compareMoney('5.00', '4.99')).toBe(1);
    expect(compareMoney('4.99', '5.00')).toBe(-1);
    expect(compareMoney('5.00', '5')).toBe(0);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/domain test`
Expected: FAIL بـ `Failed to resolve import "./money"`.

- [ ] **Step 3: ثبّت decimal.js واكتب الكود**

Run: `pnpm --filter @engaz/domain add decimal.js`

`packages/domain/src/money.ts`:
```ts
import Decimal from 'decimal.js';

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Canonical decimal string with exactly two fraction digits, e.g. "48600.00". */
export type MoneyString = string;

function round2(value: Decimal): MoneyString {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function toMoney(value: string | number): MoneyString {
  const parsed = new Money(value);
  if (!parsed.isFinite()) throw new Error(`Invalid money value: ${String(value)}`);
  return round2(parsed);
}

export function addMoney(...values: MoneyString[]): MoneyString {
  return round2(values.reduce((sum, value) => sum.plus(value), new Money(0)));
}

export function lineAmount(quantity: string, unitPrice: string): MoneyString {
  return round2(new Money(quantity).times(unitPrice));
}

export function isZero(value: MoneyString): boolean {
  return new Money(value).isZero();
}

export function compareMoney(a: MoneyString, b: MoneyString): -1 | 0 | 1 {
  return new Money(a).comparedTo(b) as -1 | 0 | 1;
}
```

`packages/domain/src/index.ts`:
```ts
export * from './money';
```

- [ ] **Step 4: شغّل الاختبار**

Run: `pnpm --filter @engaz/domain test`
Expected: PASS، 6 اختبارات.

- [ ] **Step 5: Commit**

```bash
git add packages/domain pnpm-lock.yaml
git commit -m "feat(domain): add decimal money helpers"
```

---

### Task 3: الترقيم وأكواد الأجهزة (`numbering.ts`)

**Files:**
- Create: `packages/domain/src/numbering.ts`، `packages/domain/src/numbering.test.ts`، `packages/domain/src/constants.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Produces:
  - `type DocType = 'PV' | 'RV' | 'TR' | 'JV' | 'OB' | 'IPC' | 'SIPC' | 'QS' | 'PI' | 'GRN' | 'MI' | 'ST' | 'SC' | 'CI' | 'EX' | 'CS' | 'CR' | 'CHR' | 'CHP' | 'LG' | 'ATT' | 'PR' | 'EQU' | 'RR'`
  - `type DeviceKind = 'desktop' | 'web' | 'mobile'`
  - `isDeviceCode(code: string): boolean`
  - `deviceCodeFor(kind: DeviceKind, index: number): string`
  - `formatDocNumber(type: DocType, deviceCode: string, year: number, seq: number): string`
  - `counterKey(type: DocType, year: number): string`
  - `DEV_COMPANY_ID: string`

- [ ] **Step 1: اكتب الاختبار الفاشل**

`packages/domain/src/numbering.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { counterKey, deviceCodeFor, formatDocNumber, isDeviceCode } from './numbering';

describe('device codes', () => {
  it('builds the kind letter plus at least two digits', () => {
    expect(deviceCodeFor('mobile', 7)).toBe('M07');
    expect(deviceCodeFor('desktop', 1)).toBe('D01');
    expect(deviceCodeFor('web', 123)).toBe('W123');
  });

  it('rejects indexes below one', () => {
    expect(() => deviceCodeFor('web', 0)).toThrow();
  });

  it('validates codes', () => {
    expect(isDeviceCode('M03')).toBe(true);
    expect(isDeviceCode('X03')).toBe(false);
    expect(isDeviceCode('M3')).toBe(false);
  });
});

describe('document numbers', () => {
  it('formats TYPE-DEVICE-YEAR-SEQ6', () => {
    expect(formatDocNumber('PV', 'M03', 2026, 412)).toBe('PV-M03-2026-000412');
  });

  it('rejects bad device codes, years and sequences', () => {
    expect(() => formatDocNumber('PV', 'Z9', 2026, 1)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 1999, 1)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 2026, 0)).toThrow();
    expect(() => formatDocNumber('PV', 'M03', 2026, 1_000_000)).toThrow();
  });

  it('keys counters by document type and year', () => {
    expect(counterKey('PV', 2026)).toBe('PV:2026');
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/domain test`
Expected: FAIL بـ `Failed to resolve import "./numbering"`.

- [ ] **Step 3: اكتب الكود**

`packages/domain/src/numbering.ts`:
```ts
export type DocType =
  | 'PV' | 'RV' | 'TR' | 'JV' | 'OB' | 'IPC' | 'SIPC' | 'QS' | 'PI' | 'GRN' | 'MI' | 'ST'
  | 'SC' | 'CI' | 'EX' | 'CS' | 'CR' | 'CHR' | 'CHP' | 'LG' | 'ATT' | 'PR' | 'EQU' | 'RR';

export type DeviceKind = 'desktop' | 'web' | 'mobile';

const KIND_LETTER: Record<DeviceKind, string> = { desktop: 'D', web: 'W', mobile: 'M' };
const DEVICE_CODE = /^[DWM]\d{2,}$/;

export function isDeviceCode(code: string): boolean {
  return DEVICE_CODE.test(code);
}

export function deviceCodeFor(kind: DeviceKind, index: number): string {
  if (!Number.isInteger(index) || index < 1) throw new Error(`Invalid device index: ${index}`);
  return `${KIND_LETTER[kind]}${String(index).padStart(2, '0')}`;
}

export function formatDocNumber(type: DocType, deviceCode: string, year: number, seq: number): string {
  if (!isDeviceCode(deviceCode)) throw new Error(`Invalid device code: ${deviceCode}`);
  if (!Number.isInteger(year) || year < 2000 || year > 2999) throw new Error(`Invalid year: ${year}`);
  if (!Number.isInteger(seq) || seq < 1 || seq > 999_999) throw new Error(`Invalid sequence: ${seq}`);
  return `${type}-${deviceCode}-${year}-${String(seq).padStart(6, '0')}`;
}

export function counterKey(type: DocType, year: number): string {
  return `${type}:${year}`;
}
```

`packages/domain/src/constants.ts`:
```ts
/** Fixed company used by every dev and staging environment until real tenants exist (M1). */
export const DEV_COMPANY_ID = '00000000-0000-4000-8000-000000000001';
```

`packages/domain/src/index.ts`:
```ts
export * from './constants';
export * from './money';
export * from './numbering';
```

- [ ] **Step 4: شغّل الاختبار**

Run: `pnpm --filter @engaz/domain test`
Expected: PASS، كل الاختبارات (12).

- [ ] **Step 5: Commit**

```bash
git add packages/domain
git commit -m "feat(domain): add device codes and document numbering"
```

---

### Task 4: الـ IDs وقيد سند الصرف (`ids.ts` و`posting.ts`)

**Files:**
- Create: `packages/domain/src/ids.ts`، `packages/domain/src/ids.test.ts`، `packages/domain/src/posting.ts`، `packages/domain/src/posting.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Consumes: `toMoney`، `addMoney`، `compareMoney` من Task 2.
- Produces:
  - `newId(): string`، `journalEntryId(documentId: string, postingVersion: number): string`، `journalLineId(entryId: string, lineNo: number): string`
  - `interface JournalLine { id: string; entryId: string; lineNo: number; account: string; projectId: string | null; debit: MoneyString; credit: MoneyString }`
  - `interface JournalEntry { id: string; documentId: string; postingVersion: number; entryDate: string; lines: JournalLine[] }`
  - `interface PaymentVoucherForPosting { id: string; docDate: string; amount: string; cashAccount: string; expenseAccount: string; projectId: string | null }`
  - `postPaymentVoucher(pv: PaymentVoucherForPosting, postingVersion?: number): JournalEntry`
  - `assertBalanced(entry: JournalEntry): void`، `class UnbalancedEntryError extends Error`

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`packages/domain/src/ids.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { journalEntryId, journalLineId, newId } from './ids';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DOC = '0193a0c4-0000-7000-8000-000000000001';

describe('ids', () => {
  it('creates v7 ids', () => {
    expect(newId()).toMatch(UUID_V7);
    expect(newId()).not.toBe(newId());
  });

  it('derives the same journal ids from the same inputs on any device', () => {
    expect(journalEntryId(DOC, 1)).toBe(journalEntryId(DOC, 1));
    expect(journalEntryId(DOC, 1)).toMatch(UUID_V5);
    expect(journalEntryId(DOC, 2)).not.toBe(journalEntryId(DOC, 1));
    const entryId = journalEntryId(DOC, 1);
    expect(journalLineId(entryId, 1)).not.toBe(journalLineId(entryId, 2));
  });
});
```

`packages/domain/src/posting.test.ts`:
```ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addMoney } from './money';
import { assertBalanced, postPaymentVoucher, UnbalancedEntryError, type JournalEntry } from './posting';

const pv = {
  id: '0193a0c4-0000-7000-8000-000000000001',
  docDate: '2026-11-28',
  amount: '48600',
  cashAccount: '1101-SITE-NAKHEEL',
  expenseAccount: '5201-LABOR',
  projectId: '0193a0c4-0000-7000-8000-0000000000aa',
};

describe('postPaymentVoucher', () => {
  it('debits the expense on the project and credits the cash box', () => {
    const entry = postPaymentVoucher(pv);
    expect(entry.documentId).toBe(pv.id);
    expect(entry.entryDate).toBe('2026-11-28');
    expect(entry.lines).toEqual([
      expect.objectContaining({ lineNo: 1, account: '5201-LABOR', projectId: pv.projectId, debit: '48600.00', credit: '0.00' }),
      expect.objectContaining({ lineNo: 2, account: '1101-SITE-NAKHEEL', projectId: null, debit: '0.00', credit: '48600.00' }),
    ]);
  });

  it('is deterministic, so two devices produce the identical entry', () => {
    expect(postPaymentVoucher(pv)).toEqual(postPaymentVoucher(pv));
  });

  it('rejects zero and negative amounts', () => {
    expect(() => postPaymentVoucher({ ...pv, amount: '0' })).toThrow();
    expect(() => postPaymentVoucher({ ...pv, amount: '-5' })).toThrow();
  });

  it('is balanced for any positive amount', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 99_999_999_999 }), (piastres) => {
        const digits = String(piastres).padStart(3, '0');
        const amount = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
        const entry = postPaymentVoucher({ ...pv, amount });
        expect(addMoney(...entry.lines.map((line) => line.debit))).toBe(addMoney(amount));
        expect(addMoney(...entry.lines.map((line) => line.credit))).toBe(addMoney(amount));
      }),
    );
  });
});

describe('assertBalanced', () => {
  it('throws for an unbalanced entry', () => {
    const good = postPaymentVoucher(pv);
    const bad: JournalEntry = { ...good, lines: [good.lines[0]!] };
    expect(() => assertBalanced(bad)).toThrow(UnbalancedEntryError);
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/domain test`
Expected: FAIL بـ `Failed to resolve import "./ids"` و`"./posting"`.

- [ ] **Step 3: ثبّت الباكدجات واكتب الكود**

Run:
```bash
pnpm --filter @engaz/domain add uuid
pnpm --filter @engaz/domain add -D fast-check
```

`packages/domain/src/ids.ts`:
```ts
import { v5 as uuidv5, v7 as uuidv7 } from 'uuid';

/** Namespace for every deterministic id in this product. Never change it: ids already stored depend on it. */
export const ENGAZ_NAMESPACE = '6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11';

export function newId(): string {
  return uuidv7();
}

export function journalEntryId(documentId: string, postingVersion: number): string {
  return uuidv5(`journal-entry:${documentId}:${postingVersion}`, ENGAZ_NAMESPACE);
}

export function journalLineId(entryId: string, lineNo: number): string {
  return uuidv5(`journal-line:${entryId}:${lineNo}`, ENGAZ_NAMESPACE);
}
```

`packages/domain/src/posting.ts`:
```ts
import { journalEntryId, journalLineId } from './ids';
import { addMoney, compareMoney, toMoney, type MoneyString } from './money';

export interface JournalLine {
  id: string;
  entryId: string;
  lineNo: number;
  account: string;
  projectId: string | null;
  debit: MoneyString;
  credit: MoneyString;
}

export interface JournalEntry {
  id: string;
  documentId: string;
  postingVersion: number;
  /** YYYY-MM-DD */
  entryDate: string;
  lines: JournalLine[];
}

export interface PaymentVoucherForPosting {
  id: string;
  docDate: string;
  amount: string;
  cashAccount: string;
  expenseAccount: string;
  projectId: string | null;
}

export class UnbalancedEntryError extends Error {}

export function assertBalanced(entry: JournalEntry): void {
  const debit = addMoney(...entry.lines.map((line) => line.debit));
  const credit = addMoney(...entry.lines.map((line) => line.credit));
  if (compareMoney(debit, credit) !== 0) {
    throw new UnbalancedEntryError(`Entry ${entry.id} is unbalanced: debit ${debit} != credit ${credit}`);
  }
}

export function postPaymentVoucher(pv: PaymentVoucherForPosting, postingVersion = 1): JournalEntry {
  const amount = toMoney(pv.amount);
  if (compareMoney(amount, '0.00') <= 0) throw new Error(`Voucher ${pv.id} amount must be positive`);
  const entryId = journalEntryId(pv.id, postingVersion);
  const entry: JournalEntry = {
    id: entryId,
    documentId: pv.id,
    postingVersion,
    entryDate: pv.docDate,
    lines: [
      { id: journalLineId(entryId, 1), entryId, lineNo: 1, account: pv.expenseAccount, projectId: pv.projectId, debit: amount, credit: '0.00' },
      { id: journalLineId(entryId, 2), entryId, lineNo: 2, account: pv.cashAccount, projectId: null, debit: '0.00', credit: amount },
    ],
  };
  assertBalanced(entry);
  return entry;
}
```

`packages/domain/src/index.ts`:
```ts
export * from './constants';
export * from './ids';
export * from './money';
export * from './numbering';
export * from './posting';
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/domain test && pnpm --filter @engaz/domain typecheck`
Expected: PASS لكل الاختبارات، والـ typecheck من غير أخطاء.

- [ ] **Step 5: Commit**

```bash
git add packages/domain pnpm-lock.yaml
git commit -m "feat(domain): add deterministic ids and payment voucher posting"
```

---

### Task 5: ملف المزامنة المشفّر (`packages/sync`)

**Files:**
- Create: `packages/sync/package.json`، `packages/sync/tsconfig.json`، `packages/sync/vitest.config.ts`، `packages/sync/src/types.ts`، `packages/sync/src/hex.ts`، `packages/sync/src/sync-file.ts`، `packages/sync/src/sync-file.test.ts`، `packages/sync/src/index.ts`

**Interfaces:**
- Produces:
  - `type CrudOpKind = 'PUT' | 'PATCH' | 'DELETE'`
  - `interface CrudOp { op: CrudOpKind; table: string; id: string; data?: Record<string, unknown> }`
  - `interface SyncFilePayload { v: 1; companyId: string; deviceId: string; exportedAt: string; ops: CrudOp[] }`
  - `encryptSyncFile(payload: SyncFilePayload, keyHex: string): string`
  - `decryptSyncFile(fileText: string, keyHex: string): SyncFilePayload`
  - `toHex(bytes: Uint8Array): string`، `fromHex(hex: string): Uint8Array`

- [ ] **Step 1: اعمل الـ package**

`packages/sync/package.json`:
```json
{
  "name": "@engaz/sync",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`packages/sync/tsconfig.json`:
```json
{ "extends": "../../tsconfig.base.json", "include": ["src"] }
```

`packages/sync/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

Run: `pnpm install && pnpm --filter @engaz/sync add @noble/ciphers`

- [ ] **Step 2: اكتب الاختبار الفاشل**

`packages/sync/src/sync-file.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { decryptSyncFile, encryptSyncFile, type SyncFilePayload } from './sync-file';

const key = 'ab'.repeat(32);
const payload: SyncFilePayload = {
  v: 1,
  companyId: '00000000-0000-4000-8000-000000000001',
  deviceId: '0193a0c4-0000-7000-8000-0000000000d1',
  exportedAt: '2026-11-29T10:00:00.000Z',
  ops: [{ op: 'PUT', table: 'payment_vouchers', id: '0193a0c4-0000-7000-8000-000000000001', data: { amount: '48600.00' } }],
};

describe('sync file', () => {
  it('round-trips the payload', () => {
    expect(decryptSyncFile(encryptSyncFile(payload, key), key)).toEqual(payload);
  });

  it('does not leak plaintext', () => {
    expect(encryptSyncFile(payload, key)).not.toContain('48600');
  });

  it('fails with the wrong key', () => {
    expect(() => decryptSyncFile(encryptSyncFile(payload, key), 'cd'.repeat(32))).toThrow();
  });

  it('fails when the file was tampered with', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const data = envelope.data!;
    const tampered = { ...envelope, data: (data[0] === '0' ? '1' : '0') + data.slice(1) };
    expect(() => decryptSyncFile(JSON.stringify(tampered), key)).toThrow();
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptSyncFile(payload, 'ab')).toThrow();
  });
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/sync test`
Expected: FAIL بـ `Failed to resolve import "./sync-file"`.

- [ ] **Step 4: اكتب الكود**

`packages/sync/src/types.ts`:
```ts
export type CrudOpKind = 'PUT' | 'PATCH' | 'DELETE';

/** One local write, as PowerSync queued it, ready to send to the API or to put in a sync file. */
export interface CrudOp {
  op: CrudOpKind;
  table: string;
  id: string;
  data?: Record<string, unknown>;
}
```

`packages/sync/src/hex.ts`:
```ts
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) throw new Error('Invalid hex string');
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}
```

`packages/sync/src/sync-file.ts`:
```ts
import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from './hex';
import type { CrudOp } from './types';

export interface SyncFilePayload {
  v: 1;
  companyId: string;
  deviceId: string;
  exportedAt: string;
  ops: CrudOp[];
}

interface SyncFileEnvelope {
  v: 1;
  alg: 'A256GCM';
  iv: string;
  data: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function keyBytes(keyHex: string): Uint8Array {
  const key = fromHex(keyHex);
  if (key.length !== 32) throw new Error('Sync file key must be 32 bytes');
  return key;
}

export function encryptSyncFile(payload: SyncFilePayload, keyHex: string): string {
  const key = keyBytes(keyHex);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = gcm(key, iv).encrypt(encoder.encode(JSON.stringify(payload)));
  const envelope: SyncFileEnvelope = { v: 1, alg: 'A256GCM', iv: toHex(iv), data: toHex(data) };
  return JSON.stringify(envelope);
}

export function decryptSyncFile(fileText: string, keyHex: string): SyncFilePayload {
  const envelope = JSON.parse(fileText) as SyncFileEnvelope;
  if (envelope.v !== 1 || envelope.alg !== 'A256GCM') throw new Error('Unsupported sync file');
  const plain = gcm(keyBytes(keyHex), fromHex(envelope.iv)).decrypt(fromHex(envelope.data));
  const payload = JSON.parse(decoder.decode(plain)) as SyncFilePayload;
  if (payload.v !== 1) throw new Error('Unsupported sync file payload');
  return payload;
}
```

`packages/sync/src/index.ts`:
```ts
export * from './hex';
export * from './sync-file';
export * from './types';
```

- [ ] **Step 5: شغّل الاختبار**

Run: `pnpm --filter @engaz/sync test && pnpm --filter @engaz/sync typecheck`
Expected: PASS، 5 اختبارات.

- [ ] **Step 6: Commit**

```bash
git add packages/sync pnpm-lock.yaml
git commit -m "feat(sync): add encrypted offline sync file format"
```

---
### Task 6: Docker المحلي (Postgres + PowerSync)

**Files:**
- Create: `infra/dev/docker-compose.yaml`، `infra/dev/.env.example`، `infra/dev/powersync/service.yaml`، `infra/dev/powersync/sync-config.yaml`

**Interfaces:**
- Produces: Postgres المصدر على `127.0.0.1:5433` بـ `wal_level=logical`، وPowerSync على `http://localhost:8080`، وملف `infra/dev/.env` فيه `DATABASE_URL` و`PS_JWT_SECRET_B64URL` و`SYNC_FILE_KEY_HEX` و`JWT_AUDIENCE=engaz-dev` و`POWERSYNC_URL` و`API_PORT` و`DEV_ROUTES_SECRET`. نفس ملف إعدادات PowerSync هيتستخدم في staging (Task 15).

- [ ] **Step 1: اكتب الملفات**

`infra/dev/docker-compose.yaml`:
```yaml
name: engaz-dev

services:
  pg-db:
    image: postgres:18
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${PG_USER}
      POSTGRES_PASSWORD: ${PG_PASSWORD}
      POSTGRES_DB: ${PG_DB}
    command: ["postgres", "-c", "wal_level=logical"]
    ports:
      - "127.0.0.1:${PG_PORT}:5432"
    volumes:
      - pg_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${PG_USER} -d ${PG_DB}"]
      interval: 5s
      timeout: 5s
      retries: 10

  pg-storage:
    image: postgres:18
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${PG_STORAGE_USER}
      POSTGRES_PASSWORD: ${PG_STORAGE_PASSWORD}
      POSTGRES_DB: ${PG_STORAGE_DB}
    volumes:
      - pg_storage_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${PG_STORAGE_USER} -d ${PG_STORAGE_DB}"]
      interval: 5s
      timeout: 5s
      retries: 10

  powersync:
    image: journeyapps/powersync-service:${POWERSYNC_TAG}
    restart: unless-stopped
    command: ["start", "-r", "unified"]
    depends_on:
      pg-db:
        condition: service_healthy
      pg-storage:
        condition: service_healthy
    environment:
      POWERSYNC_CONFIG_PATH: /config/service.yaml
      NODE_OPTIONS: --max-old-space-size=1000
      PS_DATA_SOURCE_URI: postgres://${PG_USER}:${PG_PASSWORD}@pg-db:5432/${PG_DB}
      PS_STORAGE_SOURCE_URI: postgres://${PG_STORAGE_USER}:${PG_STORAGE_PASSWORD}@pg-storage:5432/${PG_STORAGE_DB}
      PS_PORT: "8080"
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL}
    volumes:
      - ./powersync:/config:ro
    ports:
      - "127.0.0.1:${PS_PORT}:8080"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:8080/probes/liveness').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 5s
      timeout: 2s
      retries: 20

volumes:
  pg_data:
  pg_storage_data:
```

`infra/dev/powersync/service.yaml`:
```yaml
# yaml-language-server: $schema=https://unpkg.com/@powersync/service-schema@latest/json-schema/powersync-config.json

telemetry:
  disable_telemetry_sharing: true

replication:
  connections:
    - type: postgresql
      uri: !env PS_DATA_SOURCE_URI
      sslmode: disable

storage:
  type: postgresql
  uri: !env PS_STORAGE_SOURCE_URI
  sslmode: disable

port: !env PS_PORT

sync_config:
  path: sync-config.yaml

client_auth:
  audience: ["engaz-dev"]
  jwks:
    keys:
      - kty: oct
        alg: HS256
        k: !env PS_JWT_SECRET_B64URL
        kid: dev-key-1
```

`infra/dev/powersync/sync-config.yaml`:
```yaml
config:
  edition: 3

# M0: every device of the company gets all company rows. M1 narrows this per role.
streams:
  company_reference:
    auto_subscribe: true
    queries:
      - SELECT * FROM periods WHERE company_id = auth.parameter('company_id')
  company_documents:
    auto_subscribe: true
    queries:
      - SELECT * FROM payment_vouchers WHERE company_id = auth.parameter('company_id')
      - SELECT * FROM journal_entries WHERE company_id = auth.parameter('company_id')
      - SELECT * FROM journal_lines WHERE company_id = auth.parameter('company_id')
```

`infra/dev/.env.example`:
```
# Postgres (source data)
PG_USER=engaz
PG_PASSWORD=engaz_dev_password
PG_DB=engaz
PG_PORT=5433
# Postgres (PowerSync bucket storage)
PG_STORAGE_USER=powersync_storage
PG_STORAGE_PASSWORD=powersync_storage_dev_password
PG_STORAGE_DB=powersync_storage
# PowerSync
POWERSYNC_TAG=1.29.1
PS_PORT=8080
POWERSYNC_URL=http://localhost:8080
# HS256 secret shared by the API and PowerSync (base64url of 32 random bytes)
PS_JWT_SECRET_B64URL=generate-me
JWT_AUDIENCE=engaz-dev
# 32-byte hex key for offline sync files
SYNC_FILE_KEY_HEX=generate-me
# API
API_PORT=3000
DATABASE_URL=postgres://engaz:engaz_dev_password@localhost:5433/engaz
# When set, /api/dev/token requires the header x-dev-secret (staging sets it)
DEV_ROUTES_SECRET=
```

- [ ] **Step 2: اعمل `.env` بأسرار جديدة**

Run:
```bash
cp infra/dev/.env.example infra/dev/.env
sed -i '' "s|^PS_JWT_SECRET_B64URL=.*|PS_JWT_SECRET_B64URL=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')|" infra/dev/.env
sed -i '' "s|^SYNC_FILE_KEY_HEX=.*|SYNC_FILE_KEY_HEX=$(openssl rand -hex 32)|" infra/dev/.env
grep -c generate-me infra/dev/.env || true
```
Expected: آخر أمر بيطبع `0` (مفيش قيم `generate-me` فاضلة).

- [ ] **Step 3: شغّل الـ stack**

Run:
```bash
pnpm stack:up
docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env ps --format '{{.Service}}: {{.Status}}'
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8080/probes/liveness
```
Expected: `pg-db` و`pg-storage` حالتهم `(healthy)`، و`powersync` بقى `Up`، والـ curl بيطبع `200`. وارد تظهر أخطاء replication في لوج PowerSync لحد ما Task 7 يعمل الجداول والـ publication، وده طبيعي.

- [ ] **Step 4: Commit**

```bash
git add infra/dev/docker-compose.yaml infra/dev/.env.example infra/dev/powersync
git commit -m "chore(infra): add local Postgres + PowerSync stack"
```

---

### Task 7: الداتابيز (`packages/db`)

**Files:**
- Create: `packages/db/package.json`، `packages/db/tsconfig.json`، `packages/db/vitest.config.ts`، `packages/db/drizzle.config.ts`
- Create: `packages/db/src/schema.ts`، `packages/db/src/client-schema.ts`، `packages/db/src/index.ts`، `packages/db/src/schema.test.ts`
- Create: `packages/db/migrations/0000_init.sql` (بيتولد)، `packages/db/migrations/0001_powersync_publication.sql`، `packages/db/scripts/migrate.ts`

**Interfaces:**
- Consumes: لا شيء.
- Produces:
  - من `@engaz/db`: الجداول `devices`، `periods`، `paymentVouchers`، `journalEntries`، `journalLines`، `syncQuarantine`، والثابت `SYNCED_TABLES`، و`type Db`، و`createDb(databaseUrl: string): { db: Db; pool: pg.Pool }`، و`migrateDb(db: Db): Promise<void>`.
  - من `@engaz/db/client-schema`: `AppSchema`، `clientTables`، `LOCAL_ONLY_TABLES`، و`type Database`.
  - أعمدة الأجهزة snake_case: `payment_vouchers(company_id, device_id, doc_number, seq, status, doc_date, amount, cash_account, expense_account, project_id, memo, quarantine_reason, created_at)`، `journal_entries(company_id, document_id, posting_version, entry_date, created_at)`، `journal_lines(company_id, entry_id, line_no, account, project_id, debit, credit)`، `periods(company_id, year, month, status)`، `local_counters(key, value)`، `local_device(device_id, device_code, company_id, user_id, sync_file_key_hex)`.

- [ ] **Step 1: اعمل الـ package**

`packages/db/package.json`:
```json
{
  "name": "@engaz/db",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./client-schema": "./src/client-schema.ts"
  },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "tsx --env-file=../../infra/dev/.env scripts/migrate.ts"
  }
}
```

`packages/db/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "scripts"]
}
```

`packages/db/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

`packages/db/drizzle.config.ts`:
```ts
import { defineConfig } from 'drizzle-kit';

export default defineConfig({ dialect: 'postgresql', schema: './src/schema.ts', out: './migrations' });
```

Run:
```bash
pnpm install
pnpm --filter @engaz/db add drizzle-orm pg @powersync/common
pnpm --filter @engaz/db add -D drizzle-kit @types/pg @types/node tsx
```

- [ ] **Step 2: اكتب الاختبار الفاشل**

`packages/db/src/schema.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clientTables, LOCAL_ONLY_TABLES } from './client-schema';
import { SYNCED_TABLES } from './schema';

describe('schemas', () => {
  it('device tables are exactly the synced server tables plus local-only tables', () => {
    expect(Object.keys(clientTables).sort()).toEqual([...SYNCED_TABLES, ...LOCAL_ONLY_TABLES].sort());
  });

  it('publishes every synced table to PowerSync', () => {
    const sql = readFileSync(new URL('../migrations/0001_powersync_publication.sql', import.meta.url), 'utf8');
    for (const table of SYNCED_TABLES) expect(sql).toContain(table);
  });
});
```

Run: `pnpm --filter @engaz/db test`
Expected: FAIL بـ `Failed to resolve import "./client-schema"`.

- [ ] **Step 3: اكتب الـ schemas**

`packages/db/src/schema.ts`:
```ts
import { date, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** Tables replicated to devices through PowerSync. Must match migrations/0001_powersync_publication.sql. */
export const SYNCED_TABLES = ['periods', 'payment_vouchers', 'journal_entries', 'journal_lines'] as const;

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: text('user_id').notNull(),
    kind: text('kind').notNull(),
    code: text('code').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('devices_company_code_uq').on(t.companyId, t.code)],
);

export const periods = pgTable(
  'periods',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    year: integer('year').notNull(),
    month: integer('month').notNull(),
    status: text('status').notNull(),
  },
  (t) => [uniqueIndex('periods_company_year_month_uq').on(t.companyId, t.year, t.month)],
);

export const paymentVouchers = pgTable(
  'payment_vouchers',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    docNumber: text('doc_number'),
    seq: integer('seq'),
    status: text('status').notNull(),
    docDate: date('doc_date').notNull(),
    amount: numeric('amount', { precision: 18, scale: 2 }).notNull(),
    cashAccount: text('cash_account').notNull(),
    expenseAccount: text('expense_account').notNull(),
    projectId: uuid('project_id'),
    memo: text('memo'),
    quarantineReason: text('quarantine_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('payment_vouchers_company_doc_number_uq').on(t.companyId, t.docNumber)],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    documentId: uuid('document_id').notNull(),
    postingVersion: integer('posting_version').notNull(),
    entryDate: date('entry_date').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('journal_entries_document_version_uq').on(t.documentId, t.postingVersion)],
);

export const journalLines = pgTable('journal_lines', {
  id: uuid('id').primaryKey(),
  companyId: uuid('company_id').notNull(),
  entryId: uuid('entry_id').notNull().references(() => journalEntries.id),
  lineNo: integer('line_no').notNull(),
  account: text('account').notNull(),
  projectId: uuid('project_id'),
  debit: numeric('debit', { precision: 18, scale: 2 }).notNull(),
  credit: numeric('credit', { precision: 18, scale: 2 }).notNull(),
});

export const syncQuarantine = pgTable(
  'sync_quarantine',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    tableName: text('table_name').notNull(),
    rowId: text('row_id').notNull(),
    op: text('op').notNull(),
    payload: jsonb('payload').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sync_quarantine_dedupe_uq').on(t.deviceId, t.tableName, t.rowId, t.op, t.reason)],
);
```

`packages/db/src/client-schema.ts`:
```ts
import { column, Schema, Table } from '@powersync/common';

const payment_vouchers = new Table(
  {
    company_id: column.text,
    device_id: column.text,
    doc_number: column.text,
    seq: column.integer,
    status: column.text,
    doc_date: column.text,
    amount: column.text,
    cash_account: column.text,
    expense_account: column.text,
    project_id: column.text,
    memo: column.text,
    quarantine_reason: column.text,
    created_at: column.text,
  },
  { indexes: { by_status: ['status'] } },
);

const journal_entries = new Table(
  { company_id: column.text, document_id: column.text, posting_version: column.integer, entry_date: column.text, created_at: column.text },
  { indexes: { by_document: ['document_id'] } },
);

const journal_lines = new Table(
  {
    company_id: column.text,
    entry_id: column.text,
    line_no: column.integer,
    account: column.text,
    project_id: column.text,
    debit: column.text,
    credit: column.text,
  },
  { indexes: { by_entry: ['entry_id'] } },
);

const periods = new Table({ company_id: column.text, year: column.integer, month: column.integer, status: column.text });

/** Never uploaded and never synced down: per-installation state. */
const local_counters = new Table({ key: column.text, value: column.integer }, { localOnly: true, indexes: { by_key: ['key'] } });

const local_device = new Table(
  { device_id: column.text, device_code: column.text, company_id: column.text, user_id: column.text, sync_file_key_hex: column.text },
  { localOnly: true },
);

export const LOCAL_ONLY_TABLES = ['local_counters', 'local_device'] as const;

export const clientTables = { payment_vouchers, journal_entries, journal_lines, periods, local_counters, local_device };

export const AppSchema = new Schema(clientTables);

export type Database = (typeof AppSchema)['types'];
```

`packages/db/src/index.ts`:
```ts
import { fileURLToPath } from 'node:url';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema';

export * from './schema';

export type Db = NodePgDatabase<typeof schema>;

export function createDb(databaseUrl: string): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  return { db: drizzle({ client: pool, schema }), pool };
}

export async function migrateDb(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
}
```

- [ ] **Step 4: ولّد الـ migrations**

Run:
```bash
pnpm --filter @engaz/db exec drizzle-kit generate --name init
pnpm --filter @engaz/db exec drizzle-kit generate --custom --name powersync_publication
ls packages/db/migrations
```
Expected: `0000_init.sql` و`0001_powersync_publication.sql` وفولدر `meta`.

اكتب محتوى `packages/db/migrations/0001_powersync_publication.sql` (بدّل اللي اتولد بالكامل):
```sql
CREATE PUBLICATION powersync FOR TABLE periods, payment_vouchers, journal_entries, journal_lines;
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm --filter @engaz/db typecheck`
Expected: PASS، اختبارين.

- [ ] **Step 6: طبّق الـ migrations على الـ stack المحلي وتأكد إن PowerSync شاف الجداول**

`packages/db/scripts/migrate.ts`:
```ts
import { createDb, migrateDb } from '../src/index';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const { db, pool } = createDb(databaseUrl);
await migrateDb(db);
await pool.end();
console.log('migrations applied');
```

Run:
```bash
pnpm --filter @engaz/db db:migrate
docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env restart powersync
sleep 10
docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env logs --since 15s powersync | grep -iE "error|publication" || echo "no replication errors"
```
Expected: `migrations applied`، وبعدين `no replication errors`.

- [ ] **Step 7: Commit**

```bash
git add packages/db pnpm-lock.yaml
git commit -m "feat(db): add server and device schemas with PowerSync publication"
```

---

### Task 8: الـ API: التوكن وتسجيل الأجهزة

**Files:**
- Create: `apps/api/package.json`، `apps/api/tsconfig.json`، `apps/api/vitest.config.ts`
- Create: `apps/api/src/config.ts`، `apps/api/src/errors.ts`، `apps/api/src/auth.ts`، `apps/api/src/devices.ts`، `apps/api/src/app.ts`، `apps/api/src/server.ts`
- Create: `apps/api/src/routes/dev-token.ts`، `apps/api/src/routes/devices.ts`
- Create: `apps/api/test/helpers.ts`، `apps/api/test/devices.test.ts`

**Interfaces:**
- Consumes: `createDb`، `migrateDb`، `devices`، `type Db` من `@engaz/db`؛ `deviceCodeFor`، `newId`، `DEV_COMPANY_ID`، `type DeviceKind` من `@engaz/domain`.
- Produces:
  - `interface ApiConfig { databaseUrl: string; jwtSecretB64Url: string; jwtAudience: string; powersyncUrl: string; syncFileKeyHex: string; enableDevRoutes: boolean; devRoutesSecret: string | null }`، و`loadConfig(env?): ApiConfig`
  - `issueToken(cfg, claims: TokenClaims, ttlSeconds?): Promise<string>`، و`verifyToken(cfg, token): Promise<TokenClaims>`، و`requireAuth(request, cfg): Promise<TokenClaims>`، و`interface TokenClaims { sub: string; company_id: string }`
  - `interface ActiveDevice { id: string; code: string; companyId: string }`، و`registerDevice(db, input): Promise<ActiveDevice>`، و`loadActiveDevice(db, companyId, deviceId): Promise<ActiveDevice | null>`
  - `buildApp(deps: { db: Db; cfg: ApiConfig }): FastifyInstance`
  - الـ HTTP: `GET /api/health` ← `{ ok: true }` · `POST /api/dev/token` بـ `{ userId, companyId }` ← `{ token }` (بيتطلب header `x-dev-secret` لو `devRoutesSecret` متظبط) · `POST /api/devices/register` بـ `{ kind }` ← `{ deviceId, code, companyId, syncFileKeyHex }`
  - من `test/helpers.ts`: `testConfig`، `startTestEnv(): Promise<TestEnv>`، `tokenFor(app, userId, companyId?)`، `registerTestDevice(app, token, kind)`

- [ ] **Step 1: اعمل الـ package**

`apps/api/package.json`:
```json
{
  "name": "@engaz/api",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch --env-file=../../infra/dev/.env src/server.ts",
    "seed:dev": "tsx --env-file=../../infra/dev/.env scripts/seed-dev.ts",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`apps/api/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "test", "scripts"]
}
```

`apps/api/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['test/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 180_000, fileParallelism: false },
});
```

Run:
```bash
pnpm install
pnpm --filter @engaz/api add fastify @fastify/cors jose zod drizzle-orm pg "@engaz/db@workspace:*" "@engaz/domain@workspace:*" "@engaz/sync@workspace:*"
pnpm --filter @engaz/api add -D tsx @testcontainers/postgresql @types/pg @types/node
```

- [ ] **Step 2: اكتب مساعدات الاختبار والاختبار الفاشل**

`apps/api/test/helpers.ts`:
```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { createDb, migrateDb, type Db } from '@engaz/db';
import { DEV_COMPANY_ID, type DeviceKind } from '@engaz/domain';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../src/app';
import type { ApiConfig } from '../src/config';

export const testConfig: ApiConfig = {
  databaseUrl: 'set-by-testcontainers',
  jwtSecretB64Url: 'ZGV2LXNlY3JldC1kZXYtc2VjcmV0LWRldi1zZWNyZXQtMTI',
  jwtAudience: 'engaz-dev',
  powersyncUrl: 'http://localhost:8080',
  syncFileKeyHex: '11'.repeat(32),
  enableDevRoutes: true,
  devRoutesSecret: null,
};

export interface TestEnv {
  app: FastifyInstance;
  db: Db;
  pool: pg.Pool;
  container: StartedPostgreSqlContainer;
  stop: () => Promise<void>;
}

export async function startTestEnv(cfg: ApiConfig = testConfig): Promise<TestEnv> {
  const container = await new PostgreSqlContainer('postgres:18').start();
  const { db, pool } = createDb(container.getConnectionUri());
  await migrateDb(db);
  const app = buildApp({ db, cfg });
  await app.ready();
  return {
    app,
    db,
    pool,
    container,
    stop: async () => {
      await app.close();
      await pool.end();
      await container.stop();
    },
  };
}

export async function tokenFor(app: FastifyInstance, userId: string, companyId = DEV_COMPANY_ID): Promise<string> {
  const response = await app.inject({ method: 'POST', url: '/api/dev/token', payload: { userId, companyId } });
  return (response.json() as { token: string }).token;
}

export interface TestDevice {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export async function registerTestDevice(app: FastifyInstance, token: string, kind: DeviceKind): Promise<TestDevice> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/devices/register',
    headers: { authorization: `Bearer ${token}` },
    payload: { kind },
  });
  return response.json() as TestDevice;
}
```

`apps/api/test/devices.test.ts`:
```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb } from '@engaz/db';
import { buildApp } from '../src/app';
import { registerTestDevice, startTestEnv, testConfig, tokenFor, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('health', () => {
  it('answers ok', async () => {
    const response = await env.app.inject({ method: 'GET', url: '/api/health' });
    expect(response.json()).toEqual({ ok: true });
  });
});

describe('dev token', () => {
  it('requires x-dev-secret when a secret is configured', async () => {
    const { db, pool } = createDb('postgres://unused:unused@127.0.0.1:1/unused');
    const app = buildApp({ db, cfg: { ...testConfig, devRoutesSecret: 's3cret' } });
    const payload = { userId: 'u1', companyId: '00000000-0000-4000-8000-000000000001' };
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload })).statusCode).toBe(401);
    const ok = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': 's3cret' } });
    expect(ok.statusCode).toBe(200);
    await app.close();
    await pool.end();
  });
});

describe('device registration', () => {
  it('rejects requests without a token', async () => {
    const response = await env.app.inject({ method: 'POST', url: '/api/devices/register', payload: { kind: 'mobile' } });
    expect(response.statusCode).toBe(401);
  });

  it('assigns sequential codes per kind and never reuses them', async () => {
    const token = await tokenFor(env.app, 'eng-karim');
    expect((await registerTestDevice(env.app, token, 'mobile')).code).toBe('M01');
    expect((await registerTestDevice(env.app, token, 'mobile')).code).toBe('M02');
    expect((await registerTestDevice(env.app, token, 'desktop')).code).toBe('D01');
  });

  it('returns the sync file key used for offline exports', async () => {
    const token = await tokenFor(env.app, 'acc-mahmoud');
    expect((await registerTestDevice(env.app, token, 'web')).syncFileKeyHex).toHaveLength(64);
  });
});
```

Run: `pnpm --filter @engaz/api test`
Expected: FAIL بـ `Failed to resolve import "../src/app"`.

- [ ] **Step 3: اكتب الكود**

`apps/api/src/config.ts`:
```ts
export interface ApiConfig {
  databaseUrl: string;
  jwtSecretB64Url: string;
  jwtAudience: string;
  powersyncUrl: string;
  syncFileKeyHex: string;
  enableDevRoutes: boolean;
  devRoutesSecret: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  return {
    databaseUrl: required('DATABASE_URL'),
    jwtSecretB64Url: required('PS_JWT_SECRET_B64URL'),
    jwtAudience: env.JWT_AUDIENCE ?? 'engaz-dev',
    powersyncUrl: env.POWERSYNC_URL ?? 'http://localhost:8080',
    syncFileKeyHex: required('SYNC_FILE_KEY_HEX'),
    enableDevRoutes: env.NODE_ENV !== 'production',
    devRoutesSecret: env.DEV_ROUTES_SECRET || null,
  };
}
```

`apps/api/src/errors.ts`:
```ts
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
  ) {
    super(code);
  }
}
```

`apps/api/src/auth.ts`:
```ts
import type { FastifyRequest } from 'fastify';
import { base64url, jwtVerify, SignJWT } from 'jose';
import type { ApiConfig } from './config';
import { HttpError } from './errors';

export interface TokenClaims {
  sub: string;
  company_id: string;
}

type AuthConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience'>;

export async function issueToken(cfg: AuthConfig, claims: TokenClaims, ttlSeconds = 3600): Promise<string> {
  return new SignJWT({ company_id: claims.company_id })
    .setProtectedHeader({ alg: 'HS256', kid: 'dev-key-1' })
    .setSubject(claims.sub)
    .setAudience(cfg.jwtAudience)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(base64url.decode(cfg.jwtSecretB64Url));
}

export async function verifyToken(cfg: AuthConfig, token: string): Promise<TokenClaims> {
  const { payload } = await jwtVerify(token, base64url.decode(cfg.jwtSecretB64Url), { audience: cfg.jwtAudience });
  if (typeof payload.sub !== 'string' || typeof payload.company_id !== 'string') throw new HttpError(401, 'invalid_token');
  return { sub: payload.sub, company_id: payload.company_id };
}

export async function requireAuth(request: FastifyRequest, cfg: AuthConfig): Promise<TokenClaims> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'missing_token');
  try {
    return await verifyToken(cfg, header.slice('Bearer '.length));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(401, 'invalid_token');
  }
}
```

`apps/api/src/devices.ts`:
```ts
import { and, eq, isNull, sql } from 'drizzle-orm';
import { devices, type Db } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';

export interface ActiveDevice {
  id: string;
  code: string;
  companyId: string;
}

export async function registerDevice(db: Db, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<ActiveDevice> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.companyId} || ':' || ${input.kind}))`);
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(devices)
      .where(and(eq(devices.companyId, input.companyId), eq(devices.kind, input.kind)));
    const code = deviceCodeFor(input.kind, (rows[0]?.count ?? 0) + 1);
    const id = newId();
    await tx.insert(devices).values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code });
    return { id, code, companyId: input.companyId };
  });
}

export async function loadActiveDevice(db: Db, companyId: string, deviceId: string): Promise<ActiveDevice | null> {
  const rows = await db
    .select({ id: devices.id, code: devices.code, companyId: devices.companyId })
    .from(devices)
    .where(and(eq(devices.id, deviceId), eq(devices.companyId, companyId), isNull(devices.revokedAt)))
    .limit(1);
  return rows[0] ?? null;
}
```

`apps/api/src/routes/dev-token.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { issueToken } from '../auth';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';

const bodySchema = z.object({ userId: z.string().min(1), companyId: z.string().uuid() });

export function devTokenRoutes(app: FastifyInstance, deps: { cfg: ApiConfig }): void {
  app.post('/api/dev/token', async (request) => {
    if (deps.cfg.devRoutesSecret && request.headers['x-dev-secret'] !== deps.cfg.devRoutesSecret) {
      throw new HttpError(401, 'dev_secret_required');
    }
    const { userId, companyId } = bodySchema.parse(request.body);
    return { token: await issueToken(deps.cfg, { sub: userId, company_id: companyId }) };
  });
}
```

`apps/api/src/routes/devices.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { registerDevice } from '../devices';

const bodySchema = z.object({ kind: z.enum(['desktop', 'web', 'mobile']) });

export function devicesRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/devices/register', async (request) => {
    const claims = await requireAuth(request, deps.cfg);
    const { kind } = bodySchema.parse(request.body);
    const device = await registerDevice(deps.db, { companyId: claims.company_id, userId: claims.sub, kind });
    return { deviceId: device.id, code: device.code, companyId: device.companyId, syncFileKeyHex: deps.cfg.syncFileKeyHex };
  });
}
```

`apps/api/src/app.ts`:
```ts
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Db } from '@engaz/db';
import type { ApiConfig } from './config';
import { HttpError } from './errors';
import { devTokenRoutes } from './routes/dev-token';
import { devicesRoutes } from './routes/devices';

export function buildApp(deps: { db: Db; cfg: ApiConfig }): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 25 * 1024 * 1024 });
  void app.register(cors, { origin: true });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.code });
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  if (deps.cfg.enableDevRoutes) devTokenRoutes(app, deps);
  devicesRoutes(app, deps);
  return app;
}
```

`apps/api/src/server.ts`:
```ts
import { createDb } from '@engaz/db';
import { buildApp } from './app';
import { loadConfig } from './config';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
const app = buildApp({ db, cfg });
const port = Number(process.env.API_PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`api listening on http://localhost:${port}`);
```

- [ ] **Step 4: شغّل الاختبارات (Docker لازم يكون شغال)**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: PASS، 5 اختبارات.

- [ ] **Step 5: Commit**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): add dev tokens, health and device registration"
```

---

### Task 9: الـ API: استقبال المزامنة (`/api/sync/upload`)

> **ملاحظة التنفيذ:** الكود الفعلي (commits `011331f..114b763`) اختلف عن الكود اللي تحت: `sameBusinessContent` بيتجاهل الرقم والتسلسل لمسودة متعادة، و`ingestOps(db, ctx, ops: readonly unknown[])` بيفحص كل عملية لوحدها ويحجز الغلط (`invalid_payload`)، وكل عملية في savepoint مع `classifyDbError`، و`sanitizeForPg` قبل تسجيل الحجز، وفحص ملكية الصف (الشركة والجهاز) قبل الدمج، وحدود أدق للمبلغ والتسلسل والتاريخ. المرجع هو الكود.

**Files:**
- Create: `apps/api/src/ingest/types.ts`، `apps/api/src/ingest/vouchers.ts`، `apps/api/src/ingest/ingest.ts`، `apps/api/src/routes/sync-upload.ts`
- Modify: `apps/api/src/app.ts`
- Create: `apps/api/test/ingest.test.ts`

**Interfaces:**
- Consumes: `paymentVouchers`، `journalEntries`، `journalLines`، `periods`، `syncQuarantine` من `@engaz/db`؛ `formatDocNumber`، `postPaymentVoucher`، `toMoney`، `newId` من `@engaz/domain`؛ `loadActiveDevice` و`requireAuth` من Task 8.
- Produces:
  - `crudOpSchema`، `uploadBodySchema`، `type CrudOpInput`، `interface IngestContext { companyId: string; deviceId: string; deviceCode: string }`، `type ApplyResult = { kind: 'applied' } | { kind: 'quarantined'; reason: QuarantineReason }`
  - `ingestOps(db: Db, ctx: IngestContext, ops: CrudOpInput[]): Promise<{ applied: number; quarantined: number }>`
  - أسباب الحجز: `invalid_payload`، `company_mismatch`، `device_mismatch`، `immutable_document`، `bad_number`، `duplicate_number`، `period_closed`، `read_only_table`، `unknown_table`
  - الـ HTTP: `POST /api/sync/upload` بـ `{ deviceId, ops }` ← 200 `{ applied, quarantined }`، أو 403 `{ error: 'device_not_active' }`

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/ingest.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, syncQuarantine } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTestDevice, startTestEnv, tokenFor, type TestDevice, type TestEnv } from './helpers';

let env: TestEnv;
let token: string;
let device: TestDevice;

beforeAll(async () => {
  env = await startTestEnv();
  await env.db.insert(periods).values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
  ]);
  token = await tokenFor(env.app, 'eng-karim');
  device = await registerTestDevice(env.app, token, 'mobile');
});

afterAll(async () => {
  await env.stop();
});

function voucherData(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    company_id: DEV_COMPANY_ID,
    device_id: device.deviceId,
    doc_number: null,
    seq: null,
    status: 'draft',
    doc_date: '2026-11-28',
    amount: '48600.00',
    cash_account: '1101-SITE',
    expense_account: '5201-LABOR',
    project_id: null,
    memo: 'يوميات',
    ...overrides,
  };
}

async function upload(ops: unknown[], deviceId = device.deviceId) {
  return env.app.inject({
    method: 'POST',
    url: '/api/sync/upload',
    headers: { authorization: `Bearer ${token}` },
    payload: { deviceId, ops },
  });
}

describe('sync upload', () => {
  it('stores a draft, posts it, and stays idempotent when the same ops arrive twice', async () => {
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 1);
    const ops = [
      { op: 'PUT', table: 'payment_vouchers', id, data: voucherData() },
      { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: number, seq: 1 } },
    ];
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });

    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    const entries = await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id));
    expect(entries).toHaveLength(1);
    const lines = await env.db.select().from(journalLines).where(eq(journalLines.entryId, entries[0]!.id));
    lines.sort((a, b) => a.lineNo - b.lineNo);
    expect(lines.map((line) => [line.debit, line.credit])).toEqual([
      ['48600.00', '0.00'],
      ['0.00', '48600.00'],
    ]);
  });

  it('quarantines a posted voucher dated in a closed period and does not post it', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_date: '2026-10-30', doc_number: formatDocNumber('PV', device.code, 2026, 2), seq: 2 });
    expect((await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }])).json()).toEqual({ applied: 0, quarantined: 1 });

    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(0);
    const held = await env.db
      .select()
      .from(syncQuarantine)
      .where(and(eq(syncQuarantine.rowId, id), eq(syncQuarantine.reason, 'period_closed')));
    expect(held).toHaveLength(1);
  });

  it('quarantines a voucher whose number does not match the device series', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_number: 'PV-M99-2026-000003', seq: 3 });
    expect((await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }])).json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.quarantineReason).toBe('bad_number');
    expect(voucher?.docNumber).toBeNull();
  });

  it('quarantines rows that claim to come from another device and does not store them', async () => {
    const other = await registerTestDevice(env.app, token, 'mobile');
    const id = newId();
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ device_id: other.deviceId }) }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id))).toHaveLength(0);
  });

  it('refuses to change a posted voucher', async () => {
    const id = newId();
    const data = voucherData({ status: 'posted', doc_number: formatDocNumber('PV', device.code, 2026, 4), seq: 4 });
    await upload([{ op: 'PUT', table: 'payment_vouchers', id, data }]);
    const response = await upload([{ op: 'PATCH', table: 'payment_vouchers', id, data: { amount: '1.00' } }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.amount).toBe('48600.00');
  });

  it('ignores client journal rows because the server recomputes postings', async () => {
    const response = await upload([{ op: 'PUT', table: 'journal_entries', id: newId(), data: { document_id: newId() } }]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 0 });
  });

  it('holds writes to read-only tables', async () => {
    const response = await upload([{ op: 'PATCH', table: 'periods', id: newId(), data: { status: 'open' } }]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
  });

  it('rejects uploads from unknown devices with 403', async () => {
    expect((await upload([], newId())).statusCode).toBe(403);
  });
});
```

Run: `pnpm --filter @engaz/api test`
Expected: FAIL، والـ upload بيرجع 404 (الـ route مش موجود).

- [ ] **Step 2: اكتب الأنواع**

`apps/api/src/ingest/types.ts`:
```ts
import { toMoney } from '@engaz/domain';
import { z } from 'zod';

export const crudOpSchema = z.object({
  op: z.enum(['PUT', 'PATCH', 'DELETE']),
  table: z.string().min(1),
  id: z.string().uuid(),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const uploadBodySchema = z.object({
  deviceId: z.string().uuid(),
  ops: z.array(crudOpSchema).max(1000),
});

export type CrudOpInput = z.infer<typeof crudOpSchema>;

export const voucherRowSchema = z.object({
  company_id: z.string().uuid(),
  device_id: z.string().uuid(),
  doc_number: z.string().nullish().transform((value) => value ?? null),
  seq: z.number().int().positive().nullish().transform((value) => value ?? null),
  status: z.enum(['draft', 'posted']),
  doc_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/).transform((value) => toMoney(value)),
  cash_account: z.string().min(1),
  expense_account: z.string().min(1),
  project_id: z.string().uuid().nullish().transform((value) => value ?? null),
  memo: z.string().nullish().transform((value) => value ?? null),
});

export type VoucherRow = z.infer<typeof voucherRowSchema>;

export interface IngestContext {
  companyId: string;
  deviceId: string;
  deviceCode: string;
}

export type QuarantineReason =
  | 'invalid_payload'
  | 'company_mismatch'
  | 'device_mismatch'
  | 'immutable_document'
  | 'bad_number'
  | 'duplicate_number'
  | 'period_closed'
  | 'read_only_table'
  | 'unknown_table';

export type ApplyResult = { kind: 'applied' } | { kind: 'quarantined'; reason: QuarantineReason };
```

- [ ] **Step 3: اكتب قواعد سند الصرف**

`apps/api/src/ingest/vouchers.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, type Db } from '@engaz/db';
import { formatDocNumber, postPaymentVoucher, type JournalEntry } from '@engaz/domain';
import { voucherRowSchema, type ApplyResult, type CrudOpInput, type IngestContext, type VoucherRow } from './types';

export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

type StoredVoucher = Omit<VoucherRow, 'status'> & { status: string };

const BUSINESS_FIELDS = [
  'company_id', 'device_id', 'doc_number', 'seq', 'doc_date', 'amount', 'cash_account', 'expense_account', 'project_id', 'memo',
] as const;

function fromDb(row: typeof paymentVouchers.$inferSelect): StoredVoucher {
  return {
    company_id: row.companyId,
    device_id: row.deviceId,
    doc_number: row.docNumber,
    seq: row.seq,
    status: row.status,
    doc_date: row.docDate,
    amount: row.amount,
    cash_account: row.cashAccount,
    expense_account: row.expenseAccount,
    project_id: row.projectId,
    memo: row.memo,
  };
}

function sameBusinessContent(stored: StoredVoucher, incoming: VoucherRow): boolean {
  return BUSINESS_FIELDS.every((field) => String(stored[field] ?? '') === String(incoming[field] ?? ''));
}

async function upsertVoucher(tx: Tx, id: string, row: VoucherRow, quarantineReason: string | null): Promise<void> {
  const fields = {
    companyId: row.company_id,
    deviceId: row.device_id,
    docNumber: row.doc_number,
    seq: row.seq,
    status: quarantineReason ? 'quarantined' : row.status,
    docDate: row.doc_date,
    amount: row.amount,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
    memo: row.memo,
    quarantineReason,
  };
  await tx.insert(paymentVouchers).values({ id, ...fields }).onConflictDoUpdate({ target: paymentVouchers.id, set: fields });
}

async function insertEntry(tx: Tx, companyId: string, entry: JournalEntry): Promise<void> {
  await tx
    .insert(journalEntries)
    .values({ id: entry.id, companyId, documentId: entry.documentId, postingVersion: entry.postingVersion, entryDate: entry.entryDate })
    .onConflictDoNothing();
  await tx
    .insert(journalLines)
    .values(
      entry.lines.map((line) => ({
        id: line.id,
        companyId,
        entryId: line.entryId,
        lineNo: line.lineNo,
        account: line.account,
        projectId: line.projectId,
        debit: line.debit,
        credit: line.credit,
      })),
    )
    .onConflictDoNothing();
}

export async function applyVoucherOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  const [existingRow] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, op.id)).limit(1);
  const existing = existingRow ? fromDb(existingRow) : null;

  if (op.op === 'DELETE') {
    if (!existing) return { kind: 'applied' };
    if (existing.device_id !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
    if (existing.status !== 'draft') return { kind: 'quarantined', reason: 'immutable_document' };
    await tx.delete(paymentVouchers).where(eq(paymentVouchers.id, op.id));
    return { kind: 'applied' };
  }

  const parsed = voucherRowSchema.safeParse({ ...(existing ?? {}), ...(op.data ?? {}) });
  if (!parsed.success) return { kind: 'quarantined', reason: 'invalid_payload' };
  const row = parsed.data;

  if (row.company_id !== ctx.companyId) return { kind: 'quarantined', reason: 'company_mismatch' };
  if (row.device_id !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
  if (existing && existing.status !== 'draft') {
    return sameBusinessContent(existing, row) ? { kind: 'applied' } : { kind: 'quarantined', reason: 'immutable_document' };
  }

  if (row.status === 'draft') {
    await upsertVoucher(tx, op.id, row, null);
    return { kind: 'applied' };
  }

  const [year, month] = row.doc_date.split('-').map(Number) as [number, number];
  if (row.seq === null || row.doc_number !== formatDocNumber('PV', ctx.deviceCode, year, row.seq)) {
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'bad_number');
    return { kind: 'quarantined', reason: 'bad_number' };
  }

  const [duplicate] = await tx
    .select({ id: paymentVouchers.id })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.companyId, ctx.companyId), eq(paymentVouchers.docNumber, row.doc_number)))
    .limit(1);
  if (duplicate && duplicate.id !== op.id) {
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'duplicate_number');
    return { kind: 'quarantined', reason: 'duplicate_number' };
  }

  const [period] = await tx
    .select({ status: periods.status })
    .from(periods)
    .where(and(eq(periods.companyId, ctx.companyId), eq(periods.year, year), eq(periods.month, month)))
    .limit(1);
  if (period?.status === 'closed') {
    await upsertVoucher(tx, op.id, row, 'period_closed');
    return { kind: 'quarantined', reason: 'period_closed' };
  }

  await upsertVoucher(tx, op.id, row, null);
  const entry = postPaymentVoucher({
    id: op.id,
    docDate: row.doc_date,
    amount: row.amount,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
  });
  await insertEntry(tx, ctx.companyId, entry);
  return { kind: 'applied' };
}
```

- [ ] **Step 4: اكتب الـ ingest والـ route**

`apps/api/src/ingest/ingest.ts`:
```ts
import { syncQuarantine, type Db } from '@engaz/db';
import { newId } from '@engaz/domain';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';
import { applyVoucherOp, type Tx } from './vouchers';

async function applyOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  switch (op.table) {
    case 'payment_vouchers':
      return applyVoucherOp(tx, ctx, op);
    case 'journal_entries':
    case 'journal_lines':
      // The server recomputes postings from documents; deterministic ids make the rows identical.
      return { kind: 'applied' };
    case 'periods':
      return { kind: 'quarantined', reason: 'read_only_table' };
    default:
      return { kind: 'quarantined', reason: 'unknown_table' };
  }
}

export async function ingestOps(db: Db, ctx: IngestContext, ops: CrudOpInput[]): Promise<{ applied: number; quarantined: number }> {
  return db.transaction(async (tx) => {
    let applied = 0;
    let quarantined = 0;
    for (const op of ops) {
      const result = await applyOp(tx, ctx, op);
      if (result.kind === 'applied') {
        applied += 1;
        continue;
      }
      quarantined += 1;
      await tx
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: op.table,
          rowId: op.id,
          op: op.op,
          payload: op.data ?? {},
          reason: result.reason,
        })
        .onConflictDoNothing();
    }
    return { applied, quarantined };
  });
}
```

`apps/api/src/routes/sync-upload.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import type { Db } from '@engaz/db';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';
import { uploadBodySchema } from '../ingest/types';

export function syncUploadRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/upload', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const body = uploadBodySchema.parse(request.body);
    const device = await loadActiveDevice(deps.db, claims.company_id, body.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, body.ops);
  });
}
```

في `apps/api/src/app.ts` ضيف الـ import وسطر التسجيل بعد `devicesRoutes(app, deps);`:
```ts
import { syncUploadRoutes } from './routes/sync-upload';
```
```ts
  syncUploadRoutes(app, deps);
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: PASS لكل الاختبارات (13).

- [ ] **Step 6: Commit**

```bash
git add apps/api
git commit -m "feat(api): ingest uploads with server-side posting and quarantine"
```

---

### Task 10: الـ API: استيراد ملف المزامنة + بيانات التطوير + التشغيل

> **ملاحظة التنفيذ:** بسبب تعديلات Task 9، الـ route بيبعت `payload.ops` لـ `ingestOps` مباشرة من غير `z.array(crudOpSchema).parse`.

**Files:**
- Create: `apps/api/src/routes/sync-import.ts`، `apps/api/scripts/seed-dev.ts`، `apps/api/test/sync-import.test.ts`
- Modify: `apps/api/src/app.ts`

**Interfaces:**
- Consumes: `decryptSyncFile`، `encryptSyncFile` من `@engaz/sync`؛ `ingestOps`، `crudOpSchema` من Task 9.
- Produces: `POST /api/sync/import-file` بـ `{ file }` ← 200 `{ applied, quarantined }`، أو 400 `{ error: 'invalid_sync_file' }`، أو 403. وسكريبت `pnpm --filter @engaz/api seed:dev` بيعمل فترات 2026-10 (مقفولة) و2026-11 و2026-12 (مفتوحة) لـ `DEV_COMPANY_ID`.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/sync-import.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { journalEntries } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerTestDevice, startTestEnv, testConfig, tokenFor, type TestDevice, type TestEnv } from './helpers';

let env: TestEnv;
let engineerToken: string;
let accountantToken: string;
let device: TestDevice;

beforeAll(async () => {
  env = await startTestEnv();
  engineerToken = await tokenFor(env.app, 'eng-sami');
  accountantToken = await tokenFor(env.app, 'acc-mahmoud');
  device = await registerTestDevice(env.app, engineerToken, 'mobile');
});

afterAll(async () => {
  await env.stop();
});

function postedVoucherOps(id: string): CrudOp[] {
  return [
    {
      op: 'PUT',
      table: 'payment_vouchers',
      id,
      data: {
        company_id: DEV_COMPANY_ID,
        device_id: device.deviceId,
        doc_number: formatDocNumber('PV', device.code, 2026, 1),
        seq: 1,
        status: 'posted',
        doc_date: '2026-11-20',
        amount: '1250.50',
        cash_account: '1101-SITE',
        expense_account: '5101-MATERIALS',
        project_id: null,
        memo: 'from a site without internet',
      },
    },
  ];
}

function fileFor(ops: CrudOp[], keyHex = testConfig.syncFileKeyHex): string {
  return encryptSyncFile({ v: 1, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops }, keyHex);
}

describe('sync file import', () => {
  it('applies ops from a file and stays idempotent when the same ops later arrive online', async () => {
    const id = newId();
    const ops = postedVoucherOps(id);
    const imported = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor(ops) },
    });
    expect(imported.json()).toEqual({ applied: 1, quarantined: 0 });

    const online = await env.app.inject({
      method: 'POST',
      url: '/api/sync/upload',
      headers: { authorization: `Bearer ${engineerToken}` },
      payload: { deviceId: device.deviceId, ops },
    });
    expect(online.json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(1);
  });

  it('rejects files encrypted with another key', async () => {
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor(postedVoucherOps(newId()), '22'.repeat(32)) },
    });
    expect(response.statusCode).toBe(400);
  });
});
```

Run: `pnpm --filter @engaz/api test`
Expected: FAIL، والاستيراد بيرجع 404.

- [ ] **Step 2: اكتب الـ route**

`apps/api/src/routes/sync-import.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { decryptSyncFile, type SyncFilePayload } from '@engaz/sync';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';
import { crudOpSchema } from '../ingest/types';

const bodySchema = z.object({ file: z.string().min(1) });

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deps.cfg.syncFileKeyHex);
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    if (payload.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    const device = await loadActiveDevice(deps.db, claims.company_id, payload.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    const ops = z.array(crudOpSchema).parse(payload.ops);
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, ops);
  });
}
```

في `apps/api/src/app.ts` ضيف الـ import وسطر التسجيل بعد `syncUploadRoutes(app, deps);`:
```ts
import { syncImportRoutes } from './routes/sync-import';
```
```ts
  syncImportRoutes(app, deps);
```

- [ ] **Step 3: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: PASS لكل الاختبارات (15).

- [ ] **Step 4: سكريبت بيانات التطوير وتشغيل الـ API محلي**

`apps/api/scripts/seed-dev.ts`:
```ts
import { createDb, periods } from '@engaz/db';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const { db, pool } = createDb(databaseUrl);
await db
  .insert(periods)
  .values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 12, status: 'open' },
  ])
  .onConflictDoNothing();
await pool.end();
console.log('dev periods seeded');
```

Run (الـ stack شغال من Task 6):
```bash
pnpm --filter @engaz/api seed:dev
pnpm --filter @engaz/api dev
```
Expected: `dev periods seeded`، وبعدين `api listening on http://localhost:3000`. سيب الـ API شغال في terminal لوحده.

في terminal تاني:
```bash
curl -s http://localhost:3000/api/health
TOKEN=$(curl -s -X POST http://localhost:3000/api/dev/token -H 'content-type: application/json' -d '{"userId":"smoke","companyId":"00000000-0000-4000-8000-000000000001"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
curl -s -X POST http://localhost:3000/api/devices/register -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d '{"kind":"desktop"}'
```
Expected: `{"ok":true}`، وبعدين JSON فيه `"code":"D01"`.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): import encrypted sync files and seed dev periods"
```

---
### Task 11: طبقة البيانات على الجهاز (`packages/data`)

**Files:**
- Create: `packages/data/package.json`، `packages/data/tsconfig.json`، `packages/data/vitest.config.ts`
- Create: `packages/data/src/crud.ts`، `packages/data/src/connector.ts`، `packages/data/src/device.ts`، `packages/data/src/vouchers.ts`، `packages/data/src/export.ts`، `packages/data/src/queries.ts`، `packages/data/src/api-client.ts`، `packages/data/src/index.ts`
- Create: `packages/data/test/helpers.ts`، `packages/data/test/vouchers.test.ts`، `packages/data/test/connector.test.ts`

**Interfaces:**
- Consumes: `AppSchema` من `@engaz/db/client-schema`؛ `newId`، `toMoney`، `addMoney`، `counterKey`، `formatDocNumber`، `postPaymentVoucher`، `type MoneyString` من `@engaz/domain`؛ `encryptSyncFile`، `type CrudOp` من `@engaz/sync`.
- Produces (من `@engaz/data`):
  - `toCrudOps(entries: CrudEntry[]): CrudOp[]`
  - `class EngazConnector implements PowerSyncBackendConnector`، و`interface ConnectorOptions { apiUrl: string; powersyncUrl: string; getToken: () => Promise<string>; getDeviceId: () => Promise<string>; fetchImpl?: typeof fetch }`
  - `interface LocalDevice { deviceId: string; deviceCode: string; companyId: string; userId: string; syncFileKeyHex: string }`، و`saveLocalDevice(db, device)`، و`getLocalDevice(db): Promise<LocalDevice | null>`، و`requireLocalDevice(db): Promise<LocalDevice>`
  - `interface DraftVoucherInput { docDate: string; amount: string; cashAccount: string; expenseAccount: string; projectId: string | null; memo: string | null }`، و`createDraftVoucher(db, input): Promise<string>`، و`finalizeVoucher(db, voucherId, hooks?: FinalizeHooks): Promise<string>`، و`class PeriodClosedError`
  - `exportPendingOps(db, limit?): Promise<CrudOp[]>`، و`buildSyncFile(db, now?): Promise<string>`
  - `VOUCHERS_SQL`، و`interface VoucherListRow`، و`trialBalance(db): Promise<{ debit: MoneyString; credit: MoneyString }>`
  - `createApiClient(baseUrl, options?: { devSecret?: string | null; fetchImpl?: typeof fetch }): ApiClient` فيه `devToken(userId, companyId)` و`registerDevice(token, kind)` و`upload(token, deviceId, ops)` و`importSyncFile(token, file)`
  - كل الدوال بتاخد `db: AbstractPowerSyncDatabase`، فبتشتغل على Node وWeb وReact Native.

- [ ] **Step 1: اعمل الـ package**

`packages/data/package.json`:
```json
{
  "name": "@engaz/data",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": { ".": "./src/index.ts" },
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`packages/data/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "test"]
}
```

`packages/data/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['test/**/*.test.ts'], testTimeout: 30_000 } });
```

Run:
```bash
pnpm install
pnpm --filter @engaz/data add @powersync/common "@engaz/domain@workspace:*" "@engaz/db@workspace:*" "@engaz/sync@workspace:*"
pnpm --filter @engaz/data add -D @powersync/node better-sqlite3 @types/node
```

- [ ] **Step 2: اكتب الاختبارات الفاشلة**

`packages/data/test/helpers.ts`:
```ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/node';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID } from '@engaz/domain';
import { saveLocalDevice } from '../src/device';

export async function openTestDb(): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'test.db', dbLocation: mkdtempSync(join(tmpdir(), 'engaz-ps-')) },
  });
  await db.init();
  return db;
}

export async function openRegisteredDb(deviceCode = 'M01'): Promise<PowerSyncDatabase> {
  const db = await openTestDb();
  await saveLocalDevice(db, {
    deviceId: '0193a0c4-0000-7000-8000-0000000000d1',
    deviceCode,
    companyId: DEV_COMPANY_ID,
    userId: 'eng-karim',
    syncFileKeyHex: '22'.repeat(32),
  });
  return db;
}

export const voucherInput = {
  docDate: '2026-11-28',
  amount: '48600',
  cashAccount: '1101-SITE',
  expenseAccount: '5201-LABOR',
  projectId: null,
  memo: 'يوميات',
};
```

`packages/data/test/vouchers.test.ts`:
```ts
import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { decryptSyncFile } from '@engaz/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSyncFile, exportPendingOps } from '../src/export';
import { trialBalance } from '../src/queries';
import { createDraftVoucher, finalizeVoucher, PeriodClosedError } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

let db: PowerSyncDatabase | undefined;

afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe('vouchers on the device', () => {
  it('numbers vouchers per device without gaps', async () => {
    db = await openRegisteredDb('M03');
    const first = await createDraftVoucher(db, voucherInput);
    const second = await createDraftVoucher(db, voucherInput);
    expect(await finalizeVoucher(db, first)).toBe('PV-M03-2026-000001');
    expect(await finalizeVoucher(db, second)).toBe('PV-M03-2026-000002');
  });

  it('posts a balanced entry locally', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    expect(await trialBalance(db)).toEqual({ debit: '48600.00', credit: '48600.00' });
  });

  it('leaves no gap when finalizing crashes midway', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    const crash = () => {
      throw new Error('simulated crash');
    };
    await expect(finalizeVoucher(db, id, { afterCounterIncrement: crash })).rejects.toThrow('simulated crash');
    const row = await db.get<{ status: string }>('SELECT status FROM payment_vouchers WHERE id = ?', [id]);
    expect(row.status).toBe('draft');
    expect(await finalizeVoucher(db, id)).toBe('PV-M01-2026-000001');
  });

  it('refuses to finalize into a period this device knows is closed', async () => {
    db = await openRegisteredDb();
    await db.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [
      newId(), DEV_COMPANY_ID, 2026, 10, 'closed',
    ]);
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });

  it('exports pending ops without local-only tables', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const ops = await exportPendingOps(db);
    expect(new Set(ops.map((op) => op.table))).toEqual(new Set(['payment_vouchers', 'journal_entries', 'journal_lines']));
  });

  it('builds an encrypted sync file for this device', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const payload = decryptSyncFile(await buildSyncFile(db), '22'.repeat(32));
    expect(payload.deviceId).toBe('0193a0c4-0000-7000-8000-0000000000d1');
    expect(payload.ops).toHaveLength(1);
  });
});
```

`packages/data/test/connector.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { EngazConnector } from '../src/connector';
import { createDraftVoucher } from '../src/vouchers';
import { openRegisteredDb, voucherInput } from './helpers';

function connectorReturning(status: number) {
  const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    return new Response(JSON.stringify({ applied: 1, quarantined: 0 }), { status });
  });
  const connector = new EngazConnector({
    apiUrl: 'http://api.test',
    powersyncUrl: 'http://ps.test',
    getToken: async () => 'token-1',
    getDeviceId: async () => 'device-1',
    fetchImpl,
  });
  return { connector, fetchImpl };
}

describe('EngazConnector', () => {
  it('uploads one local transaction and completes it on 2xx', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const { connector, fetchImpl } = connectorReturning(200);
    await connector.uploadData(db);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(String(url)).toBe('http://api.test/api/sync/upload');
    const body = JSON.parse(String(init?.body)) as { deviceId: string; ops: { op: string; table: string }[] };
    expect(body.deviceId).toBe('device-1');
    expect(body.ops[0]).toMatchObject({ op: 'PUT', table: 'payment_vouchers' });
    expect(await db.getNextCrudTransaction()).toBeNull();
    await db.close();
  });

  it('keeps the transaction queued when the server fails', async () => {
    const db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const { connector } = connectorReturning(503);
    await expect(connector.uploadData(db)).rejects.toThrow('HTTP 503');
    expect(await db.getNextCrudTransaction()).not.toBeNull();
    await db.close();
  });

  it('returns the PowerSync endpoint and token as credentials', async () => {
    const { connector } = connectorReturning(200);
    await expect(connector.fetchCredentials()).resolves.toEqual({ endpoint: 'http://ps.test', token: 'token-1' });
  });
});
```

Run: `pnpm --filter @engaz/data test`
Expected: FAIL بـ `Failed to resolve import "../src/device"`.

- [ ] **Step 3: اكتب الكود**

`packages/data/src/crud.ts`:
```ts
import type { CrudEntry } from '@powersync/common';
import type { CrudOp } from '@engaz/sync';

export function toCrudOps(entries: CrudEntry[]): CrudOp[] {
  return entries.map((entry) => ({
    op: entry.op as CrudOp['op'],
    table: entry.table,
    id: entry.id,
    ...(entry.opData ? { data: entry.opData } : {}),
  }));
}
```

`packages/data/src/connector.ts`:
```ts
import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import { toCrudOps } from './crud';

export interface ConnectorOptions {
  apiUrl: string;
  powersyncUrl: string;
  getToken: () => Promise<string>;
  getDeviceId: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

export class EngazConnector implements PowerSyncBackendConnector {
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: ConnectorOptions) {
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
  }

  async fetchCredentials(): Promise<PowerSyncCredentials> {
    return { endpoint: this.options.powersyncUrl, token: await this.options.getToken() };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;
    const response = await this.fetchImpl(`${this.options.apiUrl}/api/sync/upload`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${await this.options.getToken()}` },
      body: JSON.stringify({ deviceId: await this.options.getDeviceId(), ops: toCrudOps(transaction.crud) }),
    });
    // The API stores or quarantines every op and answers 2xx; anything else is transient, so PowerSync retries.
    if (!response.ok) throw new Error(`Upload failed with HTTP ${response.status}`);
    await transaction.complete();
  }
}
```

`packages/data/src/device.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { newId } from '@engaz/domain';

export interface LocalDevice {
  deviceId: string;
  deviceCode: string;
  companyId: string;
  userId: string;
  syncFileKeyHex: string;
}

interface LocalDeviceRow {
  device_id: string;
  device_code: string;
  company_id: string;
  user_id: string;
  sync_file_key_hex: string;
}

export async function saveLocalDevice(db: AbstractPowerSyncDatabase, device: LocalDevice): Promise<void> {
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM local_device');
    await tx.execute(
      'INSERT INTO local_device (id, device_id, device_code, company_id, user_id, sync_file_key_hex) VALUES (?, ?, ?, ?, ?, ?)',
      [newId(), device.deviceId, device.deviceCode, device.companyId, device.userId, device.syncFileKeyHex],
    );
  });
}

export async function getLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice | null> {
  const row = await db.getOptional<LocalDeviceRow>(
    'SELECT device_id, device_code, company_id, user_id, sync_file_key_hex FROM local_device LIMIT 1',
  );
  if (!row) return null;
  return {
    deviceId: row.device_id,
    deviceCode: row.device_code,
    companyId: row.company_id,
    userId: row.user_id,
    syncFileKeyHex: row.sync_file_key_hex,
  };
}

export async function requireLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const device = await getLocalDevice(db);
  if (!device) throw new Error('This installation has no registered device yet');
  return device;
}
```

`packages/data/src/vouchers.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { counterKey, formatDocNumber, newId, postPaymentVoucher, toMoney } from '@engaz/domain';
import { requireLocalDevice } from './device';

export interface DraftVoucherInput {
  docDate: string;
  amount: string;
  cashAccount: string;
  expenseAccount: string;
  projectId: string | null;
  memo: string | null;
}

export interface FinalizeHooks {
  /** Test seam: runs inside the transaction right after the counter moves. */
  afterCounterIncrement?: () => void;
}

export class PeriodClosedError extends Error {}

interface VoucherRow {
  id: string;
  company_id: string;
  status: string;
  doc_date: string;
  amount: string;
  cash_account: string;
  expense_account: string;
  project_id: string | null;
}

export async function createDraftVoucher(db: AbstractPowerSyncDatabase, input: DraftVoucherInput): Promise<string> {
  const device = await requireLocalDevice(db);
  const id = newId();
  await db.execute(
    `INSERT INTO payment_vouchers
       (id, company_id, device_id, doc_number, seq, status, doc_date, amount, cash_account, expense_account, project_id, memo, created_at)
     VALUES (?, ?, ?, NULL, NULL, 'draft', ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      device.companyId,
      device.deviceId,
      input.docDate,
      toMoney(input.amount),
      input.cashAccount,
      input.expenseAccount,
      input.projectId,
      input.memo,
      new Date().toISOString(),
    ],
  );
  return id;
}

/** Gives the draft its official number and posts its entry, all in one local transaction. */
export async function finalizeVoucher(db: AbstractPowerSyncDatabase, voucherId: string, hooks: FinalizeHooks = {}): Promise<string> {
  const device = await requireLocalDevice(db);
  return db.writeTransaction(async (tx) => {
    const voucher = await tx.get<VoucherRow>(
      'SELECT id, company_id, status, doc_date, amount, cash_account, expense_account, project_id FROM payment_vouchers WHERE id = ?',
      [voucherId],
    );
    if (voucher.status !== 'draft') throw new Error(`Voucher ${voucherId} is not a draft`);
    const [year, month] = voucher.doc_date.split('-').map(Number) as [number, number];

    const period = await tx.getOptional<{ status: string }>(
      'SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?',
      [voucher.company_id, year, month],
    );
    if (period?.status === 'closed') throw new PeriodClosedError(`Period ${year}-${month} is closed`);

    const key = counterKey('PV', year);
    const counter = await tx.getOptional<{ id: string; value: number }>('SELECT id, value FROM local_counters WHERE key = ?', [key]);
    const seq = (counter?.value ?? 0) + 1;
    if (counter) await tx.execute('UPDATE local_counters SET value = ? WHERE id = ?', [seq, counter.id]);
    else await tx.execute('INSERT INTO local_counters (id, key, value) VALUES (?, ?, ?)', [newId(), key, seq]);
    hooks.afterCounterIncrement?.();

    const docNumber = formatDocNumber('PV', device.deviceCode, year, seq);
    await tx.execute(`UPDATE payment_vouchers SET status = 'posted', doc_number = ?, seq = ? WHERE id = ?`, [docNumber, seq, voucherId]);

    const entry = postPaymentVoucher({
      id: voucher.id,
      docDate: voucher.doc_date,
      amount: voucher.amount,
      cashAccount: voucher.cash_account,
      expenseAccount: voucher.expense_account,
      projectId: voucher.project_id,
    });
    await tx.execute(
      'INSERT INTO journal_entries (id, company_id, document_id, posting_version, entry_date, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [entry.id, voucher.company_id, entry.documentId, entry.postingVersion, entry.entryDate, new Date().toISOString()],
    );
    for (const line of entry.lines) {
      await tx.execute(
        'INSERT INTO journal_lines (id, company_id, entry_id, line_no, account, project_id, debit, credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [line.id, voucher.company_id, line.entryId, line.lineNo, line.account, line.projectId, line.debit, line.credit],
      );
    }
    return docNumber;
  });
}
```

`packages/data/src/export.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { toCrudOps } from './crud';
import { requireLocalDevice } from './device';

export async function exportPendingOps(db: AbstractPowerSyncDatabase, limit = 10_000): Promise<CrudOp[]> {
  const batch = await db.getCrudBatch(limit);
  return batch ? toCrudOps(batch.crud) : [];
}

export async function buildSyncFile(db: AbstractPowerSyncDatabase, now: Date = new Date()): Promise<string> {
  const device = await requireLocalDevice(db);
  const ops = await exportPendingOps(db);
  return encryptSyncFile(
    { v: 1, companyId: device.companyId, deviceId: device.deviceId, exportedAt: now.toISOString(), ops },
    device.syncFileKeyHex,
  );
}
```

`packages/data/src/queries.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { addMoney, type MoneyString } from '@engaz/domain';

export const VOUCHERS_SQL =
  'SELECT id, doc_number, status, doc_date, amount, memo, quarantine_reason FROM payment_vouchers ORDER BY id DESC';

export interface VoucherListRow {
  id: string;
  doc_number: string | null;
  status: string;
  doc_date: string;
  amount: string;
  memo: string | null;
  quarantine_reason: string | null;
}

/** Sums every posted line with decimal math; never with SQLite REAL. */
export async function trialBalance(db: AbstractPowerSyncDatabase): Promise<{ debit: MoneyString; credit: MoneyString }> {
  const rows = await db.getAll<{ debit: string; credit: string }>('SELECT debit, credit FROM journal_lines');
  return { debit: addMoney(...rows.map((row) => row.debit)), credit: addMoney(...rows.map((row) => row.credit)) };
}
```

`packages/data/src/api-client.ts`:
```ts
import type { CrudOp } from '@engaz/sync';

export interface DeviceRegistration {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export interface IngestResult {
  applied: number;
  quarantined: number;
}

export function createApiClient(baseUrl: string, options: { devSecret?: string | null; fetchImpl?: typeof fetch } = {}) {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`POST ${path} failed with HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  return {
    async devToken(userId: string, companyId: string): Promise<string> {
      const headers: Record<string, string> = options.devSecret ? { 'x-dev-secret': options.devSecret } : {};
      return (await post<{ token: string }>('/api/dev/token', { userId, companyId }, headers)).token;
    },
    registerDevice: (token: string, kind: 'desktop' | 'web' | 'mobile') =>
      post<DeviceRegistration>('/api/devices/register', { kind }, bearer(token)),
    upload: (token: string, deviceId: string, ops: CrudOp[]) => post<IngestResult>('/api/sync/upload', { deviceId, ops }, bearer(token)),
    importSyncFile: (token: string, file: string) => post<IngestResult>('/api/sync/import-file', { file }, bearer(token)),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
```

`packages/data/src/index.ts`:
```ts
export * from './api-client';
export * from './connector';
export * from './crud';
export * from './device';
export * from './export';
export * from './queries';
export * from './vouchers';
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/data test && pnpm --filter @engaz/data typecheck`
Expected: PASS، 9 اختبارات.

- [ ] **Step 5: Commit**

```bash
git add packages/data pnpm-lock.yaml
git commit -m "feat(data): device-side vouchers, numbering, connector and sync export"
```

---

### Task 12: محاكاة 3 أجهزة (`tools/spike`)

**Files:**
- Create: `tools/spike/package.json`، `tools/spike/tsconfig.json`، `tools/spike/src/converge.ts`

**Interfaces:**
- Consumes: كل حاجة من `@engaz/data`، و`AppSchema`، و`DEV_COMPANY_ID`، والـ API والـ PowerSync شغالين (محلي أو staging).
- Produces: الأمر `pnpm --filter @engaz/spike converge` (محلي) أو `pnpm --filter @engaz/spike exec tsx src/converge.ts` بمتغيرات staging. بيطبع جدول فحوصات، ويخرج بـ 0 لو كلها PASS. المتغيرات: `SPIKE_API_URL`، `POWERSYNC_URL`، `DATABASE_URL`، `SPIKE_DEV_SECRET` (اختياري).

- [ ] **Step 1: اعمل الـ package**

`tools/spike/package.json`:
```json
{
  "name": "@engaz/spike",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "converge": "tsx --env-file=../../infra/dev/.env src/converge.ts",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  }
}
```

`tools/spike/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src"]
}
```

Run:
```bash
pnpm install
pnpm --filter @engaz/spike add "@engaz/data@workspace:*" "@engaz/db@workspace:*" "@engaz/domain@workspace:*" @powersync/node better-sqlite3 pg
pnpm --filter @engaz/spike add -D tsx @types/pg @types/node
```

- [ ] **Step 2: اكتب السكريبت**

`tools/spike/src/converge.ts`:
```ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import pg from 'pg';
import {
  EngazConnector,
  buildSyncFile,
  createApiClient,
  createDraftVoucher,
  exportPendingOps,
  finalizeVoucher,
  saveLocalDevice,
  trialBalance,
} from '@engaz/data';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID } from '@engaz/domain';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
const PER_DEVICE = 20;

const api = createApiClient(API_URL, { devSecret: process.env.SPIKE_DEV_SECRET ?? null });
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const results: { check: string; pass: boolean; detail: string }[] = [];

interface Client {
  name: string;
  db: PowerSyncDatabase;
  token: string;
  deviceId: string;
  code: string;
}

function record(check: string, pass: boolean, detail: string): void {
  results.push({ check, pass, detail });
}

async function serverRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

async function waitFor(label: string, check: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

async function makeClient(name: string, kind: 'desktop' | 'web' | 'mobile'): Promise<Client> {
  const token = await api.devToken(name, DEV_COMPANY_ID);
  const registration = await api.registerDevice(token, kind);
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: `${name}.db`, dbLocation: mkdtempSync(join(tmpdir(), `engaz-${name}-`)) },
  });
  await db.init();
  await saveLocalDevice(db, {
    deviceId: registration.deviceId,
    deviceCode: registration.code,
    companyId: registration.companyId,
    userId: name,
    syncFileKeyHex: registration.syncFileKeyHex,
  });
  return { name, db, token, deviceId: registration.deviceId, code: registration.code };
}

async function workOffline(client: Client, count: number, docDate: string): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const id = await createDraftVoucher(client.db, {
      docDate,
      amount: `${100 * i}.25`,
      cashAccount: `1101-${client.code}`,
      expenseAccount: '5201-LABOR',
      projectId: null,
      memo: `${client.name} #${i}`,
    });
    await finalizeVoucher(client.db, id);
  }
}

async function connect(client: Client): Promise<void> {
  const connector = new EngazConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => api.devToken(client.name, DEV_COMPANY_ID),
    getDeviceId: async () => client.deviceId,
  });
  await client.db.connect(connector, { connectionMethod: SyncStreamConnectionMethod.HTTP });
}

const runId = Date.now().toString(36);
const a = await makeClient(`spike-a-${runId}`, 'mobile');
const b = await makeClient(`spike-b-${runId}`, 'desktop');
const c = await makeClient(`spike-c-${runId}`, 'mobile');
const clients = [a, b, c];
const deviceIds = clients.map((client) => client.deviceId);

// 1) All three devices work offline. Device A also posts into October, which the server closed.
await workOffline(a, PER_DEVICE, '2026-11-20');
await workOffline(b, PER_DEVICE, '2026-11-21');
await workOffline(c, PER_DEVICE, '2026-11-22');
await workOffline(a, 1, '2026-10-31');
const aOpsBeforeSync = await exportPendingOps(a.db);

// 2) Device C has no internet: HQ imports its sync file.
const hqToken = await api.devToken(`spike-hq-${runId}`, DEV_COMPANY_ID);
const imported = await api.importSyncFile(hqToken, await buildSyncFile(c.db));
record('sync file import', imported.applied > 0 && imported.quarantined === 0, JSON.stringify(imported));

// 3) Everyone connects and syncs.
await Promise.all(clients.map((client) => connect(client)));
for (const client of clients) {
  await waitFor(`${client.name} upload queue empty`, async () => (await client.db.getUploadQueueStats()).count === 0);
}
const expectedVouchers = PER_DEVICE * 3 + 1;
const placeholders = deviceIds.map(() => '?').join(', ');
for (const client of clients) {
  await waitFor(`${client.name} sees every voucher of this run`, async () => {
    const row = await client.db.get<{ n: number }>(`SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, deviceIds);
    return row.n === expectedVouchers;
  });
}

// 4) Server-side checks.
for (const client of clients) {
  const seqs = (await serverRows<{ seq: number }>('SELECT seq FROM payment_vouchers WHERE device_id = $1 ORDER BY seq', [client.deviceId])).map((row) => row.seq);
  const gapless = seqs.every((seq, index) => seq === index + 1);
  record(`${client.name} numbering has no gaps`, gapless, `${seqs.length} numbers`);
}
const countEntries = async () =>
  (
    await serverRows<{ n: string }>(
      'SELECT count(*)::text AS n FROM journal_entries e JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)',
      [deviceIds],
    )
  )[0]!.n;
const entries = await countEntries();
record('exactly one entry per posted voucher', entries === String(PER_DEVICE * 3), `${entries} entries`);
const [held] = await serverRows<{ status: string; quarantine_reason: string }>(
  "SELECT status, quarantine_reason FROM payment_vouchers WHERE device_id = $1 AND doc_date = '2026-10-31'",
  [a.deviceId],
);
record('closed-period voucher quarantined on the server', held?.status === 'quarantined' && held.quarantine_reason === 'period_closed', JSON.stringify(held));
const [companyTotals] = await serverRows<{ debit: string; credit: string }>(
  'SELECT COALESCE(SUM(debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(credit), 0)::numeric(18,2)::text AS credit FROM journal_lines WHERE company_id = $1',
  [DEV_COMPANY_ID],
);
record('server trial balance is balanced', companyTotals!.debit === companyTotals!.credit, `${companyTotals!.debit} / ${companyTotals!.credit}`);

// 5) Device-side checks.
const aHeld = await a.db.get<{ status: string }>("SELECT status FROM payment_vouchers WHERE doc_date = '2026-10-31' AND device_id = ?", [a.deviceId]);
record('device A sees its voucher as quarantined (not silently reverted)', aHeld.status === 'quarantined', aHeld.status);
for (const client of clients) {
  await waitFor(`${client.name} local trial balance matches the server`, async () => {
    const local = await trialBalance(client.db);
    return local.debit === companyTotals!.debit && local.credit === companyTotals!.credit;
  });
  record(`${client.name} local trial balance matches the server`, true, companyTotals!.debit);
}

// 6) Replaying old uploads creates nothing new.
const replay = await api.upload(a.token, a.deviceId, aOpsBeforeSync);
const entriesAfterReplay = await countEntries();
record('replaying old uploads creates no duplicates', entriesAfterReplay === entries, JSON.stringify(replay));

console.table(results);
for (const client of clients) await client.db.close();
await pool.end();
process.exit(results.every((result) => result.pass) ? 0 : 1);
```

- [ ] **Step 3: شغّلها على الـ stack المحلي**

Run (الـ stack والـ API شغالين من Task 6 وTask 10):
```bash
pnpm --filter @engaz/spike typecheck
pnpm --filter @engaz/spike converge
```
Expected: جدول كل صفوفه `pass: true`، والأمر بيخرج بـ 0. لو فحص "local trial balance" وقف بسبب timeout، اطبع لوج PowerSync بـ `pnpm stack:logs` وسجّل السبب في تقرير Task 16.

- [ ] **Step 4: Commit**

```bash
git add tools/spike pnpm-lock.yaml
git commit -m "test(spike): converge three offline devices through PowerSync"
```

---

### Task 13: تطبيق Expo (Android + iOS + Web)

**Files:**
- Create (بالـ template): `apps/app/` ← بعدين نمسح أمثلة الـ template
- Modify: `apps/app/package.json`، `apps/app/app.json`
- Create: `apps/app/metro.config.js`، `apps/app/babel.config.js`
- Create: `apps/app/src/polyfills.ts`، `apps/app/src/config.ts`، `apps/app/src/session.ts`
- Create: `apps/app/src/db/key.ts`، `apps/app/src/db/key.native.ts`، `apps/app/src/db/key.web.ts`، `apps/app/src/db/open.ts`، `apps/app/src/db/open.native.ts`، `apps/app/src/db/open.web.ts`
- Create: `apps/app/app/_layout.tsx`، `apps/app/app/index.tsx`

**Interfaces:**
- Consumes: `@engaz/data` (كل الدوال)، `AppSchema`، `DEV_COMPANY_ID`، `toHex` من `@engaz/sync`.
- Produces: تطبيق واحد بيشتغل على الثلاث منصات، وفيه شاشة تجربة: لمبة المزامنة وعدد العمليات المستنية، وإنشاء سند وترحيله، وقايمة السندات، وتصدير ملف مزامنة على الويب. متغيرات البناء: `EXPO_PUBLIC_API_URL`، `EXPO_PUBLIC_POWERSYNC_URL`، `EXPO_PUBLIC_DEV_SECRET`، `EXPO_PUBLIC_DEV_HOST`.

- [ ] **Step 1: اعمل التطبيق من الـ template وثبّت الباكدجات**

Run:
```bash
pnpm dlx create-expo-app@latest apps/app --template default --no-install
rm -rf apps/app/app apps/app/src apps/app/app-example apps/app/components apps/app/hooks apps/app/constants apps/app/scripts
cd apps/app
npm pkg set name=@engaz/app
npm pkg set op-sqlite.sqlcipher=true --json
npm pkg set scripts.web:assets="npx @powersync/web copy-assets"
cd ../..
pnpm install
pnpm --filter @engaz/app exec expo install @powersync/react-native @op-engineering/op-sqlite @powersync/web @journeyapps/wa-sqlite @powersync/react @powersync/common react-native-get-random-values @azure/core-asynciterator-polyfill expo-secure-store expo-dev-client react-dom react-native-web
pnpm --filter @engaz/app add "@engaz/data@workspace:*" "@engaz/db@workspace:*" "@engaz/domain@workspace:*" "@engaz/sync@workspace:*"
pnpm --filter @engaz/app add -D @babel/plugin-transform-async-generator-functions
pnpm --filter @engaz/app run web:assets
ls apps/app/public/@powersync
```
Expected: `apps/app/package.json` فيه `"name": "@engaz/app"` و`"op-sqlite": { "sqlcipher": true }`، وآخر أمر بيعرض ملفات workers جوه `public/@powersync`.

- [ ] **Step 2: إعدادات Expo وMetro وBabel**

`apps/app/app.json` (بدّله بالكامل):
```json
{
  "expo": {
    "name": "إنجاز",
    "slug": "engaz-erp",
    "scheme": "engaz",
    "version": "0.0.1",
    "orientation": "default",
    "userInterfaceStyle": "automatic",
    "ios": { "bundleIdentifier": "com.engaz.erp.dev", "supportsTablet": true },
    "android": { "package": "com.engaz.erp.dev" },
    "web": { "bundler": "metro", "output": "single" },
    "plugins": ["expo-router", "expo-secure-store"],
    "experiments": { "typedRoutes": true }
  }
}
```

`apps/app/metro.config.js`:
```js
// PowerSync on native and on web from one Expo app (pattern from the PowerSync react-native-web demo).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Needed so package exports such as `@powersync/web/umd` resolve.
config.resolver.unstable_enablePackageExports = true;
// Expo drops the react-native export condition on web; the PowerSync web SDK needs it.
config.resolver.unstable_conditionsByPlatform.web.push('react-native-web');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === '@powersync/react-native') return { type: 'empty' };
  if (platform !== 'web' && moduleName === '@powersync/web') return { type: 'empty' };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
```

`apps/app/babel.config.js`:
```js
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // Needed by PowerSync watched queries on React Native.
    plugins: ['@babel/plugin-transform-async-generator-functions'],
  };
};
```

- [ ] **Step 3: الإعدادات والمفاتيح وفتح الداتابيز**

`apps/app/src/polyfills.ts`:
```ts
import 'react-native-get-random-values';
import '@azure/core-asynciterator-polyfill';
```

`apps/app/src/config.ts`:
```ts
import { Platform } from 'react-native';

const devHost = process.env.EXPO_PUBLIC_DEV_HOST ?? (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');

/** API base; routes start with /api. Staging: https://fin.ahmedhelal.dev */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost}:3000`;
/** PowerSync endpoint. Staging: https://fin.ahmedhelal.dev/powersync */
export const POWERSYNC_URL = process.env.EXPO_PUBLIC_POWERSYNC_URL ?? `http://${devHost}:8080`;
/** Staging protects /api/dev/token with this secret; local dev leaves it empty. */
export const DEV_SECRET = process.env.EXPO_PUBLIC_DEV_SECRET ?? null;

const isElectron = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');

export const DEVICE_KIND: 'desktop' | 'web' | 'mobile' = Platform.OS === 'web' ? (isElectron ? 'desktop' : 'web') : 'mobile';
```

`apps/app/src/db/key.ts`:
```ts
// Type-only entry: Metro always resolves key.native.ts or key.web.ts first.
export declare function getOrCreateDbKey(): Promise<string>;
```

`apps/app/src/db/key.native.ts`:
```ts
import * as SecureStore from 'expo-secure-store';
import { toHex } from '@engaz/sync';

const KEY_NAME = 'engaz.db.key';

export async function getOrCreateDbKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}
```

`apps/app/src/db/key.web.ts`:
```ts
import { toHex } from '@engaz/sync';

const KEY_NAME = 'engaz.db.key';

// M0 only: the web/Electron key sits in localStorage. M1 moves it behind the user's PIN and Electron safeStorage.
export async function getOrCreateDbKey(): Promise<string> {
  const existing = globalThis.localStorage.getItem(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  globalThis.localStorage.setItem(KEY_NAME, key);
  return key;
}
```

`apps/app/src/db/open.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';

// Type-only entry: Metro always resolves open.native.ts or open.web.ts first.
export declare function openDb(): Promise<AbstractPowerSyncDatabase>;
```

`apps/app/src/db/open.native.ts`:
```ts
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from '@engaz/db/client-schema';
import { getOrCreateDbKey } from './key';

export async function openDb(): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'engaz.db', sqliteOptions: { encryptionKey: await getOrCreateDbKey() } },
  });
  await db.init();
  return db;
}
```

`apps/app/src/db/open.web.ts`:
```ts
import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema } from '@engaz/db/client-schema';
import { getOrCreateDbKey } from './key';

export async function openDb(): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename: 'engaz.db', worker: '/@powersync/worker.js', encryptionKey: await getOrCreateDbKey() },
    sync: { worker: '/@powersync/worker.js' },
  });
  await db.init();
  return db;
}
```

`apps/app/src/session.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { EngazConnector, createApiClient, getLocalDevice, saveLocalDevice, type LocalDevice } from '@engaz/data';
import { DEV_COMPANY_ID } from '@engaz/domain';
import { API_URL, DEV_SECRET, DEVICE_KIND, POWERSYNC_URL } from './config';

const api = createApiClient(API_URL, { devSecret: DEV_SECRET });

/** M0 login: one fixed dev user per platform. The first run must be online; later runs work offline. */
export async function startSession(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const userId = `spike-${DEVICE_KIND}`;
  let device = await getLocalDevice(db);
  if (!device) {
    const token = await api.devToken(userId, DEV_COMPANY_ID);
    const registration = await api.registerDevice(token, DEVICE_KIND);
    device = {
      deviceId: registration.deviceId,
      deviceCode: registration.code,
      companyId: registration.companyId,
      userId,
      syncFileKeyHex: registration.syncFileKeyHex,
    };
    await saveLocalDevice(db, device);
  }
  const deviceId = device.deviceId;
  const connector = new EngazConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => api.devToken(userId, DEV_COMPANY_ID),
    getDeviceId: async () => deviceId,
  });
  // Keeps retrying in the background while offline; never blocks the UI.
  void db.connect(connector);
  return device;
}
```

- [ ] **Step 4: الشاشات**

`apps/app/app/_layout.tsx`:
```tsx
import '../src/polyfills';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { openDb } from '../src/db/open';
import { startSession } from '../src/session';

export default function RootLayout() {
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const opened = await openDb();
      await startSession(opened);
      if (!cancelled) setDb(opened);
    })().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text>{error}</Text>
      </View>
    );
  }
  if (!db) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  return (
    <PowerSyncContext.Provider value={db}>
      <Stack screenOptions={{ title: 'تجربة المزامنة' }} />
    </PowerSyncContext.Provider>
  );
}
```

`apps/app/app/index.tsx`:
```tsx
import { usePowerSync, useQuery, useStatus } from '@powersync/react';
import { buildSyncFile, createDraftVoucher, finalizeVoucher, PeriodClosedError, VOUCHERS_SQL, type VoucherListRow } from '@engaz/data';
import { useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function SpikeScreen() {
  const db = usePowerSync();
  const status = useStatus();
  const { data: vouchers } = useQuery<VoucherListRow>(VOUCHERS_SQL);
  const [amount, setAmount] = useState('1500');
  const [docDate, setDocDate] = useState(today());
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      void db.getUploadQueueStats().then((stats) => setPending(stats.count));
    }, 1500);
    return () => clearInterval(timer);
  }, [db]);

  async function createVoucher(post: boolean): Promise<void> {
    try {
      const id = await createDraftVoucher(db, { docDate, amount, cashAccount: '1101-SITE', expenseAccount: '5201-LABOR', projectId: null, memo: 'spike' });
      setMessage(post ? `اترحّل: ${await finalizeVoucher(db, id)}` : 'اتحفظ مسودة');
    } catch (cause) {
      setMessage(cause instanceof PeriodClosedError ? 'الفترة مقفولة على الجهاز ده' : String(cause));
    }
  }

  async function exportSyncFile(): Promise<void> {
    const file = await buildSyncFile(db);
    if (Platform.OS !== 'web') {
      setMessage(`ملف المزامنة جاهز (${file.length} حرف). تصديره من الموبايل في M2.`);
      return;
    }
    const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `engaz-${Date.now()}.ezsync`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('اتصدّر ملف المزامنة');
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.status}>
        {status.connected ? 'متصل' : 'offline'} · مستني رفع: {pending} · آخر مزامنة: {status.lastSyncedAt?.toLocaleTimeString() ?? 'لسه'}
      </Text>
      <View style={styles.row}>
        <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="المبلغ" />
        <TextInput style={styles.input} value={docDate} onChangeText={setDocDate} accessibilityLabel="التاريخ" />
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void createVoucher(false)}>
          <Text>مسودة</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void createVoucher(true)}>
          <Text>ترحيل</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void exportSyncFile()}>
          <Text>ملف مزامنة</Text>
        </Pressable>
      </View>
      <Text>{message}</Text>
      <FlatList
        data={vouchers}
        keyExtractor={(voucher) => voucher.id}
        renderItem={({ item }) => (
          <Text style={styles.item}>
            {item.doc_number ?? 'مسودة'} · {item.status} · {item.amount} · {item.doc_date}
            {item.quarantine_reason ? ` · ${item.quarantine_reason}` : ''}
          </Text>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  status: { fontWeight: '600' },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 8, minWidth: 120 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
});
```

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter @engaz/app exec tsc --noEmit`
Expected: من غير أخطاء.

- [ ] **Step 6: جرّب على الويب (الـ stack والـ API شغالين)**

Run: `pnpm --filter @engaz/app exec expo start --web`
افتح `http://localhost:8081` واعمل التالي:
1. اللمبة بتقول "متصل" في خلال ثواني.
2. "ترحيل" ← الرسالة `اترحّل: PV-W01-2026-000001` (أو رقم W بعده).
3. `docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env exec pg-db psql -U engaz -d engaz -c "select doc_number, status from payment_vouchers order by created_at desc limit 3"` ← السند موجود `posted`.
4. offline: وقّف الـ API (Ctrl+C) و`docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env stop powersync`، واعمل 3 سندات ← "مستني رفع" أكبر من 0. رجّع الاتنين ← العدد بينزل لـ 0 والسندات بتظهر في Postgres.
5. غيّر التاريخ لـ `2026-10-15` واضغط "ترحيل" ← `الفترة مقفولة على الجهاز ده`.
6. "ملف مزامنة" ← ملف `.ezsync` بيتنزل.

لو الكونسول طلّع 404 على `/@powersync/worker.js`: اعرض محتوى `apps/app/public/@powersync` بـ `ls -R`، وحط مسار ملف الـ DB worker في `database.worker` ومسار ملف الـ sync worker في `sync.worker` جوه `open.web.ts`، وسجّل التعديل في التقرير.

- [ ] **Step 7: جرّب على Android وiOS**

Run (emulator أو simulator شغال):
```bash
pnpm --filter @engaz/app exec expo run:android
pnpm --filter @engaz/app exec expo run:ios
```
كرر خطوات 1-5 من Step 6 على كل منصة. الأرقام هتبقى `PV-M..`. وفي offline استخدم وضع الطيران.

تأكد من التشفير على Android:
```bash
adb shell run-as com.engaz.erp.dev find . -name 'engaz.db*'
adb exec-out run-as com.engaz.erp.dev cat <المسار من الأمر اللي فات> > /tmp/engaz-android.db
sqlite3 /tmp/engaz-android.db 'select count(*) from sqlite_master;'
```
Expected: `Error: file is not a database`.

وعلى iOS:
```bash
find "$(xcrun simctl get_app_container booted com.engaz.erp.dev data)" -name 'engaz.db*'
sqlite3 <مسار engaz.db من الأمر اللي فات> 'select count(*) from sqlite_master;'
```
Expected: `Error: file is not a database`.

- [ ] **Step 8: Commit**

```bash
git add apps/app pnpm-lock.yaml
git commit -m "feat(app): Expo universal spike app with encrypted PowerSync on native and web"
```

---

### Task 14: الديسكتوب (Electron)

**Files:**
- Create: `apps/desktop/package.json`، `apps/desktop/static-server.mjs`، `apps/desktop/static-server.test.mjs`، `apps/desktop/main.mjs`

**Interfaces:**
- Consumes: نسخة الويب من `apps/app/dist` (Task 13).
- Produces: `createStaticServer(rootDir: string): http.Server`، وتطبيق Electron بيفتح الويب من `http://127.0.0.1:40031`. البورت ثابت لأن بيانات SQLite في المتصفح مربوطة بالـ origin، فلو البورت اتغير البيانات المحلية مش هتبان.

- [ ] **Step 1: اعمل الـ package واكتب الاختبار الفاشل**

`apps/desktop/package.json`:
```json
{
  "name": "@engaz/desktop",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "main.mjs",
  "scripts": {
    "start": "electron .",
    "test": "vitest run"
  }
}
```

Run: `pnpm install && pnpm --filter @engaz/desktop add -D electron vitest`

`apps/desktop/static-server.test.mjs`:
```js
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticServer } from './static-server.mjs';

let server;
let base;

beforeAll(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-web-'));
  writeFileSync(path.join(dir, 'index.html'), '<html>app</html>');
  mkdirSync(path.join(dir, '@powersync'));
  writeFileSync(path.join(dir, '@powersync', 'worker.js'), 'self.ready = 1;');
  server = createStaticServer(dir);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

describe('static server', () => {
  it('serves files with the right content type', async () => {
    const response = await fetch(`${base}/@powersync/worker.js`);
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(await response.text()).toBe('self.ready = 1;');
  });

  it('falls back to index.html for app routes', async () => {
    expect(await (await fetch(`${base}/vouchers/123`)).text()).toBe('<html>app</html>');
  });

  it('blocks path traversal', async () => {
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(403);
  });
});
```

Run: `pnpm --filter @engaz/desktop test`
Expected: FAIL بـ `Failed to load url ./static-server.mjs`.

- [ ] **Step 2: اكتب السيرفر والـ main**

`apps/desktop/static-server.mjs`:
```js
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

/** Serves a static single-page build. Unknown paths fall back to index.html. */
export function createStaticServer(rootDir) {
  const root = path.resolve(rootDir);
  return http.createServer((request, response) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    const candidate = path.resolve(root, `.${pathname}`);
    if (candidate !== root && !candidate.startsWith(root + path.sep)) {
      response.writeHead(403).end();
      return;
    }
    const file = existsSync(candidate) && statSync(candidate).isFile() ? candidate : path.join(root, 'index.html');
    response.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(response);
  });
}
```

`apps/desktop/main.mjs`:
```js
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
```

- [ ] **Step 3: شغّل الاختبارات**

Run: `pnpm --filter @engaz/desktop test`
Expected: PASS، 3 اختبارات.

- [ ] **Step 4: جرّب Electron**

Run:
```bash
pnpm --filter @engaz/app exec expo export --platform web
ls apps/app/dist/index.html apps/app/dist/@powersync
pnpm --filter @engaz/desktop start
```
Expected: الشباك بيفتح شاشة التجربة، واللمبة "متصل"، و"ترحيل" بيدّي `PV-D01-2026-...` (أو رقم D بعده).
بعدها: وقّف الـ API وPowerSync، واعمل سندين، واقفل Electron وافتحه تاني ← السندين لسه موجودين و"مستني رفع" أكبر من 0. رجّع الخدمات ← العدد بينزل لـ 0.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop pnpm-lock.yaml
git commit -m "feat(desktop): Electron shell serving the web build on a fixed local origin"
```

---

### Task 15: الـ staging على `fin.ahmedhelal.dev`

> **قيم السيرفر:** السيرفر هو السيرفر المشترك الحالي (التفاصيل في `SERVER.md` المحلي)، وعليه لوحة تحكم بتدير الدومينات وشهادات HTTPS وnginx. الأماكن دي في الأوامر بتتملى من `SERVER.md`، وهو مستثنى من git زي مسار المفتاح بالظبط:
> - `<ssh-user>@<server>`: مستخدم SSH وعنوان السيرفر (قيمة `ENGAZ_SERVER`).
> - `<panel-bin>/`: فولدر أوامر لوحة التحكم (CLI).
> - `<panel-user>`: مستخدم لوحة التحكم اللي الدومين بيتضاف تحته.
> - `<backup-dir>`: فولدر النسخ الاحتياطية.
> - `<other-site-1>` و`<other-site-2>`: مواقع تانية على نفس السيرفر، بنتأكد إنها لسه شغالة.
>
> الـ repo عام، فالقيم الحقيقية مابتتكتبش هنا.

**Files:**
- Create: `.dockerignore`، `infra/staging/docker-compose.yaml`، `infra/staging/.env.example`، `infra/staging/api.Dockerfile`
- Create: `infra/staging/nginx/engaz-locations.conf`، `infra/staging/nginx/engaz-upgrade-map.conf`، `infra/staging/web.htaccess`

**Interfaces:**
- Consumes: كل اللي فات. قواعد `SERVER.md`. الـ DNS بتاع `fin.ahmedhelal.dev` جاهز ورا Cloudflare.
- Produces: `https://fin.ahmedhelal.dev/` (الويب)، و`/api/` (الـ API على `127.0.0.1:3110`)، و`/powersync/` (PowerSync على `127.0.0.1:8110`)، وPostgres على `127.0.0.1:5442` (من جوه السيرفر بس). مشروع Docker Compose اسمه `engaz-staging` في `/opt/engaz-staging/repo`. والنسخ الاحتياطية في `<backup-dir>/engaz/`.

- [ ] **Step 1: اكتب ملفات الـ staging**

`.dockerignore`:
```
**/node_modules
**/.env
.git
.turbo
.superpowers
apps/app/dist
apps/app/ios
apps/app/android
docs
*.mp4
SERVER.md
```

`infra/staging/docker-compose.yaml`:
```yaml
name: engaz-staging

services:
  pg-db:
    image: postgres:18
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${PG_USER}
      POSTGRES_PASSWORD: ${PG_PASSWORD}
      POSTGRES_DB: ${PG_DB}
    command: ["postgres", "-c", "wal_level=logical"]
    ports:
      - "127.0.0.1:5442:5432"
    volumes:
      - pg_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${PG_USER} -d ${PG_DB}"]
      interval: 5s
      timeout: 5s
      retries: 10

  pg-storage:
    image: postgres:18
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${PG_STORAGE_USER}
      POSTGRES_PASSWORD: ${PG_STORAGE_PASSWORD}
      POSTGRES_DB: ${PG_STORAGE_DB}
    volumes:
      - pg_storage_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${PG_STORAGE_USER} -d ${PG_STORAGE_DB}"]
      interval: 5s
      timeout: 5s
      retries: 10

  powersync:
    image: journeyapps/powersync-service:${POWERSYNC_TAG}
    restart: unless-stopped
    command: ["start", "-r", "unified"]
    depends_on:
      pg-db:
        condition: service_healthy
      pg-storage:
        condition: service_healthy
    environment:
      POWERSYNC_CONFIG_PATH: /config/service.yaml
      NODE_OPTIONS: --max-old-space-size=1000
      PS_DATA_SOURCE_URI: postgres://${PG_USER}:${PG_PASSWORD}@pg-db:5432/${PG_DB}
      PS_STORAGE_SOURCE_URI: postgres://${PG_STORAGE_USER}:${PG_STORAGE_PASSWORD}@pg-storage:5432/${PG_STORAGE_DB}
      PS_PORT: "8080"
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL}
    volumes:
      - ../dev/powersync:/config:ro
    ports:
      - "127.0.0.1:8110:8080"

  api:
    build:
      context: ../..
      dockerfile: infra/staging/api.Dockerfile
    restart: unless-stopped
    depends_on:
      pg-db:
        condition: service_healthy
    environment:
      NODE_ENV: staging
      API_PORT: "3000"
      DATABASE_URL: postgres://${PG_USER}:${PG_PASSWORD}@pg-db:5432/${PG_DB}
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL}
      JWT_AUDIENCE: engaz-dev
      SYNC_FILE_KEY_HEX: ${SYNC_FILE_KEY_HEX}
      DEV_ROUTES_SECRET: ${DEV_ROUTES_SECRET}
    ports:
      - "127.0.0.1:3110:3000"

volumes:
  pg_data:
  pg_storage_data:
```

`infra/staging/.env.example`:
```
PG_USER=engaz
PG_PASSWORD=generate-me
PG_DB=engaz
PG_STORAGE_USER=powersync_storage
PG_STORAGE_PASSWORD=generate-me
PG_STORAGE_DB=powersync_storage
POWERSYNC_TAG=1.29.1
PS_JWT_SECRET_B64URL=generate-me
SYNC_FILE_KEY_HEX=generate-me
DEV_ROUTES_SECRET=generate-me
```

`infra/staging/api.Dockerfile`:
```dockerfile
FROM node:24-bookworm-slim
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /repo
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@engaz/api..."
WORKDIR /repo/apps/api
CMD ["pnpm", "exec", "tsx", "src/server.ts"]
```

`infra/staging/nginx/engaz-locations.conf`:
```nginx
# ENGAZ staging (M0 plan, Task 15). Edit in the repo, then re-copy to the server.
location ^~ /api/ {
    proxy_pass http://127.0.0.1:3110;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 25m;
}

location ^~ /powersync/ {
    proxy_pass http://127.0.0.1:8110/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $engaz_connection_upgrade;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
}
```

`infra/staging/nginx/engaz-upgrade-map.conf`:
```nginx
# Used by the ENGAZ /powersync/ location for WebSocket upgrades.
map $http_upgrade $engaz_connection_upgrade {
    default upgrade;
    ''      close;
}
```

`infra/staging/web.htaccess`:
```
AddType application/wasm .wasm
FallbackResource /index.html
```

Commit الملفات دي قبل ما تلمس السيرفر:
```bash
git add .dockerignore infra/staging
git commit -m "chore(infra): add staging stack for fin.ahmedhelal.dev"
```

- [ ] **Step 2: جهّز متغيرات الاتصال وخد نسخة احتياطية**

القيم من `SERVER.md` (الملف ده مش في git):
```bash
export ENGAZ_SERVER='<ssh-user>@<server>'
export ENGAZ_SSH_KEY="<مسار مفتاح SSH من SERVER.md>"
SSH="ssh -i $ENGAZ_SSH_KEY $ENGAZ_SERVER"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
$SSH "mkdir -p <backup-dir>/engaz && tar czf <backup-dir>/engaz/nginx-panel-before-$STAMP.tgz /etc/nginx /home/<panel-user>/conf/web && ls -la <backup-dir>/engaz/"
```
Expected: ملف `nginx-panel-before-<STAMP>.tgz` حجمه أكبر من صفر.

- [ ] **Step 3: ضيف الدومين في لوحة التحكم وفعّل HTTPS**

Run:
```bash
$SSH "<panel-bin>/v-add-web-domain <panel-user> fin.ahmedhelal.dev"
$SSH "<panel-bin>/v-delete-web-domain-alias <panel-user> fin.ahmedhelal.dev www.fin.ahmedhelal.dev || true"
$SSH "<panel-bin>/v-add-letsencrypt-domain <panel-user> fin.ahmedhelal.dev"
curl -sI https://fin.ahmedhelal.dev/ | head -1
```
Expected: آخر أمر بيطبع `HTTP/2 200` (صفحة لوحة التحكم الافتراضية).
لو Let's Encrypt فشل بسبب Cloudflare: **وقّف وابعت لأحمد** يخلي سجل `fin` في Cloudflare "DNS only" مؤقتاً، وبعدين أعد الأمر التالت، ورجّع الـ proxy تاني.

- [ ] **Step 4: ارفع الكود وشغّل الـ stack**

Run:
```bash
$SSH "mkdir -p /opt/engaz-staging/repo"
rsync -az --delete --exclude=node_modules --include=.env.example --exclude=.env --exclude='.env.*' --exclude-from=.dockerignore -e "ssh -i $ENGAZ_SSH_KEY" ./ "$ENGAZ_SERVER:/opt/engaz-staging/repo/"
$SSH 'cd /opt/engaz-staging/repo/infra/staging && test -f .env || { cp .env.example .env &&
  sed -i "s|^PG_PASSWORD=.*|PG_PASSWORD=$(openssl rand -hex 16)|" .env &&
  sed -i "s|^PG_STORAGE_PASSWORD=.*|PG_STORAGE_PASSWORD=$(openssl rand -hex 16)|" .env &&
  sed -i "s|^PS_JWT_SECRET_B64URL=.*|PS_JWT_SECRET_B64URL=$(openssl rand -base64 32 | tr "+/" "-_" | tr -d "=")|" .env &&
  sed -i "s|^SYNC_FILE_KEY_HEX=.*|SYNC_FILE_KEY_HEX=$(openssl rand -hex 32)|" .env &&
  sed -i "s|^DEV_ROUTES_SECRET=.*|DEV_ROUTES_SECRET=$(openssl rand -hex 16)|" .env; }; grep -c generate-me .env || true'
COMPOSE="docker compose -f infra/staging/docker-compose.yaml --env-file infra/staging/.env"
$SSH "cd /opt/engaz-staging/repo && $COMPOSE up -d --build && $COMPOSE ps --format '{{.Service}}: {{.Status}}'"
```
Expected: `0` (مفيش `generate-me`)، والخدمات الأربعة `Up`، وPostgres الاتنين `(healthy)`.

- [ ] **Step 5: الـ migrations وبيانات الفترات**

Run:
```bash
$SSH "cd /opt/engaz-staging/repo && $COMPOSE exec -T api sh -c 'cd /repo/packages/db && pnpm exec tsx scripts/migrate.ts && cd /repo/apps/api && pnpm exec tsx scripts/seed-dev.ts' && $COMPOSE restart powersync"
```
Expected: `migrations applied` و`dev periods seeded`.

- [ ] **Step 6: وصّل nginx (بعد النسخة الاحتياطية في Step 2)**

Run:
```bash
scp -i "$ENGAZ_SSH_KEY" infra/staging/nginx/engaz-upgrade-map.conf "$ENGAZ_SERVER:/etc/nginx/conf.d/engaz-upgrade-map.conf"
scp -i "$ENGAZ_SSH_KEY" infra/staging/nginx/engaz-locations.conf "$ENGAZ_SERVER:/home/<panel-user>/conf/web/fin.ahmedhelal.dev/nginx.ssl.conf_engaz"
scp -i "$ENGAZ_SSH_KEY" infra/staging/nginx/engaz-locations.conf "$ENGAZ_SERVER:/home/<panel-user>/conf/web/fin.ahmedhelal.dev/nginx.conf_engaz"
$SSH "nginx -t && systemctl reload nginx"
curl -s https://fin.ahmedhelal.dev/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://fin.ahmedhelal.dev/powersync/probes/liveness
curl -sI https://<other-site-1>/ | head -1
curl -sI https://<other-site-2>/ | head -1
```
Expected: `nginx: configuration file /etc/nginx/nginx.conf test is successful`، وبعدين `{"ok":true}`، و`200`، والموقعين التانيين لسه `HTTP/2 200`.
لو `nginx -t` فشل: امسح الـ 3 ملفات اللي اتنسخوا، وشغّل `nginx -t` تاني، وماتعملش reload لحد ما تلاقي السبب.

- [ ] **Step 7: انشر نسخة الويب**

Run:
```bash
DEV_SECRET=$($SSH "grep ^DEV_ROUTES_SECRET= /opt/engaz-staging/repo/infra/staging/.env | cut -d= -f2")
(cd apps/app && EXPO_PUBLIC_API_URL=https://fin.ahmedhelal.dev EXPO_PUBLIC_POWERSYNC_URL=https://fin.ahmedhelal.dev/powersync EXPO_PUBLIC_DEV_SECRET="$DEV_SECRET" npx expo export --platform web)
cp infra/staging/web.htaccess apps/app/dist/.htaccess
$SSH "tar czf <backup-dir>/engaz/public_html-before-$STAMP.tgz -C /home/<panel-user>/web/fin.ahmedhelal.dev public_html"
rsync -az --delete -e "ssh -i $ENGAZ_SSH_KEY" apps/app/dist/ "$ENGAZ_SERVER:/home/<panel-user>/web/fin.ahmedhelal.dev/public_html/"
$SSH "chown -R <panel-user>:<panel-user> /home/<panel-user>/web/fin.ahmedhelal.dev/public_html"
```
افتح `https://fin.ahmedhelal.dev` ← شاشة التجربة، واللمبة "متصل"، و"ترحيل" بيدّي رقم `PV-W..`.
ملاحظة أمان: الـ dev secret بيبقى جوه ملف الويب، فأي حد يقدر يطلع توكن تطوير. ده مقبول في M0 لأن الـ staging فيه بيانات تجربة بس، وM1 بيبدّل التوكنات دي بدخول حقيقي.

- [ ] **Step 8: المحاكاة والموبايلات الحقيقية على الـ staging**

Run:
```bash
ssh -i "$ENGAZ_SSH_KEY" -N -L 15442:127.0.0.1:5442 "$ENGAZ_SERVER" &
TUNNEL_PID=$!
PG_PASSWORD=$($SSH "grep ^PG_PASSWORD= /opt/engaz-staging/repo/infra/staging/.env | cut -d= -f2")
SPIKE_API_URL=https://fin.ahmedhelal.dev POWERSYNC_URL=https://fin.ahmedhelal.dev/powersync SPIKE_DEV_SECRET="$DEV_SECRET" \
  DATABASE_URL="postgres://engaz:$PG_PASSWORD@localhost:15442/engaz" pnpm --filter @engaz/spike exec tsx src/converge.ts
kill $TUNNEL_PID
```
Expected: كل الفحوصات `pass: true` ورا Cloudflare وnginx.

موبايل حقيقي (Android وiPhone) على نت الموبايل:
```bash
EXPO_PUBLIC_API_URL=https://fin.ahmedhelal.dev EXPO_PUBLIC_POWERSYNC_URL=https://fin.ahmedhelal.dev/powersync EXPO_PUBLIC_DEV_SECRET="$DEV_SECRET" \
  pnpm --filter @engaz/app exec expo run:android --device
EXPO_PUBLIC_API_URL=https://fin.ahmedhelal.dev EXPO_PUBLIC_POWERSYNC_URL=https://fin.ahmedhelal.dev/powersync EXPO_PUBLIC_DEV_SECRET="$DEV_SECRET" \
  pnpm --filter @engaz/app exec expo run:ios --device
```
على كل موبايل: وضع الطيران ← 3 سندات ← اقفل وضع الطيران ← السندات بتظهر في `https://fin.ahmedhelal.dev` في خلال ثواني.

- [ ] **Step 9: Commit (لو اتعدل حاجة وقت النشر)**

```bash
git status --short
git add infra/staging .dockerignore
git commit -m "chore(infra): staging adjustments from first deploy" || echo "nothing to commit"
```

**للرجوع (لو احتجنا):** `$SSH "cd /opt/engaz-staging/repo && $COMPOSE down"` ← `$SSH "rm /etc/nginx/conf.d/engaz-upgrade-map.conf /home/<panel-user>/conf/web/fin.ahmedhelal.dev/nginx*_engaz && nginx -t && systemctl reload nginx"` ← `$SSH "<panel-bin>/v-delete-web-domain <panel-user> fin.ahmedhelal.dev"`.

---

### Task 16: تقرير التجربة وقرار M1

**Files:**
- Create: `docs/superpowers/spikes/2026-11-29-m0-report.md`

**Interfaces:**
- Consumes: نتايج Tasks 11-15.
- Produces: قرار مكتوب: نكمل بـ PowerSync ولا نرجع للمزامنة اليدوية، وقايمة التعديلات اللي خطة M1 لازم تاخدها.

- [ ] **Step 1: اجمع الأدلة**

Run:
```bash
docker image inspect journeyapps/powersync-service:1.29.1 --format '{{index .RepoDigests 0}}'
pnpm test
pnpm --filter @engaz/spike converge | tail -n 25
```
Expected: الـ digest بتاع صورة PowerSync، و`pnpm test` كله أخضر، وجدول المحاكاة.

- [ ] **Step 2: اكتب التقرير بالشكل ده بالظبط، واملا كل خانة بالنتيجة الحقيقية والدليل**

`docs/superpowers/spikes/2026-11-29-m0-report.md`:
```markdown
# تقرير M0: تجربة المزامنة والمنصات

## النتيجة: (نكمل بـ PowerSync / نرجع للمزامنة اليدوية)

## المعايير (قسم 5.14 في المخطط)

| # | المعيار | محلي | staging | الدليل |
|---|---|---|---|---|
| 1 | PowerSync self-hosted مع Postgres | | | |
| 2 | نفس `packages/data` على Android وiOS والويب وElectron | | | |
| 3 | SQLite مشفّرة على Android وiOS وElectron | | | |
| 4 | المستند المكرر اتشال على السيرفر | | | |
| 5 | الترقيم من غير فجوات بعد crash | | | |
| 6 | الفترة المقفولة: حجز من غير ما يترجع | | | |
| 7 | ملف المزامنة: استيراد وبعدين رفع من غير تكرار | | | |

## الإصدارات اللي اشتغلت
- PowerSync service digest:
- @powersync/common، web، react-native، node، react:
- Expo SDK، React Native:
- Electron:

## اللي اتغير عن الخطة وأسبابه

## مشاكل لسه مفتوحة

## تعديلات لازم خطة M1 تاخدها
```

- [ ] **Step 3: Commit**

```bash
git add docs/superpowers/spikes/2026-11-29-m0-report.md
git commit -m "docs: M0 sync spike report and decision"
```
