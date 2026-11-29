# M1a: الدخول والأدوار والمزامنة حسب الدور (Auth, Roles, Role-based Sync) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** كل مستخدم من الأدوار الستة يدخل بحسابه الحقيقي (باسورد argon2id + JWT قصير + refresh مربوط بالجهاز + PIN للدخول offline)، وكل جهاز ياخد البيانات اللي من حقه بس عن طريق Sync Streams حسب الدور، والسيرفر يطبّق الصلاحيات وهوية الجهاز وRLS على `company_id` في كل استقبال، وسجل التعديلات بيتزامن، والجهاز المسروق بيتلغى ويتمسح عن بعد.

**Architecture:** القواعد كلها في `packages/domain` كدوال صافية بتشتغل على الجهاز والسيرفر بنفس الكود: الأدوار والصلاحيات (`roles.ts`)، وschemas المستندات بـ zod (`schemas.ts`)، وأسباب الحجز. السيرفر (Fastify) بيشغّل كل استعلام لشركة جوه `withTenant` (`SET LOCAL ROLE engaz_app` + `app.company_id`)، فالـ RLS في Postgres هو خط الدفاع الأخير، والبحث عن مستخدم قبل ما نعرف شركته بيتم بدوال `SECURITY DEFINER` بس. التوكن القصير هو نفسه توكن PowerSync وفيه `sub` و`company_id` و`role` و`project_ids` و`device_id`، والـ Sync Streams بتفلتر بـ subqueries على جداول السيرفر (`users.sync_scope` و`user_projects` و`owner_user_id`)، فتغيير صلاحية حد بيوصل لأجهزته من غير ما نستنى توكن جديد. الاستقبال بيرتّب عمليات كل صف بـ `rev` بيزيد مع كل كتابة على الجهاز، والمسودة مابتتمسحش (بتبقى `discarded`)، والمستند المترحّل اللي اتحجز بيتخزن دايماً كصف `quarantined`.

**Tech Stack:** Node 26، pnpm 12 (`allowBuilds`)، Turborepo، TypeScript 7 strict، Vitest 5، fast-check، decimal.js، zod 4، `@noble/hashes` (argon2id للـ PIN وHKDF وSHA-256 على الجهاز)، `@noble/ciphers` (AES-GCM)، `argon2` (باسورد السيرفر)، Fastify 5 + `@fastify/rate-limit`، jose 6، Drizzle 0.45 + drizzle-kit 0.31، node-postgres، Testcontainers 12، PostgreSQL 18، PowerSync Service 1.29.1 (Sync Streams edition 3)، `@powersync/common` 2.5.0 و`node` 1.3.1 و`web` 2.7.x و`react-native` 2.4.x، Expo SDK 58، OP-SQLite 18.2.5 (SQLCipher)، tsx.

**Spec:** `docs/superpowers/specs/2026-11-29-contracting-erp-design.md` · **Roadmap:** `docs/superpowers/plans/2026-11-29-roadmap.md` · **تقرير M0:** `docs/superpowers/spikes/2026-11-29-m0-report.md` · **خطة M0 (الشكل والأسماء):** `docs/superpowers/plans/2026-11-29-m0-sync-spike.md`

**الفرع:** `m1a-auth-roles-sync` من `master` (`751928a`). commit بعد كل task، و`git push` بعد كل task.

## Global Constraints

- TypeScript `strict` في كل الـ packages، وممنوع `any` في كود الإنتاج.
- ممنوع float في أي حسبة فلوس: decimal.js بس. المبلغ نص عشري برقمين (`"48600.00"`)، والتقريب `ROUND_HALF_UP`. أي مجموع لقايمة بيتعمل بـ `sumMoney(values)`، وممنوع `addMoney(...array)`.
- Postgres: المبالغ `numeric(18,2)`، والكميات `numeric(18,3)`، والفئات `numeric(18,4)`.
- كل صف `id` بتاعه UUIDv7 بيتولد على الجهاز (`newId()`)، وأرقام القيود وسطورها UUIDv5 ثابتة (`journalEntryId` و`journalLineId`) تحت `ENGAZ_NAMESPACE = '6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11'`، وممنوع يتغير.
- رقم المستند: `{TYPE}-{DEVICE}-{YYYY}-{SEQ6}` زي `PV-M03-2026-000412`. كود الجهاز حرف من `D` أو `W` أو `M` + رقمين على الأقل. العداد لكل (كود جهاز، نوع، سنة) ومفتاحه `M03:PV:2026`.
- المستند المترحّل مابيتعدلش. السيرفر مابيرفضش بيانات جهاز: بيخزن ويحجز (`quarantined`) ويرد 2xx. الـ 5xx للأعطال المؤقتة بس (ومنها `503 busy`). أي مستند مترحّل السيرفر حجزه بيتخزن دايماً كصف `quarantined` ومعاه السبب والرقم (لو الرقم سليم)، عشان PowerSync مايرجّعش الجهاز لحالة قديمة.
- كل كتابة من الجهاز على صف مستند بتزوّد `rev` بواحد، والمسودة مابتتمسحش أبداً (`status = 'discarded'`). الجهاز مابيبعتش `DELETE` لجدول مستندات.
- كل جدول على السيرفر فيه `company_id` وعليه RLS. كل استعلام للـ API على بيانات شركة بيتم جوه `withTenant(db, companyId, fn)`. البحث قبل ما نعرف الشركة بيتم بالدالتين `engaz_login_lookup` و`engaz_refresh_lookup` بس.
- الدخول (المخطط 8.2): JWT HS256 مدته 15 دقيقة (`ACCESS_TOKEN_TTL_SECONDS=900`)، وrefresh token مدته 30 يوم وبيتجدد مع كل استخدام (rotation) ومربوط بالجهاز. claims التوكن: `sub` (رقم المستخدم)، `company_id`، `role`، `project_ids`، `device_id`. الـ `kid` هو `dev-key-1` والـ audience `engaz-dev` في dev والاختبارات.
- الباسورد argon2id بحزمة `argon2` (`m=65536, t=3, p=4`). الـ PIN argon2id بـ `@noble/hashes` (`t=2, m=19456, p=1`).
- الأدوار الستة بالظبط وبالترتيب ده: `owner`، `accountant`، `treasurer`، `storekeeper`، `engineer`، `auditor` (`ROLES` في `packages/domain`).
- شركة التطوير الثابتة: `DEV_COMPANY_ID = "00000000-0000-4000-8000-000000000001"`.
- الأدوات: Node 26 (`.nvmrc` = `26`)، pnpm `12.23.0` و`allowBuilds` في `pnpm-workspace.yaml` (مش `onlyBuiltDependencies`)، وأي تبعية native لازم ياخد سطر `allowBuilds` في نفس الـ commit. Turborepo 2.11، TypeScript 7.0.2، vitest 5.1.2، Fastify 5.12، jose 6.2، zod 4.6.7، drizzle-orm 0.45.4، drizzle-kit 0.31، Testcontainers 12.2.2، Postgres 18، PowerSync `journeyapps/powersync-service:1.29.1` (digest `sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635`) وSync Streams `edition: 3`.
- الأجهزة: `@powersync/common` 2.5.0، و`@powersync/node` 1.3.1، و`@powersync/web` 2.7.x، و`@powersync/react-native` 2.4.x، و`@op-engineering/op-sqlite` 18.2.5 (SQLCipher)، وExpo SDK 58. باكدجات Expo بتتسطب بـ `expo install`.
- قبل أي تبعية جديدة: `npm view <pkg>@<version> version engines` وتأكد إنها شغالة على Node 26 وpnpm 12. النسخ اللي في الخطة دي اتشافت في 2026-11-29: `argon2@0.45.2`، و`@noble/hashes@2.4.0`، و`@fastify/rate-limit@11.3.0` (Fastify 5)، و`testcontainers@12.2.2`، و`tsx@4.23.15`، و`zod@4.6.7`.
- أسماء الحزم `@engaz/*`، والمتغيرات `ENGAZ_*`.
- الريبو PUBLIC: ممنوع أي قيمة خاصة بالسيرفر (IP، مسار مفتاح، مستخدم اللوحة، مسارات home أو backup، أسماء مواقع تانية، نظام السيرفر ونسخته) وممنوع أي سر. أي قيمة من دي placeholder بيشاور على `SERVER.md` المحلي. المتغيرين `ENGAZ_SERVER` و`ENGAZ_SSH_KEY` مايتكتبوش في أي ملف. M1a مابيتصلش بالسيرفر خالص.
- قواعد السيرفر المشترك (لما النشر يحصل في M1c): نسخة احتياطية قبل أي تعديل، وممنوع نلمس أي دومين أو كونتينر مش بتاعنا، و`nginx -t` قبل أي reload.
- فحص الأجهزة: Android على الـ emulator الـ headless `engaz-test` بس (`emulator -avd engaz-test -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect`، والعنوان `emulator-5554`، والقفل بـ `adb emu kill`)، وممنوع موبايل أحمد. ممنوع أي نافذة تفتح على شاشة أحمد: Playwright headless (Chrome)، وemulator headless، ونوافذ Electron مستخبية. سكريبتات Playwright وMaestro المساعدة بتتحفظ في scratchpad الـ agent (`$SCRATCHPAD`)، مش في الريبو.
- اختبارات الـ API على Postgres حقيقي (Testcontainers)، واختبار نطاق المزامنة على صورة PowerSync الحقيقية.
- قرارات مش هنرجعلها: الـ offline كامل على كل الأجهزة (ترحيل واعتماد وترقيم)، وتطبيق Expo Universal واحد بنفس المميزات على الموبايل، وكل الموديولات في المرحلة 1، والجهاز الجديد بيتسجل من غير موافقة، والمزامنة بـ PowerSync (قرار M0).
- **برا M1a** (في M1b وM1c): نظام التصميم و`packages/ui`، وهيكل التطبيق والقايمة والرئيسية حسب الدور، وi18n وRTL والتفقيط، وCI وproduction وpgBackRest وUptime Kuma، وتغليف Electron وتحويله لـ TypeScript و`safeStorage`، وEAS Build. شاشات التطبيق في M1a أقل حاجة تكفي للدخول والـ PIN وتجربة الأدوار.

## File Structure

| المسار | المسؤولية | Task |
|---|---|---|
| `packages/domain/src/money.ts` | الفلوس + `sumMoney` + رفض `NaN`/`Infinity` | 1 |
| `packages/domain/src/text.ts` | تنضيف النصوص (surrogates، NUL، القص) | 1 |
| `packages/domain/src/numbering.ts` | `counterKey(deviceCode, type, year)` | 1 |
| `packages/domain/src/roles.ts` | الأدوار الستة، الصلاحيات، `Principal`، نطاق المشروعات، الملكية، حدود الاعتماد | 2 |
| `packages/domain/src/schemas.ts` | zod schemas مشتركة: صف سند الصرف وصف سجل التعديلات | 3 |
| `packages/domain/src/quarantine.ts` | أسباب الحجز | 3 |
| `packages/domain/src/constants.ts` | `DEV_USER_EMAILS` لبيانات التطوير | 19 |
| `packages/db/src/schema.ts` | جداول السيرفر الجديدة والمعدّلة | 4، 8، 12، 13 |
| `packages/db/src/client-schema.ts` | جداول الأجهزة (synced + local-only) | 4، 13، 15، 16 |
| `packages/db/src/tenant.ts` | `withTenant` و`withAppRole` و`Tx` | 4 |
| `packages/db/migrations/0002..0006` | الجداول، RLS، الأجهزة، hash الحجز، هوية السند | 4، 8، 12، 13 |
| `packages/db/test/migrations.test.ts` | RLS، audit append-only، الـ publication | 4 |
| `packages/sync/src/keys.ts` | مفتاح ملف المزامنة لكل جهاز (HKDF) | 6 |
| `packages/sync/src/sync-file.ts` | ملف المزامنة v2 (header ظاهر + AAD) | 6 |
| `apps/api/src/config.ts`، `server.ts`، `app.ts` | الإعدادات، `127.0.0.1`، dev routes opt-in، rate limit، `503 busy` | 5، 8، 12 |
| `apps/api/src/auth/passwords.ts` | argon2id | 7 |
| `apps/api/src/auth/tokens.ts` | access token وrefresh token | 7 |
| `apps/api/src/auth/guard.ts` | `requireAuth` و`requirePermission` | 8 |
| `apps/api/src/auth/sessions.ts` | login وrefresh وlogout والقفل بعد المحاولات | 8 |
| `apps/api/src/devices.ts`، `principal.ts`، `audit.ts` | الأجهزة، صلاحيات المستخدم، سجل التعديلات من السيرفر | 8 |
| `apps/api/src/routes/auth.ts`، `dev-token.ts` | مسارات الدخول، وتوكن dev بسر إجباري | 8 |
| `apps/api/src/routes/admin-*.ts` | المستخدمين، المشروعات والخزائن والمخازن وملكيتها، الأجهزة وإلغاؤها | 10 |
| `apps/api/src/routes/sync-upload.ts`، `sync-import.ts`، `ingest/context.ts` | هوية الجهاز والصلاحية في الرفع والاستيراد | 11 |
| `apps/api/src/ingest/quarantine.ts` | صف الحجز في savepoint + fallback + قص + hash | 12 |
| `apps/api/src/ingest/vouchers.ts` | `rev` والإلغاء والصلاحيات والملكية وحجز المترحّل دايماً | 13 |
| `apps/api/src/ingest/journal.ts`، `audit-ops.ts` | مقارنة القيود، واستقبال سجل التعديلات | 14 |
| `infra/dev/powersync/sync-config.yaml` | Sync Streams حسب الدور | 9 |
| `apps/api/test/powersync-stack.ts`، `streams.test.ts` | Postgres + PowerSync حقيقي ونطاق كل دور | 9 |
| `packages/data/src/api-client.ts`، `session.ts`، `token-manager.ts`، `wipe.ts` | الدخول على الجهاز، الجلسة، تجديد التوكن، المسح عن بعد | 15 |
| `packages/data/src/pin.ts`، `key-wrap.ts` | الـ PIN، ومفتاح داتابيز الويب ورا الـ PIN | 16 |
| `packages/data/src/vouchers.ts`، `audit.ts` | السندات بـ `rev` والإلغاء والصلاحيات وسجل التعديلات | 17 |
| `packages/data/test/crash.test.ts`، `test/fixtures/finalize-child.ts` | SIGKILL حقيقي في نص الترحيل | 18 |
| `apps/api/scripts/seed-dev.ts`، `tools/spike/src/converge.ts` | بيانات تطوير لكل الأدوار، وconverge حسب الدور | 19 |
| `apps/app/src/app-state.tsx`، `src/screens/*`، `app/*`، `src/db/*` | دخول وPIN ورئيسية بسيطة حسب الدور ومسح الجهاز | 20 |

## قرارات مفترضة محتاجة تأكيد

المخطط ماحسمش النقط دي. الخطة ماشية بالافتراضي المكتوب، والمراجع يأكدها مع أحمد قبل التنفيذ. كل قرار ليه رقم بيتذكر في الكود والاختبارات.

| # | الموضوع | الافتراضي في الخطة |
|---|---|---|
| A1 | سياسة الباسورد | من 10 لـ 128 حرف، من غير شروط تركيب (NIST). |
| A2 | القفل بعد محاولات فاشلة | 5 محاولات غلط ورا بعض = قفل 15 دقيقة (`429 too_many_attempts`)، والعداد بيتصفر مع أول دخول صح. وكمان rate limit 10 طلبات في الدقيقة لكل IP على login وrefresh. الرد `429` بيكشف إن الحساب موجود، ومقبول. |
| A3 | مدة التوكنات | access 15 دقيقة وrefresh 30 يوم (من المخطط). refresh بيتجدد مع كل استخدام، ولو refresh قديم اتستخدم تاني كل جلسات الجهاز بتتلغي. |
| A4 | الـ PIN | 6 أرقام، مرفوض لو كله رقم واحد أو متسلسل (`123456`، `654321`). بيتطلب مع كل فتح للتطبيق (من غير قفل تلقائي بعد مدة في M1a). |
| A5 | محاولات الـ PIN والمسح | 5 محاولات غلط = الـ PIN يتقفل. على الموبايل لازم دخول بالباسورد online وبعده الـ PIN يرجع يشتغل. على الويب مفتاح الداتابيز متشفّر بالـ PIN، فالقفل معناه تسجيل خروج ومسح البيانات المحلية (والبيانات بترجع من السيرفر). مفيش مسح تلقائي على الموبايل بسبب الـ PIN. |
| A6 | المسح عن بعد | بيحصل بس لما صاحب الشركة يلغي الجهاز ويختار "إلغاء ومسح". الإلغاء من غير مسح بيوقف المزامنة والرفع وبيسيب البيانات. ملف مزامنة من جهاز ملغي بيترفض `403 device_revoked`. الإلغاء بيوصل لـ PowerSync لما التوكن الحالي يخلص (أقصى حد 15 دقيقة). |
| A7 | مستخدم واحد لكل تسطيبة | تغيير المستخدم على نفس الجهاز = تسجيل خروج (تنبيه لو فيه حاجة ماترفعتش) + مسح + جهاز جديد بكود جديد. تسجيل الخروج بيلغي الجهاز (`revoked_reason = 'signed_out'`). |
| A8 | مين بياخد إيه (5.9) | owner وaccountant وauditor: كل بيانات الشركة ومعاها القيود وسجل التعديلات. treasurer: كل المشروعات وكل الخزائن (ومنها العهد والبنوك) وكل سندات الصرف، من غير قيود ولا سجل تعديلات. storekeeper: كل المشروعات ومخازنه بس. engineer: مشروعاته، وخزائنه (`owner_user_id`)، وسندات مشروعاته. الكل: الشركة، وصفه في `users`، ومشروعاته في `user_projects`، والفترات. |
| A9 | نطاق المشروعات | بيتطبق على المهندس بس في M1a. باقي الأدوار على مستوى الشركة، و`user_projects` مسموحة للمهندس بس (الـ API بيرفض غير كده وبيمسحها لو الدور اتغير). |
| A10 | حدود الاعتماد | owner من غير حد (`null`) وماينفعش يتحطله حد. accountant افتراضي `100000.00`. الباقي `0.00`. الـ auditor ماينفعش يعتمد. الأحداث نفسها (جدول `approvals`) في M2. |
| A11 | 5.7 مع جهاز واحد مالك | (لـ M2) الجهاز اللي عمل المستند بيرقّمه وهو `final`، والسيرفر بيرحّل القيد لما يوصله آخر اعتماد مطلوب. جهاز المعتمد يقدر يحسب نفس القيد offline لأن رقمه UUIDv5 ثابت، والسيرفر بيشيل المكرر. ده اقتراح تقرير M0. |
| A12 | ملكية الخزائن والمخازن | bank: جهاز accountant أو treasurer (المخطط 5.4). custody (عهدة): جهاز مهندس. cash: جهاز owner أو accountant أو treasurer أو engineer. warehouse: جهاز storekeeper. نقل الملكية في M1a أمر من صاحب الشركة online، ومستند التسليم والاستلام في M2/M4. |
| A13 | استيراد ملف المزامنة | owner وaccountant بس. العمليات بتتنسب للجهاز اللي عمل الملف وبصلاحيات صاحبه وقت الاستيراد. |
| A14 | بيانات M0 على dev وstaging | migration `0004` بتمسح بيانات التجربة (أجهزة ومستندات وقيود وحجز)، لأن `devices.user_id` بقى UUID مربوط بمستخدم حقيقي. لازم نسخة احتياطية لـ staging قبل نشر M1a (في M1c). |
| A15 | تغيير الدور وهو offline | الاستقبال بيستخدم صلاحيات المستخدم وقت الرفع، فشغل قديم ممكن يتحجز `forbidden` أو `out_of_scope` والمحاسب يقرر. |
| A16 | مفتاح الويب وElectron | مفتاح الداتابيز على الويب بيتشفّر بمفتاح من الـ PIN (argon2id + AES-GCM) ومابيتخزنش خام. `safeStorage` في Electron في M1c. |
| A17 | الدخول بموبايل | الدخول بالإيميل أو رقم الموبايل كما هو مكتوب (`+201...`)، والإيميل من غير حساسية لحالة الحروف وفريد على مستوى السيرفر كله. |

---

### Task 1: الفلوس والنصوص والعدادات لكل كود جهاز

**Files:**
- Modify: `packages/domain/src/money.ts`، `packages/domain/src/money.test.ts`
- Modify: `packages/domain/src/ids.test.ts`
- Modify: `packages/domain/src/numbering.ts`، `packages/domain/src/numbering.test.ts`
- Create: `packages/domain/src/text.ts`، `packages/domain/src/text.test.ts`
- Modify: `packages/domain/src/posting.ts`، `packages/domain/src/index.ts`
- Modify: `packages/data/src/queries.ts`، `packages/data/src/vouchers.ts`، `packages/data/test/vouchers.test.ts`
- Modify: `apps/api/src/ingest/db-errors.ts`

**Interfaces:**
- Consumes: الموجود في `packages/domain` من M0.
- Produces:
  - `sumMoney(values: readonly MoneyString[]): MoneyString`، وكل دوال الفلوس بترمي على `"NaN"` و`"Infinity"`.
  - `counterKey(deviceCode: string, type: DocType, year: number): string` بيرجّع `'M03:PV:2026'`.
  - `toWellFormedText(value: string): string`، و`hasNul(value: string): boolean`، و`truncateText(value: string, maxLength: number): string` من `@engaz/domain`.

- [ ] **Step 1: اعمل الفرع**

Run:
```bash
git switch master && git pull --ff-only && git switch -c m1a-auth-roles-sync
```
Expected: `Switched to a new branch 'm1a-auth-roles-sync'`.

- [ ] **Step 2: اكتب الاختبارات الفاشلة**

ضيف في آخر `describe('money', ...)` في `packages/domain/src/money.test.ts`، وغيّر سطر الـ import:
```ts
import { addMoney, compareMoney, isZero, lineAmount, sumMoney, toMoney } from './money';
```
```ts
  it('sums a large list without spreading arguments', () => {
    const values = Array.from({ length: 200_000 }, () => '0.01');
    expect(sumMoney(values)).toBe('2000.00');
    expect(sumMoney([])).toBe('0.00');
  });

  it('rejects NaN and Infinity in every helper', () => {
    for (const bad of ['NaN', 'Infinity', '-Infinity']) {
      expect(() => toMoney(bad)).toThrow();
      expect(() => addMoney('1.00', bad)).toThrow();
      expect(() => sumMoney([bad])).toThrow();
      expect(() => lineAmount(bad, '1')).toThrow();
      expect(() => compareMoney(bad, '1.00')).toThrow();
      expect(() => isZero(bad)).toThrow();
    }
  });
```

ضيف في آخر `describe('ids', ...)` في `packages/domain/src/ids.test.ts`، وغيّر الـ import:
```ts
import { ENGAZ_NAMESPACE, journalEntryId, journalLineId, newId } from './ids';
```
```ts
  it('pins ENGAZ_NAMESPACE with golden values', () => {
    expect(ENGAZ_NAMESPACE).toBe('6f1c7a52-3c1e-4c2a-9a37-2f0b6f0d8e11');
    expect(journalEntryId(DOC, 1)).toBe('759d5167-5bcd-5f3c-a779-8c6b3b983031');
    expect(journalLineId('759d5167-5bcd-5f3c-a779-8c6b3b983031', 1)).toBe('a4b5a39a-566c-5279-913d-d72dc608cb56');
  });
```

في `packages/domain/src/numbering.test.ts` بدّل الاختبار `keys counters by document type and year` بالاتنين دول:
```ts
  it('keys counters by device code, document type and year', () => {
    expect(counterKey('M03', 'PV', 2026)).toBe('M03:PV:2026');
    expect(counterKey('M04', 'PV', 2026)).not.toBe(counterKey('M03', 'PV', 2026));
  });

  it('rejects counter keys with a bad device code or year', () => {
    expect(() => counterKey('Z9', 'PV', 2026)).toThrow();
    expect(() => counterKey('M03', 'PV', 1999)).toThrow();
  });
```

`packages/domain/src/text.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { hasNul, toWellFormedText, truncateText } from './text';

describe('text', () => {
  it('replaces lone surrogates and keeps valid pairs', () => {
    expect(toWellFormedText('a\uD83Db\uDE00c😀')).toBe('a�b�c😀');
  });

  it('detects NUL', () => {
    expect(hasNul('a\u0000b')).toBe(true);
    expect(hasNul('ab')).toBe(false);
  });

  it('truncates without leaving half a surrogate pair', () => {
    expect(truncateText('abc', 5)).toBe('abc');
    expect(truncateText('abcdef', 3)).toBe('abc');
    expect(truncateText('ab😀', 3)).toBe('ab�');
  });
});
```

- [ ] **Step 3: شغّل الاختبارات واتأكد إنها فاشلة**

Run: `pnpm --filter @engaz/domain test`
Expected: FAIL. `money.test.ts` فيه `does not provide an export named 'sumMoney'`، و`text.test.ts` فيه `Failed to load url ./text`، و`numbering.test.ts` فيه `expected 'PV:M03' to be 'M03:PV:2026'` أو خطأ في عدد الـ arguments. اختبار الـ golden في `ids.test.ts` بيعدّي من الأول (بيثبّت سلوك موجود).

- [ ] **Step 4: اكتب الكود**

`packages/domain/src/money.ts` (الملف كله):
```ts
import Decimal from 'decimal.js';

const Money = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Canonical decimal string with exactly two fraction digits, e.g. "48600.00". */
export type MoneyString = string;

/** Parses a decimal and refuses NaN and Infinity, which decimal.js accepts as strings. */
function parse(value: string | number): Decimal {
  const parsed = new Money(value);
  if (!parsed.isFinite()) throw new Error(`Invalid money value: ${String(value)}`);
  return parsed;
}

function round2(value: Decimal): MoneyString {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
}

export function toMoney(value: string | number): MoneyString {
  return round2(parse(value));
}

/** Sums any number of amounts with a loop, never by spreading arguments (RangeError past ~100k). */
export function sumMoney(values: readonly MoneyString[]): MoneyString {
  let total = new Money(0);
  for (const value of values) total = total.plus(parse(value));
  return round2(total);
}

export function addMoney(...values: MoneyString[]): MoneyString {
  return sumMoney(values);
}

export function lineAmount(quantity: string, unitPrice: string): MoneyString {
  return round2(parse(quantity).times(parse(unitPrice)));
}

export function isZero(value: MoneyString): boolean {
  return parse(value).isZero();
}

export function compareMoney(a: MoneyString, b: MoneyString): -1 | 0 | 1 {
  return parse(a).comparedTo(parse(b)) as -1 | 0 | 1;
}
```

`packages/domain/src/text.ts`:
```ts
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/**
 * Replaces every lone UTF-16 surrogate with U+FFFD, as the UTF-8 encoder does for text columns.
 * Without it, jsonb rejects the `\udXXX` escape that JSON.stringify keeps (22P02).
 */
export function toWellFormedText(value: string): string {
  return value.replace(LONE_SURROGATE, '�');
}

export function hasNul(value: string): boolean {
  return value.includes('\u0000');
}

/** Cuts to maxLength UTF-16 units; a pair split at the edge becomes U+FFFD. */
export function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return toWellFormedText(value.slice(0, maxLength));
}
```

في `packages/domain/src/numbering.ts` بدّل `counterKey` بده:
```ts
/** Counters live per device code, so a re-registered device (new code) starts its own series at 1. */
export function counterKey(deviceCode: string, type: DocType, year: number): string {
  if (!isDeviceCode(deviceCode)) throw new Error(`Invalid device code: ${deviceCode}`);
  if (!Number.isInteger(year) || year < 2000 || year > 2999) throw new Error(`Invalid year: ${year}`);
  return `${deviceCode}:${type}:${year}`;
}
```

في `packages/domain/src/posting.ts` غيّر الـ import و`assertBalanced`:
```ts
import { compareMoney, sumMoney, toMoney, type MoneyString } from './money';
```
```ts
export function assertBalanced(entry: JournalEntry): void {
  const debit = sumMoney(entry.lines.map((line) => line.debit));
  const credit = sumMoney(entry.lines.map((line) => line.credit));
  if (compareMoney(debit, credit) !== 0) {
    throw new UnbalancedEntryError(`Entry ${entry.id} is unbalanced: debit ${debit} != credit ${credit}`);
  }
}
```
وضيف السطر ده جوه `class UnbalancedEntryError` عشان الاسم يظهر في اللوج:
```ts
export class UnbalancedEntryError extends Error {
  override name = 'UnbalancedEntryError';
}
```

`packages/domain/src/index.ts`:
```ts
export * from './constants';
export * from './ids';
export * from './money';
export * from './numbering';
export * from './posting';
export * from './text';
```

- [ ] **Step 5: حدّث اللي بيستخدموا الدوال دي**

`packages/data/src/queries.ts`: غيّر الـ import و`trialBalance`:
```ts
import { sumMoney, type MoneyString } from '@engaz/domain';
```
```ts
/** Sums every posted line with decimal math; never with SQLite REAL. */
export async function trialBalance(db: AbstractPowerSyncDatabase): Promise<{ debit: MoneyString; credit: MoneyString }> {
  const rows = await db.getAll<{ debit: string; credit: string }>('SELECT debit, credit FROM journal_lines');
  return { debit: sumMoney(rows.map((row) => row.debit)), credit: sumMoney(rows.map((row) => row.credit)) };
}
```

`packages/data/src/vouchers.ts`: بدّل السطر
```ts
    const key = counterKey('PV', year);
```
بـ
```ts
    const key = counterKey(device.deviceCode, 'PV', year);
```

ضيف في آخر `describe('vouchers on the device', ...)` في `packages/data/test/vouchers.test.ts`، وضيف `requireLocalDevice, saveLocalDevice` للـ import من `'../src/device'`:
```ts
import { requireLocalDevice, saveLocalDevice } from '../src/device';
```
```ts
  it('starts a new series when the device gets a new code', async () => {
    db = await openRegisteredDb('M01');
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M01-2026-000001');
    const device = await requireLocalDevice(db);
    await saveLocalDevice(db, { ...device, deviceCode: 'M02' });
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M02-2026-000001');
  });
```

`apps/api/src/ingest/db-errors.ts`: امسح `LONE_SURROGATE` والدالة `toWellFormedText` اللي في الملف، وحط مكانهم:
```ts
import { toWellFormedText } from '@engaz/domain';

export { toWellFormedText };
```
(الـ import ده يتحط فوق مع باقي الـ imports، و`sanitizeForPg` بتفضل بتستخدم `toWellFormedText` زي ما هي.)

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/domain test && pnpm --filter @engaz/data test && pnpm --filter @engaz/api test -- db-errors && pnpm typecheck`
Expected: domain `Test Files 5 passed`، `Tests 26 passed`. data `Tests 12 passed`. api `db-errors.test.ts` كله PASS. typecheck من غير أخطاء.

- [ ] **Step 7: Commit**

```bash
git add packages/domain packages/data apps/api/src/ingest/db-errors.ts
git commit -m "feat(domain): sumMoney, NaN guard, per-device-code counters, shared text helpers"
git push -u origin m1a-auth-roles-sync
```

---

### Task 2: الأدوار الستة والصلاحيات

**Files:**
- Create: `packages/domain/src/roles.ts`، `packages/domain/src/roles.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Consumes: `compareMoney`، `toMoney`، `MoneyString` (Task 1).
- Produces:
  - `ROLES: readonly ['owner','accountant','treasurer','storekeeper','engineer','auditor']`، و`type Role`، و`isRole(value: unknown): value is Role`.
  - `type SyncScope = 'full' | 'treasury' | 'stores' | 'site'`، و`syncScopeFor(role: Role): SyncScope`.
  - `type Permission = 'pv.write' | 'sync.import' | 'users.manage' | 'devices.manage' | 'assets.manage' | 'audit.read'`، و`can(role: Role, permission: Permission): boolean`.
  - `interface Principal { userId; companyId; deviceId; role: Role; projectIds: readonly string[]; approvalLimit: MoneyString | null }`.
  - `hasProjectScope(role)`، و`canActOnProject(principal, projectId: string | null): boolean`.
  - `type CashBoxKind = 'cash' | 'bank' | 'custody'`، و`interface CashBoxRef { id; kind: CashBoxKind; ownerDeviceId: string | null; accountCode: string }`.
  - `type VoucherDenial = 'forbidden' | 'out_of_scope' | 'not_owner' | 'unknown_cash_box'`، و`voucherWriteDenial(principal, { projectId, cashBox }): VoucherDenial | null`.
  - `canOwnAsset(role: Role, kind: CashBoxKind | 'warehouse'): boolean`.
  - `DEFAULT_APPROVAL_LIMIT: Record<Role, MoneyString | null>`، و`canApproveAmount(principal, amount): boolean`.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`packages/domain/src/roles.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  can,
  canActOnProject,
  canApproveAmount,
  canOwnAsset,
  DEFAULT_APPROVAL_LIMIT,
  isRole,
  ROLES,
  syncScopeFor,
  voucherWriteDenial,
  type CashBoxRef,
  type Principal,
} from './roles';

const base: Principal = { userId: 'u1', companyId: 'c1', deviceId: 'd1', role: 'treasurer', projectIds: [], approvalLimit: '0.00' };
const ownBox: CashBoxRef = { id: 'b1', kind: 'cash', ownerDeviceId: 'd1', accountCode: '1101' };

describe('roles', () => {
  it('has exactly the six fixed roles', () => {
    expect([...ROLES]).toEqual(['owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor']);
    expect(isRole('owner')).toBe(true);
    expect(isRole('admin')).toBe(false);
    expect(isRole(7)).toBe(false);
  });

  it('maps each role to one sync scope', () => {
    expect(ROLES.map(syncScopeFor)).toEqual(['full', 'full', 'treasury', 'stores', 'site', 'full']);
  });

  it('grants permissions per spec 8.1', () => {
    expect(can('owner', 'users.manage')).toBe(true);
    expect(can('accountant', 'users.manage')).toBe(false);
    expect(can('accountant', 'sync.import')).toBe(true);
    expect(can('treasurer', 'sync.import')).toBe(false);
    expect(can('auditor', 'pv.write')).toBe(false);
    expect(can('auditor', 'audit.read')).toBe(true);
    expect(can('storekeeper', 'pv.write')).toBe(false);
    expect(can('engineer', 'pv.write')).toBe(true);
  });
});

describe('project scope', () => {
  it('limits engineers to their projects and leaves other roles company-wide (A9)', () => {
    const engineer: Principal = { ...base, role: 'engineer', projectIds: ['p1'] };
    expect(canActOnProject(engineer, 'p1')).toBe(true);
    expect(canActOnProject(engineer, 'p2')).toBe(false);
    expect(canActOnProject(engineer, null)).toBe(false);
    expect(canActOnProject(base, 'p2')).toBe(true);
    expect(canActOnProject(base, null)).toBe(true);
  });
});

describe('voucherWriteDenial', () => {
  it('allows a treasurer paying from a box this device owns', () => {
    expect(voucherWriteDenial(base, { projectId: null, cashBox: ownBox })).toBeNull();
  });

  it('denies read-only and storekeeper roles', () => {
    expect(voucherWriteDenial({ ...base, role: 'auditor' }, { projectId: null, cashBox: ownBox })).toBe('forbidden');
    expect(voucherWriteDenial({ ...base, role: 'storekeeper' }, { projectId: null, cashBox: ownBox })).toBe('forbidden');
  });

  it('denies engineers outside their projects', () => {
    const engineer: Principal = { ...base, role: 'engineer', projectIds: ['p1'] };
    expect(voucherWriteDenial(engineer, { projectId: 'p2', cashBox: ownBox })).toBe('out_of_scope');
    expect(voucherWriteDenial(engineer, { projectId: 'p1', cashBox: ownBox })).toBeNull();
  });

  it('denies paying from a box another device owns, or an unknown box', () => {
    expect(voucherWriteDenial(base, { projectId: null, cashBox: { ...ownBox, ownerDeviceId: 'd2' } })).toBe('not_owner');
    expect(voucherWriteDenial(base, { projectId: null, cashBox: { ...ownBox, ownerDeviceId: null } })).toBe('not_owner');
    expect(voucherWriteDenial(base, { projectId: null, cashBox: null })).toBe('unknown_cash_box');
  });
});

describe('asset ownership (A12)', () => {
  it('keeps banks on accountant or treasurer devices and custody on engineers', () => {
    expect(canOwnAsset('treasurer', 'bank')).toBe(true);
    expect(canOwnAsset('engineer', 'bank')).toBe(false);
    expect(canOwnAsset('engineer', 'custody')).toBe(true);
    expect(canOwnAsset('treasurer', 'custody')).toBe(false);
    expect(canOwnAsset('storekeeper', 'warehouse')).toBe(true);
    expect(canOwnAsset('auditor', 'cash')).toBe(false);
  });
});

describe('approval limits (A10)', () => {
  it('lets the owner approve any amount and caps everyone else', () => {
    expect(canApproveAmount({ ...base, role: 'owner', approvalLimit: null }, '99999999.00')).toBe(true);
    const accountant: Principal = { ...base, role: 'accountant', approvalLimit: DEFAULT_APPROVAL_LIMIT.accountant };
    expect(canApproveAmount(accountant, '100000.00')).toBe(true);
    expect(canApproveAmount(accountant, '100000.01')).toBe(false);
    expect(canApproveAmount({ ...base, approvalLimit: '0.00' }, '1.00')).toBe(false);
    expect(canApproveAmount({ ...base, role: 'auditor', approvalLimit: '50.00' }, '1.00')).toBe(false);
    expect(canApproveAmount({ ...base, role: 'accountant', approvalLimit: null }, '1.00')).toBe(false);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/domain test -- roles`
Expected: FAIL بـ `Failed to load url ./roles`.

- [ ] **Step 3: اكتب الكود**

`packages/domain/src/roles.ts`:
```ts
import { compareMoney, toMoney, type MoneyString } from './money';

export const ROLES = ['owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

/** One value per role; Sync Streams filter on users.sync_scope with plain equality (spec 5.9). */
export type SyncScope = 'full' | 'treasury' | 'stores' | 'site';

const SYNC_SCOPE: Record<Role, SyncScope> = {
  owner: 'full',
  accountant: 'full',
  treasurer: 'treasury',
  storekeeper: 'stores',
  engineer: 'site',
  auditor: 'full',
};

export function syncScopeFor(role: Role): SyncScope {
  return SYNC_SCOPE[role];
}

export type Permission =
  | 'pv.write' // create, edit, discard and post payment vouchers
  | 'sync.import' // import a sync file made by another device (A13)
  | 'users.manage'
  | 'devices.manage'
  | 'assets.manage' // projects, cash boxes, warehouses and their owner devices
  | 'audit.read';

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ['pv.write', 'sync.import', 'users.manage', 'devices.manage', 'assets.manage', 'audit.read'],
  accountant: ['pv.write', 'sync.import', 'audit.read'],
  treasurer: ['pv.write'],
  storekeeper: [],
  engineer: ['pv.write'],
  auditor: ['audit.read'],
};

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS[role].includes(permission);
}

/** Who is acting, from which device, with which limits. Built from the server's view of the user. */
export interface Principal {
  userId: string;
  companyId: string;
  deviceId: string;
  role: Role;
  /** Only meaningful for engineers (A9): the projects they may see and act on. */
  projectIds: readonly string[];
  /** null = no limit, owner only (A10). */
  approvalLimit: MoneyString | null;
}

export function hasProjectScope(role: Role): boolean {
  return role === 'engineer';
}

export function canActOnProject(principal: Principal, projectId: string | null): boolean {
  if (!hasProjectScope(principal.role)) return true;
  return projectId !== null && principal.projectIds.includes(projectId);
}

export type CashBoxKind = 'cash' | 'bank' | 'custody';

export interface CashBoxRef {
  id: string;
  kind: CashBoxKind;
  ownerDeviceId: string | null;
  accountCode: string;
}

export type VoucherDenial = 'forbidden' | 'out_of_scope' | 'not_owner' | 'unknown_cash_box';

/** Spec 5.4 + 8.1: the same check runs in packages/data before a write and in ingest after upload. */
export function voucherWriteDenial(
  principal: Principal,
  target: { projectId: string | null; cashBox: CashBoxRef | null },
): VoucherDenial | null {
  if (!can(principal.role, 'pv.write')) return 'forbidden';
  if (!canActOnProject(principal, target.projectId)) return 'out_of_scope';
  if (!target.cashBox) return 'unknown_cash_box';
  if (target.cashBox.ownerDeviceId !== principal.deviceId) return 'not_owner';
  return null;
}

const OWNER_ROLES: Record<CashBoxKind | 'warehouse', readonly Role[]> = {
  cash: ['owner', 'accountant', 'treasurer', 'engineer'],
  bank: ['accountant', 'treasurer'],
  custody: ['engineer'],
  warehouse: ['storekeeper'],
};

/** Which role's device may own each kind of cash box or a warehouse (A12). */
export function canOwnAsset(role: Role, kind: CashBoxKind | 'warehouse'): boolean {
  return OWNER_ROLES[kind].includes(role);
}

export const DEFAULT_APPROVAL_LIMIT: Record<Role, MoneyString | null> = {
  owner: null,
  accountant: '100000.00',
  treasurer: '0.00',
  storekeeper: '0.00',
  engineer: '0.00',
  auditor: '0.00',
};

export function canApproveAmount(principal: Principal, amount: MoneyString): boolean {
  if (principal.role === 'auditor') return false;
  if (principal.approvalLimit === null) return principal.role === 'owner';
  if (compareMoney(principal.approvalLimit, '0.00') <= 0) return false;
  return compareMoney(toMoney(amount), principal.approvalLimit) <= 0;
}
```

ضيف في `packages/domain/src/index.ts`:
```ts
export * from './roles';
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/domain test && pnpm --filter @engaz/domain typecheck`
Expected: `Test Files 6 passed`، `Tests 36 passed`، والـ typecheck نضيف.

- [ ] **Step 5: Commit**

```bash
git add packages/domain
git commit -m "feat(domain): six fixed roles, permissions, project scope, ownership and approval limits"
git push
```

---

### Task 3: schemas مشتركة للمستندات وأسباب الحجز

**Files:**
- Modify: `packages/domain/package.json`
- Create: `packages/domain/src/schemas.ts`، `packages/domain/src/quarantine.ts`، `packages/domain/src/schemas.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Consumes: `toMoney`، `compareMoney` (Task 1)، و`hasNul`، `toWellFormedText` (Task 1).
- Produces:
  - `VOUCHER_STATUSES = ['draft', 'posted', 'discarded']`.
  - `paymentVoucherRowSchema` (zod object، أسماء الأعمدة snake_case زي الجدول) و`type PaymentVoucherRow`. الحقول: `company_id`، `device_id`، `doc_number`، `seq`، `status`، `doc_date`، `amount`، `cash_box_id`، `cash_account`، `expense_account`، `project_id`، `memo`، `rev`، `created_at`.
  - `auditEntryRowSchema` و`type AuditEntryRow`: `company_id`، `user_id`، `device_id`، `action`، `table_name`، `row_id`، `before`، `after` (object أو نص JSON أو null)، `device_at`.
  - `QUARANTINE_REASONS` و`type QuarantineReason`.

- [ ] **Step 1: ضيف zod لـ domain**

Run: `pnpm --filter @engaz/domain add zod@^4.6.7`
Expected: `packages/domain/package.json` فيه `"zod": "^4.6.7"` تحت `dependencies`.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`packages/domain/src/schemas.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { QUARANTINE_REASONS } from './quarantine';
import { auditEntryRowSchema, paymentVoucherRowSchema } from './schemas';

const row = {
  company_id: '00000000-0000-4000-8000-000000000001',
  device_id: '0193a0c4-0000-7000-8000-0000000000d1',
  doc_number: null,
  seq: null,
  status: 'draft',
  doc_date: '2026-11-28',
  amount: '48600',
  cash_box_id: '0193a0c4-0000-7000-8000-0000000000b1',
  cash_account: '1101-SITE',
  expense_account: '5201-LABOR',
  project_id: null,
  memo: 'يوميات',
  rev: 1,
  created_at: '2026-11-28T08:00:00.000Z',
};

describe('paymentVoucherRowSchema', () => {
  it('normalizes the amount and fills optional fields', () => {
    const parsed = paymentVoucherRowSchema.parse({ ...row, memo: undefined, project_id: undefined });
    expect(parsed.amount).toBe('48600.00');
    expect(parsed.memo).toBeNull();
    expect(parsed.project_id).toBeNull();
  });

  it.each([
    ['zero amount', { amount: '0.00' }],
    ['negative amount', { amount: '-5' }],
    ['17 integer digits', { amount: '12345678901234567' }],
    ['impossible date', { doc_date: '2026-02-30' }],
    ['year before 2000', { doc_date: '1999-12-31' }],
    ['unknown status', { status: 'approved' }],
    ['rev zero', { rev: 0 }],
    ['missing cash box', { cash_box_id: undefined }],
    ['NUL in memo', { memo: 'a\u0000b' }],
    ['memo over 500 chars', { memo: 'x'.repeat(501) }],
    ['created_at not ISO', { created_at: 'yesterday' }],
  ])('rejects %s', (_label, override) => {
    expect(paymentVoucherRowSchema.safeParse({ ...row, ...override }).success).toBe(false);
  });

  it('replaces lone surrogates in free text so a replay compares equal', () => {
    expect(paymentVoucherRowSchema.parse({ ...row, memo: 'a\ud83db' }).memo).toBe('a�b');
  });

  it('accepts a discarded tombstone', () => {
    expect(paymentVoucherRowSchema.parse({ ...row, status: 'discarded', rev: 3 }).status).toBe('discarded');
  });
});

describe('auditEntryRowSchema', () => {
  const entry = {
    company_id: row.company_id,
    user_id: '0193a0c4-0000-7000-8000-0000000000e1',
    device_id: row.device_id,
    action: 'pv.create',
    table_name: 'payment_vouchers',
    row_id: '0193a0c4-0000-7000-8000-000000000001',
    before: null,
    after: '{"amount":"48600.00"}',
    device_at: '2026-11-28T08:00:00.000Z',
  };

  it('parses before/after stored as JSON text on the device', () => {
    expect(auditEntryRowSchema.parse(entry).after).toEqual({ amount: '48600.00' });
  });

  it('rejects a JSON array or broken JSON in after', () => {
    expect(auditEntryRowSchema.safeParse({ ...entry, after: '[1]' }).success).toBe(false);
    expect(auditEntryRowSchema.safeParse({ ...entry, after: '{' }).success).toBe(false);
  });

  it('rejects an action outside the dotted lowercase form', () => {
    expect(auditEntryRowSchema.safeParse({ ...entry, action: 'DROP TABLE' }).success).toBe(false);
  });
});

describe('quarantine reasons', () => {
  it('covers the reasons listed in spec 5.5', () => {
    for (const reason of ['period_closed', 'not_owner', 'entry_mismatch', 'duplicate_number', 'forbidden'] as const) {
      expect(QUARANTINE_REASONS).toContain(reason);
    }
  });
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/domain test -- schemas`
Expected: FAIL بـ `Failed to load url ./quarantine`.

- [ ] **Step 4: اكتب الكود**

`packages/domain/src/quarantine.ts`:
```ts
/** Every reason the server can hold an op for (spec 5.5). The device shows these to the user. */
export const QUARANTINE_REASONS = [
  'invalid_payload',
  'company_mismatch',
  'device_mismatch',
  'id_conflict',
  'immutable_document',
  'rev_conflict',
  'delete_not_allowed',
  'append_only',
  'bad_number',
  'duplicate_number',
  'period_closed',
  'read_only_table',
  'unknown_table',
  'forbidden',
  'out_of_scope',
  'not_owner',
  'unknown_cash_box',
  'entry_mismatch',
] as const;

export type QuarantineReason = (typeof QUARANTINE_REASONS)[number];
```

`packages/domain/src/schemas.ts`:
```ts
import { z } from 'zod';
import { compareMoney, toMoney } from './money';
import { hasNul, toWellFormedText } from './text';

function isRealDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  if (year < 2000 || year > 2999) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Free text: no NUL (Postgres text rejects it), lone surrogates become U+FFFD so a replay compares equal. */
function freeText(max: number) {
  return z
    .string()
    .max(max)
    .refine((value) => !hasNul(value), 'NUL is not allowed')
    .transform(toWellFormedText);
}

const nullable = <T extends z.ZodType>(schema: T) => schema.nullish().transform((value) => value ?? null);

export const docDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isRealDate, 'not a real date');

export const amountSchema = z
  .string()
  .regex(/^\d{1,16}(\.\d{1,2})?$/)
  .transform((value) => toMoney(value))
  .refine((value) => compareMoney(value, '0.00') === 1, 'must be positive');

export const accountCodeSchema = freeText(64).refine((value) => value.length > 0, 'required');

export const VOUCHER_STATUSES = ['draft', 'posted', 'discarded'] as const;

/** One payment_vouchers row as the device writes it and the server stores it. Used by packages/data and ingest. */
export const paymentVoucherRowSchema = z.object({
  company_id: z.uuid(),
  device_id: z.uuid(),
  doc_number: nullable(z.string().max(32)),
  seq: nullable(z.number().int().min(1).max(999_999)),
  status: z.enum(VOUCHER_STATUSES),
  doc_date: docDateSchema,
  amount: amountSchema,
  cash_box_id: z.uuid(),
  cash_account: accountCodeSchema,
  expense_account: accountCodeSchema,
  project_id: nullable(z.uuid()),
  memo: nullable(freeText(500)),
  rev: z.number().int().min(1),
  created_at: z.iso.datetime({ offset: true }),
});

export type PaymentVoucherRow = z.infer<typeof paymentVoucherRowSchema>;

/** The device stores before/after as JSON text; the server stores jsonb. Both must be a JSON object or null. */
const jsonObjectText = z
  .string()
  .max(20_000)
  .transform((text, ctx) => {
    try {
      const value: unknown = JSON.parse(text);
      if (value === null || (typeof value === 'object' && !Array.isArray(value))) return value as Record<string, unknown> | null;
    } catch {
      // fall through to the issue below
    }
    ctx.addIssue({ code: 'custom', message: 'expected a JSON object' });
    return z.NEVER;
  });

const jsonObject = z.union([z.null(), z.record(z.string(), z.unknown()), jsonObjectText]);

/** One audit_log row (spec 8.3): who, from which device, what, before and after, device time. */
export const auditEntryRowSchema = z.object({
  company_id: z.uuid(),
  user_id: z.uuid(),
  device_id: z.uuid().nullable(),
  action: z.string().max(64).regex(/^[a-z]+(\.[a-z_]+)+$/),
  table_name: z.string().max(64).regex(/^[a-z_]+$/).nullable(),
  row_id: z.string().max(64).nullable(),
  before: jsonObject,
  after: jsonObject,
  device_at: z.iso.datetime({ offset: true }),
});

export type AuditEntryRow = z.infer<typeof auditEntryRowSchema>;
```

ضيف في `packages/domain/src/index.ts`:
```ts
export * from './quarantine';
export * from './schemas';
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/domain test && pnpm --filter @engaz/domain typecheck`
Expected: `Test Files 7 passed`، `Tests 54 passed`، والـ typecheck نضيف.

- [ ] **Step 6: Commit**

```bash
git add packages/domain pnpm-lock.yaml
git commit -m "feat(domain): shared zod schemas for payment vouchers and audit entries, quarantine reasons"
git push
```

---

### Task 4: جداول الدخول والأدوار وRLS

**Files:**
- Modify: `packages/db/src/schema.ts`، `packages/db/src/client-schema.ts`، `packages/db/src/index.ts`، `packages/db/src/schema.test.ts`
- Create: `packages/db/src/tenant.ts`
- Create (generated): `packages/db/migrations/0002_tenancy_auth.sql` + `meta/0002_snapshot.json` + سطر في `meta/_journal.json`
- Create (custom): `packages/db/migrations/0003_rls.sql` + `meta/0003_snapshot.json` + سطر في `meta/_journal.json`
- Create: `packages/db/test/migrations.test.ts`
- Modify: `packages/db/package.json`، `packages/db/vitest.config.ts`

**Interfaces:**
- Consumes: الجداول الموجودة من M0.
- Produces:
  - جداول Drizzle: `companies`، `users`، `userCredentials`، `refreshSessions`، `projects`، `userProjects`، `cashBoxes`، `warehouses`، `auditLog`.
  - `SYNCED_TABLES = ['companies','users','user_projects','projects','cash_boxes','warehouses','periods','payment_vouchers','journal_entries','journal_lines','audit_log']`.
  - `APP_ROLE = 'engaz_app'`، و`type Db`، و`type Tx`، و`withTenant<T>(db, companyId, fn: (tx: Tx) => Promise<T>): Promise<T>`، و`withAppRole<T>(db, fn): Promise<T>` من `@engaz/db`.
  - دوال SQL: `engaz_current_company()`، و`engaz_login_lookup(text) → (user_id uuid, company_id uuid)`، و`engaz_refresh_lookup(text) → (session_id uuid, company_id uuid)`.
  - جداول الأجهزة (client) لكل الجداول الجديدة بنفس أعمدة السيرفر.

- [ ] **Step 1: ضيف Testcontainers لـ db وظبّط vitest**

Run: `pnpm --filter @engaz/db add -D @testcontainers/postgresql@^12.2.2`
Expected: `devDependencies` فيها `"@testcontainers/postgresql": "^12.2.2"`.

`packages/db/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['src/**/*.test.ts', 'test/**/*.test.ts'], testTimeout: 60_000, hookTimeout: 180_000, fileParallelism: false },
});
```

وفي `packages/db/tsconfig.json` خلّي الـ include يشمل `test`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "scripts", "test"]
}
```

- [ ] **Step 2: اكتب الاختبارات الفاشلة**

`packages/db/src/schema.test.ts` (الملف كله):
```ts
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { clientTables, LOCAL_ONLY_TABLES } from './client-schema';
import * as serverSchema from './schema';
import { SYNCED_TABLES } from './schema';

const serverTables = new Map(
  Object.values(serverSchema)
    .filter((value): value is PgTable => is(value, PgTable))
    .map((table) => [getTableConfig(table).name, table]),
);

describe('schemas', () => {
  it('device tables are exactly the synced server tables plus local-only tables', () => {
    expect(Object.keys(clientTables).sort()).toEqual([...SYNCED_TABLES, ...LOCAL_ONLY_TABLES].sort());
  });

  it('every synced table has the same columns on the device and on the server', () => {
    for (const name of SYNCED_TABLES) {
      const table = serverTables.get(name);
      expect(table, name).toBeDefined();
      const server = getTableConfig(table!).columns.map((column) => column.name).filter((column) => column !== 'id').sort();
      const client = clientTables[name].columns.map((column) => column.name).sort();
      expect(client, name).toEqual(server);
    }
  });
});
```

`packages/db/test/migrations.test.ts`:
```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { auditLog, companies, createDb, migrateDb, projects, SYNCED_TABLES, users, withAppRole, withTenant, type Db } from '../src/index';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const projectA = '0193a0c4-0000-7000-8000-00000000a001';
const projectB = '0193a0c4-0000-7000-8000-00000000b001';
const ownerA = '0193a0c4-0000-7000-8000-00000000a0e1';

let container: StartedPostgreSqlContainer;
let db: Db;
let pool: pg.Pool;

function sqlStateOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') return record.code;
  return record.cause !== undefined ? sqlStateOf(record.cause) : null;
}

const failsWith = (code: string) => (error: unknown) => sqlStateOf(error) === code;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18').withCommand(['postgres', '-c', 'wal_level=logical']).start();
  ({ db, pool } = createDb(container.getConnectionUri()));
  await migrateDb(db);
  await db.insert(companies).values([
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ]);
  await db.insert(projects).values([
    { id: projectA, companyId: A, code: 'P1', name: 'A1' },
    { id: projectB, companyId: B, code: 'P1', name: 'B1' },
  ]);
});

afterAll(async () => {
  await pool.end();
  await container.stop();
});

describe('row-level security', () => {
  it('shows a tenant only its own rows without any WHERE clause', async () => {
    const rows = await withTenant(db, A, (tx) => tx.select().from(projects));
    expect(rows.map((row) => row.id)).toEqual([projectA]);
  });

  it('refuses to write a row for another company', async () => {
    await expect(
      withTenant(db, A, (tx) => tx.insert(projects).values({ id: '0193a0c4-0000-7000-8000-00000000a002', companyId: B, code: 'X', name: 'x' })),
    ).rejects.toSatisfy(failsWith('42501'));
  });

  it('returns nothing to the app role when no company is set', async () => {
    expect(await withAppRole(db, (tx) => tx.select().from(projects))).toEqual([]);
  });

  it('enables RLS on every table that has company_id', async () => {
    const result = await db.execute<{ relname: string; relrowsecurity: boolean }>(sql`
      SELECT c.relname, c.relrowsecurity FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      WHERE c.relkind = 'r' AND (c.relname = 'companies' OR EXISTS (
        SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'company_id' AND NOT a.attisdropped))`);
    expect(result.rows.length).toBe(15);
    expect(result.rows.filter((row) => !row.relrowsecurity).map((row) => row.relname)).toEqual([]);
  });

  it('keeps audit_log append-only, even for the table owner', async () => {
    const id = '0193a0c4-0000-7000-8000-00000000a0a1';
    await withTenant(db, A, (tx) => tx.insert(auditLog).values({ id, companyId: A, userId: ownerA, action: 'test.insert' }));
    await expect(db.execute(sql`UPDATE audit_log SET action = 'test.changed' WHERE id = ${id}`)).rejects.toSatisfy(failsWith('42501'));
    await expect(db.execute(sql`DELETE FROM audit_log WHERE id = ${id}`)).rejects.toSatisfy(failsWith('42501'));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`UPDATE audit_log SET action = 'x' WHERE id = ${id}`))).rejects.toSatisfy(failsWith('42501'));
  });

  it('finds a login across tenants only through the SECURITY DEFINER lookup', async () => {
    await db.insert(users).values({ id: ownerA, companyId: A, email: 'Owner@A.test', displayName: 'o', role: 'owner', syncScope: 'full' });
    const found = await withAppRole(db, (tx) => tx.execute<{ user_id: string; company_id: string }>(sql`SELECT * FROM engaz_login_lookup('owner@a.test')`));
    expect(found.rows).toEqual([{ user_id: ownerA, company_id: A }]);
    expect(await withAppRole(db, (tx) => tx.select().from(users))).toEqual([]);
  });

  it('rejects a sync scope that does not match the role', async () => {
    await expect(
      db.insert(users).values({ id: '0193a0c4-0000-7000-8000-00000000a0e2', companyId: A, email: 'x@a.test', displayName: 'x', role: 'engineer', syncScope: 'full' }),
    ).rejects.toSatisfy(failsWith('23514'));
  });
});

describe('PowerSync publication', () => {
  it('publishes exactly the synced tables', async () => {
    const result = await db.execute<{ tablename: string }>(sql`SELECT tablename FROM pg_publication_tables WHERE pubname = 'powersync'`);
    expect(result.rows.map((row) => row.tablename).sort()).toEqual([...SYNCED_TABLES].sort());
  });
});
```

- [ ] **Step 3: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/db test`
Expected: FAIL. `schema.test.ts` بيفشل لأن `SYNCED_TABLES` فيها 4 جداول بس، و`migrations.test.ts` بيفشل بـ `does not provide an export named 'withTenant'`.

- [ ] **Step 4: ضيف الجداول في `packages/db/src/schema.ts`**

غيّر سطر الـ import وسطر `SYNCED_TABLES`:
```ts
import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** Tables replicated to devices through PowerSync. Must match the powersync publication (migrations 0001 + 0003). */
export const SYNCED_TABLES = [
  'companies',
  'users',
  'user_projects',
  'projects',
  'cash_boxes',
  'warehouses',
  'periods',
  'payment_vouchers',
  'journal_entries',
  'journal_lines',
  'audit_log',
] as const;
```

وضيف في آخر الملف:
```ts
export const companies = pgTable('companies', {
  id: uuid('id').primaryKey(),
  name: text('name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull().references(() => companies.id),
    email: text('email'),
    phone: text('phone'),
    displayName: text('display_name').notNull(),
    role: text('role').notNull(),
    /** Kept equal to syncScopeFor(role) by the API and by users_sync_scope_ck; Sync Streams filter on it. */
    syncScope: text('sync_scope').notNull(),
    approvalLimit: numeric('approval_limit', { precision: 18, scale: 2 }),
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('users_email_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_phone_uq').on(t.phone),
    check('users_identifier_ck', sql`${t.email} IS NOT NULL OR ${t.phone} IS NOT NULL`),
    check('users_role_ck', sql`${t.role} IN ('owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor')`),
    check(
      'users_sync_scope_ck',
      sql`${t.syncScope} = CASE ${t.role} WHEN 'owner' THEN 'full' WHEN 'accountant' THEN 'full' WHEN 'auditor' THEN 'full' WHEN 'treasurer' THEN 'treasury' WHEN 'storekeeper' THEN 'stores' ELSE 'site' END`,
    ),
  ],
);

/** Never published to PowerSync: password hashes stay out of replication. */
export const userCredentials = pgTable('user_credentials', {
  userId: uuid('user_id').primaryKey().references(() => users.id),
  companyId: uuid('company_id').notNull(),
  passwordHash: text('password_hash').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
  lockedUntil: timestamp('locked_until', { withTimezone: true }),
  passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refreshSessions = pgTable(
  'refresh_sessions',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    deviceId: uuid('device_id').notNull().references(() => devices.id),
    /** sha256 hex of the opaque refresh token; the token itself is never stored. */
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('refresh_sessions_token_hash_uq').on(t.tokenHash)],
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('projects_company_code_uq').on(t.companyId, t.code)],
);

export const userProjects = pgTable(
  'user_projects',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    projectId: uuid('project_id').notNull().references(() => projects.id),
  },
  (t) => [uniqueIndex('user_projects_user_project_uq').on(t.userId, t.projectId)],
);

/** Cash boxes, banks and engineer custody (spec 5.4). Paying out is allowed from owner_device_id only. */
export const cashBoxes = pgTable(
  'cash_boxes',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    name: text('name').notNull(),
    kind: text('kind').notNull(),
    accountCode: text('account_code').notNull(),
    projectId: uuid('project_id').references(() => projects.id),
    ownerDeviceId: uuid('owner_device_id').references(() => devices.id),
    /** The owner device's user, copied at assignment so Sync Streams need no join. */
    ownerUserId: uuid('owner_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('cash_boxes_kind_ck', sql`${t.kind} IN ('cash', 'bank', 'custody')`),
    check('cash_boxes_owner_ck', sql`(${t.ownerDeviceId} IS NULL) = (${t.ownerUserId} IS NULL)`),
  ],
);

export const warehouses = pgTable(
  'warehouses',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    name: text('name').notNull(),
    projectId: uuid('project_id').references(() => projects.id),
    ownerDeviceId: uuid('owner_device_id').references(() => devices.id),
    ownerUserId: uuid('owner_user_id').references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('warehouses_owner_ck', sql`(${t.ownerDeviceId} IS NULL) = (${t.ownerUserId} IS NULL)`)],
);

/** Append-only (spec 8.3): no UPDATE/DELETE grant for engaz_app and a trigger that refuses both for everyone. */
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull(),
    deviceId: uuid('device_id'),
    action: text('action').notNull(),
    tableName: text('table_name'),
    rowId: text('row_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    /** Device time; null for server-side actions. Spec 8.3 asks for both times. */
    deviceAt: timestamp('device_at', { withTimezone: true }),
    serverAt: timestamp('server_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('audit_log_company_server_at_idx').on(t.companyId, t.serverAt)],
);
```

- [ ] **Step 5: ولّد migration 0002**

Run: `pnpm --filter @engaz/db db:generate --name tenancy_auth`
Expected: `packages/db/migrations/0002_tenancy_auth.sql` اتعمل، وفيه `CREATE TABLE` لـ `audit_log` و`cash_boxes` و`companies` و`projects` و`refresh_sessions` و`user_credentials` و`user_projects` و`users` و`warehouses`، والـ `CONSTRAINT ... CHECK` الخمسة، و`CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree (lower("email"))`. الأمر مابيسألش أي سؤال لأن مفيش أعمدة اتشالت.

- [ ] **Step 6: اعمل migration 0003 (RLS) واكتب محتواها**

Run: `pnpm --filter @engaz/db db:generate --custom --name rls`
Expected: `packages/db/migrations/0003_rls.sql` فاضي، وسطر جديد في `meta/_journal.json`.

اكتب في `packages/db/migrations/0003_rls.sql` المحتوى ده بالظبط:
```sql
-- The API runs every tenant query as this role (SET LOCAL ROLE engaz_app inside withTenant). It owns nothing and has no BYPASSRLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_app') THEN
    CREATE ROLE engaz_app NOLOGIN;
  END IF;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO engaz_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO engaz_app;
--> statement-breakpoint
REVOKE UPDATE, DELETE, TRUNCATE ON audit_log FROM engaz_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO engaz_app;
--> statement-breakpoint
-- NULLIF: once a session has set app.company_id locally, the variable reads '' afterwards, and ''::uuid would raise 22P02.
CREATE FUNCTION engaz_current_company() RETURNS uuid
  LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.company_id', true), '')::uuid $$;
--> statement-breakpoint
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON companies TO engaz_app
  USING (id = engaz_current_company()) WITH CHECK (id = engaz_current_company());
--> statement-breakpoint
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'devices', 'periods', 'payment_vouchers', 'journal_entries', 'journal_lines', 'sync_quarantine',
    'users', 'user_credentials', 'refresh_sessions', 'projects', 'user_projects', 'cash_boxes', 'warehouses'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO engaz_app USING (company_id = engaz_current_company()) WITH CHECK (company_id = engaz_current_company())',
      t
    );
  END LOOP;
END
$$;
--> statement-breakpoint
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_read ON audit_log FOR SELECT TO engaz_app USING (company_id = engaz_current_company());
--> statement-breakpoint
CREATE POLICY audit_append ON audit_log FOR INSERT TO engaz_app WITH CHECK (company_id = engaz_current_company());
--> statement-breakpoint
CREATE FUNCTION engaz_audit_log_append_only() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION engaz_audit_log_append_only();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION engaz_audit_log_append_only();
--> statement-breakpoint
-- The only two cross-tenant reads: finding a user's company at login and a refresh session's company. Both return ids only.
CREATE FUNCTION engaz_login_lookup(p_identifier text) RETURNS TABLE (user_id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT u.id, u.company_id FROM users u
  WHERE lower(u.email) = lower(p_identifier) OR u.phone = p_identifier
  LIMIT 1
$$;
--> statement-breakpoint
CREATE FUNCTION engaz_refresh_lookup(p_token_hash text) RETURNS TABLE (session_id uuid, company_id uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT s.id, s.company_id FROM refresh_sessions s WHERE s.token_hash = p_token_hash LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION engaz_login_lookup(text), engaz_refresh_lookup(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION engaz_login_lookup(text), engaz_refresh_lookup(text), engaz_current_company() TO engaz_app;
--> statement-breakpoint
ALTER PUBLICATION powersync ADD TABLE companies, users, user_projects, projects, cash_boxes, warehouses, audit_log;
```

- [ ] **Step 7: اكتب `packages/db/src/tenant.ts` وحدّث `index.ts`**

`packages/db/src/tenant.ts`:
```ts
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** The least-privileged role every tenant query runs as. Created by migration 0003. */
export const APP_ROLE = 'engaz_app';

/** Runs fn in one transaction as engaz_app with RLS scoped to companyId. companyId must be a verified UUID. */
export async function withTenant<T>(db: Db, companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role engaz_app`);
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
    return fn(tx);
  });
}

/** engaz_app with no company: every table reads empty; only the SECURITY DEFINER lookups return rows. */
export async function withAppRole<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role engaz_app`);
    return fn(tx);
  });
}
```

`packages/db/src/index.ts` (الملف كله):
```ts
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import * as schema from './schema';
import type { Db } from './tenant';

export * from './schema';
export * from './tenant';

export function createDb(databaseUrl: string): { db: Db; pool: pg.Pool } {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  return { db: drizzle({ client: pool, schema }), pool };
}

export async function migrateDb(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)) });
}
```

- [ ] **Step 8: ضيف الجداول الجديدة على الأجهزة**

في `packages/db/src/client-schema.ts` ضيف قبل `local_counters`:
```ts
const companies = new Table({ name: column.text, created_at: column.text });

const users = new Table({
  company_id: column.text,
  email: column.text,
  phone: column.text,
  display_name: column.text,
  role: column.text,
  sync_scope: column.text,
  approval_limit: column.text,
  disabled_at: column.text,
  created_at: column.text,
});

const user_projects = new Table(
  { company_id: column.text, user_id: column.text, project_id: column.text },
  { indexes: { by_user: ['user_id'] } },
);

const projects = new Table({ company_id: column.text, code: column.text, name: column.text, created_at: column.text });

const cash_boxes = new Table(
  {
    company_id: column.text,
    name: column.text,
    kind: column.text,
    account_code: column.text,
    project_id: column.text,
    owner_device_id: column.text,
    owner_user_id: column.text,
    created_at: column.text,
  },
  { indexes: { by_owner_device: ['owner_device_id'] } },
);

const warehouses = new Table({
  company_id: column.text,
  name: column.text,
  project_id: column.text,
  owner_device_id: column.text,
  owner_user_id: column.text,
  created_at: column.text,
});

/** before/after are JSON text on the device and jsonb on the server. */
const audit_log = new Table(
  {
    company_id: column.text,
    user_id: column.text,
    device_id: column.text,
    action: column.text,
    table_name: column.text,
    row_id: column.text,
    before: column.text,
    after: column.text,
    device_at: column.text,
    server_at: column.text,
  },
  { indexes: { by_row: ['table_name', 'row_id'] } },
);
```

وبدّل سطر `clientTables`:
```ts
export const clientTables = {
  companies,
  users,
  user_projects,
  projects,
  cash_boxes,
  warehouses,
  periods,
  payment_vouchers,
  journal_entries,
  journal_lines,
  audit_log,
  local_counters,
  local_device,
};
```

- [ ] **Step 9: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm typecheck`
Expected: `schema.test.ts` 2 passed، و`migrations.test.ts` 8 passed، والإجمالي `Tests 10 passed`. الـ typecheck نضيف في كل الحزم.

- [ ] **Step 10: طبّق الـ migrations على dev**

Run: `pnpm stack:up && pnpm --filter @engaz/db db:migrate`
Expected: `migrations applied`.

- [ ] **Step 11: Commit**

```bash
git add packages/db pnpm-lock.yaml
git commit -m "feat(db): users, credentials, sessions, projects, cash boxes, warehouses, audit log, RLS on company_id"
git push
```

---
### Task 5: إعدادات الـ API والـ dev routes والـ RLS في كل استعلام

**Files:**
- Modify: `apps/api/src/config.ts`، `apps/api/src/server.ts`، `apps/api/src/app.ts`
- Modify: `apps/api/src/routes/dev-token.ts`، `apps/api/src/devices.ts`
- Modify: `apps/api/src/ingest/ingest.ts`، `apps/api/src/ingest/vouchers.ts`، `apps/api/src/ingest/types.ts`، `apps/api/src/ingest/db-errors.ts`
- Create: `apps/api/test/config.test.ts`
- Modify: `apps/api/test/helpers.ts`، `apps/api/test/devices.test.ts`، `apps/api/test/ingest.test.ts`، `apps/api/test/db-errors.test.ts`
- Modify: `infra/dev/.env.example`، `infra/staging/docker-compose.yaml`، `infra/staging/.env.example`

**Interfaces:**
- Consumes: `withTenant`، `Tx` (Task 4)، `QuarantineReason` (Task 3).
- Produces:
  - `interface ApiConfig { databaseUrl; host; port; trustProxy; jwtSecretB64Url; jwtAudience; accessTokenTtlSeconds; refreshTokenTtlDays; authRateLimitPerMinute; powersyncUrl; syncFileKeyHex; ingestLockTimeoutMs; devRoutes: { secret: string } | null }`. `syncFileKeyHex` من هنا ورايح هو المفتاح الرئيسي اللي بنشتق منه مفتاح كل جهاز (Task 6).
  - `loadConfig(env)`: `host` افتراضي `127.0.0.1`، والـ dev routes مقفولة إلا لو `ENABLE_DEV_ROUTES=1` ومعاها `DEV_ROUTES_SECRET` طوله 32 حرف على الأقل، وممنوعة في `production`.
  - `sqlState(error: unknown): string | null` من `apps/api/src/ingest/db-errors.ts`، و`classifyDbError` بيرجّع `id_conflict` لتصادم الـ primary key و`company_mismatch` لـ `42501`.
  - في `apps/api/test/helpers.ts`: `TEST_DEV_SECRET`، و`testConfig` بالشكل الجديد، و`startTestEnv` بـ Postgres فيه `wal_level=logical`.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/api/test/config.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5433/engaz',
  PS_JWT_SECRET_B64URL: Buffer.alloc(32, 7).toString('base64url'),
  SYNC_FILE_KEY_HEX: 'ab'.repeat(32),
};

describe('loadConfig', () => {
  it('binds 127.0.0.1 and keeps dev routes off by default', () => {
    const cfg = loadConfig(base);
    expect(cfg.host).toBe('127.0.0.1');
    expect(cfg.port).toBe(3000);
    expect(cfg.devRoutes).toBeNull();
    expect(cfg.accessTokenTtlSeconds).toBe(900);
    expect(cfg.refreshTokenTtlDays).toBe(30);
    expect(cfg.authRateLimitPerMinute).toBe(10);
  });

  it('keeps dev routes off when only a secret is set', () => {
    expect(loadConfig({ ...base, DEV_ROUTES_SECRET: 'x'.repeat(40) }).devRoutes).toBeNull();
  });

  it('refuses ENABLE_DEV_ROUTES without a 32-character secret', () => {
    expect(() => loadConfig({ ...base, ENABLE_DEV_ROUTES: '1' })).toThrow('DEV_ROUTES_SECRET');
    expect(() => loadConfig({ ...base, ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'short' })).toThrow('DEV_ROUTES_SECRET');
  });

  it('refuses dev routes in production', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'x'.repeat(40) })).toThrow('production');
  });

  it('enables dev routes only with the flag and a long secret', () => {
    expect(loadConfig({ ...base, ENABLE_DEV_ROUTES: '1', DEV_ROUTES_SECRET: 'x'.repeat(40) }).devRoutes).toEqual({ secret: 'x'.repeat(40) });
  });

  it('rejects a short JWT secret, a malformed sync key and a bad port', () => {
    expect(() => loadConfig({ ...base, PS_JWT_SECRET_B64URL: 'c2hvcnQ' })).toThrow('PS_JWT_SECRET_B64URL');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_HEX: 'zz' })).toThrow('SYNC_FILE_KEY_HEX');
    expect(() => loadConfig({ ...base, API_PORT: 'abc' })).toThrow('API_PORT');
  });
});
```

ضيف في آخر `describe('classifyDbError', ...)` في `apps/api/test/db-errors.test.ts`:
```ts
  it('maps a primary-key clash with a row this company cannot see to id_conflict', () => {
    expect(classifyDbError({ cause: { code: '23505', constraint: 'payment_vouchers_pkey' } })).toBe('id_conflict');
  });
  it('keeps other unique violations as duplicate_number', () => {
    expect(classifyDbError({ code: '23505', constraint: 'payment_vouchers_company_doc_number_uq' })).toBe('duplicate_number');
  });
  it('maps an RLS violation to company_mismatch', () => {
    expect(classifyDbError({ code: '42501' })).toBe('company_mismatch');
  });
```

في `apps/api/test/ingest.test.ts`، الاختبار `keeps a device of another company from overwriting a row`، غيّر آخر سطر من:
```ts
    expect(rows.map((r) => r.reason)).toEqual(['company_mismatch']);
```
لـ:
```ts
    // RLS hides company A's row, so the insert hits the primary key: the id belongs to a row this company cannot see.
    expect(rows.map((r) => r.reason)).toEqual(['id_conflict']);
```

في `apps/api/test/devices.test.ts` بدّل بلوك `describe('dev token', ...)` كله بده، وضيف `TEST_DEV_SECRET` للـ import من `'./helpers'`:
```ts
describe('dev token', () => {
  const offlineDb = () => createDb('postgres://unused:unused@127.0.0.1:1/unused');
  const payload = { userId: 'u1', companyId: '00000000-0000-4000-8000-000000000001' };

  it('is not registered when dev routes are off', async () => {
    const { db, pool } = offlineDb();
    const app = buildApp({ db, cfg: { ...testConfig, devRoutes: null } });
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload })).statusCode).toBe(404);
    await app.close();
    await pool.end();
  });

  it('always requires the x-dev-secret header', async () => {
    const { db, pool } = offlineDb();
    const app = buildApp({ db, cfg: testConfig });
    for (const headers of [{}, { 'x-dev-secret': 'wrong!' }, { 'x-dev-secret': `${TEST_DEV_SECRET}x` }]) {
      const response = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: 'dev_secret_required' });
    }
    const ok = await app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': TEST_DEV_SECRET } });
    expect(ok.statusCode).toBe(200);
    await app.close();
    await pool.end();
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/api test -- config db-errors devices`
Expected: FAIL. `config.test.ts` بـ `expected '0.0.0.0'`… أو `cfg.host` undefined، و`db-errors.test.ts` بـ `expected 'duplicate_number' to be 'id_conflict'`، و`devices.test.ts` بـ `TEST_DEV_SECRET` مش موجود.

- [ ] **Step 3: اكتب `apps/api/src/config.ts`**

```ts
export interface ApiConfig {
  databaseUrl: string;
  host: string;
  port: number;
  trustProxy: boolean;
  jwtSecretB64Url: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  authRateLimitPerMinute: number;
  powersyncUrl: string;
  /** Master key (32 bytes hex). Each device's sync-file key is derived from it (packages/sync deriveDeviceSyncKey). */
  syncFileKeyHex: string;
  ingestLockTimeoutMs: number;
  /** null = /api/dev/* not registered. */
  devRoutes: { secret: string } | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  const positiveInt = (name: string, fallback: number): number => {
    const raw = env[name];
    if (raw === undefined || raw === '') return fallback;
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) throw new Error(`${name} must be a positive integer`);
    return value;
  };

  const jwtSecretB64Url = required('PS_JWT_SECRET_B64URL');
  if (Buffer.from(jwtSecretB64Url, 'base64url').length < 32) throw new Error('PS_JWT_SECRET_B64URL must decode to at least 32 bytes');
  const syncFileKeyHex = required('SYNC_FILE_KEY_HEX');
  if (!/^[0-9a-f]{64}$/i.test(syncFileKeyHex)) throw new Error('SYNC_FILE_KEY_HEX must be 64 hex characters');

  let devRoutes: ApiConfig['devRoutes'] = null;
  if (env.ENABLE_DEV_ROUTES === '1') {
    if (env.NODE_ENV === 'production') throw new Error('ENABLE_DEV_ROUTES is not allowed in production');
    const secret = env.DEV_ROUTES_SECRET ?? '';
    if (secret.length < 32) throw new Error('ENABLE_DEV_ROUTES=1 needs DEV_ROUTES_SECRET with at least 32 characters');
    devRoutes = { secret };
  }

  return {
    databaseUrl: required('DATABASE_URL'),
    host: env.API_HOST || '127.0.0.1',
    port: positiveInt('API_PORT', 3000),
    trustProxy: env.TRUST_PROXY === '1',
    jwtSecretB64Url,
    jwtAudience: env.JWT_AUDIENCE || 'engaz-dev',
    accessTokenTtlSeconds: positiveInt('ACCESS_TOKEN_TTL_SECONDS', 900),
    refreshTokenTtlDays: positiveInt('REFRESH_TOKEN_TTL_DAYS', 30),
    authRateLimitPerMinute: positiveInt('AUTH_RATE_LIMIT_PER_MINUTE', 10),
    powersyncUrl: env.POWERSYNC_URL || 'http://localhost:8080',
    syncFileKeyHex,
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
    devRoutes,
  };
}
```

`apps/api/src/server.ts`:
```ts
import { createDb } from '@engaz/db';
import { buildApp } from './app';
import { loadConfig } from './config';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
const app = buildApp({ db, cfg, logger: true });
await app.listen({ port: cfg.port, host: cfg.host });
console.log(`api listening on http://${cfg.host}:${cfg.port}`);
```

في `apps/api/src/app.ts` غيّر سطر إنشاء Fastify وسطر تسجيل الـ dev routes:
```ts
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 25 * 1024 * 1024, trustProxy: deps.cfg.trustProxy });
```
```ts
  if (deps.cfg.devRoutes) devTokenRoutes(app, deps);
```

في `apps/api/src/routes/dev-token.ts` بدّل `secretMatches` وأول سطر في الـ handler:
```ts
function secretMatches(provided: unknown, expected: string | undefined): boolean {
  if (typeof provided !== 'string' || expected === undefined) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
```
```ts
    if (!secretMatches(request.headers['x-dev-secret'], deps.cfg.devRoutes?.secret)) {
      throw new HttpError(401, 'dev_secret_required');
    }
```

- [ ] **Step 4: شغّل كل استعلام للـ API جوه `withTenant`**

`apps/api/src/devices.ts` (الملف كله):
```ts
import { and, eq, isNull, sql } from 'drizzle-orm';
import { devices, withTenant, type Db } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';

export interface ActiveDevice {
  id: string;
  code: string;
  companyId: string;
}

export async function registerDevice(db: Db, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<ActiveDevice> {
  return withTenant(db, input.companyId, async (tx) => {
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
  return withTenant(db, companyId, async (tx) => {
    const rows = await tx
      .select({ id: devices.id, code: devices.code, companyId: devices.companyId })
      .from(devices)
      .where(and(eq(devices.id, deviceId), isNull(devices.revokedAt)))
      .limit(1);
    return rows[0] ?? null;
  });
}
```

في `apps/api/src/ingest/ingest.ts`: غيّر الـ imports، وبدّل `db.transaction(async (tx) => {` في `ingestOps` بـ `withTenant(db, ctx.companyId, async (tx) => {`:
```ts
import { sql } from 'drizzle-orm';
import { syncQuarantine, withTenant, type Db, type Tx } from '@engaz/db';
import { newId } from '@engaz/domain';
import { crudOpSchema, type ApplyResult, type CrudOpInput, type IngestContext } from './types';
import { classifyDbError, sanitizeForPg } from './db-errors';
import { applyVoucherOp } from './vouchers';
```
```ts
export async function ingestOps(db: Db, ctx: IngestContext, ops: readonly unknown[]): Promise<{ applied: number; quarantined: number }> {
  return withTenant(db, ctx.companyId, async (tx) => {
```

في `apps/api/src/ingest/vouchers.ts`: امسح سطر `export type Tx = ...`، وغيّر الـ imports:
```ts
import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, type Tx } from '@engaz/db';
```
وبدّل `upsertVoucher` كلها بده (تحت RLS صف شركة تانية مش ظاهر، فـ `ON CONFLICT` ممكن يتصرف بشكل مش ثابت؛ الـ insert الصريح بيضرب الـ primary key دايماً):
```ts
async function upsertVoucher(tx: Tx, id: string, row: VoucherRow, quarantineReason: QuarantineReason | null, exists: boolean): Promise<void> {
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
  if (!exists) {
    await tx.insert(paymentVouchers).values({ id, ...fields });
    return;
  }
  // Only a row still in draft may be overwritten; a posted or quarantined row is final.
  await tx.update(paymentVouchers).set(fields).where(and(eq(paymentVouchers.id, id), eq(paymentVouchers.status, 'draft')));
}
```
وغيّر الخمس مرات اللي بتنادي `upsertVoucher` في `applyVoucherOp` عشان تبعت `existing !== null` في الآخر:
```ts
    await upsertVoucher(tx, op.id, { ...row, doc_number: null, seq: null }, null, existing !== null);
```
```ts
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'bad_number', existing !== null);
```
```ts
    await upsertVoucher(tx, op.id, { ...row, doc_number: null }, 'duplicate_number', existing !== null);
```
```ts
    await upsertVoucher(tx, op.id, row, 'period_closed', existing !== null);
```
```ts
  await upsertVoucher(tx, op.id, row, null, existing !== null);
```

في `apps/api/src/ingest/types.ts` امسح الـ union المحلي `QuarantineReason` وحط مكانه:
```ts
import type { QuarantineReason } from '@engaz/domain';

export type { QuarantineReason };
```

في `apps/api/src/ingest/db-errors.ts` بدّل `sqlState` و`classifyDbError` بدول:
```ts
function pgField(error: unknown, field: 'code' | 'constraint'): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as Record<string, unknown> & { cause?: unknown };
  if (typeof record[field] === 'string') return record[field] as string;
  return record.cause !== undefined && record.cause !== error ? pgField(record.cause, field) : null;
}

export function sqlState(error: unknown): string | null {
  return pgField(error, 'code');
}

/** Maps a permanent database error (bad data) to a quarantine reason; null means transient, so rethrow. */
export function classifyDbError(error: unknown): QuarantineReason | null {
  const code = sqlState(error);
  if (code === null) return null;
  if (code === '23505') return pgField(error, 'constraint')?.endsWith('_pkey') ? 'id_conflict' : 'duplicate_number';
  if (code === '42501') return 'company_mismatch';
  if (code.startsWith('22') || code.startsWith('23')) return 'invalid_payload';
  return null;
}
```

- [ ] **Step 5: حدّث `apps/api/test/helpers.ts`**

بدّل `testConfig` و`startTestEnv` و`tokenFor`:
```ts
export const TEST_DEV_SECRET = 'test-dev-secret-0123456789abcdef0123';

export const testConfig: ApiConfig = {
  databaseUrl: 'set-by-testcontainers',
  host: '127.0.0.1',
  port: 0,
  trustProxy: false,
  jwtSecretB64Url: 'ZGV2LXNlY3JldC1kZXYtc2VjcmV0LWRldi1zZWNyZXQtMTI',
  jwtAudience: 'engaz-dev',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  authRateLimitPerMinute: 10_000,
  powersyncUrl: 'http://localhost:8080',
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
  devRoutes: { secret: TEST_DEV_SECRET },
};
```
```ts
export async function startTestEnv(cfg: ApiConfig = testConfig): Promise<TestEnv> {
  const container = await new PostgreSqlContainer('postgres:18').withCommand(['postgres', '-c', 'wal_level=logical']).start();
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
  const response = await app.inject({
    method: 'POST',
    url: '/api/dev/token',
    headers: { 'x-dev-secret': TEST_DEV_SECRET },
    payload: { userId, companyId },
  });
  if (response.statusCode !== 200) throw new Error(`tokenFor failed: ${response.statusCode} ${response.body}`);
  return (response.json() as { token: string }).token;
}
```

- [ ] **Step 6: حدّث ملفات البيئة**

في `infra/dev/.env.example` بدّل بلوك `# API` والسطرين الأخيرين بده:
```
# API (binds 127.0.0.1; a phone on the LAN needs API_HOST=0.0.0.0)
API_HOST=127.0.0.1
API_PORT=3000
DATABASE_URL=postgres://engaz:engaz_dev_password@localhost:5433/engaz
# Dev-only routes (/api/dev/*): off unless ENABLE_DEV_ROUTES=1, and then DEV_ROUTES_SECRET (32+ characters) is required
ENABLE_DEV_ROUTES=
DEV_ROUTES_SECRET=
```

في `infra/staging/docker-compose.yaml` بدّل الـ `environment` بتاع `api` بده (جوه الكونتينر لازم يسمع على `0.0.0.0` عشان الـ port mapping، والبورت برا لسه على `127.0.0.1:3110`):
```yaml
    environment:
      NODE_ENV: staging
      API_HOST: 0.0.0.0
      API_PORT: "3000"
      TRUST_PROXY: "1"
      DATABASE_URL: postgres://${PG_USER:?PG_USER must be set in infra/staging/.env}:${PG_PASSWORD:?PG_PASSWORD must be set in infra/staging/.env}@pg-db:5432/${PG_DB:?PG_DB must be set in infra/staging/.env}
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL:?PS_JWT_SECRET_B64URL must be set in infra/staging/.env}
      JWT_AUDIENCE: engaz-dev
      SYNC_FILE_KEY_HEX: ${SYNC_FILE_KEY_HEX:?SYNC_FILE_KEY_HEX must be set in infra/staging/.env}
```
وامسح سطر `DEV_ROUTES_SECRET=generate-me` من `infra/staging/.env.example` (الـ dev routes مقفولة على staging).

- [ ] **Step 7: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: كل ملفات الـ API PASS (منها `config.test.ts` 6 passed)، والـ typecheck نضيف. لو `infra/dev/.env` المحلي فيه `DEV_ROUTES_SECRET` وconverge القديم لسه بيستخدمه، ضيف `ENABLE_DEV_ROUTES=1` وخلي السر 32 حرف أو أكتر (converge هيتكتب من جديد في Task 19).

- [ ] **Step 8: Commit**

```bash
git add apps/api infra/dev/.env.example infra/staging/docker-compose.yaml infra/staging/.env.example
git commit -m "feat(api): bind 127.0.0.1, explicit dev routes with required secret, every query under RLS"
git push
```

---

### Task 6: مفتاح ملف مزامنة لكل جهاز

**Files:**
- Modify: `packages/sync/package.json`
- Create: `packages/sync/src/keys.ts`، `packages/sync/src/keys.test.ts`
- Modify: `packages/sync/src/sync-file.ts`، `packages/sync/src/sync-file.test.ts`، `packages/sync/src/index.ts`
- Modify: `packages/data/src/export.ts`
- Modify: `apps/api/src/routes/devices.ts`، `apps/api/src/routes/sync-import.ts`
- Modify: `apps/api/test/sync-import.test.ts`، `apps/api/test/ingest.test.ts`، `apps/api/test/devices.test.ts`

**Interfaces:**
- Consumes: `fromHex`، `toHex` (M0).
- Produces:
  - `deriveDeviceSyncKey(masterKeyHex: string, companyId: string, deviceId: string): string` (HKDF-SHA256، 32 بايت hex).
  - `interface SyncFileHeader { companyId: string; deviceId: string }`، و`interface SyncFilePayload extends SyncFileHeader { v: 2; exportedAt: string; ops: CrudOp[] }`.
  - `encryptSyncFile(payload, deviceKeyHex): string`، و`readSyncFileHeader(fileText): SyncFileHeader`، و`decryptSyncFile(fileText, deviceKeyHex): SyncFilePayload`، و`class InvalidSyncFileError`.
  - `/api/devices/register` بيرجّع `syncFileKeyHex` الخاص بالجهاز ده بس.

- [ ] **Step 1: ضيف `@noble/hashes`**

Run: `pnpm --filter @engaz/sync add @noble/hashes@^2.4.0`
Expected: `packages/sync/package.json` فيه `"@noble/hashes": "^2.4.0"`.

- [ ] **Step 2: اكتب الاختبارات الفاشلة**

`packages/sync/src/keys.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { deriveDeviceSyncKey } from './keys';

const master = 'ab'.repeat(32);
const company = '00000000-0000-4000-8000-000000000001';
const device = '0193a0c4-0000-7000-8000-0000000000d1';

describe('deriveDeviceSyncKey', () => {
  it('derives a stable 32-byte key per device (golden value pins the derivation)', () => {
    const key = deriveDeviceSyncKey(master, company, device);
    expect(key).toBe('283a8f46048811ed184e89c92650a3ff4b53eaddf9b42aa11e6e40454e6683b4');
    expect(deriveDeviceSyncKey(master, company, '0193a0c4-0000-7000-8000-0000000000d2')).not.toBe(key);
    expect(deriveDeviceSyncKey(master, '00000000-0000-4000-8000-000000000002', device)).not.toBe(key);
    expect(deriveDeviceSyncKey('cd'.repeat(32), company, device)).not.toBe(key);
  });

  it('rejects a short master key and ids that are not lowercase UUIDs', () => {
    expect(() => deriveDeviceSyncKey('ab', company, device)).toThrow();
    expect(() => deriveDeviceSyncKey(master, 'not-a-uuid', device)).toThrow();
    expect(() => deriveDeviceSyncKey(master, company, device.toUpperCase())).toThrow();
  });
});
```

`packages/sync/src/sync-file.test.ts` (الملف كله):
```ts
import { describe, expect, it } from 'vitest';
import { deriveDeviceSyncKey } from './keys';
import { decryptSyncFile, encryptSyncFile, InvalidSyncFileError, readSyncFileHeader, type SyncFilePayload } from './sync-file';

const master = 'ab'.repeat(32);
const companyId = '00000000-0000-4000-8000-000000000001';
const deviceId = '0193a0c4-0000-7000-8000-0000000000d1';
const otherDevice = '0193a0c4-0000-7000-8000-0000000000d2';
const key = deriveDeviceSyncKey(master, companyId, deviceId);
const payload: SyncFilePayload = {
  v: 2,
  companyId,
  deviceId,
  exportedAt: '2026-11-29T10:00:00.000Z',
  ops: [{ op: 'PUT', table: 'payment_vouchers', id: '0193a0c4-0000-7000-8000-000000000001', data: { amount: '48600.00' } }],
};

describe('sync file v2', () => {
  it('round-trips the payload', () => {
    expect(decryptSyncFile(encryptSyncFile(payload, key), key)).toEqual(payload);
  });

  it('does not leak plaintext', () => {
    expect(encryptSyncFile(payload, key)).not.toContain('48600');
  });

  it('names the device in a cleartext header', () => {
    expect(readSyncFileHeader(encryptSyncFile(payload, key))).toEqual({ companyId, deviceId });
  });

  it('fails with another device key', () => {
    const file = encryptSyncFile(payload, key);
    expect(() => decryptSyncFile(file, deriveDeviceSyncKey(master, companyId, otherDevice))).toThrow(InvalidSyncFileError);
  });

  it('fails when the header is swapped to another device', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const swapped = JSON.stringify({ ...envelope, deviceId: otherDevice });
    expect(() => decryptSyncFile(swapped, key)).toThrow(InvalidSyncFileError);
    expect(() => decryptSyncFile(swapped, deriveDeviceSyncKey(master, companyId, otherDevice))).toThrow(InvalidSyncFileError);
  });

  it('fails when the ciphertext was tampered with', () => {
    const envelope = JSON.parse(encryptSyncFile(payload, key)) as Record<string, string>;
    const data = envelope.data!;
    const middle = Math.floor(data.length / 2);
    const flipped = data.slice(0, middle) + (data[middle] === '0' ? '1' : '0') + data.slice(middle + 1);
    expect(() => decryptSyncFile(JSON.stringify({ ...envelope, data: flipped }), key)).toThrow(InvalidSyncFileError);
  });

  it('rejects v1 files and malformed envelopes', () => {
    expect(() => readSyncFileHeader('{"v":1,"alg":"A256GCM","iv":"00","data":"00"}')).toThrow(InvalidSyncFileError);
    expect(() => readSyncFileHeader('garbage')).toThrow(InvalidSyncFileError);
    expect(() => readSyncFileHeader(JSON.stringify({ v: 2, alg: 'A256GCM', companyId, deviceId, iv: 'abcd', data: '00' }))).toThrow('12 bytes');
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => encryptSyncFile(payload, 'ab')).toThrow();
  });
});
```

- [ ] **Step 3: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/sync test`
Expected: FAIL بـ `Failed to load url ./keys`.

- [ ] **Step 4: اكتب الكود**

`packages/sync/src/keys.ts`:
```ts
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { fromHex, toHex } from './hex';

const encoder = new TextEncoder();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Per-device sync-file key = HKDF-SHA256(master, salt "engaz-sync-file-v2", info "<company>:<device>").
 * The server keeps only the master key and re-derives this on import; a leaked device key forges files for that device only.
 */
export function deriveDeviceSyncKey(masterKeyHex: string, companyId: string, deviceId: string): string {
  const master = fromHex(masterKeyHex);
  if (master.length !== 32) throw new Error('Sync file master key must be 32 bytes');
  if (!UUID.test(companyId) || !UUID.test(deviceId)) throw new Error('companyId and deviceId must be lowercase UUIDs');
  return toHex(hkdf(sha256, master, encoder.encode('engaz-sync-file-v2'), encoder.encode(`${companyId}:${deviceId}`), 32));
}
```

`packages/sync/src/sync-file.ts` (الملف كله):
```ts
import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from './hex';
import type { CrudOp } from './types';

export interface SyncFileHeader {
  companyId: string;
  deviceId: string;
}

export interface SyncFilePayload extends SyncFileHeader {
  v: 2;
  exportedAt: string;
  ops: CrudOp[];
}

interface SyncFileEnvelope extends SyncFileHeader {
  v: 2;
  alg: 'A256GCM';
  iv: string;
  data: string;
}

export class InvalidSyncFileError extends Error {
  override name = 'InvalidSyncFileError';
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function keyBytes(keyHex: string): Uint8Array {
  const key = fromHex(keyHex);
  if (key.length !== 32) throw new Error('Sync file key must be 32 bytes');
  return key;
}

/** The header travels in clear so the server can pick the device key; as AAD, any change to it fails decryption. */
function aad(header: SyncFileHeader): Uint8Array {
  return encoder.encode(`engaz-sync-file:v2:${header.companyId}:${header.deviceId}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function encryptSyncFile(payload: SyncFilePayload, deviceKeyHex: string): string {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = gcm(keyBytes(deviceKeyHex), iv, aad(payload)).encrypt(encoder.encode(JSON.stringify(payload)));
  const envelope: SyncFileEnvelope = { v: 2, alg: 'A256GCM', companyId: payload.companyId, deviceId: payload.deviceId, iv: toHex(iv), data: toHex(data) };
  return JSON.stringify(envelope);
}

export function readSyncFileHeader(fileText: string): SyncFileHeader {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fileText);
  } catch {
    throw new InvalidSyncFileError('Sync file is not JSON');
  }
  if (!isRecord(parsed) || parsed.v !== 2 || parsed.alg !== 'A256GCM') throw new InvalidSyncFileError('Unsupported sync file');
  const { companyId, deviceId, iv, data } = parsed;
  if (typeof companyId !== 'string' || typeof deviceId !== 'string' || typeof iv !== 'string' || typeof data !== 'string') {
    throw new InvalidSyncFileError('Malformed sync file envelope');
  }
  if (!/^[0-9a-f]{24}$/.test(iv)) throw new InvalidSyncFileError('Sync file IV must be 12 bytes');
  return { companyId, deviceId };
}

export function decryptSyncFile(fileText: string, deviceKeyHex: string): SyncFilePayload {
  const header = readSyncFileHeader(fileText);
  const envelope = JSON.parse(fileText) as SyncFileEnvelope;
  const key = keyBytes(deviceKeyHex);
  let plain: Uint8Array;
  try {
    plain = gcm(key, fromHex(envelope.iv), aad(header)).decrypt(fromHex(envelope.data));
  } catch {
    throw new InvalidSyncFileError('Sync file failed authentication');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(decoder.decode(plain));
  } catch {
    throw new InvalidSyncFileError('Sync file payload is not JSON');
  }
  if (
    !isRecord(payload) ||
    payload.v !== 2 ||
    payload.companyId !== header.companyId ||
    payload.deviceId !== header.deviceId ||
    typeof payload.exportedAt !== 'string' ||
    !Array.isArray(payload.ops)
  ) {
    throw new InvalidSyncFileError('Malformed sync file payload');
  }
  return payload as unknown as SyncFilePayload;
}
```

`packages/sync/src/index.ts`:
```ts
export * from './hex';
export * from './keys';
export * from './sync-file';
export * from './types';
```

في `packages/data/src/export.ts` غيّر `v: 1` لـ `v: 2` في `buildSyncFile`:
```ts
  return encryptSyncFile(
    { v: 2, companyId: device.companyId, deviceId: device.deviceId, exportedAt: now.toISOString(), ops },
    device.syncFileKeyHex,
  );
```

- [ ] **Step 5: السيرفر بيدّي كل جهاز مفتاحه وبيشتقه وقت الاستيراد**

في `apps/api/src/routes/devices.ts` غيّر الـ import والـ return:
```ts
import { deriveDeviceSyncKey } from '@engaz/sync';
```
```ts
    return {
      deviceId: device.id,
      code: device.code,
      companyId: device.companyId,
      syncFileKeyHex: deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, device.companyId, device.id),
    };
```

`apps/api/src/routes/sync-import.ts` (الملف كله):
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { decryptSyncFile, deriveDeviceSyncKey, readSyncFileHeader, type SyncFileHeader, type SyncFilePayload } from '@engaz/sync';
import { requireAuth } from '../auth';
import type { ApiConfig } from '../config';
import { loadActiveDevice } from '../devices';
import { ingestOps } from '../ingest/ingest';

const bodySchema = z.object({ file: z.string().min(1) });

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    let header: SyncFileHeader;
    try {
      header = readSyncFileHeader(file);
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    if (header.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, header.companyId, header.deviceId));
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    const device = await loadActiveDevice(deps.db, claims.company_id, header.deviceId);
    if (!device) return reply.code(403).send({ error: 'device_not_active' });
    // ingestOps validates each op on its own and quarantines bad ones (never rejects the whole file).
    return ingestOps(deps.db, { companyId: claims.company_id, deviceId: device.id, deviceCode: device.code }, payload.ops);
  });
}
```

- [ ] **Step 6: حدّث اختبارات الـ API**

في `apps/api/test/sync-import.test.ts`:
- غيّر سطر الـ import ده:
```ts
import { deriveDeviceSyncKey, encryptSyncFile, type CrudOp, type SyncFilePayload } from '@engaz/sync';
```
- بدّل `fileFor` بـ:
```ts
function fileFor(ops: CrudOp[], keyHex = device.syncFileKeyHex, deviceId = device.deviceId): string {
  return encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId, exportedAt: new Date().toISOString(), ops }, keyHex);
}
```
- بدّل `encrypt` جوه `describe('sync file import: malformed input', ...)` بـ:
```ts
  const encrypt = (overrides: Record<string, unknown>) =>
    encryptSyncFile(
      { v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops: [], ...overrides } as unknown as SyncFilePayload,
      device.syncFileKeyHex,
    );
```
- ضيف الاختبار ده في آخر `describe('sync file import', ...)`:
```ts
  it('refuses a file whose header names another device, even with a valid key', async () => {
    const other = await registerTestDevice(env.app, engineerToken, 'mobile');
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/sync/import-file',
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { file: fileFor([], device.syncFileKeyHex, other.deviceId) },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
    expect(deriveDeviceSyncKey(testConfig.syncFileKeyHex, DEV_COMPANY_ID, other.deviceId)).toBe(other.syncFileKeyHex);
  });
```

في `apps/api/test/ingest.test.ts`، جوه `importFile`، بدّل استدعاء `encryptSyncFile` بـ:
```ts
    const file = encryptSyncFile(
      { v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops },
      device.syncFileKeyHex,
    );
```
وامسح `testConfig` من سطر الـ import لو مابقاش مستخدم.

في `apps/api/test/devices.test.ts` بدّل الاختبار `returns the sync file key used for offline exports` بده، وضيف `import { deriveDeviceSyncKey } from '@engaz/sync';` و`DEV_COMPANY_ID` من `@engaz/domain`:
```ts
  it('gives every device its own sync file key, derived from the master key', async () => {
    const token = await tokenFor(env.app, 'acc-mahmoud');
    const first = await registerTestDevice(env.app, token, 'web');
    const second = await registerTestDevice(env.app, token, 'web');
    expect(first.syncFileKeyHex).toHaveLength(64);
    expect(first.syncFileKeyHex).not.toBe(second.syncFileKeyHex);
    expect(first.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, DEV_COMPANY_ID, first.deviceId));
  });
```

- [ ] **Step 7: شغّل الاختبارات**

Run: `pnpm --filter @engaz/sync test && pnpm --filter @engaz/data test && pnpm --filter @engaz/api test && pnpm typecheck`
Expected: sync `Tests 10 passed` (ملفين)، data `Tests 12 passed`، كل اختبارات الـ API PASS، والـ typecheck نضيف.

- [ ] **Step 8: Commit**

```bash
git add packages/sync packages/data/src/export.ts apps/api pnpm-lock.yaml
git commit -m "feat(sync): per-device sync-file keys (HKDF) and a v2 file with an authenticated header"
git push
```

---

### Task 7: الباسورد argon2id والتوكنات

**Files:**
- Modify: `pnpm-workspace.yaml`، `apps/api/package.json`
- Create: `apps/api/src/auth/passwords.ts`، `apps/api/src/auth/tokens.ts`
- Create: `apps/api/test/passwords.test.ts`، `apps/api/test/tokens.test.ts`

**Interfaces:**
- Consumes: `ApiConfig` (Task 5)، `isRole`، `Role` (Task 2)، `HttpError` (M0).
- Produces:
  - `PASSWORD_MIN_LENGTH = 10`، `PASSWORD_MAX_LENGTH = 128`، `isAcceptablePassword(password): boolean`، `hashPassword(password): Promise<string>`، `verifyPassword(hash, password): Promise<boolean>`، `verifyDummyPassword(password): Promise<false>`.
  - `interface AccessClaims { sub: string; company_id: string; device_id: string; role: Role; project_ids: string[] }`.
  - `ACCESS_TOKEN_KID = 'dev-key-1'`، و`issueAccessToken(cfg, claims, now?): Promise<{ token: string; expiresAt: Date }>`، و`verifyAccessToken(cfg, token): Promise<AccessClaims>` (بيرمي `HttpError(401, 'invalid_token')` لأي claim ناقص أو غلط).
  - `newRefreshToken(): string` (32 بايت base64url)، و`hashRefreshToken(token): string` (sha256 hex).

اختيار argon2: حزمة `argon2` (node-argon2) لأنها الأكتر صيانة لـ argon2id على Node، وبتنزل prebuilds بـ N-API فبتشتغل على Node 26 من غير compile، ونسختها `0.45.2` اتحدثت 2026-11-25.

- [ ] **Step 1: اسمح ببناء argon2 وضيفه**

ضيف السطر ده تحت `allowBuilds:` في `pnpm-workspace.yaml` (argon2 عنده install script `node-gyp-build`، وpnpm 12 بيوقف التسطيب من غيره):
```yaml
  argon2: true
```

Run: `pnpm --filter @engaz/api add argon2@^0.45.2`
Expected: `apps/api/package.json` فيه `"argon2": "^0.45.2"`، والتسطيب بيخلص من غير `ERR_PNPM_IGNORED_BUILDS`.

- [ ] **Step 2: اكتب الاختبارات الفاشلة**

`apps/api/test/passwords.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { hashPassword, isAcceptablePassword, verifyDummyPassword, verifyPassword } from '../src/auth/passwords';

describe('passwords (A1)', () => {
  it('hashes with argon2id and verifies', async () => {
    const hash = await hashPassword('correct horse battery');
    expect(hash.startsWith('$argon2id$v=19$m=65536,t=3,p=4$')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery')).toBe(true);
    expect(await verifyPassword(hash, 'wrong password!!')).toBe(false);
  });

  it('enforces 10 to 128 characters', async () => {
    expect(isAcceptablePassword('short')).toBe(false);
    expect(isAcceptablePassword('x'.repeat(10))).toBe(true);
    expect(isAcceptablePassword('x'.repeat(129))).toBe(false);
    await expect(hashPassword('short')).rejects.toThrow();
  });

  it('never throws on a malformed hash', async () => {
    expect(await verifyPassword('not-a-hash', 'whatever123')).toBe(false);
  });

  it('spends a real verification on unknown users', async () => {
    expect(await verifyDummyPassword('whatever123')).toBe(false);
  });
});
```

`apps/api/test/tokens.test.ts`:
```ts
import { base64url, decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { hashRefreshToken, issueAccessToken, newRefreshToken, verifyAccessToken, type AccessClaims } from '../src/auth/tokens';
import { testConfig } from './helpers';

const claims: AccessClaims = {
  sub: '0193a0c4-0000-7000-8000-0000000000e1',
  company_id: '00000000-0000-4000-8000-000000000001',
  device_id: '0193a0c4-0000-7000-8000-0000000000d1',
  role: 'engineer',
  project_ids: ['0193a0c4-0000-7000-8000-0000000000a1'],
};

const sign = (payload: Record<string, unknown>, key = base64url.decode(testConfig.jwtSecretB64Url)) =>
  new SignJWT(payload).setProtectedHeader({ alg: 'HS256' }).setSubject(claims.sub).setAudience('engaz-dev').setIssuedAt().setExpirationTime('5m').sign(key);

describe('access tokens', () => {
  it('round-trips every claim PowerSync and the API need, with a 15-minute life', async () => {
    const { token, expiresAt } = await issueAccessToken(testConfig, claims);
    expect(await verifyAccessToken(testConfig, token)).toEqual(claims);
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(890_000);
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(900_000);
  });

  it('carries the kid PowerSync expects', async () => {
    const { token } = await issueAccessToken(testConfig, claims);
    expect(decodeProtectedHeader(token).kid).toBe('dev-key-1');
  });

  it('expires after its TTL', async () => {
    const { token } = await issueAccessToken(testConfig, claims, new Date(Date.now() - 16 * 60_000));
    await expect(verifyAccessToken(testConfig, token)).rejects.toThrow();
  });

  it('rejects a token without device_id, with an unknown role or with bad project ids', async () => {
    const { company_id, role, project_ids, device_id } = claims;
    await expect(verifyAccessToken(testConfig, await sign({ company_id, role, project_ids }))).rejects.toThrow('invalid_token');
    await expect(verifyAccessToken(testConfig, await sign({ company_id, device_id, role: 'admin', project_ids }))).rejects.toThrow('invalid_token');
    await expect(verifyAccessToken(testConfig, await sign({ company_id, device_id, role, project_ids: ['x'] }))).rejects.toThrow('invalid_token');
  });

  it('rejects a token signed with another secret', async () => {
    const forged = await sign({ ...claims }, new TextEncoder().encode('x'.repeat(32)));
    await expect(verifyAccessToken(testConfig, forged)).rejects.toThrow();
  });
});

describe('refresh tokens', () => {
  it('are opaque, random and stored only as a hash', () => {
    const token = newRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newRefreshToken()).not.toBe(token);
    expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
  });
});
```

- [ ] **Step 3: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/api test -- passwords tokens`
Expected: FAIL بـ `Failed to load url ../src/auth/passwords` و`../src/auth/tokens`.

- [ ] **Step 4: اكتب الكود**

`apps/api/src/auth/passwords.ts`:
```ts
import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** argon2id with node-argon2's defaults written out, so a library upgrade cannot weaken them silently. */
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 } as const;

/** A1: length only (NIST SP 800-63B), no composition rules. */
export function isAcceptablePassword(password: string): boolean {
  return password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH;
}

export async function hashPassword(password: string): Promise<string> {
  if (!isAcceptablePassword(password)) throw new Error('Password does not meet the policy');
  return argon2.hash(password, HASH_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  if (password.length > PASSWORD_MAX_LENGTH) return false;
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | undefined;

/** Spends the same time as a real check when the user does not exist, so timing does not reveal accounts. */
export async function verifyDummyPassword(password: string): Promise<false> {
  dummyHash ??= argon2.hash('engaz-dummy-password', HASH_OPTIONS);
  await verifyPassword(await dummyHash, password);
  return false;
}
```

`apps/api/src/auth/tokens.ts`:
```ts
import { createHash, randomBytes } from 'node:crypto';
import { base64url, jwtVerify, SignJWT } from 'jose';
import { isRole, type Role } from '@engaz/domain';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';

/** Spec 8.2: the PowerSync token carries user_id (sub), company_id, role and project_ids; device_id binds it to one device. */
export interface AccessClaims {
  sub: string;
  company_id: string;
  device_id: string;
  role: Role;
  project_ids: string[];
}

type TokenConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience' | 'accessTokenTtlSeconds'>;

/** Must match client_auth.jwks.keys[].kid in infra/dev/powersync/service.yaml. */
export const ACCESS_TOKEN_KID = 'dev-key-1';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

export async function issueAccessToken(cfg: TokenConfig, claims: AccessClaims, now: Date = new Date()): Promise<{ token: string; expiresAt: Date }> {
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + cfg.accessTokenTtlSeconds;
  const token = await new SignJWT({ company_id: claims.company_id, device_id: claims.device_id, role: claims.role, project_ids: claims.project_ids })
    .setProtectedHeader({ alg: 'HS256', kid: ACCESS_TOKEN_KID })
    .setSubject(claims.sub)
    .setAudience(cfg.jwtAudience)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(base64url.decode(cfg.jwtSecretB64Url));
  return { token, expiresAt: new Date(expiresAt * 1000) };
}

export async function verifyAccessToken(cfg: TokenConfig, token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, base64url.decode(cfg.jwtSecretB64Url), {
    audience: cfg.jwtAudience,
    algorithms: ['HS256'],
    requiredClaims: ['exp', 'sub'],
  });
  const { sub, company_id, device_id, role, project_ids } = payload;
  if (!isUuid(sub) || !isUuid(company_id) || !isUuid(device_id) || !isRole(role)) throw new HttpError(401, 'invalid_token');
  if (!Array.isArray(project_ids) || !project_ids.every(isUuid)) throw new HttpError(401, 'invalid_token');
  return { sub, company_id, device_id, role, project_ids: [...project_ids] };
}

export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test -- passwords tokens && pnpm --filter @engaz/api typecheck`
Expected: `passwords.test.ts` 4 passed، و`tokens.test.ts` 6 passed، والـ typecheck نضيف.

- [ ] **Step 6: Commit**

```bash
git add pnpm-workspace.yaml pnpm-lock.yaml apps/api
git commit -m "feat(api): argon2id passwords, device-bound access tokens and opaque refresh tokens"
git push
```

---

### Task 8: الدخول والتجديد والخروج وتسجيل الأجهزة

**Files:**
- Modify: `packages/db/src/schema.ts` (جدول `devices`)
- Create (generated + edited): `packages/db/migrations/0004_devices_users.sql` + `meta/0004_snapshot.json`
- Modify: `apps/api/package.json`، `apps/api/src/app.ts`، `apps/api/src/devices.ts`
- Create: `apps/api/src/principal.ts`، `apps/api/src/audit.ts`، `apps/api/src/auth/guard.ts`، `apps/api/src/auth/sessions.ts`، `apps/api/src/routes/auth.ts`
- Modify: `apps/api/src/routes/dev-token.ts`، `apps/api/src/routes/sync-upload.ts`، `apps/api/src/routes/sync-import.ts`
- Delete: `apps/api/src/auth.ts`، `apps/api/src/routes/devices.ts`، `apps/api/test/devices.test.ts`
- Create: `apps/api/test/auth.test.ts`
- Modify: `apps/api/test/helpers.ts`، `apps/api/test/ingest.test.ts`، `apps/api/test/sync-import.test.ts`

**Interfaces:**
- Consumes: `withTenant`، `withAppRole`، الجداول (Task 4)، `hashPassword`، `verifyPassword`، `verifyDummyPassword`، `issueAccessToken`، `verifyAccessToken`، `newRefreshToken`، `hashRefreshToken`، `AccessClaims` (Task 7)، `deriveDeviceSyncKey` (Task 6)، `Principal`، `can`، `Permission` (Task 2).
- Produces:
  - `devices.ts`: `interface DeviceRecord { id; companyId; userId; kind: DeviceKind; code; revokedAt: Date | null; wipeRequested: boolean }`، و`registerDevice(tx, { companyId, userId, kind }): Promise<DeviceRecord>`، و`loadDevice(tx, deviceId): Promise<DeviceRecord | null>`، و`touchDevice(tx, deviceId)`، و`loadActiveDevice(db, companyId, deviceId)` (لحد Task 11).
  - `principal.ts`: `interface UserProfile { id; companyId; displayName; role: Role; approvalLimit: string | null; projectIds: string[]; disabled: boolean }`، و`loadUserProfile(tx, userId)`، و`principalFor(profile, deviceId): Principal`، و`interface PublicUser`، و`publicUser(profile)`.
  - `audit.ts`: `interface ServerAuditEntry`، و`writeAudit(tx, entry): Promise<void>`.
  - `auth/guard.ts`: `requireAuth(request, cfg): Promise<AccessClaims>`، و`requirePermission(claims, permission): void` (بيرمي `403 forbidden`).
  - `auth/sessions.ts`: `MAX_FAILED_LOGINS = 5`، و`LOCKOUT_MINUTES = 15`، و`login(db, cfg, input, now?)`، و`refresh(db, cfg, input, now?)`، و`logout(db, input, now?)`.
  - المسارات: `POST /api/auth/login`، و`POST /api/auth/refresh`، و`POST /api/auth/logout`، و`POST /api/dev/token` (`{ companyId, deviceId }`، لجهاز موجود بس).
  - في helpers: `TEST_PASSWORD`، و`seedTestCompany(db, companyId?)`، و`SeededCompany`، و`loginAs(app, seeded, role, kind?)`، و`TestSession`، و`addCashBox(db, session, options?)`.

ملاحظة: من الـ Task دي التطبيق التجريبي وconverge القديم مابيشتغلوش (كانوا بيستخدموا `/api/devices/register` والتوكن القديم)، ودي حاجة متوقعة. بيتكتبوا من جديد في Task 19 (converge) وTask 20 (التطبيق).

- [ ] **Step 1: ضيف rate limit**

Run: `pnpm --filter @engaz/api add @fastify/rate-limit@^11.3.0`
Expected: `apps/api/package.json` فيه `"@fastify/rate-limit": "^11.3.0"` (النسخ من 10 وفوق لـ Fastify 5).

- [ ] **Step 2: الأجهزة بقت مربوطة بمستخدم حقيقي**

في `packages/db/src/schema.ts` بدّل `devices` بده:
```ts
export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    userId: uuid('user_id').notNull().references(() => users.id),
    kind: text('kind').notNull(),
    code: text('code').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** 'admin' (owner revoked it) or 'signed_out' (the user logged out, A7). */
    revokedReason: text('revoked_reason'),
    /** Set when the owner chose "revoke and wipe" (A6); the device erases itself on its next contact. */
    wipeRequestedAt: timestamp('wipe_requested_at', { withTimezone: true }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('devices_company_code_uq').on(t.companyId, t.code)],
);
```

Run: `pnpm --filter @engaz/db db:generate --name devices_users`
Expected: `packages/db/migrations/0004_devices_users.sql` و`meta/0004_snapshot.json` اتعملوا.

بدّل محتوى `packages/db/migrations/0004_devices_users.sql` بده بالظبط (الـ snapshot يفضل زي ما اتولّد). الـ `USING` لازم لأن Postgres مابيحوّلش `text` لـ `uuid` لوحده، والـ DELETE قرار A14:
```sql
-- A14: M0 spike rows carry text user ids from the old dev token route; M1a starts from real users.
DELETE FROM refresh_sessions;--> statement-breakpoint
DELETE FROM journal_lines;--> statement-breakpoint
DELETE FROM journal_entries;--> statement-breakpoint
DELETE FROM payment_vouchers;--> statement-breakpoint
DELETE FROM sync_quarantine;--> statement-breakpoint
UPDATE cash_boxes SET owner_device_id = NULL, owner_user_id = NULL;--> statement-breakpoint
UPDATE warehouses SET owner_device_id = NULL, owner_user_id = NULL;--> statement-breakpoint
DELETE FROM devices;--> statement-breakpoint
ALTER TABLE "devices" ALTER COLUMN "user_id" SET DATA TYPE uuid USING "user_id"::uuid;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "revoked_reason" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "wipe_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "devices" ADD CONSTRAINT "devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
```

- [ ] **Step 3: اكتب helpers الاختبارات الجديدة**

`apps/api/test/helpers.ts` (الملف كله):
```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import {
  cashBoxes,
  companies,
  createDb,
  migrateDb,
  projects as projectsTable,
  userCredentials,
  userProjects,
  users as usersTable,
  type Db,
} from '@engaz/db';
import { DEFAULT_APPROVAL_LIMIT, DEV_COMPANY_ID, newId, ROLES, syncScopeFor, type CashBoxKind, type DeviceKind, type Role } from '@engaz/domain';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { buildApp } from '../src/app';
import { hashPassword } from '../src/auth/passwords';
import type { ApiConfig } from '../src/config';

export const TEST_DEV_SECRET = 'test-dev-secret-0123456789abcdef0123';
export const TEST_PASSWORD = 'test-password-123';

export const testConfig: ApiConfig = {
  databaseUrl: 'set-by-testcontainers',
  host: '127.0.0.1',
  port: 0,
  trustProxy: false,
  jwtSecretB64Url: 'ZGV2LXNlY3JldC1kZXYtc2VjcmV0LWRldi1zZWNyZXQtMTI',
  jwtAudience: 'engaz-dev',
  accessTokenTtlSeconds: 900,
  refreshTokenTtlDays: 30,
  authRateLimitPerMinute: 10_000,
  powersyncUrl: 'http://localhost:8080',
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
  devRoutes: { secret: TEST_DEV_SECRET },
};

export interface TestEnv {
  app: FastifyInstance;
  db: Db;
  pool: pg.Pool;
  container: StartedPostgreSqlContainer;
  stop: () => Promise<void>;
}

export async function startTestEnv(cfg: ApiConfig = testConfig): Promise<TestEnv> {
  const container = await new PostgreSqlContainer('postgres:18').withCommand(['postgres', '-c', 'wal_level=logical']).start();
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

export interface SeededCompany {
  companyId: string;
  users: Record<Role, string>;
  emails: Record<Role, string>;
  projects: { p1: string; p2: string };
}

let passwordHash: Promise<string> | undefined;

/** One user per role (password TEST_PASSWORD), two projects, and the engineer scoped to p1. Runs as the superuser. */
export async function seedTestCompany(db: Db, companyId: string = DEV_COMPANY_ID): Promise<SeededCompany> {
  passwordHash ??= hashPassword(TEST_PASSWORD);
  const hash = await passwordHash;
  const tag = newId().slice(-6);
  await db.insert(companies).values({ id: companyId, name: `Company ${tag}` }).onConflictDoNothing();
  const projects = { p1: newId(), p2: newId() };
  await db.insert(projectsTable).values([
    { id: projects.p1, companyId, code: `P1-${tag}`, name: 'Project 1' },
    { id: projects.p2, companyId, code: `P2-${tag}`, name: 'Project 2' },
  ]);
  const users = {} as Record<Role, string>;
  const emails = {} as Record<Role, string>;
  for (const role of ROLES) {
    const id = newId();
    users[role] = id;
    emails[role] = `${role}-${tag}@engaz.test`;
    await db.insert(usersTable).values({
      id,
      companyId,
      email: emails[role],
      displayName: role,
      role,
      syncScope: syncScopeFor(role),
      approvalLimit: DEFAULT_APPROVAL_LIMIT[role],
    });
    await db.insert(userCredentials).values({ userId: id, companyId, passwordHash: hash });
  }
  await db.insert(userProjects).values({ id: newId(), companyId, userId: users.engineer, projectId: projects.p1 });
  return { companyId, users, emails, projects };
}

export interface TestSession {
  token: string;
  refreshToken: string;
  userId: string;
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
  role: Role;
}

export async function loginAs(app: FastifyInstance, seeded: SeededCompany, role: Role, kind: DeviceKind = 'mobile'): Promise<TestSession> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifier: seeded.emails[role], password: TEST_PASSWORD, device: { kind } },
  });
  if (response.statusCode !== 200) throw new Error(`loginAs failed: ${response.statusCode} ${response.body}`);
  const body = response.json() as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; companyId: string };
    device: { id: string; code: string };
    syncFileKeyHex: string;
  };
  return {
    token: body.accessToken,
    refreshToken: body.refreshToken,
    userId: body.user.id,
    deviceId: body.device.id,
    code: body.device.code,
    companyId: body.user.companyId,
    syncFileKeyHex: body.syncFileKeyHex,
    role,
  };
}

/** A cash box owned by the session's device, inserted directly (the admin route comes in Task 10). */
export async function addCashBox(
  db: Db,
  session: TestSession,
  options: { kind?: CashBoxKind; accountCode?: string; projectId?: string | null } = {},
): Promise<string> {
  const id = newId();
  await db.insert(cashBoxes).values({
    id,
    companyId: session.companyId,
    name: `box-${id.slice(-4)}`,
    kind: options.kind ?? 'cash',
    accountCode: options.accountCode ?? '1101-SITE',
    projectId: options.projectId ?? null,
    ownerDeviceId: session.deviceId,
    ownerUserId: session.userId,
  });
  return id;
}
```

- [ ] **Step 4: اكتب الاختبار الفاشل**

`apps/api/test/auth.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { createDb, auditLog, devices, refreshSessions, userCredentials, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { deriveDeviceSyncKey } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { verifyAccessToken } from '../src/auth/tokens';
import { seedTestCompany, startTestEnv, TEST_DEV_SECRET, TEST_PASSWORD, testConfig, type SeededCompany, type TestEnv } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
});

afterAll(async () => {
  await env.stop();
});

type Kind = 'desktop' | 'web' | 'mobile';
const login = (identifier: string, password = TEST_PASSWORD, device: { kind: Kind; deviceId?: string } = { kind: 'mobile' }) =>
  env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier, password, device } });
const refresh = (refreshToken: string, deviceId: string) =>
  env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken, deviceId } });

interface LoginBody {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
  user: { id: string; companyId: string; role: string; projectIds: string[]; approvalLimit: string | null };
  device: { id: string; code: string };
  syncFileKeyHex: string;
}

async function loggedIn(identifier: string, kind: Kind = 'mobile'): Promise<LoginBody> {
  const response = await login(identifier, TEST_PASSWORD, { kind });
  expect(response.statusCode).toBe(200);
  return response.json() as LoginBody;
}

describe('basics', () => {
  it('answers health', async () => {
    expect((await env.app.inject({ method: 'GET', url: '/api/health' })).json()).toEqual({ ok: true });
  });

  it('keeps client errors 4xx', async () => {
    const malformed = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json' }, payload: '{not json' });
    expect(malformed.statusCode).toBe(400);
    const textPlain = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'text/plain' }, payload: 'x' });
    expect(textPlain.statusCode).toBe(415);
  });

  it('rejects missing and garbage tokens on protected routes', async () => {
    const missing = await env.app.inject({ method: 'POST', url: '/api/sync/upload', payload: { deviceId: newId(), ops: [] } });
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toEqual({ error: 'missing_token' });
    const garbage = await env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: 'Bearer x' }, payload: { deviceId: newId(), ops: [] } });
    expect(garbage.json()).toEqual({ error: 'invalid_token' });
  });
});

describe('login', () => {
  it('logs in by email in any case and returns tokens, profile, device and its sync key', async () => {
    const body = await loggedIn(seeded.emails.engineer.toUpperCase());
    expect(body.user).toMatchObject({ id: seeded.users.engineer, role: 'engineer', projectIds: [seeded.projects.p1], approvalLimit: '0.00' });
    expect(body.device.code).toMatch(/^M\d{2,}$/);
    expect(body.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, seeded.companyId, body.device.id));
    expect(await verifyAccessToken(testConfig, body.accessToken)).toEqual({
      sub: seeded.users.engineer,
      company_id: seeded.companyId,
      device_id: body.device.id,
      role: 'engineer',
      project_ids: [seeded.projects.p1],
    });
    expect(Date.parse(body.accessExpiresAt) - Date.now()).toBeGreaterThan(890_000);
    expect(Date.parse(body.refreshExpiresAt) - Date.now()).toBeGreaterThan(29 * 86_400_000);
  });

  it('answers the same 401 for a wrong password and an unknown user', async () => {
    const wrong = await login(seeded.emails.owner, 'not-the-password');
    const unknown = await login(`nobody-${newId()}@engaz.test`);
    expect([wrong.statusCode, unknown.statusCode]).toEqual([401, 401]);
    expect(wrong.json()).toEqual({ error: 'invalid_credentials' });
    expect(unknown.json()).toEqual({ error: 'invalid_credentials' });
  });

  it('locks the account for 15 minutes after five wrong passwords (A2)', async () => {
    const company = await seedTestCompany(env.db, newId());
    for (let i = 0; i < 4; i += 1) expect((await login(company.emails.treasurer, 'wrong-password')).statusCode).toBe(401);
    const locked = await login(company.emails.treasurer, 'wrong-password');
    expect(locked.statusCode).toBe(429);
    expect(locked.json()).toEqual({ error: 'too_many_attempts', retryAfterSeconds: 900 });
    expect((await login(company.emails.treasurer)).statusCode).toBe(429);
    await env.db.update(userCredentials).set({ lockedUntil: new Date(Date.now() - 1000) }).where(eq(userCredentials.userId, company.users.treasurer));
    expect((await login(company.emails.treasurer)).statusCode).toBe(200);
  });

  it('refuses a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.auditor));
    expect((await login(company.emails.auditor)).statusCode).toBe(401);
  });

  it('writes auth.login to the audit log with the device', async () => {
    const body = await loggedIn(seeded.emails.accountant, 'desktop');
    const rows = await env.db.select().from(auditLog).where(and(eq(auditLog.deviceId, body.device.id), eq(auditLog.action, 'auth.login')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(seeded.users.accountant);
  });
});

describe('device registration through login (5.12, decision 16)', () => {
  it('assigns sequential codes per kind and never reuses a revoked code', async () => {
    const company = await seedTestCompany(env.db, newId());
    expect((await loggedIn(company.emails.engineer, 'mobile')).device.code).toBe('M01');
    const second = await loggedIn(company.emails.engineer, 'mobile');
    expect(second.device.code).toBe('M02');
    expect((await loggedIn(company.emails.engineer, 'desktop')).device.code).toBe('D01');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, second.device.id));
    expect((await loggedIn(company.emails.engineer, 'mobile')).device.code).toBe('M03');
  });

  it('assigns distinct codes under concurrent logins', async () => {
    const company = await seedTestCompany(env.db, newId());
    const results = await Promise.all(Array.from({ length: 10 }, () => login(company.emails.treasurer)));
    const codes = results.map((r) => (r.json() as LoginBody).device.code).sort();
    expect(codes).toEqual(Array.from({ length: 10 }, (_, i) => `M${String(i + 1).padStart(2, '0')}`));
  });

  it('reuses the device on re-login and refuses a foreign or revoked device', async () => {
    const first = await loggedIn(seeded.emails.engineer);
    const again = await login(seeded.emails.engineer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect((again.json() as LoginBody).device).toEqual(first.device);
    const foreign = await login(seeded.emails.treasurer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect(foreign.statusCode).toBe(409);
    expect(foreign.json()).toEqual({ error: 'device_unknown' });
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, first.device.id));
    const revoked = await login(seeded.emails.engineer, TEST_PASSWORD, { kind: 'mobile', deviceId: first.device.id });
    expect(revoked.statusCode).toBe(403);
    expect(revoked.json()).toEqual({ error: 'device_revoked', wipe: true });
  });
});

describe('refresh (A3)', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(200);
    const next = response.json() as LoginBody;
    expect(next.refreshToken).not.toBe(body.refreshToken);
    expect((await verifyAccessToken(testConfig, next.accessToken)).device_id).toBe(body.device.id);
  });

  it('treats a reused refresh token as theft and ends every session of the device', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    const next = (await refresh(body.refreshToken, body.device.id)).json() as LoginBody;
    const reused = await refresh(body.refreshToken, body.device.id);
    expect(reused.statusCode).toBe(401);
    expect(reused.json()).toEqual({ error: 'invalid_refresh' });
    expect((await refresh(next.refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('refuses a refresh token sent with another device id', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    expect((await refresh(body.refreshToken, newId())).statusCode).toBe(401);
  });

  it('refuses an expired refresh token', async () => {
    const body = await loggedIn(seeded.emails.treasurer);
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(refreshSessions.deviceId, body.device.id));
    expect((await refresh(body.refreshToken, body.device.id)).statusCode).toBe(401);
  });

  it('tells a revoked device whether to wipe itself (A6)', async () => {
    const body = await loggedIn(seeded.emails.storekeeper);
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, body.device.id));
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_revoked', wipe: true });
  });

  it('refuses a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    const body = await loggedIn(company.emails.accountant);
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.accountant));
    const response = await refresh(body.refreshToken, body.device.id);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'user_disabled' });
  });
});

describe('logout (A7)', () => {
  it('ends the session and retires the device', async () => {
    const body = await loggedIn(seeded.emails.owner, 'web');
    const response = await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: body.refreshToken, deviceId: body.device.id } });
    expect(response.statusCode).toBe(204);
    const [device] = await env.db.select().from(devices).where(eq(devices.id, body.device.id));
    expect(device?.revokedReason).toBe('signed_out');
    expect((await refresh(body.refreshToken, body.device.id)).json()).toEqual({ error: 'device_revoked', wipe: false });
  });
});

describe('rate limit (A2)', () => {
  it('answers 429 past the per-minute limit', async () => {
    const app = buildApp({ db: env.db, cfg: { ...testConfig, authRateLimitPerMinute: 3 } });
    await app.ready();
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: 'x@engaz.test', password: 'nope-nope-1', device: { kind: 'web' } } })).statusCode);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
    await app.close();
  });
});

describe('dev token', () => {
  it('is not registered when dev routes are off', async () => {
    const { db, pool } = createDb('postgres://unused:unused@127.0.0.1:1/unused');
    const app = buildApp({ db, cfg: { ...testConfig, devRoutes: null } });
    expect((await app.inject({ method: 'POST', url: '/api/dev/token', payload: {} })).statusCode).toBe(404);
    await app.close();
    await pool.end();
  });

  it('requires the secret and mints a token only for an existing device', async () => {
    const body = await loggedIn(seeded.emails.engineer);
    const payload = { companyId: seeded.companyId, deviceId: body.device.id };
    for (const headers of [{}, { 'x-dev-secret': 'wrong!' }]) {
      expect((await env.app.inject({ method: 'POST', url: '/api/dev/token', payload, headers })).statusCode).toBe(401);
    }
    const ok = await env.app.inject({ method: 'POST', url: '/api/dev/token', payload, headers: { 'x-dev-secret': TEST_DEV_SECRET } });
    expect((await verifyAccessToken(testConfig, (ok.json() as { token: string }).token)).role).toBe('engineer');
    const unknown = await env.app.inject({
      method: 'POST',
      url: '/api/dev/token',
      payload: { companyId: seeded.companyId, deviceId: newId() },
      headers: { 'x-dev-secret': TEST_DEV_SECRET },
    });
    expect(unknown.statusCode).toBe(404);
  });
});
```

- [ ] **Step 5: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- auth`
Expected: FAIL. الـ login بيرجّع 404 (المسار مش موجود)، و`seedTestCompany` بيفشل لو الـ migration 0004 مش متطبقة على `devices.user_id`.

- [ ] **Step 6: الأجهزة والمستخدم وسجل التعديلات في السيرفر**

`apps/api/src/devices.ts` (الملف كله):
```ts
import { and, eq, sql } from 'drizzle-orm';
import { devices, withTenant, type Db, type Tx } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';

export interface DeviceRecord {
  id: string;
  companyId: string;
  userId: string;
  kind: DeviceKind;
  code: string;
  revokedAt: Date | null;
  wipeRequested: boolean;
}

/** New devices join without approval (decision 16) and get the next code of their kind; codes are never reused. */
export async function registerDevice(tx: Tx, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<DeviceRecord> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.companyId} || ':' || ${input.kind}))`);
  const rows = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(devices)
    .where(and(eq(devices.companyId, input.companyId), eq(devices.kind, input.kind)));
  const code = deviceCodeFor(input.kind, (rows[0]?.count ?? 0) + 1);
  const id = newId();
  await tx.insert(devices).values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code });
  return { id, companyId: input.companyId, userId: input.userId, kind: input.kind, code, revokedAt: null, wipeRequested: false };
}

export async function loadDevice(tx: Tx, deviceId: string): Promise<DeviceRecord | null> {
  const [row] = await tx.select().from(devices).where(eq(devices.id, deviceId)).limit(1);
  if (!row) return null;
  return {
    id: row.id,
    companyId: row.companyId,
    userId: row.userId,
    kind: row.kind as DeviceKind,
    code: row.code,
    revokedAt: row.revokedAt,
    wipeRequested: row.wipeRequestedAt !== null,
  };
}

export async function touchDevice(tx: Tx, deviceId: string): Promise<void> {
  await tx.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, deviceId));
}

/** Upload and import still use this until Task 11 replaces it with loadIngestContext. */
export async function loadActiveDevice(db: Db, companyId: string, deviceId: string): Promise<DeviceRecord | null> {
  return withTenant(db, companyId, async (tx) => {
    const device = await loadDevice(tx, deviceId);
    return device && !device.revokedAt ? device : null;
  });
}
```

`apps/api/src/principal.ts`:
```ts
import { eq } from 'drizzle-orm';
import { userProjects, users, type Tx } from '@engaz/db';
import { isRole, type Principal, type Role } from '@engaz/domain';

export interface UserProfile {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  approvalLimit: string | null;
  projectIds: string[];
  disabled: boolean;
}

export interface PublicUser {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  approvalLimit: string | null;
  projectIds: string[];
}

/** The server's current view of a user: role, limit and project scope (A9) as stored now, not as the token claims. */
export async function loadUserProfile(tx: Tx, userId: string): Promise<UserProfile | null> {
  const [user] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !isRole(user.role)) return null;
  const links = await tx.select({ projectId: userProjects.projectId }).from(userProjects).where(eq(userProjects.userId, userId));
  return {
    id: user.id,
    companyId: user.companyId,
    displayName: user.displayName,
    role: user.role,
    approvalLimit: user.approvalLimit,
    projectIds: links.map((link) => link.projectId).sort(),
    disabled: user.disabledAt !== null,
  };
}

export function principalFor(profile: UserProfile, deviceId: string): Principal {
  return {
    userId: profile.id,
    companyId: profile.companyId,
    deviceId,
    role: profile.role,
    projectIds: profile.projectIds,
    approvalLimit: profile.approvalLimit,
  };
}

export function publicUser(profile: UserProfile): PublicUser {
  return {
    id: profile.id,
    companyId: profile.companyId,
    displayName: profile.displayName,
    role: profile.role,
    approvalLimit: profile.approvalLimit,
    projectIds: profile.projectIds,
  };
}
```

`apps/api/src/audit.ts`:
```ts
import { auditLog, type Tx } from '@engaz/db';
import { newId } from '@engaz/domain';

export interface ServerAuditEntry {
  companyId: string;
  userId: string;
  deviceId: string | null;
  action: string;
  tableName?: string | null;
  rowId?: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

/** Server-side actions (login, admin changes) go to the same append-only log devices write to; device_at stays null. */
export async function writeAudit(tx: Tx, entry: ServerAuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    id: newId(),
    companyId: entry.companyId,
    userId: entry.userId,
    deviceId: entry.deviceId,
    action: entry.action,
    tableName: entry.tableName ?? null,
    rowId: entry.rowId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
  });
}
```

`apps/api/src/auth/guard.ts`:
```ts
import type { FastifyRequest } from 'fastify';
import { can, type Permission } from '@engaz/domain';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';
import { verifyAccessToken, type AccessClaims } from './tokens';

type GuardConfig = Pick<ApiConfig, 'jwtSecretB64Url' | 'jwtAudience' | 'accessTokenTtlSeconds'>;

export async function requireAuth(request: FastifyRequest, cfg: GuardConfig): Promise<AccessClaims> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new HttpError(401, 'missing_token');
  try {
    return await verifyAccessToken(cfg, header.slice('Bearer '.length));
  } catch {
    throw new HttpError(401, 'invalid_token');
  }
}

export function requirePermission(claims: AccessClaims, permission: Permission): void {
  if (!can(claims.role, permission)) throw new HttpError(403, 'forbidden');
}
```

- [ ] **Step 7: منطق الدخول والتجديد والخروج**

`apps/api/src/auth/sessions.ts`:
```ts
import { and, eq, isNull, sql } from 'drizzle-orm';
import { devices, refreshSessions, userCredentials, withAppRole, withTenant, type Db, type Tx } from '@engaz/db';
import { newId, type DeviceKind } from '@engaz/domain';
import { deriveDeviceSyncKey } from '@engaz/sync';
import { writeAudit } from '../audit';
import type { ApiConfig } from '../config';
import { loadDevice, registerDevice, touchDevice, type DeviceRecord } from '../devices';
import { loadUserProfile, publicUser, type PublicUser, type UserProfile } from '../principal';
import { verifyDummyPassword, verifyPassword } from './passwords';
import { hashRefreshToken, issueAccessToken, newRefreshToken } from './tokens';

export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;

export interface SessionTokens {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface LoginResult extends SessionTokens {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
}

export type LoginOutcome =
  | { kind: 'ok'; result: LoginResult }
  | { kind: 'invalid' }
  | { kind: 'locked'; retryAfterSeconds: number }
  | { kind: 'device_revoked'; wipe: boolean }
  | { kind: 'device_unknown' };

export type RefreshOutcome =
  | { kind: 'ok'; result: SessionTokens & { user: PublicUser } }
  | { kind: 'invalid' }
  | { kind: 'device_revoked'; wipe: boolean }
  | { kind: 'user_disabled' };

async function startSession(tx: Tx, cfg: ApiConfig, profile: UserProfile, deviceId: string, now: Date): Promise<SessionTokens> {
  const refreshToken = newRefreshToken();
  const refreshExpiresAt = new Date(now.getTime() + cfg.refreshTokenTtlDays * 86_400_000);
  await tx.insert(refreshSessions).values({
    id: newId(),
    companyId: profile.companyId,
    userId: profile.id,
    deviceId,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt: refreshExpiresAt,
  });
  const access = await issueAccessToken(
    cfg,
    { sub: profile.id, company_id: profile.companyId, device_id: deviceId, role: profile.role, project_ids: profile.projectIds },
    now,
  );
  await touchDevice(tx, deviceId);
  return { accessToken: access.token, accessExpiresAt: access.expiresAt.toISOString(), refreshToken, refreshExpiresAt: refreshExpiresAt.toISOString() };
}

async function revokeDeviceSessions(tx: Tx, deviceId: string, now: Date): Promise<void> {
  await tx.update(refreshSessions).set({ revokedAt: now }).where(and(eq(refreshSessions.deviceId, deviceId), isNull(refreshSessions.revokedAt)));
}

export async function login(
  db: Db,
  cfg: ApiConfig,
  input: { identifier: string; password: string; kind: DeviceKind; deviceId?: string },
  now: Date = new Date(),
): Promise<LoginOutcome> {
  const found = await withAppRole(db, async (tx) => {
    const result = await tx.execute<{ user_id: string; company_id: string }>(sql`select * from engaz_login_lookup(${input.identifier})`);
    return result.rows[0] ?? null;
  });
  if (!found) {
    await verifyDummyPassword(input.password);
    return { kind: 'invalid' };
  }
  return withTenant(db, found.company_id, async (tx): Promise<LoginOutcome> => {
    const [credential] = await tx.select().from(userCredentials).where(eq(userCredentials.userId, found.user_id)).limit(1);
    const profile = await loadUserProfile(tx, found.user_id);
    if (!credential || !profile || profile.disabled) {
      await verifyDummyPassword(input.password);
      return { kind: 'invalid' };
    }
    if (credential.lockedUntil && credential.lockedUntil > now) {
      return { kind: 'locked', retryAfterSeconds: Math.ceil((credential.lockedUntil.getTime() - now.getTime()) / 1000) };
    }
    if (!(await verifyPassword(credential.passwordHash, input.password))) {
      const failed = credential.failedAttempts + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await tx
        .update(userCredentials)
        .set({ failedAttempts: lock ? 0 : failed, lockedUntil: lock ? new Date(now.getTime() + LOCKOUT_MINUTES * 60_000) : null })
        .where(eq(userCredentials.userId, profile.id));
      return lock ? { kind: 'locked', retryAfterSeconds: LOCKOUT_MINUTES * 60 } : { kind: 'invalid' };
    }
    await tx.update(userCredentials).set({ failedAttempts: 0, lockedUntil: null }).where(eq(userCredentials.userId, profile.id));

    let device: DeviceRecord;
    if (input.deviceId) {
      const existing = await loadDevice(tx, input.deviceId);
      if (!existing || existing.userId !== profile.id) return { kind: 'device_unknown' };
      if (existing.revokedAt) return { kind: 'device_revoked', wipe: existing.wipeRequested };
      device = existing;
    } else {
      device = await registerDevice(tx, { companyId: profile.companyId, userId: profile.id, kind: input.kind });
    }
    const tokens = await startSession(tx, cfg, profile, device.id, now);
    await writeAudit(tx, {
      companyId: profile.companyId,
      userId: profile.id,
      deviceId: device.id,
      action: 'auth.login',
      tableName: 'devices',
      rowId: device.id,
      after: { kind: device.kind, code: device.code },
    });
    return {
      kind: 'ok',
      result: {
        ...tokens,
        user: publicUser(profile),
        device: { id: device.id, code: device.code },
        syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, device.id),
      },
    };
  });
}

export async function refresh(db: Db, cfg: ApiConfig, input: { refreshToken: string; deviceId: string }, now: Date = new Date()): Promise<RefreshOutcome> {
  const tokenHash = hashRefreshToken(input.refreshToken);
  const found = await withAppRole(db, async (tx) => {
    const result = await tx.execute<{ session_id: string; company_id: string }>(sql`select * from engaz_refresh_lookup(${tokenHash})`);
    return result.rows[0] ?? null;
  });
  if (!found) return { kind: 'invalid' };
  return withTenant(db, found.company_id, async (tx): Promise<RefreshOutcome> => {
    const [session] = await tx.select().from(refreshSessions).where(eq(refreshSessions.id, found.session_id)).limit(1).for('update');
    if (!session || session.deviceId !== input.deviceId) return { kind: 'invalid' };
    const device = await loadDevice(tx, session.deviceId);
    if (!device || device.revokedAt) return { kind: 'device_revoked', wipe: device?.wipeRequested ?? true };
    if (session.revokedAt || session.expiresAt <= now) return { kind: 'invalid' };
    if (session.rotatedAt) {
      // A rotated token came back: someone else holds a copy. End every session of this device (A3).
      await revokeDeviceSessions(tx, session.deviceId, now);
      return { kind: 'invalid' };
    }
    const profile = await loadUserProfile(tx, session.userId);
    if (!profile || profile.disabled) return { kind: 'user_disabled' };
    await tx.update(refreshSessions).set({ rotatedAt: now }).where(eq(refreshSessions.id, session.id));
    const tokens = await startSession(tx, cfg, profile, session.deviceId, now);
    return { kind: 'ok', result: { ...tokens, user: publicUser(profile) } };
  });
}

/** Sign-out retires the device: its local data is wiped and its code is never used again (A7). */
export async function logout(db: Db, input: { refreshToken: string; deviceId: string }, now: Date = new Date()): Promise<void> {
  const tokenHash = hashRefreshToken(input.refreshToken);
  const found = await withAppRole(db, async (tx) => {
    const result = await tx.execute<{ session_id: string; company_id: string }>(sql`select * from engaz_refresh_lookup(${tokenHash})`);
    return result.rows[0] ?? null;
  });
  if (!found) return;
  await withTenant(db, found.company_id, async (tx) => {
    const [session] = await tx.select().from(refreshSessions).where(eq(refreshSessions.id, found.session_id)).limit(1);
    if (!session || session.deviceId !== input.deviceId) return;
    await revokeDeviceSessions(tx, session.deviceId, now);
    await tx
      .update(devices)
      .set({ revokedAt: now, revokedReason: 'signed_out' })
      .where(and(eq(devices.id, session.deviceId), isNull(devices.revokedAt)));
    await writeAudit(tx, { companyId: session.companyId, userId: session.userId, deviceId: session.deviceId, action: 'auth.logout', tableName: 'devices', rowId: session.deviceId });
  });
}
```

- [ ] **Step 8: المسارات**

`apps/api/src/routes/auth.ts`:
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { PASSWORD_MAX_LENGTH } from '../auth/passwords';
import { login, logout, refresh } from '../auth/sessions';
import type { ApiConfig } from '../config';

const loginBody = z.object({
  identifier: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  device: z.object({ kind: z.enum(['desktop', 'web', 'mobile']), deviceId: z.uuid().optional() }),
});

const refreshBody = z.object({ refreshToken: z.string().min(20).max(200), deviceId: z.uuid() });

export function authRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  const rateLimit = { max: deps.cfg.authRateLimitPerMinute, timeWindow: '1 minute' };

  app.post('/api/auth/login', { config: { rateLimit } }, async (request, reply) => {
    const body = loginBody.parse(request.body);
    const outcome = await login(deps.db, deps.cfg, { identifier: body.identifier, password: body.password, kind: body.device.kind, deviceId: body.device.deviceId });
    switch (outcome.kind) {
      case 'ok':
        return outcome.result;
      case 'invalid':
        return reply.code(401).send({ error: 'invalid_credentials' });
      case 'locked':
        return reply
          .code(429)
          .header('retry-after', String(outcome.retryAfterSeconds))
          .send({ error: 'too_many_attempts', retryAfterSeconds: outcome.retryAfterSeconds });
      case 'device_revoked':
        return reply.code(403).send({ error: 'device_revoked', wipe: outcome.wipe });
      case 'device_unknown':
        return reply.code(409).send({ error: 'device_unknown' });
    }
  });

  app.post('/api/auth/refresh', { config: { rateLimit } }, async (request, reply) => {
    const body = refreshBody.parse(request.body);
    const outcome = await refresh(deps.db, deps.cfg, body);
    switch (outcome.kind) {
      case 'ok':
        return outcome.result;
      case 'invalid':
        return reply.code(401).send({ error: 'invalid_refresh' });
      case 'device_revoked':
        return reply.code(403).send({ error: 'device_revoked', wipe: outcome.wipe });
      case 'user_disabled':
        return reply.code(403).send({ error: 'user_disabled' });
    }
  });

  app.post('/api/auth/logout', { config: { rateLimit } }, async (request, reply) => {
    const body = refreshBody.parse(request.body);
    await logout(deps.db, body);
    return reply.code(204).send();
  });
}
```

`apps/api/src/routes/dev-token.ts` (الملف كله):
```ts
import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withTenant, type Db } from '@engaz/db';
import { issueAccessToken } from '../auth/tokens';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { loadUserProfile } from '../principal';

const bodySchema = z.object({ companyId: z.uuid(), deviceId: z.uuid() });

function secretMatches(provided: unknown, expected: string | undefined): boolean {
  if (typeof provided !== 'string' || expected === undefined) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Dev tooling only: an access token for an existing, active device with its real role. Registered only when cfg.devRoutes is set. */
export function devTokenRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/dev/token', async (request) => {
    if (!secretMatches(request.headers['x-dev-secret'], deps.cfg.devRoutes?.secret)) throw new HttpError(401, 'dev_secret_required');
    const { companyId, deviceId } = bodySchema.parse(request.body);
    return withTenant(deps.db, companyId, async (tx) => {
      const device = await loadDevice(tx, deviceId);
      if (!device || device.revokedAt) throw new HttpError(404, 'device_not_found');
      const profile = await loadUserProfile(tx, device.userId);
      if (!profile || profile.disabled) throw new HttpError(404, 'device_not_found');
      const { token } = await issueAccessToken(deps.cfg, {
        sub: profile.id,
        company_id: companyId,
        device_id: device.id,
        role: profile.role,
        project_ids: profile.projectIds,
      });
      return { token };
    });
  });
}
```

في `apps/api/src/routes/sync-upload.ts` و`apps/api/src/routes/sync-import.ts` غيّر سطر:
```ts
import { requireAuth } from '../auth';
```
لـ:
```ts
import { requireAuth } from '../auth/guard';
```

`apps/api/src/app.ts` (الملف كله):
```ts
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Db } from '@engaz/db';
import type { ApiConfig } from './config';
import { HttpError } from './errors';
import { authRoutes } from './routes/auth';
import { devTokenRoutes } from './routes/dev-token';
import { syncImportRoutes } from './routes/sync-import';
import { syncUploadRoutes } from './routes/sync-upload';

export function buildApp(deps: { db: Db; cfg: ApiConfig; logger?: boolean }): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, bodyLimit: 25 * 1024 * 1024, trustProxy: deps.cfg.trustProxy });
  // Fastify parses text/plain by default; this API only speaks JSON, so answer 415.
  app.removeContentTypeParser('text/plain');
  void app.register(cors, { origin: true });
  void app.register(rateLimit, { global: false });
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) return reply.code(error.statusCode).send({ error: error.code });
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return reply.code(status).send({ error: (error as { code?: string }).code ?? 'bad_request' });
    }
    request.log.error(error);
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  // A plugin, so the rate-limit hook registered above is in place before these routes are added.
  void app.register(async (scope) => {
    authRoutes(scope, deps);
    if (deps.cfg.devRoutes) devTokenRoutes(scope, deps);
    syncUploadRoutes(scope, deps);
    syncImportRoutes(scope, deps);
  });
  return app;
}
```

امسح الملفات القديمة:
```bash
git rm apps/api/src/auth.ts apps/api/src/routes/devices.ts apps/api/test/devices.test.ts
```

- [ ] **Step 9: انقل اختبارات الاستقبال والاستيراد للدخول الحقيقي**

في `apps/api/test/ingest.test.ts`:
- بدّل سطر الـ import من `'./helpers'` بـ:
```ts
import { loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';
```
- بدّل المتغيرات و`beforeAll` بـ:
```ts
let env: TestEnv;
let seeded: SeededCompany;
let token: string;
let device: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  await env.db.insert(periods).values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
  ]);
  device = await loginAs(env.app, seeded, 'treasurer');
  token = device.token;
});
```
- بدّل `upload` بـ:
```ts
async function upload(ops: unknown[], as: Pick<TestSession, 'token' | 'deviceId'> = device) {
  return env.app.inject({
    method: 'POST',
    url: '/api/sync/upload',
    headers: { authorization: `Bearer ${as.token}` },
    payload: { deviceId: as.deviceId, ops },
  });
}
```
- في `quarantines rows that claim to come from another device and does not store them` بدّل `const other = await registerTestDevice(env.app, token, 'mobile');` بـ `const other = await loginAs(env.app, seeded, 'treasurer');`.
- في `keeps a second device of the same company from overwriting a draft` بدّل سطري `other` و`response` بـ:
```ts
    const other = await loginAs(env.app, seeded, 'treasurer');
    const response = await upload([{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ device_id: other.deviceId, amount: '1.00' }) }], other);
```
- في `keeps a device of another company from overwriting a row` بدّل من `const otherCompany = newId();` لحد آخر `env.app.inject(...)` بـ:
```ts
    const otherSeed = await seedTestCompany(env.db, newId());
    const other = await loginAs(env.app, otherSeed, 'treasurer');
    const response = await upload(
      [{ op: 'PUT', table: 'payment_vouchers', id, data: voucherData({ company_id: otherSeed.companyId, device_id: other.deviceId, amount: '1.00' }) }],
      other,
    );
```
- في `rejects uploads from unknown devices with 403` بدّل السطر بـ:
```ts
    expect((await upload([], { token, deviceId: newId() })).statusCode).toBe(403);
```

في `apps/api/test/sync-import.test.ts`:
- بدّل الـ import من `'./helpers'` بـ:
```ts
import { loginAs, seedTestCompany, startTestEnv, testConfig, type SeededCompany, type TestEnv, type TestSession } from './helpers';
```
- بدّل المتغيرات و`beforeAll` بـ:
```ts
let env: TestEnv;
let seeded: SeededCompany;
let engineerToken: string;
let accountantToken: string;
let device: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  device = await loginAs(env.app, seeded, 'engineer');
  engineerToken = device.token;
  accountantToken = (await loginAs(env.app, seeded, 'accountant', 'desktop')).token;
});
```
- في `refuses a file whose header names another device, even with a valid key` بدّل `const other = await registerTestDevice(env.app, engineerToken, 'mobile');` بـ `const other = await loginAs(env.app, seeded, 'engineer');`.

- [ ] **Step 10: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm --filter @engaz/api test && pnpm typecheck`
Expected: db `Tests 10 passed`. api: `auth.test.ts` 21 passed، وباقي الملفات PASS. الـ typecheck نضيف (التطبيق وconverge لسه بيعدّوا typecheck لأن `packages/data` ماتغيرش).

- [ ] **Step 11: طبّق على dev وCommit**

Run: `pnpm --filter @engaz/db db:migrate`
Expected: `migrations applied`.

```bash
git add packages/db apps/api pnpm-lock.yaml
git commit -m "feat(api): password login, rotating device-bound refresh, logout, lockout and rate limit"
git push
```

---
### Task 9: Sync Streams حسب الدور + اختبار PowerSync حقيقي

**Files:**
- Modify: `infra/dev/powersync/sync-config.yaml`
- Modify: `apps/api/package.json`
- Create: `apps/api/test/powersync-stack.ts`، `apps/api/test/streams.test.ts`

**Interfaces:**
- Consumes: الجداول والـ publication (Task 4)، `issueAccessToken` (Task 7)، `AppSchema` من `@engaz/db/client-schema`، `syncScopeFor`، `ROLES` (Task 2).
- Produces:
  - Sync Streams: `company`، `self`، `full_company`، `treasury`، `stores`، `own_warehouses`، `site`، `own_cash_boxes` (القرار A8).
  - `startSyncStack(): Promise<SyncStack>` و`POWERSYNC_IMAGE` في `apps/api/test/powersync-stack.ts`، يقدر أي اختبار تاني يستخدمهم.

- [ ] **Step 1: ضيف تبعيات الاختبار**

Run: `pnpm --filter @engaz/api add -D testcontainers@^12.2.2 @powersync/node@^1.3.1 @powersync/common@^2.5.0 better-sqlite3@^13.2.0`
Expected: الأربعة في `devDependencies` بتاعة `apps/api`. `better-sqlite3` ليه `allowBuilds: true` من M0، فمفيش سطر جديد.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`apps/api/test/powersync-stack.ts`:
```ts
import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Network, Wait, type StartedNetwork, type StartedTestContainer } from 'testcontainers';
import type pg from 'pg';
import { createDb, migrateDb, type Db } from '@engaz/db';
import { testConfig } from './helpers';

/** The exact image M0 proved (report, "الإصدارات اللي اشتغلت"). */
export const POWERSYNC_IMAGE = 'journeyapps/powersync-service@sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635';

const CONFIG_DIR = new URL('../../../infra/dev/powersync/', import.meta.url);

export interface SyncStack {
  db: Db;
  pool: pg.Pool;
  powersyncUrl: string;
  stop: () => Promise<void>;
}

/** Postgres with logical replication + the real PowerSync service running the repo's service.yaml and sync-config.yaml. */
export async function startSyncStack(): Promise<SyncStack> {
  const network: StartedNetwork = await new Network().start();
  const postgres: StartedPostgreSqlContainer = await new PostgreSqlContainer('postgres:18')
    .withCommand(['postgres', '-c', 'wal_level=logical'])
    .withNetwork(network)
    .withNetworkAliases('pg')
    .withUsername('engaz')
    .withPassword('engaz')
    .withDatabase('engaz')
    .start();
  const { db, pool } = createDb(postgres.getConnectionUri());
  await migrateDb(db);
  await pool.query('CREATE DATABASE powersync_storage');
  const logs: string[] = [];
  let powersync: StartedTestContainer;
  try {
    powersync = await new GenericContainer(POWERSYNC_IMAGE)
      .withNetwork(network)
      .withCommand(['start', '-r', 'unified'])
      .withEnvironment({
        POWERSYNC_CONFIG_PATH: '/config/service.yaml',
        PS_DATA_SOURCE_URI: 'postgres://engaz:engaz@pg:5432/engaz',
        PS_STORAGE_SOURCE_URI: 'postgres://engaz:engaz@pg:5432/powersync_storage',
        PS_PORT: '8080',
        PS_JWT_SECRET_B64URL: testConfig.jwtSecretB64Url,
      })
      .withCopyContentToContainer([
        { content: readFileSync(new URL('service.yaml', CONFIG_DIR), 'utf8'), target: '/config/service.yaml' },
        { content: readFileSync(new URL('sync-config.yaml', CONFIG_DIR), 'utf8'), target: '/config/sync-config.yaml' },
      ])
      .withExposedPorts(8080)
      .withLogConsumer((stream) => stream.on('data', (line) => logs.push(String(line))))
      .withWaitStrategy(Wait.forHttp('/probes/liveness', 8080).forStatusCode(200))
      .withStartupTimeout(120_000)
      .start();
  } catch (error) {
    await pool.end();
    await postgres.stop();
    await network.stop();
    // A sync-config.yaml the service cannot compile shows up here, in the service's own words.
    throw new Error(`PowerSync did not start. Last log lines:\n${logs.slice(-40).join('')}`, { cause: error });
  }
  return {
    db,
    pool,
    powersyncUrl: `http://${powersync.getHost()}:${powersync.getMappedPort(8080)}`,
    stop: async () => {
      await powersync.stop();
      await pool.end();
      await postgres.stop();
      await network.stop();
    },
  };
}
```

`apps/api/test/streams.test.ts`:
```ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  auditLog,
  cashBoxes,
  companies,
  devices,
  journalEntries,
  journalLines,
  paymentVouchers,
  periods,
  projects,
  userProjects,
  users,
  warehouses,
} from '@engaz/db';
import { AppSchema } from '@engaz/db/client-schema';
import { journalEntryId, journalLineId, newId, ROLES, syncScopeFor, type Role } from '@engaz/domain';
import { issueAccessToken } from '../src/auth/tokens';
import { testConfig } from './helpers';
import { startSyncStack, type SyncStack } from './powersync-stack';

const A = newId();
const B = newId();
const userIds = Object.fromEntries(ROLES.map((role) => [role, newId()])) as Record<Role, string>;
const deviceIds = Object.fromEntries(ROLES.map((role) => [role, newId()])) as Record<Role, string>;
const p1 = newId();
const p2 = newId();
const pB = newId();
const mainBox = newId();
const custodyBox = newId();
const bankBox = newId();
const v1 = newId();
const v2 = newId();
const v3 = newId();
const vB = newId();

let stack: SyncStack;
const clients = new Map<Role, PowerSyncDatabase>();
const dirs: string[] = [];

/** A8: what every role's device must hold after its first sync, and nothing more. */
const EVERYTHING = { companies: 1, users: 6, user_projects: 1, periods: 1, projects: 2, cash_boxes: 3, warehouses: 2, payment_vouchers: 3, journal_entries: 1, journal_lines: 2, audit_log: 1 };
const EXPECTED: Record<Role, Record<string, number>> = {
  owner: EVERYTHING,
  accountant: EVERYTHING,
  auditor: EVERYTHING,
  treasurer: { companies: 1, users: 1, user_projects: 0, periods: 1, projects: 2, cash_boxes: 3, warehouses: 0, payment_vouchers: 3, journal_entries: 0, journal_lines: 0, audit_log: 0 },
  storekeeper: { companies: 1, users: 1, user_projects: 0, periods: 1, projects: 2, cash_boxes: 0, warehouses: 1, payment_vouchers: 0, journal_entries: 0, journal_lines: 0, audit_log: 0 },
  engineer: { companies: 1, users: 1, user_projects: 1, periods: 1, projects: 1, cash_boxes: 1, warehouses: 0, payment_vouchers: 1, journal_entries: 0, journal_lines: 0, audit_log: 0 },
};

function voucher(id: string, companyId: string, deviceId: string, projectId: string | null) {
  return { id, companyId, deviceId, status: 'draft', docDate: '2026-11-20', amount: '10.00', cashAccount: '1101', expenseAccount: '5201', projectId };
}

async function seed(): Promise<void> {
  const db = stack.db;
  await db.insert(companies).values([
    { id: A, name: 'A' },
    { id: B, name: 'B' },
  ]);
  await db.insert(users).values([
    ...ROLES.map((role) => ({ id: userIds[role], companyId: A, email: `${role}-${A}@engaz.test`, displayName: role, role, syncScope: syncScopeFor(role) })),
    { id: newId(), companyId: B, email: `owner-${B}@engaz.test`, displayName: 'b', role: 'owner', syncScope: 'full' },
  ]);
  await db.insert(devices).values(
    ROLES.map((role, index) => ({ id: deviceIds[role], companyId: A, userId: userIds[role], kind: 'mobile', code: `M${String(index + 1).padStart(2, '0')}` })),
  );
  await db.insert(projects).values([
    { id: p1, companyId: A, code: 'P1', name: 'p1' },
    { id: p2, companyId: A, code: 'P2', name: 'p2' },
    { id: pB, companyId: B, code: 'P1', name: 'b1' },
  ]);
  await db.insert(userProjects).values({ id: newId(), companyId: A, userId: userIds.engineer, projectId: p1 });
  await db.insert(periods).values([
    { id: newId(), companyId: A, year: 2026, month: 11, status: 'open' },
    { id: newId(), companyId: B, year: 2026, month: 11, status: 'open' },
  ]);
  await db.insert(cashBoxes).values([
    { id: mainBox, companyId: A, name: 'main', kind: 'cash', accountCode: '1101', ownerDeviceId: deviceIds.treasurer, ownerUserId: userIds.treasurer },
    { id: custodyBox, companyId: A, name: 'custody', kind: 'custody', accountCode: '1301', projectId: p1, ownerDeviceId: deviceIds.engineer, ownerUserId: userIds.engineer },
    { id: bankBox, companyId: A, name: 'bank', kind: 'bank', accountCode: '1201', ownerDeviceId: deviceIds.accountant, ownerUserId: userIds.accountant },
  ]);
  await db.insert(warehouses).values([
    { id: newId(), companyId: A, name: 'w1', ownerDeviceId: deviceIds.storekeeper, ownerUserId: userIds.storekeeper },
    { id: newId(), companyId: A, name: 'w2' },
  ]);
  await db.insert(paymentVouchers).values([
    voucher(v1, A, deviceIds.treasurer, p1),
    voucher(v2, A, deviceIds.treasurer, p2),
    voucher(v3, A, deviceIds.treasurer, null),
    voucher(vB, B, newId(), pB),
  ]);
  const entryId = journalEntryId(v1, 1);
  await db.insert(journalEntries).values({ id: entryId, companyId: A, documentId: v1, postingVersion: 1, entryDate: '2026-11-20' });
  await db.insert(journalLines).values([
    { id: journalLineId(entryId, 1), companyId: A, entryId, lineNo: 1, account: '5201', projectId: p1, debit: '10.00', credit: '0.00' },
    { id: journalLineId(entryId, 2), companyId: A, entryId, lineNo: 2, account: '1101', projectId: null, debit: '0.00', credit: '10.00' },
  ]);
  await db.insert(auditLog).values({ id: newId(), companyId: A, userId: userIds.treasurer, deviceId: deviceIds.treasurer, action: 'pv.create', tableName: 'payment_vouchers', rowId: v1 });
}

async function syncedClient(role: Role): Promise<PowerSyncDatabase> {
  const dir = mkdtempSync(join(tmpdir(), `engaz-streams-${role}-`));
  dirs.push(dir);
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${role}.db`, dbLocation: dir } });
  await db.init();
  const { token } = await issueAccessToken(testConfig, {
    sub: userIds[role],
    company_id: A,
    device_id: deviceIds[role],
    role,
    project_ids: role === 'engineer' ? [p1] : [],
  });
  await db.connect(
    { fetchCredentials: async () => ({ endpoint: stack.powersyncUrl, token }), uploadData: async () => undefined },
    { connectionMethod: SyncStreamConnectionMethod.HTTP },
  );
  await db.waitForFirstSync();
  clients.set(role, db);
  return db;
}

async function count(db: PowerSyncDatabase, table: string): Promise<number> {
  return (await db.get<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)).n;
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 60_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('timed out waiting for the sync scope to change');
}

beforeAll(async () => {
  stack = await startSyncStack();
  await seed();
}, 240_000);

afterAll(async () => {
  for (const db of clients.values()) {
    await db.disconnect().catch(() => undefined);
    await db.close().catch(() => undefined);
  }
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  await stack?.stop();
});

describe('Sync Streams per role (spec 5.9, A8)', () => {
  it.each(ROLES)(
    'a %s device receives exactly its scoped rows and nothing from another company',
    async (role) => {
      const db = await syncedClient(role);
      for (const [table, expected] of Object.entries(EXPECTED[role])) {
        expect(await count(db, table), `${role}.${table}`).toBe(expected);
      }
      expect((await db.get<{ n: number }>('SELECT count(*) AS n FROM payment_vouchers WHERE company_id = ?', [B])).n).toBe(0);
    },
    120_000,
  );

  it('gives the engineer only the voucher of their project', async () => {
    const rows = await clients.get('engineer')!.getAll<{ id: string }>('SELECT id FROM payment_vouchers');
    expect(rows.map((row) => row.id)).toEqual([v1]);
  });
});

describe('scope changes reach devices without a new token', () => {
  it('removes company data from a user who gets disabled', async () => {
    const db = clients.get('accountant')!;
    await stack.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, userIds.accountant));
    await waitFor(async () => (await count(db, 'payment_vouchers')) === 0);
    expect(await count(db, 'journal_lines')).toBe(0);
  }, 120_000);

  it('adds a project to an engineer and its vouchers follow', async () => {
    const db = clients.get('engineer')!;
    await stack.db.insert(userProjects).values({ id: newId(), companyId: A, userId: userIds.engineer, projectId: p2 });
    await waitFor(async () => (await count(db, 'payment_vouchers')) === 2);
    expect(await count(db, 'projects')).toBe(2);
  }, 120_000);
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- streams`
Expected: FAIL. الـ config الحالي بتاع M0 بيدّي كل جهاز كل بيانات الشركة، فمثلاً `treasurer.journal_entries` بيطلع `expected 1 to be 0`، و`users` جدول مش في أي stream فبيطلع `expected 0 to be 6`.

- [ ] **Step 4: اكتب `infra/dev/powersync/sync-config.yaml`**

```yaml
config:
  edition: 3

# Spec 5.9 per role (decision A8). Role gates use users.sync_scope, which the API keeps equal to syncScopeFor(role)
# (and a CHECK enforces it). Subqueries read server tables, so a role, project or disable change reaches devices
# without waiting for a new token. Writes are never trusted from here: ingest re-checks every permission.
streams:
  # Every role: its company and the periods.
  company:
    auto_subscribe: true
    queries:
      - SELECT * FROM companies WHERE id = auth.parameter('company_id')
      - SELECT * FROM periods WHERE company_id = auth.parameter('company_id')

  # Every role: its own user row and project links.
  self:
    auto_subscribe: true
    queries:
      - SELECT * FROM users WHERE id = auth.user_id()
      - SELECT * FROM user_projects WHERE user_id = auth.user_id()

  # owner, accountant, auditor: all company data. The auditor only reads; ingest refuses its writes.
  full_company:
    auto_subscribe: true
    queries:
      - SELECT * FROM users WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM user_projects WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM projects WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM cash_boxes WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM warehouses WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM payment_vouchers WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM journal_entries WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM journal_lines WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)
      - SELECT * FROM audit_log WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'full' AND disabled_at IS NULL)

  # treasurer: cash boxes, banks and custody, payment vouchers, and the project list to tag them. No ledger.
  treasury:
    auto_subscribe: true
    queries:
      - SELECT * FROM projects WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'treasury' AND disabled_at IS NULL)
      - SELECT * FROM cash_boxes WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'treasury' AND disabled_at IS NULL)
      - SELECT * FROM payment_vouchers WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'treasury' AND disabled_at IS NULL)

  # storekeeper: the project list (items, permits and suppliers arrive with M4).
  stores:
    auto_subscribe: true
    queries:
      - SELECT * FROM projects WHERE company_id IN (SELECT company_id FROM users WHERE id = auth.user_id() AND sync_scope = 'stores' AND disabled_at IS NULL)

  # The warehouses whose owner device belongs to this user.
  own_warehouses:
    auto_subscribe: true
    queries:
      - SELECT * FROM warehouses WHERE owner_user_id = auth.user_id()

  # engineer: their projects and those projects' vouchers (A9).
  site:
    auto_subscribe: true
    queries:
      - SELECT * FROM projects WHERE id IN (SELECT project_id FROM user_projects WHERE user_id = auth.user_id())
      - SELECT * FROM payment_vouchers WHERE project_id IN (SELECT project_id FROM user_projects WHERE user_id = auth.user_id())

  # The cash boxes and custody whose owner device belongs to this user.
  own_cash_boxes:
    auto_subscribe: true
    queries:
      - SELECT * FROM cash_boxes WHERE owner_user_id = auth.user_id()
```

- [ ] **Step 5: شغّل الاختبار**

Run: `pnpm --filter @engaz/api test -- streams`
Expected: `streams.test.ts` 9 passed (6 أدوار + المهندس + تغييرين في النطاق). لو PowerSync مارضيش يقوم، رسالة الخطأ فيها آخر 40 سطر من اللوج وفيهم السطر اللي الـ compiler اعترض عليه.

- [ ] **Step 6: طبّق على dev**

Run:
```bash
docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env restart powersync
docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env logs --tail 60 powersync
```
Expected: الـ service بيقوم healthy، ومفيش سطر فيه `Error` أو `Failed to parse` بخصوص `sync-config.yaml`.

- [ ] **Step 7: Commit**

```bash
git add infra/dev/powersync/sync-config.yaml apps/api pnpm-lock.yaml
git commit -m "feat(sync): Sync Streams per role, proven against the real PowerSync service"
git push
```

---

### Task 10: إدارة المستخدمين والأصول والأجهزة في الـ API

**Files:**
- Create: `apps/api/src/routes/admin-users.ts`، `apps/api/src/routes/admin-assets.ts`، `apps/api/src/routes/admin-devices.ts`
- Modify: `apps/api/src/app.ts`
- Create: `apps/api/test/admin.test.ts`

**Interfaces:**
- Consumes: `requireAuth`، `requirePermission` (Task 8)، `withTenant` (Task 4)، `loadDevice`، `loadUserProfile`، `writeAudit` (Task 8)، `hashPassword` (Task 7)، `canOwnAsset`، `syncScopeFor`، `DEFAULT_APPROVAL_LIMIT` (Task 2)، `sqlState` (Task 5).
- Produces (كلهم owner بس):
  - `POST /api/admin/users` → `201 { id }`، و`409 identifier_taken`، و`400 project_scope_engineer_only` أو `unknown_project`.
  - `PATCH /api/admin/users/:id` (`role`، `approvalLimit`، `projectIds`، `disabled`) → `{ id, role, approvalLimit, disabled }`، و`409 last_owner`.
  - `POST /api/admin/projects` → `201 { id }`، و`409 code_taken`.
  - `POST /api/admin/cash-boxes` (`name`، `kind`، `accountCode`، `projectId?`) و`POST /api/admin/warehouses` (`name`، `projectId?`) → `201 { id }`.
  - `PUT /api/admin/cash-boxes/:id/owner` و`PUT /api/admin/warehouses/:id/owner` (`deviceId`) → `{ id, ownerDeviceId, ownerUserId }`، و`409 owner_role_not_allowed` أو `device_revoked`.
  - `GET /api/admin/devices` → `{ devices: AdminDevice[] }`، و`POST /api/admin/devices/:id/revoke` (`wipe`) → `{ revoked: true, wipe }`.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/admin.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { auditLog, cashBoxes, devices, userProjects, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let owner: TestSession;
let accountant: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  owner = await loginAs(env.app, seeded, 'owner', 'desktop');
  accountant = await loginAs(env.app, seeded, 'accountant', 'desktop');
});

afterAll(async () => {
  await env.stop();
});

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
const call = (session: TestSession, method: Method, url: string, payload?: Record<string, unknown>) =>
  env.app.inject({ method, url, headers: { authorization: `Bearer ${session.token}` }, ...(payload === undefined ? {} : { payload }) });

describe('admin guard', () => {
  it('refuses every admin route to a non-owner', async () => {
    const routes: [Method, string, Record<string, unknown> | undefined][] = [
      ['POST', '/api/admin/users', {}],
      ['PATCH', `/api/admin/users/${seeded.users.auditor}`, {}],
      ['POST', '/api/admin/projects', {}],
      ['POST', '/api/admin/cash-boxes', {}],
      ['POST', '/api/admin/warehouses', {}],
      ['PUT', `/api/admin/cash-boxes/${newId()}/owner`, {}],
      ['PUT', `/api/admin/warehouses/${newId()}/owner`, {}],
      ['GET', '/api/admin/devices', undefined],
      ['POST', `/api/admin/devices/${newId()}/revoke`, {}],
    ];
    for (const [method, url, payload] of routes) {
      const response = await call(accountant, method, url, payload);
      expect(response.statusCode, `${method} ${url}`).toBe(403);
      expect(response.json()).toEqual({ error: 'forbidden' });
    }
  });
});

describe('users', () => {
  it('creates an engineer whose token carries the assigned projects', async () => {
    const email = `new-eng-${newId().slice(-6)}@engaz.test`;
    const created = await call(owner, 'POST', '/api/admin/users', { email, displayName: 'م. سامي', role: 'engineer', password: 'a-long-password', projectIds: [seeded.projects.p2] });
    expect(created.statusCode).toBe(201);
    const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: 'a-long-password', device: { kind: 'mobile' } } });
    expect((login.json() as { user: { projectIds: string[] } }).user.projectIds).toEqual([seeded.projects.p2]);
  });

  it('refuses a project scope for a non-engineer (A9) and an unknown project', async () => {
    const treasurer = await call(owner, 'POST', '/api/admin/users', { email: `t-${newId().slice(-6)}@engaz.test`, displayName: 't', role: 'treasurer', password: 'a-long-password', projectIds: [seeded.projects.p1] });
    expect(treasurer.json()).toEqual({ error: 'project_scope_engineer_only' });
    const unknown = await call(owner, 'POST', '/api/admin/users', { email: `e-${newId().slice(-6)}@engaz.test`, displayName: 'e', role: 'engineer', password: 'a-long-password', projectIds: [newId()] });
    expect(unknown.json()).toEqual({ error: 'unknown_project' });
  });

  it('answers 409 for an email that already exists, whatever its case', async () => {
    const response = await call(owner, 'POST', '/api/admin/users', { email: seeded.emails.auditor.toUpperCase(), displayName: 'x', role: 'auditor', password: 'a-long-password' });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: 'identifier_taken' });
  });

  it('never caps the owner and defaults the accountant to 100000.00 (A10)', async () => {
    const ownerId = ((await call(owner, 'POST', '/api/admin/users', { email: `o-${newId().slice(-6)}@engaz.test`, displayName: 'o', role: 'owner', password: 'a-long-password', approvalLimit: '5' })).json() as { id: string }).id;
    const accId = ((await call(owner, 'POST', '/api/admin/users', { phone: `+2010${String(Date.now()).slice(-8)}`, displayName: 'a', role: 'accountant', password: 'a-long-password' })).json() as { id: string }).id;
    const rows = await env.db.select({ id: users.id, approvalLimit: users.approvalLimit }).from(users).where(eq(users.companyId, seeded.companyId));
    expect(rows.find((row) => row.id === ownerId)?.approvalLimit).toBeNull();
    expect(rows.find((row) => row.id === accId)?.approvalLimit).toBe('100000.00');
  });

  it('clears the project scope when an engineer becomes a treasurer', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const response = await call(boss, 'PATCH', `/api/admin/users/${company.users.engineer}`, { role: 'treasurer' });
    expect(response.json()).toEqual({ id: company.users.engineer, role: 'treasurer', approvalLimit: '0.00', disabled: false });
    expect(await env.db.select().from(userProjects).where(eq(userProjects.userId, company.users.engineer))).toEqual([]);
    const [row] = await env.db.select().from(users).where(eq(users.id, company.users.engineer));
    expect(row?.syncScope).toBe('treasury');
  });

  it('disabling a user ends their sessions and blocks login', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    const keeper = await loginAs(env.app, company, 'storekeeper');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.storekeeper}`, { disabled: true })).statusCode).toBe(200);
    const refresh = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    expect(refresh.statusCode).toBe(401);
    await expect(loginAs(env.app, company, 'storekeeper')).rejects.toThrow('401');
  });

  it('keeps the last active owner', async () => {
    const company = await seedTestCompany(env.db, newId());
    const boss = await loginAs(env.app, company, 'owner', 'desktop');
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.owner}`, { role: 'accountant' })).json()).toEqual({ error: 'last_owner' });
    expect((await call(boss, 'PATCH', `/api/admin/users/${company.users.owner}`, { disabled: true })).json()).toEqual({ error: 'last_owner' });
  });
});

describe('assets and ownership (A12)', () => {
  it('creates a project and refuses a duplicate code', async () => {
    const code = `X-${newId().slice(-6)}`;
    expect((await call(owner, 'POST', '/api/admin/projects', { code, name: 'برج' })).statusCode).toBe(201);
    expect((await call(owner, 'POST', '/api/admin/projects', { code, name: 'برج 2' })).json()).toEqual({ error: 'code_taken' });
  });

  it('gives a bank only to an accountant or treasurer device', async () => {
    const bank = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'بنك مصر', kind: 'bank', accountCode: '1201-BM' })).json() as { id: string }).id;
    const engineer = await loginAs(env.app, seeded, 'engineer');
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${bank}/owner`, { deviceId: engineer.deviceId })).json()).toEqual({ error: 'owner_role_not_allowed' });
    const treasurer = await loginAs(env.app, seeded, 'treasurer', 'desktop');
    const ok = await call(owner, 'PUT', `/api/admin/cash-boxes/${bank}/owner`, { deviceId: treasurer.deviceId });
    expect(ok.json()).toEqual({ id: bank, ownerDeviceId: treasurer.deviceId, ownerUserId: treasurer.userId });
  });

  it('gives custody to an engineer device and a warehouse to a storekeeper device', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const custody = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'عهدة', kind: 'custody', accountCode: '1301-E', projectId: seeded.projects.p1 })).json() as { id: string }).id;
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${custody}/owner`, { deviceId: engineer.deviceId })).statusCode).toBe(200);
    const keeper = await loginAs(env.app, seeded, 'storekeeper');
    const store = ((await call(owner, 'POST', '/api/admin/warehouses', { name: 'مخزن الموقع' })).json() as { id: string }).id;
    expect((await call(owner, 'PUT', `/api/admin/warehouses/${store}/owner`, { deviceId: engineer.deviceId })).json()).toEqual({ error: 'owner_role_not_allowed' });
    expect((await call(owner, 'PUT', `/api/admin/warehouses/${store}/owner`, { deviceId: keeper.deviceId })).statusCode).toBe(200);
  });

  it('refuses a revoked device and a project of another company', async () => {
    const box = ((await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'خزنة', kind: 'cash', accountCode: '1101-X' })).json() as { id: string }).id;
    const retired = await loginAs(env.app, seeded, 'treasurer');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, retired.deviceId));
    expect((await call(owner, 'PUT', `/api/admin/cash-boxes/${box}/owner`, { deviceId: retired.deviceId })).json()).toEqual({ error: 'device_revoked' });
    const other = await seedTestCompany(env.db, newId());
    const foreign = await call(owner, 'POST', '/api/admin/cash-boxes', { name: 'x', kind: 'cash', accountCode: '1101-Y', projectId: other.projects.p1 });
    expect(foreign.json()).toEqual({ error: 'unknown_project' });
    expect(await env.db.select().from(cashBoxes).where(eq(cashBoxes.projectId, other.projects.p1))).toEqual([]);
  });
});

describe('devices (A6)', () => {
  it('lists devices and revokes one with wipe', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const list = (await call(owner, 'GET', '/api/admin/devices')).json() as { devices: { id: string; code: string; revokedAt: string | null; wipeRequested: boolean }[] };
    expect(list.devices.find((device) => device.id === engineer.deviceId)?.code).toBe(engineer.code);
    expect((await call(owner, 'POST', `/api/admin/devices/${engineer.deviceId}/revoke`, { wipe: true })).json()).toEqual({ revoked: true, wipe: true });
    const refresh = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: engineer.refreshToken, deviceId: engineer.deviceId } });
    expect(refresh.json()).toEqual({ error: 'device_revoked', wipe: true });
    const after = (await call(owner, 'GET', '/api/admin/devices')).json() as typeof list;
    expect(after.devices.find((device) => device.id === engineer.deviceId)).toMatchObject({ wipeRequested: true });
  });

  it('writes audit rows for admin actions', async () => {
    const rows = await env.db.select({ action: auditLog.action }).from(auditLog).where(and(eq(auditLog.companyId, seeded.companyId), eq(auditLog.deviceId, owner.deviceId)));
    const actions = new Set(rows.map((row) => row.action));
    for (const action of ['user.create', 'project.create', 'cash_box.create', 'cash_box.assign_owner', 'warehouse.assign_owner', 'device.revoke']) {
      expect(actions, action).toContain(action);
    }
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- admin`
Expected: FAIL. المسارات مش موجودة فبترجّع 404 بدل 403.

- [ ] **Step 3: اكتب `apps/api/src/routes/admin-users.ts`**

```ts
import { and, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { projects, refreshSessions, userCredentials, userProjects, users, withTenant, type Db, type Tx } from '@engaz/db';
import { DEFAULT_APPROVAL_LIMIT, newId, ROLES, syncScopeFor, toMoney, type Role } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAuth, requirePermission } from '../auth/guard';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../auth/passwords';
import type { ApiConfig } from '../config';
import { HttpError } from '../errors';
import { sqlState } from '../ingest/db-errors';

const moneyText = z.string().regex(/^\d{1,16}(\.\d{1,2})?$/);

const createBody = z
  .object({
    email: z.email().max(254).optional(),
    phone: z.string().regex(/^\+?[0-9]{8,15}$/).optional(),
    displayName: z.string().min(1).max(120),
    role: z.enum(ROLES),
    password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
    approvalLimit: moneyText.nullable().optional(),
    projectIds: z.array(z.uuid()).max(200).default([]),
  })
  .refine((body) => body.email !== undefined || body.phone !== undefined, 'email or phone is required');

const updateBody = z.object({
  role: z.enum(ROLES).optional(),
  approvalLimit: moneyText.nullable().optional(),
  projectIds: z.array(z.uuid()).max(200).optional(),
  disabled: z.boolean().optional(),
});

const idParams = z.object({ id: z.uuid() });

/** A10: the owner has no limit and cannot get one; the auditor never approves; others default per role. */
function approvalLimitFor(role: Role, requested: string | null | undefined): string | null {
  if (role === 'owner') return null;
  if (role === 'auditor') return '0.00';
  if (requested === undefined || requested === null) return DEFAULT_APPROVAL_LIMIT[role];
  return toMoney(requested);
}

/** A9: project scope is for engineers only, and every project must belong to this company (RLS hides the rest). */
async function assertProjectScope(tx: Tx, role: Role, projectIds: readonly string[]): Promise<void> {
  if (projectIds.length === 0) return;
  if (role !== 'engineer') throw new HttpError(400, 'project_scope_engineer_only');
  const unique = [...new Set(projectIds)];
  const found = await tx.select({ id: projects.id }).from(projects).where(inArray(projects.id, unique));
  if (found.length !== unique.length) throw new HttpError(400, 'unknown_project');
}

async function replaceProjects(tx: Tx, companyId: string, userId: string, projectIds: readonly string[]): Promise<void> {
  await tx.delete(userProjects).where(eq(userProjects.userId, userId));
  const unique = [...new Set(projectIds)];
  if (unique.length > 0) await tx.insert(userProjects).values(unique.map((projectId) => ({ id: newId(), companyId, userId, projectId })));
}

async function otherActiveOwners(tx: Tx, userId: string): Promise<number> {
  const rows = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, 'owner'), isNull(users.disabledAt), ne(users.id, userId)));
  return rows[0]?.n ?? 0;
}

export function adminUserRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/admin/users', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    requirePermission(claims, 'users.manage');
    const body = createBody.parse(request.body);
    const passwordHash = await hashPassword(body.password);
    try {
      const id = await withTenant(deps.db, claims.company_id, async (tx) => {
        await assertProjectScope(tx, body.role, body.projectIds);
        const userId = newId();
        const approvalLimit = approvalLimitFor(body.role, body.approvalLimit);
        await tx.insert(users).values({
          id: userId,
          companyId: claims.company_id,
          email: body.email?.toLowerCase() ?? null,
          phone: body.phone ?? null,
          displayName: body.displayName,
          role: body.role,
          syncScope: syncScopeFor(body.role),
          approvalLimit,
        });
        await tx.insert(userCredentials).values({ userId, companyId: claims.company_id, passwordHash });
        await replaceProjects(tx, claims.company_id, userId, body.projectIds);
        await writeAudit(tx, {
          companyId: claims.company_id,
          userId: claims.sub,
          deviceId: claims.device_id,
          action: 'user.create',
          tableName: 'users',
          rowId: userId,
          after: { role: body.role, email: body.email ?? null, phone: body.phone ?? null, approvalLimit, projectIds: body.projectIds },
        });
        return userId;
      });
      return reply.code(201).send({ id });
    } catch (error) {
      if (sqlState(error) === '23505') throw new HttpError(409, 'identifier_taken');
      throw error;
    }
  });

  app.patch('/api/admin/users/:id', async (request) => {
    const claims = await requireAuth(request, deps.cfg);
    requirePermission(claims, 'users.manage');
    const { id } = idParams.parse(request.params);
    const body = updateBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const [target] = await tx.select().from(users).where(eq(users.id, id)).limit(1);
      if (!target) throw new HttpError(404, 'user_not_found');
      const role = body.role ?? (target.role as Role);
      const disabling = body.disabled === true && target.disabledAt === null;
      if (target.role === 'owner' && (role !== 'owner' || disabling) && (await otherActiveOwners(tx, id)) === 0) {
        throw new HttpError(409, 'last_owner');
      }
      if (role !== 'engineer') {
        await replaceProjects(tx, claims.company_id, id, []);
      } else if (body.projectIds) {
        await assertProjectScope(tx, role, body.projectIds);
        await replaceProjects(tx, claims.company_id, id, body.projectIds);
      }
      const roleChanged = role !== target.role;
      const approvalLimit =
        body.approvalLimit !== undefined ? approvalLimitFor(role, body.approvalLimit) : roleChanged ? approvalLimitFor(role, undefined) : target.approvalLimit;
      const disabledAt = body.disabled === undefined ? target.disabledAt : body.disabled ? (target.disabledAt ?? new Date()) : null;
      await tx.update(users).set({ role, syncScope: syncScopeFor(role), approvalLimit, disabledAt }).where(eq(users.id, id));
      if (disabling) {
        await tx.update(refreshSessions).set({ revokedAt: new Date() }).where(and(eq(refreshSessions.userId, id), isNull(refreshSessions.revokedAt)));
      }
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'user.update',
        tableName: 'users',
        rowId: id,
        before: { role: target.role, approvalLimit: target.approvalLimit, disabled: target.disabledAt !== null },
        after: { role, approvalLimit, disabled: disabledAt !== null, projectIds: body.projectIds ?? null },
      });
      return { id, role, approvalLimit, disabled: disabledAt !== null };
    });
  });
}
```

- [ ] **Step 4: اكتب `apps/api/src/routes/admin-assets.ts`**

```ts
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { cashBoxes, projects, warehouses, withTenant, type Db, type Tx } from '@engaz/db';
import { canOwnAsset, newId, type CashBoxKind } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAuth, requirePermission } from '../auth/guard';
import type { AccessClaims } from '../auth/tokens';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';
import { sqlState } from '../ingest/db-errors';
import { loadUserProfile } from '../principal';

const idParams = z.object({ id: z.uuid() });
const projectBody = z.object({ code: z.string().trim().min(1).max(32), name: z.string().trim().min(1).max(200) });
const cashBoxBody = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(['cash', 'bank', 'custody']),
  accountCode: z.string().trim().min(1).max(64),
  projectId: z.uuid().nullable().optional(),
});
const warehouseBody = z.object({ name: z.string().trim().min(1).max(120), projectId: z.uuid().nullable().optional() });
const ownerBody = z.object({ deviceId: z.uuid() });

/** Foreign keys ignore RLS, so a project id from another company must be refused here. */
async function assertProject(tx: Tx, projectId: string | null | undefined): Promise<void> {
  if (!projectId) return;
  const [row] = await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!row) throw new HttpError(400, 'unknown_project');
}

/** A12 + spec 5.4: one device owns a box or warehouse; its user's role must be allowed to hold that kind. */
async function resolveOwner(tx: Tx, deviceId: string, kind: CashBoxKind | 'warehouse'): Promise<{ deviceId: string; userId: string }> {
  const device = await loadDevice(tx, deviceId);
  if (!device) throw new HttpError(404, 'device_not_found');
  if (device.revokedAt) throw new HttpError(409, 'device_revoked');
  const profile = await loadUserProfile(tx, device.userId);
  if (!profile || profile.disabled || !canOwnAsset(profile.role, kind)) throw new HttpError(409, 'owner_role_not_allowed');
  return { deviceId: device.id, userId: device.userId };
}

export function adminAssetRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  async function guard(request: FastifyRequest): Promise<AccessClaims> {
    const claims = await requireAuth(request, deps.cfg);
    requirePermission(claims, 'assets.manage');
    return claims;
  }
  const audit = (tx: Tx, claims: AccessClaims, action: string, tableName: string, rowId: string, before: Record<string, unknown> | null, after: Record<string, unknown>) =>
    writeAudit(tx, { companyId: claims.company_id, userId: claims.sub, deviceId: claims.device_id, action, tableName, rowId, before, after });

  app.post('/api/admin/projects', async (request, reply) => {
    const claims = await guard(request);
    const body = projectBody.parse(request.body);
    try {
      const id = await withTenant(deps.db, claims.company_id, async (tx) => {
        const projectId = newId();
        await tx.insert(projects).values({ id: projectId, companyId: claims.company_id, code: body.code, name: body.name });
        await audit(tx, claims, 'project.create', 'projects', projectId, null, body);
        return projectId;
      });
      return reply.code(201).send({ id });
    } catch (error) {
      if (sqlState(error) === '23505') throw new HttpError(409, 'code_taken');
      throw error;
    }
  });

  app.post('/api/admin/cash-boxes', async (request, reply) => {
    const claims = await guard(request);
    const body = cashBoxBody.parse(request.body);
    const id = await withTenant(deps.db, claims.company_id, async (tx) => {
      await assertProject(tx, body.projectId);
      const boxId = newId();
      await tx.insert(cashBoxes).values({ id: boxId, companyId: claims.company_id, name: body.name, kind: body.kind, accountCode: body.accountCode, projectId: body.projectId ?? null });
      await audit(tx, claims, 'cash_box.create', 'cash_boxes', boxId, null, body);
      return boxId;
    });
    return reply.code(201).send({ id });
  });

  app.post('/api/admin/warehouses', async (request, reply) => {
    const claims = await guard(request);
    const body = warehouseBody.parse(request.body);
    const id = await withTenant(deps.db, claims.company_id, async (tx) => {
      await assertProject(tx, body.projectId);
      const warehouseId = newId();
      await tx.insert(warehouses).values({ id: warehouseId, companyId: claims.company_id, name: body.name, projectId: body.projectId ?? null });
      await audit(tx, claims, 'warehouse.create', 'warehouses', warehouseId, null, body);
      return warehouseId;
    });
    return reply.code(201).send({ id });
  });

  app.put('/api/admin/cash-boxes/:id/owner', async (request) => {
    const claims = await guard(request);
    const { id } = idParams.parse(request.params);
    const { deviceId } = ownerBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const [box] = await tx.select().from(cashBoxes).where(eq(cashBoxes.id, id)).limit(1);
      if (!box) throw new HttpError(404, 'cash_box_not_found');
      const owner = await resolveOwner(tx, deviceId, box.kind as CashBoxKind);
      await tx.update(cashBoxes).set({ ownerDeviceId: owner.deviceId, ownerUserId: owner.userId }).where(eq(cashBoxes.id, id));
      await audit(tx, claims, 'cash_box.assign_owner', 'cash_boxes', id, { ownerDeviceId: box.ownerDeviceId }, { ownerDeviceId: owner.deviceId });
      return { id, ownerDeviceId: owner.deviceId, ownerUserId: owner.userId };
    });
  });

  app.put('/api/admin/warehouses/:id/owner', async (request) => {
    const claims = await guard(request);
    const { id } = idParams.parse(request.params);
    const { deviceId } = ownerBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, id)).limit(1);
      if (!warehouse) throw new HttpError(404, 'warehouse_not_found');
      const owner = await resolveOwner(tx, deviceId, 'warehouse');
      await tx.update(warehouses).set({ ownerDeviceId: owner.deviceId, ownerUserId: owner.userId }).where(eq(warehouses.id, id));
      await audit(tx, claims, 'warehouse.assign_owner', 'warehouses', id, { ownerDeviceId: warehouse.ownerDeviceId }, { ownerDeviceId: owner.deviceId });
      return { id, ownerDeviceId: owner.deviceId, ownerUserId: owner.userId };
    });
  });
}
```

- [ ] **Step 5: اكتب `apps/api/src/routes/admin-devices.ts` وسجّل المسارات**

```ts
import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { devices, refreshSessions, users, withTenant, type Db } from '@engaz/db';
import { writeAudit } from '../audit';
import { requireAuth, requirePermission } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';

const idParams = z.object({ id: z.uuid() });
const revokeBody = z.object({ wipe: z.boolean() });

export interface AdminDevice {
  id: string;
  code: string;
  kind: string;
  userId: string;
  displayName: string;
  revokedAt: string | null;
  revokedReason: string | null;
  wipeRequested: boolean;
  lastSeenAt: string | null;
}

export function adminDeviceRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.get('/api/admin/devices', async (request) => {
    const claims = await requireAuth(request, deps.cfg);
    requirePermission(claims, 'devices.manage');
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const rows = await tx
        .select({
          id: devices.id,
          code: devices.code,
          kind: devices.kind,
          userId: devices.userId,
          displayName: users.displayName,
          revokedAt: devices.revokedAt,
          revokedReason: devices.revokedReason,
          wipeRequestedAt: devices.wipeRequestedAt,
          lastSeenAt: devices.lastSeenAt,
        })
        .from(devices)
        .innerJoin(users, eq(users.id, devices.userId))
        .orderBy(devices.code);
      const list: AdminDevice[] = rows.map((row) => ({
        id: row.id,
        code: row.code,
        kind: row.kind,
        userId: row.userId,
        displayName: row.displayName,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        revokedReason: row.revokedReason,
        wipeRequested: row.wipeRequestedAt !== null,
        lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      }));
      return { devices: list };
    });
  });

  /** A6: revoke stops refresh, upload and import at once; PowerSync stops when the current token expires (<= 15 min). */
  app.post('/api/admin/devices/:id/revoke', async (request) => {
    const claims = await requireAuth(request, deps.cfg);
    requirePermission(claims, 'devices.manage');
    const { id } = idParams.parse(request.params);
    const { wipe } = revokeBody.parse(request.body);
    return withTenant(deps.db, claims.company_id, async (tx) => {
      const device = await loadDevice(tx, id);
      if (!device) throw new HttpError(404, 'device_not_found');
      const now = new Date();
      await tx
        .update(devices)
        .set({ revokedAt: device.revokedAt ?? now, revokedReason: 'admin', ...(wipe ? { wipeRequestedAt: now } : {}) })
        .where(eq(devices.id, id));
      await tx.update(refreshSessions).set({ revokedAt: now }).where(and(eq(refreshSessions.deviceId, id), isNull(refreshSessions.revokedAt)));
      const wiping = wipe || device.wipeRequested;
      await writeAudit(tx, {
        companyId: claims.company_id,
        userId: claims.sub,
        deviceId: claims.device_id,
        action: 'device.revoke',
        tableName: 'devices',
        rowId: id,
        before: { revoked: device.revokedAt !== null, wipe: device.wipeRequested },
        after: { revoked: true, wipe: wiping },
      });
      return { revoked: true, wipe: wiping };
    });
  });
}
```

في `apps/api/src/app.ts` ضيف الـ imports دي:
```ts
import { adminAssetRoutes } from './routes/admin-assets';
import { adminDeviceRoutes } from './routes/admin-devices';
import { adminUserRoutes } from './routes/admin-users';
```
وضيف جوه الـ plugin بعد `authRoutes(scope, deps);`:
```ts
    adminUserRoutes(scope, deps);
    adminAssetRoutes(scope, deps);
    adminDeviceRoutes(scope, deps);
```

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test -- admin && pnpm --filter @engaz/api typecheck`
Expected: `admin.test.ts` 14 passed، والـ typecheck نضيف.

- [ ] **Step 7: Commit**

```bash
git add apps/api
git commit -m "feat(api): owner-only admin for users, projects, cash boxes, warehouses, ownership and device revoke"
git push
```

---

### Task 11: هوية الجهاز والصلاحية في الرفع والاستيراد

**Files:**
- Create: `apps/api/src/ingest/context.ts`
- Modify: `apps/api/src/ingest/types.ts`، `apps/api/src/routes/sync-upload.ts`، `apps/api/src/routes/sync-import.ts`، `apps/api/src/devices.ts`
- Modify: `apps/api/test/sync-import.test.ts` (الملف كله)، `apps/api/test/ingest.test.ts` (`importFile`)

**Interfaces:**
- Consumes: `loadDevice`، `touchDevice`، `loadUserProfile`، `principalFor` (Task 8)، `can` (Task 2)، `readSyncFileHeader`، `decryptSyncFile`، `deriveDeviceSyncKey` (Task 6).
- Produces:
  - `interface IngestContext { companyId; deviceId; deviceCode; principal: Principal }`.
  - `type DeviceContextResult = { kind: 'ok'; context: IngestContext } | { kind: 'not_found' } | { kind: 'revoked'; wipe: boolean } | { kind: 'user_disabled' }`.
  - `loadIngestContext(db, companyId, deviceId): Promise<DeviceContextResult>`، و`sendDeviceRefusal(reply, result)`.
  - الرفع: `body.deviceId` لازم يساوي `device_id` في التوكن (`403 device_mismatch`)، والجهاز الملغي بياخد `403 { error: 'device_revoked', wipe }`.
  - الاستيراد: صلاحية `sync.import` (`403 forbidden`)، والعمليات بتتنسب لجهاز الملف وصلاحيات صاحبه.
  - `loadActiveDevice` اتشالت.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/sync-import.test.ts` (الملف كله). بيانات السند هنا فيها `cash_box_id` و`rev` و`created_at` من دلوقتي، عشان الملف مايتغيرش في Task 13:
```ts
import { eq } from 'drizzle-orm';
import { devices, journalEntries, paymentVouchers } from '@engaz/db';
import { formatDocNumber, newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp, type SyncFilePayload } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCashBox, loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let author: TestSession;
let accountant: TestSession;
let treasurerHq: TestSession;
let cashBoxId: string;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  author = await loginAs(env.app, seeded, 'treasurer', 'mobile');
  accountant = await loginAs(env.app, seeded, 'accountant', 'desktop');
  treasurerHq = await loginAs(env.app, seeded, 'treasurer', 'desktop');
  cashBoxId = await addCashBox(env.db, author);
});

afterAll(async () => {
  await env.stop();
});

function postedVoucherOps(id: string, seq: number): CrudOp[] {
  return [
    {
      op: 'PUT',
      table: 'payment_vouchers',
      id,
      data: {
        company_id: seeded.companyId,
        device_id: author.deviceId,
        doc_number: formatDocNumber('PV', author.code, 2026, seq),
        seq,
        status: 'posted',
        doc_date: '2026-11-20',
        amount: '1250.50',
        cash_box_id: cashBoxId,
        cash_account: '1101-SITE',
        expense_account: '5101-MATERIALS',
        project_id: null,
        memo: 'from a site without internet',
        rev: 1,
        created_at: '2026-11-20T09:00:00.000Z',
      },
    },
  ];
}

function fileFor(ops: CrudOp[], overrides: Partial<SyncFilePayload> = {}, keyHex = author.syncFileKeyHex): string {
  return encryptSyncFile({ v: 2, companyId: seeded.companyId, deviceId: author.deviceId, exportedAt: new Date().toISOString(), ops, ...overrides }, keyHex);
}

const importAs = (session: TestSession, file: string) =>
  env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${session.token}` }, payload: { file } });

const uploadAs = (session: TestSession, ops: CrudOp[], deviceId = session.deviceId) =>
  env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${session.token}` }, payload: { deviceId, ops } });

describe('sync file import', () => {
  it('applies ops from a file, credits them to the author device, and stays idempotent online', async () => {
    const id = newId();
    const ops = postedVoucherOps(id, 1);
    expect((await importAs(accountant, fileFor(ops))).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await uploadAs(author, ops)).json()).toEqual({ applied: 1, quarantined: 0 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
    expect(voucher?.deviceId).toBe(author.deviceId);
    expect(await env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id))).toHaveLength(1);
  });

  it('rejects files encrypted with another key', async () => {
    expect((await importAs(accountant, fileFor(postedVoucherOps(newId(), 2), {}, '22'.repeat(32)))).statusCode).toBe(400);
  });

  it('refuses a file whose header names another device', async () => {
    const response = await importAs(accountant, fileFor([], { deviceId: treasurerHq.deviceId }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('lets only roles with sync.import import a file (A13)', async () => {
    const response = await importAs(treasurerHq, fileFor([]));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'forbidden' });
  });

  it('refuses a file from a revoked device (A6)', async () => {
    const retired = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const file = fileFor([], { deviceId: retired.deviceId }, retired.syncFileKeyHex);
    await env.db.update(devices).set({ revokedAt: new Date(), wipeRequestedAt: new Date() }).where(eq(devices.id, retired.deviceId));
    const response = await importAs(accountant, file);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_revoked', wipe: true });
  });
});

describe('device identity on upload', () => {
  it('refuses a body deviceId that differs from the token device', async () => {
    const response = await uploadAs(author, [], treasurerHq.deviceId);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_mismatch' });
  });

  it('refuses uploads from a revoked device and says whether to wipe', async () => {
    const stolen = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    await env.db.update(devices).set({ revokedAt: new Date() }).where(eq(devices.id, stolen.deviceId));
    const response = await uploadAs(stolen, []);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'device_revoked', wipe: false });
  });
});

describe('sync file import: malformed input', () => {
  it('returns 400 when ops is missing', async () => {
    const response = await importAs(accountant, fileFor([], { ops: undefined } as unknown as Partial<SyncFilePayload>));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 when deviceId is not a uuid', async () => {
    const response = await importAs(accountant, fileFor([], { deviceId: 'not-a-uuid' }));
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('returns 400 for garbage input', async () => {
    expect((await importAs(accountant, 'garbage')).statusCode).toBe(400);
  });

  it('returns 403 for another company', async () => {
    const response = await importAs(accountant, fileFor([], { companyId: '00000000-0000-4000-8000-000000000002' }));
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'company_mismatch' });
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- sync-import`
Expected: FAIL. `lets only roles with sync.import import a file` بيرجّع 200، و`refuses a body deviceId that differs from the token device` بيرجّع 200، والجهاز الملغي بيرجّع `device_not_active`.

- [ ] **Step 3: اكتب `apps/api/src/ingest/context.ts`**

```ts
import type { FastifyReply } from 'fastify';
import { withTenant, type Db } from '@engaz/db';
import { loadDevice, touchDevice } from '../devices';
import { loadUserProfile, principalFor } from '../principal';
import type { IngestContext } from './types';

export type DeviceContextResult =
  | { kind: 'ok'; context: IngestContext }
  | { kind: 'not_found' }
  | { kind: 'revoked'; wipe: boolean }
  | { kind: 'user_disabled' };

/** Who wrote these ops: the device row, its user and that user's current role and scope (A15). */
export async function loadIngestContext(db: Db, companyId: string, deviceId: string): Promise<DeviceContextResult> {
  return withTenant(db, companyId, async (tx): Promise<DeviceContextResult> => {
    const device = await loadDevice(tx, deviceId);
    if (!device) return { kind: 'not_found' };
    if (device.revokedAt) return { kind: 'revoked', wipe: device.wipeRequested };
    const profile = await loadUserProfile(tx, device.userId);
    if (!profile || profile.disabled) return { kind: 'user_disabled' };
    await touchDevice(tx, device.id);
    return { kind: 'ok', context: { companyId, deviceId: device.id, deviceCode: device.code, principal: principalFor(profile, device.id) } };
  });
}

export function sendDeviceRefusal(reply: FastifyReply, result: Exclude<DeviceContextResult, { kind: 'ok' }>): FastifyReply {
  switch (result.kind) {
    case 'not_found':
      return reply.code(403).send({ error: 'device_not_found' });
    case 'revoked':
      return reply.code(403).send({ error: 'device_revoked', wipe: result.wipe });
    case 'user_disabled':
      return reply.code(403).send({ error: 'user_disabled' });
  }
}
```

في `apps/api/src/ingest/types.ts` بدّل `IngestContext` بده، وضيف الـ import:
```ts
import type { Principal, QuarantineReason } from '@engaz/domain';
```
```ts
export interface IngestContext {
  companyId: string;
  deviceId: string;
  deviceCode: string;
  /** The author device's user as the server sees them now; every permission check in ingest uses this. */
  principal: Principal;
}
```

- [ ] **Step 4: اكتب المسارين**

`apps/api/src/routes/sync-upload.ts` (الملف كله):
```ts
import type { FastifyInstance } from 'fastify';
import type { Db } from '@engaz/db';
import { requireAuth } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadIngestContext, sendDeviceRefusal } from '../ingest/context';
import { ingestOps } from '../ingest/ingest';
import { uploadBodySchema } from '../ingest/types';

export function syncUploadRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/upload', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const body = uploadBodySchema.parse(request.body);
    // M0 report task 2.5: a token speaks for one device only.
    if (body.deviceId !== claims.device_id) return reply.code(403).send({ error: 'device_mismatch' });
    const result = await loadIngestContext(deps.db, claims.company_id, body.deviceId);
    if (result.kind !== 'ok') return sendDeviceRefusal(reply, result);
    if (result.context.principal.userId !== claims.sub) return reply.code(403).send({ error: 'device_mismatch' });
    return ingestOps(deps.db, result.context, body.ops);
  });
}
```

`apps/api/src/routes/sync-import.ts` (الملف كله):
```ts
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '@engaz/db';
import { can } from '@engaz/domain';
import { decryptSyncFile, deriveDeviceSyncKey, readSyncFileHeader, type SyncFileHeader, type SyncFilePayload } from '@engaz/sync';
import { requireAuth } from '../auth/guard';
import type { ApiConfig } from '../config';
import { loadIngestContext, sendDeviceRefusal } from '../ingest/context';
import { ingestOps } from '../ingest/ingest';

const bodySchema = z.object({ file: z.string().min(1) });

export function syncImportRoutes(app: FastifyInstance, deps: { db: Db; cfg: ApiConfig }): void {
  app.post('/api/sync/import-file', async (request, reply) => {
    const claims = await requireAuth(request, deps.cfg);
    const { file } = bodySchema.parse(request.body);
    const importer = await loadIngestContext(deps.db, claims.company_id, claims.device_id);
    if (importer.kind !== 'ok') return sendDeviceRefusal(reply, importer);
    if (!can(importer.context.principal.role, 'sync.import')) return reply.code(403).send({ error: 'forbidden' });

    let header: SyncFileHeader;
    try {
      header = readSyncFileHeader(file);
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    if (header.companyId !== claims.company_id) return reply.code(403).send({ error: 'company_mismatch' });
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, header.companyId, header.deviceId));
    } catch {
      return reply.code(400).send({ error: 'invalid_sync_file' });
    }
    // The ops belong to the device that made the file, with its user's permissions (A13).
    const author = await loadIngestContext(deps.db, claims.company_id, header.deviceId);
    if (author.kind !== 'ok') return sendDeviceRefusal(reply, author);
    return ingestOps(deps.db, author.context, payload.ops);
  });
}
```

في `apps/api/src/devices.ts` امسح الدالة `loadActiveDevice` وسطر الـ import بتاع `withTenant, type Db` (فاضل `type Tx` بس):
```ts
import { devices, type Tx } from '@engaz/db';
```

في `apps/api/test/ingest.test.ts`، الاستيراد بقى محتاج دور عنده `sync.import`. بدّل `importFile` جوه `describe('per-device ingest serialization', ...)` بده، وضيف `let hq: TestSession | undefined;` في أول الـ describe:
```ts
  async function importFile(ops: CrudOp[]) {
    const file = encryptSyncFile(
      { v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops },
      device.syncFileKeyHex,
    );
    hq ??= await loginAs(env.app, seeded, 'accountant', 'desktop');
    return env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${hq.token}` }, payload: { file } });
  }
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: `sync-import.test.ts` 11 passed، وكل الملفات التانية PASS (`rejects uploads from unknown devices with 403` في `ingest.test.ts` بقى بياخد 403 من فحص `device_mismatch`)، والـ typecheck نضيف.

- [ ] **Step 6: Commit**

```bash
git add apps/api
git commit -m "feat(api): device_id claim enforced on upload, import needs sync.import and runs as the file's author"
git push
```

---

### Task 12: صف الحجز في savepoint لوحده + lock_timeout

**Files:**
- Modify: `packages/db/src/schema.ts` (`syncQuarantine`)
- Create (generated): `packages/db/migrations/0005_quarantine_hash.sql` + `meta/0005_snapshot.json`
- Create: `apps/api/src/ingest/quarantine.ts`
- Modify: `apps/api/src/ingest/ingest.ts`، `apps/api/src/app.ts`، `apps/api/src/routes/sync-upload.ts`، `apps/api/src/routes/sync-import.ts`
- Create: `apps/api/test/quarantine.test.ts`

**Interfaces:**
- Consumes: `sanitizeForPg`، `sqlState` (Task 5)، `truncateText` (Task 1)، `IngestContext` (Task 11).
- Produces:
  - عمود `sync_quarantine.payload_hash`، والـ unique index `sync_quarantine_dedupe_v2_uq` على (`device_id`، `table_name`، `row_id`، `op`، `reason`، `payload_hash`).
  - `MAX_INDEXED_TEXT = 128`، و`stableStringify(value): string`، و`payloadHash(payload): string`، و`interface QuarantineEntry`، و`recordQuarantine(tx, ctx, entry): Promise<void>`.
  - `interface IngestOptions { lockTimeoutMs: number }`، و`ingestOps(db, ctx, ops, options)`.
  - الـ API بيرد `503 { error: 'busy' }` على `55P03` (lock timeout).

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/quarantine.test.ts`:
```ts
import { and, eq } from 'drizzle-orm';
import { syncQuarantine, withTenant } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { recordQuarantine } from '../src/ingest/quarantine';
import type { IngestContext } from '../src/ingest/types';
import { loginAs, seedTestCompany, startTestEnv, testConfig, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let device: TestSession;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  device = await loginAs(env.app, seeded, 'treasurer');
});

afterAll(async () => {
  await env.stop();
});

const upload = (ops: unknown[]) =>
  env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${device.token}` }, payload: { deviceId: device.deviceId, ops } });

const rowsFor = (rowId: string) => env.db.select().from(syncQuarantine).where(and(eq(syncQuarantine.deviceId, device.deviceId), eq(syncQuarantine.rowId, rowId)));

describe('quarantine rows (M0 report task 1.8)', () => {
  it('stores a 10,000-character table name cut to 128 characters without a 500', async () => {
    const rowId = newId();
    const response = await upload([{ op: 'PUT', table: 'x'.repeat(10_000), id: rowId, data: {} }]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [row] = await rowsFor(rowId);
    expect(row?.tableName).toHaveLength(128);
    expect(row?.reason).toBe('unknown_table');
  });

  it('keeps the same op twice when the payload differs, and once when it repeats', async () => {
    const rowId = newId();
    const open = { op: 'PATCH', table: 'periods', id: rowId, data: { status: 'open' } };
    const closed = { op: 'PATCH', table: 'periods', id: rowId, data: { status: 'closed' } };
    await upload([open]);
    await upload([closed]);
    await upload([open]);
    const rows = await rowsFor(rowId);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.payloadHash)).size).toBe(2);
  });

  it('falls back to a minimal row when the payload cannot be stored', async () => {
    const ctx: IngestContext = {
      companyId: seeded.companyId,
      deviceId: device.deviceId,
      deviceCode: device.code,
      principal: { userId: device.userId, companyId: seeded.companyId, deviceId: device.deviceId, role: 'treasurer', projectIds: [], approvalLimit: '0.00' },
    };
    await withTenant(env.db, seeded.companyId, (tx) =>
      recordQuarantine(tx, ctx, { tableName: 'payment_vouchers', rowId: 'r-bigint', op: 'PUT', payload: { amount: 10n }, reason: 'invalid_payload' }),
    );
    const rows = await env.db.select().from(syncQuarantine).where(and(eq(syncQuarantine.deviceId, device.deviceId), eq(syncQuarantine.tableName, 'unknown')));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.payload).toMatchObject({ unstorable: true, tableName: 'payment_vouchers', rowId: 'r-bigint' });
    expect(rows[0]?.reason).toBe('invalid_payload');
  });
});

describe('ingest lock (lock_timeout)', () => {
  it('answers 503 busy when the device lock stays taken past lock_timeout', async () => {
    const app = buildApp({ db: env.db, cfg: { ...testConfig, ingestLockTimeoutMs: 300 } });
    await app.ready();
    const holder = await env.pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT pg_advisory_xact_lock(hashtext($1::text))', [device.deviceId]);
      const started = Date.now();
      const response = await app.inject({
        method: 'POST',
        url: '/api/sync/upload',
        headers: { authorization: `Bearer ${device.token}` },
        payload: { deviceId: device.deviceId, ops: [] },
      });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: 'busy' });
      expect(Date.now() - started).toBeLessThan(5_000);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
      await app.close();
    }
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- quarantine`
Expected: FAIL بـ `Failed to load url ../src/ingest/quarantine`.

- [ ] **Step 3: عمود الـ hash والـ index الجديد**

في `packages/db/src/schema.ts` بدّل `syncQuarantine` بده:
```ts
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
    /** sha256 of the stored payload: the same op with a different payload is a different quarantine row. */
    payloadHash: text('payload_hash').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('sync_quarantine_dedupe_v2_uq').on(t.deviceId, t.tableName, t.rowId, t.op, t.reason, t.payloadHash)],
);
```

Run: `pnpm --filter @engaz/db db:generate --name quarantine_hash`
Expected: `packages/db/migrations/0005_quarantine_hash.sql` فيه `ADD COLUMN "payload_hash" text DEFAULT '' NOT NULL` و`DROP INDEX "sync_quarantine_dedupe_uq"` و`CREATE UNIQUE INDEX "sync_quarantine_dedupe_v2_uq"`.

- [ ] **Step 4: اكتب `apps/api/src/ingest/quarantine.ts`**

```ts
import { createHash } from 'node:crypto';
import { syncQuarantine, type Tx } from '@engaz/db';
import { newId, truncateText } from '@engaz/domain';
import { sanitizeForPg, sqlState } from './db-errors';
import type { IngestContext, QuarantineReason } from './types';

/** Indexed text is cut so a hostile value can never exceed the btree row limit (54000 program_limit_exceeded). */
export const MAX_INDEXED_TEXT = 128;

export interface QuarantineEntry {
  tableName: string;
  rowId: string;
  op: string;
  payload: unknown;
  reason: QuarantineReason;
}

/** JSON with object keys sorted, so equal payloads always hash the same. Throws on BigInt like JSON.stringify. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function payloadHash(payload: unknown): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}

const indexed = (value: string): string => truncateText(sanitizeForPg(value) as string, MAX_INDEXED_TEXT);

/**
 * Stores one quarantine row in its own savepoint. If the full row cannot be stored, a minimal row records that it
 * happened. Only a failure of the minimal row too (a transient fault) escapes, and the request answers 5xx.
 */
export async function recordQuarantine(tx: Tx, ctx: IngestContext, entry: QuarantineEntry): Promise<void> {
  try {
    await tx.transaction(async (savepoint) => {
      const payload = sanitizeForPg(entry.payload);
      await savepoint
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: indexed(entry.tableName),
          rowId: indexed(entry.rowId),
          op: indexed(entry.op),
          payload,
          payloadHash: payloadHash(payload),
          reason: entry.reason,
        })
        .onConflictDoNothing();
    });
  } catch (error) {
    const minimal = { unstorable: true, sqlstate: sqlState(error), tableName: indexed(entry.tableName), rowId: indexed(entry.rowId), op: indexed(entry.op) };
    await tx.transaction(async (savepoint) => {
      await savepoint
        .insert(syncQuarantine)
        .values({
          id: newId(),
          companyId: ctx.companyId,
          deviceId: ctx.deviceId,
          tableName: 'unknown',
          rowId: '',
          op: 'unknown',
          payload: minimal,
          payloadHash: payloadHash(minimal),
          reason: entry.reason,
        })
        .onConflictDoNothing();
    });
  }
}
```

- [ ] **Step 5: الاستقبال يستخدم الكاتب ده وlock_timeout**

`apps/api/src/ingest/ingest.ts` (الملف كله):
```ts
import { sql } from 'drizzle-orm';
import { withTenant, type Db, type Tx } from '@engaz/db';
import { classifyDbError } from './db-errors';
import { recordQuarantine } from './quarantine';
import { crudOpSchema, type ApplyResult, type CrudOpInput, type IngestContext } from './types';
import { applyVoucherOp } from './vouchers';

export interface IngestOptions {
  lockTimeoutMs: number;
}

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

function str(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

async function applyGuarded(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  try {
    return await tx.transaction((savepoint) => applyOp(savepoint, ctx, op));
  } catch (error) {
    const reason = classifyDbError(error);
    if (reason === null) throw error;
    return { kind: 'quarantined', reason };
  }
}

export async function ingestOps(
  db: Db,
  ctx: IngestContext,
  ops: readonly unknown[],
  options: IngestOptions,
): Promise<{ applied: number; quarantined: number }> {
  return withTenant(db, ctx.companyId, async (tx) => {
    // A lock held too long answers 503 (transient, the device retries) instead of hanging the request.
    await tx.execute(sql`select set_config('lock_timeout', ${`${options.lockTimeoutMs}ms`}, true)`);
    // One ingest per device at a time: a stale sync-file import must not interleave with the same device's upload.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${ctx.deviceId}))`);
    let applied = 0;
    let quarantined = 0;
    for (const raw of ops) {
      const parsed = crudOpSchema.safeParse(raw);
      const result: ApplyResult = parsed.success ? await applyGuarded(tx, ctx, parsed.data) : { kind: 'quarantined', reason: 'invalid_payload' };
      if (result.kind === 'applied') {
        applied += 1;
        continue;
      }
      quarantined += 1;
      const rawRecord = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
      await recordQuarantine(tx, ctx, {
        tableName: parsed.success ? parsed.data.table : str(rawRecord.table, 'unknown'),
        rowId: parsed.success ? parsed.data.id : str(rawRecord.id, ''),
        op: parsed.success ? parsed.data.op : str(rawRecord.op, 'unknown'),
        payload: parsed.success ? (parsed.data.data ?? {}) : (raw ?? { value: null }),
        reason: result.reason,
      });
    }
    return { applied, quarantined };
  });
}
```

في `apps/api/src/routes/sync-upload.ts` بدّل آخر سطر في الـ handler بـ:
```ts
    return ingestOps(deps.db, result.context, body.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
```
وفي `apps/api/src/routes/sync-import.ts`:
```ts
    return ingestOps(deps.db, author.context, payload.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
```

في `apps/api/src/app.ts` ضيف الـ import:
```ts
import { sqlState } from './ingest/db-errors';
```
وضيف السطر ده في أول الـ error handler قبل سطر `HttpError`:
```ts
    if (sqlState(error) === '55P03') return reply.code(503).send({ error: 'busy' });
```

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: db PASS، و`quarantine.test.ts` 4 passed، وباقي ملفات الـ API PASS (منها اختبارات الـ surrogates والـ NUL في `ingest.test.ts`)، والـ typecheck نضيف.

- [ ] **Step 7: طبّق على dev وCommit**

Run: `pnpm --filter @engaz/db db:migrate`
Expected: `migrations applied`.

```bash
git add packages/db apps/api
git commit -m "fix(api): quarantine row in its own savepoint with fallback, truncation and payload hash; bounded ingest lock"
git push
```

---

### Task 13: هوية العملية (rev) والصلاحيات وحجز المترحّل دايماً

**Files:**
- Modify: `packages/db/src/schema.ts` (`paymentVouchers`)، `packages/db/src/client-schema.ts` (`payment_vouchers`)
- Create (generated): `packages/db/migrations/0006_voucher_identity.sql` + `meta/0006_snapshot.json`
- Modify: `apps/api/src/ingest/vouchers.ts` (الملف كله)، `apps/api/src/ingest/types.ts`
- Modify: `apps/api/test/ingest.test.ts` (الملف كله)، `apps/api/test/streams.test.ts`

**Interfaces:**
- Consumes: `paymentVoucherRowSchema`، `PaymentVoucherRow` (Task 3)، `voucherWriteDenial`، `CashBoxRef` (Task 2)، `IngestContext` (Task 11).
- Produces:
  - أعمدة السند على السيرفر والجهاز: `cash_box_id`، و`rev`، و`received_at` (وقت السيرفر)، و`created_at` بقى وقت الجهاز.
  - قواعد الاستقبال: `rev` أقل من المتخزن = عملية قديمة اتغطت (applied من غير تغيير)، `rev` مساوي ونفس المحتوى = إعادة (applied)، `rev` مساوي ومحتوى مختلف = `rev_conflict`، `DELETE` = `delete_not_allowed`، وأي سند `posted` اتحجز بيتخزن صف `quarantined`.
  - `voucherRowSchema` و`VoucherRow` اتشالوا من `apps/api/src/ingest/types.ts` (بقى الـ schema المشترك).

- [ ] **Step 1: أعمدة السند الجديدة**

في `packages/db/src/schema.ts` بدّل `paymentVouchers` بده:
```ts
export const paymentVouchers = pgTable(
  'payment_vouchers',
  {
    id: uuid('id').primaryKey(),
    companyId: uuid('company_id').notNull(),
    deviceId: uuid('device_id').notNull(),
    docNumber: text('doc_number'),
    seq: integer('seq'),
    status: text('status').notNull(),
    docDate: date('doc_date'),
    amount: numeric('amount', { precision: 18, scale: 2 }),
    cashBoxId: uuid('cash_box_id'),
    cashAccount: text('cash_account'),
    expenseAccount: text('expense_account'),
    projectId: uuid('project_id'),
    memo: text('memo'),
    quarantineReason: text('quarantine_reason'),
    /** Bumped by the device on every write; ingest ignores ops whose rev is not newer (replays, late sync files). */
    rev: integer('rev').notNull().default(0),
    /** Device time (spec 8.3, M0 report task 5.1). */
    createdAt: timestamp('created_at', { withTimezone: true }),
    /** Server time. */
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payment_vouchers_company_doc_number_uq').on(t.companyId, t.docNumber),
    check('payment_vouchers_status_ck', sql`${t.status} IN ('draft', 'posted', 'discarded', 'quarantined')`),
    // A quarantined row keeps whatever was valid in a bad op (M0 report task 1.7); every other row is complete.
    check(
      'payment_vouchers_complete_ck',
      sql`${t.status} = 'quarantined' OR (${t.docDate} IS NOT NULL AND ${t.amount} IS NOT NULL AND ${t.cashBoxId} IS NOT NULL AND ${t.cashAccount} IS NOT NULL AND ${t.expenseAccount} IS NOT NULL AND ${t.createdAt} IS NOT NULL)`,
    ),
  ],
);
```

في `packages/db/src/client-schema.ts` بدّل `payment_vouchers` بده:
```ts
const payment_vouchers = new Table(
  {
    company_id: column.text,
    device_id: column.text,
    doc_number: column.text,
    seq: column.integer,
    status: column.text,
    doc_date: column.text,
    amount: column.text,
    cash_box_id: column.text,
    cash_account: column.text,
    expense_account: column.text,
    project_id: column.text,
    memo: column.text,
    quarantine_reason: column.text,
    rev: column.integer,
    created_at: column.text,
    received_at: column.text,
  },
  { indexes: { by_status: ['status'] } },
);
```

Run: `pnpm --filter @engaz/db db:generate --name voucher_identity`
Expected: `0006_voucher_identity.sql` فيه `ADD COLUMN "cash_box_id" uuid`، و`ADD COLUMN "rev" integer DEFAULT 0 NOT NULL`، و`ADD COLUMN "received_at" timestamp with time zone DEFAULT now() NOT NULL`، و`DROP NOT NULL` لـ `doc_date` و`amount` و`cash_account` و`expense_account` و`created_at`، و`DROP DEFAULT` لـ `created_at`، والـ CHECK الاتنين. مفيش أعمدة اتشالت فالأمر مابيسألش. داتابيز dev مافيهاش سندات لأن `0004` مسحتها.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`apps/api/test/ingest.test.ts` (الملف كله):
```ts
import { and, eq } from 'drizzle-orm';
import { journalEntries, journalLines, paymentVouchers, periods, syncQuarantine } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, newId } from '@engaz/domain';
import { encryptSyncFile, type CrudOp } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addCashBox, loginAs, seedTestCompany, startTestEnv, type SeededCompany, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
let seeded: SeededCompany;
let device: TestSession;
let cashBoxId: string;

beforeAll(async () => {
  env = await startTestEnv();
  seeded = await seedTestCompany(env.db);
  await env.db.insert(periods).values([
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
    { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
  ]);
  device = await loginAs(env.app, seeded, 'treasurer');
  cashBoxId = await addCashBox(env.db, device);
});

afterAll(async () => {
  await env.stop();
});

function voucherData(overrides: Record<string, unknown> = {}, as: TestSession = device, boxId = cashBoxId): Record<string, unknown> {
  return {
    company_id: as.companyId,
    device_id: as.deviceId,
    doc_number: null,
    seq: null,
    status: 'draft',
    doc_date: '2026-11-28',
    amount: '48600.00',
    cash_box_id: boxId,
    cash_account: '1101-SITE',
    expense_account: '5201-LABOR',
    project_id: null,
    memo: 'يوميات',
    rev: 1,
    created_at: '2026-11-28T08:00:00.000Z',
    ...overrides,
  };
}

const posted = (seq: number, overrides: Record<string, unknown> = {}, as: TestSession = device, boxId = cashBoxId) =>
  voucherData({ status: 'posted', doc_number: formatDocNumber('PV', as.code, 2026, seq), seq, ...overrides }, as, boxId);

const put = (id: string, data: Record<string, unknown>) => ({ op: 'PUT', table: 'payment_vouchers', id, data });
const patch = (id: string, data: Record<string, unknown>) => ({ op: 'PATCH', table: 'payment_vouchers', id, data });

async function upload(ops: unknown[], as: Pick<TestSession, 'token' | 'deviceId'> = device) {
  return env.app.inject({ method: 'POST', url: '/api/sync/upload', headers: { authorization: `Bearer ${as.token}` }, payload: { deviceId: as.deviceId, ops } });
}

async function stored(id: string) {
  const [row] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, id));
  return row;
}

async function entriesOf(id: string) {
  return env.db.select().from(journalEntries).where(eq(journalEntries.documentId, id));
}

async function quarantineReasons(id: string): Promise<string[]> {
  const rows = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, id));
  return rows.map((row) => row.reason);
}

describe('sync upload', () => {
  it('stores a draft, posts it, and stays idempotent when the same ops arrive twice', async () => {
    const id = newId();
    const number = formatDocNumber('PV', device.code, 2026, 1);
    const ops = [put(id, voucherData()), patch(id, { status: 'posted', doc_number: number, seq: 1, rev: 2 })];
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await upload(ops)).json()).toEqual({ applied: 2, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    expect(voucher?.rev).toBe(2);
    const entries = await entriesOf(id);
    expect(entries).toHaveLength(1);
    const lines = await env.db.select().from(journalLines).where(eq(journalLines.entryId, entries[0]!.id));
    lines.sort((a, b) => a.lineNo - b.lineNo);
    expect(lines.map((line) => [line.debit, line.credit])).toEqual([
      ['48600.00', '0.00'],
      ['0.00', '48600.00'],
    ]);
  });

  it('holds a posted voucher dated in a closed period, keeps its number, does not post it', async () => {
    const id = newId();
    expect((await upload([put(id, posted(2, { doc_date: '2026-10-30' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(voucher?.docNumber).toBe(formatDocNumber('PV', device.code, 2026, 2));
    expect(await entriesOf(id)).toHaveLength(0);
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('holds a voucher whose number does not match the device series, without the number', async () => {
    const id = newId();
    expect((await upload([put(id, posted(3, { doc_number: 'PV-M99-2026-000003' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('bad_number');
    expect(voucher?.docNumber).toBeNull();
  });

  it('drops a draft that claims another device', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const id = newId();
    expect((await upload([put(id, voucherData({ device_id: other.deviceId }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await stored(id)).toBeUndefined();
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('refuses to change a posted voucher', async () => {
    const id = newId();
    await upload([put(id, posted(4))]);
    expect((await upload([patch(id, { amount: '1.00', rev: 2 })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['immutable_document']);
  });

  it('holds writes to read-only tables and unknown tables', async () => {
    const ops = ['periods', 'cash_boxes', 'users', 'projects', 'nope'].map((table) => ({ op: 'PATCH', table, id: newId(), data: { name: 'x' } }));
    expect((await upload(ops)).json()).toEqual({ applied: 0, quarantined: 5 });
    expect(await quarantineReasons(ops[4]!.id)).toEqual(['unknown_table']);
    expect(await quarantineReasons(ops[1]!.id)).toEqual(['read_only_table']);
  });

  it.each([
    ['a zero amount', posted(10, { amount: '0.00' })],
    ['a negative amount', posted(11, { amount: '-5.00' })],
    ['an impossible date', posted(12, { doc_date: '2026-02-30' })],
    ['month 13', posted(13, { doc_date: '2026-13-01' })],
    ['17 integer digits', posted(14, { amount: '12345678901234567.00' })],
    ['a date before 2000', posted(15, { doc_date: '1999-12-31' })],
    ['an out-of-range seq', voucherData({ status: 'posted', seq: 1_000_000, doc_number: 'PV-X' })],
  ])('keeps a posted voucher with %s as a quarantined row (M0 report task 1.7)', async (_label, data) => {
    const id = newId();
    const response = await upload([put(id, data)]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('invalid_payload');
    expect(await entriesOf(id)).toHaveLength(0);
  });

  it('drops an invalid draft but records why', async () => {
    const nul = newId();
    const zero = newId();
    expect((await upload([put(nul, voucherData({ memo: 'a\u0000b' })), put(zero, voucherData({ amount: '0' }))])).json()).toEqual({ applied: 0, quarantined: 2 });
    expect(await stored(nul)).toBeUndefined();
    expect(await quarantineReasons(nul)).toEqual(['invalid_payload']);
  });

  it("stores a draft without a number even when it carries another voucher's number", async () => {
    const postedId = newId();
    const number = formatDocNumber('PV', device.code, 2026, 20);
    await upload([put(postedId, posted(20))]);
    expect((await stored(postedId))?.docNumber).toBe(number);
    const draftId = newId();
    expect((await upload([put(draftId, voucherData({ doc_number: number, seq: 20 }))])).json()).toEqual({ applied: 1, quarantined: 0 });
    const draft = await stored(draftId);
    expect(draft?.status).toBe('draft');
    expect(draft?.docNumber).toBeNull();
    expect(draft?.seq).toBeNull();
  });

  it('quarantines a malformed op and a null op, and still applies the rest of the batch', async () => {
    const good = newId();
    const response = await upload([put('not-a-uuid', voucherData()), null, put(good, voucherData())]);
    expect(response.json()).toEqual({ applied: 1, quarantined: 2 });
    expect(await stored(good)).toBeDefined();
    expect(await quarantineReasons('not-a-uuid')).toEqual(['invalid_payload']);
  });

  it('keeps a second device of the same company from overwriting a draft', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const response = await upload([put(id, voucherData({ amount: '1.00', rev: 2 }, other, otherBox))], other);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });

  it('keeps a device of another company from overwriting a row (RLS + primary key)', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const otherSeed = await seedTestCompany(env.db, newId());
    const other = await loginAs(env.app, otherSeed, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const response = await upload([put(id, voucherData({ amount: '1.00' }, other, otherBox))], other);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const row = await stored(id);
    expect(row?.companyId).toBe(DEV_COMPANY_ID);
    expect(row?.amount).toBe('48600.00');
    expect(await quarantineReasons(id)).toEqual(['id_conflict']);
  });

  it('holds a posted voucher with a lone surrogate in a closed period without a 500', async () => {
    const id = newId();
    const response = await upload([put(id, posted(30, { doc_date: '2026-10-15', memo: 'a\ud83db' }))]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.quarantineReason).toBe('period_closed');
    expect(voucher?.memo).toBe('a�b');
  });

  it('replays a held voucher without a second quarantine', async () => {
    const id = newId();
    const ops = [put(id, posted(31, { doc_date: '2026-10-16', memo: 'a\ud83db' }))];
    expect((await upload(ops)).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await upload(ops)).json()).toEqual({ applied: 1, quarantined: 0 });
    expect(await quarantineReasons(id)).toEqual(['period_closed']);
  });

  it('rejects uploads whose body names another device', async () => {
    expect((await upload([], { token: device.token, deviceId: newId() })).statusCode).toBe(403);
  });
});

describe('op identity: rev and tombstones (M0 report task 1.3)', () => {
  it('replays an edited draft after posting without a false quarantine', async () => {
    const id = newId();
    const created = put(id, voucherData({ amount: '100.00' }));
    const edited = patch(id, { amount: '200.00', rev: 2 });
    const posting = patch(id, { status: 'posted', doc_number: formatDocNumber('PV', device.code, 2026, 40), seq: 40, rev: 3 });
    expect((await upload([created, edited, posting])).json()).toEqual({ applied: 3, quarantined: 0 });
    expect((await upload([created, edited])).json()).toEqual({ applied: 2, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.amount).toBe('200.00');
    expect(await quarantineReasons(id)).toEqual([]);
  });

  it('ignores a stale draft from a late sync file after a newer edit', async () => {
    const id = newId();
    const created = put(id, voucherData({ amount: '100.00' }));
    await upload([created]);
    await upload([patch(id, { amount: '300.00', rev: 2 })]);
    expect((await upload([created])).json()).toEqual({ applied: 1, quarantined: 0 });
    const voucher = await stored(id);
    expect(voucher?.amount).toBe('300.00');
    expect(voucher?.rev).toBe(2);
  });

  it('keeps a discarded draft discarded when an older write arrives late', async () => {
    const id = newId();
    const created = put(id, voucherData());
    await upload([created, patch(id, { status: 'discarded', rev: 2 })]);
    expect((await upload([created])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await stored(id))?.status).toBe('discarded');
  });

  it('quarantines a raw DELETE without touching the row', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    expect((await upload([{ op: 'DELETE', table: 'payment_vouchers', id }])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.status).toBe('draft');
    expect(await quarantineReasons(id)).toEqual(['delete_not_allowed']);
  });

  it('flags the same rev with different content as rev_conflict', async () => {
    const id = newId();
    await upload([put(id, voucherData({ amount: '100.00' }))]);
    expect((await upload([put(id, voucherData({ amount: '999.00' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.amount).toBe('100.00');
    expect(await quarantineReasons(id)).toEqual(['rev_conflict']);
  });

  it('quarantines a write without rev', async () => {
    const id = newId();
    expect((await upload([put(id, voucherData({ rev: undefined }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['invalid_payload']);
  });

  it('stores the device created_at next to the server received_at', async () => {
    const id = newId();
    await upload([put(id, voucherData())]);
    const voucher = await stored(id);
    expect(voucher?.createdAt?.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    expect(Date.now() - (voucher?.receivedAt.getTime() ?? 0)).toBeLessThan(60_000);
  });
});

describe('permissions and ownership in ingest (spec 8.1, 5.4)', () => {
  it('holds a posted voucher from a box this device does not own, as a quarantined row with its number', async () => {
    const other = await loginAs(env.app, seeded, 'treasurer');
    const otherBox = await addCashBox(env.db, other);
    const id = newId();
    expect((await upload([put(id, posted(50, {}, device, otherBox))])).json()).toEqual({ applied: 0, quarantined: 1 });
    const voucher = await stored(id);
    expect(voucher?.status).toBe('quarantined');
    expect(voucher?.quarantineReason).toBe('not_owner');
    expect(voucher?.docNumber).toBe(formatDocNumber('PV', device.code, 2026, 50));
  });

  it('holds an engineer voucher outside their projects and accepts one on their project (A9)', async () => {
    const engineer = await loginAs(env.app, seeded, 'engineer');
    const custody = await addCashBox(env.db, engineer, { kind: 'custody', accountCode: '1301-ENG', projectId: seeded.projects.p1 });
    const outside = newId();
    const inside = newId();
    const response = await upload(
      [
        put(outside, posted(1, { project_id: seeded.projects.p2, cash_account: '1301-ENG' }, engineer, custody)),
        put(inside, posted(2, { project_id: seeded.projects.p1, cash_account: '1301-ENG' }, engineer, custody)),
      ],
      engineer,
    );
    expect(response.json()).toEqual({ applied: 1, quarantined: 1 });
    expect((await stored(outside))?.quarantineReason).toBe('out_of_scope');
    expect((await stored(inside))?.status).toBe('posted');
  });

  it('holds any voucher from an auditor device', async () => {
    const auditor = await loginAs(env.app, seeded, 'auditor');
    const box = await addCashBox(env.db, auditor);
    const id = newId();
    expect((await upload([put(id, posted(1, {}, auditor, box))], auditor)).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('forbidden');
  });

  it('holds a posted voucher whose cash account does not match its box', async () => {
    const id = newId();
    expect((await upload([put(id, posted(51, { cash_account: '1999-OTHER' }))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('invalid_payload');
  });

  it('holds a voucher on an unknown cash box', async () => {
    const id = newId();
    expect((await upload([put(id, posted(52, {}, device, newId()))])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect((await stored(id))?.quarantineReason).toBe('unknown_cash_box');
  });
});

describe('per-device ingest serialization', () => {
  let hq: TestSession | undefined;

  async function importFile(ops: CrudOp[]) {
    const file = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: device.deviceId, exportedAt: new Date().toISOString(), ops }, device.syncFileKeyHex);
    hq ??= await loginAs(env.app, seeded, 'accountant', 'desktop');
    return env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${hq.token}` }, payload: { file } });
  }

  function postingOps(id: string, seq: number): { number: string; draft: CrudOp; post: CrudOp } {
    const number = formatDocNumber('PV', device.code, 2026, seq);
    return {
      number,
      draft: { op: 'PUT', table: 'payment_vouchers', id, data: voucherData() },
      post: { op: 'PATCH', table: 'payment_vouchers', id, data: { status: 'posted', doc_number: number, seq, rev: 2 } },
    };
  }

  async function expectPostedOnce(id: string, number: string): Promise<void> {
    const voucher = await stored(id);
    expect(voucher?.status).toBe('posted');
    expect(voucher?.docNumber).toBe(number);
    expect(await entriesOf(id)).toHaveLength(1);
  }

  it('keeps a voucher posted when a stale sync-file draft races the online upload', async () => {
    for (let round = 0; round < 10; round += 1) {
      const id = newId();
      const { number, draft, post } = postingOps(id, 100 + round);
      const [online, imported] = await Promise.all([upload([draft, post]), importFile([draft])]);
      expect(online.json()).toEqual({ applied: 2, quarantined: 0 });
      expect(imported.json()).toEqual({ applied: 1, quarantined: 0 });
      await expectPostedOnce(id, number);
    }
  });

  it('keeps a voucher posted when a stale sync-file draft arrives after posting', async () => {
    const id = newId();
    const { number, draft, post } = postingOps(id, 120);
    expect((await upload([draft, post])).json()).toEqual({ applied: 2, quarantined: 0 });
    expect((await importFile([draft])).json()).toEqual({ applied: 1, quarantined: 0 });
    await expectPostedOnce(id, number);
  });
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- ingest`
Expected: FAIL. أمثلة: `replays an edited draft after posting` بيطلّع `quarantined: 2` (`immutable_document`)، و`quarantines a raw DELETE` بيطلّع `applied: 1`، والـ it.each بتاع السند المترحّل الغلط بيلاقي الصف `undefined`.

- [ ] **Step 4: اكتب `apps/api/src/ingest/vouchers.ts`**

```ts
import { and, eq, lt } from 'drizzle-orm';
import { cashBoxes, journalEntries, journalLines, paymentVouchers, periods, type Tx } from '@engaz/db';
import {
  formatDocNumber,
  paymentVoucherRowSchema,
  postPaymentVoucher,
  voucherWriteDenial,
  type CashBoxKind,
  type CashBoxRef,
  type JournalEntry,
  type PaymentVoucherRow,
} from '@engaz/domain';
import type { z } from 'zod';
import type { ApplyResult, CrudOpInput, IngestContext, QuarantineReason } from './types';

type StoredVoucher = typeof paymentVouchers.$inferSelect;
type VoucherValues = Omit<typeof paymentVouchers.$inferInsert, 'id'>;

const COMPARED_FIELDS = ['doc_number', 'seq', 'doc_date', 'amount', 'cash_box_id', 'cash_account', 'expense_account', 'project_id', 'memo'] as const;

/** The stored row in the device's column names, for merging a PATCH and comparing a replay. */
function storedAsRow(row: StoredVoucher): Record<string, unknown> {
  return {
    company_id: row.companyId,
    device_id: row.deviceId,
    doc_number: row.docNumber,
    seq: row.seq,
    status: row.status,
    doc_date: row.docDate,
    amount: row.amount,
    cash_box_id: row.cashBoxId,
    cash_account: row.cashAccount,
    expense_account: row.expenseAccount,
    project_id: row.projectId,
    memo: row.memo,
    rev: row.rev,
    created_at: row.createdAt?.toISOString() ?? null,
  };
}

/** A draft never carries a number on the server, so a replayed draft is compared without one. */
function sameContent(stored: StoredVoucher, incoming: PaymentVoucherRow): boolean {
  const before = storedAsRow(stored);
  const after: Record<string, unknown> = incoming.status === 'posted' ? incoming : { ...incoming, doc_number: null, seq: null };
  return COMPARED_FIELDS.every((field) => String(before[field] ?? '') === String(after[field] ?? ''));
}

function values(ctx: IngestContext, row: PaymentVoucherRow, status: string, keepNumber: boolean): VoucherValues {
  return {
    companyId: ctx.companyId,
    deviceId: ctx.deviceId,
    docNumber: keepNumber ? row.doc_number : null,
    seq: keepNumber ? row.seq : null,
    status,
    docDate: row.doc_date,
    amount: row.amount,
    cashBoxId: row.cash_box_id,
    cashAccount: row.cash_account,
    expenseAccount: row.expense_account,
    projectId: row.project_id,
    memo: row.memo,
    quarantineReason: null,
    rev: row.rev,
    createdAt: new Date(row.created_at),
  };
}

function pick<T>(schema: z.ZodType<T>, value: unknown): T | null {
  const result = schema.safeParse(value);
  return result.success ? result.data : null;
}

/** Whatever was valid in a bad op, field by field, so the held row shows the device its number and reason. */
function quarantinedValues(ctx: IngestContext, merged: Record<string, unknown>, reason: QuarantineReason, keepNumber: boolean): VoucherValues {
  const shape = paymentVoucherRowSchema.shape;
  const createdAt = pick(shape.created_at, merged.created_at);
  return {
    companyId: ctx.companyId,
    deviceId: ctx.deviceId,
    docNumber: keepNumber ? pick(shape.doc_number, merged.doc_number) : null,
    seq: keepNumber ? pick(shape.seq, merged.seq) : null,
    status: 'quarantined',
    docDate: pick(shape.doc_date, merged.doc_date),
    amount: pick(shape.amount, merged.amount),
    cashBoxId: pick(shape.cash_box_id, merged.cash_box_id),
    cashAccount: pick(shape.cash_account, merged.cash_account),
    expenseAccount: pick(shape.expense_account, merged.expense_account),
    projectId: pick(shape.project_id, merged.project_id),
    memo: pick(shape.memo, merged.memo),
    quarantineReason: reason,
    rev: pick(shape.rev, merged.rev) ?? 0,
    createdAt: createdAt === null ? null : new Date(createdAt),
  };
}

/** Insert when no row is visible; otherwise update only this device's draft, and only with a newer rev. */
async function writeVoucher(tx: Tx, ctx: IngestContext, id: string, existing: StoredVoucher | null, next: VoucherValues): Promise<void> {
  if (!existing) {
    await tx.insert(paymentVouchers).values({ id, ...next });
    return;
  }
  await tx
    .update(paymentVouchers)
    .set(next)
    .where(and(eq(paymentVouchers.id, id), eq(paymentVouchers.status, 'draft'), eq(paymentVouchers.deviceId, ctx.deviceId), lt(paymentVouchers.rev, next.rev ?? 0)));
}

/**
 * Every quarantine of a posted voucher leaves a stored 'quarantined' row (M0 report task 1.7), so PowerSync never
 * reverts the device to an older state. A held draft is not stored; its op stays in sync_quarantine.
 */
async function hold(
  tx: Tx,
  ctx: IngestContext,
  id: string,
  existing: StoredVoucher | null,
  merged: Record<string, unknown>,
  reason: QuarantineReason,
  keepNumber = true,
): Promise<ApplyResult> {
  if (merged.status === 'posted') {
    const next = quarantinedValues(ctx, merged, reason, keepNumber);
    if (!existing || (existing.status === 'draft' && existing.deviceId === ctx.deviceId && (next.rev ?? 0) > existing.rev)) {
      await writeVoucher(tx, ctx, id, existing, next);
    }
  }
  return { kind: 'quarantined', reason };
}

async function loadCashBox(tx: Tx, id: string): Promise<CashBoxRef | null> {
  const [box] = await tx.select().from(cashBoxes).where(eq(cashBoxes.id, id)).limit(1);
  return box ? { id: box.id, kind: box.kind as CashBoxKind, ownerDeviceId: box.ownerDeviceId, accountCode: box.accountCode } : null;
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
  const [found] = await tx.select().from(paymentVouchers).where(eq(paymentVouchers.id, op.id)).limit(1);
  const existing = found ?? null;
  if (existing && existing.deviceId !== ctx.deviceId) return { kind: 'quarantined', reason: 'device_mismatch' };
  // Documents are never hard-deleted: a discarded draft is a tombstone row with status 'discarded'.
  if (op.op === 'DELETE') return { kind: 'quarantined', reason: 'delete_not_allowed' };

  const merged: Record<string, unknown> = { ...(existing ? storedAsRow(existing) : {}), ...(op.data ?? {}) };
  const rev = paymentVoucherRowSchema.shape.rev.safeParse(op.data?.rev);
  if (!rev.success) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');

  if (existing && rev.data <= existing.rev) {
    // Older than what we have (an edited draft replayed, a late sync file) or a voucher already held: nothing to do.
    if (rev.data < existing.rev || existing.status === 'quarantined') return { kind: 'applied' };
    const replay = paymentVoucherRowSchema.safeParse(merged);
    return replay.success && sameContent(existing, replay.data) ? { kind: 'applied' } : { kind: 'quarantined', reason: 'rev_conflict' };
  }
  if (existing && existing.status !== 'draft') return { kind: 'quarantined', reason: 'immutable_document' };

  const parsed = paymentVoucherRowSchema.safeParse(merged);
  if (!parsed.success) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');
  const row = parsed.data;
  if (row.company_id !== ctx.companyId) return hold(tx, ctx, op.id, existing, merged, 'company_mismatch');
  if (row.device_id !== ctx.deviceId) return hold(tx, ctx, op.id, existing, merged, 'device_mismatch');

  const box = await loadCashBox(tx, row.cash_box_id);
  const denial = voucherWriteDenial(ctx.principal, { projectId: row.project_id, cashBox: box });
  if (denial) return hold(tx, ctx, op.id, existing, merged, denial);

  if (row.status !== 'posted') {
    await writeVoucher(tx, ctx, op.id, existing, values(ctx, row, row.status, false));
    return { kind: 'applied' };
  }

  if (row.cash_account !== box?.accountCode) return hold(tx, ctx, op.id, existing, merged, 'invalid_payload');
  const [year, month] = row.doc_date.split('-').map(Number) as [number, number];
  if (row.seq === null || row.doc_number !== formatDocNumber('PV', ctx.deviceCode, year, row.seq)) {
    return hold(tx, ctx, op.id, existing, merged, 'bad_number', false);
  }
  const [duplicate] = await tx
    .select({ id: paymentVouchers.id })
    .from(paymentVouchers)
    .where(and(eq(paymentVouchers.companyId, ctx.companyId), eq(paymentVouchers.docNumber, row.doc_number)))
    .limit(1);
  if (duplicate && duplicate.id !== op.id) return hold(tx, ctx, op.id, existing, merged, 'duplicate_number', false);
  const [period] = await tx
    .select({ status: periods.status })
    .from(periods)
    .where(and(eq(periods.companyId, ctx.companyId), eq(periods.year, year), eq(periods.month, month)))
    .limit(1);
  if (period?.status === 'closed') return hold(tx, ctx, op.id, existing, merged, 'period_closed');

  await writeVoucher(tx, ctx, op.id, existing, values(ctx, row, 'posted', true));
  await insertEntry(
    tx,
    ctx.companyId,
    postPaymentVoucher({
      id: op.id,
      docDate: row.doc_date,
      amount: row.amount,
      cashAccount: row.cash_account,
      expenseAccount: row.expense_account,
      projectId: row.project_id,
    }),
  );
  return { kind: 'applied' };
}
```

في `apps/api/src/ingest/types.ts` امسح `isRealDate` و`voucherRowSchema` و`VoucherRow` وأي import مابقاش مستخدم (`compareMoney`، `toMoney`، `toWellFormedText`). الملف بيفضل فيه `crudOpSchema`، و`uploadBodySchema`، و`CrudOpInput`، و`IngestContext`، و`QuarantineReason`، و`ApplyResult`.

في `apps/api/src/ingest/ingest.ts` بدّل `case 'periods':` في `applyOp` بالبلوك ده (البيانات دي بتتعدل من المركز online بس، المخطط 5.6):
```ts
    case 'companies':
    case 'users':
    case 'user_projects':
    case 'projects':
    case 'cash_boxes':
    case 'warehouses':
    case 'periods':
      return { kind: 'quarantined', reason: 'read_only_table' };
```

- [ ] **Step 5: حدّث seed اختبار الـ streams**

في `apps/api/test/streams.test.ts` بدّل الدالة `voucher` بده (الأعمدة دي بقت إجبارية لأي سند مش `quarantined`):
```ts
function voucher(id: string, companyId: string, deviceId: string, projectId: string | null) {
  return {
    id,
    companyId,
    deviceId,
    status: 'draft',
    docDate: '2026-11-20',
    amount: '10.00',
    cashBoxId: mainBox,
    cashAccount: '1101',
    expenseAccount: '5201',
    projectId,
    rev: 1,
    createdAt: new Date('2026-11-20T08:00:00.000Z'),
  };
}
```

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm --filter @engaz/api test && pnpm typecheck`
Expected: db PASS (الـ parity بيقارن الأعمدة الجديدة على الناحيتين)، و`ingest.test.ts` 35 passed، و`sync-import.test.ts` و`streams.test.ts` PASS من غير تعديل تاني، والـ typecheck نضيف.

- [ ] **Step 7: طبّق على dev وCommit**

Run: `pnpm --filter @engaz/db db:migrate`
Expected: `migrations applied`.

```bash
git add packages/db apps/api
git commit -m "feat(api): rev-ordered voucher ops, discard tombstones, ownership and scope checks, held posted rows"
git push
```

---

### Task 14: مقارنة القيود وسجل التعديلات في الاستقبال

**Files:**
- Create: `apps/api/src/ingest/journal.ts`، `apps/api/src/ingest/audit-ops.ts`
- Modify: `apps/api/src/ingest/ingest.ts` (`applyOp`)
- Modify: `apps/api/test/ingest.test.ts` (إضافة في الآخر)

**Interfaces:**
- Consumes: `auditEntryRowSchema` (Task 3)، `compareMoney`، `toMoney` (Task 1)، `stableStringify` (Task 12)، `sanitizeForPg` (M0).
- Produces:
  - `applyJournalEntryOp(tx, ctx, op)` و`applyJournalLineOp(tx, ctx, op)`: صف القيد من الجهاز بيتقارن بقيد السيرفر (المخطط 5.5)، والاختلاف = `entry_mismatch`، والتعديل أو المسح = `append_only`.
  - `applyAuditOp(tx, ctx, op)`: `PUT` بس، لنفس الشركة والجهاز والمستخدم، وإعادته بنفس المحتوى applied، وبمحتوى مختلف `immutable_document`.
  - `applyOp` بيرد `read_only_table` على `companies` و`users` و`user_projects` و`projects` و`cash_boxes` و`warehouses` و`periods`.

- [ ] **Step 1: اكتب الاختبار الفاشل**

ضيف في `apps/api/test/ingest.test.ts` الـ imports دي (ادمجها في السطور الموجودة):
```ts
import { auditLog, journalEntries, journalLines, paymentVouchers, periods, syncQuarantine } from '@engaz/db';
import { DEV_COMPANY_ID, formatDocNumber, journalEntryId, journalLineId, newId, postPaymentVoucher } from '@engaz/domain';
```
وضيف في آخر الملف:
```ts
describe('device journal rows (spec 5.5, M0 report task 1.10)', () => {
  function journalOps(id: string, data: Record<string, unknown>, tamper?: (lines: Record<string, unknown>[]) => void): unknown[] {
    const entry = postPaymentVoucher({
      id,
      docDate: String(data.doc_date),
      amount: String(data.amount),
      cashAccount: String(data.cash_account),
      expenseAccount: String(data.expense_account),
      projectId: (data.project_id as string | null) ?? null,
    });
    const lines: Record<string, unknown>[] = entry.lines.map((line) => ({
      company_id: device.companyId,
      entry_id: line.entryId,
      line_no: line.lineNo,
      account: line.account,
      project_id: line.projectId,
      debit: line.debit,
      credit: line.credit,
    }));
    tamper?.(lines);
    return [
      { op: 'PUT', table: 'journal_entries', id: entry.id, data: { company_id: device.companyId, document_id: id, posting_version: 1, entry_date: entry.entryDate, created_at: '2026-11-28T08:00:00.000Z' } },
      ...entry.lines.map((line, index) => ({ op: 'PUT', table: 'journal_lines', id: line.id, data: lines[index] })),
    ];
  }

  it('accepts device journal rows that match the server entry', async () => {
    const id = newId();
    const data = posted(60);
    expect((await upload([put(id, data), ...journalOps(id, data)])).json()).toEqual({ applied: 4, quarantined: 0 });
  });

  it('quarantines a device journal line that differs from the server entry and keeps the server line', async () => {
    const id = newId();
    const data = posted(61);
    const response = await upload([put(id, data), ...journalOps(id, data, (lines) => { lines[0]!.debit = '1.00'; })]);
    expect(response.json()).toEqual({ applied: 3, quarantined: 1 });
    const lineId = journalLineId(journalEntryId(id, 1), 1);
    expect(await quarantineReasons(lineId)).toEqual(['entry_mismatch']);
    const [line] = await env.db.select().from(journalLines).where(eq(journalLines.id, lineId));
    expect(line?.debit).toBe('48600.00');
  });

  it('ignores journal rows of a voucher the server held', async () => {
    const id = newId();
    const data = posted(62, { doc_date: '2026-10-20' });
    expect((await upload([put(id, data), ...journalOps(id, data)])).json()).toEqual({ applied: 3, quarantined: 1 });
    expect(await entriesOf(id)).toHaveLength(0);
  });

  it('refuses to update or delete journal rows', async () => {
    const response = await upload([
      { op: 'PATCH', table: 'journal_lines', id: newId(), data: { debit: '1.00' } },
      { op: 'DELETE', table: 'journal_entries', id: newId() },
    ]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
  });
});

describe('audit log from devices (spec 8.3)', () => {
  const auditOp = (id: string, overrides: Record<string, unknown> = {}) => ({
    op: 'PUT',
    table: 'audit_log',
    id,
    data: {
      company_id: device.companyId,
      user_id: device.userId,
      device_id: device.deviceId,
      action: 'pv.create',
      table_name: 'payment_vouchers',
      row_id: '0193a0c4-0000-7000-8000-000000000001',
      before: null,
      after: '{"amount":"10.00"}',
      device_at: '2026-11-28T08:00:00.000Z',
      server_at: null,
      ...overrides,
    },
  });

  it('appends an entry and keeps both the device time and the server time', async () => {
    const id = newId();
    expect((await upload([auditOp(id)])).json()).toEqual({ applied: 1, quarantined: 0 });
    const [row] = await env.db.select().from(auditLog).where(eq(auditLog.id, id));
    expect(row?.after).toEqual({ amount: '10.00' });
    expect(row?.deviceAt?.toISOString()).toBe('2026-11-28T08:00:00.000Z');
    expect(Date.now() - (row?.serverAt.getTime() ?? 0)).toBeLessThan(60_000);
  });

  it('is idempotent on replay and refuses a changed replay', async () => {
    const id = newId();
    await upload([auditOp(id)]);
    expect((await upload([auditOp(id)])).json()).toEqual({ applied: 1, quarantined: 0 });
    expect((await upload([auditOp(id, { after: '{"amount":"99.00"}' })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['immutable_document']);
  });

  it('refuses PATCH and DELETE on the audit log', async () => {
    const id = newId();
    await upload([auditOp(id)]);
    const response = await upload([
      { op: 'PATCH', table: 'audit_log', id, data: { action: 'pv.discard' } },
      { op: 'DELETE', table: 'audit_log', id },
    ]);
    expect(response.json()).toEqual({ applied: 0, quarantined: 2 });
    expect(await quarantineReasons(id)).toEqual(['append_only', 'append_only']);
  });

  it('refuses an entry written for another user', async () => {
    const id = newId();
    expect((await upload([auditOp(id, { user_id: seeded.users.owner })])).json()).toEqual({ applied: 0, quarantined: 1 });
    expect(await quarantineReasons(id)).toEqual(['device_mismatch']);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api test -- ingest`
Expected: FAIL. `quarantines a device journal line that differs` بيطلّع `applied: 4`، والـ audit بيطلّع `unknown_table`.

- [ ] **Step 3: اكتب `apps/api/src/ingest/journal.ts`**

```ts
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { journalEntries, journalLines, paymentVouchers, type Tx } from '@engaz/db';
import { compareMoney, toMoney } from '@engaz/domain';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';

const entryOpSchema = z.object({
  company_id: z.uuid(),
  document_id: z.uuid(),
  posting_version: z.number().int().min(1),
  entry_date: z.string(),
});

const lineOpSchema = z.object({
  company_id: z.uuid(),
  entry_id: z.uuid(),
  line_no: z.number().int().min(1),
  account: z.string(),
  project_id: z.uuid().nullish().transform((value) => value ?? null),
  debit: z.string(),
  credit: z.string(),
});

const held = (reason: 'append_only' | 'invalid_payload' | 'entry_mismatch'): ApplyResult => ({ kind: 'quarantined', reason });
const APPLIED: ApplyResult = { kind: 'applied' };

function sameMoney(a: string, b: string): boolean {
  try {
    return compareMoney(toMoney(a), toMoney(b)) === 0;
  } catch {
    return false;
  }
}

/** The server posts from the document itself; a device entry is only compared with it, never stored as given. */
export async function applyJournalEntryOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return held('append_only');
  const parsed = entryOpSchema.safeParse(op.data ?? {});
  if (!parsed.success || parsed.data.company_id !== ctx.companyId) return held('invalid_payload');
  const device = parsed.data;
  const [stored] = await tx.select().from(journalEntries).where(eq(journalEntries.id, op.id)).limit(1);
  if (stored) {
    const same = stored.documentId === device.document_id && stored.postingVersion === device.posting_version && stored.entryDate === device.entry_date;
    return same ? APPLIED : held('entry_mismatch');
  }
  const [document] = await tx.select({ status: paymentVouchers.status }).from(paymentVouchers).where(eq(paymentVouchers.id, device.document_id)).limit(1);
  // Posted on the server means its entry exists under the deterministic id; a device entry with another id differs.
  return document?.status === 'posted' ? held('entry_mismatch') : APPLIED;
}

export async function applyJournalLineOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return held('append_only');
  const parsed = lineOpSchema.safeParse(op.data ?? {});
  if (!parsed.success || parsed.data.company_id !== ctx.companyId) return held('invalid_payload');
  const device = parsed.data;
  const [stored] = await tx.select().from(journalLines).where(eq(journalLines.id, op.id)).limit(1);
  if (stored) {
    const same =
      stored.entryId === device.entry_id &&
      stored.lineNo === device.line_no &&
      stored.account === device.account &&
      stored.projectId === device.project_id &&
      sameMoney(stored.debit, device.debit) &&
      sameMoney(stored.credit, device.credit);
    return same ? APPLIED : held('entry_mismatch');
  }
  const [entry] = await tx.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.id, device.entry_id)).limit(1);
  return entry ? held('entry_mismatch') : APPLIED;
}
```

- [ ] **Step 4: اكتب `apps/api/src/ingest/audit-ops.ts`**

```ts
import { eq } from 'drizzle-orm';
import { auditLog, type Tx } from '@engaz/db';
import { auditEntryRowSchema } from '@engaz/domain';
import { sanitizeForPg } from './db-errors';
import { stableStringify } from './quarantine';
import type { ApplyResult, CrudOpInput, IngestContext } from './types';

/** Append-only (spec 8.3): PUT once; a replay must match exactly; nobody updates or deletes. */
export async function applyAuditOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  if (op.op !== 'PUT') return { kind: 'quarantined', reason: 'append_only' };
  const parsed = auditEntryRowSchema.safeParse(op.data ?? {});
  if (!parsed.success) return { kind: 'quarantined', reason: 'invalid_payload' };
  const entry = parsed.data;
  if (entry.company_id !== ctx.companyId) return { kind: 'quarantined', reason: 'company_mismatch' };
  if (entry.device_id !== ctx.deviceId || entry.user_id !== ctx.principal.userId) return { kind: 'quarantined', reason: 'device_mismatch' };
  const before = sanitizeForPg(entry.before) as Record<string, unknown> | null;
  const after = sanitizeForPg(entry.after) as Record<string, unknown> | null;
  const inserted = await tx
    .insert(auditLog)
    .values({
      id: op.id,
      companyId: ctx.companyId,
      userId: entry.user_id,
      deviceId: entry.device_id,
      action: entry.action,
      tableName: entry.table_name,
      rowId: entry.row_id,
      before,
      after,
      deviceAt: new Date(entry.device_at),
    })
    .onConflictDoNothing()
    .returning({ id: auditLog.id });
  if (inserted.length > 0) return { kind: 'applied' };
  const [stored] = await tx.select().from(auditLog).where(eq(auditLog.id, op.id)).limit(1);
  if (!stored) return { kind: 'quarantined', reason: 'id_conflict' };
  const same =
    stored.action === entry.action &&
    stored.userId === entry.user_id &&
    stored.deviceId === entry.device_id &&
    stored.tableName === entry.table_name &&
    stored.rowId === entry.row_id &&
    stableStringify(stored.before) === stableStringify(before) &&
    stableStringify(stored.after) === stableStringify(after);
  return same ? { kind: 'applied' } : { kind: 'quarantined', reason: 'immutable_document' };
}
```

- [ ] **Step 5: وصّلهم في `applyOp`**

في `apps/api/src/ingest/ingest.ts` ضيف الـ imports:
```ts
import { applyAuditOp } from './audit-ops';
import { applyJournalEntryOp, applyJournalLineOp } from './journal';
```
وبدّل `applyOp` بده:
```ts
async function applyOp(tx: Tx, ctx: IngestContext, op: CrudOpInput): Promise<ApplyResult> {
  switch (op.table) {
    case 'payment_vouchers':
      return applyVoucherOp(tx, ctx, op);
    case 'journal_entries':
      return applyJournalEntryOp(tx, ctx, op);
    case 'journal_lines':
      return applyJournalLineOp(tx, ctx, op);
    case 'audit_log':
      return applyAuditOp(tx, ctx, op);
    case 'companies':
    case 'users':
    case 'user_projects':
    case 'projects':
    case 'cash_boxes':
    case 'warehouses':
    case 'periods':
      // Center-managed data (spec 5.6): changed online through the admin API only.
      return { kind: 'quarantined', reason: 'read_only_table' };
    default:
      return { kind: 'quarantined', reason: 'unknown_table' };
  }
}
```

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/api typecheck`
Expected: `ingest.test.ts` 43 passed، وكل الملفات التانية PASS، والـ typecheck نضيف.

- [ ] **Step 7: Commit**

```bash
git add apps/api
git commit -m "feat(api): compare device journal rows with the server entry, append-only audit log ingest"
git push
```

---
### Task 15: الدخول على الجهاز: الجلسة والتوكن والمسح عن بعد

**Files:**
- Modify: `packages/db/src/client-schema.ts` (`local_session`)
- Modify: `packages/data/src/api-client.ts`، `packages/data/src/device.ts`، `packages/data/src/connector.ts`، `packages/data/src/index.ts`
- Create: `packages/data/src/session.ts`، `packages/data/src/token-manager.ts`، `packages/data/src/wipe.ts`
- Create: `packages/data/test/auth.test.ts`

**Interfaces:**
- Consumes: مسارات `/api/auth/*` و`/api/admin/*` (Tasks 8 و10)، `Principal`، `isRole`، `Role`، `DeviceKind` (`@engaz/domain`).
- Produces:
  - `api-client.ts`: الأنواع `PublicUser`، `SessionTokens`، `LoginResponse`، `RefreshResponse`، `IngestResult`، `AdminDevice`؛ و`class ApiError { status; code; body }`، و`toApiError(status, text)`؛ و`createApiClient(baseUrl, { fetchImpl? })` فيه `login`، `refresh`، `logout`، `upload`، `importSyncFile`، `listDevices`، `revokeDevice`، `createCashBox`، `setCashBoxOwner`. (`devToken` و`registerDevice` القدام فاضلين `@deprecated` لحد Task 20 عشان التطبيق وconverge يعدّوا typecheck.)
  - `device.ts`: `writeLocalDevice(tx, device)`.
  - `session.ts`: `interface LocalSession`، و`NotSignedInError`، و`writeSession`، و`saveSession`، و`getSession`، و`completeLogin(db, apiUrl, response): Promise<LocalDevice>`، و`applyRefresh(db, response)`، و`getLocalPrincipal(db): Promise<Principal>`.
  - `token-manager.ts`: `type AuthFailure = { kind: 'device_revoked'; wipe: boolean } | { kind: 'signed_out'; reason: string }`، و`interface TokenManager { getAccessToken(); setInitial(tokens); handleApiError(error): boolean }`، و`createTokenManager({ db, api, onAuthFailure, now? })`.
  - `wipe.ts`: `wipeLocalData(db)` (بيمسح الجداول المتزامنة والـ local-only وطابور الرفع).
  - `ConnectorOptions.onApiError?: (error: ApiError) => void`.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`packages/data/test/auth.test.ts`:
```ts
import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, type LoginResponse } from '../src/api-client';
import { EngazConnector } from '../src/connector';
import { getLocalDevice } from '../src/device';
import { completeLogin, getLocalPrincipal, getSession } from '../src/session';
import { createTokenManager, type AuthFailure } from '../src/token-manager';
import { createDraftVoucher } from '../src/vouchers';
import { wipeLocalData } from '../src/wipe';
import { openRegisteredDb, openTestDb, voucherInput } from './helpers';

const login: LoginResponse = {
  accessToken: 'access-1',
  accessExpiresAt: new Date(Date.now() + 900_000).toISOString(),
  refreshToken: 'refresh-1',
  refreshExpiresAt: '2099-01-01T00:00:00.000Z',
  user: {
    id: '0193a0c4-0000-7000-8000-0000000000e1',
    companyId: DEV_COMPANY_ID,
    displayName: 'م. كريم',
    role: 'engineer',
    approvalLimit: '0.00',
    projectIds: ['0193a0c4-0000-7000-8000-0000000000a1'],
  },
  device: { id: '0193a0c4-0000-7000-8000-0000000000d1', code: 'M04' },
  syncFileKeyHex: '33'.repeat(32),
};

const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status });

let db: PowerSyncDatabase | undefined;

afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe('completeLogin', () => {
  it('stores the device and the session, and builds the principal offline', async () => {
    db = await openTestDb();
    const device = await completeLogin(db, 'http://api.test', login);
    expect(device).toMatchObject({ deviceId: login.device.id, deviceCode: 'M04', syncFileKeyHex: login.syncFileKeyHex });
    expect(await getLocalPrincipal(db)).toEqual({
      userId: login.user.id,
      companyId: DEV_COMPANY_ID,
      deviceId: login.device.id,
      role: 'engineer',
      projectIds: login.user.projectIds,
      approvalLimit: '0.00',
    });
    expect((await getSession(db))?.apiUrl).toBe('http://api.test');
  });
});

describe('token manager', () => {
  it('reuses a valid access token and refreshes once, for concurrent callers, near expiry', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      json(200, { ...login, accessToken: 'access-2', refreshToken: 'refresh-2', accessExpiresAt: new Date(Date.now() + 900_000).toISOString() }),
    );
    let clock = Date.now();
    const tokens = createTokenManager({ db, api: createApiClient('http://api.test', { fetchImpl }), onAuthFailure: () => undefined, now: () => clock });
    tokens.setInitial(login);
    expect(await tokens.getAccessToken()).toBe('access-1');
    expect(fetchImpl).not.toHaveBeenCalled();
    clock += 850_000;
    expect(await Promise.all([tokens.getAccessToken(), tokens.getAccessToken()])).toEqual(['access-2', 'access-2']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((await getSession(db))?.refreshToken).toBe('refresh-2');
  });

  it('reports a revoked device with its wipe flag (A6)', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', { fetchImpl: async () => json(403, { error: 'device_revoked', wipe: true }) });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toBeInstanceOf(ApiError);
    expect(failures).toEqual([{ kind: 'device_revoked', wipe: true }]);
  });

  it('signs out when the refresh token is refused', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', { fetchImpl: async () => json(401, { error: 'invalid_refresh' }) });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toThrow('HTTP 401: invalid_refresh');
    expect(failures).toEqual([{ kind: 'signed_out', reason: 'invalid_refresh' }]);
  });

  it('stays quiet when the network is down, so offline work goes on', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const failures: AuthFailure[] = [];
    const api = createApiClient('http://api.test', {
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => failures.push(failure) });
    await expect(tokens.getAccessToken()).rejects.toThrow('fetch failed');
    expect(failures).toEqual([]);
  });
});

describe('api client', () => {
  it('turns error bodies into ApiError and accepts an empty 204', async () => {
    const api = createApiClient('http://api.test', {
      fetchImpl: async (input) => (String(input).endsWith('/logout') ? json(204, null) : json(429, { error: 'too_many_attempts', retryAfterSeconds: 900 })),
    });
    await expect(api.logout('r', 'd')).resolves.toEqual({});
    const error = await api.login('x@engaz.test', 'p', { kind: 'web' }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 429, code: 'too_many_attempts', body: { retryAfterSeconds: 900 } });
  });
});

describe('connector', () => {
  it('reports an upload refusal to the session layer and keeps the transaction queued', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const seen: ApiError[] = [];
    const connector = new EngazConnector({
      apiUrl: 'http://api.test',
      powersyncUrl: 'http://ps.test',
      getToken: async () => 't',
      getDeviceId: async () => 'd',
      fetchImpl: async () => json(403, { error: 'device_revoked', wipe: true }),
      onApiError: (error) => seen.push(error),
    });
    await expect(connector.uploadData(db)).rejects.toThrow('HTTP 403');
    expect(seen.map((error) => [error.code, error.body.wipe])).toEqual([['device_revoked', true]]);
    expect(await db.getNextCrudTransaction()).not.toBeNull();
  });
});

describe('wipeLocalData', () => {
  it('removes synced rows, pending uploads and local-only tables', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    await db.execute("INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, 2026, 11, 'open')", [newId(), DEV_COMPANY_ID]);
    await wipeLocalData(db);
    expect((await db.get<{ n: number }>('SELECT count(*) AS n FROM periods')).n).toBe(0);
    expect((await db.getUploadQueueStats()).count).toBe(0);
    expect(await getLocalDevice(db)).toBeNull();
    expect(await getSession(db)).toBeNull();
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/data test -- auth`
Expected: FAIL بـ `Failed to load url ../src/session`.

- [ ] **Step 3: جدول الجلسة على الجهاز**

في `packages/db/src/client-schema.ts` ضيف بعد `local_device`:
```ts
/** Never uploaded: the signed-in user's last known profile and the refresh token, inside the encrypted database. */
const local_session = new Table(
  {
    user_id: column.text,
    company_id: column.text,
    role: column.text,
    display_name: column.text,
    approval_limit: column.text,
    project_ids: column.text,
    refresh_token: column.text,
    refresh_expires_at: column.text,
    api_url: column.text,
  },
  { localOnly: true },
);
```
وبدّل:
```ts
export const LOCAL_ONLY_TABLES = ['local_counters', 'local_device', 'local_session'] as const;
```
وضيف `local_session` في آخر `clientTables`.

- [ ] **Step 4: اكتب `packages/data/src/api-client.ts`**

```ts
import type { DeviceKind, Role } from '@engaz/domain';
import type { CrudOp } from '@engaz/sync';

export interface PublicUser {
  id: string;
  companyId: string;
  displayName: string;
  role: Role;
  approvalLimit: string | null;
  projectIds: string[];
}

export interface SessionTokens {
  accessToken: string;
  accessExpiresAt: string;
  refreshToken: string;
  refreshExpiresAt: string;
}

export interface LoginResponse extends SessionTokens {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
}

export interface RefreshResponse extends SessionTokens {
  user: PublicUser;
}

export interface IngestResult {
  applied: number;
  quarantined: number;
}

export interface AdminDevice {
  id: string;
  code: string;
  kind: string;
  userId: string;
  displayName: string;
  revokedAt: string | null;
  revokedReason: string | null;
  wipeRequested: boolean;
  lastSeenAt: string | null;
}

/** @deprecated M0 registration shape; removed in Task 20. */
export interface DeviceRegistration {
  deviceId: string;
  code: string;
  companyId: string;
  syncFileKeyHex: string;
}

export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown>,
  ) {
    super(`HTTP ${status}: ${code}`);
  }
}

export function toApiError(status: number, text: string): ApiError {
  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as Record<string, unknown>;
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  return new ApiError(status, typeof body.error === 'string' ? body.error : 'http_error', body);
}

type Method = 'GET' | 'POST' | 'PUT';

export function createApiClient(baseUrl: string, options: { devSecret?: string | null; fetchImpl?: typeof fetch } = {}) {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));

  async function send<T>(method: Method, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
    const response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) throw toApiError(response.status, text);
    return (text ? JSON.parse(text) : {}) as T;
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  return {
    login: (identifier: string, password: string, device: { kind: DeviceKind; deviceId?: string }) =>
      send<LoginResponse>('POST', '/api/auth/login', { identifier, password, device }),
    refresh: (refreshToken: string, deviceId: string) => send<RefreshResponse>('POST', '/api/auth/refresh', { refreshToken, deviceId }),
    logout: (refreshToken: string, deviceId: string) => send<Record<string, never>>('POST', '/api/auth/logout', { refreshToken, deviceId }),
    upload: (token: string, deviceId: string, ops: CrudOp[]) => send<IngestResult>('POST', '/api/sync/upload', { deviceId, ops }, bearer(token)),
    importSyncFile: (token: string, file: string) => send<IngestResult>('POST', '/api/sync/import-file', { file }, bearer(token)),
    listDevices: (token: string) => send<{ devices: AdminDevice[] }>('GET', '/api/admin/devices', undefined, bearer(token)),
    revokeDevice: (token: string, deviceId: string, wipe: boolean) =>
      send<{ revoked: boolean; wipe: boolean }>('POST', `/api/admin/devices/${deviceId}/revoke`, { wipe }, bearer(token)),
    createCashBox: (token: string, input: { name: string; kind: 'cash' | 'bank' | 'custody'; accountCode: string; projectId?: string | null }) =>
      send<{ id: string }>('POST', '/api/admin/cash-boxes', input, bearer(token)),
    setCashBoxOwner: (token: string, cashBoxId: string, deviceId: string) =>
      send<{ id: string; ownerDeviceId: string; ownerUserId: string }>('PUT', `/api/admin/cash-boxes/${cashBoxId}/owner`, { deviceId }, bearer(token)),
    /** @deprecated M0 dev token; removed in Task 20. */
    async devToken(userId: string, companyId: string): Promise<string> {
      const headers: Record<string, string> = options.devSecret ? { 'x-dev-secret': options.devSecret } : {};
      return (await send<{ token: string }>('POST', '/api/dev/token', { userId, companyId }, headers)).token;
    },
    /** @deprecated M0 registration; removed in Task 20. */
    registerDevice: (token: string, kind: DeviceKind) => send<DeviceRegistration>('POST', '/api/devices/register', { kind }, bearer(token)),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
```

- [ ] **Step 5: الجلسة والتوكن والمسح**

في `packages/data/src/device.ts` غيّر الـ import وبدّل `saveLocalDevice` بالاتنين دول:
```ts
import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
```
```ts
export async function writeLocalDevice(tx: Transaction, device: LocalDevice): Promise<void> {
  await tx.execute('DELETE FROM local_device');
  await tx.execute(
    'INSERT INTO local_device (id, device_id, device_code, company_id, user_id, sync_file_key_hex) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), device.deviceId, device.deviceCode, device.companyId, device.userId, device.syncFileKeyHex],
  );
}

export async function saveLocalDevice(db: AbstractPowerSyncDatabase, device: LocalDevice): Promise<void> {
  await db.writeTransaction((tx) => writeLocalDevice(tx, device));
}
```

`packages/data/src/session.ts`:
```ts
import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import { isRole, newId, type Principal, type Role } from '@engaz/domain';
import type { LoginResponse, RefreshResponse } from './api-client';
import { requireLocalDevice, writeLocalDevice, type LocalDevice } from './device';

export interface LocalSession {
  userId: string;
  companyId: string;
  role: Role;
  displayName: string;
  approvalLimit: string | null;
  projectIds: string[];
  refreshToken: string;
  refreshExpiresAt: string;
  /** The API this session belongs to; a different API_URL at startup means a server change, so wipe and log in again. */
  apiUrl: string;
}

export class NotSignedInError extends Error {
  override name = 'NotSignedInError';
}

interface LocalSessionRow {
  user_id: string;
  company_id: string;
  role: string;
  display_name: string;
  approval_limit: string | null;
  project_ids: string;
  refresh_token: string;
  refresh_expires_at: string;
  api_url: string;
}

export async function writeSession(tx: Transaction, session: LocalSession): Promise<void> {
  await tx.execute('DELETE FROM local_session');
  await tx.execute(
    `INSERT INTO local_session (id, user_id, company_id, role, display_name, approval_limit, project_ids, refresh_token, refresh_expires_at, api_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      newId(),
      session.userId,
      session.companyId,
      session.role,
      session.displayName,
      session.approvalLimit,
      JSON.stringify(session.projectIds),
      session.refreshToken,
      session.refreshExpiresAt,
      session.apiUrl,
    ],
  );
}

export async function saveSession(db: AbstractPowerSyncDatabase, session: LocalSession): Promise<void> {
  await db.writeTransaction((tx) => writeSession(tx, session));
}

export async function getSession(db: AbstractPowerSyncDatabase): Promise<LocalSession | null> {
  const row = await db.getOptional<LocalSessionRow>(
    'SELECT user_id, company_id, role, display_name, approval_limit, project_ids, refresh_token, refresh_expires_at, api_url FROM local_session LIMIT 1',
  );
  if (!row || !isRole(row.role)) return null;
  return {
    userId: row.user_id,
    companyId: row.company_id,
    role: row.role,
    displayName: row.display_name,
    approvalLimit: row.approval_limit,
    projectIds: JSON.parse(row.project_ids) as string[],
    refreshToken: row.refresh_token,
    refreshExpiresAt: row.refresh_expires_at,
    apiUrl: row.api_url,
  };
}

/** The first, online login on this installation (spec 5.12): device and session are stored together. */
export async function completeLogin(db: AbstractPowerSyncDatabase, apiUrl: string, response: LoginResponse): Promise<LocalDevice> {
  const device: LocalDevice = {
    deviceId: response.device.id,
    deviceCode: response.device.code,
    companyId: response.user.companyId,
    userId: response.user.id,
    syncFileKeyHex: response.syncFileKeyHex,
  };
  await db.writeTransaction(async (tx) => {
    await writeLocalDevice(tx, device);
    await writeSession(tx, {
      userId: response.user.id,
      companyId: response.user.companyId,
      role: response.user.role,
      displayName: response.user.displayName,
      approvalLimit: response.user.approvalLimit,
      projectIds: response.user.projectIds,
      refreshToken: response.refreshToken,
      refreshExpiresAt: response.refreshExpiresAt,
      apiUrl,
    });
  });
  return device;
}

/** Keeps the rotated refresh token and the latest role, limit and projects the server sent (A15). */
export async function applyRefresh(db: AbstractPowerSyncDatabase, response: RefreshResponse): Promise<void> {
  await db.execute(
    'UPDATE local_session SET refresh_token = ?, refresh_expires_at = ?, role = ?, display_name = ?, approval_limit = ?, project_ids = ?',
    [response.refreshToken, response.refreshExpiresAt, response.user.role, response.user.displayName, response.user.approvalLimit, JSON.stringify(response.user.projectIds)],
  );
}

/** Who is acting on this device, offline: the last profile the server sent. Ingest re-checks everything on upload. */
export async function getLocalPrincipal(db: AbstractPowerSyncDatabase): Promise<Principal> {
  const [device, session] = await Promise.all([requireLocalDevice(db), getSession(db)]);
  if (!session) throw new NotSignedInError('This installation has no signed-in user');
  return {
    userId: session.userId,
    companyId: session.companyId,
    deviceId: device.deviceId,
    role: session.role,
    projectIds: session.projectIds,
    approvalLimit: session.approvalLimit,
  };
}
```

`packages/data/src/token-manager.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ApiError, type ApiClient } from './api-client';
import { requireLocalDevice } from './device';
import { applyRefresh, getSession, NotSignedInError } from './session';

export type AuthFailure = { kind: 'device_revoked'; wipe: boolean } | { kind: 'signed_out'; reason: string };

export interface TokenManager {
  /** A valid access token; refreshes (once, for all concurrent callers) when less than a minute is left. */
  getAccessToken(): Promise<string>;
  setInitial(tokens: { accessToken: string; accessExpiresAt: string }): void;
  /** Reacts to an API refusal; returns true when it was an auth failure the app must act on. */
  handleApiError(error: unknown): boolean;
}

export interface TokenManagerOptions {
  db: AbstractPowerSyncDatabase;
  api: ApiClient;
  onAuthFailure: (failure: AuthFailure) => void;
  now?: () => number;
}

const REFRESH_MARGIN_MS = 60_000;

export function createTokenManager(options: TokenManagerOptions): TokenManager {
  const now = options.now ?? Date.now;
  let access: { token: string; expiresAt: number } | null = null;
  let inflight: Promise<string> | null = null;

  function handleApiError(error: unknown): boolean {
    if (!(error instanceof ApiError)) return false; // offline or a server fault: keep working, retry later
    if (error.status === 403 && error.code === 'device_revoked') {
      options.onAuthFailure({ kind: 'device_revoked', wipe: error.body.wipe === true });
      return true;
    }
    if ((error.status === 403 && (error.code === 'device_not_found' || error.code === 'user_disabled')) || (error.status === 401 && error.code === 'invalid_refresh')) {
      options.onAuthFailure({ kind: 'signed_out', reason: error.code });
      return true;
    }
    return false;
  }

  async function refreshNow(): Promise<string> {
    const [device, session] = await Promise.all([requireLocalDevice(options.db), getSession(options.db)]);
    if (!session) {
      options.onAuthFailure({ kind: 'signed_out', reason: 'no_session' });
      throw new NotSignedInError('No session to refresh');
    }
    try {
      const response = await options.api.refresh(session.refreshToken, device.deviceId);
      await applyRefresh(options.db, response);
      access = { token: response.accessToken, expiresAt: Date.parse(response.accessExpiresAt) };
      return response.accessToken;
    } catch (error) {
      handleApiError(error);
      throw error;
    }
  }

  return {
    setInitial(tokens) {
      access = { token: tokens.accessToken, expiresAt: Date.parse(tokens.accessExpiresAt) };
    },
    async getAccessToken() {
      if (access && access.expiresAt - now() > REFRESH_MARGIN_MS) return access.token;
      inflight ??= refreshNow().finally(() => {
        inflight = null;
      });
      return inflight;
    },
    handleApiError,
  };
}
```

`packages/data/src/wipe.ts`:
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';

/**
 * Spec 5.12 remote wipe and sign-out: deletes synced rows, the upload queue and every local-only table
 * (device, session, counters, PIN). The app then forgets the database key, so the file cannot be read again.
 */
export async function wipeLocalData(db: AbstractPowerSyncDatabase): Promise<void> {
  await db.disconnectAndClear({ clearLocal: true });
}
```

في `packages/data/src/connector.ts` غيّر الـ imports و`ConnectorOptions` وفرع الخطأ في `uploadData`:
```ts
import type { AbstractPowerSyncDatabase, PowerSyncBackendConnector, PowerSyncCredentials } from '@powersync/common';
import { toApiError, type ApiError } from './api-client';
import { toCrudOps } from './crud';

export interface ConnectorOptions {
  apiUrl: string;
  powersyncUrl: string;
  getToken: () => Promise<string>;
  getDeviceId: () => Promise<string>;
  fetchImpl?: typeof fetch;
  /** Called with every refusal, so the session layer can react to device_revoked (wipe) or user_disabled. */
  onApiError?: (error: ApiError) => void;
}
```
```ts
    // The API stores or quarantines every op and answers 2xx; anything else is transient, so PowerSync retries.
    if (!response.ok) {
      const text = await response.text();
      this.options.onApiError?.(toApiError(response.status, text));
      throw new Error(`Upload failed with HTTP ${response.status}: ${text.slice(0, 500)}`);
    }
```

`packages/data/src/index.ts`:
```ts
export * from './api-client';
export * from './connector';
export * from './crud';
export * from './device';
export * from './export';
export * from './queries';
export * from './session';
export * from './token-manager';
export * from './vouchers';
export * from './wipe';
```

- [ ] **Step 6: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test -- schema && pnpm --filter @engaz/data test && pnpm typecheck`
Expected: db schema 2 passed، و`auth.test.ts` 8 passed، والاختبارات القديمة (connector وvouchers) PASS، والـ typecheck نضيف في كل الحزم ومنها `apps/app` و`tools/spike`.

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/client-schema.ts packages/data
git commit -m "feat(data): device login session, single-flight token refresh, remote wipe hooks"
git push
```

---

### Task 16: الـ PIN ومفتاح داتابيز الويب ورا الـ PIN

**Files:**
- Modify: `packages/data/package.json`، `packages/db/src/client-schema.ts` (`local_auth`)
- Create: `packages/data/src/pin.ts`، `packages/data/src/key-wrap.ts`، `packages/data/test/pin.test.ts`
- Modify: `packages/data/src/index.ts`

**Interfaces:**
- Consumes: `newId` (`@engaz/domain`)، `toHex`، `fromHex` (`@engaz/sync`).
- Produces:
  - `pin.ts`: `PIN_LENGTH = 6`، `PIN_MAX_ATTEMPTS = 5`، `interface PinKdfParams { t; m; p }`، `PIN_KDF = { t: 2, m: 19456, p: 1 }`، `isAcceptablePin(pin)`، `class WeakPinError`، `derivePinKey(pin, salt, params?)`، `setPin(db, pin, params?)`، `type PinCheck`، `verifyPin(db, pin)`، `hasPin(db)`، `unlockPinAfterPasswordLogin(db)`.
  - `key-wrap.ts`: `interface WrappedDbKey { v: 1; kdf; salt; iv; data; failedAttempts }`، `type UnwrapResult = { ok: true; dbKeyHex; next } | { ok: false; locked: boolean; attemptsLeft: number; next }`، `wrapDbKey(dbKeyHex, pin, params?)`، `unwrapDbKey(wrapped, pin)`.

- [ ] **Step 1: ضيف التبعيات وجدول الـ PIN**

Run: `pnpm --filter @engaz/data add @noble/hashes@^2.4.0 @noble/ciphers@^2.4.0`
Expected: الاتنين في `dependencies` بتوع `packages/data` (JS صافي، شغالين على Hermes والويب وNode، ومن غير build scripts).

في `packages/db/src/client-schema.ts` ضيف بعد `local_session`:
```ts
/** Never uploaded: the salted argon2id hash of the PIN (spec 5.12) and its attempt counter, inside the encrypted database. */
const local_auth = new Table(
  { pin_hash: column.text, pin_salt: column.text, kdf: column.text, failed_attempts: column.integer, locked: column.integer },
  { localOnly: true },
);
```
وبدّل:
```ts
export const LOCAL_ONLY_TABLES = ['local_counters', 'local_device', 'local_session', 'local_auth'] as const;
```
وضيف `local_auth` في آخر `clientTables`.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`packages/data/test/pin.test.ts`:
```ts
import type { PowerSyncDatabase } from '@powersync/node';
import { afterEach, describe, expect, it } from 'vitest';
import { unwrapDbKey, wrapDbKey } from '../src/key-wrap';
import { hasPin, isAcceptablePin, PIN_KDF, setPin, unlockPinAfterPasswordLogin, verifyPin, WeakPinError } from '../src/pin';
import { openTestDb } from './helpers';

/** Production params cost ~19 MiB per guess; tests use the smallest valid ones. */
const TEST_KDF = { t: 1, m: 64, p: 1 };
const DB_KEY = 'ab'.repeat(32);

let db: PowerSyncDatabase | undefined;

afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe('PIN (A4, A5)', () => {
  it('accepts six digits and rejects weak PINs', () => {
    expect(isAcceptablePin('482917')).toBe(true);
    for (const weak of ['000000', '111111', '123456', '654321', '12345', '1234567', 'abcdef']) expect(isAcceptablePin(weak), weak).toBe(false);
  });

  it('verifies the right PIN and counts wrong ones', async () => {
    db = await openTestDb();
    expect(await hasPin(db)).toBe(false);
    await expect(setPin(db, '123456', TEST_KDF)).rejects.toBeInstanceOf(WeakPinError);
    await setPin(db, '482917', TEST_KDF);
    expect(await hasPin(db)).toBe(true);
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: false, attemptsLeft: 4 });
    expect(await verifyPin(db, '482917')).toEqual({ ok: true });
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: false, attemptsLeft: 4 });
  });

  it('locks after five wrong PINs until an online password login', async () => {
    db = await openTestDb();
    await setPin(db, '482917', TEST_KDF);
    for (let i = 0; i < 4; i += 1) await verifyPin(db, '000001');
    expect(await verifyPin(db, '000001')).toEqual({ ok: false, locked: true });
    expect(await verifyPin(db, '482917')).toEqual({ ok: false, locked: true });
    await unlockPinAfterPasswordLogin(db);
    expect(await verifyPin(db, '482917')).toEqual({ ok: true });
  });

  it('stores only a salted hash, never the PIN', async () => {
    db = await openTestDb();
    await setPin(db, '482917', TEST_KDF);
    const row = await db.get<{ pin_hash: string; pin_salt: string }>('SELECT pin_hash, pin_salt FROM local_auth');
    expect(row.pin_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.pin_salt).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(row)).not.toContain('482917');
  });

  it('uses the OWASP minimum argon2id parameters in production', () => {
    expect(PIN_KDF).toEqual({ t: 2, m: 19_456, p: 1 });
  });
});

describe('web database key behind the PIN (A16)', () => {
  it('round-trips the key with the right PIN', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    expect(await unwrapDbKey(wrapped, '482917')).toEqual({ ok: true, dbKeyHex: DB_KEY, next: { ...wrapped, failedAttempts: 0 } });
  });

  it('counts wrong PINs and locks after five', async () => {
    let wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    for (let i = 1; i <= 4; i += 1) {
      const result = await unwrapDbKey(wrapped, '000001');
      expect(result).toMatchObject({ ok: false, locked: false, attemptsLeft: 5 - i });
      wrapped = result.next;
    }
    const last = await unwrapDbKey(wrapped, '000001');
    expect(last).toMatchObject({ ok: false, locked: true, attemptsLeft: 0 });
    expect(await unwrapDbKey(last.next, '482917')).toMatchObject({ ok: false, locked: true });
  });

  it('fails on a tampered blob', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    const flipped = { ...wrapped, data: (wrapped.data[0] === '0' ? '1' : '0') + wrapped.data.slice(1) };
    expect(await unwrapDbKey(flipped, '482917')).toMatchObject({ ok: false });
  });

  it('never stores the raw key', async () => {
    const wrapped = await wrapDbKey(DB_KEY, '482917', TEST_KDF);
    expect(JSON.stringify(wrapped)).not.toContain(DB_KEY);
  });
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/data test -- pin`
Expected: FAIL بـ `Failed to load url ../src/key-wrap`.

- [ ] **Step 4: اكتب الكود**

`packages/data/src/pin.ts`:
```ts
import { argon2idAsync } from '@noble/hashes/argon2.js';
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { newId } from '@engaz/domain';
import { fromHex, toHex } from '@engaz/sync';

export const PIN_LENGTH = 6;
export const PIN_MAX_ATTEMPTS = 5;

export interface PinKdfParams {
  t: number;
  m: number;
  p: number;
}

/** OWASP minimum for argon2id: 19 MiB, 2 passes, 1 lane. Pure JS, so it runs the same on Hermes, the web and Node. */
export const PIN_KDF: PinKdfParams = { t: 2, m: 19_456, p: 1 };

export class WeakPinError extends Error {
  override name = 'WeakPinError';
}

/** A4: six digits, not one repeated digit, not a straight run up or down. */
export function isAcceptablePin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return false;
  if (/^(\d)\1{5}$/.test(pin)) return false;
  const digits = [...pin].map(Number);
  const steps = digits.slice(1).map((digit, index) => digit - digits[index]!);
  return !(steps.every((step) => step === 1) || steps.every((step) => step === -1));
}

export async function derivePinKey(pin: string, salt: Uint8Array, params: PinKdfParams = PIN_KDF): Promise<Uint8Array> {
  return argon2idAsync(new TextEncoder().encode(pin), salt, { t: params.t, m: params.m, p: params.p, dkLen: 32 });
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function setPin(db: AbstractPowerSyncDatabase, pin: string, params: PinKdfParams = PIN_KDF): Promise<void> {
  if (!isAcceptablePin(pin)) throw new WeakPinError('The PIN must be 6 digits, not repeated and not sequential');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinKey(pin, salt, params);
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM local_auth');
    await tx.execute('INSERT INTO local_auth (id, pin_hash, pin_salt, kdf, failed_attempts, locked) VALUES (?, ?, ?, ?, 0, 0)', [
      newId(),
      toHex(hash),
      toHex(salt),
      JSON.stringify(params),
    ]);
  });
}

export type PinCheck = { ok: true } | { ok: false; locked: false; attemptsLeft: number } | { ok: false; locked: true };

interface LocalAuthRow {
  id: string;
  pin_hash: string;
  pin_salt: string;
  kdf: string;
  failed_attempts: number;
  locked: number;
}

export async function verifyPin(db: AbstractPowerSyncDatabase, pin: string): Promise<PinCheck> {
  const row = await db.getOptional<LocalAuthRow>('SELECT id, pin_hash, pin_salt, kdf, failed_attempts, locked FROM local_auth LIMIT 1');
  if (!row) throw new Error('No PIN is set on this device');
  if (row.locked) return { ok: false, locked: true };
  const candidate = await derivePinKey(pin, fromHex(row.pin_salt), JSON.parse(row.kdf) as PinKdfParams);
  if (equalBytes(candidate, fromHex(row.pin_hash))) {
    await db.execute('UPDATE local_auth SET failed_attempts = 0 WHERE id = ?', [row.id]);
    return { ok: true };
  }
  const failed = row.failed_attempts + 1;
  const locked = failed >= PIN_MAX_ATTEMPTS;
  await db.execute('UPDATE local_auth SET failed_attempts = ?, locked = ? WHERE id = ?', [failed, locked ? 1 : 0, row.id]);
  return locked ? { ok: false, locked: true } : { ok: false, locked: false, attemptsLeft: PIN_MAX_ATTEMPTS - failed };
}

export async function hasPin(db: AbstractPowerSyncDatabase): Promise<boolean> {
  return (await db.getOptional<{ id: string }>('SELECT id FROM local_auth LIMIT 1')) !== null;
}

/** A5 on native: an online password login proves the user again, so the locked PIN works again. */
export async function unlockPinAfterPasswordLogin(db: AbstractPowerSyncDatabase): Promise<void> {
  await db.execute('UPDATE local_auth SET failed_attempts = 0, locked = 0');
}
```

`packages/data/src/key-wrap.ts`:
```ts
import { gcm } from '@noble/ciphers/aes.js';
import { fromHex, toHex } from '@engaz/sync';
import { derivePinKey, isAcceptablePin, PIN_KDF, PIN_MAX_ATTEMPTS, WeakPinError, type PinKdfParams } from './pin';

/** What the web keeps in localStorage: the database key wrapped by an argon2id key from the PIN, never the key itself. */
export interface WrappedDbKey {
  v: 1;
  kdf: PinKdfParams;
  salt: string;
  iv: string;
  data: string;
  failedAttempts: number;
}

export type UnwrapResult =
  | { ok: true; dbKeyHex: string; next: WrappedDbKey }
  | { ok: false; locked: boolean; attemptsLeft: number; next: WrappedDbKey };

const AAD = new TextEncoder().encode('engaz-db-key-v1');

export async function wrapDbKey(dbKeyHex: string, pin: string, params: PinKdfParams = PIN_KDF): Promise<WrappedDbKey> {
  if (!isAcceptablePin(pin)) throw new WeakPinError('The PIN must be 6 digits, not repeated and not sequential');
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const kek = await derivePinKey(pin, salt, params);
  const data = gcm(kek, iv, AAD).encrypt(fromHex(dbKeyHex));
  return { v: 1, kdf: params, salt: toHex(salt), iv: toHex(iv), data: toHex(data), failedAttempts: 0 };
}

/** The caller stores `next` back, so the attempt counter survives a reload. A5: five failures lock the key for good. */
export async function unwrapDbKey(wrapped: WrappedDbKey, pin: string): Promise<UnwrapResult> {
  if (wrapped.failedAttempts >= PIN_MAX_ATTEMPTS) return { ok: false, locked: true, attemptsLeft: 0, next: wrapped };
  try {
    const kek = await derivePinKey(pin, fromHex(wrapped.salt), wrapped.kdf);
    const key = gcm(kek, fromHex(wrapped.iv), AAD).decrypt(fromHex(wrapped.data));
    return { ok: true, dbKeyHex: toHex(key), next: { ...wrapped, failedAttempts: 0 } };
  } catch {
    const next = { ...wrapped, failedAttempts: wrapped.failedAttempts + 1 };
    const attemptsLeft = Math.max(0, PIN_MAX_ATTEMPTS - next.failedAttempts);
    return { ok: false, locked: attemptsLeft === 0, attemptsLeft, next };
  }
}
```

ضيف في `packages/data/src/index.ts`:
```ts
export * from './key-wrap';
export * from './pin';
```

- [ ] **Step 5: شغّل الاختبارات**

Run: `pnpm --filter @engaz/data test && pnpm --filter @engaz/db test -- schema && pnpm typecheck`
Expected: `pin.test.ts` 9 passed، وباقي data PASS، وdb schema PASS، والـ typecheck نضيف.

- [ ] **Step 6: Commit**

```bash
git add packages/data packages/db/src/client-schema.ts pnpm-lock.yaml
git commit -m "feat(data): offline PIN with argon2id and lockout, web database key wrapped by the PIN"
git push
```

---

### Task 17: السندات على الجهاز: rev والإلغاء وسجل التعديلات والصلاحيات

**Files:**
- Create: `packages/data/src/audit.ts`
- Modify: `packages/data/src/vouchers.ts` (الملف كله)، `packages/data/src/queries.ts`، `packages/data/src/index.ts`
- Modify: `packages/data/test/helpers.ts` (الملف كله)، `packages/data/test/vouchers.test.ts` (الملف كله)
- Modify: `apps/app/app/index.tsx`، `tools/spike/src/converge.ts` (تعديل صغير عشان الـ typecheck؛ converge بيتكتب من جديد في Task 19 والتطبيق في Task 20)

**Interfaces:**
- Consumes: `paymentVoucherRowSchema`، `auditEntryRowSchema` (Task 3)، `voucherWriteDenial`، `can`، `CashBoxRef`، `Principal` (Task 2)، `counterKey` (Task 1)، `getLocalPrincipal` (Task 15).
- Produces:
  - `audit.ts`: `interface DeviceAuditEntry { action; tableName; rowId; before; after }`، و`recordAudit(tx, principal, entry, now?)`.
  - `vouchers.ts`: `interface DraftVoucherInput { docDate; amount; cashBoxId; expenseAccount; projectId; memo }`، و`createDraftVoucher(db, input, now?)`، و`updateDraftVoucher(db, id, patch)`، و`discardDraftVoucher(db, id)`، و`finalizeVoucher(db, id, hooks?, now?)`، والأخطاء `PeriodClosedError`، `PermissionDeniedError { reason }`، `InvalidVoucherError { issues }`، `NotDraftError`.
  - `queries.ts`: `VOUCHERS_SQL` بيستبعد `discarded`، و`VoucherListRow` فيه `project_id` و`cash_box_id`، و`MY_CASH_BOXES_SQL` و`CashBoxListRow`.
  - test helpers: `TEST_DEVICE_ID`، `TEST_USER_ID`، `TEST_CASH_BOX_ID`، `TEST_PROJECT_ID`، `openTestDb(dir?)`، `openRegisteredDb(codeOrOptions?)`، `voucherInput`.

- [ ] **Step 1: اكتب helpers الاختبار**

`packages/data/test/helpers.ts` (الملف كله):
```ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase } from '@powersync/node';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, type Role } from '@engaz/domain';
import { saveLocalDevice } from '../src/device';
import { saveSession } from '../src/session';

export const TEST_DEVICE_ID = '0193a0c4-0000-7000-8000-0000000000d1';
export const TEST_USER_ID = '0193a0c4-0000-7000-8000-0000000000e1';
export const TEST_CASH_BOX_ID = '0193a0c4-0000-7000-8000-0000000000b1';
export const TEST_PROJECT_ID = '0193a0c4-0000-7000-8000-0000000000a1';

export async function openTestDb(dir: string = mkdtempSync(join(tmpdir(), 'engaz-ps-'))): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: 'test.db', dbLocation: dir } });
  await db.init();
  return db;
}

export interface RegisteredDbOptions {
  deviceCode?: string;
  role?: Role;
  projectIds?: string[];
  dir?: string;
  /** Owner device of the seeded cash box; null = no owner. Defaults to this device. */
  cashBoxOwner?: string | null;
}

/** A signed-in device (default: a treasurer) with one synced cash box it owns. */
export async function openRegisteredDb(codeOrOptions: string | RegisteredDbOptions = {}): Promise<PowerSyncDatabase> {
  const options: RegisteredDbOptions = typeof codeOrOptions === 'string' ? { deviceCode: codeOrOptions } : codeOrOptions;
  const db = await openTestDb(options.dir);
  await saveLocalDevice(db, {
    deviceId: TEST_DEVICE_ID,
    deviceCode: options.deviceCode ?? 'M01',
    companyId: DEV_COMPANY_ID,
    userId: TEST_USER_ID,
    syncFileKeyHex: '22'.repeat(32),
  });
  await saveSession(db, {
    userId: TEST_USER_ID,
    companyId: DEV_COMPANY_ID,
    role: options.role ?? 'treasurer',
    displayName: 'tester',
    approvalLimit: '0.00',
    projectIds: options.projectIds ?? [],
    refreshToken: 'refresh-1',
    refreshExpiresAt: '2099-01-01T00:00:00.000Z',
    apiUrl: 'http://api.test',
  });
  const owner = options.cashBoxOwner === undefined ? TEST_DEVICE_ID : options.cashBoxOwner;
  await db.execute(
    'INSERT INTO cash_boxes (id, company_id, name, kind, account_code, project_id, owner_device_id, owner_user_id, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?)',
    [TEST_CASH_BOX_ID, DEV_COMPANY_ID, 'خزنة الموقع', 'cash', '1101-SITE', owner, owner === null ? null : TEST_USER_ID, '2026-11-01T00:00:00.000Z'],
  );
  // The server sends cash boxes down; drop this local insert from the upload queue so tests see only their own writes.
  const seeded = await db.getNextCrudTransaction();
  await seeded?.complete();
  return db;
}

export const voucherInput = {
  docDate: '2026-11-28',
  amount: '48600',
  cashBoxId: TEST_CASH_BOX_ID,
  expenseAccount: '5201-LABOR',
  projectId: null,
  memo: 'يوميات',
};
```

- [ ] **Step 2: اكتب الاختبار الفاشل**

`packages/data/test/vouchers.test.ts` (الملف كله):
```ts
import type { PowerSyncDatabase } from '@powersync/node';
import { DEV_COMPANY_ID, newId } from '@engaz/domain';
import { decryptSyncFile } from '@engaz/sync';
import { afterEach, describe, expect, it } from 'vitest';
import { requireLocalDevice, saveLocalDevice } from '../src/device';
import { buildSyncFile, exportPendingOps, SyncFileTooLargeError } from '../src/export';
import { trialBalance, VOUCHERS_SQL } from '../src/queries';
import {
  createDraftVoucher,
  discardDraftVoucher,
  finalizeVoucher,
  InvalidVoucherError,
  NotDraftError,
  PeriodClosedError,
  PermissionDeniedError,
  updateDraftVoucher,
} from '../src/vouchers';
import { openRegisteredDb, TEST_PROJECT_ID, voucherInput } from './helpers';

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

  it('leaves no gap when finalizing throws midway', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    const crash = () => {
      throw new Error('simulated crash');
    };
    await expect(finalizeVoucher(db, id, { afterCounterIncrement: crash })).rejects.toThrow('simulated crash');
    expect((await db.get<{ status: string }>('SELECT status FROM payment_vouchers WHERE id = ?', [id])).status).toBe('draft');
    expect(await finalizeVoucher(db, id)).toBe('PV-M01-2026-000001');
  });

  it('refuses to finalize into a period this device knows is closed', async () => {
    db = await openRegisteredDb();
    await db.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 10, 'closed']);
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });

  it('starts a new series when the device gets a new code', async () => {
    db = await openRegisteredDb('M01');
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M01-2026-000001');
    const device = await requireLocalDevice(db);
    await saveLocalDevice(db, { ...device, deviceCode: 'M02' });
    expect(await finalizeVoucher(db, await createDraftVoucher(db, voucherInput))).toBe('PV-M02-2026-000001');
  });
});

describe('op identity and audit trail on the device', () => {
  it('bumps rev on every write and records each action in the audit log', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await updateDraftVoucher(db, id, { amount: '50000' });
    await finalizeVoucher(db, id);
    const row = await db.get<{ rev: number; amount: string; status: string }>('SELECT rev, amount, status FROM payment_vouchers WHERE id = ?', [id]);
    expect(row).toEqual({ rev: 3, amount: '50000.00', status: 'posted' });
    const actions = await db.getAll<{ action: string }>('SELECT action FROM audit_log WHERE row_id = ? ORDER BY device_at, id', [id]);
    expect(actions.map((entry) => entry.action)).toEqual(['pv.create', 'pv.update', 'pv.finalize']);
  });

  it('sends rev with every voucher write so the server can order replays', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await updateDraftVoucher(db, id, { memo: 'تعديل' });
    const ops = (await exportPendingOps(db)).filter((op) => op.table === 'payment_vouchers');
    expect(ops.map((op) => [op.op, op.data?.rev])).toEqual([
      ['PUT', 1],
      ['PATCH', 2],
    ]);
  });

  it('discards a draft as a tombstone, hidden from the list and never finalized', async () => {
    db = await openRegisteredDb();
    const id = await createDraftVoucher(db, voucherInput);
    await discardDraftVoucher(db, id);
    expect(await db.get<{ status: string; rev: number }>('SELECT status, rev FROM payment_vouchers WHERE id = ?', [id])).toEqual({ status: 'discarded', rev: 2 });
    expect((await db.getAll<{ id: string }>(VOUCHERS_SQL)).map((row) => row.id)).not.toContain(id);
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(NotDraftError);
    expect((await exportPendingOps(db)).some((op) => op.op === 'DELETE')).toBe(false);
  });
});

describe('permissions in the data layer (spec 8.1)', () => {
  it('refuses to pay from a cash box another device owns', async () => {
    db = await openRegisteredDb({ cashBoxOwner: '0193a0c4-0000-7000-8000-0000000000d9' });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toMatchObject({ name: 'PermissionDeniedError', reason: 'not_owner' });
  });

  it('refuses any write from an auditor', async () => {
    db = await openRegisteredDb({ role: 'auditor' });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('limits engineers to their projects (A9)', async () => {
    db = await openRegisteredDb({ role: 'engineer', projectIds: [TEST_PROJECT_ID] });
    await expect(createDraftVoucher(db, voucherInput)).rejects.toMatchObject({ reason: 'out_of_scope' });
    expect(await createDraftVoucher(db, { ...voucherInput, projectId: TEST_PROJECT_ID })).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('validates with the same schema as the server', async () => {
    db = await openRegisteredDb();
    await expect(createDraftVoucher(db, { ...voucherInput, amount: '0' })).rejects.toBeInstanceOf(InvalidVoucherError);
    await expect(createDraftVoucher(db, { ...voucherInput, memo: 'a\u0000b' })).rejects.toBeInstanceOf(InvalidVoucherError);
  });
});

describe('sync file export', () => {
  it('exports pending ops without local-only tables', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const ops = await exportPendingOps(db);
    expect(new Set(ops.map((op) => op.table))).toEqual(new Set(['payment_vouchers', 'journal_entries', 'journal_lines', 'audit_log']));
  });

  it('fails loudly when pending ops exceed the export limit', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    await expect(exportPendingOps(db, 2)).rejects.toBeInstanceOf(SyncFileTooLargeError);
  });

  it('exports everything when the limit equals the pending count', async () => {
    db = await openRegisteredDb();
    await finalizeVoucher(db, await createDraftVoucher(db, voucherInput));
    const all = await exportPendingOps(db);
    expect(await exportPendingOps(db, all.length)).toHaveLength(all.length);
  });

  it('builds an encrypted v2 sync file for this device', async () => {
    db = await openRegisteredDb();
    await createDraftVoucher(db, voucherInput);
    const payload = decryptSyncFile(await buildSyncFile(db), '22'.repeat(32));
    expect(payload.deviceId).toBe('0193a0c4-0000-7000-8000-0000000000d1');
    expect(payload.ops.map((op) => op.table).sort()).toEqual(['audit_log', 'payment_vouchers']);
  });
});
```

- [ ] **Step 3: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/data test -- vouchers`
Expected: FAIL بـ `does not provide an export named 'discardDraftVoucher'`.

- [ ] **Step 4: اكتب `packages/data/src/audit.ts`**

```ts
import type { Transaction } from '@powersync/common';
import { auditEntryRowSchema, newId, type Principal } from '@engaz/domain';

export interface DeviceAuditEntry {
  action: string;
  tableName: string | null;
  rowId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Spec 8.3: written in the same transaction as the change it describes; it syncs like any data. */
export async function recordAudit(tx: Transaction, principal: Principal, entry: DeviceAuditEntry, now: Date = new Date()): Promise<void> {
  const row = auditEntryRowSchema.parse({
    company_id: principal.companyId,
    user_id: principal.userId,
    device_id: principal.deviceId,
    action: entry.action,
    table_name: entry.tableName,
    row_id: entry.rowId,
    before: entry.before === null ? null : JSON.stringify(entry.before),
    after: entry.after === null ? null : JSON.stringify(entry.after),
    device_at: now.toISOString(),
  });
  await tx.execute(
    `INSERT INTO audit_log (id, company_id, user_id, device_id, action, table_name, row_id, before, after, device_at, server_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      newId(),
      row.company_id,
      row.user_id,
      row.device_id,
      row.action,
      row.table_name,
      row.row_id,
      row.before === null ? null : JSON.stringify(row.before),
      row.after === null ? null : JSON.stringify(row.after),
      row.device_at,
    ],
  );
}
```

- [ ] **Step 5: اكتب `packages/data/src/vouchers.ts`**

```ts
import type { AbstractPowerSyncDatabase, Transaction } from '@powersync/common';
import {
  can,
  counterKey,
  formatDocNumber,
  newId,
  paymentVoucherRowSchema,
  postPaymentVoucher,
  voucherWriteDenial,
  type CashBoxKind,
  type CashBoxRef,
  type PaymentVoucherRow,
  type Principal,
  type VoucherDenial,
} from '@engaz/domain';
import { recordAudit } from './audit';
import { requireLocalDevice } from './device';
import { getLocalPrincipal } from './session';

export interface DraftVoucherInput {
  docDate: string;
  amount: string;
  cashBoxId: string;
  expenseAccount: string;
  projectId: string | null;
  memo: string | null;
}

export interface FinalizeHooks {
  /** Test seam: runs inside the transaction right after the counter moves. */
  afterCounterIncrement?: () => void;
}

export class PeriodClosedError extends Error {
  override name = 'PeriodClosedError';
}

export class NotDraftError extends Error {
  override name = 'NotDraftError';
}

export class PermissionDeniedError extends Error {
  override name = 'PermissionDeniedError';

  constructor(readonly reason: VoucherDenial) {
    super(`Not allowed: ${reason}`);
  }
}

export class InvalidVoucherError extends Error {
  override name = 'InvalidVoucherError';

  constructor(readonly issues: unknown) {
    super('The voucher failed validation');
  }
}

const COLUMNS = 'id, company_id, device_id, doc_number, seq, status, doc_date, amount, cash_box_id, cash_account, expense_account, project_id, memo, rev, created_at';

interface LocalVoucherRow {
  id: string;
  company_id: string;
  device_id: string;
  doc_number: string | null;
  seq: number | null;
  status: string;
  doc_date: string;
  amount: string;
  cash_box_id: string;
  cash_account: string;
  expense_account: string;
  project_id: string | null;
  memo: string | null;
  rev: number;
  created_at: string;
}

async function loadCashBox(tx: Transaction, id: string): Promise<CashBoxRef | null> {
  const row = await tx.getOptional<{ id: string; kind: string; owner_device_id: string | null; account_code: string }>(
    'SELECT id, kind, owner_device_id, account_code FROM cash_boxes WHERE id = ?',
    [id],
  );
  return row ? { id: row.id, kind: row.kind as CashBoxKind, ownerDeviceId: row.owner_device_id, accountCode: row.account_code } : null;
}

async function loadDraft(tx: Transaction, principal: Principal, id: string): Promise<LocalVoucherRow> {
  const row = await tx.getOptional<LocalVoucherRow>(`SELECT ${COLUMNS} FROM payment_vouchers WHERE id = ?`, [id]);
  // Spec 5.2: a draft is edited only on the device that made it.
  if (!row || row.status !== 'draft' || row.device_id !== principal.deviceId) throw new NotDraftError(`Voucher ${id} is not a draft of this device`);
  return row;
}

/** The same rule the server applies in ingest (packages/domain voucherWriteDenial). */
function assertAllowed(principal: Principal, projectId: string | null, cashBox: CashBoxRef | null): asserts cashBox is CashBoxRef {
  const denial = voucherWriteDenial(principal, { projectId, cashBox });
  if (denial) throw new PermissionDeniedError(denial);
}

/** The same schema the server validates with (M0 report task 1.7). */
function validate(row: Record<string, unknown>): PaymentVoucherRow {
  const parsed = paymentVoucherRowSchema.safeParse(row);
  if (!parsed.success) throw new InvalidVoucherError(parsed.error.issues);
  return parsed.data;
}

function business(row: Pick<PaymentVoucherRow, 'doc_date' | 'amount' | 'cash_box_id' | 'expense_account' | 'project_id' | 'memo'>): Record<string, unknown> {
  return { doc_date: row.doc_date, amount: row.amount, cash_box_id: row.cash_box_id, expense_account: row.expense_account, project_id: row.project_id, memo: row.memo };
}

export async function createDraftVoucher(db: AbstractPowerSyncDatabase, input: DraftVoucherInput, now: Date = new Date()): Promise<string> {
  const principal = await getLocalPrincipal(db);
  return db.writeTransaction(async (tx) => {
    const cashBox = await loadCashBox(tx, input.cashBoxId);
    assertAllowed(principal, input.projectId, cashBox);
    const id = newId();
    const row = validate({
      company_id: principal.companyId,
      device_id: principal.deviceId,
      doc_number: null,
      seq: null,
      status: 'draft',
      doc_date: input.docDate,
      amount: input.amount,
      cash_box_id: cashBox.id,
      cash_account: cashBox.accountCode,
      expense_account: input.expenseAccount,
      project_id: input.projectId,
      memo: input.memo,
      rev: 1,
      created_at: now.toISOString(),
    });
    await tx.execute(`INSERT INTO payment_vouchers (${COLUMNS}) VALUES (?, ?, ?, NULL, NULL, 'draft', ?, ?, ?, ?, ?, ?, ?, 1, ?)`, [
      id,
      row.company_id,
      row.device_id,
      row.doc_date,
      row.amount,
      row.cash_box_id,
      row.cash_account,
      row.expense_account,
      row.project_id,
      row.memo,
      row.created_at,
    ]);
    await recordAudit(tx, principal, { action: 'pv.create', tableName: 'payment_vouchers', rowId: id, before: null, after: business(row) }, now);
    return id;
  });
}

export async function updateDraftVoucher(db: AbstractPowerSyncDatabase, id: string, patch: Partial<DraftVoucherInput>, now: Date = new Date()): Promise<void> {
  const principal = await getLocalPrincipal(db);
  await db.writeTransaction(async (tx) => {
    const current = await loadDraft(tx, principal, id);
    const cashBox = await loadCashBox(tx, patch.cashBoxId ?? current.cash_box_id);
    const projectId = patch.projectId !== undefined ? patch.projectId : current.project_id;
    assertAllowed(principal, projectId, cashBox);
    const row = validate({
      ...current,
      doc_date: patch.docDate ?? current.doc_date,
      amount: patch.amount ?? current.amount,
      cash_box_id: cashBox.id,
      cash_account: cashBox.accountCode,
      expense_account: patch.expenseAccount ?? current.expense_account,
      project_id: projectId,
      memo: patch.memo !== undefined ? patch.memo : current.memo,
      rev: current.rev + 1,
    });
    await tx.execute(
      'UPDATE payment_vouchers SET doc_date = ?, amount = ?, cash_box_id = ?, cash_account = ?, expense_account = ?, project_id = ?, memo = ?, rev = ? WHERE id = ?',
      [row.doc_date, row.amount, row.cash_box_id, row.cash_account, row.expense_account, row.project_id, row.memo, row.rev, id],
    );
    await recordAudit(tx, principal, { action: 'pv.update', tableName: 'payment_vouchers', rowId: id, before: business(validate(current)), after: business(row) }, now);
  });
}

/** Drafts are never deleted: 'discarded' is a tombstone with a newer rev, so a late older write cannot bring it back. */
export async function discardDraftVoucher(db: AbstractPowerSyncDatabase, id: string, now: Date = new Date()): Promise<void> {
  const principal = await getLocalPrincipal(db);
  if (!can(principal.role, 'pv.write')) throw new PermissionDeniedError('forbidden');
  await db.writeTransaction(async (tx) => {
    const current = await loadDraft(tx, principal, id);
    await tx.execute("UPDATE payment_vouchers SET status = 'discarded', rev = ? WHERE id = ?", [current.rev + 1, id]);
    await recordAudit(tx, principal, { action: 'pv.discard', tableName: 'payment_vouchers', rowId: id, before: { status: 'draft' }, after: { status: 'discarded' } }, now);
  });
}

/** Gives the draft its official number and posts its entry, all in one local transaction. */
export async function finalizeVoucher(db: AbstractPowerSyncDatabase, voucherId: string, hooks: FinalizeHooks = {}, now: Date = new Date()): Promise<string> {
  const principal = await getLocalPrincipal(db);
  const device = await requireLocalDevice(db);
  return db.writeTransaction(async (tx) => {
    const voucher = await loadDraft(tx, principal, voucherId);
    const cashBox = await loadCashBox(tx, voucher.cash_box_id);
    assertAllowed(principal, voucher.project_id, cashBox);
    const [year, month] = voucher.doc_date.split('-').map(Number) as [number, number];

    const period = await tx.getOptional<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [
      voucher.company_id,
      year,
      month,
    ]);
    if (period?.status === 'closed') throw new PeriodClosedError(`Period ${year}-${month} is closed`);

    const key = counterKey(device.deviceCode, 'PV', year);
    const counter = await tx.getOptional<{ id: string; value: number }>('SELECT id, value FROM local_counters WHERE key = ?', [key]);
    const seq = (counter?.value ?? 0) + 1;
    if (counter) await tx.execute('UPDATE local_counters SET value = ? WHERE id = ?', [seq, counter.id]);
    else await tx.execute('INSERT INTO local_counters (id, key, value) VALUES (?, ?, ?)', [newId(), key, seq]);
    hooks.afterCounterIncrement?.();

    const docNumber = formatDocNumber('PV', device.deviceCode, year, seq);
    const row = validate({ ...voucher, status: 'posted', doc_number: docNumber, seq, cash_account: cashBox.accountCode, rev: voucher.rev + 1 });
    await tx.execute("UPDATE payment_vouchers SET status = 'posted', doc_number = ?, seq = ?, cash_account = ?, rev = ? WHERE id = ?", [
      docNumber,
      seq,
      row.cash_account,
      row.rev,
      voucherId,
    ]);

    const entry = postPaymentVoucher({
      id: voucher.id,
      docDate: row.doc_date,
      amount: row.amount,
      cashAccount: row.cash_account,
      expenseAccount: row.expense_account,
      projectId: row.project_id,
    });
    await tx.execute('INSERT INTO journal_entries (id, company_id, document_id, posting_version, entry_date, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      entry.id,
      voucher.company_id,
      entry.documentId,
      entry.postingVersion,
      entry.entryDate,
      now.toISOString(),
    ]);
    for (const line of entry.lines) {
      await tx.execute('INSERT INTO journal_lines (id, company_id, entry_id, line_no, account, project_id, debit, credit) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
        line.id,
        voucher.company_id,
        line.entryId,
        line.lineNo,
        line.account,
        line.projectId,
        line.debit,
        line.credit,
      ]);
    }
    await recordAudit(
      tx,
      principal,
      { action: 'pv.finalize', tableName: 'payment_vouchers', rowId: voucherId, before: { status: 'draft' }, after: { status: 'posted', doc_number: docNumber } },
      now,
    );
    return docNumber;
  });
}
```

في `packages/data/src/queries.ts` بدّل `VOUCHERS_SQL` و`VoucherListRow`، وضيف استعلام الخزائن:
```ts
export const VOUCHERS_SQL =
  "SELECT id, doc_number, status, doc_date, amount, memo, quarantine_reason, project_id, cash_box_id FROM payment_vouchers WHERE status != 'discarded' ORDER BY id DESC";

export interface VoucherListRow {
  id: string;
  doc_number: string | null;
  status: string;
  doc_date: string;
  amount: string;
  memo: string | null;
  quarantine_reason: string | null;
  project_id: string | null;
  cash_box_id: string | null;
}

/** Boxes this device may pay from (spec 5.4). Parameter: the local device id. */
export const MY_CASH_BOXES_SQL = 'SELECT id, name, kind, account_code FROM cash_boxes WHERE owner_device_id = ? ORDER BY name';

export interface CashBoxListRow {
  id: string;
  name: string;
  kind: string;
  account_code: string;
}
```

ضيف في `packages/data/src/index.ts`:
```ts
export * from './audit';
```

- [ ] **Step 6: عدّل الاتنين اللي بيستخدموا الـ API القديم عشان الـ typecheck**

في `apps/app/app/index.tsx` بدّل أول سطر جوه `try` في `createVoucher` بده (الشاشة كلها بتتكتب من جديد في Task 20):
```ts
      const box = await db.getOptional<{ id: string }>('SELECT id FROM cash_boxes LIMIT 1');
      const id = await createDraftVoucher(db, { docDate, amount, cashBoxId: box?.id ?? '', expenseAccount: '5201-LABOR', projectId: null, memo: 'spike' });
```

في `tools/spike/src/converge.ts` بدّل جسم الـ loop في `workOffline` بده (converge كله بيتكتب من جديد في Task 19):
```ts
    const box = await client.db.getOptional<{ id: string }>('SELECT id FROM cash_boxes WHERE owner_device_id = ?', [client.deviceId]);
    const id = await createDraftVoucher(client.db, {
      docDate,
      amount: `${100 * i}.25`,
      cashBoxId: box?.id ?? '',
      expenseAccount: '5201-LABOR',
      projectId: null,
      memo: `${client.name} #${i}`,
    });
    await finalizeVoucher(client.db, id);
```

- [ ] **Step 7: شغّل الاختبارات**

Run: `pnpm --filter @engaz/data test && pnpm typecheck`
Expected: `vouchers.test.ts` 16 passed، و`auth.test.ts` و`pin.test.ts` و`connector.test.ts` PASS، والـ typecheck نضيف في كل الحزم.

- [ ] **Step 8: Commit**

```bash
git add packages/data apps/app/app/index.tsx tools/spike/src/converge.ts
git commit -m "feat(data): rev on every voucher write, discard tombstones, audit trail, shared schema and permission checks"
git push
```

---

### Task 18: اختبار SIGKILL حقيقي في نص الترحيل

**Files:**
- Modify: `packages/data/package.json`
- Create: `packages/data/test/fixtures/finalize-child.ts`، `packages/data/test/crash.test.ts`

**Interfaces:**
- Consumes: `openTestDb`، `openRegisteredDb`، `voucherInput` (Task 17)، `createDraftVoucher`، `finalizeVoucher` و`FinalizeHooks.afterCounterIncrement` (Task 17).
- Produces: إثبات المعيار 5 في المخطط (5.14) بـ crash حقيقي: process ابن بـ `@powersync/node` بيتقتل بـ SIGKILL والـ transaction مفتوحة بعد ما العداد زاد، وبعد ما الداتابيز تتفتح تاني مفيش فجوة ولا رقم مكرر.

- [ ] **Step 1: ضيف tsx**

Run: `pnpm --filter @engaz/data add -D tsx@^4.23.15`
Expected: `"tsx": "^4.23.15"` في `devDependencies`.

- [ ] **Step 2: اكتب الـ child والاختبار الفاشل**

`packages/data/test/fixtures/finalize-child.ts`:
```ts
import { writeSync } from 'node:fs';
import { createDraftVoucher, finalizeVoucher } from '../../src/vouchers';
import { openTestDb, voucherInput } from '../helpers';

// Usage: node --import tsx finalize-child.ts <dbDir>. The parent seeded <dbDir> with openRegisteredDb.
const dir = process.argv[2];
if (!dir) throw new Error('usage: finalize-child <dbDir>');
const db = await openTestDb(dir);
const id = await createDraftVoucher(db, voucherInput);
writeSync(1, `DRAFT ${id}\n`);
await finalizeVoucher(db, id, {
  afterCounterIncrement: () => {
    // fd writes are synchronous, so the parent sees this line before the thread blocks.
    writeSync(1, 'COUNTER_INCREMENTED\n');
    // Keep the write transaction open until the parent kills this process with SIGKILL.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60_000);
  },
});
writeSync(1, 'FINALIZED\n');
```

`packages/data/test/crash.test.ts`:
```ts
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createDraftVoucher, finalizeVoucher } from '../src/vouchers';
import { openRegisteredDb, openTestDb, voucherInput } from './helpers';

const CHILD = fileURLToPath(new URL('./fixtures/finalize-child.ts', import.meta.url));
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

/** Runs the child until it reports the counter moved inside the open transaction, then SIGKILLs it. */
async function killMidFinalize(dir: string): Promise<string> {
  const child = spawn(process.execPath, ['--import', 'tsx', CHILD, dir], { cwd: PACKAGE_DIR, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  let draftId = '';
  for await (const line of createInterface({ input: child.stdout! })) {
    if (line.startsWith('DRAFT ')) draftId = line.slice('DRAFT '.length);
    if (line === 'FINALIZED') throw new Error('the child finished instead of being killed');
    if (line === 'COUNTER_INCREMENTED') {
      child.kill('SIGKILL');
      break;
    }
  }
  const [, signal] = (await exited) as [number | null, NodeJS.Signals | null];
  expect(signal).toBe('SIGKILL');
  return draftId;
}

describe('finalize survives a real SIGKILL (spec 5.14 criterion 5)', () => {
  it('leaves no gap and no duplicate number when the process dies mid-finalize', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'engaz-crash-'));
    try {
      const seed = await openRegisteredDb({ dir, deviceCode: 'M07' });
      expect(await finalizeVoucher(seed, await createDraftVoucher(seed, voucherInput))).toBe('PV-M07-2026-000001');
      await seed.close();

      const killedId = await killMidFinalize(dir);
      expect(killedId).toMatch(/^[0-9a-f-]{36}$/);

      const db = await openTestDb(dir);
      expect(await db.get('SELECT status, doc_number FROM payment_vouchers WHERE id = ?', [killedId])).toEqual({ status: 'draft', doc_number: null });
      expect((await db.get<{ value: number }>('SELECT value FROM local_counters WHERE key = ?', ['M07:PV:2026'])).value).toBe(1);
      expect(await finalizeVoucher(db, killedId)).toBe('PV-M07-2026-000002');
      const numbers = await db.getAll<{ doc_number: string }>("SELECT doc_number FROM payment_vouchers WHERE status = 'posted' ORDER BY doc_number");
      expect(numbers.map((row) => row.doc_number)).toEqual(['PV-M07-2026-000001', 'PV-M07-2026-000002']);
      await db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
```

- [ ] **Step 3: اتأكد إن الاختبار بيفرّق بين transaction اتقطع وtransaction اتحفظ**

غيّر `finalizeVoucher` في `packages/data/src/vouchers.ts` مؤقتاً: شيل سطر `hooks.afterCounterIncrement?.();` من جوه الـ transaction، وبدّل `return db.writeTransaction(async (tx) => {` بـ `const docNumber = await db.writeTransaction(async (tx) => {`، وضيف بعد قفلة الـ transaction:
```ts
  hooks.afterCounterIncrement?.();
  return docNumber;
```
كده الـ child بيتقتل بعد ما السند اترحّل واتحفظ.

Run: `pnpm --filter @engaz/data test -- crash`
Expected: FAIL. السطر `toEqual({ status: 'draft', doc_number: null })` بيلاقي `status: 'posted'`.

رجّع الملف زي ما كان في Task 17:
```bash
git checkout -- packages/data/src/vouchers.ts
```

- [ ] **Step 4: شغّله على الكود الصح**

Run: `pnpm --filter @engaz/data test -- crash && git diff --exit-code packages/data/src/vouchers.ts`
Expected: `crash.test.ts` 1 passed، والـ diff فاضي (exit 0).

- [ ] **Step 5: Commit**

```bash
git add packages/data pnpm-lock.yaml
git commit -m "test(data): SIGKILL a @powersync/node child mid-finalize and prove no gap and no duplicate"
git push
```

---

### Task 19: Seed وconverge حسب الدور

**Files:**
- Modify: `packages/domain/src/constants.ts`
- Modify: `apps/api/scripts/seed-dev.ts` (الملف كله)، `infra/dev/.env.example`
- Modify: `tools/spike/src/converge.ts` (الملف كله)، `tools/spike/package.json`

**Interfaces:**
- Consumes: كل اللي فات.
- Produces:
  - `DEV_USER_EMAILS` (7 مستخدمين: مستخدم لكل دور + مهندس تاني).
  - `pnpm --filter @engaz/api seed:dev`: الشركة، والمستخدمين بباسورد `DEV_SEED_PASSWORD`، والمشروعين `P1` و`P2`، والفترات (أكتوبر مقفول، نوفمبر وديسمبر مفتوحين). بيتعاد من غير مشاكل.
  - `pnpm --filter @engaz/spike converge`: 34 فحص، منها نطاق كل دور وهوية الجهاز والإلغاء.

- [ ] **Step 1: مستخدمين التطوير**

ضيف في `packages/domain/src/constants.ts`:
```ts
/** Dev seed users (apps/api/scripts/seed-dev.ts): one per role plus a second engineer. Passwords come from DEV_SEED_PASSWORD. */
export const DEV_USER_EMAILS = {
  owner: 'owner@engaz.test',
  accountant: 'accountant@engaz.test',
  treasurer: 'treasurer@engaz.test',
  storekeeper: 'storekeeper@engaz.test',
  engineer1: 'engineer1@engaz.test',
  engineer2: 'engineer2@engaz.test',
  auditor: 'auditor@engaz.test',
} as const;
```

ضيف في `infra/dev/.env.example` تحت بلوك `# API`:
```
# Password for every dev seed user (10+ characters); converge logs in with it
DEV_SEED_PASSWORD=generate-me
```

- [ ] **Step 2: اكتب `apps/api/scripts/seed-dev.ts`**

```ts
import { and, eq, inArray } from 'drizzle-orm';
import { companies, createDb, periods, projects, userCredentials, userProjects, users } from '@engaz/db';
import { DEFAULT_APPROVAL_LIMIT, DEV_COMPANY_ID, DEV_USER_EMAILS, newId, syncScopeFor, type Role } from '@engaz/domain';
import { hashPassword } from '../src/auth/passwords';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL is required');
const password = process.env.DEV_SEED_PASSWORD ?? '';
if (password.length < 10) throw new Error('DEV_SEED_PASSWORD (10+ characters) is required in infra/dev/.env');

const PEOPLE: { key: keyof typeof DEV_USER_EMAILS; role: Role; displayName: string; project?: 'P1' | 'P2' }[] = [
  { key: 'owner', role: 'owner', displayName: 'صاحب الشركة' },
  { key: 'accountant', role: 'accountant', displayName: 'المحاسب' },
  { key: 'treasurer', role: 'treasurer', displayName: 'أمين الخزنة' },
  { key: 'storekeeper', role: 'storekeeper', displayName: 'أمين المخزن' },
  { key: 'engineer1', role: 'engineer', displayName: 'مهندس موقع 1', project: 'P1' },
  { key: 'engineer2', role: 'engineer', displayName: 'مهندس موقع 2', project: 'P2' },
  { key: 'auditor', role: 'auditor', displayName: 'المراجع' },
];

const { db, pool } = createDb(databaseUrl);
try {
  await db.insert(companies).values({ id: DEV_COMPANY_ID, name: 'شركة التطوير' }).onConflictDoNothing();
  await db
    .insert(periods)
    .values([
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 10, status: 'closed' },
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 11, status: 'open' },
      { id: newId(), companyId: DEV_COMPANY_ID, year: 2026, month: 12, status: 'open' },
    ])
    .onConflictDoNothing();
  await db
    .insert(projects)
    .values([
      { id: newId(), companyId: DEV_COMPANY_ID, code: 'P1', name: 'مشروع النخيل' },
      { id: newId(), companyId: DEV_COMPANY_ID, code: 'P2', name: 'مشروع الواحة' },
    ])
    .onConflictDoNothing();
  const projectRows = await db
    .select({ id: projects.id, code: projects.code })
    .from(projects)
    .where(and(eq(projects.companyId, DEV_COMPANY_ID), inArray(projects.code, ['P1', 'P2'])));
  const projectId = (code: 'P1' | 'P2'): string => {
    const row = projectRows.find((candidate) => candidate.code === code);
    if (!row) throw new Error(`project ${code} missing`);
    return row.id;
  };
  const hash = await hashPassword(password);
  for (const person of PEOPLE) {
    const email = DEV_USER_EMAILS[person.key];
    await db
      .insert(users)
      .values({
        id: newId(),
        companyId: DEV_COMPANY_ID,
        email,
        displayName: person.displayName,
        role: person.role,
        syncScope: syncScopeFor(person.role),
        approvalLimit: DEFAULT_APPROVAL_LIMIT[person.role],
      })
      .onConflictDoNothing();
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!user) throw new Error(`user ${email} missing`);
    await db
      .insert(userCredentials)
      .values({ userId: user.id, companyId: DEV_COMPANY_ID, passwordHash: hash })
      .onConflictDoUpdate({ target: userCredentials.userId, set: { passwordHash: hash, failedAttempts: 0, lockedUntil: null } });
    if (person.project) {
      await db.insert(userProjects).values({ id: newId(), companyId: DEV_COMPANY_ID, userId: user.id, projectId: projectId(person.project) }).onConflictDoNothing();
    }
  }
  console.log(`dev company seeded: ${PEOPLE.length} users, projects P1/P2, periods 2026-10 (closed), 2026-11 and 2026-12 (open)`);
} finally {
  await pool.end();
}
```

Run: `pnpm --filter @engaz/api seed:dev && pnpm --filter @engaz/api seed:dev`
Expected: السطر `dev company seeded: 7 users, projects P1/P2, periods 2026-10 (closed), 2026-11 and 2026-12 (open)` مرتين، ومن غير أخطاء (التانية بتعدّي على الموجود).

- [ ] **Step 3: اكتب `tools/spike/src/converge.ts`**

ضيف `"@engaz/sync": "workspace:*"` في `dependencies` بتاعة `tools/spike/package.json`، وبعدين `pnpm install`.

`tools/spike/src/converge.ts` (الملف كله):
```ts
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PowerSyncDatabase, SyncStreamConnectionMethod } from '@powersync/node';
import pg from 'pg';
import {
  ApiError,
  EngazConnector,
  buildSyncFile,
  completeLogin,
  createApiClient,
  createDraftVoucher,
  createTokenManager,
  exportPendingOps,
  finalizeVoucher,
  trialBalance,
  type LoginResponse,
  type TokenManager,
} from '@engaz/data';
import { AppSchema } from '@engaz/db/client-schema';
import { DEV_COMPANY_ID, DEV_USER_EMAILS, compareMoney, formatDocNumber, newId, sumMoney, toMoney } from '@engaz/domain';
import { encryptSyncFile } from '@engaz/sync';

const API_URL = process.env.SPIKE_API_URL ?? 'http://localhost:3000';
const POWERSYNC_URL = process.env.POWERSYNC_URL ?? 'http://localhost:8080';
const DATABASE_URL = process.env.DATABASE_URL;
const PASSWORD = process.env.DEV_SEED_PASSWORD ?? '';
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!PASSWORD) throw new Error('DEV_SEED_PASSWORD is required (the value seed:dev used)');
const PER_DEVICE = 20;

const api = createApiClient(API_URL);
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const clients: Client[] = [];
const tempDirs: string[] = [];
const results: { check: string; pass: boolean; detail: string }[] = [];

interface Client {
  name: string;
  db: PowerSyncDatabase;
  login: LoginResponse;
  tokens: TokenManager;
  deviceId: string;
  code: string;
}

function record(check: string, pass: boolean, detail: string): void {
  results.push({ check, pass, detail });
}

async function check(label: string, fn: () => Promise<{ pass: boolean; detail: string }>): Promise<void> {
  try {
    const outcome = await fn();
    record(label, outcome.pass, outcome.detail);
  } catch (error) {
    record(label, false, error instanceof Error ? error.message : String(error));
  }
}

async function serverRows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query(sql, params)).rows as T[];
}

async function waitFor(label: string, condition: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

/** "403 device_mismatch" style text for a refused call, or "accepted". */
async function refusal(call: Promise<unknown>): Promise<string> {
  try {
    await call;
    return 'accepted';
  } catch (error) {
    if (!(error instanceof ApiError)) return String(error);
    return `${error.status} ${error.code}${error.body.wipe === undefined ? '' : ` wipe=${String(error.body.wipe)}`}`;
  }
}

async function makeClient(name: string, email: string, kind: 'desktop' | 'web' | 'mobile'): Promise<Client> {
  const login = await api.login(email, PASSWORD, { kind });
  const dir = mkdtempSync(join(tmpdir(), `engaz-${name}-`));
  tempDirs.push(dir);
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename: `${name}.db`, dbLocation: dir } });
  await db.init();
  await completeLogin(db, API_URL, login);
  const tokens = createTokenManager({ db, api, onAuthFailure: (failure) => record(`${name} stays signed in`, false, JSON.stringify(failure)) });
  tokens.setInitial(login);
  const client: Client = { name, db, login, tokens, deviceId: login.device.id, code: login.device.code };
  clients.push(client);
  return client;
}

async function connect(client: Client): Promise<void> {
  const connector = new EngazConnector({
    apiUrl: API_URL,
    powersyncUrl: POWERSYNC_URL,
    getToken: () => client.tokens.getAccessToken(),
    getDeviceId: async () => client.deviceId,
    onApiError: (error) => {
      client.tokens.handleApiError(error);
    },
  });
  await client.db.connect(connector, { connectionMethod: SyncStreamConnectionMethod.HTTP });
}

async function localCount(client: Client, sql: string, params: unknown[] = []): Promise<number> {
  return (await client.db.get<{ n: number }>(sql, params)).n;
}

async function workOffline(client: Client, count: number, docDate: string, cashBoxId: string, projectId: string | null): Promise<void> {
  for (let i = 1; i <= count; i += 1) {
    const id = await createDraftVoucher(client.db, { docDate, amount: `${100 * i}.25`, cashBoxId, expenseAccount: '5201-LABOR', projectId, memo: `${client.name} #${i}` });
    await finalizeVoucher(client.db, id);
  }
}

const runId = Date.now().toString(36);
const EXPECTED_SEQS = [PER_DEVICE + 1, PER_DEVICE, PER_DEVICE];
const expectedRunTotal = sumMoney(Array.from({ length: PER_DEVICE * 3 }, (_, index) => toMoney(`${100 * ((index % PER_DEVICE) + 1)}.25`)));
const sameMoney = (x: string, y: string): boolean => compareMoney(toMoney(x), toMoney(y)) === 0;

try {
  await check('precondition: 2026-10 closed and 2026-11 open on the server', async () => {
    const rows = await serverRows<{ month: number; status: string }>('SELECT month, status FROM periods WHERE company_id = $1 AND year = 2026 AND month IN (10, 11)', [DEV_COMPANY_ID]);
    const oct = rows.find((row) => row.month === 10)?.status;
    const nov = rows.find((row) => row.month === 11)?.status;
    return { pass: oct === 'closed' && nov === 'open', detail: `2026-10=${oct ?? 'missing'}, 2026-11=${nov ?? 'missing'}; if wrong run: pnpm --filter @engaz/api seed:dev` };
  });

  const owner = await api.login(DEV_USER_EMAILS.owner, PASSWORD, { kind: 'desktop' });
  const projectRows = await serverRows<{ id: string; code: string }>("SELECT id, code FROM projects WHERE company_id = $1 AND code IN ('P1', 'P2')", [DEV_COMPANY_ID]);
  const p1 = projectRows.find((row) => row.code === 'P1')?.id;
  const p2 = projectRows.find((row) => row.code === 'P2')?.id;
  if (!p1 || !p2) throw new Error('projects P1/P2 missing: run pnpm --filter @engaz/api seed:dev');

  // A and C are site engineers (C never gets internet), B the treasurer, HQ the accountant, AUD the auditor.
  const a = await makeClient(`engineer1-${runId}`, DEV_USER_EMAILS.engineer1, 'mobile');
  const b = await makeClient(`treasurer-${runId}`, DEV_USER_EMAILS.treasurer, 'desktop');
  const c = await makeClient(`engineer2-${runId}`, DEV_USER_EMAILS.engineer2, 'mobile');
  const hq = await makeClient(`accountant-${runId}`, DEV_USER_EMAILS.accountant, 'desktop');
  const aud = await makeClient(`auditor-${runId}`, DEV_USER_EMAILS.auditor, 'web');
  const runDevices = [a.deviceId, b.deviceId, c.deviceId];

  // The owner gives each paying device its own box (spec 5.4, A12).
  const giveBox = async (kind: 'cash' | 'custody', client: Client, projectId: string | null): Promise<string> => {
    const accountCode = `${kind === 'cash' ? '1101' : '1301'}-${client.code}`;
    const { id } = await api.createCashBox(owner.accessToken, { name: `${kind} ${client.code} ${runId}`, kind, accountCode, projectId });
    await api.setCashBoxOwner(owner.accessToken, id, client.deviceId);
    return id;
  };
  const boxA = await giveBox('custody', a, p1);
  const boxB = await giveBox('cash', b, null);
  const boxC = await giveBox('custody', c, p2);

  // The first login is online (spec 5.12): each paying device syncs its box once, then goes offline.
  for (const [client, boxId] of [
    [a, boxA],
    [b, boxB],
    [c, boxC],
  ] as const) {
    await connect(client);
    await waitFor(`${client.name} receives its cash box`, async () => (await localCount(client, 'SELECT count(*) AS n FROM cash_boxes WHERE id = ?', [boxId])) === 1);
    await client.db.disconnect();
  }

  // 1) Offline work. A also posts into October, which the server closed.
  await workOffline(a, PER_DEVICE, '2026-11-20', boxA, p1);
  await workOffline(b, PER_DEVICE, '2026-11-21', boxB, null);
  await workOffline(c, PER_DEVICE, '2026-11-22', boxC, p2);
  await workOffline(a, 1, '2026-10-31', boxA, p1);
  const aOpsBeforeSync = await exportPendingOps(a.db);

  // 2) C never gets internet: HQ imports its sync file.
  const cOps = await exportPendingOps(c.db);
  const cFile = await buildSyncFile(c.db);
  await check('sync file import by the accountant', async () => {
    const imported = await api.importSyncFile(hq.login.accessToken, cFile);
    return { pass: imported.applied === cOps.length && imported.quarantined === 0, detail: `applied ${imported.applied}/${cOps.length} ops, quarantined ${imported.quarantined}` };
  });

  // 3) Device identity and permissions (M0 report tasks 2.5 and 3.1).
  await check('an upload naming another device is refused', async () => {
    const outcome = await refusal(api.upload(a.login.accessToken, b.deviceId, []));
    return { pass: outcome === '403 device_mismatch', detail: outcome };
  });
  await check('a sync file forged with another device key is refused', async () => {
    const forged = encryptSyncFile({ v: 2, companyId: DEV_COMPANY_ID, deviceId: c.deviceId, exportedAt: new Date().toISOString(), ops: [] }, a.login.syncFileKeyHex);
    const outcome = await refusal(api.importSyncFile(hq.login.accessToken, forged));
    return { pass: outcome === '400 invalid_sync_file', detail: outcome };
  });
  await check('the treasurer cannot import sync files (A13)', async () => {
    const outcome = await refusal(api.importSyncFile(b.login.accessToken, cFile));
    return { pass: outcome === '403 forbidden', detail: outcome };
  });
  await check('an auditor voucher is held as forbidden', async () => {
    const id = newId();
    const result = await api.upload(aud.login.accessToken, aud.deviceId, [
      {
        op: 'PUT',
        table: 'payment_vouchers',
        id,
        data: {
          company_id: DEV_COMPANY_ID,
          device_id: aud.deviceId,
          doc_number: formatDocNumber('PV', aud.code, 2026, 1),
          seq: 1,
          status: 'posted',
          doc_date: '2026-11-23',
          amount: '10.00',
          cash_box_id: boxB,
          cash_account: `1101-${b.code}`,
          expense_account: '5201-LABOR',
          project_id: null,
          memo: 'auditor',
          rev: 1,
          created_at: new Date().toISOString(),
        },
      },
    ]);
    const [row] = await serverRows<{ status: string; quarantine_reason: string }>('SELECT status, quarantine_reason FROM payment_vouchers WHERE id = $1', [id]);
    return { pass: result.quarantined === 1 && row?.status === 'quarantined' && row.quarantine_reason === 'forbidden', detail: `${JSON.stringify(result)} ${JSON.stringify(row ?? null)}` };
  });

  // 4) Everyone connects and syncs.
  await Promise.all(clients.map((client) => connect(client)));
  for (const client of clients) {
    await check(`${client.name} upload queue drains`, async () => {
      await waitFor(`${client.name} upload queue empty`, async () => (await client.db.getUploadQueueStats()).count === 0);
      return { pass: true, detail: 'queue empty' };
    });
  }

  // 5) Each role holds exactly its scope (spec 5.9, A8).
  const placeholders = runDevices.map(() => '?').join(', ');
  const scopes: [Client, number, string][] = [
    [a, PER_DEVICE + 1, 'only its own P1 vouchers'],
    [c, PER_DEVICE, 'only its own P2 vouchers'],
    [b, PER_DEVICE * 3 + 1, 'every voucher (treasury)'],
    [hq, PER_DEVICE * 3 + 1, 'every voucher (full)'],
    [aud, PER_DEVICE * 3 + 1, 'every voucher (read-only)'],
  ];
  for (const [client, expected, why] of scopes) {
    await check(`${client.name} holds ${why}`, async () => {
      let n = -1;
      await waitFor(`${client.name} holds ${expected} vouchers of this run`, async () => {
        n = await localCount(client, `SELECT count(*) AS n FROM payment_vouchers WHERE device_id IN (${placeholders})`, runDevices);
        return n === expected;
      });
      return { pass: n === expected, detail: `${n} vouchers (expected ${expected})` };
    });
  }
  for (const client of [a, b, c]) {
    await check(`${client.name} holds no ledger rows`, async () => {
      let n = -1;
      await waitFor(`${client.name} journal_lines empty`, async () => {
        n = await localCount(client, 'SELECT count(*) AS n FROM journal_lines');
        return n === 0;
      });
      return { pass: n === 0, detail: `${n} journal lines` };
    });
  }

  // 6) Server-side checks.
  const countEntries = async (ids: string[]): Promise<number> =>
    Number(
      (await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM journal_entries e JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)', [ids]))[0]!.n,
    );
  for (const [index, client] of [a, b, c].entries()) {
    const expected = EXPECTED_SEQS[index]!;
    await check(`${client.name} numbering has no gaps`, async () => {
      const seqs = (await serverRows<{ seq: number }>('SELECT seq FROM payment_vouchers WHERE device_id = $1 ORDER BY seq', [client.deviceId])).map((row) => row.seq);
      return { pass: seqs.length === expected && seqs.every((seq, i) => seq === i + 1), detail: `${seqs.length} numbers (expected ${expected}), seqs ${seqs.join(',')}` };
    });
  }
  for (const client of [a, b, c]) {
    await check(`${client.name} has exactly ${PER_DEVICE} entries`, async () => {
      const n = await countEntries([client.deviceId]);
      return { pass: n === PER_DEVICE, detail: `${n} entries (expected ${PER_DEVICE})` };
    });
  }
  await check('device C (file, then online): no duplicates', async () => {
    const [vouchers] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM payment_vouchers WHERE device_id = $1', [c.deviceId]);
    const entriesC = await countEntries([c.deviceId]);
    const [held] = await serverRows<{ n: string }>('SELECT count(*)::text AS n FROM sync_quarantine WHERE device_id = $1', [c.deviceId]);
    return {
      pass: Number(vouchers!.n) === PER_DEVICE && entriesC === PER_DEVICE && Number(held!.n) === 0,
      detail: `${vouchers!.n} vouchers, ${entriesC} entries, ${held!.n} quarantine rows (expected ${PER_DEVICE}/${PER_DEVICE}/0)`,
    };
  });
  let serverHeldNumber: string | null = null;
  await check('closed-period voucher held on the server, number kept', async () => {
    const [held] = await serverRows<{ status: string; quarantine_reason: string; doc_number: string | null }>(
      "SELECT status, quarantine_reason, doc_number FROM payment_vouchers WHERE device_id = $1 AND doc_date = '2026-10-31'",
      [a.deviceId],
    );
    serverHeldNumber = held?.doc_number ?? null;
    const expectedNumber = formatDocNumber('PV', a.code, 2026, PER_DEVICE + 1);
    return { pass: held?.status === 'quarantined' && held.quarantine_reason === 'period_closed' && held.doc_number === expectedNumber, detail: `${JSON.stringify(held ?? null)} expected ${expectedNumber}` };
  });
  await check('server trial balance for this run', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      `SELECT COALESCE(SUM(l.debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(l.credit), 0)::numeric(18,2)::text AS credit
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN payment_vouchers v ON v.id = e.document_id WHERE v.device_id = ANY($1)`,
      [runDevices],
    );
    return { pass: sameMoney(totals!.debit, expectedRunTotal) && sameMoney(totals!.credit, expectedRunTotal), detail: `${totals!.debit} / ${totals!.credit} (expected ${expectedRunTotal} both)` };
  });
  let companyTotals: { debit: string; credit: string } | null = null;
  await check('server company-wide trial balance is balanced and non-zero', async () => {
    const [totals] = await serverRows<{ debit: string; credit: string }>(
      'SELECT COALESCE(SUM(debit), 0)::numeric(18,2)::text AS debit, COALESCE(SUM(credit), 0)::numeric(18,2)::text AS credit FROM journal_lines WHERE company_id = $1',
      [DEV_COMPANY_ID],
    );
    companyTotals = totals!;
    return { pass: sameMoney(totals!.debit, totals!.credit) && !sameMoney(totals!.debit, '0'), detail: `${totals!.debit} / ${totals!.credit}` };
  });

  // 7) Device-side checks.
  await check('device A sees its voucher as quarantined, number not reverted', async () => {
    let local: { status: string; doc_number: string | null } | null = null;
    await waitFor('device A local voucher status is quarantined', async () => {
      local = await a.db.getOptional<{ status: string; doc_number: string | null }>("SELECT status, doc_number FROM payment_vouchers WHERE doc_date = '2026-10-31' AND device_id = ?", [a.deviceId]);
      return local?.status === 'quarantined';
    });
    const held = local as { status: string; doc_number: string | null } | null;
    return { pass: held?.status === 'quarantined' && serverHeldNumber !== null && held.doc_number === serverHeldNumber, detail: `local ${JSON.stringify(held)} vs server ${serverHeldNumber}` };
  });
  for (const client of [hq, aud]) {
    await check(`${client.name} local trial balance matches the server`, async () => {
      if (!companyTotals) throw new Error('server company totals unavailable');
      const expected: { debit: string; credit: string } = companyTotals;
      let local = { debit: '?', credit: '?' };
      await waitFor(`${client.name} local trial balance matches the server`, async () => {
        local = await trialBalance(client.db);
        return sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit);
      });
      return { pass: sameMoney(local.debit, expected.debit) && sameMoney(local.credit, expected.credit), detail: `local ${local.debit} / ${local.credit}, server ${expected.debit} / ${expected.credit}` };
    });
  }

  // 8) Replaying old uploads creates nothing new (rev ordering, M0 report task 1.3).
  await check('replaying old uploads creates no duplicates and no false quarantine', async () => {
    const before = await countEntries(runDevices);
    const replay = await api.upload(a.login.accessToken, a.deviceId, aOpsBeforeSync);
    const after = await countEntries(runDevices);
    return { pass: replay.applied === aOpsBeforeSync.length && replay.quarantined === 0 && after === before, detail: `${JSON.stringify(replay)} for ${aOpsBeforeSync.length} ops; entries ${before} -> ${after}` };
  });

  // 9) Remote wipe (A6).
  await check('a revoked device is told to wipe and can no longer upload', async () => {
    const d = await api.login(DEV_USER_EMAILS.storekeeper, PASSWORD, { kind: 'web' });
    await api.revokeDevice(owner.accessToken, d.device.id, true);
    const refreshed = await refusal(api.refresh(d.refreshToken, d.device.id));
    const uploaded = await refusal(api.upload(d.accessToken, d.device.id, []));
    return { pass: refreshed === '403 device_revoked wipe=true' && uploaded === '403 device_revoked wipe=true', detail: `refresh: ${refreshed}; upload: ${uploaded}` };
  });
} catch (error) {
  record('script completed', false, String(error));
} finally {
  console.table(results);
  console.log(`${results.filter((result) => result.pass).length}/${results.length} PASS`);
  for (const client of clients) {
    try {
      await client.db.disconnect();
    } catch {
      /* keep cleaning up */
    }
    try {
      await client.db.close();
    } catch {
      /* keep cleaning up */
    }
  }
  try {
    await pool.end();
  } catch {
    /* keep cleaning up */
  }
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  process.exit(results.length > 0 && results.every((result) => result.pass) ? 0 : 1);
}
```

- [ ] **Step 4: شغّل converge**

Run:
```bash
pnpm stack:up
pnpm --filter @engaz/db db:migrate
pnpm --filter @engaz/api seed:dev
pnpm --filter @engaz/api dev   # in the background
pnpm --filter @engaz/spike converge
```
Expected: جدول فيه 34 صف كلهم `pass: true`، وآخر سطر `34/34 PASS`، والـ exit code 0. اقفل الـ API بعدها.

- [ ] **Step 5: شغّل كل حاجة من الجذر**

Run: `pnpm test && pnpm typecheck`
Expected: كل الـ tasks في turbo `successful`، ومفيش اختبار فاشل، والـ typecheck نضيف في كل المشاريع.

- [ ] **Step 6: Commit**

```bash
git add packages/domain apps/api/scripts infra/dev/.env.example tools/spike pnpm-lock.yaml
git commit -m "test(spike): role-aware converge with device identity, scope and remote-wipe checks; real dev seed"
git push
```

---

### Task 20: التطبيق: دخول وPIN ورئيسية بسيطة حسب الدور

**Files:**
- Modify: `apps/app/src/config.ts`
- Modify: `apps/app/src/db/key.ts`، `apps/app/src/db/key.native.ts`، `apps/app/src/db/key.web.ts`
- Modify: `apps/app/src/db/open.ts`، `apps/app/src/db/open.native.ts`، `apps/app/src/db/open.web.ts`
- Create: `apps/app/src/app-state.tsx`، `apps/app/src/screens/LoginScreen.tsx`، `apps/app/src/screens/PinScreen.tsx`
- Modify: `apps/app/app/_layout.tsx`، `apps/app/app/index.tsx`
- Create: `apps/app/app/devices.tsx`
- Delete: `apps/app/src/session.ts`
- Modify: `packages/data/src/api-client.ts` (شيل الـ `@deprecated`)

**Interfaces:**
- Consumes: من `@engaz/data`: `createApiClient`، `ApiError`، `completeLogin`، `getSession`، `getLocalDevice`، `getLocalPrincipal`، `createTokenManager`، `EngazConnector`، `wipeLocalData`، `setPin`، `verifyPin`، `hasPin`، `unlockPinAfterPasswordLogin`، `isAcceptablePin`، `wrapDbKey`، `unwrapDbKey`، `createDraftVoucher`، `finalizeVoucher`، `VOUCHERS_SQL`، `MY_CASH_BOXES_SQL`. من `@engaz/domain`: `can`، `hasProjectScope`.
- Produces:
  - `interface KeyVault` و`keyVault` لكل منصة (`key.native.ts`: SecureStore، و`key.web.ts`: مفتاح متشفّر بالـ PIN).
  - `openDb(key: string, dbFilename: string)`.
  - `AppProvider` و`useApp()`: المراحل `booting | login | pin-setup | locked | ready | error`، والأوامر `login`، `setupPin`، `unlock`، `signOut`، `wipe`.
  - شاشات: الدخول، الـ PIN (إعداد وفتح)، الرئيسية (الدور، الخزائن، ترحيل سند لو مسموح، "قراءة بس" للمراجع)، والأجهزة لصاحب الشركة (إلغاء وإلغاء ومسح).
  - `EXPO_PUBLIC_DEV_SECRET` اتشال من التطبيق، و`devToken` و`registerDevice` و`DeviceRegistration` اتشالوا من `packages/data`.

- [ ] **Step 1: الإعدادات ومفتاح الداتابيز**

`apps/app/src/config.ts` (الملف كله):
```ts
import { Platform } from 'react-native';

const devHost = process.env.EXPO_PUBLIC_DEV_HOST ?? (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');

/** API base; routes start with /api. Staging: https://fin.ahmedhelal.dev */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? `http://${devHost}:3000`;
/** PowerSync endpoint. Staging: https://fin.ahmedhelal.dev/powersync */
export const POWERSYNC_URL = process.env.EXPO_PUBLIC_POWERSYNC_URL ?? `http://${devHost}:8080`;

const isElectron = Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');

export const DEVICE_KIND: 'desktop' | 'web' | 'mobile' = Platform.OS === 'web' ? (isElectron ? 'desktop' : 'web') : 'mobile';
```

`apps/app/src/db/key.ts` (الملف كله):
```ts
import type { UnwrapResult } from '@engaz/data';

export interface KeyVault {
  /** Web: the PIN unwraps the database key, so the database opens only after the PIN. Native: false. */
  readonly pinUnlocksKey: boolean;
  /** Native: the stored key or null. Web: always null, the raw key is never stored. */
  loadKey(): Promise<string | null>;
  /** A new random key. Native stores it at once; web keeps it in memory until protectWithPin. */
  createKey(): Promise<string>;
  protectWithPin(key: string, pin: string): Promise<void>;
  unlockWithPin(pin: string): Promise<UnwrapResult>;
  hasProtectedKey(): boolean;
  /** Forgets the key and switches to a new database file: the old file can never be opened again (A6). */
  destroy(): Promise<void>;
  dbFilename(): Promise<string>;
}

// Type-only entry: Metro always resolves key.native.ts or key.web.ts first.
export declare const keyVault: KeyVault;
```

`apps/app/src/db/key.native.ts` (الملف كله):
```ts
import * as SecureStore from 'expo-secure-store';
import type { UnwrapResult } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { KeyVault } from './key';

const KEY_NAME = 'engaz.db.key';
const DB_NAME = 'engaz.db.name';

let keyPromise: Promise<string> | undefined;

async function loadOrCreate(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

/** Native: the key lives in the OS keychain (spec 5.12); the PIN hash lives inside the encrypted database. */
export const keyVault: KeyVault = {
  pinUnlocksKey: false,
  loadKey: () => SecureStore.getItemAsync(KEY_NAME),
  createKey() {
    // Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
    keyPromise ??= loadOrCreate().catch((cause: unknown) => {
      keyPromise = undefined;
      throw cause;
    });
    return keyPromise;
  },
  async protectWithPin() {
    // Nothing to wrap on native: setPin stores the PIN hash inside the encrypted database.
  },
  async unlockWithPin(): Promise<UnwrapResult> {
    throw new Error('Native unlocks with verifyPin, not with the key vault');
  },
  hasProtectedKey: () => false,
  async destroy() {
    keyPromise = undefined;
    await SecureStore.deleteItemAsync(KEY_NAME);
    await SecureStore.setItemAsync(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
  },
  async dbFilename() {
    return (await SecureStore.getItemAsync(DB_NAME)) ?? 'engaz.db';
  },
};
```

`apps/app/src/db/key.web.ts` (الملف كله):
```ts
import { unwrapDbKey, wrapDbKey, type UnwrapResult, type WrappedDbKey } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { KeyVault } from './key';

const WRAPPED = 'engaz.db.key.wrapped';
const DB_NAME = 'engaz.db.name';
/** M0 kept the raw key here; it is removed on the first destroy. */
const M0_KEY = 'engaz.db.key';

function readWrapped(): WrappedDbKey | null {
  const raw = globalThis.localStorage.getItem(WRAPPED);
  return raw ? (JSON.parse(raw) as WrappedDbKey) : null;
}

/** Web and Electron (A16): only a copy of the key wrapped by a PIN-derived key is stored, never the key. */
export const keyVault: KeyVault = {
  pinUnlocksKey: true,
  loadKey: async () => null,
  createKey: async () => toHex(globalThis.crypto.getRandomValues(new Uint8Array(32))),
  async protectWithPin(key, pin) {
    globalThis.localStorage.setItem(WRAPPED, JSON.stringify(await wrapDbKey(key, pin)));
  },
  async unlockWithPin(pin) {
    const wrapped = readWrapped();
    if (!wrapped) throw new Error('No protected key in this browser');
    const result = await unwrapDbKey(wrapped, pin);
    globalThis.localStorage.setItem(WRAPPED, JSON.stringify(result.next));
    return result;
  },
  hasProtectedKey: () => readWrapped() !== null,
  async destroy() {
    globalThis.localStorage.removeItem(WRAPPED);
    globalThis.localStorage.removeItem(M0_KEY);
    globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
  },
  dbFilename: async () => globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db',
};
```

`apps/app/src/db/open.ts` (الملف كله):
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';

// Type-only entry: Metro always resolves open.native.ts or open.web.ts first.
export declare function openDb(key: string, dbFilename: string): Promise<AbstractPowerSyncDatabase>;
```

`apps/app/src/db/open.native.ts` (الملف كله):
```ts
import { isSQLCipher } from '@op-engineering/op-sqlite';
import { PowerSyncDatabase } from '@powersync/react-native';
import { AppSchema } from '@engaz/db/client-schema';

export async function openDb(key: string, dbFilename: string): Promise<PowerSyncDatabase> {
  if (!isSQLCipher()) throw new Error('This build has no SQLCipher; refusing to open an unencrypted database');
  const db = new PowerSyncDatabase({ schema: AppSchema, database: { dbFilename, sqliteOptions: { encryptionKey: key } } });
  await db.init();
  return db;
}
```

`apps/app/src/db/open.web.ts` (الملف كله):
```ts
import { PowerSyncDatabase } from '@powersync/web';
import { AppSchema } from '@engaz/db/client-schema';

export async function openDb(key: string, dbFilename: string): Promise<PowerSyncDatabase> {
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: { dbFilename, worker: '/@powersync/worker.js', encryptionKey: key },
    sync: { worker: '/@powersync/worker.js' },
  });
  await db.init();
  return db;
}
```

- [ ] **Step 2: حالة التطبيق (`apps/app/src/app-state.tsx`)**

```tsx
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import {
  ApiError,
  EngazConnector,
  completeLogin,
  createApiClient,
  createTokenManager,
  getLocalDevice,
  getSession,
  hasPin,
  setPin,
  unlockPinAfterPasswordLogin,
  verifyPin,
  wipeLocalData,
  type AuthFailure,
  type LoginResponse,
  type TokenManager,
} from '@engaz/data';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Platform } from 'react-native';
import { API_URL, DEVICE_KIND, POWERSYNC_URL } from './config';
import { keyVault } from './db/key';
import { openDb } from './db/open';

export type Phase =
  | { name: 'booting' }
  | { name: 'login'; message?: string }
  | { name: 'pin-setup' }
  | { name: 'locked'; message?: string }
  | { name: 'ready' }
  | { name: 'error'; message: string };

export const api = createApiClient(API_URL);

interface AppState {
  phase: Phase;
  db: AbstractPowerSyncDatabase | null;
  tokens: TokenManager | null;
  login(identifier: string, password: string): Promise<void>;
  setupPin(pin: string): Promise<void>;
  unlock(pin: string): Promise<void>;
  signOut(): Promise<void>;
  wipe(): Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const value = useContext(AppContext);
  if (!value) throw new Error('useApp must be used inside AppProvider');
  return value;
}

function confirmDataLoss(pending: number): Promise<boolean> {
  const message = `فيه ${pending} عملية لسه ماترفعتش وهتضيع. تكمّل؟`;
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm(message));
  return new Promise((resolve) => {
    Alert.alert('تسجيل خروج', message, [
      { text: 'إلغاء', style: 'cancel', onPress: () => resolve(false) },
      { text: 'خروج ومسح', style: 'destructive', onPress: () => resolve(true) },
    ]);
  });
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ name: 'booting' });
  const [db, setDb] = useState<AbstractPowerSyncDatabase | null>(null);
  const [tokens, setTokens] = useState<TokenManager | null>(null);
  const dbRef = useRef<AbstractPowerSyncDatabase | null>(null);
  const freshKey = useRef<string | null>(null);
  const lastLogin = useRef<LoginResponse | null>(null);

  async function openWith(key: string): Promise<AbstractPowerSyncDatabase> {
    const opened = await openDb(key, await keyVault.dbFilename());
    dbRef.current = opened;
    setDb(opened);
    return opened;
  }

  async function boot(message?: string): Promise<void> {
    try {
      if (keyVault.pinUnlocksKey) {
        if (keyVault.hasProtectedKey()) {
          setPhase({ name: 'locked', message });
          return;
        }
        // A database without a protected key can never be opened again: always start a new file.
        await keyVault.destroy();
        freshKey.current = await keyVault.createKey();
        await openWith(freshKey.current);
        setPhase({ name: 'login', message });
        return;
      }
      const opened = await openWith((await keyVault.loadKey()) ?? (await keyVault.createKey()));
      await afterOpen(opened, message, false);
    } catch (cause) {
      setPhase({ name: 'error', message: cause instanceof Error ? cause.message : String(cause) });
    }
  }

  async function afterOpen(opened: AbstractPowerSyncDatabase, message: string | undefined, pinChecked: boolean): Promise<void> {
    const session = await getSession(opened);
    if (!session) {
      setPhase({ name: 'login', message });
      return;
    }
    if (session.apiUrl !== API_URL) {
      await wipe('السيرفر اتغير، سجّل دخول تاني');
      return;
    }
    if (!keyVault.pinUnlocksKey && !(await hasPin(opened))) {
      setPhase({ name: 'pin-setup' });
      return;
    }
    if (!pinChecked) {
      setPhase({ name: 'locked', message });
      return;
    }
    start(opened);
  }

  function start(opened: AbstractPowerSyncDatabase, initial?: { accessToken: string; accessExpiresAt: string }): void {
    const manager = createTokenManager({ db: opened, api, onAuthFailure: (failure) => void handleFailure(failure) });
    if (initial) manager.setInitial(initial);
    setTokens(manager);
    const connector = new EngazConnector({
      apiUrl: API_URL,
      powersyncUrl: POWERSYNC_URL,
      getToken: () => manager.getAccessToken(),
      getDeviceId: async () => (await getLocalDevice(opened))?.deviceId ?? '',
      onApiError: (error) => {
        manager.handleApiError(error);
      },
    });
    // Keeps retrying in the background while offline; never blocks the UI.
    void opened.connect(connector);
    setPhase({ name: 'ready' });
  }

  async function handleFailure(failure: AuthFailure): Promise<void> {
    if (failure.kind === 'device_revoked' && failure.wipe) {
      await wipe('الجهاز اتلغى من الإدارة واتمسح');
      return;
    }
    await dbRef.current?.disconnect();
    setTokens(null);
    setPhase({ name: 'login', message: failure.kind === 'device_revoked' ? 'الجهاز ده اتلغى من الإدارة' : 'لازم تسجّل دخول تاني' });
  }

  async function wipe(message: string): Promise<void> {
    const current = dbRef.current;
    if (current) {
      await wipeLocalData(current).catch(() => undefined);
      await current.close().catch(() => undefined);
    }
    dbRef.current = null;
    setDb(null);
    setTokens(null);
    freshKey.current = null;
    await keyVault.destroy();
    await boot(message);
  }

  async function login(identifier: string, password: string): Promise<void> {
    const opened = dbRef.current;
    if (!opened) throw new Error('The database is not open');
    // A7: a device left by M0 or by a half-finished login has no session; start clean.
    if ((await getLocalDevice(opened)) && !(await getSession(opened))) await wipeLocalData(opened);
    const device = await getLocalDevice(opened);
    let response: LoginResponse;
    try {
      response = await api.login(identifier, password, { kind: DEVICE_KIND, ...(device ? { deviceId: device.deviceId } : {}) });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'device_unknown') {
        await wipeLocalData(opened);
        response = await api.login(identifier, password, { kind: DEVICE_KIND });
      } else if (error instanceof ApiError && error.code === 'device_revoked' && error.body.wipe === true) {
        await wipe('الجهاز اتلغى من الإدارة واتمسح');
        return;
      } else {
        throw error;
      }
    }
    await completeLogin(opened, API_URL, response);
    if (!keyVault.pinUnlocksKey) await unlockPinAfterPasswordLogin(opened);
    lastLogin.current = response;
    const needsPin = keyVault.pinUnlocksKey ? !keyVault.hasProtectedKey() : !(await hasPin(opened));
    if (needsPin) {
      setPhase({ name: 'pin-setup' });
      return;
    }
    start(opened, response);
  }

  async function setupPin(pin: string): Promise<void> {
    const opened = dbRef.current;
    if (!opened) throw new Error('The database is not open');
    if (keyVault.pinUnlocksKey) {
      if (!freshKey.current) throw new Error('No key to protect');
      await keyVault.protectWithPin(freshKey.current, pin);
      freshKey.current = null;
    } else {
      await setPin(opened, pin);
    }
    start(opened, lastLogin.current ?? undefined);
  }

  async function unlock(pin: string): Promise<void> {
    if (keyVault.pinUnlocksKey) {
      const result = await keyVault.unlockWithPin(pin);
      if (!result.ok) {
        if (result.locked) {
          // A5 on the web: the key is gone with the PIN; data comes back from the server after login.
          await wipe('الـ PIN اتقفل بعد 5 محاولات غلط. سجّل دخول تاني');
          return;
        }
        setPhase({ name: 'locked', message: `PIN غلط، فاضل ${result.attemptsLeft} محاولات` });
        return;
      }
      const opened = await openWith(result.dbKeyHex);
      await afterOpen(opened, undefined, true);
      return;
    }
    const opened = dbRef.current;
    if (!opened) throw new Error('The database is not open');
    const check = await verifyPin(opened, pin);
    if (check.ok) {
      start(opened);
      return;
    }
    if (check.locked) {
      // A5 on native: an online password login unlocks the PIN again; local data stays.
      setPhase({ name: 'login', message: 'الـ PIN اتقفل. سجّل دخول بالباسورد' });
      return;
    }
    setPhase({ name: 'locked', message: `PIN غلط، فاضل ${check.attemptsLeft} محاولات` });
  }

  async function signOut(): Promise<void> {
    const opened = dbRef.current;
    if (opened) {
      const pending = (await opened.getUploadQueueStats()).count;
      if (pending > 0 && !(await confirmDataLoss(pending))) return;
      const [device, session] = await Promise.all([getLocalDevice(opened), getSession(opened)]);
      if (device && session) await api.logout(session.refreshToken, device.deviceId).catch(() => undefined);
    }
    await wipe('اتسجّل الخروج');
  }

  useEffect(() => {
    void boot();
  }, []);

  const value: AppState = { phase, db, tokens, login, setupPin, unlock, signOut, wipe: () => wipe('اتمسحت بيانات الجهاز') };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
```

- [ ] **Step 3: الشاشات**

`apps/app/src/screens/LoginScreen.tsx`:
```tsx
import { ApiError } from '@engaz/data';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../app-state';

function loginErrorText(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.code === 'invalid_credentials') return 'الإيميل أو الباسورد غلط';
    if (cause.code === 'too_many_attempts') return 'محاولات كتير غلط. استنى ربع ساعة';
    if (cause.code === 'device_revoked') return 'الجهاز ده اتلغى من الإدارة. امسح بيانات الجهاز وسجّل كجهاز جديد';
    return `السيرفر رفض الدخول (${cause.code})`;
  }
  return 'مفيش اتصال بالسيرفر. أول دخول على أي جهاز لازم يبقى online';
}

export function LoginScreen({ message }: { message?: string }) {
  const app = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await app.login(identifier.trim(), password);
    } catch (cause) {
      setError(loginErrorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>إنجاز</Text>
      {message ? <Text>{message}</Text> : null}
      <TextInput style={styles.input} accessibilityLabel="الإيميل أو الموبايل" autoCapitalize="none" keyboardType="email-address" value={identifier} onChangeText={setIdentifier} />
      <TextInput style={styles.input} accessibilityLabel="الباسورد" secureTextEntry value={password} onChangeText={setPassword} />
      <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} disabled={busy} onPress={() => void submit()}>
        <Text>دخول</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      <Pressable accessibilityRole="button" style={styles.button} onPress={() => void app.wipe()}>
        <Text>مسح بيانات الجهاز</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 28, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
});
```

`apps/app/src/screens/PinScreen.tsx`:
```tsx
import { isAcceptablePin } from '@engaz/data';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../app-state';

export function PinScreen({ mode, message }: { mode: 'setup' | 'unlock'; message?: string }) {
  const app = useApp();
  const [pin, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(): Promise<void> {
    setError(null);
    if (mode === 'setup' && !isAcceptablePin(pin)) {
      setError('الـ PIN 6 أرقام، من غير رقم متكرر ولا أرقام متسلسلة');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'setup') await app.setupPin(pin);
      else await app.unlock(pin);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
      setPinValue('');
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.title}>{mode === 'setup' ? 'اختار PIN للدخول offline' : 'اكتب الـ PIN'}</Text>
      {message ? <Text>{message}</Text> : null}
      <TextInput style={styles.input} accessibilityLabel="PIN" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPinValue} />
      <Pressable accessibilityRole="button" style={styles.button} disabled={busy} onPress={() => void submit()}>
        <Text>{mode === 'setup' ? 'حفظ الـ PIN' : 'فتح'}</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 24, gap: 12, justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '700' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 10, fontSize: 22, letterSpacing: 8 },
  button: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 10, backgroundColor: '#f59e0b' },
});
```

`apps/app/app/_layout.tsx` (الملف كله):
```tsx
import '../src/polyfills';
import { PowerSyncContext } from '@powersync/react';
import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { AppProvider, useApp } from '../src/app-state';
import { LoginScreen } from '../src/screens/LoginScreen';
import { PinScreen } from '../src/screens/PinScreen';

function Centered({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>{children}</View>;
}

function Gate() {
  const { phase, db } = useApp();
  switch (phase.name) {
    case 'booting':
      return (
        <Centered>
          <ActivityIndicator />
        </Centered>
      );
    case 'error':
      return (
        <Centered>
          <Text>{phase.message}</Text>
        </Centered>
      );
    case 'login':
      return <LoginScreen message={phase.message} />;
    case 'pin-setup':
      return <PinScreen mode="setup" />;
    case 'locked':
      return <PinScreen mode="unlock" message={phase.message} />;
    case 'ready':
      return db ? (
        <PowerSyncContext.Provider value={db}>
          {/* iOS 26+ (Liquid Glass) defaults to a transparent header over the content; keep the content below it. */}
          <Stack screenOptions={{ title: 'إنجاز', headerTransparent: false }} />
        </PowerSyncContext.Provider>
      ) : null;
  }
}

export default function RootLayout() {
  return (
    <AppProvider>
      <Gate />
    </AppProvider>
  );
}
```

`apps/app/app/index.tsx` (الملف كله):
```tsx
import { usePowerSync, useQuery, useStatus } from '@powersync/react';
import {
  createDraftVoucher,
  finalizeVoucher,
  getLocalPrincipal,
  MY_CASH_BOXES_SQL,
  PeriodClosedError,
  PermissionDeniedError,
  VOUCHERS_SQL,
  type CashBoxListRow,
  type VoucherListRow,
} from '@engaz/data';
import { can, hasProjectScope, type Principal } from '@engaz/domain';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useApp } from '../src/app-state';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HomeScreen() {
  const db = usePowerSync();
  const status = useStatus();
  const app = useApp();
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [amount, setAmount] = useState('1500');
  const [message, setMessage] = useState('');

  useEffect(() => {
    void getLocalPrincipal(db).then(setPrincipal);
  }, [db]);

  const { data: vouchers } = useQuery<VoucherListRow>(VOUCHERS_SQL);
  const { data: boxes } = useQuery<CashBoxListRow>(MY_CASH_BOXES_SQL, [principal?.deviceId ?? '']);
  const box = boxes[0];
  const canWrite = principal !== null && can(principal.role, 'pv.write');
  const projectId = principal && hasProjectScope(principal.role) ? (principal.projectIds[0] ?? null) : null;

  async function postVoucher(): Promise<void> {
    if (!box) return;
    try {
      const id = await createDraftVoucher(db, { docDate: today(), amount, cashBoxId: box.id, expenseAccount: '5201-LABOR', projectId, memo: null });
      setMessage(`اترحّل: ${await finalizeVoucher(db, id)}`);
    } catch (cause) {
      if (cause instanceof PeriodClosedError) setMessage('الفترة مقفولة على الجهاز ده');
      else if (cause instanceof PermissionDeniedError) setMessage(`مش مسموح: ${cause.reason}`);
      else setMessage(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.status}>{principal ? `الدور: ${principal.role}` : '...'}</Text>
      <Text>
        {status.connected ? 'متصل' : 'offline'} · آخر مزامنة: {status.lastSyncedAt?.toLocaleTimeString() ?? 'لسه'}
      </Text>
      {!canWrite ? (
        <Text>قراءة بس</Text>
      ) : box ? (
        <View style={styles.row}>
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="المبلغ" />
          <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void postVoucher()}>
            <Text>ترحيل سند صرف</Text>
          </Pressable>
        </View>
      ) : (
        <Text>مفيش خزنة مملوكة للجهاز ده</Text>
      )}
      <View style={styles.row}>
        {principal?.role === 'owner' ? (
          <Link href="/devices" style={styles.button}>
            الأجهزة
          </Link>
        ) : null}
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void app.signOut()}>
          <Text>تسجيل خروج</Text>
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
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 8, minWidth: 120 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
});
```

`apps/app/app/devices.tsx`:
```tsx
import type { AdminDevice } from '@engaz/data';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { api, useApp } from '../src/app-state';

export default function DevicesScreen() {
  const app = useApp();
  const [devices, setDevices] = useState<AdminDevice[]>([]);
  const [message, setMessage] = useState('');

  async function load(): Promise<void> {
    if (!app.tokens) return;
    setDevices((await api.listDevices(await app.tokens.getAccessToken())).devices);
  }

  async function revoke(id: string, wipe: boolean): Promise<void> {
    if (!app.tokens) return;
    try {
      await api.revokeDevice(await app.tokens.getAccessToken(), id, wipe);
      await load();
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : String(cause));
    }
  }

  useEffect(() => {
    load().catch((cause: unknown) => setMessage(cause instanceof Error ? cause.message : String(cause)));
  }, [app.tokens]);

  return (
    <View style={styles.screen}>
      <Text>{message}</Text>
      <FlatList
        data={devices}
        keyExtractor={(device) => device.id}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Text>
              {item.code} · {item.displayName} · {item.revokedAt ? (item.wipeRequested ? 'ملغي ومتمسح' : 'ملغي') : 'شغال'}
            </Text>
            {item.revokedAt ? null : (
              <View style={styles.row}>
                <Pressable accessibilityRole="button" style={styles.button} onPress={() => void revoke(item.id, false)}>
                  <Text>إلغاء</Text>
                </Pressable>
                <Pressable accessibilityRole="button" style={[styles.button, styles.danger]} onPress={() => void revoke(item.id, true)}>
                  <Text>إلغاء ومسح</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#eee', gap: 6 },
  row: { flexDirection: 'row', gap: 8 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  danger: { backgroundColor: '#fca5a5' },
});
```

امسح الجلسة القديمة:
```bash
git rm apps/app/src/session.ts
```

- [ ] **Step 4: شيل الـ API القديم من `packages/data/src/api-client.ts` وtypecheck**

مفيش حد بقى بيستخدمهم (converge اتكتب في Task 19 والتطبيق في الـ Task دي). امسح `DeviceRegistration`، والدالتين `devToken` و`registerDevice`، وخلّي توقيع `createApiClient` كده:
```ts
export function createApiClient(baseUrl: string, options: { fetchImpl?: typeof fetch } = {}) {
```

Run: `grep -rn "devToken\|registerDevice\|DEV_SECRET\|SPIKE_DEV_SECRET" apps packages tools --include=*.ts --include=*.tsx; pnpm --filter @engaz/app typecheck && pnpm typecheck`
Expected: الـ grep مابيطلّعش أي سطر، والـ typecheck من غير أخطاء.

- [ ] **Step 5: جهّز الـ stack والبيانات**

Run:
```bash
pnpm stack:up
pnpm --filter @engaz/db db:migrate
pnpm --filter @engaz/api seed:dev
pnpm --filter @engaz/api dev   # in the background; listens on 127.0.0.1:3000
```
Expected: `dev company seeded: 7 users, ...` و`api listening on http://127.0.0.1:3000`.

- [ ] **Step 6: فحص الويب بـ Playwright headless (من غير أي نافذة)**

شغّل الويب في الخلفية من غير ما يفتح متصفح:
```bash
pnpm --filter @engaz/app run web:assets
cd apps/app && BROWSER=none CI=1 npx expo start --web --port 8081
```

اكتب `$SCRATCHPAD/m1a-web-check.mjs` (برا الريبو؛ لو `playwright` مش متسطب في `$SCRATCHPAD`: `cd $SCRATCHPAD && npm i playwright@1.65.1 && npx playwright install chromium`):
```js
import { chromium } from 'playwright';

const WEB = 'http://localhost:8081';
const API = 'http://localhost:3000';
const PASSWORD = process.env.DEV_SEED_PASSWORD;
if (!PASSWORD) throw new Error('DEV_SEED_PASSWORD is required');

async function apiCall(method, path, body, token) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${await response.text()}`);
  return response.status === 204 ? {} : response.json();
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const step = async (label, fn) => {
  await fn();
  console.log(`PASS ${label}`);
};
try {
  await page.goto(WEB);
  await step('login as engineer1 on the web', async () => {
    await page.getByLabel('الإيميل أو الموبايل').fill('engineer1@engaz.test');
    await page.getByLabel('الباسورد').fill(PASSWORD);
    await page.getByRole('button', { name: 'دخول' }).click();
    await page.getByLabel('PIN').waitFor({ timeout: 30_000 });
  });
  await step('set a PIN and land on the engineer home', async () => {
    await page.getByLabel('PIN').fill('482917');
    await page.getByRole('button', { name: 'حفظ الـ PIN' }).click();
    await page.getByText('الدور: engineer').waitFor({ timeout: 30_000 });
  });
  await step('reload asks for the PIN and opens with the API and PowerSync unreachable', async () => {
    await page.route('**/api/**', (route) => route.abort());
    await page.route('**:8080/**', (route) => route.abort());
    await page.reload();
    await page.getByLabel('PIN').fill('482917');
    await page.getByRole('button', { name: 'فتح' }).click();
    await page.getByText('الدور: engineer').waitFor({ timeout: 30_000 });
    await page.unroute('**/api/**');
    await page.unroute('**:8080/**');
  });
  const owner = await apiCall('POST', '/api/auth/login', { identifier: 'owner@engaz.test', password: PASSWORD, device: { kind: 'desktop' } });
  const { devices } = await apiCall('GET', '/api/admin/devices', null, owner.accessToken);
  const webDevice = devices.filter((d) => d.kind === 'web' && !d.revokedAt && d.displayName === 'مهندس موقع 1').at(-1);
  await step('the owner gives that web device a custody box and it syncs down', async () => {
    const { id } = await apiCall('POST', '/api/admin/cash-boxes', { name: 'عهدة ويب', kind: 'custody', accountCode: `1301-${webDevice.code}` }, owner.accessToken);
    await apiCall('PUT', `/api/admin/cash-boxes/${id}/owner`, { deviceId: webDevice.id }, owner.accessToken);
    await page.reload();
    await page.getByLabel('PIN').fill('482917');
    await page.getByRole('button', { name: 'فتح' }).click();
    await page.getByRole('button', { name: 'ترحيل سند صرف' }).waitFor({ timeout: 60_000 });
  });
  await step('post a voucher with the device number', async () => {
    await page.getByRole('button', { name: 'ترحيل سند صرف' }).click();
    await page.getByText(new RegExp(`اترحّل: PV-${webDevice.code}-\\d{4}-\\d{6}`)).waitFor({ timeout: 30_000 });
  });
  await step('revoke with wipe sends the device back to login, wiped', async () => {
    await apiCall('POST', `/api/admin/devices/${webDevice.id}/revoke`, { wipe: true }, owner.accessToken);
    await page.reload();
    await page.getByLabel('PIN').fill('482917');
    await page.getByRole('button', { name: 'فتح' }).click();
    await page.getByText('الجهاز اتلغى من الإدارة واتمسح').waitFor({ timeout: 60_000 });
  });
} finally {
  await browser.close();
}
```

Run: `DEV_SEED_PASSWORD=<value from infra/dev/.env> node $SCRATCHPAD/m1a-web-check.mjs`
Expected: 6 سطور `PASS` ومن غير exceptions. اقفل `expo start` بعدها.

- [ ] **Step 7: فحص Android على الـ emulator الـ headless**

```bash
emulator -avd engaz-test -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect &
adb -s emulator-5554 wait-for-device
cd apps/app && npx expo run:android --device emulator-5554
```
Expected: الـ dev build بيتبني ويتسطب على `emulator-5554` (Metro شغال في الخلفية).

اكتب `$SCRATCHPAD/m1a-android.yaml`:
```yaml
appId: com.engaz.erp.dev
---
- launchApp:
    clearState: true
- tapOn: "الإيميل أو الموبايل"
- inputText: "treasurer@engaz.test"
- tapOn: "الباسورد"
- inputText: ${PASSWORD}
- tapOn: "دخول"
- extendedWaitUntil:
    visible: "PIN"
    timeout: 30000
- tapOn: "PIN"
- inputText: "482917"
- tapOn: "حفظ الـ PIN"
- extendedWaitUntil:
    visible: "الدور: treasurer"
    timeout: 30000
- stopApp
- launchApp
- tapOn: "PIN"
- inputText: "482917"
- tapOn: "فتح"
- assertVisible: "الدور: treasurer"
```

Run: `maestro --device emulator-5554 test -e PASSWORD="$DEV_SEED_PASSWORD" $SCRATCHPAD/m1a-android.yaml && adb -s emulator-5554 emu kill`
Expected: كل خطوات الـ flow `COMPLETED`، والـ emulator بيتقفل.

- [ ] **Step 8: شغّل كل حاجة من الجذر**

Run: `pnpm test && pnpm typecheck`
Expected: كل الـ tasks في turbo `successful`، ومفيش اختبار فاشل.

- [ ] **Step 9: Commit**

```bash
git add apps/app packages/data/src/api-client.ts
git commit -m "feat(app): real login, offline PIN, PIN-wrapped web key, role-aware home, owner device revoke and remote wipe"
git push
```

---

## شروط تسليم M1a

مشتقة من شروط تسليم M1 في الخريطة، في حدود M1a بس (الرئيسية حسب الدور على كل المنصات، والـ CI، والـ staging بباك أب في M1b وM1c).

1. **الاختبارات:** `pnpm test` من الجذر أخضر، و`pnpm typecheck` نضيف في كل المشاريع.
2. **كل دور بيدخل:** مستخدم من كل دور من الستة بيدخل بالباسورد (اختبارات `auth.test.ts` و`admin.test.ts`)، والدخول offline بالـ PIN شغال على الويب (Playwright headless) وعلى Android (`engaz-test` headless). الـ PIN بيتقفل بعد 5 محاولات (`pin.test.ts`).
3. **المزامنة حسب الصلاحيات:** `apps/api/test/streams.test.ts` على صورة PowerSync `1.29.1` الحقيقية بيثبت إن كل دور بياخد الصفوف اللي من حقه بس، ومن غير أي صف من شركة تانية، وإن تعطيل مستخدم أو إضافة مشروع لمهندس بيوصل للجهاز من غير توكن جديد.
4. **converge حسب الدور:** `pnpm --filter @engaz/spike converge` محلي بيطلّع `34/34 PASS` وexit 0: نطاق كل دور، ورفض رفع باسم جهاز تاني، ورفض ملف متزوّر بمفتاح جهاز تاني، ورفض استيراد من غير `sync.import`، وحجز سند المراجع `forbidden`، ومفيش فجوات ولا تكرار، والفترة المقفولة محجوزة ومارجعتش، وإعادة الرفع من غير حجز غلط، والجهاز الملغي بياخد `device_revoked wipe=true`.
5. **الإلغاء والمسح عن بعد:** صاحب الشركة بيلغي جهاز بمسح، والجهاز أول ما يتصل بيمسح بياناته ومفتاحه ويرجع لشاشة الدخول (فحص الويب في Task 20، و`auth.test.ts` في `packages/data`).
6. **RLS:** `packages/db/test/migrations.test.ts` بيثبت عزل الشركات من غير `WHERE`، ورفض الكتابة لشركة تانية، وإن كل جدول فيه `company_id` عليه RLS، وإن `audit_log` append-only حتى لصاحب الجدول. وكل استعلام للـ API بيعدّي من `withTenant`.
7. **سجل التعديلات:** كل إنشاء وتعديل وإلغاء وترحيل على الجهاز بيكتب صف في `audit_log` في نفس الـ transaction، وبيتزامن، والسيرفر بيقبله append-only بوقت الجهاز ووقت السيرفر.
8. **المعيار 5 (5.14) بقى ناجح محلي:** `packages/data/test/crash.test.ts` بيقتل process بـ SIGKILL في نص `finalizeVoucher` ومفيش فجوة ولا رقم مكرر.
9. **dev routes و127.0.0.1:** `config.test.ts` بيثبت إن الـ API بيسمع على `127.0.0.1` افتراضياً، والـ dev routes مقفولة إلا بـ `ENABLE_DEV_ROUTES=1` وسر 32 حرف، وممنوعة في production. ومفيش `EXPO_PUBLIC_DEV_SECRET` في التطبيق.
10. **الريبو public:** `git diff master...m1a-auth-roles-sync | grep -nE '([0-9]{1,3}\.){3}[0-9]{1,3}|BEGIN (RSA|OPENSSH) PRIVATE KEY|/home/'` مابيطلعش غير `127.0.0.1` و`10.0.2.2` و`0.0.0.0` (الـ bind جوه كونتينر staging)، ومفيش أي سر.

## Self-Review

**1. تغطية النطاق:**

| المطلوب | Task |
|---|---|
| مستخدمين + argon2id | 4، 7، 8، 10 |
| JWT قصير + refresh مربوط بالجهاز (rotation) | 7، 8، 15 |
| PIN offline | 16، 19 |
| إلغاء الجهاز + مسح عن بعد | 8، 10، 15، 19، 20 |
| dev routes opt-in بسر إجباري + `127.0.0.1` | 5، 8، 19، 20 |
| الأدوار الستة: نطاق المشروعات، حدود الاعتماد، ملكية الخزنة والمخزن لجهاز واحد | 2، 4، 10، 13 |
| الصلاحيات في الواجهة (`packages/data`) والمزامنة والاستقبال | 17، 9، 13 |
| Sync Streams حسب الدور + اختبار نطاق كل دور | 9 |
| سجل تعديلات append-only بيتزامن | 4، 8، 14، 17 |
| RLS على `company_id` | 4، 5 |
| claim `device_id` يتفحص في الرفع والاستيراد | 7، 11 |
| مفتاح ملف مزامنة لكل جهاز | 6 |
| zod schemas مشتركة يستخدمها `createDraftVoucher` و`finalizeVoucher` والاستقبال | 3، 13، 17 |
| المستند المترحّل دايماً صف `quarantined` مع كل سبب | 13 |
| op identity (`rev` + tombstones): المسودة المعدّلة، DELETE، الرجوع القديم من ملف متأخر | 13، 17 |
| صف الحجز في savepoint + fallback + قص + hash في مفتاح منع التكرار | 12 |
| `created_at` الجهاز جنب وقت السيرفر | 13، 14 |
| عدادات لكل كود جهاز | 1، 17 |
| `sumMoney` | 1 |
| golden test لـ `ENGAZ_NAMESPACE` | 1 |
| اختبار parity للأعمدة بين الجهاز والسيرفر | 4 |
| `setWhere`/الكتابة بتتفحص `device_id` كمان | 13 (`writeVoucher`) |
| `lock_timeout` على قفل الاستقبال | 12 |
| SIGKILL حقيقي بـ `@powersync/node` | 18 |
| فحص صلاحية `/api/sync/import-file` (تقرير M0، مهمة 3.1) | 11 |
| مقارنة صفوف القيود من الجهاز (تقرير M0، 1.10) | 14 |
| مسار إعادة التسجيل وتغيير السيرفر (تقرير M0، 2.2) | 8 (`device_unknown`)، 19 (`apiUrl`) |
| مفتاح الويب ورا الـ PIN (تقرير M0، 2.3، جزء الويب) | 16، 19 |
| رفض `"NaN"`/`"Infinity"` في الفلوس (ledger) | 1 |
| شكل ملف المزامنة يتفحص + IV طوله 12 (ledger) | 6 |
| تحديث الخريطة: M1 = M1a/M1b/M1c | الـ commit بتاع الخطة دي |

**حاجات بره M1a متسجلة عشان ماتضيعش:** `schema_version` مع كل رفع (5.13) → M2 لما يبدأ تطوير الـ schema بجد. `safeStorage` في Electron (5.12) وتحويل `apps/desktop` لـ TypeScript → M1c. raw key ولا passphrase لـ SQLCipher و`android.allowBackup` → M1c قبل أي داتا حقيقية. مستند التسليم والاستلام مع نقل الملكية (5.4) → M2 (الخزائن) وM4 (المخازن). جدول `approvals` والأحداث وشاشاتها (5.7، 6.8) → M2، والقرار A11 جاهز ليها. فحص الملكية في أذونات المخزن → M4 (القاعدة `canOwnAsset` والجدول جاهزين). نشر M1a على staging (مع نسخة احتياطية بسبب A14) → M1c. حد لعدد العمليات في الرفع الواحد، والفترة اللي مش موجودة بتتعامل كأنها مفتوحة (تقرير M0، تفاصيل صغيرة) → M2 مع تقسيم ملف المزامنة وموديول الفترات. `audience` الثابت في `service.yaml`، و`cors origin:true`، وأكواد Fastify الداخلية في الردود → M1c مع تقوية السيرفر.

**2. فحص الـ placeholders:** مفيش "TBD" ولا "similar to Task N". كل خطوة كود فيها الكود كامل. التعديلين الصغيرين في Task 17 على التطبيق وconverge كود حقيقي بيعدّي الـ typecheck، وconverge بيتكتب كامل في Task 19 والتطبيق في Task 20. القيم اللي من بره الريبو: `$SCRATCHPAD` (فولدر الـ agent) و`DEV_SEED_PASSWORD` (من `infra/dev/.env` المحلي).

**3. اتساق الأنواع:** `Principal` و`CashBoxRef` و`VoucherDenial` (Task 2) هي نفسها في `packages/data` (Task 17) والاستقبال (Task 13). `IngestContext.principal` بيتبني في `loadIngestContext` (Task 11) وبيتستخدم في `applyVoucherOp` (Task 13) و`applyAuditOp` (Task 14). `AccessClaims` (Task 7) هو اللي بيرجعه `requireAuth` (Task 8) وبيتستخدم في كل المسارات. `ingestOps(db, ctx, ops, { lockTimeoutMs })` من Task 12 هو اللي المسارين بينادوه. `LoginResponse`/`RefreshResponse` في `packages/data` (Task 15) نفس شكل `LoginResult` و`SessionTokens & { user }` في `apps/api` (Task 8). `counterKey(deviceCode, type, year)` (Task 1) نفس اللي في `finalizeVoucher` (Task 17) واختبار SIGKILL (`'M07:PV:2026'`). `UnwrapResult` (Task 16) هو نوع `KeyVault.unlockWithPin` (Task 20).
