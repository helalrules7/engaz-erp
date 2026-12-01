# M1c-1: الريبو والـ CI والتقوية (Repo, CI and Hardening) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** كل حاجة في M1c تتعمل جوه الريبو من غير ما نلمس السيرفر ولا أي حساب برا: أدوات الريبو (`nodeLinker` وeslint و`noUncheckedIndexedAccess` وتنضيف تبعيات القالب)، وتقوية أدوار Postgres وRLS والـ API، وpepper لباسوردات المستخدمين (قرار D-T3)، وتنضيف جلسات الـ refresh من غير ما رسالة المسح لجهاز مسروق تضيع، وتغيير المفتاح الرئيسي من غير ما ملف أو نسخة escrow تضيع (وشيل القديم خطوة متفحوصة)، واستيراد ملف من جهاز السيرفر نسيه بعد restore، وقرار مفتاح SQLCipher و`allowBackup` وkeychain الـ iOS، وElectron بـ TypeScript ومتقوّي ومفتاحه في `safeStorage` ومعاه نسخة escrow لو الـ keychain وقع، وstack السيرفر كامل (صور مثبتة بالـ digest، وpgBackRest باسترجاع من repo1 وrepo2، وUptime Kuma) بيتجرب على Docker محلي، وفحوصات التسليم بتاعة M1b (ومعاها C1 وقاعدة الشغل المحلي) متسجلة في الريبو، وCI على GitHub Actions أخضر.

**Architecture:** شغل M1c اتقسم على خطتين لأنه أكبر من 22 task. **الخطة دي (M1c-1)** كلها شغل ريبو: كود واختبارات وإعدادات وسكريبتات، ومفيش فيها أي أمر على السيرفر؛ الخطوة الوحيدة اللي بره الريبو هي إعداد متغير واحد في GitHub في آخر Task 18، ومتعلّمة نقطة توقف للمالك. **الخطة التانية** `docs/superpowers/plans/2026-11-30-m1c2-deploy-packaging.md` (M1c-2) فيها تغليف Electron والتحديث الأوتوماتيك وEAS، وأدوات التشغيل، وكل خطوات السيرفر والحسابات (كل واحدة نقطة توقف للمالك)، وبتبدأ بعد ما M1c-1 يخلص. stack السيرفر الجديد (`infra/server/`) بيشتغل بنفس الملفات في 3 أماكن: على جهاز المطوّر (`smoke.sh local`)، وفي CI (`smoke.sh ci`)، وعلى السيرفر (M1c-2). الـ API بيدخل Postgres بدور `engaz_api` اللي مابيملكش ولا جدول، وPowerSync بدور `engaz_powersync` (REPLICATION + BYPASSRLS + قراية جداول الـ publication بس)، والـ migrations بس اللي بتشتغل بصاحب الداتابيز. الـ CI بيشتغل على `push` بس، من غير أي سر، وبيبني stack السيرفر نفسه ويشغّل عليه converge وفحوصات الويب والديسكتوب واختبار الباك أب والاسترجاع من repo1 ومن repo2 (MinIO محلي).

**Tech Stack:** Node 26، pnpm 12.23.0، Turborepo 2.11، TypeScript 7.0.2 (التطبيق و`@engaz/eslint-config` على ~6.0.3)، Vitest 5.1.2، ESLint 10.16.0 + typescript-eslint 8.74.0 + eslint-plugin-react-hooks 7.1.1، Fastify 5.12 + Drizzle 0.45.4، Testcontainers 12.2.2، PostgreSQL 18 + pgBackRest (من مستودع PGDG جوه صورة postgres)، PowerSync 1.29.1 (digest)، Uptime Kuma 2.5.12 (digest)، MinIO (repo2 بتاع الـ smoke بس، digest)، esbuild 0.28.2، Electron 45.5.0، Expo SDK 58، Playwright 1.65.1، Maestro 2.13، GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-11-29-contracting-erp-design.md` (الأقسام 4.3 و5.12 و8.4 و10 و11) · **Roadmap:** `docs/superpowers/plans/2026-11-29-roadmap.md` (مهام M1 رقم 1 و10، وصف M1c) · **تقرير M0:** `docs/superpowers/spikes/2026-11-29-m0-report.md` · **المؤجلات:** `.superpowers/sdd/progress.md` و`m1a-final-review.md` و`m1a-carry-forward.md` و`m1b-carry-forward.md` و`m1b-final-review.md` (محلية، مش في git) · **قرارات المالك:** `.superpowers/sdd/m1a-decisions.md` و`m1b-decisions.md` و`m1c-decisions.md` (محلية)

**الفرع:** `m1c1-repo-ci-hardening` من `master` (`f0c78e0` أو أحدث). commit بعد كل task، و`git push` بعد كل task.

## Global Constraints

- TypeScript `strict` في كل الـ packages، وممنوع `any` في كود الإنتاج.
- قواعد M1a وM1b كلها سارية: الفلوس بـ decimal.js بس؛ المستند المترحّل مابيتعدلش؛ السيرفر مابيرفضش بيانات جهاز (بيخزن ويحجز ويرد 2xx، والـ 5xx للأعطال المؤقتة بس)؛ كل جدول عليه `company_id` وRLS، وكل استعلام للـ API على بيانات شركة جوه `withTenant(db, companyId, fn)`، والبحث قبل ما نعرف الشركة بالدوال الـ SECURITY DEFINER بس.
- **الشغل المحلي مابيضيعش أبداً** (قاعدة ملزمة من أحمد): قبل أي مسح محلي الجهاز بيعدّ طابور الرفع، ولو فيه شغل بيطلب تصدير ملف مزامنة وموافقة صريحة بعد التصدير. الاستثناء الوحيد "إلغاء ومسح" من صاحب الشركة (A6). الجلسة اللي خلصت مابتمسحش حاجة: المزامنة بس اللي بتستنى دخول بالباسورد، وبعده نفس الجهاز بيرفع طابوره. أي تغيير في المفاتيح أو شكل الداتابيز لازم يفتح الداتابيز الموجودة زي ما هي (مفيش rekey ولا مسح لداتا موجودة).
- الأدوات: Node 26 (`.nvmrc` = `26`)، pnpm `12.23.0` وإعداداته في `pnpm-workspace.yaml` (`allowBuilds` و`nodeLinker`)، وأي تبعية native لازم ياخد سطر `allowBuilds` في نفس الـ commit. قبل أي تبعية جديدة: `npm view <pkg>@<version> version engines`. النسخ دي اتشافت في 2026-11-30: `eslint@10.16.0`، `@eslint/js@10.0.1`، `typescript-eslint@8.74.0` (بيطلب `typescript <6.1.0`، عشان كده جوه `tools/eslint-config` بـ `typescript@~6.0.3`)، `eslint-plugin-react-hooks@7.1.1`، `globals@17.14.0`، `esbuild@0.28.2`، `playwright@1.65.1`، `electron@45.5.0`.
- الصور مثبتة بالـ digest: `node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9`، و`postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328` (18.7)، و`journeyapps/powersync-service:1.29.1@sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635`، و`louislam/uptime-kuma:2.5.12@sha256:8e4b6bef96417ec98a35dc103c99cc64fc229a01e584e56d95d9004d2003c02a`. صورة MinIO اللي الـ smoke بس بيستعملها كـ repo2 (`infra/server/smoke-s3.yaml`، عمرها ما بتشتغل على السيرفر) بتتثبّت بالـ digest في Task 15 Step 3، لأن الخطة اتكتبت من غير نت. الـ GitHub Actions مثبتة بالـ commit SHA: `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1)، `actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1` (v7.1.0)، `pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115` (v6.1.1)، `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9` (v7.0.2).
- **الريبو PUBLIC:** ممنوع أي قيمة خاصة بالسيرفر (IP، مسار مفتاح SSH، مستخدم لوحة التحكم، مسارات home أو الباك أب، أسماء مواقع تانية، نظام السيرفر ونسخته، اسم منتج لوحة التحكم) وممنوع أي سر. M1c-1 مابيتصلش بالسيرفر خالص. ممنوع طباعة أي سر أو لصقه في أمر: كل فحص بيقرا القيم من البيئة (`set -a; . infra/dev/.env; set +a`)، وسكريبت `infra/server/make-env.sh` بيكتب الأسرار في ملفات بصلاحية 600 ومابيطبعش غير أسامي المفاتيح. ممنوع commit لـ `.env` أو `SERVER.md` أو أي ملف `.env.*` غير `.env.example`.
- **فحص الريبو public** قبل كل commit فيه docs أو infra أو CI (بيقرا قايمة الكلمات المحلية، ومابيكتبش أي كلمة منها):
  ```bash
  WORDS=.superpowers/public-scan-words.txt
  test -s "$WORDS" || { echo "missing $WORDS: ask the controller for it"; exit 1; }
  git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
  git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs | sort -u
  ```
  الأول مابيطلّعش حاجة، والتاني مابيطلّعش غير `0.0.0.0` و`10.0.2.2` و`127.0.0.1`. **تنبيه:** اسم runner الـ Linux القياسي بتاع GitHub فيه كلمة من القايمة، فمابيتكتبش في أي ملف: الـ workflow بياخده من متغير الريبو `vars.ENGAZ_LINUX_RUNNER` (قرار C6).
- **ممنوع أي نافذة على شاشة أحمد:** Playwright headless (Chromium)، وElectron مستخبي (`ENGAZ_DESKTOP_HIDDEN=1`، والـ seams دي بتشتغل بس لو التطبيق مش متسطب، T20-m3)، وAndroid على الـ emulator الـ headless `engaz-test` بس، على بورت صريح فاضي (`ENGAZ_EMULATOR_PORT`، الافتراضي `5556`، يعني `emulator-5556`). فيه emulator لمشروع تاني ممكن يكون شغال على `emulator-5554`: ممنوع أي أمر عليه، وكل أمر `adb` لازم فيه `-s "$ENGAZ_ANDROID_SERIAL"`. ممنوع موبايل أحمد. ممنوع iOS simulator (بيفتح نافذة). ممنوع Wine على macOS (ممكن يفتح نوافذ): ملف التسطيب بيتبني على runner ويندوز في CI (M1c-2).
- **CI على ريبو public:** الـ workflows بتشتغل على `push` و`workflow_dispatch` بس، من غير `pull_request` ولا `pull_request_target`، ومن غير أي secret، و`permissions: contents: read`. fork PRs مابتشغلش أي workflow (قرار C6).
- **الأدوار في Postgres:** `engaz_app` دور group (NOLOGIN NOBYPASSRLS، مابيملكش حاجة). الـ API على السيرفر بيدخل بـ `engaz_api` (LOGIN، عضو في `engaz_app`، مابيملكش حاجة، NOBYPASSRLS). PowerSync بيدخل بـ `engaz_powersync` (LOGIN REPLICATION BYPASSRLS، وSELECT على جداول الـ publication بس: ولا `user_credentials` ولا `refresh_sessions`). الـ migrations والـ seed بس بصاحب الداتابيز. dev وTestcontainers بيفضلوا بالـ superuser.
- **الـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، قرار D-T3، Task 19):** سر للـ API بس. في الـ compose بيروح لخدمة واحدة بس، `api` (الدخول، و`bootstrap-company.mjs` و`set-password.mjs` بيشتغلوا فيها)، وعمره ما بيتدّى لـ `migrate` ولا PowerSync ولا Postgres ولا الباك أب ولا أي خدمة تانية، ولا بيدخل `<env>.pgbackrest`. عمره ما بيتطبع: لا في log، ولا في رسالة خطأ، ولا في ناتج سكريبت، ولا على سطر أمر؛ اسمه id من 16 hex (`make-env.sh pepper-id`، زي أسامي المفتاح الرئيسي)، والفحوصات بتشوفه بالاسم أو بالـ id بس. `make-env.sh` عمره ما بيعمل pepper جديد من غير قصد، وpepper غلط بيبان (`500 server_misconfigured` من غير قفل حساب). `REPLICATION` بتاع `engaz_powersync` بيسمح بـ `BASE_BACKUP` (نسخة كاملة من الـ cluster)، فباسورد PowerSync حساس زي باسورد صاحب الداتابيز، والـ pepper هو اللي بيخلّي كل hash اتعمل بيه (على السيرفر: كل الـ hashes) مابيتكسرش offline في أي نسخة.
- **نصوص الواجهة:** كل نص ظاهر بيعدّي على `t()` من `@engaz/i18n`، والقاموس العربي (العامية المصرية) هو الأصل والإنجليزي بنفس المفاتيح. ده كمان لرسايل الـ dialog في Electron (Task 12، بالعربي وبعدين الإنجليزي). RTL بالـ logical properties، والألوان من `useTheme()` بس.
- اختبارات الـ API والـ DB على Postgres حقيقي (Testcontainers). الـ vitest بتاع التطبيق للملفات الصافية بس (من غير react-native).
- قرارات مش هنرجعلها: الـ offline كامل، Expo Universal واحد، PowerSync (قرار M0)، الشكل الهجين الكهرماني، العربي أساسي، السيرفر الحالي ورا nginx بتاع لوحة التحكم وCloudflare، والسيرفر مشترك مع مواقع تانية.
- **برا M1c-1** (في M1c-2): أي أمر على السيرفر، وتدوير المفاتيح على staging، وnginx، وتغليف Electron (ملف التسطيب والتحديث الأوتوماتيك)، وEAS Build وTestFlight، وأي حساب Expo أو Apple.

## File Structure

| المسار | المسؤولية | Task |
|---|---|---|
| `pnpm-workspace.yaml`، `.npmrc` (يتمسح)، `package.json`، `apps/app/package.json`، `apps/app/tsconfig.json` | `nodeLinker` صريح، و`engines`، وتبعيات القالب، و`noUncheckedIndexedAccess` | 1 |
| `tools/eslint-config/*`، `eslint.config.mjs` | ESLint للريبو كله (`pnpm lint`) | 2 |
| `packages/db/src/schema.ts`، `src/tenant.ts`، `migrations/0009..0010`، `sql/server-roles.sql`، `test/roles.test.ts`، `test/migrations.test.ts` | تثبيت `engaz_app`، وأدوار السيرفر، و`withAppRole` بينضّف الشركة، وقيد `approval_limit`، واختبارات T4 | 3 |
| `apps/api/src/app.ts`، `config.ts`، `errors.ts`، `devices.ts`، `routes/admin-devices.ts`، `routes/device-health.ts` | CORS بقايمة، وأكواد خطأ عامة، و`__proto__`، وlogs من غير بيانات، و`/api/ready`، و`isSilent` | 4 |
| `packages/db/migrations/0011`، `apps/api/src/maintenance.ts`، `src/server.ts`، `routes/admin-users.ts` (تعليق) | تنضيف `refresh_sessions` كل ساعة، من غير صفوف الجهاز الملغي ولا آخر توكن مع الجهاز | 5 |
| `packages/db/src/schema.ts`، `migrations/0012..0013`، `apps/api/src/config.ts`، `master-keys.ts`، `devices.ts`، `auth/sessions.ts`، `routes/auth.ts`، `routes/sync-import.ts`، `scripts/master-keys.ts`، `packages/data/src/api-client.ts`، `session.ts`، `apps/app/src/state/escrow.ts`، `src/db/key*.ts`، `AppProvider.tsx` | تغيير المفتاح الرئيسي: قايمة المفاتيح القديمة للاستيراد وللـ escrow، والـ refresh بيدي مفتاح الملف الحالي، وكل جهاز متسجّل عليه المفاتيح اللي أثبت إنه خزّنها (التوكن اللي بيقدّمه في الـ refresh)، وإعادة تغليف نسخة الـ escrow، وفحص الأجهزة اللي لسه محتاجة مفتاح قديم | 6 |
| `packages/domain/src/quarantine.ts`، `apps/api/src/ingest/*`، `routes/sync-import.ts` | ملف من جهاز السيرفر مابقاش يعرفه بيتحجز `device_unknown` | 7 |
| `apps/api/scripts/bootstrap-company.ts`، `tools/admin/*` | أول شركة وصاحبها على سيرفر، ومستخدمين ومشروعات وخزائن الديمو من الـ admin API | 8 |
| `packages/i18n/src/translate.ts`، `packages/ui/src/tokens.ts`، `color.ts`، `apps/app/src/state/sync-block.ts`، `stale/StaleGate.tsx`، `shell/SyncBlockBanner.tsx`، `theme/AppTheme.tsx`، `sync-files/errors.ts` وأماكن استعماله، `app/vouchers.tsx`، `packages/data/src/device.ts`، `vouchers.ts` | باقي ملاحظات M1b: `t()` مابيقعش، والتباين، والحجب حسب نوعه (والمستخدم المتوقف بيفضل معاه الدخول بالباسورد، D3)، والتنبيه مع الحجب، ونص الجهاز اللي ماتسجلش، وسبب فشل ملف المزامنة مابيضيعش (T13-m1)، وقاعدة الفترة المقفولة في مكان واحد (T15-m5) | 9 |
| `apps/app/src/state/wipe-flow.ts`، `clear-for-wipe.ts`، `AppProvider.tsx` | قرارات المسح في ملف صافي مختبَر (I2)، وT11-m6 (`hasSession`، مختبَر) وT11-m7 | 10 |
| `apps/app/src/db/key-format.ts`، `key.ts`، `key.native.ts`، `key.web.ts`، `AppProvider.tsx`، `app.json` | raw key للداتابيز الجديدة، و`allowBackup: false`، وkeychain الـ iOS، ومسح ملف الداتابيز القديم | 11 |
| `apps/desktop/src/*`، `scripts/build.ts` | Electron بـ TypeScript ومتقوّي | 12 |
| `apps/desktop/src/key-store.ts`، `backups.ts`، `ipc*.ts`، `preload.ts`، `apps/app/src/db/key.browser.ts`، `key.desktop.ts`، `key.web.ts`، `desktop-bridge.ts`، `vault-choice.ts`، `startup-key.ts`، `AppProvider.tsx`، `sync-files/copy.web.ts` | مفتاح الديسكتوب في `safeStorage` ومعاه نسخة escrow، والدخول بالباسورد بيرجّع نفس الداتابيز لو الـ keychain وقع (D2)، ونسخة ملف المزامنة على الديسكتوب ملف حقيقي | 13 |
| `infra/server/*` (كان `infra/staging/`)، `apps/api/scripts/bundle.mjs`، `infra/dev/docker-compose.yaml`، `tools/ops/*` | stack السيرفر (1): صورة API صغيرة، وdigests، وhealthchecks، وحدود، وUptime Kuma، و`make-env.sh` اللي مابيضيّعش قيمة، و`master-key.sh`، و`RUNBOOK.md` | 14 |
| `infra/server/postgres/*`، `smoke.sh`، `smoke-s3.yaml`، `docker-compose.yaml` | stack السيرفر (2): pgBackRest، وتجربة الاسترجاع من repo1 وrepo2، و`smoke.sh` بـ MinIO محلي كـ repo2 | 15 |
| `e2e/*` (ويب وديسكتوب) | فحوصات التسليم في الريبو: الأدوار الستة، وC1، والخروج بشغل معلّق، والـ keychain اللي وقع على الديسكتوب | 16 |
| `e2e/android/*`، `apps/app/app/vouchers.tsx` (testIDs) | Android على emulator صريح: الأدوار الستة، والاستيراد، وC1، والداتابيز القديمة | 17 |
| `.github/workflows/ci.yml` | الـ CI | 18 |
| `packages/db/src/schema.ts`، `migrations/0014`، `apps/api/src/auth/passwords.ts`، `config.ts`، `auth/sessions.ts`، `routes/auth.ts`، `routes/admin-users.ts`، `scripts/{bootstrap-company,set-password,seed-dev}.ts`، `scripts/bundle.mjs`، `infra/server/{make-env.sh,.env.example,docker-compose.yaml,smoke.sh,RUNBOOK.md}`، `infra/dev/.env.example`، `tools/ops/test/{make-env,compose}.test.ts` | pepper للباسوردات (D-T3): عمود `pepper_key_id` (id مشتق من الـ pepper، والـ trigger بيرفض hash من غير id)، وhash بالـ `secret` بتاع argon2، وpepper غلط بيرد `server_misconfigured` من غير قفل، وترقية الـ hashes القديمة في الدخول، و`set-password`، و`make-env.sh pepper-id` و`--new-pepper` (مفيش pepper جديد من غير قصد)، والسر للـ `api` بس | 19 |

## قرارات المالك (أكّدها أحمد في 2026-11-30)

المخطط مابيحسمش الحاجات دي، فكانت افتراضات والكود اتكتب عليها. **أحمد أكّدها كلها في 2026-11-30** (`.superpowers/sdd/m1c-decisions.md`)، وغيّر C11 (إيميل بدل Telegram)، وC10 اتعدّل بقرار مراجعة M1c-2 (D3). قرارات مراجعة الخطة دي (D1 وD2 وD3) متسجلة في نفس الملف ومطبّقة في Tasks 6 و13 و9، وقرار مراجعة Task 3 (D-T3، 2026-12-01) في Task 19 (آخر صف تحت). الصفوف نفسها في M1c-2.

| # | الموضوع | القرار (اتأكد) | البدائل والسبب | Task |
|---|---|---|---|---|
| C1 | الديمو الأول للشركة | **على staging نفسه (`fin.ahmedhelal.dev`) بعد تقويته وبالباك أب، في شركة ديمو منفصلة عن شركة التطوير.** نسخة production منفصلة بداتابيز جديدة قبل التشغيل الفعلي (M7)، وداتا الديمو بتتساب. **من ساعة ما شركة الديمو يبقى عليها أجهزة، staging مابقاش للتجربة وبس: كل `make-env.sh upgrade` بعد كده وكل تغيير للمفتاح الرئيسي لازم يحافظ على المفتاح القديم (في `SYNC_FILE_KEY_PREVIOUS_HEX` لحد ما `master-key.sh drop` يسمح) وعلى كلمة سر تشفير الباك أب (`<env>.pgbackrest`)؛ `upgrade` من غير فلاجات بيعمل كده (Task 14، `RUNBOOK.md`)** | نسخة production دلوقتي بتضاعف الذاكرة على سيرفر مشترك (Postgres مرتين وPowerSync وAPI)، والديمو مافيهوش داتا حقيقية. نفس ملفات `infra/server/` بتشتغل لـ production بـ `.env` تاني واسم مشروع تاني | M1c-2 |
| C2 | فين التحديث الأوتوماتيك للديسكتوب | **على السيرفر: `https://fin.ahmedhelal.dev/desktop/` (generic provider)، والملفات بيرفعها المالك** | GitHub Releases على الريبو public: محتاج token في CI وبيربط التوزيع بحساب أحمد على GitHub. السيرفر بيخلي التوزيع تحت دومين الشركة ومن غير أي secret في CI | M1c-2 |
| C3 | مفتاح SQLCipher: raw key ولا passphrase | **raw key (`x'<hex>'`) لأي داتابيز تتعمل من M1c ورايح، والداتابيز اللي اتعملت قبل كده بتفضل passphrase (علامة لكل مفتاح في SecureStore)، من غير rekey** | الـ passphrase بيشغّل PBKDF2 (256,000 لفة) مع كل اتصال بيفتح، وده بطء في أول فتحة على موبايلات المواقع الضعيفة، والمفتاح أصلاً 32 بايت عشوائي من الـ keychain. الـ rekey لكل داتابيز موجودة مخاطرة على الشغل المحلي من غير مكسب | 11 |
| C4 | توقيع ملف تسطيب ويندوز | **من غير توقيع للديمو والتجربة** (ويندوز بيطلّع تحذير SmartScreen: "More info" ثم "Run anyway")، وشهادة توقيع باسم الشركة قبل التشغيل الفعلي | التوقيع محتاج شهادة مدفوعة باسم الشركة، والشركة لسه بتعمل D-U-N-S | M1c-2 |
| C5 | توزيع Android للتجربة | **ملف APK مباشر على السيرفر (`/android/`) من EAS (internal، `buildType: apk`)**، وPlay internal testing قبل التشغيل الفعلي بحساب الشركة | Play محتاج حساب Play Console باسم الشركة وصفحة تطبيق ومراجعة | M1c-2 |
| C6 | نطاق الـ CI على الريبو public | **`push` على أي فرع في الريبو ده و`workflow_dispatch` بس؛ من غير `pull_request`، ومن غير أي secret؛ اسم runner الـ Linux في متغير الريبو `ENGAZ_LINUX_RUNNER`؛ ملف تسطيب ويندوز بالتشغيل اليدوي بس** | تشغيل PRs من forks على ريبو public بيفتح باب لاستهلاك الـ runners من غير مكسب (مفيش مساهمين من بره). اسم الـ runner القياسي فيه كلمة من قايمة الفحص، فمابيتكتبش في الريبو | 18 |
| C7 | فين بيتبني ملف تسطيب ويندوز | **runner ويندوز في GitHub Actions (من غير Wine)، والويب بيتبني على runner الـ Linux ويتنقل artifact** | المخطط قال "electron-builder + Wine"؛ Wine على ماك ممكن يفتح نوافذ على شاشة أحمد، وصورة Docker بـ Wine بطيئة على ماك ARM. النتيجة نفس ملف NSIS | M1c-2 |
| C8 | الباك أب "على مكان تاني" | **pgBackRest على repo1 محلي (`<backup-dir>`) وrepo2 على bucket متوافق مع S3 (المقترح Cloudflare R2، الدومين عليه أصلاً)، الاتنين متشفّرين** | من غير repo2 الباك أب على نفس السيرفر، والمخطط (11) بيطلب مكان تاني. لو المالك أجّل الـ bucket، repo1 بيكفي لشرط تسليم M1c والـ repo2 بيتضاف قبل التشغيل الفعلي. الـ smoke بيجرّب repo2 على MinIO محلي (Task 15) | 14 و15 (الملفات)، M1c-2 |
| C9 | مفتاح `__proto__` في JSON (M1a T12) | **يتشال والطلب يكمل** (`onProtoPoisoning: 'remove'`): المفتاح بيروح والعملية بتتطبق عادي (الـ ingest بياخد أعمدة الجدول بس)، بدل ما الدفعة كلها ترجع 400 للأبد | 400 (الافتراضي): الجهاز يفضل يعيد نفس الدفعة من غير ما حد يشوف ليه | 4 |
| C10 | هوية تطبيق التجربة | **`com.engaz.erp` واسم "إنجاز" على حساب Apple الفردي بتاع أحمد (TestFlight)، للديمو والتجربة. قبل التشغيل الفعلي حساب الشركة بينشر تطبيقه هو (bundle id تاني)، وكل iPhone بيرفع كل شغله الأول (مفيش حاجة مستنية) وبعدين يسطّب التطبيق الجديد ويدخل بنفس الحساب (مراجعة M1c-2، D3: الـ App Transfer محتاج نسخة منشورة على App Store)؛ نسخ التطوير بتفضل `com.engaz.erp.dev`** | لو اسم "إنجاز" محجوز في App Store Connect، اسم السجل "ENGAZ ERP" والاسم على الموبايل يفضل "إنجاز" | M1c-2 |
| C11 | تنبيهات Uptime Kuma | **إيميل من حساب Gmail منفصل للتنبيهات بس** (اتغيّر من Telegram بقرار أحمد): أحمد بيعمل الحساب، ويشغّل 2-Step Verification، ويعمل App Password ويكتبها بنفسه في إشعار SMTP جوه Uptime Kuma (`smtp.gmail.com`، من خلال الـ SSH tunnel)، والتنبيهات بتروح لإيميله الأساسي. ولا سر SMTP بيدخل الريبو ولا الشات ولا سطر أمر. لو السيرفر لسه مابيوصلش لـ SMTP، المراقبة شغالة من غير تنبيهات لحد ما مزوّد الاستضافة يفتح 587 أو 465 (مراجعة M1c-2، D4) | Telegram bot (الافتراض الأول). لو السر ده اتسرّب من السيرفر، حساب التنبيهات بس هو اللي بيتكشف | M1c-2 |
| C12 | جهاز عمل تسجيل خروج offline (M1a M10) | **مابيتلغاش أوتوماتيك:** بيظهر متأخر بعد 7 أيام، والـ job مابيمسحش غير صفوف جلسات منتهية الجهاز استعمل بعدها توكن أحدث، ومش لجهاز ألغاه المالك ولا لمستخدم متوقف (Task 5) | الإلغاء الأوتوماتيك بيكسر "الجلسة اللي خلصت مابتمسحش حاجة": جهاز موقع offline أكتر من 30 يوم لازم يرجع بنفس الجهاز ويرفع طابوره | 5 |
| C13 | keychain الـ iOS | **`WHEN_UNLOCKED_THIS_DEVICE_ONLY`**: المفتاح مابيخرجش في باك أب iCloud ولا لجهاز تاني | `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` لو احتجنا مزامنة في الخلفية والموبايل مقفول (مش موجودة) | 11 |
| C14 | `android.allowBackup` | **`false`، كقفل تاني.** اللي فعلاً مخلّي الداتابيز برا باك أب السحابة وبرا النقل من موبايل لموبايل هي قواعد `dataExtractionRules`/`fullBackupContent` اللي plugin الـ `expo-secure-store` بيحطها (الافتراضي `configureAndroidBackup`: الـ shared prefs بس من غير SecureStore)، **فلازم تفضل** (مفيش `configureAndroidBackup: false`)، وإلا الداتابيز تدخل في النقل لموبايل تاني؛ `allowBackup: false` لوحده مابيمنعش النقل ده على API 31+ (مراجعة الخطة m17) | الاستبعاد الجزئي بقواعد backup بإيدينا بيتنسى مع كل ملف جديد | 11 |
| C15 | تتبع الأخطاء (المخطط 11) | **يتأجل لـ M2** | محتاج قرار يا إما نستخدم الأداة الموجودة على السيرفر (التفاصيل في `SERVER.md`) يا إما واحدة جديدة، وSDK في التطبيق والسيرفر | — |
| D-T3 | باسورد PowerSync بيفتح `BASE_BACKUP` (مراجعة Task 3، 2026-12-01) | **pepper للباسوردات: سر في الـ API بس (`PASSWORD_PEPPER_HEX`، الـ `secret` بتاع argon2، لخدمة `api` بس)، فكل hash اتعمل بيه (على السيرفر: كلهم) مابيتكسرش offline لو اتاخدت نسخة من الداتابيز أو من باك أب. أحمد عنده نسخة منه في مدير الباسوردات، باسم فيه الـ id بتاعه (بأمر بيشغّله هو، والـ agent عمره ما بيطبعه). لو ضاع: كل مستخدم محتاج باسورد جديد (`set-password`)، بس الأول كل نسخة لسه موجودة بتتقارن بالـ id، ومفيش نسخة بتتمسح قبل ما الـ id يثبت إنها غلط. الـ hashes القديمة بتترقّى في أول دخول صح، و`pepper_key_id` لكل صف (id مشتق من الـ pepper، زي `masterKeyId`) عشان pepper غلط يبان (`500 server_misconfigured` من غير قفل) وتدوير بعدين يبقى ممكن (بخطة مكتوبة بس). باسورد PowerSync بيفضل حساس زي باسورد صاحب الداتابيز** | `REPLICATION` لازم لـ PowerSync، وبيسمح بـ `BASE_BACKUP` على نفس الاتصال (نسخة كاملة من الـ cluster ومعاها الـ hashes)، وPostgres العادي مالوش طريقة يرفضه. شيل `test_decoding` (Task 15) بيقفل طريق واحد بس، والـ pepper هو اللي بيخلّي الـ hashes في أي نسخة مابتتكسرش | 19، M1c-2 Task 9 |

---
### Task 1: الأدوات: `nodeLinker` صريح و`engines` وتبعيات القالب و`noUncheckedIndexedAccess`

**Files:**
- Delete: `.npmrc`
- Modify: `pnpm-workspace.yaml`، `package.json`، `apps/app/package.json`، `apps/app/tsconfig.json`، `pnpm-lock.yaml` (بيتولد)

**Interfaces:**
- Consumes: الريبو على `f0c78e0`.
- Produces: `pnpm-workspace.yaml` فيه `nodeLinker: isolated` (pnpm 12 كان بيتجاهل سطر `.npmrc`، والريبو فعلياً isolated من M0)؛ `engines.node` في الجذر؛ `apps/app` من غير `@expo/ui` و`expo-glass-effect` و`expo-image` و`expo-symbols` و`expo-web-browser` و`react-native-reanimated` و`react-native-worklets` (مفيش ولا import ليهم، اتفحص بـ `git grep` وقت كتابة الخطة) ومن غير سكريبت `lint` بتاع القالب (Task 2 بيعمل `pnpm lint` من الجذر)؛ والـ tsconfig بتاع التطبيق فيه `noUncheckedIndexedAccess` (اتجرب وقت كتابة الخطة: `tsc --noEmit --noUncheckedIndexedAccess` على `f0c78e0` طلّع صفر أخطاء).

- [ ] **Step 1: اعمل الفرع**

Run:
```bash
git switch master && git pull --ff-only && git switch -c m1c1-repo-ci-hardening
```
Expected: `Switched to a new branch 'm1c1-repo-ci-hardening'`.

- [ ] **Step 2: الفحص الفاشل**

Run:
```bash
test ! -e .npmrc \
  && grep -qx 'nodeLinker: isolated' pnpm-workspace.yaml \
  && node -e "const p=require('./package.json');if(!p.engines||!p.engines.node)process.exit(1)" \
  && node -e "const p=require('./apps/app/package.json');const bad=['@expo/ui','expo-glass-effect','expo-image','expo-symbols','expo-web-browser','react-native-reanimated','react-native-worklets'].filter((d)=>p.dependencies[d]);if(bad.length||p.scripts.lint){console.error('still there:',bad.join(' '),p.scripts.lint||'');process.exit(1)}" \
  && grep -q '"noUncheckedIndexedAccess": true' apps/app/tsconfig.json \
  && echo PASS || echo FAIL
```
Expected: `FAIL`.

- [ ] **Step 3: غيّر الإعدادات**

```bash
git rm .npmrc
pnpm --filter @engaz/app remove @expo/ui expo-glass-effect expo-image expo-symbols expo-web-browser react-native-reanimated react-native-worklets
```

`pnpm-workspace.yaml` (الملف كله):
```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "tools/*"
# pnpm 12 reads its settings here. The old .npmrc line (node-linker=hoisted) was ignored, so the repo always ran isolated.
nodeLinker: isolated
allowBuilds:
  argon2: true
  better-sqlite3: true
  electron: true
  esbuild: true
  cpu-features: false
  protobufjs: false
  ssh2: false
```

`package.json` (الملف كله):
```json
{
  "name": "engaz",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=26 <27"
  },
  "scripts": {
    "test": "turbo run test",
    "typecheck": "turbo run typecheck",
    "stack:up": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env up -d",
    "stack:down": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env down",
    "stack:logs": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env logs -f powersync"
  },
  "op-sqlite": {
    "sqlcipher": true
  },
  "packageManager": "pnpm@12.23.0+sha512.02da94ffaf133f46074322afe552f90d40b5f71ae259aefbccdacc5085b1d617e98d65e0131f5748b9b67445978ee5055d7d59a473f1eef0d504854fefcd5975",
  "devDependencies": {
    "turbo": "^2.11.13",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

في `apps/app/package.json` امسح السطر ده من `scripts` بس:
```json
    "lint": "expo lint",
```

`apps/app/tsconfig.json` (الملف كله):
```json
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "paths": {
      "@/*": ["./src/*"],
      "react": ["./node_modules/@types/react"],
      "react/*": ["./node_modules/@types/react/*"],
      "react-native": ["./node_modules/react-native/types_generated/index.d.ts"]
    }
  },
  "include": ["**/*.ts", "**/*.tsx", "vitest.config.mts", ".expo/types/**/*.ts", "expo-env.d.ts"]
}
```

- [ ] **Step 4: شغّل الفحص والاختبارات وبناء الويب**

Run:
```bash
test ! -e .npmrc \
  && grep -qx 'nodeLinker: isolated' pnpm-workspace.yaml \
  && node -e "const p=require('./package.json');if(!p.engines||!p.engines.node)process.exit(1)" \
  && node -e "const p=require('./apps/app/package.json');const bad=['@expo/ui','expo-glass-effect','expo-image','expo-symbols','expo-web-browser','react-native-reanimated','react-native-worklets'].filter((d)=>p.dependencies[d]);if(bad.length||p.scripts.lint){console.error('still there:',bad.join(' '),p.scripts.lint||'');process.exit(1)}" \
  && grep -q '"noUncheckedIndexedAccess": true' apps/app/tsconfig.json \
  && echo PASS || echo FAIL
pnpm install --frozen-lockfile
pnpm test && pnpm typecheck
pnpm --filter @engaz/app exec expo install --check
pnpm --filter @engaz/app export:web
```
Expected: الفحص `PASS`. `pnpm install` مابيغيّرش حاجة. turbo كله `successful` بنفس أعداد `f0c78e0` (domain 117، i18n 86، ui 12، db 11، sync 12، api 259، data 117، desktop 17، app 89)، وtypecheck من غير أخطاء. `expo install --check` بيقول إن التبعيات متوافقة مع SDK 58. `apps/app/dist/index.html` اتبنى (Metro مابيلاقيش import لأي تبعية اتشالت). البناء الـ native بيتجرب في Task 17.

- [ ] **Step 5: Commit**

```bash
git add -A .npmrc pnpm-workspace.yaml package.json apps/app/package.json apps/app/tsconfig.json pnpm-lock.yaml
git commit -m "chore: explicit isolated linker, node engines, no unused template native deps, noUncheckedIndexedAccess in the app"
git push -u origin m1c1-repo-ci-hardening
```

---

### Task 2: ESLint للريبو كله (`pnpm lint`)

**Files:**
- Create: `tools/eslint-config/package.json`، `tools/eslint-config/index.mjs`، `eslint.config.mjs`
- Modify: `package.json`، `apps/app/app/devices.tsx`، `apps/app/app/sync-files.tsx`، `apps/app/src/state/AppProvider.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces: `pnpm lint` من الجذر = `eslint --max-warnings=0 .` (الـ CI بيشغّله في Task 18). القواعد: `@eslint/js` recommended + `typescript-eslint` recommended (من غير type information) + `react-hooks/rules-of-hooks` و`exhaustive-deps` على `apps/app` و`packages/ui`. اتجربت وقت كتابة الخطة على `f0c78e0` (نسخة مؤقتة في الـ scratchpad): 300 ملف، و5 ملاحظات بس: `no-require-imports` على صور `require('../../assets/images/icon.png')` في `GateLayout.tsx:7` و`CompanyBrand.tsx:7` (طريقة React Native للصور، فالقاعدة بتسمح بـ `.png`)، و3 `exhaustive-deps` مقصودة (تحت).
- `typescript-eslint` 8.74.0 بيطلب `typescript <6.1.0`، والجذر على 7.0.2، عشان كده الإعداد في حزمة `@engaz/eslint-config` ليها `typescript@~6.0.3`، وpnpm بيحل الـ peer منها.

- [ ] **Step 1: اكتب الإعداد**

`tools/eslint-config/package.json`:
```json
{
  "name": "@engaz/eslint-config",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./index.mjs"
  },
  "dependencies": {
    "@eslint/js": "10.0.1",
    "eslint": "10.16.0",
    "eslint-plugin-react-hooks": "7.1.1",
    "globals": "17.14.0",
    "typescript": "~6.0.3",
    "typescript-eslint": "8.74.0"
  }
}
```

`tools/eslint-config/index.mjs`:
```js
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** The one ESLint setup of the repo (spec 10: lint in CI). No type information: fast, and the typecheck covers types. */
export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/dist/**',
    '**/.expo/**',
    '**/.turbo/**',
    'apps/app/public/**',
    'apps/app/ios/**',
    'apps/app/android/**',
    'apps/desktop/release/**',
    'e2e/out/**',
    'packages/db/migrations/**',
    '**/*.d.ts',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', destructuredArrayIgnorePattern: '^_' }],
      // React Native loads bundled images with require(); nothing else may.
      '@typescript-eslint/no-require-imports': ['error', { allow: ['\\.png$'] }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  {
    files: ['apps/app/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  {
    files: ['**/*.cjs', 'apps/app/metro.config.js', 'apps/app/babel.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
]);
```

`eslint.config.mjs`:
```js
export { default } from '@engaz/eslint-config';
```

`package.json` (الملف كله):
```json
{
  "name": "engaz",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=26 <27"
  },
  "scripts": {
    "lint": "eslint --max-warnings=0 .",
    "test": "turbo run test",
    "typecheck": "turbo run typecheck",
    "stack:up": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env up -d",
    "stack:down": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env down",
    "stack:logs": "docker compose -f infra/dev/docker-compose.yaml --env-file infra/dev/.env logs -f powersync"
  },
  "op-sqlite": {
    "sqlcipher": true
  },
  "packageManager": "pnpm@12.23.0+sha512.02da94ffaf133f46074322afe552f90d40b5f71ae259aefbccdacc5085b1d617e98d65e0131f5748b9b67445978ee5055d7d59a473f1eef0d504854fefcd5975",
  "devDependencies": {
    "@engaz/eslint-config": "workspace:*",
    "eslint": "10.16.0",
    "turbo": "^2.11.13",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

Run: `pnpm install`
Expected: الـ lockfile بيتحدّث، ومفيش تحذير peer لـ `typescript-eslint` (الـ peer `typescript` اتحل لـ 6.0.3 من `@engaz/eslint-config`). اتأكد: `pnpm why -r typescript | grep -c '6.0.3'` أكبر من صفر.

- [ ] **Step 2: اتأكد إن الـ lint بيمسك غلطة (الاختبار الفاشل)**

Run:
```bash
printf 'export const unusedProbe = () => { const notUsed = 1; };\n' > packages/domain/src/lint-probe.ts
pnpm lint; echo "exit=$?"
rm packages/domain/src/lint-probe.ts
```
Expected: `packages/domain/src/lint-probe.ts` فيه `'notUsed' is assigned a value but never used  @typescript-eslint/no-unused-vars`، و`exit=1`. (ومعاه 3 تحذيرات `exhaustive-deps` اللي Step 3 بيقفلها.)

- [ ] **Step 3: اقفل الـ 3 تحذيرات المقصودة بسببها**

في `apps/app/app/devices.tsx` بدّل:
```tsx
  useEffect(() => {
    if (isOwner) load().catch((cause: unknown) => setMessage(errorText(cause)));
  }, [app.tokens, isOwner]);
```
بـ:
```tsx
  useEffect(() => {
    if (isOwner) load().catch((cause: unknown) => setMessage(errorText(cause)));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load() reads app.tokens itself: reload when the token manager or the role changes, not on every render.
  }, [app.tokens, isOwner]);
```

في `apps/app/app/sync-files.tsx` بدّل:
```tsx
    refresh().catch(() => undefined);
  }, [db]);
```
بـ:
```tsx
    refresh().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh() reads db: load once per database, not on every render.
  }, [db]);
```

في `apps/app/src/state/AppProvider.tsx` بدّل:
```tsx
    booted.current = true;
    void boot();
  }, []);
```
بـ:
```tsx
    booted.current = true;
    void boot();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one boot per app start (the booted guard); boot must not rerun on a render.
  }, []);
```

- [ ] **Step 4: شغّل الـ lint والاختبارات**

Run: `pnpm lint && pnpm test && pnpm typecheck`
Expected: `pnpm lint` من غير ولا سطر ومن غير تحذيرات (exit 0). الاختبارات والـ typecheck زي Task 1.

- [ ] **Step 5: Commit**

```bash
git add tools/eslint-config eslint.config.mjs package.json pnpm-lock.yaml apps/app/app/devices.tsx apps/app/app/sync-files.tsx apps/app/src/state/AppProvider.tsx
git commit -m "chore: eslint for the whole repo (pnpm lint), zero warnings"
git push
```

---

### Task 3: أدوار Postgres وRLS: تثبيت `engaz_app`، وأدوار السيرفر، واختبارات T4

**Files:**
- Modify: `packages/db/src/schema.ts`، `packages/db/src/tenant.ts`، `packages/db/test/migrations.test.ts`
- Create (مولّد): `packages/db/migrations/0009_user_limit_check.sql`، و`0010_role_hardening.sql` (custom)، و`meta/0009_snapshot.json` و`meta/0010_snapshot.json` وسطرين في `meta/_journal.json`
- Create: `packages/db/sql/server-roles.sql`، `packages/db/test/roles.test.ts`

**Interfaces:**
- Consumes: migrations `0000`..`0008`، و`withTenant`/`withAppRole`/`APP_ROLE` من `packages/db/src/tenant.ts`.
- Produces:
  - migration `0009`: `users_approval_limit_ck` (`approval_limit IS NULL OR approval_limit >= 0`، M1a T4).
  - migration `0010`: `ALTER ROLE engaz_app WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`.
  - `withAppRole(db, fn)` بينضّف `app.company_id` جوه الـ transaction (M1a T4)، فاتصال في الـ pool عليه إعداد قديم مايعرضش شركة.
  - `packages/db/sql/server-roles.sql`: سكريبت psql بيعمل (أو بيحدّث) `engaz_api` (LOGIN، عضو في `engaz_app`، NOBYPASSRLS، مابيملكش حاجة) و`engaz_powersync` (LOGIN REPLICATION BYPASSRLS، وSELECT على جداول الـ publication `powersync` بالظبط، متولّدة من `pg_publication_tables` فمابتتفرقش عنها؛ من غير default privileges؛ وكل صلاحية قديمة بتتشال الأول، فـ `user_credentials` (hashes الباسوردات) و`refresh_sessions` (hashes التوكنات) مالهمش أي صلاحية، مراجعة الخطة I4)، والباسوردين من بيئة الكونتينر (`ENGAZ_API_DB_PASSWORD`، `ENGAZ_POWERSYNC_DB_PASSWORD`، 24 حرف على الأقل) عن طريق `\getenv`، مش من سطر الأوامر، والجلسة بتقفل تسجيل الجمل في الـ log قبلها (m3). Task 14 بيركّبه في كونتينر Postgres على `/engaz/server-roles.sql`، وبيتشغّل تاني بعد كل migrate.
  - db: 11 → 23 اختبار (اتنفّذ 25: مراجعة Task 3 زوّدت اختبار إن `server-roles.sql` بيقف من غير ما يطبع باسورد، واختبار إن حد موافقة `0.00` مقبول؛ الأعداد من Task 4 ورايح على 25).

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`packages/db/test/roles.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { companies, createDb, migrateDb, projects, withTenant, type Db } from '../src/index';

const A = '00000000-0000-4000-8000-0000000000a1';
const PROJECT = '0193a0c4-0000-7000-8000-00000000a001';
const API_PASSWORD = 'api-role-test-password-0123456789';
const SYNC_PASSWORD = 'sync-role-test-password-0123456789';
const ROLES_SQL = readFileSync(new URL('../sql/server-roles.sql', import.meta.url), 'utf8');

let container: StartedPostgreSqlContainer;
const pools: { end(): Promise<void> }[] = [];
let owner: Db;
let api: Db;
let sync: Db;

function sqlStateOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { code?: unknown; cause?: unknown };
  if (typeof record.code === 'string') return record.code;
  return record.cause !== undefined ? sqlStateOf(record.cause) : null;
}

const failsWith = (code: string) => (error: unknown) => sqlStateOf(error) === code;

function connect(user?: string, password?: string): Db {
  const url = new URL(container.getConnectionUri());
  if (user && password) {
    url.username = user;
    url.password = password;
  }
  const { db, pool } = createDb(url.toString());
  pools.push(pool);
  return db;
}

/** Runs the script the way the server does: psql as the owner, passwords only in the environment. */
async function runRolesScript(): Promise<void> {
  const command = `ENGAZ_API_DB_PASSWORD='${API_PASSWORD}' ENGAZ_POWERSYNC_DB_PASSWORD='${SYNC_PASSWORD}' psql -v ON_ERROR_STOP=1 -U ${container.getUsername()} -d ${container.getDatabase()} -f /engaz/server-roles.sql`;
  const result = await container.exec(['sh', '-c', command]);
  if (result.exitCode !== 0) throw new Error(`server-roles.sql failed:\n${result.output}`);
}

/** A type, not an interface: drizzle's execute<T> wants a Record<string, unknown>, and an interface is not one. */
type RoleRow = {
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolbypassrls: boolean;
  rolreplication: boolean;
  owned: number;
};

async function role(name: string): Promise<RoleRow> {
  const result = await owner.execute<RoleRow>(sql`
    SELECT r.rolcanlogin, r.rolsuper, r.rolbypassrls, r.rolreplication,
      ((SELECT count(*) FROM pg_class c WHERE c.relowner = r.oid) + (SELECT count(*) FROM pg_proc p WHERE p.proowner = r.oid))::int AS owned
    FROM pg_roles r WHERE r.rolname = ${name}`);
  const row = result.rows[0];
  if (!row) throw new Error(`role ${name} is missing`);
  return row;
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:18')
    .withCommand(['postgres', '-c', 'wal_level=logical'])
    .withCopyContentToContainer([{ content: ROLES_SQL, target: '/engaz/server-roles.sql' }])
    .start();
  owner = connect();
  await migrateDb(owner);
  await runRolesScript();
  await owner.insert(companies).values({ id: A, name: 'A' });
  await owner.insert(projects).values({ id: PROJECT, companyId: A, code: 'P1', name: 'A1' });
  api = connect('engaz_api', API_PASSWORD);
  sync = connect('engaz_powersync', SYNC_PASSWORD);
});

afterAll(async () => {
  for (const pool of pools) await pool.end();
  await container.stop();
});

describe('database roles (M1c, M1a final review T4)', () => {
  it('keeps engaz_app a group role: no login, never above RLS, owns nothing', async () => {
    expect(await role('engaz_app')).toEqual({ rolcanlogin: false, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
  });

  it('gives the API login role only engaz_app: it owns nothing and cannot change a table', async () => {
    expect(await role('engaz_api')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
    const member = await owner.execute<{ member: boolean }>(sql`SELECT pg_has_role('engaz_api', 'engaz_app', 'MEMBER') AS member`);
    expect(member.rows[0]?.member).toBe(true);
    await expect(api.execute(sql`ALTER TABLE projects ADD COLUMN stray integer`)).rejects.toSatisfy(failsWith('42501'));
  });

  it('lets the API role see company data only through withTenant, and use the login lookup', async () => {
    expect(await api.select().from(projects)).toEqual([]);
    expect((await withTenant(api, A, (tx) => tx.select().from(projects))).map((row) => row.id)).toEqual([PROJECT]);
    expect((await api.execute(sql`SELECT * FROM engaz_login_lookup('nobody@a.test')`)).rows).toEqual([]);
  });

  it('gives the PowerSync role a read of the published tables for its first snapshot and nothing to write', async () => {
    expect(await role('engaz_powersync')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: true, rolreplication: true, owned: 0 });
    expect((await sync.select().from(projects)).map((row) => row.id)).toEqual([PROJECT]);
    await expect(sync.insert(projects).values({ id: '0193a0c4-0000-7000-8000-00000000a002', companyId: A, code: 'P2', name: 'x' })).rejects.toSatisfy(failsWith('42501'));
  });

  it('never lets the PowerSync role read the password or refresh-token hashes: only the published tables (review I4)', async () => {
    for (const table of ['user_credentials', 'refresh_sessions']) {
      await expect(sync.execute(sql`SELECT count(*) FROM ${sql.identifier(table)}`)).rejects.toSatisfy(failsWith('42501'));
    }
    const granted = await owner.execute<{ name: string }>(
      sql`SELECT table_name AS name FROM information_schema.role_table_grants WHERE grantee = 'engaz_powersync' AND privilege_type = 'SELECT' ORDER BY 1`,
    );
    const published = await owner.execute<{ name: string }>(sql`SELECT tablename AS name FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY 1`);
    expect(published.rows.length).toBeGreaterThan(0);
    expect(granted.rows.map((row) => row.name)).toEqual(published.rows.map((row) => row.name));
  });

  it('runs again on a redeploy without changing anything', async () => {
    await runRolesScript();
    expect(await role('engaz_api')).toEqual({ rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolreplication: false, owned: 0 });
  });
});
```

في `packages/db/test/migrations.test.ts` بدّل أول 5 سطور:
```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { auditLog, companies, createDb, migrateDb, projects, SYNCED_TABLES, users, withAppRole, withTenant, type Db } from '../src/index';
```
بـ:
```ts
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as schema from '../src/schema';
import {
  auditLog,
  companies,
  createDb,
  devices,
  migrateDb,
  projects,
  refreshSessions,
  SYNCED_TABLES,
  users,
  withAppRole,
  withTenant,
  type Db,
} from '../src/index';
```
وضيف في آخر الملف:
```ts
describe('hardening (M1c, M1a final review T4)', () => {
  it('never lets a pooled connection carry a company into withAppRole', async () => {
    const single = new pg.Pool({ connectionString: container.getConnectionUri(), max: 1 });
    const singleDb: Db = drizzle({ client: single, schema });
    try {
      await withTenant(singleDb, A, (tx) => tx.select().from(projects));
      // A careless session-level setting on the only connection of the pool:
      await singleDb.execute(sql`select set_config('app.company_id', ${A}, false)`);
      expect(await withAppRole(singleDb, (tx) => tx.select().from(projects))).toEqual([]);
      expect((await withTenant(singleDb, B, (tx) => tx.select().from(projects))).map((row) => row.id)).toEqual([projectB]);
    } finally {
      await single.end();
    }
  });

  it("cannot update or delete another company's rows: RLS hides them", async () => {
    const updated = await withTenant(db, A, (tx) => tx.update(projects).set({ name: 'taken' }).where(eq(projects.id, projectB)).returning({ id: projects.id }));
    expect(updated).toEqual([]);
    const deleted = await withTenant(db, A, (tx) => tx.delete(projects).where(eq(projects.id, projectB)).returning({ id: projects.id }));
    expect(deleted).toEqual([]);
    const [row] = await db.select().from(projects).where(eq(projects.id, projectB));
    expect(row?.name).toBe('B1');
  });

  it('refuses DELETE and TRUNCATE of audit_log to the app role', async () => {
    const id = '0193a0c4-0000-7000-8000-00000000a0a2';
    await withTenant(db, A, (tx) => tx.insert(auditLog).values({ id, companyId: A, userId: ownerA, action: 'test.insert' }));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`DELETE FROM audit_log WHERE id = ${id}`))).rejects.toSatisfy(failsWith('42501'));
    await expect(withTenant(db, A, (tx) => tx.execute(sql`TRUNCATE audit_log`))).rejects.toSatisfy(failsWith('42501'));
  });

  it("finds a refresh session's company only through engaz_refresh_lookup", async () => {
    const userId = '0193a0c4-0000-7000-8000-00000000a0e3';
    const deviceId = '0193a0c4-0000-7000-8000-00000000a0d1';
    const sessionId = '0193a0c4-0000-7000-8000-00000000a051';
    await db.insert(users).values({ id: userId, companyId: A, email: 'lookup@a.test', displayName: 'l', role: 'auditor', syncScope: 'full' });
    await db.insert(devices).values({ id: deviceId, companyId: A, userId, kind: 'web', code: 'W91' });
    await db.insert(refreshSessions).values({ id: sessionId, companyId: A, userId, deviceId, tokenHash: 'hash-lookup-a', expiresAt: new Date(Date.now() + 86_400_000) });
    const found = await withAppRole(db, (tx) => tx.execute<{ session_id: string; company_id: string }>(sql`SELECT * FROM engaz_refresh_lookup('hash-lookup-a')`));
    expect(found.rows).toEqual([{ session_id: sessionId, company_id: A }]);
    expect(await withAppRole(db, (tx) => tx.select().from(refreshSessions))).toEqual([]);
  });

  it('refuses a set time with a missing role limit, and role limits with no set time (A10)', async () => {
    await expect(
      db
        .update(companies)
        .set({ approvalLimitAccountant: null, approvalLimitTreasurer: '0.00', approvalLimitStorekeeper: '0.00', approvalLimitEngineer: '0.00', approvalLimitsSetAt: new Date() })
        .where(eq(companies.id, A)),
    ).rejects.toSatisfy(failsWith('23514'));
    await expect(
      db
        .update(companies)
        .set({ approvalLimitAccountant: '1.00', approvalLimitTreasurer: '1.00', approvalLimitStorekeeper: '1.00', approvalLimitEngineer: '1.00', approvalLimitsSetAt: null })
        .where(eq(companies.id, A)),
    ).rejects.toSatisfy(failsWith('23514'));
  });

  it('refuses a negative per-user approval limit', async () => {
    await expect(
      db.insert(users).values({ id: '0193a0c4-0000-7000-8000-00000000a0e4', companyId: A, email: 'neg@a.test', displayName: 'n', role: 'accountant', syncScope: 'full', approvalLimit: '-0.01' }),
    ).rejects.toSatisfy(failsWith('23514'));
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/db test`
Expected: FAIL: `roles.test.ts` بيقع في `beforeAll` بـ `ENOENT ... sql/server-roles.sql`، و`never lets a pooled connection carry a company` بيطلّع `expected [ { id: '0193a0c4-…a001', … } ] to deeply equal []`، و`refuses a negative per-user approval limit` بيطلّع `promise resolved "{ …(0) }" instead of rejecting`. الـ 4 التانيين في الـ describe الجديد بيعدّوا من الأول: بيثبّتوا سلوك موجود (RLS على UPDATE/DELETE، وTRUNCATE، و`engaz_refresh_lookup`، وقيد A10) اللي مكانش ليه اختبار.

- [ ] **Step 3: اكتب الكود**

في `packages/db/src/schema.ts`، في جدول `users` بدّل:
```ts
    check('users_role_ck', sql`${t.role} IN ('owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor')`),
```
بـ:
```ts
    check('users_role_ck', sql`${t.role} IN ('owner', 'accountant', 'treasurer', 'storekeeper', 'engineer', 'auditor')`),
    // M1a final review T4: the API's zod schema is non-negative; the database says so too.
    check('users_approval_limit_ck', sql`${t.approvalLimit} IS NULL OR ${t.approvalLimit} >= 0`),
```

Run: `pnpm --filter @engaz/db db:generate --name user_limit_check`
Expected: `packages/db/migrations/0009_user_limit_check.sql` فيه بالظبط:
```sql
ALTER TABLE "users" ADD CONSTRAINT "users_approval_limit_ck" CHECK ("users"."approval_limit" IS NULL OR "users"."approval_limit" >= 0);
```
ومعاه `meta/0009_snapshot.json` وسطر في `meta/_journal.json`.

Run: `pnpm --filter @engaz/db db:generate --custom --name role_hardening`
Expected: `packages/db/migrations/0010_role_hardening.sql` (فيه سطر تعليق بس) و`meta/0010_snapshot.json` وسطر الـ journal. بدّل محتوى الملف كله بـ:
```sql
-- M1c (M1a final review T4): engaz_app stays a group role for SET LOCAL ROLE. It cannot log in, never bypasses RLS and
-- owns nothing. On a server the API logs in as engaz_api (packages/db/sql/server-roles.sql), a member that owns nothing.
ALTER ROLE engaz_app WITH NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
```

`packages/db/src/tenant.ts` (الملف كله):
```ts
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** The least-privileged role every tenant query runs as. Created by migration 0003, pinned by 0010. */
export const APP_ROLE = 'engaz_app';

/** Runs fn in one transaction as engaz_app with RLS scoped to companyId. companyId must be a verified UUID. */
export async function withTenant<T>(db: Db, companyId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role ${sql.identifier(APP_ROLE)}`);
    await tx.execute(sql`select set_config('app.company_id', ${companyId}, true)`);
    return fn(tx);
  });
}

/**
 * engaz_app with no company: every table reads empty; only the SECURITY DEFINER lookups return rows. The company is
 * cleared for this transaction (M1a final review T4), so a pooled connection that still carries a session-level
 * app.company_id from a careless caller cannot show that company here.
 */
export async function withAppRole<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set local role ${sql.identifier(APP_ROLE)}`);
    await tx.execute(sql`select set_config('app.company_id', '', true)`);
    return fn(tx);
  });
}
```

`packages/db/sql/server-roles.sql`:
```sql
-- ENGAZ server roles (M1c, M1a final review T4). Run as the database owner with psql after the migrations:
--   docker compose ... exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql
-- Both passwords come from the container's environment, never from the command line. Safe to run again: it only states
-- the attributes, grants and passwords once more.
\set ON_ERROR_STOP on
-- Review m3: the statements below carry the two passwords. This superuser session never writes a statement to the
-- server log, not even one that fails (log_min_error_statement defaults to error).
SET log_min_error_statement = panic;
SET log_statement = 'none';
\getenv api_password ENGAZ_API_DB_PASSWORD
\getenv powersync_password ENGAZ_POWERSYNC_DB_PASSWORD
-- An unset variable is left as :'name' by psql, which is a syntax error here: the script stops.
SELECT (length(:'api_password') >= 24 AND length(:'powersync_password') >= 24) AS passwords_ok \gset
\if :passwords_ok
\else
  DO $$ BEGIN RAISE EXCEPTION 'server-roles.sql: ENGAZ_API_DB_PASSWORD and ENGAZ_POWERSYNC_DB_PASSWORD need 24 or more characters'; END $$;
\endif

-- The API logs in as engaz_api and runs every tenant query as engaz_app (SET LOCAL ROLE). It owns nothing, so it is
-- always under RLS and cannot change a table.
SELECT 'CREATE ROLE engaz_api LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_api') \gexec
ALTER ROLE engaz_api WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'api_password';
GRANT engaz_app TO engaz_api;

-- PowerSync's replication user, as its Postgres guide asks: REPLICATION for the slot, BYPASSRLS or its first snapshot
-- of the RLS tables sees zero rows, and read-only access to the published tables.
SELECT 'CREATE ROLE engaz_powersync LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'engaz_powersync') \gexec
ALTER ROLE engaz_powersync WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE REPLICATION BYPASSRLS PASSWORD :'powersync_password';
GRANT USAGE ON SCHEMA public TO engaz_powersync;
-- Review I4: SELECT on exactly the tables of the powersync publication, read from it so the two never drift. BYPASSRLS
-- skips RLS, so a table that is never published (user_credentials: password hashes; refresh_sessions: token hashes)
-- must have no grant at all. Every grant goes first (an older version of this script, a table that left the
-- publication), in the same transaction as the new ones, so PowerSync never meets a gap. No default privileges: this
-- script runs again after every migrate, so a newly published table gets its grant then.
BEGIN;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM engaz_powersync;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM engaz_powersync;
SELECT format('GRANT SELECT ON %I.%I TO engaz_powersync', schemaname, tablename) FROM pg_publication_tables WHERE pubname = 'powersync' ORDER BY 1 \gexec
COMMIT;
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/db test && pnpm test && pnpm typecheck`
Expected: db `23 passed` (11 قديم + 6 في `migrations.test.ts` + 6 في `roles.test.ts`). باقي الحزم زي ما هي (الـ api بيطبّق الـ migrations الجديدة في كل Testcontainer). typecheck من غير أخطاء.

- [ ] **Step 5: طبّق على داتابيز dev**

Run: `pnpm --filter @engaz/db db:migrate`
Expected: `migrations applied` (0009 و0010 على `engaz-dev`؛ مفيش `approval_limit` سالب في dev لأن الـ API مابيقبلوش).

- [ ] **Step 6: Commit**

```bash
git add packages/db
git commit -m "feat(db): pin engaz_app, server roles for the API and PowerSync, withAppRole clears the company, T4 tests"
git push
```

---
### Task 4: تقوية الـ API: CORS بقايمة، وأكواد خطأ عامة، و`__proto__`، وlogs من غير بيانات، و`/api/ready`، و`isSilent`

**Files:**
- Modify: `apps/api/src/config.ts`، `apps/api/src/app.ts`، `apps/api/src/errors.ts`، `apps/api/src/devices.ts`، `apps/api/src/routes/admin-devices.ts`، `apps/api/src/routes/device-health.ts`، `apps/api/test/helpers.ts`، `apps/api/test/config.test.ts`
- Create: `apps/api/test/hardening.test.ts`، `apps/api/test/tenancy.test.ts`

**Interfaces:**
- Consumes: `withAppRole` (Task 3).
- Produces:
  - `ApiConfig.corsOrigins: string[]` من `CORS_ORIGINS` (أصول بالظبط مفصولة بفاصلة)، والافتراضي `DEFAULT_CORS_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:40031']` (ويب Expo في dev، وأصل Electron المحلي). تقرير M0 (`cors origin:true`).
  - `publicErrorCode(status: number): string` و`errorForLog(error: unknown): Record<string, unknown>` في `apps/api/src/errors.ts`.
  - `GET /api/ready` → `{ ok: true }` لو الداتابيز بترد، وإلا `503 { error: 'db_unavailable' }` (Uptime Kuma في M1c-2). `/api/health` زي ما هو.
  - كل 404 لمسار مش موجود `{ error: 'not_found' }`، وكل 4xx من Fastify كود عام (`bad_request`، `unsupported_media_type`، `payload_too_large`، ...).
  - `isSilent(lastSeenAt: Date | null, now: number): boolean` في `apps/api/src/devices.ts`، والاتنين `admin-devices.ts` و`device-health.ts` بيستخدموه (M1b T5-m1).
  - `onProtoPoisoning: 'remove'` و`onConstructorPoisoning: 'remove'` (قرار C9).
  - api: 259 → 268.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/api/test/hardening.test.ts`:
```ts
import { createDb } from '@engaz/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { errorForLog } from '../src/errors';
import { startTestEnv, testConfig, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv({ ...testConfig, corsOrigins: ['https://app.example.com'] });
});

afterAll(async () => {
  await env.stop();
});

describe('API hardening (M1c)', () => {
  it('answers CORS only for the configured origins (M0 report: cors origin:true)', async () => {
    const preflight = (origin: string) =>
      env.app.inject({ method: 'OPTIONS', url: '/api/auth/login', headers: { origin, 'access-control-request-method': 'POST' } });
    expect((await preflight('https://app.example.com')).headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect((await preflight('https://elsewhere.example.net')).headers['access-control-allow-origin']).toBeUndefined();
  });

  it("never shows Fastify's internal error codes (M0 report)", async () => {
    const textPlain = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'text/plain' }, payload: 'x' });
    expect(textPlain.statusCode).toBe(415);
    expect(textPlain.json()).toEqual({ error: 'unsupported_media_type' });
    const broken = await env.app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json' }, payload: '{"identifier":' });
    expect(broken.statusCode).toBe(400);
    expect(broken.json()).toEqual({ error: 'bad_request' });
    const missing = await env.app.inject({ method: 'GET', url: '/api/nothing-here' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'not_found' });
  });

  it('drops a __proto__ key and goes on, instead of refusing the whole body (decision C9, M1a T12)', async () => {
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'content-type': 'application/json' },
      payload: '{"__proto__":{"admin":true},"identifier":"nobody@engaz.test","password":"wrong-password-1","device":{"kind":"web"}}',
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'invalid_credentials' });
  });

  it('says ready only while the database answers', async () => {
    expect((await env.app.inject({ method: 'GET', url: '/api/ready' })).json()).toEqual({ ok: true });
    const { db, pool } = createDb('postgres://engaz:nothing@127.0.0.1:1/engaz');
    const offline = buildApp({ db, cfg: testConfig });
    try {
      const response = await offline.inject({ method: 'GET', url: '/api/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ error: 'db_unavailable' });
    } finally {
      await offline.close();
      await pool.end();
    }
  });

  it('keeps query parameters and row values out of a logged error (M1a final review: secrets in logs)', () => {
    const cause = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505', detail: 'Key (email)=(owner@x.test) already exists.' });
    const error = Object.assign(new Error('Failed query: select * from engaz_login_lookup($1)\nparams: owner@x.test'), { cause });
    const logged = JSON.stringify(errorForLog(error));
    expect(logged).not.toContain('owner@x.test');
    expect(logged).toContain('engaz_login_lookup');
    expect(logged).toContain('23505');
  });
});
```

`apps/api/test/tenancy.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { devices } from '@engaz/db';
import { newId, STALE_DEVICE_DAYS } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isSilent } from '../src/devices';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('tenancy of the device routes (M1b triage T4-m2, T5-m1, T5-m3)', () => {
  it('answers 401 when the refresh token of one company names a device of another', async () => {
    const one = await seedTestCompany(env.db, newId());
    const two = await seedTestCompany(env.db, newId());
    const keeperOne = await loginAs(env.app, one, 'storekeeper');
    const keeperTwo = await loginAs(env.app, two, 'storekeeper');
    const response = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: { refreshToken: keeperOne.refreshToken, deviceId: keeperTwo.deviceId } });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: 'invalid_refresh' });
  });

  it("lists only the caller's company in device health, in code order, and a never-seen device as late", async () => {
    const one = await seedTestCompany(env.db, newId());
    const two = await seedTestCompany(env.db, newId());
    const accountant = await loginAs(env.app, one, 'accountant', 'desktop');
    const keeper = await loginAs(env.app, one, 'storekeeper');
    await loginAs(env.app, two, 'storekeeper');
    await env.db.update(devices).set({ lastSeenAt: null }).where(eq(devices.id, keeper.deviceId));
    const response = await env.app.inject({ method: 'GET', url: '/api/devices/health', headers: { authorization: `Bearer ${accountant.token}` } });
    const list = (response.json() as { devices: { code: string; stale: boolean }[] }).devices;
    expect(list.map((device) => device.code)).toEqual([accountant.code, keeper.code].sort());
    expect(list.find((device) => device.code === keeper.code)?.stale).toBe(true);
  });

  it('calls a device silent only after more than the stale days, or when it was never seen', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    const daysBefore = (days: number) => new Date(now - days * 86_400_000);
    expect(isSilent(null, now)).toBe(true);
    expect(isSilent(daysBefore(STALE_DEVICE_DAYS), now)).toBe(false);
    expect(isSilent(new Date(daysBefore(STALE_DEVICE_DAYS).getTime() - 1), now)).toBe(true);
  });
});
```

في آخر `apps/api/test/config.test.ts`، جوه `describe('loadConfig', ...)` قبل القوس الأخير، ضيف:
```ts
  it('lists the CORS origins exactly, with the dev web and the desktop app by default (M1c)', () => {
    expect(loadConfig(base).corsOrigins).toEqual(['http://localhost:8081', 'http://127.0.0.1:40031']);
    expect(loadConfig({ ...base, CORS_ORIGINS: 'https://app.example.com, http://127.0.0.1:40031' }).corsOrigins).toEqual(['https://app.example.com', 'http://127.0.0.1:40031']);
    expect(() => loadConfig({ ...base, CORS_ORIGINS: '*' })).toThrow('CORS_ORIGINS');
    expect(() => loadConfig({ ...base, CORS_ORIGINS: 'https://app.example.com/path' })).toThrow('CORS_ORIGINS');
  });
```

في `apps/api/test/helpers.ts` بدّل:
```ts
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
```
بـ:
```ts
  syncFileKeyHex: '11'.repeat(32),
  ingestLockTimeoutMs: 5000,
  corsOrigins: ['http://localhost:8081'],
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/api exec vitest run test/hardening.test.ts test/tenancy.test.ts test/config.test.ts`
Expected: FAIL: typecheck/import أولاً (`errorForLog`، `isSilent` مش موجودين، و`corsOrigins` مش في `ApiConfig`). بعد ما الـ exports تتكتب فاضية بيبان: CORS بيرجّع `https://elsewhere.example.net`، والـ 415 بيرجّع `{ error: 'FST_ERR_CTP_INVALID_MEDIA_TYPE' }`، والـ 404 بيرجّع `{ message, error: 'Not Found', statusCode }`، والـ `__proto__` بيرجّع 400، و`/api/ready` بيرجّع 404. اختبار الـ tenancy الأول والتاني بيعدّوا من الأول (بيثبّتوا سلوك موجود).

- [ ] **Step 3: اكتب الكود**

`apps/api/src/errors.ts` (الملف كله):
```ts
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    /** Sent as the Retry-After header when set. */
    readonly retryAfterSeconds?: number,
  ) {
    super(code);
  }
}

/** M0 review: one stable public code per 4xx; Fastify's internal codes (FST_ERR_...) never reach a client. */
const PUBLIC_CODES: Readonly<Record<number, string>> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  406: 'not_acceptable',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  429: 'rate_limited',
};

export function publicErrorCode(status: number): string {
  return PUBLIC_CODES[status] ?? 'bad_request';
}

/**
 * M1a final review (secrets in logs): drizzle puts the query parameters in its message (an e-mail, a refresh-token
 * hash) and Postgres puts row values in `detail`. Only the type, the message up to its parameters, the SQLSTATE and the
 * stack frames reach a log; the cause chain the same way, three levels deep.
 */
export function errorForLog(error: unknown, depth = 0): Record<string, unknown> {
  if (!(error instanceof Error)) return { type: typeof error };
  const record = error as Error & { code?: unknown; cause?: unknown };
  return {
    type: error.name,
    message: (error.message.split('\nparams:')[0] ?? '').slice(0, 500),
    ...(typeof record.code === 'string' ? { code: record.code } : {}),
    ...(record.cause !== undefined && depth < 3 ? { cause: errorForLog(record.cause, depth + 1) } : {}),
    // Frames only: the first stack lines repeat the message, parameters included.
    ...(error.stack ? { stack: error.stack.split('\n').filter((line) => /^\s+at /.test(line)).slice(0, 5).join('\n') } : {}),
  };
}
```

في `apps/api/src/config.ts`:

بدّل:
```ts
  ingestLockTimeoutMs: number;
  /** null = /api/dev/* not registered. */
  devRoutes: { secret: string } | null;
}
```
بـ:
```ts
  ingestLockTimeoutMs: number;
  /** null = /api/dev/* not registered. */
  devRoutes: { secret: string } | null;
  /** Browser origins that may call the API (CORS). Native apps send no Origin; the server's web is same-origin. */
  corsOrigins: string[];
}

/** The Expo web dev server and the desktop app's own origin (apps/desktop, port 40031). */
export const DEFAULT_CORS_ORIGINS = ['http://localhost:8081', 'http://127.0.0.1:40031'];

/** M0 report (cors origin:true): exact origins only, never a wildcard, a path or another scheme. */
function parseCorsOrigins(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === '') return DEFAULT_CORS_ORIGINS;
  const origins = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  for (const origin of origins) {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS has a value that is not an origin: ${origin}`);
    }
    if (parsed.origin !== origin || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) {
      throw new Error(`CORS_ORIGINS must list exact origins such as https://example.com, not ${origin}`);
    }
  }
  return origins;
}
```

وبدّل:
```ts
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
    devRoutes,
  };
```
بـ:
```ts
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
    devRoutes,
    corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
  };
```

`apps/api/src/app.ts` (الملف كله):
```ts
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { sql } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { withAppRole, type Db } from '@engaz/db';
import type { ApiConfig } from './config';
import { errorForLog, HttpError, publicErrorCode } from './errors';
import { sqlState } from './ingest/db-errors';
import { adminAssetRoutes } from './routes/admin-assets';
import { adminCompanyRoutes } from './routes/admin-company';
import { adminDeviceRoutes } from './routes/admin-devices';
import { adminSettingsRoutes } from './routes/admin-settings';
import { adminUserRoutes } from './routes/admin-users';
import { authRoutes } from './routes/auth';
import { devTokenRoutes } from './routes/dev-token';
import { deviceHealthRoutes } from './routes/device-health';
import { syncImportRoutes } from './routes/sync-import';
import { syncUploadRoutes } from './routes/sync-upload';

export function buildApp(deps: { db: Db; cfg: ApiConfig; logger?: boolean }): FastifyInstance {
  const app = Fastify({
    // M1a final review: an Authorization header never reaches a log line, even if request logging grows later.
    logger: deps.logger ? { redact: ['req.headers.authorization'] } : false,
    bodyLimit: 25 * 1024 * 1024,
    trustProxy: deps.cfg.trustProxy,
    // Decision C9 (M1a T12): a __proto__ or constructor.prototype key is dropped and the request goes on. The op it was
    // in is then applied as usual (ingest keeps only the table's columns), instead of a 400 for the whole batch that the
    // device would retry forever.
    onProtoPoisoning: 'remove',
    onConstructorPoisoning: 'remove',
  });
  // Fastify parses text/plain by default; this API only speaks JSON, so answer 415.
  app.removeContentTypeParser('text/plain');
  // @fastify/cors allows only GET, HEAD and POST by default; the admin routes also use PUT and PATCH from the web app.
  // Retry-After is not a CORS-safelisted header: without exposing it, the browser hides it and the web app cannot say
  // when to try again after a 429 or 503.
  void app.register(cors, { origin: deps.cfg.corsOrigins, methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH'], exposedHeaders: ['retry-after'] });
  void app.register(rateLimit, { global: false, errorResponseBuilder: () => new HttpError(429, 'rate_limited') });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'not_found' }));
  app.setErrorHandler((error, request, reply) => {
    // 55P03 lock_not_available: ingest lock_timeout hit, transient; the device retries.
    if (sqlState(error) === '55P03') return reply.code(503).header('retry-after', '1').send({ error: 'busy' });
    if (error instanceof HttpError) {
      if (error.retryAfterSeconds !== undefined) void reply.header('retry-after', String(error.retryAfterSeconds));
      return reply.code(error.statusCode).send({ error: error.code });
    }
    if (error instanceof ZodError) return reply.code(400).send({ error: 'invalid_request', issues: error.issues });
    const status = (error as { statusCode?: unknown }).statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) return reply.code(status).send({ error: publicErrorCode(status) });
    request.log.error({ failure: errorForLog(error) }, 'internal_error');
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.get('/api/health', async () => ({ ok: true }));
  /** For the monitor (M1c-2): the API answers and reaches its database. */
  app.get('/api/ready', async (request, reply) => {
    try {
      await withAppRole(deps.db, (tx) => tx.execute(sql`select 1`));
      return { ok: true };
    } catch (error) {
      request.log.warn({ failure: errorForLog(error) }, 'database_unreachable');
      return reply.code(503).send({ error: 'db_unavailable' });
    }
  });
  // A plugin, so the rate-limit hook registered above is in place before these routes are added.
  void app.register(async (scope) => {
    authRoutes(scope, deps);
    adminUserRoutes(scope, deps);
    adminAssetRoutes(scope, deps);
    adminDeviceRoutes(scope, deps);
    adminSettingsRoutes(scope, deps);
    adminCompanyRoutes(scope, deps);
    deviceHealthRoutes(scope, deps);
    if (deps.cfg.devRoutes) devTokenRoutes(scope, deps);
    syncUploadRoutes(scope, deps);
    syncImportRoutes(scope, deps);
  });
  return app;
}
```

في `apps/api/src/devices.ts` بدّل أول 3 سطور:
```ts
import { and, eq, sql } from 'drizzle-orm';
import { devices, type Tx } from '@engaz/db';
import { deviceCodeFor, newId, type DeviceKind } from '@engaz/domain';
```
بـ:
```ts
import { and, eq, sql } from 'drizzle-orm';
import { devices, type Tx } from '@engaz/db';
import { deviceCodeFor, newId, STALE_DEVICE_DAYS, type DeviceKind } from '@engaz/domain';

/**
 * Spec 5.12 / decision 17 (M1b T5-m1, one rule for both screens): an active device not heard from for more than
 * STALE_DEVICE_DAYS, or never heard from at all, shows as late.
 */
export function isSilent(lastSeenAt: Date | null, now: number): boolean {
  return lastSeenAt === null || now - lastSeenAt.getTime() > STALE_DEVICE_DAYS * 86_400_000;
}
```

في `apps/api/src/routes/admin-devices.ts` بدّل:
```ts
import { STALE_DEVICE_DAYS } from '@engaz/domain';
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
import { loadDevice } from '../devices';
import { HttpError } from '../errors';

const idParams = z.object({ id: z.uuid() });
const revokeBody = z.object({ wipe: z.boolean() });
/** Spec 5.12 / decision 17: an active device silent this long shows as late on the owner's devices screen. */
const STALE_AFTER_MS = STALE_DEVICE_DAYS * 86_400_000;
```
بـ:
```ts
import { writeAudit } from '../audit';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
import { isSilent, loadDevice } from '../devices';
import { HttpError } from '../errors';

const idParams = z.object({ id: z.uuid() });
const revokeBody = z.object({ wipe: z.boolean() });
```
وبدّل:
```ts
        stale: row.revokedAt === null && (row.lastSeenAt === null || now - row.lastSeenAt.getTime() > STALE_AFTER_MS),
```
بـ:
```ts
        stale: row.revokedAt === null && isSilent(row.lastSeenAt, now),
```

في `apps/api/src/routes/device-health.ts` بدّل:
```ts
import { STALE_DEVICE_DAYS } from '@engaz/domain';
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
```
بـ:
```ts
import { requireAdmin } from '../auth/admin-guard';
import type { ApiConfig } from '../config';
import { isSilent } from '../devices';
```
وامسح:
```ts
const STALE_AFTER_MS = STALE_DEVICE_DAYS * 86_400_000;

```
وبدّل:
```ts
        stale: row.lastSeenAt === null || now - row.lastSeenAt.getTime() > STALE_AFTER_MS,
```
بـ:
```ts
        stale: isSilent(row.lastSeenAt, now),
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm lint && pnpm typecheck`
Expected: api `268 passed` (259 + 5 + 3 + 1). مفيش اختبار قديم كان بيعتمد على كود `FST_*` (اتفحص بـ `git grep FST_ apps/api/test`؛ `auth.test.ts:62` بيفحص الـ 415 بس). الـ lint والـ typecheck نضاف.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): CORS allowlist, public error codes, proto keys dropped, redacted error logs, /api/ready, one stale rule"
git push
```

---

### Task 5: تنضيف جلسات الـ refresh كل ساعة (M13، M10) من غير ما رسالة المسح لجهاز مسروق تضيع

**Files:**
- Create (مولّد): `packages/db/migrations/0011_refresh_prune.sql` (custom) و`meta/0011_snapshot.json` وسطر الـ journal
- Create: `apps/api/src/maintenance.ts`، `apps/api/test/maintenance.test.ts`
- Modify: `apps/api/src/server.ts`، `apps/api/src/routes/admin-users.ts` (تعليق بس)

**Interfaces:**
- Consumes: `errorForLog` (Task 4)، `withAppRole` (Task 3).
- Produces:
  - `engaz_prune_refresh_sessions(p_keep interval) RETURNS integer`: SECURITY DEFINER، و`EXECUTE` لـ `engaz_app` بس. بيمسح من كل الشركات صفوف `refresh_sessions` اللي خلصت من أكتر من `p_keep` وبس اللي مابقتش بتقرر حاجة (مراجعة الخطة C1 وN5). القاعدة الأساسية: الصف لازم يكون جهازه عدّاه، يعني فيه صف أحدث لنفس الجهاز اتستعمل (`rotated_at`)، فأحدث صف لكل جهاز بيفضل دايماً، وكمان التوكن اللي رد تدويره ماوصلش للجهاز. وفيه استثناءين بيحموا توكن قديم ممكن يكون لسه مع حد (موبايل اتسترجع من نسخة احتياطية مثلاً)، وكل واحد منهم ليه اختبار: **(1)** أبداً صف جهاز ألغاه المالك (`devices.revoked_reason = 'admin'`)، لأن `device-status` والـ refresh بيردّوا `device_revoked` وعلامة المسح لأي توكن الجهاز مسكه، قبل فحص الانتهاء، فموبايل مسروق راجع بعد 60 يوم لسه بيتمسح (M1a final review I3)؛ **(2)** أبداً صف مستخدم متوقف، لأن الـ refresh بيرد `user_disabled` قبل فحص الانتهاء، فجهازه اللي غاب شهور بياخد `user_disabled` مش "الجلسة خلصت". جهاز عمل تسجيل خروج (`signed_out`) مش مستثنى: مفيش معاه توكن بيقرر حاجة، وتاريخه بيتنضف زي أي جهاز نشط (المراجعة الثانية N5).
  - تعليق `admin-users.ts` عن الـ refresh بعد إيقاف المستخدم بقى بيقول الحقيقة كلها (re-review M1b: صقل التعليق): طول ما المستخدم متوقف الرد `user_disabled`، وبعد ما يرجع التوكن اللي ماتدوّرش بياخد `invalid_refresh` هادي.
  - `pruneRefreshSessions(db: Db): Promise<number>` و`startMaintenance(db, log, intervalMs?): () => void` (أول مرة بعد دقيقة وبعدين كل ساعة، والـ timers `unref`).
  - قرار C12: مفيش إلغاء أوتوماتيك لجهاز.
  - api: 268 → 274.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/api/test/maintenance.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { refreshSessions, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pruneRefreshSessions } from '../src/maintenance';
import { loginAs, seedTestCompany, startTestEnv, type TestEnv, type TestSession } from './helpers';

let env: TestEnv;
const DAY = 86_400_000;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

const sessionRow = (session: TestSession, tokenHash: string, createdAt: Date, expiresAt: Date) => ({
  id: newId(),
  companyId: session.companyId,
  userId: session.userId,
  deviceId: session.deviceId,
  tokenHash,
  createdAt,
  expiresAt,
});

const held = (session: TestSession) => ({ refreshToken: session.refreshToken, deviceId: session.deviceId });

/** One refresh with the token the device holds: the answer's new token (the old row is rotated, a new one is the newest). */
async function rotate(tokens: { refreshToken: string; deviceId: string }): Promise<string> {
  const response = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: tokens });
  expect(response.statusCode).toBe(200);
  return (response.json() as { refreshToken: string }).refreshToken;
}

const expireAll = (session: TestSession) =>
  env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 45 * DAY) }).where(eq(refreshSessions.deviceId, session.deviceId));

describe('refresh session cleanup (M1a plan review M13)', () => {
  it("deletes an active device's rows that expired more than 30 days ago once it used a newer token, in every company, and nothing else", async () => {
    const a = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const b = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'treasurer');
    const now = Date.now();
    await env.db.insert(refreshSessions).values([
      sessionRow(a, `old-a-${newId()}`, new Date(now - 61 * DAY), new Date(now - 31 * DAY)),
      sessionRow(b, `old-b-${newId()}`, new Date(now - 76 * DAY), new Date(now - 45 * DAY)),
      sessionRow(a, `recent-${newId()}`, new Date(now - 32 * DAY), new Date(now - 2 * DAY)),
    ]);
    // Each device uses its login token once: it has moved past every older row.
    for (const session of [a, b]) expect((await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(session) })).statusCode).toBe(200);
    const before = await env.db.select().from(refreshSessions);
    expect(await pruneRefreshSessions(env.db)).toBe(2);
    const after = await env.db.select().from(refreshSessions);
    expect(after).toHaveLength(before.length - 2);
    expect(after.some((session) => session.tokenHash.startsWith('old-'))).toBe(false);
    expect(after.some((session) => session.tokenHash.startsWith('recent-'))).toBe(true);
  });

  it('keeps the live session: the device still refreshes after a cleanup', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    await pruneRefreshSessions(env.db);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(keeper) });
    expect(refreshed.statusCode).toBe(200);
  });

  it('keeps every row of a device the owner revoked: its oldest token still learns about the wipe after 60 days (M1a final review I3, review N5)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const owner = await loginAs(env.app, company, 'owner', 'web');
    const phone = await loginAs(env.app, company, 'storekeeper');
    // The phone refreshed twice, so it has moved past its login token; a copy restored from a backup still holds that one.
    const oldest = held(phone);
    await rotate({ refreshToken: await rotate(oldest), deviceId: phone.deviceId });
    // Every session expired 45 days ago, and then the owner pressed "revoke + wipe".
    await expireAll(phone);
    const revoked = await env.app.inject({ method: 'POST', url: `/api/admin/devices/${phone.deviceId}/revoke`, headers: { authorization: `Bearer ${owner.token}` }, payload: { wipe: true } });
    expect(revoked.statusCode).toBe(200);
    await pruneRefreshSessions(env.db);
    // Without the exemption the moved-past rule would have deleted the oldest row, and this would answer 401.
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(3);
    const status = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: oldest });
    expect([status.statusCode, status.json()]).toEqual([200, { revoked: true, wipe: true }]);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: oldest });
    expect([refreshed.statusCode, refreshed.json()]).toEqual([403, { error: 'device_revoked', wipe: true }]);
  });

  it("keeps every row of a disabled user's device: after months away its oldest token still gets user_disabled, not a plain expired session (R-M4, review N5)", async () => {
    const phone = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const oldest = held(phone);
    await rotate({ refreshToken: await rotate(oldest), deviceId: phone.deviceId });
    await expireAll(phone);
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, phone.userId));
    await pruneRefreshSessions(env.db);
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(3);
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: oldest });
    expect([refreshed.statusCode, refreshed.json()]).toEqual([403, { error: 'user_disabled' }]);
  });

  it('lets go of the old rows of a device that signed out: nothing it holds decides anything, so its history does not pile up (review N5)', async () => {
    const phone = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    let token = phone.refreshToken;
    for (let times = 0; times < 3; times += 1) token = await rotate({ refreshToken: token, deviceId: phone.deviceId });
    const loggedOut = await env.app.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: token, deviceId: phone.deviceId } });
    expect(loggedOut.statusCode).toBe(204);
    await expireAll(phone);
    await pruneRefreshSessions(env.db);
    // Four rows (login + three refreshes): the two oldest have a newer used row after them and go; the newest two stay.
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, phone.deviceId))).toHaveLength(2);
  });

  it('keeps the token whose rotation answer never arrived: an active device keeps everything from its newest used token on', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    // The server rotates the login token, but its answer is lost: the phone still holds the login token.
    expect((await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: held(keeper) })).statusCode).toBe(200);
    await env.db.update(refreshSessions).set({ expiresAt: new Date(Date.now() - 45 * DAY) }).where(eq(refreshSessions.deviceId, keeper.deviceId));
    await pruneRefreshSessions(env.db);
    expect(await env.db.select().from(refreshSessions).where(eq(refreshSessions.deviceId, keeper.deviceId))).toHaveLength(2);
    const status = await env.app.inject({ method: 'POST', url: '/api/auth/device-status', payload: held(keeper) });
    expect([status.statusCode, status.json()]).toEqual([200, { revoked: false }]);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api exec vitest run test/maintenance.test.ts`
Expected: FAIL: `Cannot find module '../src/maintenance'`.

- [ ] **Step 3: اكتب الـ migration والكود**

Run: `pnpm --filter @engaz/db db:generate --custom --name refresh_prune`
Expected: `packages/db/migrations/0011_refresh_prune.sql` و`meta/0011_snapshot.json` وسطر الـ journal. بدّل محتوى الـ SQL كله بـ:
```sql
-- M1a plan review M13: refresh_sessions gets a row per rotation, about 35,000 a year per device. This deletes, in every
-- company, the rows that expired more than p_keep ago and can no longer decide anything (M1c-1 plan review C1):
-- - only a row its device has moved past: a newer row of the same device was used (rotated). So the newest row of
--   every device stays, and so does a token whose rotation answer never reached the device (it still holds that one);
-- - and two exemptions for a token someone may still hold (a phone restored from a backup): never a row of a device the
--   owner revoked, because device-status and refresh answer device_revoked and the wipe flag for any token the device
--   ever held, before the expiry check, so a stolen phone that comes back after months still wipes (M1a final review
--   I3); and never a row of a disabled user, because refresh answers user_disabled before the expiry check (R-M4). A
--   device that signed out (revoked_reason 'signed_out') is not exempt: it holds no token that decides anything
--   (second review N5).
-- SECURITY DEFINER, because the API's role sees one company at a time. Returns how many rows went.
CREATE FUNCTION engaz_prune_refresh_sessions(p_keep interval) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  removed integer;
BEGIN
  IF p_keep < interval '1 day' THEN
    RAISE EXCEPTION 'keep at least one day of expired refresh sessions' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  DELETE FROM refresh_sessions r
   WHERE r.expires_at < now() - p_keep
     AND NOT EXISTS (SELECT 1 FROM devices d WHERE d.id = r.device_id AND d.revoked_at IS NOT NULL AND d.revoked_reason = 'admin')
     AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = r.user_id AND u.disabled_at IS NOT NULL)
     AND EXISTS (
       SELECT 1 FROM refresh_sessions n
        WHERE n.device_id = r.device_id AND n.created_at > r.created_at AND n.rotated_at IS NOT NULL
     );
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION engaz_prune_refresh_sessions(interval) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION engaz_prune_refresh_sessions(interval) TO engaz_app;
```

`apps/api/src/maintenance.ts`:
```ts
import { sql } from 'drizzle-orm';
import { withAppRole, type Db } from '@engaz/db';
import { errorForLog } from './errors';

/** M1a plan review M13: an expired refresh-session row stays at least this long; after it, it goes once nothing needs it. */
export const REFRESH_SESSION_KEEP = '30 days';
export const MAINTENANCE_INTERVAL_MS = 3_600_000;
const FIRST_RUN_MS = 60_000;

/** Deletes, in every company, the refresh_sessions rows that expired more than REFRESH_SESSION_KEEP ago and decide nothing any more (0011). */
export async function pruneRefreshSessions(db: Db): Promise<number> {
  const result = await withAppRole(db, (tx) =>
    tx.execute<{ removed: number }>(sql`select engaz_prune_refresh_sessions(${REFRESH_SESSION_KEEP}::interval) as removed`),
  );
  return Number(result.rows[0]?.removed ?? 0);
}

interface MaintenanceLog {
  info(details: object, message: string): void;
  error(details: object, message: string): void;
}

/**
 * The hourly cleanup inside the API (one API process per server). The timers never keep the process alive, and a
 * failure only logs. Decision C12 (M1a final review M10): the job never retires a silent device. Silence cannot tell a
 * sign-out that never reached the server from a session that expired while the device was away, and that device's
 * queue must still upload as the same device after a password login. A silent device only shows late after 7 days.
 */
export function startMaintenance(db: Db, log: MaintenanceLog, intervalMs: number = MAINTENANCE_INTERVAL_MS): () => void {
  const run = (): void => {
    pruneRefreshSessions(db).then(
      (removed) => log.info({ removed }, 'refresh_sessions_pruned'),
      (error: unknown) => log.error({ failure: errorForLog(error) }, 'refresh_sessions_prune_failed'),
    );
  };
  const first = setTimeout(run, FIRST_RUN_MS);
  const every = setInterval(run, intervalMs);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
```

`apps/api/src/server.ts` (الملف كله):
```ts
import { createDb } from '@engaz/db';
import { buildApp } from './app';
import { loadConfig } from './config';
import { startMaintenance } from './maintenance';

const cfg = loadConfig();
const { db } = createDb(cfg.databaseUrl);
const app = buildApp({ db, cfg, logger: true });
await app.listen({ port: cfg.port, host: cfg.host });
startMaintenance(db, app.log);
console.log(`api listening on http://${cfg.host}:${cfg.port}`);
```

في `apps/api/src/routes/admin-users.ts` بدّل:
```ts
        // Review R1: an admin action, not theft. A later refresh with one of these tokens that was never rotated gets a
        // quiet invalid_refresh (no reuse alarm, the device signs in again with its password); a rotated one that comes
        // back is still theft (A3) and raises the alarm (sessions.ts refresh).
```
بـ:
```ts
        // Review R1: an admin action, not theft. While the user stays disabled, a refresh with any of these tokens answers
        // user_disabled. Once the owner enables them again, a token that was never rotated gets a quiet invalid_refresh (no
        // reuse alarm; the device signs in again with its password and goes on as the same device), while a rotated one
        // that comes back is still theft (A3) and raises the alarm (sessions.ts refresh).
```

- [ ] **Step 4: شغّل الاختبارات وطبّق على dev**

Run:
```bash
pnpm --filter @engaz/api test && pnpm --filter @engaz/db test && pnpm typecheck
pnpm --filter @engaz/db db:migrate
```
Expected: api `274 passed` (268 + 6)، db `25 passed`، typecheck نضيف، و`migrations applied`. الاختبار التالت هو سيناريو المراجعة C1 بالظبط، والرابع هو استثناء المستخدم المتوقف: من غير الاستثناءين أقدم صف بيتمسح، فالتالت بيرجّع 401 من `device-status` والرابع بيرجّع `invalid_refresh` بدل `user_disabled`. والخامس بيثبّت إن الجهاز اللي عمل تسجيل خروج بيتنضف تاريخه (صفين بس بيفضلوا)، والسادس بيثبّت إن التوكن اللي رد التدوير بتاعه ماوصلش للجهاز بيفضل.

- [ ] **Step 5: Commit**

```bash
git add packages/db/migrations apps/api
git commit -m "feat(api): hourly cleanup of refresh sessions that decide nothing any more (M13); a device the owner revoked and a disabled user's device keep every row, so a wipe and user_disabled still arrive; no automatic device retirement (C12)"
git push
```

---

### Task 6: تغيير المفتاح الرئيسي من غير ما ملف أو نسخة escrow تضيع، وشيل المفتاح القديم خطوة متفحوصة (R-M6، قرار D1)

**Files:**
- Modify: `packages/db/src/schema.ts`
- Create (مولّد): `packages/db/migrations/0012_device_key_ids.sql` و`meta/0012_snapshot.json`، و`0013_session_key_ids.sql` و`meta/0013_snapshot.json` (fix round 1، commit `daf63ea`)، وسطرين في الـ journal
- Modify: `apps/api/src/config.ts`، `apps/api/src/devices.ts`، `apps/api/src/auth/sessions.ts`، `apps/api/src/routes/auth.ts`، `apps/api/src/routes/sync-import.ts`، `apps/api/test/helpers.ts`، `apps/api/test/config.test.ts`
- Create: `apps/api/src/master-keys.ts`، `apps/api/scripts/master-keys.ts`، `apps/api/test/key-rotation.test.ts`، `apps/api/test/master-keys.test.ts`
- Modify: `packages/data/src/api-client.ts`، `packages/data/src/session.ts`، `packages/data/test/auth.test.ts`
- Create: `apps/app/src/state/escrow.ts`، `apps/app/src/state/escrow.test.ts`
- Modify: `apps/app/src/db/key.ts`، `apps/app/src/db/key.web.ts`، `apps/app/src/db/key.native.ts`، `apps/app/src/state/AppProvider.tsx`

**Interfaces:**
- Consumes: `deriveDeviceSyncKey`، `deriveDeviceEscrowKey` (`@engaz/sync`)؛ `touchDevice` و`registerDevice` (`apps/api/src/devices.ts`)؛ `KeyVault.unlockWithEscrow`؛ `completeLogin` و`applyRefresh` (`@engaz/data`: كل واحد بيخزّن التوكن ومفاتيح نفس الرد في transaction واحدة).
- Produces (قرار D1، مراجعة الخطة I2: التغيير كان شغال بس طول ما المفتاح القديم موجود، ومحدش كان يعرف إمتى يتشال):
  - `ApiConfig.previousSyncFileKeysHex: string[]` من `SYNC_FILE_KEY_PREVIOUS_HEX`: مفاتيح مفصولة بفاصلة، الأحدث الأول؛ فاضي = `[]`؛ كل واحد 64 hex، من غير تكرار، ومفيش واحد زي `SYNC_FILE_KEY_HEX`. تغيير تاني للمفتاح مابيشيلش مفتاح التغيير الأولاني.
  - `masterKeyId(hex: string): string` في `apps/api/src/master-keys.ts`: أول 16 hex من SHA-256 على `engaz-master-key-id-v1:` + المفتاح بحروف صغيرة. ده اسم المفتاح عند المشغّل، مش المفتاح، و`infra/server/master-key.sh` (Task 14) بيحسب نفس الـ id بـ openssl (اختبارين بيثبّتوا نفس القيمة `19179fcec722c4db`).
  - عمودين جداد في `devices` (migration `0012`): `file_key_id` و`escrow_key_id`، وعمودين بنفس الأسامي في `refresh_sessions` (migration `0013`، fix round 1). الأعمدة دي بتسجّل اللي الجهاز **أثبت** إنه خزّنه، مش اللي رد اتبعت بيه (الرد ممكن يضيع في السكة)؛ القرار اتسجل كـ "D1 as built" في `.superpowers/sdd/m1c-decisions.md`:
    - `startSession(tx, cfg, profile, deviceId, now, escrow)` بيكتب على صف الجلسة الجديد id المفتاح الرئيسي اللي ورا المفاتيح اللي الرد ده بيسلّمها (`file_key_id` دايماً، و`escrow_key_id` لدخول بالباسورد بس)، ومابيلمسش صف الجهاز.
    - `refresh`، بعد كل فحوصات الرفض والـ reuse (وفي الـ retry كمان)، بيعمل `touchDevice(tx, deviceId, { fileKeyId, escrowKeyId })` بالـ ids بتاعة الجلسة اللي الجهاز قدّم توكنها: التطبيق بيخزّن التوكن ومفاتيح نفس الرد في transaction واحدة، فتقديم التوكن إثبات إنه خزّن المفاتيح. الجهاز بيطلع من مفتاح قديم في الـ refresh اللي بعد الرد اللي سلّمه المفتاح الجديد، مش في الرد نفسه. تسجيل الخروج مش إثبات.
    - `touchDevice(tx, deviceId, keys?: { fileKeyId: string | null; escrowKeyId: string | null })`: بيكتب `last_seen_at` دايماً، وكل id مش فاضي بس (id فاضي، زي `escrow_key_id` بتاع جلسة refresh أو جلسة من قبل M1c، بيسيب اللي على الجهاز زي ما هو). الدخول بيناديه من غير `keys`، مرة واحدة بعد `startSession`.
    - `registerDevice(tx, { companyId, userId, kind, keyId })`: الجهاز الجديد بيبدأ بالـ id التنين على مفتاح الدخول اللي سجّله (`masterKeyId(cfg.syncFileKeyHex)`)، لأنه عمره ما خد مفتاح أقدم؛ فأول دخول رده ضاع مابيسيبش صف من غير id، كان هيتعد لكل مفتاح ويمنع أي `drop`.
  - `EscrowKeys { dbKeyEscrowHex: string; dbKeyEscrowPreviousHex?: string[] }` في `apps/api/src/auth/sessions.ts`: ردود الدخول (200، و`403 device_revoked` من غير مسح، و`403 user_disabled`) فيها `dbKeyEscrowPreviousHex` (واحد لكل مفتاح قديم، بنفس الترتيب) بس طول ما القايمة مش فاضية.
  - رد `POST /api/auth/refresh` بقى فيه `syncFileKeyHex` (مفتاح ملف المزامنة الحالي بتاع الجهاز)، ومفيهوش أي مفتاح escrow أبداً (A5 زي ما هو).
  - الاستيراد بيفك الملف بالمفتاح الحالي، وبعدين بكل مفتاح قديم بالترتيب.
  - `devicesNeedingKey(db, keyId): Promise<DeviceOnKey[]>` وCLI `node dist/master-keys.mjs devices-on <key-id>` في `apps/api/scripts/master-keys.ts` (Task 14 بيضيفه للـ bundle، وبيشتغل في خدمة `migrate` بصاحب الداتابيز): الأجهزة اللي لسه ممكن تجيب ملف أو نسخة escrow مقفولة بالمفتاح ده (النشطة، واللي اتلغت من غير مسح لأن ملفاتها لسه بتتقبل وتتحجز، A6، واللي عملت تسجيل خروج من أقل من 30 يوم بمفتاح ملف على المفتاح ده، لأن التصدير اللي بيسبق الخروج ممكن يكون لسه ماوصلش للمحاسب، مراجعة ثانية N4)، وexit 1 لو فيه جهاز، والسطر `no device needs master key <id>` بالظبط لو مفيش (الـ `drop` بيطلبه، N3). بيشتغل في transaction بـ `SET LOCAL row_security = off` (fix round 1): بصاحب الداتابيز أو superuser مابيغيّرش حاجة، وأي دور تاني (عضو في `engaz_app` زي `engaz_api`) كان هيشوف صفر صفوف ويقرا "نضيف"، فـ Postgres بيرفض استعلامه (`42501`) بدل كده.
  - `endSessionsOnKey(db, keyId): Promise<DeviceOnKey[]>` وCLI `node dist/master-keys.mjs end-sessions <key-id>` (قرار D-R1، مراجعة ثانية N1): بيلغي جلسات الـ refresh (بنفس السبب الهادي `admin_disable` بتاع إيقاف المستخدم، `sessions.ts` سطر `refresh`: توكن ماتدوّرش بالسبب ده بيرد `invalid_refresh` من غير مسح ولا إنذار سرقة، و`token-manager.ts` بيحوّله لـ `signed_out` فالتطبيق بيوقّف المزامنة بس: `handleFailure` مابيمسحش غير `device_revoked` مع `wipe`) للأجهزة **النشطة من نوع web وdesktop** اللي نسخة الـ escrow بتاعتها لسه على المفتاح ده (أو من غير id متسجل). مابيلغيش الجهاز نفسه ومابيمسحش، ومابيلمسش موبايل (بيتنقل بالـ refresh). كل جهاز بيظهر له التنبيه الموجود مرة واحدة، ودخول واحد بالباسورد بيكمّل بنفس الجهاز والشغل المحلي، وبيغلّف نسخة الـ escrow بالمفتاح الحالي؛ و`escrow_key_id` على الجهاز بيتحدّث في أول refresh بعد الدخول ده (الجهاز بيقدّم توكن الدخول، fix round 1). أمر آمن يتعاد: بيجيب الأجهزة اللي لسه على المفتاح بس، وبيعدّي جهاز أحدث جلسة ليه جلسة دخول بالباسورد شغالة (مش ملغية ومش منتهية) على مفتاح رئيسي غير ده: دخل خلاص وبس لسه ماعملش refresh، فمابيشوفش التنبيه مرتين (أحدث جلسة بس، فجلسة دخول قديمة متسابة من مفتاح أقدم مابتمنعش الأمر بعد تغيير تاني). ونفس `row_security = off` اللي فوق. Task 14 بيلفّه في `master-key.sh end-sessions`.
  - `LoginResponse.dbKeyEscrowPreviousHex?: string[]` و`RefreshResponse.syncFileKeyHex?: string` في `@engaz/data`، و`applyRefresh` بيحفظ مفتاح الملف في `local_device`: التصدير بعد أول refresh بيتقفل بمفتاح المفتاح الرئيسي الحالي.
  - `EscrowKeys { current: string; previous: string[] }`، و`escrowKeysFrom(body)`، و`openEscrowCopy(keys, unlock)` في `apps/app/src/state/escrow.ts`.
  - `KeyVault.rewrapEscrow(key, { keyHex, deviceId }): void` (الويب بيكتب نسخة escrow؛ native مالوش حاجة؛ الديسكتوب من Task 13). بعد كل دخول بالباسورد نسخة الـ escrow بتفتح بمفتاح الدخول ده: بتتغلّف تاني لو كانت بتفتح بمفتاح قديم بس، على أي vault؛ ولو الجهاز مالوش نسخة بتتكتب بس لو مفيش PIN setup هيكتبها (`!pinUnlocksKey`: الديسكتوب؛ native مابتعملش حاجة)، فالمتصفح مابيكتبش نسخة قبل الـ PIN زي M1b، ودخول اتقفل قبل الـ PIN مابيسيبش profile فيه نسخة escrow لوحدها (`shouldWriteEscrowAfterLogin`، مراجعة ثانية N7). `AppProvider` بيعمل ده **قبل** `completeLogin` (fix round 1): السيرفر بيحرّك `escrow_key_id` بس لما الجهاز يقدّم توكن الدخول اللي `completeLogin` بيخزّنه، فتوكن متخزّن معناه إن النسخة اتغلّفت خلاص. ده آمن لأن كل مفتاح escrow السيرفر بيدّيه مشتق لـ `response.device.id`، فنسخة مابتفتحش غير بمفاتيح جهازها. ده اللي بيخلّي `escrow_key_id` على السيرفر صادق: الـ `setupPin` على المتصفح بيكتب نسخته بمفتاح نفس الدخول.
  - شيل مفتاح قديم خطوة متفحوصة بترفض طول ما فيه جهاز محتاجه (`master-key.sh drop` و`RUNBOOK.md`، Task 14). على staging (قرار C17، M1c-2 Task 9): `make-env.sh upgrade ... --rotate-master-key --rotate-jwt` بيحط مفتاح M0 في القايمة، وبعدها خطوة `master-key.sh drop` المتفحوصة بتشيله وبتعدّي على طول، لأن migration `0004` مسحت كل أجهزة M0؛ فخطوات الـ runbook بتتجرب مرة على staging.
  - جهاز web أو desktop نشط ما بيلاقيش في التطبيق طريق لدخول بالباسورد طول ما جلسته شغالة (الـ refresh بيمدّها، A3)، فمن غير `end-sessions` الـ `drop` كان هيرفض للأبد (مراجعة ثانية N1، قرار D-R1). فخطوة 3أ في الـ runbook بتشغّل `master-key.sh end-sessions`، والـ `drop` يفضل ممنوع لحد ما الفحص يبقى نضيف.
  - api: 274 → 293 (11 في الخطة الأولانية، و8 من fix round 1: 7 في `master-keys.test.ts` و1 في `key-rotation.test.ts`). data: 117 → 118. app: 89 → 93.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/api/test/key-rotation.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { devices, users } from '@engaz/db';
import { newId } from '@engaz/domain';
import { deriveDeviceEscrowKey, deriveDeviceSyncKey, encryptSyncFile } from '@engaz/sync';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, testConfig, type TestEnv } from './helpers';

/** D1 (review I2): two earlier rotations, newest first. */
const NEWER = '22'.repeat(32);
const OLDER = '44'.repeat(32);
let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv({ ...testConfig, previousSyncFileKeysHex: [NEWER, OLDER] });
});

afterAll(async () => {
  await env.stop();
});

async function emptyFileSealedWith(masterHex: string): Promise<{ file: string; importerToken: string }> {
  const company = await seedTestCompany(env.db, newId());
  const author = await loginAs(env.app, company, 'treasurer', 'mobile');
  const importer = await loginAs(env.app, company, 'accountant', 'desktop');
  const payload = { v: 2 as const, companyId: company.companyId, deviceId: author.deviceId, exportedAt: new Date().toISOString(), ops: [] };
  return { file: encryptSyncFile(payload, deriveDeviceSyncKey(masterHex, company.companyId, author.deviceId)), importerToken: importer.token };
}

describe('master key rotation (M1a re-review R-M6, D1)', () => {
  it('gives the escrow key of every previous master, newest first, beside the current one at a password login', async () => {
    const company = await seedTestCompany(env.db, newId());
    const response = await env.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifier: company.emails.treasurer, password: TEST_PASSWORD, device: { kind: 'web' } },
    });
    const body = response.json() as { device: { id: string }; dbKeyEscrowHex: string; dbKeyEscrowPreviousHex?: string[] };
    expect(body.dbKeyEscrowHex).toBe(deriveDeviceEscrowKey(testConfig.syncFileKeyHex, company.companyId, body.device.id));
    expect(body.dbKeyEscrowPreviousHex).toEqual([NEWER, OLDER].map((master) => deriveDeviceEscrowKey(master, company.companyId, body.device.id)));
  });

  it('imports a file a device sealed before both rotations', async () => {
    const { file, importerToken } = await emptyFileSealedWith(OLDER);
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${importerToken}` }, payload: { file } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 0 });
  });

  it('still refuses a file sealed with any other key', async () => {
    const { file, importerToken } = await emptyFileSealedWith('33'.repeat(32));
    const response = await env.app.inject({ method: 'POST', url: '/api/sync/import-file', headers: { authorization: `Bearer ${importerToken}` }, payload: { file } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: 'invalid_sync_file' });
  });

  it('gives the previous escrow keys in both refusals that carry an escrow key: a device revoked without wipe, a disabled user', async () => {
    const company = await seedTestCompany(env.db, newId());
    const revoked = await loginAs(env.app, company, 'accountant', 'web');
    const disabled = await loginAs(env.app, company, 'treasurer', 'web');
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, revoked.deviceId));
    await env.db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, company.users.treasurer));
    const loginAgain = (email: string, deviceId: string) =>
      env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: email, password: TEST_PASSWORD, device: { kind: 'web', deviceId } } });
    const escrowFor = (deviceId: string) => ({
      dbKeyEscrowHex: deriveDeviceEscrowKey(testConfig.syncFileKeyHex, company.companyId, deviceId),
      dbKeyEscrowPreviousHex: [NEWER, OLDER].map((master) => deriveDeviceEscrowKey(master, company.companyId, deviceId)),
    });
    const refusedRevoked = await loginAgain(company.emails.accountant, revoked.deviceId);
    expect([refusedRevoked.statusCode, refusedRevoked.json()]).toEqual([403, { error: 'device_revoked', wipe: false, ...escrowFor(revoked.deviceId) }]);
    const refusedDisabled = await loginAgain(company.emails.treasurer, disabled.deviceId);
    expect([refusedDisabled.statusCode, refusedDisabled.json()]).toEqual([403, { error: 'user_disabled', ...escrowFor(disabled.deviceId) }]);
  });

  it('hands out the current sync-file key at every refresh, and never an escrow key (D1, A5)', async () => {
    const keeper = await loginAs(env.app, await seedTestCompany(env.db, newId()), 'storekeeper');
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: keeper.refreshToken, deviceId: keeper.deviceId } });
    const body = refreshed.json() as Record<string, unknown>;
    expect(body.syncFileKeyHex).toBe(deriveDeviceSyncKey(testConfig.syncFileKeyHex, keeper.companyId, keeper.deviceId));
    expect(Object.keys(body).filter((key) => key.startsWith('dbKeyEscrow'))).toEqual([]);
  });
});
```

`apps/api/test/master-keys.test.ts`:
```ts
import { and, eq, inArray, sql } from 'drizzle-orm';
import { auditLog, createDb, devices, refreshSessions } from '@engaz/db';
import { newId, type DeviceKind } from '@engaz/domain';
import { deriveDeviceSyncKey } from '@engaz/sync';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { devicesNeedingKey, endSessionsOnKey } from '../scripts/master-keys';
import { buildApp } from '../src/app';
import { masterKeyId } from '../src/master-keys';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, testConfig, type TestEnv, type TestSession } from './helpers';

/** Before the rotation the master is testConfig's; after it NEW is the master and OLD the previous one. */
const OLD = testConfig.syncFileKeyHex;
const NEW = '55'.repeat(32);
/** A dummy password for a login role in engaz_app, as the API's engaz_api is on a server. */
const MEMBER_PASSWORD = 'master-keys-member-test-password-0123';
let env: TestEnv;
let rotated: FastifyInstance;

beforeAll(async () => {
  env = await startTestEnv();
  // The same database once SYNC_FILE_KEY_HEX changed (D1): what the API answers after the rotation.
  rotated = buildApp({ db: env.db, cfg: { ...testConfig, syncFileKeyHex: NEW, previousSyncFileKeysHex: [OLD] } });
  await rotated.ready();
});

afterAll(async () => {
  await rotated.close();
  await env.stop();
});

async function keyIdsOf(deviceId: string): Promise<{ file: string | null; escrow: string | null } | undefined> {
  const [row] = await env.db.select({ file: devices.fileKeyId, escrow: devices.escrowKeyId }).from(devices).where(eq(devices.id, deviceId));
  return row;
}

const refreshOn = (app: FastifyInstance, session: TestSession) =>
  app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: session.refreshToken, deviceId: session.deviceId } });

/** The device holding the token an answer carried. Presenting it is what proves the answer arrived (fix round 1). */
const holding = (session: TestSession, answer: { json(): unknown }): TestSession => ({
  ...session,
  refreshToken: (answer.json() as { refreshToken: string }).refreshToken,
});

const passwordLogin = (app: FastifyInstance, email: string, kind: DeviceKind, deviceId?: string) =>
  app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { identifier: email, password: TEST_PASSWORD, device: { kind, ...(deviceId === undefined ? {} : { deviceId }) } },
  });

/** What devicesNeedingKey lists for the old key in one company, as "<code> <state>", sorted. */
async function listedOnOld(companyId: string): Promise<string[]> {
  return (await devicesNeedingKey(env.db, masterKeyId(OLD)))
    .filter((row) => row.companyId === companyId)
    .map((row) => `${row.code} ${row.state}`)
    .sort();
}

describe('which devices still need an old master key (D1, review I2)', () => {
  it('names a key by the id master-key.sh computes, whatever its letter case', () => {
    expect(masterKeyId('ab'.repeat(32))).toBe('19179fcec722c4db');
    expect(masterKeyId('AB'.repeat(32))).toBe('19179fcec722c4db');
  });

  it('records the keys of an answer once the device presents its token: a new device starts on its login master, a refresh file key counts from the next refresh (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // A device its first login registers starts on that login's master: it never held an older key.
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    const refreshed = await refreshOn(rotated, web);
    expect((refreshed.json() as { syncFileKeyHex: string }).syncFileKeyHex).toBe(deriveDeviceSyncKey(NEW, company.companyId, web.deviceId));
    // That answer may be lost on its way: the row records its file key only when the device presents its token.
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    expect((await refreshOn(rotated, holding(web, refreshed))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(OLD) });
  });

  it('lists every device that can still bring a file or an escrow copy of the old key, until each one moved on', async () => {
    const company = await seedTestCompany(env.db, newId());
    const owner = await loginAs(env.app, company, 'owner', 'web');
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const away = await loginAs(env.app, company, 'treasurer');
    const moved = await loginAs(env.app, company, 'storekeeper');
    const kept = await loginAs(env.app, company, 'engineer');
    const wiped = await loginAs(env.app, company, 'auditor');
    for (const [device, wipe] of [
      [kept, false],
      [wiped, true],
    ] as const) {
      const revoked = await env.app.inject({ method: 'POST', url: `/api/admin/devices/${device.deviceId}/revoke`, headers: { authorization: `Bearer ${owner.token}` }, payload: { wipe } });
      expect(revoked.statusCode).toBe(200);
    }
    // After the rotation the accountant's web device and the storekeeper's phone refresh, and each presents that
    // answer's token at its next refresh (fix round 1: only then does its row take the new file key); the treasurer's
    // phone is away.
    for (const session of [web, moved]) {
      const refreshed = await refreshOn(rotated, session);
      expect(refreshed.statusCode).toBe(200);
      expect((await refreshOn(rotated, holding(session, refreshed))).statusCode).toBe(200);
    }
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => row.code)
        .sort();
    // The web devices' escrow copies, the phone that never refreshed, and the device revoked without wipe (its files
    // are still taken, A6). Not the phone that refreshed (it keeps no escrow copy), not the device revoked with wipe.
    expect(await listed()).toEqual([owner.code, web.code, away.code, kept.code].sort());
    // A password login moves a web device's escrow copy too (the app wraps it again before it stores the token, Step 5),
    // from the refresh that presents that login's token.
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await listed()).toEqual([owner.code, away.code, kept.code].sort());
  });

  it('keeps listing a web device after a password login on the new master until it presents that login token, and a first login that never finished blocks no drop (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    // The answer may never have arrived (the client gave up after 15 s while the argon2 gate queued, or the tab closed
    // before the copy was wrapped again): the device may still hold its escrow copy under the old key.
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
    // It presents that login's token: it stored the answer, and the app wrapped the copy again before that.
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
    // A first login on the new master whose answer never arrived leaves its device row on that master, never one with
    // no key recorded, which would count for every key.
    const abandoned = await passwordLogin(rotated, company.emails.treasurer, 'web');
    expect(abandoned.statusCode).toBe(200);
    expect(await keyIdsOf((abandoned.json() as { device: { id: string } }).device.id)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
  });

  it('keeps listing a phone whose refresh answer on the new master it never used, across a retry, until it presents a token from the new master (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const phone = await loginAs(env.app, company, 'storekeeper');
    // The first refresh after the rotation: its answer is lost, so the phone may still seal its exports with the old key.
    expect((await refreshOn(rotated, phone)).statusCode).toBe(200);
    expect(await listedOnOld(company.companyId)).toEqual([`${phone.code} active`]);
    // It sends the token it holds again within the grace window (review I4): that token's answer arrived, the lost one not.
    const retried = await refreshOn(rotated, phone);
    expect(retried.statusCode).toBe(200);
    expect(await listedOnOld(company.companyId)).toEqual([`${phone.code} active`]);
    // Its next refresh presents the retried answer's token: the phone stored that answer and its file key.
    expect((await refreshOn(rotated, holding(phone, retried))).statusCode).toBe(200);
    expect(await keyIdsOf(phone.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(OLD) });
    expect(await listedOnOld(company.companyId)).toEqual([]);
  });

  it('keeps a device that signed out online on the list for 30 days when its last file key is the old one (review N4)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const early = await loginAs(env.app, company, 'storekeeper');
    const late = await loginAs(env.app, company, 'treasurer');
    const logout = (session: { refreshToken: string; deviceId: string }) =>
      rotated.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: session.refreshToken, deviceId: session.deviceId } });
    // After the rotation, before its next refresh: the export that comes before the sign-out is sealed with the old key.
    expect((await logout(early)).statusCode).toBe(204);
    // This one refreshed first and presented that answer's token at its next refresh (it holds the new file key, fix
    // round 1), and only then signed out.
    const refreshed = await refreshOn(rotated, late);
    const proven = await refreshOn(rotated, holding(late, refreshed));
    expect((await logout(holding(late, proven))).statusCode).toBe(204);
    const listed = async (): Promise<string[]> =>
      (await devicesNeedingKey(env.db, masterKeyId(OLD)))
        .filter((row) => row.companyId === company.companyId)
        .map((row) => `${row.code} ${row.state}`);
    expect(await listed()).toEqual([`${early.code} signed_out`]);
    // 31 days after the sign-out nobody is waiting for that file any more.
    await env.db.update(devices).set({ revokedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(devices.id, early.deviceId));
    expect(await listed()).toEqual([]);
  });

  it('counts a phone with no key recorded (a row from before M1c) for every key, active or signed out within 30 days', async () => {
    const company = await seedTestCompany(env.db, newId());
    const active = await loginAs(env.app, company, 'storekeeper');
    const gone = await loginAs(env.app, company, 'treasurer');
    expect((await rotated.inject({ method: 'POST', url: '/api/auth/logout', payload: { refreshToken: gone.refreshToken, deviceId: gone.deviceId } })).statusCode).toBe(204);
    // Nobody knows which master their sync files are sealed with.
    await env.db
      .update(devices)
      .set({ fileKeyId: null, escrowKeyId: null })
      .where(inArray(devices.id, [active.deviceId, gone.deviceId]));
    expect(await listedOnOld(company.companyId)).toEqual([`${active.code} active`, `${gone.code} signed_out`].sort());
  });

  it('counts a web device whose escrow copy has no key recorded (a row from before M1c) for every key, though its file key is on the new master', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // It moved onto the new file key by refresh; its escrow copy is still wrapped as M1b wrapped it.
    await env.db.update(devices).set({ fileKeyId: masterKeyId(NEW), escrowKeyId: null }).where(eq(devices.id, web.deviceId));
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
  });
});

describe('moving web and desktop devices off an old master key (D-R1, review N1)', () => {
  const sessionsOf = (deviceId: string) =>
    env.db.select({ revokedAt: refreshSessions.revokedAt, reason: refreshSessions.revokedReason }).from(refreshSessions).where(eq(refreshSessions.deviceId, deviceId));

  it('ends the refresh sessions of the listed web and desktop devices only, with the reason a user disable uses, and never the device', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const desktop = await loginAs(env.app, company, 'treasurer', 'desktop');
    const phone = await loginAs(env.app, company, 'storekeeper');
    const moved = await loginAs(env.app, company, 'engineer', 'web');
    const gone = await loginAs(env.app, company, 'auditor', 'web');
    // The engineer's web device already did its password login after the rotation and presented that login's token at
    // its next refresh (fix round 1); the auditor's was revoked by the owner.
    const again = await passwordLogin(rotated, company.emails.engineer, 'web', moved.deviceId);
    expect(again.statusCode).toBe(200);
    expect((await refreshOn(rotated, holding(moved, again))).statusCode).toBe(200);
    await env.db.update(devices).set({ revokedAt: new Date(), revokedReason: 'admin' }).where(eq(devices.id, gone.deviceId));
    const ended = (await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`).sort()).toEqual([`${web.code} web`, `${desktop.code} desktop`].sort());
    for (const device of [web, desktop]) {
      const rows = await sessionsOf(device.deviceId);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.revokedAt !== null && row.reason === 'admin_disable')).toBe(true);
    }
    // The phone (it moves by refresh), the device already on the new key and the device revoked earlier keep their
    // sessions (the engineer's three: its first login, the login after the rotation and the refresh after it).
    expect((await sessionsOf(phone.deviceId)).every((row) => row.revokedAt === null)).toBe(true);
    expect((await sessionsOf(moved.deviceId)).filter((row) => row.revokedAt === null)).toHaveLength(3);
    expect((await sessionsOf(gone.deviceId)).every((row) => row.revokedAt === null)).toBe(true);
    // No device is revoked or wiped by it.
    const rows = await env.db.select({ id: devices.id, revokedAt: devices.revokedAt }).from(devices).where(eq(devices.companyId, company.companyId));
    expect(rows.filter((row) => row.revokedAt !== null).map((row) => row.id)).toEqual([gone.deviceId]);
  });

  it('gives a refresh the quiet refusal, and one password login resumes the same device and moves its escrow key id', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(OLD), escrow: masterKeyId(OLD) });
    await endSessionsOnKey(env.db, masterKeyId(OLD));
    // The same answer as after a disable and an enable (sessions.ts, review R1): no wipe, no theft alarm, no sweep.
    const refused = await refreshOn(rotated, web);
    expect([refused.statusCode, refused.json()]).toEqual([401, { error: 'invalid_refresh' }]);
    expect(await env.db.select().from(auditLog).where(and(eq(auditLog.companyId, company.companyId), eq(auditLog.action, 'auth.refresh_reuse')))).toHaveLength(0);
    // One password login, naming the same device: the device goes on as itself.
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect(login.statusCode).toBe(200);
    const body = login.json() as { device: { id: string }; refreshToken: string };
    expect(body.device.id).toBe(web.deviceId);
    // Fix round 1: run again before the device's next refresh, end-sessions leaves it alone. It logged in on the new
    // master and only has not refreshed yet, so it sees the banner once, not twice.
    expect((await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId)).toEqual([]);
    // The refresh that presents this login's token records the new keys, and the device leaves the check.
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    expect((await devicesNeedingKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId)).toEqual([]);
  });

  it('ends the sessions of a desktop device whose escrow copy has no key recorded (a row from before M1c)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const desktop = await loginAs(env.app, company, 'treasurer', 'desktop');
    // It moved onto the new file key by refresh, but nobody knows which master wraps its escrow copy.
    await env.db.update(devices).set({ fileKeyId: masterKeyId(NEW), escrowKeyId: null }).where(eq(devices.id, desktop.deviceId));
    const ended = (await endSessionsOnKey(env.db, masterKeyId(OLD))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`)).toEqual([`${desktop.code} desktop`]);
    expect((await sessionsOf(desktop.deviceId)).every((row) => row.revokedAt !== null && row.reason === 'admin_disable')).toBe(true);
  });

  it('after a second rotation ends a device that moved onto the middle key, though an older login session of it is still live: only its newest session counts (fix round 1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    // Logged in on OLD and never refreshed with that token (its PIN locked out, say), then logged in on NEW and presented
    // that login's token: its rows are on NEW.
    const web = await loginAs(env.app, company, 'accountant', 'web');
    const login = await passwordLogin(rotated, company.emails.accountant, 'web', web.deviceId);
    expect((await refreshOn(rotated, holding(web, login))).statusCode).toBe(200);
    expect(await keyIdsOf(web.deviceId)).toEqual({ file: masterKeyId(NEW), escrow: masterKeyId(NEW) });
    // A later rotation makes NEW a previous key too. The first login's session is still live and was started on another
    // master, but the device moved past it: end-sessions on NEW ends this device.
    const ended = (await endSessionsOnKey(env.db, masterKeyId(NEW))).filter((row) => row.companyId === company.companyId);
    expect(ended.map((row) => `${row.code} ${row.kind}`)).toEqual([`${web.code} web`]);
  });
});

describe('the old-key check under row security (fix round 1)', () => {
  it('refuses to run as an engaz_app member instead of reading "no device needs master key"', async () => {
    const company = await seedTestCompany(env.db, newId());
    const web = await loginAs(env.app, company, 'accountant', 'web');
    // A login role in engaz_app, as the API's engaz_api is on a server: row security shows it no company's rows.
    await env.db.execute(sql.raw(`CREATE ROLE master_keys_member LOGIN PASSWORD '${MEMBER_PASSWORD}' IN ROLE engaz_app`));
    const url = new URL(env.container.getConnectionUri());
    url.username = 'master_keys_member';
    url.password = MEMBER_PASSWORD;
    const member = createDb(url.toString());
    try {
      for (const check of [devicesNeedingKey, endSessionsOnKey]) {
        await expect(check(member.db, masterKeyId(OLD))).rejects.toMatchObject({
          cause: { code: '42501', message: expect.stringMatching(/would be affected by row-level security policy/) },
        });
      }
    } finally {
      await member.pool.end();
    }
    // Nothing ran: the device is still listed, and its session still works.
    expect(await listedOnOld(company.companyId)).toEqual([`${web.code} active`]);
    expect((await refreshOn(env.app, web)).statusCode).toBe(200);
  });
});
```

في آخر `apps/api/test/config.test.ts` (جوه `describe('loadConfig', ...)`) ضيف:
```ts
  it('takes the previous master keys as a list, newest first, each different from the current one and from each other (R-M6, D1)', () => {
    expect(loadConfig(base).previousSyncFileKeysHex).toEqual([]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: '' }).previousSyncFileKeysHex).toEqual([]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'cd'.repeat(32) }).previousSyncFileKeysHex).toEqual(['cd'.repeat(32)]);
    expect(loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: `${'cd'.repeat(32)}, ${'ef'.repeat(32)}` }).previousSyncFileKeysHex).toEqual(['cd'.repeat(32), 'ef'.repeat(32)]);
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'ab'.repeat(32) })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: `${'cd'.repeat(32)},${'CD'.repeat(32)}` })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'xyz' })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
  });
```

في `apps/api/test/helpers.ts` بدّل:
```ts
  corsOrigins: ['http://localhost:8081'],
```
بـ:
```ts
  corsOrigins: ['http://localhost:8081'],
  previousSyncFileKeysHex: [],
```

في `packages/data/test/auth.test.ts` بدّل:
```ts
import { completeLogin, getLocalPrincipal, getSession, normalizeApiUrl } from '../src/session';
```
بـ:
```ts
import { applyRefresh, completeLogin, getLocalPrincipal, getSession, normalizeApiUrl } from '../src/session';
```
وضيف في آخر الملف:
```ts

describe('applyRefresh (D1, review I2)', () => {
  it('stores the sync-file key a refresh brings, so exports seal with the current master after a rotation', async () => {
    db = await openTestDb();
    await completeLogin(db, 'http://api.test', login);
    const tokens = { accessToken: 'access-2', accessExpiresAt: login.accessExpiresAt, refreshToken: 'refresh-2', refreshExpiresAt: login.refreshExpiresAt };
    await applyRefresh(db, { ...tokens, user: login.user, syncFileKeyHex: '55'.repeat(32) });
    expect((await getLocalDevice(db))?.syncFileKeyHex).toBe('55'.repeat(32));
    // A server from before M1c sends no key: the stored one stays, and the refresh token still rotates.
    await applyRefresh(db, { ...tokens, refreshToken: 'refresh-3', user: login.user });
    expect([(await getLocalDevice(db))?.syncFileKeyHex, (await getSession(db))?.refreshToken]).toEqual(['55'.repeat(32), 'refresh-3']);
  });
});
```

`apps/app/src/state/escrow.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { escrowKeysFrom, openEscrowCopy, shouldWriteEscrowAfterLogin } from './escrow';

describe('escrow keys after a master key rotation (R-M6, D1)', () => {
  it('reads the keys of a login refusal body, and nothing from a body without one', () => {
    expect(escrowKeysFrom({ error: 'user_disabled', dbKeyEscrowHex: 'aa' })).toEqual({ current: 'aa', previous: [] });
    expect(escrowKeysFrom({ error: 'user_disabled', dbKeyEscrowHex: 'aa', dbKeyEscrowPreviousHex: ['bb', 'cc'] })).toEqual({ current: 'aa', previous: ['bb', 'cc'] });
    expect(escrowKeysFrom({ error: 'device_revoked', wipe: true })).toBeNull();
  });

  it('opens with the current key first, then each previous one in order, and says whether an older one did', () => {
    const copyFor = (keyHex: string) => (hex: string) => (hex === keyHex ? 'db-key' : null);
    const keys = { current: 'aa', previous: ['bb', 'cc'] };
    expect(openEscrowCopy(keys, copyFor('aa'))).toEqual({ key: 'db-key', previous: false });
    expect(openEscrowCopy(keys, copyFor('cc'))).toEqual({ key: 'db-key', previous: true });
  });

  it('gives nothing when no key opens the copy', () => {
    expect(openEscrowCopy({ current: 'aa', previous: [] }, () => null)).toBeNull();
    expect(openEscrowCopy({ current: 'aa', previous: ['bb'] }, () => null)).toBeNull();
  });

  it('after a password login writes a missing copy only where no PIN setup will write it, and wraps an old one again on every vault (review N7)', () => {
    // The browser, first login: the PIN setup writes the copy with this login's key. Writing it now would leave an escrow-only profile when the tab closes before the PIN, which M1b never did.
    expect(shouldWriteEscrowAfterLogin({ exists: false, opensWithCurrent: false }, true)).toBe(false);
    // The desktop (no PIN copy of the key) writes its copy here; native has no copy and its vault does nothing.
    expect(shouldWriteEscrowAfterLogin({ exists: false, opensWithCurrent: false }, false)).toBe(true);
    // A copy that opened only with an older master's key is wrapped again, with or without a PIN copy; one that opens already stays.
    expect([true, false].map((pinUnlocksKey) => shouldWriteEscrowAfterLogin({ exists: true, opensWithCurrent: false }, pinUnlocksKey))).toEqual([true, true]);
    expect([true, false].map((pinUnlocksKey) => shouldWriteEscrowAfterLogin({ exists: true, opensWithCurrent: true }, pinUnlocksKey))).toEqual([false, false]);
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run:
```bash
pnpm --filter @engaz/api exec vitest run test/key-rotation.test.ts test/master-keys.test.ts test/config.test.ts
pnpm --filter @engaz/data exec vitest run test/auth.test.ts
pnpm --filter @engaz/app exec vitest run src/state/escrow.test.ts
```
Expected: FAIL: في الـ API `Cannot find module '../scripts/master-keys'` و`'../src/master-keys'` (وبعد ما يتعملوا فاضيين: `endSessionsOnKey is not a function`)، و`previousSyncFileKeysHex` مش في `ApiConfig`، وبعد ما الـ modules تتعمل فاضية: الدخول مافيهوش `dbKeyEscrowPreviousHex`، والـ refresh مافيهوش `syncFileKeyHex`، والملف القديم بيرجّع 400؛ في `@engaz/data` الاختبار الجديد بيطلّع `expected '3333…' to be '5555…'`؛ وفي التطبيق `Cannot find module './escrow'`.

- [ ] **Step 3: اكتب كود السيرفر**

في `packages/db/src/schema.ts` (جدول `devices`) بدّل:
```ts
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
```
بـ:
```ts
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    /**
     * D1 (review I2, Task 6 fix round 1): masterKeyId of the master behind the sync-file key this device PROVED it stored:
     * the master of the login that registered it, then refresh_sessions.file_key_id of each token it presents at a
     * refresh. Never what an answer only handed out: that answer may be lost. Null before M1c.
     */
    fileKeyId: text('file_key_id'),
    /** D1: the same for the escrow key, which only a password login hands out (refresh_sessions.escrow_key_id). Null before M1c. */
    escrowKeyId: text('escrow_key_id'),
```

Run: `pnpm --filter @engaz/db db:generate --name device_key_ids`
Expected: `packages/db/migrations/0012_device_key_ids.sql` فيه بالظبط:
```sql
ALTER TABLE "devices" ADD COLUMN "file_key_id" text;--> statement-breakpoint
ALTER TABLE "devices" ADD COLUMN "escrow_key_id" text;
```
ومعاه `meta/0012_snapshot.json` وسطر في `meta/_journal.json`. (`devices` مش في الـ publication، فالعمودين مابيوصلوش لأي جهاز.)

وفي جدول `refreshSessions` (fix round 1) بدّل:
```ts
    revokedReason: text('revoked_reason').$type<RefreshRevokeReason>(),
```
بـ:
```ts
    revokedReason: text('revoked_reason').$type<RefreshRevokeReason>(),
    /**
     * D1 (Task 6 fix round 1): masterKeyId of the master behind the sync-file key the answer carrying this token handed
     * out. devices.file_key_id takes it when the device presents the token. Null for rows from before M1c.
     */
    fileKeyId: text('file_key_id'),
    /** D1: the same for the escrow keys; set only on a session a password login started (a refresh hands out none). */
    escrowKeyId: text('escrow_key_id'),
```

Run: `pnpm --filter @engaz/db db:generate --name session_key_ids`
Expected: `packages/db/migrations/0013_session_key_ids.sql` فيه بالظبط:
```sql
ALTER TABLE "refresh_sessions" ADD COLUMN "file_key_id" text;--> statement-breakpoint
ALTER TABLE "refresh_sessions" ADD COLUMN "escrow_key_id" text;
```
ومعاه `meta/0013_snapshot.json` وسطر في `meta/_journal.json`. (`refresh_sessions` مش في الـ publication برضه.)

`apps/api/src/master-keys.ts`:
```ts
import { createHash } from 'node:crypto';

/**
 * D1 (review I2): a short, stable name of a master key (SYNC_FILE_KEY_HEX or one of SYNC_FILE_KEY_PREVIOUS_HEX), never
 * the key: the first 16 hex characters of SHA-256 over "engaz-master-key-id-v1:" and the key in lowercase. The device
 * rows record it, and infra/server/master-key.sh computes the same id from the env file, so an operator names a key by it.
 */
export function masterKeyId(masterKeyHex: string): string {
  return createHash('sha256').update(`engaz-master-key-id-v1:${masterKeyHex.toLowerCase()}`).digest('hex').slice(0, 16);
}
```

في `apps/api/src/config.ts` بدّل:
```ts
  /** Master key (32 bytes hex). Each device's sync-file key is derived from it (packages/sync deriveDeviceSyncKey). */
  syncFileKeyHex: string;
```
بـ:
```ts
  /** Master key (32 bytes hex). Each device's sync-file key is derived from it (packages/sync deriveDeviceSyncKey). */
  syncFileKeyHex: string;
  /**
   * R-M6 + D1 (review I2): the masters before the rotations, newest first, kept while a device may still bring a sync
   * file or an escrow copy sealed with one of them (infra/server/master-key.sh drop decides when one may go); else empty.
   */
  previousSyncFileKeysHex: string[];
```
وبدّل:
```ts
  const syncFileKeyHex = required('SYNC_FILE_KEY_HEX');
  if (!/^[0-9a-f]{64}$/i.test(syncFileKeyHex)) throw new Error('SYNC_FILE_KEY_HEX must be 64 hex characters');
```
بـ:
```ts
  const syncFileKeyHex = required('SYNC_FILE_KEY_HEX');
  if (!/^[0-9a-f]{64}$/i.test(syncFileKeyHex)) throw new Error('SYNC_FILE_KEY_HEX must be 64 hex characters');
  const previousRaw = env.SYNC_FILE_KEY_PREVIOUS_HEX?.trim() ?? '';
  const previousSyncFileKeysHex = previousRaw === '' ? [] : previousRaw.split(',').map((entry) => entry.trim());
  const seen = new Set([syncFileKeyHex.toLowerCase()]);
  for (const previous of previousSyncFileKeysHex) {
    if (!/^[0-9a-f]{64}$/i.test(previous)) throw new Error('SYNC_FILE_KEY_PREVIOUS_HEX must list 64-hex keys, newest first, separated by commas (or be empty)');
    if (seen.has(previous.toLowerCase())) throw new Error('SYNC_FILE_KEY_PREVIOUS_HEX must not repeat a key or hold SYNC_FILE_KEY_HEX');
    seen.add(previous.toLowerCase());
  }
```
وبدّل:
```ts
    syncFileKeyHex,
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
```
بـ:
```ts
    syncFileKeyHex,
    previousSyncFileKeysHex,
    ingestLockTimeoutMs: positiveInt('INGEST_LOCK_TIMEOUT_MS', 5000),
```

في `apps/api/src/devices.ts` بدّل:
```ts
/** New devices join without approval (decision 16) and get the next code of their kind; codes are never reused. */
export async function registerDevice(tx: Tx, input: { companyId: string; userId: string; kind: DeviceKind }): Promise<DeviceRecord> {
```
بـ:
```ts
/**
 * New devices join without approval (decision 16) and get the next code of their kind; codes are never reused.
 * keyId (D1, Task 6 fix round 1): masterKeyId of the master the registering login hands out. A device registered under
 * it never held an older key, so both key ids start on it: a first login whose answer never arrived leaves no row with
 * no key recorded, which would count for every key and block every drop.
 */
export async function registerDevice(tx: Tx, input: { companyId: string; userId: string; kind: DeviceKind; keyId: string }): Promise<DeviceRecord> {
```
وبدّل:
```ts
  await tx.insert(devices).values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code });
```
بـ:
```ts
  await tx
    .insert(devices)
    .values({ id, companyId: input.companyId, userId: input.userId, kind: input.kind, code, fileKeyId: input.keyId, escrowKeyId: input.keyId });
```
وبدّل:
```ts
export async function touchDevice(tx: Tx, deviceId: string): Promise<void> {
  await tx.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, deviceId));
}
```
بـ:
```ts
/**
 * keys (D1, review I2, Task 6 fix round 1): the key ids a device PROVED it stored, never the ones an answer only handed
 * out. refresh passes those of the session whose token the device presented: the answer that carried that token
 * arrived, and the app stores the token and that answer's keys in one transaction (completeLogin, applyRefresh). A null
 * id (a refresh hands out no escrow key; a session from before M1c records none) leaves the device's id as it is. The
 * old-key check (scripts/master-keys.ts) reads them.
 */
export async function touchDevice(tx: Tx, deviceId: string, keys?: { fileKeyId: string | null; escrowKeyId: string | null }): Promise<void> {
  const fileKeyId = keys?.fileKeyId ?? null;
  const escrowKeyId = keys?.escrowKeyId ?? null;
  await tx
    .update(devices)
    .set({ lastSeenAt: new Date(), ...(fileKeyId === null ? {} : { fileKeyId }), ...(escrowKeyId === null ? {} : { escrowKeyId }) })
    .where(eq(devices.id, deviceId));
}
```

في `apps/api/src/auth/sessions.ts` بدّل:
```ts
import { loadDevice, registerDevice, touchDevice, type DeviceRecord } from '../devices';
```
بـ:
```ts
import { loadDevice, registerDevice, touchDevice, type DeviceRecord } from '../devices';
import { masterKeyId } from '../master-keys';
```
وبدّل:
```ts
export interface LoginResult extends SessionTokens {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
  /** A5 + C2: unwraps the escrow copy of a web device's database key. Only a password login hands it out. */
  dbKeyEscrowHex: string;
}
```
بـ:
```ts
/** A5 + C2: what unwraps the escrow copy of a device's database key (web; the desktop from M1c). Only a password login hands it out. */
export interface EscrowKeys {
  dbKeyEscrowHex: string;
  /** R-M6 + D1: one per SYNC_FILE_KEY_PREVIOUS_HEX entry, newest first, for a copy wrapped before a rotation; absent when that list is empty. */
  dbKeyEscrowPreviousHex?: string[];
}

export interface LoginResult extends SessionTokens, EscrowKeys {
  user: PublicUser;
  device: { id: string; code: string };
  syncFileKeyHex: string;
}
```
وبدّل:
```ts
  // dbKeyEscrowHex only without wipe: the password is proven, so the user can still open and export the local work (C2, C3).
  | { kind: 'device_revoked'; wipe: boolean; dbKeyEscrowHex?: string }
  // R-M4: the account is disabled; the escrow key lets the user open and export the local work of their own device.
  | { kind: 'user_disabled'; dbKeyEscrowHex: string }
```
بـ:
```ts
  // The escrow keys only without wipe: the password is proven, so the user can still open and export the local work (C2, C3).
  | { kind: 'device_revoked'; wipe: boolean; escrow?: EscrowKeys }
  // R-M4: the account is disabled; the escrow keys let the user open and export the local work of their own device.
  | { kind: 'user_disabled'; escrow: EscrowKeys }
```
وبدّل:
```ts
  | { kind: 'ok'; result: SessionTokens & { user: PublicUser } }
```
بـ:
```ts
  // D1 (review I2): the current sync-file key at every refresh, so the device seals its exports with the current master
  // soon after a rotation. Never an escrow key: that one stays behind a password login (A5).
  | { kind: 'ok'; result: SessionTokens & { user: PublicUser; syncFileKeyHex: string } }
```
وبدّل:
```ts
async function startSession(tx: Tx, cfg: ApiConfig, profile: UserProfile, deviceId: string, now: Date): Promise<{ sessionId: string; tokens: SessionTokens }> {
```
بـ:
```ts
/**
 * escrow: true when the answer hands out the escrow keys too (a password login), false for a refresh (the sync-file key
 * only). D1 (review I2, Task 6 fix round 1): the NEW session row records the master behind them. The device row takes
 * them only when the device presents this session's token (refresh), so an answer lost on its way never moves it.
 */
async function startSession(
  tx: Tx,
  cfg: ApiConfig,
  profile: UserProfile,
  deviceId: string,
  now: Date,
  escrow: boolean,
): Promise<{ sessionId: string; tokens: SessionTokens }> {
```
وبدّل:
```ts
  const refreshExpiresAt = new Date(now.getTime() + cfg.refreshTokenTtlDays * 86_400_000);
```
بـ:
```ts
  const refreshExpiresAt = new Date(now.getTime() + cfg.refreshTokenTtlDays * 86_400_000);
  const keyId = masterKeyId(cfg.syncFileKeyHex);
```
وبدّل:
```ts
    expiresAt: refreshExpiresAt,
  });
```
بـ:
```ts
    expiresAt: refreshExpiresAt,
    fileKeyId: keyId,
    escrowKeyId: escrow ? keyId : null,
  });
```
وبدّل (الجهاز مابياخدش المفاتيح في الرد؛ الدخول والـ refresh بينادوا `touchDevice` تحت):
```ts
  await touchDevice(tx, deviceId);
  return {
```
بـ:
```ts
  return {
```
وبعد الدالة `retryAfterSeconds` ضيف:
```ts

function escrowKeys(cfg: ApiConfig, companyId: string, deviceId: string): EscrowKeys {
  const dbKeyEscrowHex = deriveDeviceEscrowKey(cfg.syncFileKeyHex, companyId, deviceId);
  if (cfg.previousSyncFileKeysHex.length === 0) return { dbKeyEscrowHex };
  return { dbKeyEscrowHex, dbKeyEscrowPreviousHex: cfg.previousSyncFileKeysHex.map((previous) => deriveDeviceEscrowKey(previous, companyId, deviceId)) };
}
```
وبدّل:
```ts
      return { kind: 'user_disabled', dbKeyEscrowHex: deriveDeviceEscrowKey(cfg.syncFileKeyHex, profile.companyId, own.id) };
```
بـ:
```ts
      return { kind: 'user_disabled', escrow: escrowKeys(cfg, profile.companyId, own.id) };
```
وبدّل:
```ts
          : { kind: 'device_revoked', wipe: false, dbKeyEscrowHex: deriveDeviceEscrowKey(cfg.syncFileKeyHex, profile.companyId, existing.id) };
```
بـ:
```ts
          : { kind: 'device_revoked', wipe: false, escrow: escrowKeys(cfg, profile.companyId, existing.id) };
```
وبدّل:
```ts
      device = await registerDevice(tx, { companyId: profile.companyId, userId: profile.id, kind: input.kind });
    }
    const { tokens } = await startSession(tx, cfg, profile, device.id, now);
```
بـ:
```ts
      device = await registerDevice(tx, { companyId: profile.companyId, userId: profile.id, kind: input.kind, keyId: masterKeyId(cfg.syncFileKeyHex) });
    }
    const { tokens } = await startSession(tx, cfg, profile, device.id, now, true);
    await touchDevice(tx, device.id);
```
وبدّل:
```ts
        syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, device.id),
        dbKeyEscrowHex: deriveDeviceEscrowKey(cfg.syncFileKeyHex, profile.companyId, device.id),
```
بـ:
```ts
        syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, device.id),
        ...escrowKeys(cfg, profile.companyId, device.id),
```
وبدّل:
```ts
    const { sessionId, tokens } = await startSession(tx, cfg, profile, session.deviceId, now);
```
بـ:
```ts
    // D1 (Task 6 fix round 1): the device presented this token, so the answer that carried it arrived, and the app stored
    // that answer's keys with the token in one transaction (completeLogin, applyRefresh). Only now does the device row
    // take them; a lost answer leaves it on the keys the device proved before. On a retry too: the token presented again
    // is the one whose answer arrived, not the unused successor's.
    await touchDevice(tx, session.deviceId, { fileKeyId: session.fileKeyId, escrowKeyId: session.escrowKeyId });
    const { sessionId, tokens } = await startSession(tx, cfg, profile, session.deviceId, now, false);
```
وبدّل:
```ts
    return { kind: 'ok', result: { ...tokens, user: publicUser(profile) } };
```
بـ:
```ts
    return { kind: 'ok', result: { ...tokens, user: publicUser(profile), syncFileKeyHex: deriveDeviceSyncKey(cfg.syncFileKeyHex, profile.companyId, session.deviceId) } };
```

في `apps/api/src/routes/auth.ts` بدّل:
```ts
      case 'device_revoked':
        return reply
          .code(403)
          .send({ error: 'device_revoked', wipe: outcome.wipe, ...(outcome.dbKeyEscrowHex === undefined ? {} : { dbKeyEscrowHex: outcome.dbKeyEscrowHex }) });
      case 'user_disabled':
        return reply.code(403).send({ error: 'user_disabled', dbKeyEscrowHex: outcome.dbKeyEscrowHex });
```
بـ:
```ts
      case 'device_revoked':
        return reply.code(403).send({ error: 'device_revoked', wipe: outcome.wipe, ...(outcome.escrow ?? {}) });
      case 'user_disabled':
        return reply.code(403).send({ error: 'user_disabled', ...outcome.escrow });
```

في `apps/api/src/routes/sync-import.ts` بدّل:
```ts
    let payload: SyncFilePayload;
    try {
      payload = decryptSyncFile(file, deriveDeviceSyncKey(deps.cfg.syncFileKeyHex, header.companyId, header.deviceId));
    } catch (error) {
      if (error instanceof InvalidSyncFileError) return reply.code(400).send({ error: 'invalid_sync_file' });
      throw error;
    }
```
بـ:
```ts
    let payload: SyncFilePayload;
    try {
      payload = decryptWithKnownKeys(file, header, deps.cfg);
    } catch (error) {
      if (error instanceof InvalidSyncFileError) return reply.code(400).send({ error: 'invalid_sync_file' });
      throw error;
    }
```
وقبل `export function syncImportRoutes` ضيف:
```ts
/** R-M6 + D1: a file exported before the master key rotated was sealed with the device's key from a previous master. */
function decryptWithKnownKeys(file: string, header: SyncFileHeader, cfg: ApiConfig): SyncFilePayload {
  let refusal: unknown;
  for (const master of [cfg.syncFileKeyHex, ...cfg.previousSyncFileKeysHex]) {
    try {
      return decryptSyncFile(file, deriveDeviceSyncKey(master, header.companyId, header.deviceId));
    } catch (error) {
      if (!(error instanceof InvalidSyncFileError)) throw error;
      refusal = error;
    }
  }
  throw refusal;
}

```

`apps/api/scripts/master-keys.ts`:
```ts
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { createDb, type Db, type Tx } from '@engaz/db';

export interface DeviceOnKey {
  companyId: string;
  code: string;
  kind: string;
  /**
   * 'revoked' only for a device revoked WITHOUT wipe: its sync files are still taken and held (A6). 'signed_out' only
   * for 30 days after an online sign-out: the export before it may not have reached the accountant yet (review N4).
   */
  state: 'active' | 'revoked' | 'signed_out';
}

/** How long a sign-out keeps the key it last got on the list (review N4). */
const SIGNED_OUT_DAYS = 30;

/**
 * Task 6 fix round 1: both checks must see every company's rows. The database owner and a superuser are not filtered by
 * row security, so row_security = off changes nothing for them. Any other role (an engaz_app member such as the API's
 * login) would see no company's rows and read "clean"; with row_security off Postgres refuses its query instead.
 */
function withoutRowSecurity<T>(db: Db, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL row_security = off`);
    return fn(tx);
  });
}

/**
 * D1 (review I2): the devices, in every company, that can still bring something sealed with the master key keyId
 * (masterKeyId), so SYNC_FILE_KEY_PREVIOUS_HEX must keep it. The device rows record the keys a device proved it stored
 * (the token it presents at a refresh, Task 6 fix round 1), never an answer that may be lost on its way:
 * - a device whose sync-file key comes from it (it seals its exports with it until a newer key is proven);
 * - a web or desktop device whose escrow copy is wrapped with it (only a password login wraps that copy again);
 * - a device whose keys nobody recorded (registered before M1c): counted for every key.
 * Active devices count, and so do devices revoked WITHOUT wipe (their files are still taken and held, A6). A device
 * revoked with wipe (its files are refused) never counts. A device that signed out online (A7) counts for 30 days when its
 * last sync-file key is this one (or unknown): its sign-out first exported the pending work, sealed with that key, and the
 * file may not be imported yet. An offline sign-out never reaches the server, so that device stays active and counted.
 * Runs as the database owner, and refuses to run where row security would hide rows.
 */
export async function devicesNeedingKey(db: Db, keyId: string): Promise<DeviceOnKey[]> {
  const result = await withoutRowSecurity(db, (tx) =>
    tx.execute<{ company_id: string; code: string; kind: string; state: DeviceOnKey['state'] }>(sql`
      SELECT company_id, code, kind,
        CASE WHEN revoked_at IS NULL THEN 'active' WHEN revoked_reason = 'signed_out' THEN 'signed_out' ELSE 'revoked' END AS state
      FROM devices
      WHERE (
          (revoked_at IS NULL OR (revoked_reason = 'admin' AND wipe_requested_at IS NULL))
          AND (file_key_id IS NULL OR file_key_id = ${keyId}
            OR (kind IN ('web', 'desktop') AND (escrow_key_id IS NULL OR escrow_key_id = ${keyId})))
        ) OR (
          revoked_reason = 'signed_out' AND revoked_at > now() - make_interval(days => ${SIGNED_OUT_DAYS})
          AND (file_key_id IS NULL OR file_key_id = ${keyId})
        )
      ORDER BY company_id, code`),
  );
  return result.rows.map((row) => ({ companyId: row.company_id, code: row.code, kind: row.kind, state: row.state }));
}

/**
 * D-R1 (review N1): an active web or desktop device never meets a password login while its session works (every refresh
 * extends it, A3), so its escrow copy stays on the old key and devicesNeedingKey lists it for good. This ends the refresh
 * sessions of the active web and desktop devices whose escrow copy is on keyId (or unknown) with the reason a user disable
 * uses, 'admin_disable'. The next refresh then answers a quiet invalid_refresh (sessions.ts, review R1: no wipe, no theft
 * alarm), the app shows its paused banner once, and one password login resumes the same device with its local work and
 * wraps the escrow copy again with the current key; the device row moves at the refresh that presents that login's token.
 * Until then a re-run skips the device (Task 6 fix round 1): its newest session is a live one a password login started on
 * another master than keyId (the current one, once keyId was rotated out), so it never sees the banner twice. It never
 * revokes or wipes the device, and never touches a phone (it moves by refresh). A refresh that was in flight may mint a
 * session after it: run it again, it only finds the devices still on the key. Returns the devices it ended. Runs as the
 * database owner, and refuses to run where row security would hide rows.
 */
export async function endSessionsOnKey(db: Db, keyId: string): Promise<DeviceOnKey[]> {
  const result = await withoutRowSecurity(db, (tx) =>
    tx.execute<{ company_id: string; code: string; kind: string }>(sql`
      WITH due AS (
        SELECT d.id, d.company_id, d.code, d.kind FROM devices d
        WHERE d.revoked_at IS NULL AND d.kind IN ('web', 'desktop') AND (d.escrow_key_id IS NULL OR d.escrow_key_id = ${keyId})
          AND NOT EXISTS (
            SELECT 1 FROM refresh_sessions s
            WHERE s.device_id = d.id AND s.escrow_key_id <> ${keyId} AND s.revoked_at IS NULL AND s.expires_at > now()
              AND s.created_at = (SELECT max(n.created_at) FROM refresh_sessions n WHERE n.device_id = d.id)
          )
      ), ended AS (
        UPDATE refresh_sessions SET revoked_at = now(), revoked_reason = 'admin_disable'
        WHERE revoked_at IS NULL AND device_id IN (SELECT id FROM due)
        RETURNING device_id
      )
      SELECT company_id, code, kind FROM due ORDER BY company_id, code`),
  );
  return result.rows.map((row) => ({ companyId: row.company_id, code: row.code, kind: row.kind, state: 'active' as const }));
}

// CLI, as the database owner (RUNBOOK.md; master-key.sh wraps both):
//   docker compose ... --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on <key-id>
//   docker compose ... --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions <key-id>
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, keyId] = process.argv.slice(2);
  if ((command !== 'devices-on' && command !== 'end-sessions') || keyId === undefined || !/^[0-9a-f]{16}$/.test(keyId)) {
    console.error('usage: node dist/master-keys.mjs devices-on|end-sessions <key-id>   (16 hex, from infra/server/master-key.sh ids)');
    process.exit(2);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    if (command === 'end-sessions') {
      const ended = await endSessionsOnKey(db, keyId);
      for (const row of ended) console.log([row.companyId, row.code, row.kind].join('\t'));
      console.log(`ended the sessions of ${ended.length} web or desktop device(s) on master key ${keyId}: each shows the paused banner once and resumes with one password login`);
    } else {
      const rows = await devicesNeedingKey(db, keyId);
      for (const row of rows) console.log([row.companyId, row.code, row.kind, row.state].join('\t'));
      // master-key.sh drop requires exactly this line (review N3): a CLI that never ran must not read as "clean".
      console.log(rows.length === 0 ? `no device needs master key ${keyId}` : `${rows.length} device(s) still need master key ${keyId}`);
      process.exitCode = rows.length === 0 ? 0 : 1;
    }
  } finally {
    await pool.end();
  }
}
```

- [ ] **Step 4: اكتب كود `@engaz/data`**

في `packages/data/src/api-client.ts` بدّل:
```ts
  /** A5 + C2: unwraps the escrow copy of the web database key. Only a password login returns it; never stored. */
  dbKeyEscrowHex: string;
}
```
بـ:
```ts
  /** A5 + C2: unwraps the escrow copy of the web database key. Only a password login returns it; never stored. */
  dbKeyEscrowHex: string;
  /** R-M6 + D1: one per previous master key, newest first, while the server's master key rotates; never stored. */
  dbKeyEscrowPreviousHex?: string[];
}
```
وبدّل:
```ts
export interface RefreshResponse extends SessionTokens {
  user: PublicUser;
}
```
بـ:
```ts
export interface RefreshResponse extends SessionTokens {
  user: PublicUser;
  /** D1 (review I2): this device's current sync-file key; applyRefresh stores it. A server from before M1c sends none. */
  syncFileKeyHex?: string;
}
```

في `packages/data/src/session.ts` بدّل:
```ts
/** Keeps the rotated refresh token and the latest role, limit and projects the server sent (A15). */
export async function applyRefresh(db: AbstractPowerSyncDatabase, response: RefreshResponse): Promise<void> {
  await db.execute(
    'UPDATE local_session SET refresh_token = ?, refresh_expires_at = ?, role = ?, display_name = ?, approval_limit = ?, project_ids = ?',
    [response.refreshToken, response.refreshExpiresAt, response.user.role, response.user.displayName, response.user.approvalLimit, JSON.stringify(response.user.projectIds)],
  );
}
```
بـ:
```ts
/** Keeps the rotated refresh token, the latest role, limit and projects the server sent (A15), and the current sync-file key (D1). */
export async function applyRefresh(db: AbstractPowerSyncDatabase, response: RefreshResponse): Promise<void> {
  await db.writeTransaction(async (tx) => {
    await tx.execute(
      'UPDATE local_session SET refresh_token = ?, refresh_expires_at = ?, role = ?, display_name = ?, approval_limit = ?, project_ids = ?',
      [response.refreshToken, response.refreshExpiresAt, response.user.role, response.user.displayName, response.user.approvalLimit, JSON.stringify(response.user.projectIds)],
    );
    // D1 (review I2): after a master key rotation the next export seals with the current master's key.
    if (response.syncFileKeyHex !== undefined) await tx.execute('UPDATE local_device SET sync_file_key_hex = ?', [response.syncFileKeyHex]);
  });
}
```

- [ ] **Step 5: اكتب كود التطبيق**

`apps/app/src/state/escrow.ts`:
```ts
/** The escrow keys a password login returns (A5, C2): the current one and, while the server's master key rotates, one per previous master, newest first (R-M6, D1). */
export interface EscrowKeys {
  current: string;
  previous: string[];
}

/** From a login refusal body (revoked without wipe, user disabled); null when it carries no escrow key. */
export function escrowKeysFrom(body: Record<string, unknown>): EscrowKeys | null {
  const current = body.dbKeyEscrowHex;
  if (typeof current !== 'string') return null;
  const previous = body.dbKeyEscrowPreviousHex;
  return { current, previous: Array.isArray(previous) ? previous.filter((key): key is string => typeof key === 'string') : [] };
}

/** The state of this device's escrow copy right after a password login, seen with the login's escrow key. */
export interface EscrowCopyState {
  exists: boolean;
  opensWithCurrent: boolean;
}

/**
 * Review N7 (R-M6, D1): whether the app writes the escrow copy with the escrow key of a password login that just finished.
 * An existing copy that does not open with it (it was wrapped under an older master) is wrapped again on every vault, so
 * devices.escrow_key_id stays true. A missing copy is written only where no PIN setup will write it (pinUnlocksKey false:
 * the desktop, from Task 13): the browser's setupPin writes its copy with this same login's key, and a copy written
 * earlier would leave an escrow-only profile behind when the tab closes before the PIN (the next boot would then ask
 * for the password, and another user would meet the erase prompt: M1b started fresh there).
 */
export function shouldWriteEscrowAfterLogin(copy: EscrowCopyState, pinUnlocksKey: boolean): boolean {
  if (copy.exists) return !copy.opensWithCurrent;
  return !pinUnlocksKey;
}

/** Tries the current key, then each previous one in order, and says whether an older one opened the copy, so the caller wraps it again. */
export function openEscrowCopy(keys: EscrowKeys, unlock: (keyHex: string) => string | null): { key: string; previous: boolean } | null {
  for (const [index, keyHex] of [keys.current, ...keys.previous].entries()) {
    const key = unlock(keyHex);
    if (key !== null) return { key, previous: index > 0 };
  }
  return null;
}
```

في `apps/app/src/db/key.ts` بدّل:
```ts
  /** Web: the key from the escrow copy, or null when there is none or this escrow key does not open it. */
  unlockWithEscrow(escrowKeyHex: string): string | null;
```
بـ:
```ts
  /** Web: the key from the escrow copy, or null when there is none or this escrow key does not open it. */
  unlockWithEscrow(escrowKeyHex: string): string | null;
  /**
   * Web (R-M6, D1): writes the escrow copy with this escrow key, over any older one: a new device's first copy, or a
   * copy that opened only with an older master's key. Native: nothing to do (no escrow copy).
   */
  rewrapEscrow(key: string, escrow: { keyHex: string; deviceId: string }): void;
```

في `apps/app/src/db/key.web.ts` بدّل:
```ts
  escrowDeviceId: () => read<EscrowWrappedDbKey>(ESCROW)?.deviceId ?? null,
```
بـ:
```ts
  rewrapEscrow(key, escrow) {
    write(ESCROW, wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId));
  },
  escrowDeviceId: () => read<EscrowWrappedDbKey>(ESCROW)?.deviceId ?? null,
```

في `apps/app/src/db/key.native.ts` بدّل:
```ts
  unlockWithEscrow: () => null,
```
بـ:
```ts
  unlockWithEscrow: () => null,
  rewrapEscrow() {
    // Native keeps no escrow copy: the key is in the OS keychain.
  },
```

في `apps/app/src/state/AppProvider.tsx`:

بعد السطر `import { errorText, syncBlockText } from './messages';` ضيف:
```tsx
import { escrowKeysFrom, openEscrowCopy, shouldWriteEscrowAfterLogin, type EscrowKeys } from './escrow';
```

بدّل:
```tsx
  const pendingKey = useRef<string | null>(null);
```
بـ:
```tsx
  const pendingKey = useRef<string | null>(null);
  /** The key the open database was opened with (every vault); a password login makes the escrow copy open with its escrow key (D1). */
  const openKey = useRef<string | null>(null);
```

بدّل (في `openWith`):
```tsx
    dbRef.current = opened;
    setDb(opened);
    return opened;
```
بـ:
```tsx
    dbRef.current = opened;
    openKey.current = key;
    setDb(opened);
    return opened;
```

بدّل (في `resetSession`):
```tsx
    connectorRef.current = null;
    dbRef.current = null;
    setDb(null);
```
بـ:
```tsx
    connectorRef.current = null;
    dbRef.current = null;
    openKey.current = null;
    setDb(null);
```

بدّل:
```tsx
  /** C2: the escrow key from a password login reopens the web database that a PIN lockout closed. */
  async function openWithEscrow(escrowKeyHex: string): Promise<AbstractPowerSyncDatabase> {
    const key = keyVault.unlockWithEscrow(escrowKeyHex);
    if (!key) throw new Error(t('state.escrowMismatch'));
    pendingKey.current = key;
    return openWith(key);
  }
```
بـ:
```tsx
  /**
   * C2: the escrow key from a password login reopens the web database that a PIN lockout closed. R-M6 + D1: a copy
   * wrapped before the master key rotated opens with a previous key and is wrapped again with the current one at once.
   */
  async function openWithEscrow(keys: EscrowKeys, deviceId: string): Promise<AbstractPowerSyncDatabase> {
    const opened = openEscrowCopy(keys, (hex) => keyVault.unlockWithEscrow(hex));
    if (!opened) throw new Error(t('state.escrowMismatch'));
    if (opened.previous) keyVault.rewrapEscrow(opened.key, { keyHex: keys.current, deviceId });
    pendingKey.current = opened.key;
    return openWith(opened.key);
  }
```

بدّل:
```tsx
        if (!opened && typeof error.body.dbKeyEscrowHex === 'string') opened = await openWithEscrow(error.body.dbKeyEscrowHex);
```
بـ:
```tsx
        const escrow = escrowKeysFrom(error.body);
        const escrowDevice = keyVault.escrowDeviceId();
        if (!opened && escrow && escrowDevice) opened = await openWithEscrow(escrow, escrowDevice);
```

بدّل:
```tsx
    if (!opened) opened = await openWithEscrow(response.dbKeyEscrowHex);
```
بـ:
```tsx
    if (!opened) opened = await openWithEscrow({ current: response.dbKeyEscrowHex, previous: response.dbKeyEscrowPreviousHex ?? [] }, response.device.id);
```

بدّل:
```tsx
    await completeLogin(opened, API_URL, response);
    if (!keyVault.pinUnlocksKey) await unlockPinAfterPasswordLogin(opened);
```
بـ:
```tsx
    // D1 (review I2, N7): from now on the escrow copy opens with this login's escrow key: wrapped again when it opened only
    // with an older master's key (every vault), and written when the device has none only where no PIN setup will write
    // it (the desktop, Task 13): the browser's setupPin writes its copy with this same key, and a copy written before the
    // PIN would leave an escrow-only profile if the tab closes first. Native keeps no copy: rewrapEscrow does nothing there.
    // Before completeLogin (Task 6 fix round 1): the server moves devices.escrow_key_id, which the old-key check reads, to
    // this login's master only when the device presents the refresh token completeLogin stores, so a stored login token
    // always means the copy was already wrapped again. It is safe because every escrow key the server hands out is derived
    // for response.device.id: a copy opens only with keys of its own device (here and in openWithEscrow). The device check
    // above is not what makes it safe.
    const keyNow = openKey.current;
    const copy = { exists: keyVault.hasEscrowCopy(), opensWithCurrent: keyVault.unlockWithEscrow(response.dbKeyEscrowHex) !== null };
    if (keyNow !== null && shouldWriteEscrowAfterLogin(copy, keyVault.pinUnlocksKey)) {
      keyVault.rewrapEscrow(keyNow, { keyHex: response.dbKeyEscrowHex, deviceId: response.device.id });
    }
    await completeLogin(opened, API_URL, response);
    if (!keyVault.pinUnlocksKey) await unlockPinAfterPasswordLogin(opened);
```

- [ ] **Step 6: شغّل الاختبارات وطبّق على dev**

Run:
```bash
pnpm test && pnpm typecheck && pnpm lint
pnpm --filter @engaz/db db:migrate
```
Expected: api `293 passed` (274 + 5 في `key-rotation.test.ts` + 13 في `master-keys.test.ts` + 1 في `config.test.ts`؛ الخطة الأولانية كانت 4 و6، وfix round 1 زوّد 8)، data `118 passed` (117 + 1)، app `93 passed` (89 + 3 + 1)، db `25 passed` (الـ migrations الجديدة بتتطبق في كل Testcontainer)، والباقي زي ما هو. الـ typecheck بيمسك أي استخدام قديم لـ `dbKeyEscrowHex` في الـ outcome أو لـ `startSession` من غير `escrow` أو لـ `registerDevice` من غير `keyId` (مفيش غير اللي اتغيّر فوق). اختبارات `auth.test.ts` القديمة بتعدّي زي ما هي (القايمة فاضية فالردود مافيهاش `dbKeyEscrowPreviousHex`، والـ refresh مافيهوش `dbKeyEscrowHex`). و`migrations applied` (`0012` و`0013` على `engaz-dev`).

- [ ] **Step 7: Commit**

```bash
git add packages/db apps/api packages/data apps/app
git commit -m "feat: a master key rotation keeps every previous key until no device needs it: refresh hands out the current file key, devices record their keys (R-M6, D1)"
git push
```

---
### Task 7: ملف من جهاز السيرفر مابقاش يعرفه (سيرفر رجع من نسخة قديمة) بيتحجز `device_unknown`

**Files:**
- Modify: `packages/domain/src/quarantine.ts`، `apps/api/src/ingest/types.ts`، `apps/api/src/ingest/context.ts`، `apps/api/src/ingest/vouchers.ts`، `apps/api/src/routes/sync-import.ts`، `apps/api/test/sync-import.test.ts`

**Interfaces:**
- Consumes: `loadIngestContext`، `ingestOps`، `decryptWithKnownKeys` (Task 6).
- Produces:
  - سبب حجز جديد `'device_unknown'` في `QUARANTINE_REASONS`، و`HoldAllReason` بقى `'device_revoked' | 'user_disabled' | 'device_unknown'`.
  - `unknownDeviceContext(companyId: string, deviceId: string): IngestContext` في `apps/api/src/ingest/context.ts`.
  - `POST /api/sync/import-file` لملف جهازه مش موجود على السيرفر: بدل `403 source_device_not_found` (خطة M1a، "استيراد ملف من جهاز السيرفر مابقاش يعرفه خالص ... → M1c مع خطة الـ restore") بقى `200 { applied: 0, quarantined: N }`، وكل عملية بتتحجز `device_unknown`: صف `sync_quarantine` لكل عملية بالـ payload زي ما اتبعت، وصف سند `quarantined` من غير رقم (مفيش كود جهاز نقارن بيه). ده آمن لأن الملف اتفك بالمفتاح المشتق للجهاز ده بالظبط من المفتاح الرئيسي بتاع السيرفر ده (AES-GCM بيثبت إنه ماتعدلش)، فجهاز من السيرفر ده هو اللي عمله؛ ومفيش حاجة منه بتتطبق.
  - الرفض بالأكواد التانية (`source_device_revoked`، `source_user_missing`) زي ما هو. الجهاز اللي كان اتلغى بمسح قبل الـ restore والسيرفر مابقاش فاكره بيتحجز ملفه `device_unknown` ومايترفضش: محجوز ومش متطبق، والمحاسب بيقرر.

- [ ] **Step 1: عدّل الاختبار (الاختبار الفاشل)**

في `apps/api/test/sync-import.test.ts` بدّل:
```ts
  it('refuses a file whose device the server does not know, under a code that is not about the importer\'s own device (review I1)', async () => {
    const ghost = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const file = fileFrom(ghost, []);
    await env.db.delete(refreshSessions).where(eq(refreshSessions.deviceId, ghost.deviceId));
    await env.db.delete(devices).where(eq(devices.id, ghost.deviceId));
    const response = await importAs(accountant, file);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual({ error: 'source_device_not_found' });
  });
```
بـ:
```ts
  it('holds every op of a file whose device this server no longer knows (a restored server), and applies none (M1c)', async () => {
    const ghost = await loginAs(env.app, seeded, 'treasurer', 'mobile');
    const voucherId = newId();
    const file = fileFrom(ghost, postedVoucherOps(voucherId, 1, ghost));
    await env.db.delete(refreshSessions).where(eq(refreshSessions.deviceId, ghost.deviceId));
    await env.db.delete(devices).where(eq(devices.id, ghost.deviceId));
    const response = await importAs(accountant, file);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ applied: 0, quarantined: 1 });
    const [voucher] = await env.db.select().from(paymentVouchers).where(eq(paymentVouchers.id, voucherId));
    expect(voucher).toMatchObject({ status: 'quarantined', quarantineReason: 'device_unknown', docNumber: null, deviceId: ghost.deviceId });
    const held = await env.db.select().from(syncQuarantine).where(eq(syncQuarantine.rowId, voucherId));
    expect(held.map((row) => row.reason)).toEqual(['device_unknown']);
    expect((held[0]?.payload as { doc_number?: string }).doc_number).toBe(formatDocNumber('PV', ghost.code, 2026, 1));
  });
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/api exec vitest run test/sync-import.test.ts -t "no longer knows"`
Expected: FAIL: `expected 403 to be 200`.

- [ ] **Step 3: اكتب الكود**

في `packages/domain/src/quarantine.ts` بدّل:
```ts
  'device_revoked',
  'user_disabled',
] as const;
```
بـ:
```ts
  'device_revoked',
  'user_disabled',
  // M1c (restore plan): a sync file from a device this server does not know, for example after it came back from an older backup. Stored, never applied.
  'device_unknown',
] as const;
```

في `apps/api/src/ingest/types.ts` بدّل:
```ts
/** A6 + C3: why every op of an imported file is held instead of applied. */
export type HoldAllReason = Extract<QuarantineReason, 'device_revoked' | 'user_disabled'>;
```
بـ:
```ts
/** A6 + C3, and M1c (restore plan): why every op of an imported file is held instead of applied. */
export type HoldAllReason = Extract<QuarantineReason, 'device_revoked' | 'user_disabled' | 'device_unknown'>;
```
وبدّل:
```ts
  /** Set only for an imported file whose device was revoked without wipe or whose user is disabled. */
  holdReason: HoldAllReason | null;
```
بـ:
```ts
  /** Set only for an imported file whose device was revoked without wipe, whose user is disabled, or that this server does not know. */
  holdReason: HoldAllReason | null;
```

في آخر `apps/api/src/ingest/context.ts` ضيف:
```ts

/** Never a real user: an unknown device's ops are all held, so no permission check ever reads this principal. */
const NO_USER = '00000000-0000-0000-0000-000000000000';

/**
 * M1c (restore plan): a file whose device this server does not know, for example after the server came back from a
 * backup older than the device. The file opened with that device's own key, so a device of this server made it.
 * Nothing in it applies: every op is held as device_unknown for the accountant (spec 5.5: a device's data is never
 * refused). No device code is known, so a held voucher row keeps no number; sync_quarantine keeps each op as it came.
 */
export function unknownDeviceContext(companyId: string, deviceId: string): IngestContext {
  return {
    companyId,
    deviceId,
    deviceCode: '',
    principal: { userId: NO_USER, companyId, deviceId, role: 'auditor', projectIds: [], approvalLimit: '0.00' },
    holdReason: 'device_unknown',
  };
}
```

في `apps/api/src/ingest/vouchers.ts` بدّل:
```ts
import {
  formatDocNumber,
  isOpenDraftState,
```
بـ:
```ts
import {
  formatDocNumber,
  isDeviceCode,
  isOpenDraftState,
```
وبدّل:
```ts
  const ownNumber =
    keepNumber &&
    heldStatus === 'posted' &&
```
بـ:
```ts
  const ownNumber =
    keepNumber &&
    // A file of a device this server does not know (device_unknown) has no code to check a number against.
    isDeviceCode(ctx.deviceCode) &&
    heldStatus === 'posted' &&
```

في `apps/api/src/routes/sync-import.ts` بدّل:
```ts
import { loadIngestContext, sendDeviceRefusal, sendSourceRefusal } from '../ingest/context';
```
بـ:
```ts
import { loadIngestContext, sendDeviceRefusal, sendSourceRefusal, unknownDeviceContext } from '../ingest/context';
```
وبدّل:
```ts
    const author = await loadIngestContext(deps.db, claims.company_id, header.deviceId, 'import');
    if (author.kind !== 'ok') return sendSourceRefusal(reply, author);
```
بـ:
```ts
    const author = await loadIngestContext(deps.db, claims.company_id, header.deviceId, 'import');
    // M1c (restore plan): a device this server no longer knows. Its own key opened the file, so every op is kept, held.
    if (author.kind === 'not_found') {
      return ingestOps(deps.db, unknownDeviceContext(claims.company_id, header.deviceId), payload.ops, { lockTimeoutMs: deps.cfg.ingestLockTimeoutMs });
    }
    if (author.kind !== 'ok') return sendSourceRefusal(reply, author);
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/api test && pnpm --filter @engaz/domain test && pnpm typecheck`
Expected: api `293 passed` (الاختبار اتبدّل، العدد زي ما هو)، domain `117 passed` (اختبار `schemas.test.ts:242` بيفحص إن كل سبب من القايمة، فالسبب الجديد بيعدّي)، typecheck نضيف. converge مالوش دعوة (فحص 10 بيستورد ملف جهاز اتمسح `source_device_revoked`).

- [ ] **Step 5: Commit**

```bash
git add packages/domain apps/api
git commit -m "feat(api): a sync file from a device the server no longer knows is held as device_unknown, never refused (restore plan)"
git push
```

---

### Task 8: أدوات الإعداد: أول شركة وصاحبها على سيرفر، وبيانات الديمو من الـ admin API

**Files:**
- Create: `apps/api/scripts/bootstrap-company.ts`، `apps/api/test/bootstrap.test.ts`
- Create: `tools/admin/package.json`، `tools/admin/tsconfig.json`، `tools/admin/vitest.config.ts`، `tools/admin/src/client.ts`، `tools/admin/src/plan.ts`، `tools/admin/src/cli.ts`، `tools/admin/src/plan.test.ts`، `tools/admin/demo-plan.example.json`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: الـ admin API بتاع M1a Task 10 (`POST /api/admin/users`، `POST /api/admin/projects`، `POST /api/admin/cash-boxes`، `PUT /api/admin/cash-boxes/:id/owner`، `GET /api/admin/devices`)، و`hashPassword` و`writeAudit`.
- Produces:
  - `bootstrapCompany(db: Db, raw: unknown): Promise<{ companyId: string; ownerId: string; password: string }>`: أول شركة وصاحبها (الـ seed بتاع dev ممنوع على السيرفر). بيشتغل بدور الـ API نفسه تحت RLS، وبيرفض إيميل موجود، والباسورد عشوائي 20 حرف بيظهر مرة واحدة. CLI: `node dist/bootstrap-company.mjs` جوه كونتينر الـ API (Task 14 بيبنيه) بـ `ENGAZ_COMPANY_NAME` و`ENGAZ_OWNER_EMAIL` و`ENGAZ_OWNER_NAME`.
  - حزمة `@engaz/admin`: `openAdminClient(apiUrl, email, password, fetchImpl?)`، و`demoPlanSchema` و`runPlan(client, plan, password?)`، وCLI: `apply <plan.json>` (مشروعات ثم مستخدمين ثم خزائن، وكل باسورد جديد بيظهر مرة واحدة)، و`devices`، و`assign-box <box-id> <device-code>`. القيم من البيئة بس (`ENGAZ_API_URL`، `ENGAZ_ADMIN_EMAIL`، `ENGAZ_ADMIN_PASSWORD`). الـ CLI بيدخل كجهاز ويب لصاحب الشركة وبيعمل تسجيل خروج في الآخر، فبيظهر عنده في الأجهزة "سجّل خروج".
  - ملفات الخطة الحقيقية (فيها إيميلات ناس) محلية بس: `tools/admin/*.local.json` في `.gitignore`.
  - api: 293 → 296. admin: 4 جديد.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/api/test/bootstrap.test.ts`:
```ts
import { eq } from 'drizzle-orm';
import { companies, users } from '@engaz/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootstrapCompany } from '../scripts/bootstrap-company';
import { startTestEnv, type TestEnv } from './helpers';

let env: TestEnv;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('the first company on a server (M1c)', () => {
  it('creates the company and its owner, who signs in with the password shown once', async () => {
    const result = await bootstrapCompany(env.db, { companyName: 'شركة الديمو', ownerEmail: 'Owner@Demo.test', ownerName: 'صاحب الشركة' });
    const [company] = await env.db.select().from(companies).where(eq(companies.id, result.companyId));
    expect(company?.name).toBe('شركة الديمو');
    const [owner] = await env.db.select().from(users).where(eq(users.id, result.ownerId));
    expect(owner).toMatchObject({ companyId: result.companyId, email: 'owner@demo.test', role: 'owner', syncScope: 'full', approvalLimit: null });
    const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: 'owner@demo.test', password: result.password, device: { kind: 'web' } } });
    expect(login.statusCode).toBe(200);
    expect((login.json() as { user: { role: string } }).user.role).toBe('owner');
  });

  it('refuses an e-mail that already exists, in any case', async () => {
    await bootstrapCompany(env.db, { companyName: 'Company One', ownerEmail: 'same@demo.test', ownerName: 'One' });
    await expect(bootstrapCompany(env.db, { companyName: 'Company Two', ownerEmail: 'SAME@demo.test', ownerName: 'Two' })).rejects.toThrow('already exists');
  });

  it('refuses a name or an e-mail that does not pass the rules', async () => {
    await expect(bootstrapCompany(env.db, { companyName: 'x', ownerEmail: 'a@demo.test', ownerName: 'n' })).rejects.toThrow();
    await expect(bootstrapCompany(env.db, { companyName: 'Valid Co', ownerEmail: 'not-an-email', ownerName: 'n' })).rejects.toThrow();
  });
});
```

`tools/admin/src/plan.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { AdminClient } from './client';
import { demoPlanSchema, runPlan } from './plan';

function fakeClient(): AdminClient & { calls: string[] } {
  const calls: string[] = [];
  let next = 0;
  const id = () => `00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;
  return {
    calls,
    createProject: async (input) => (calls.push(`project ${input.code}`), { id: id() }),
    createUser: async (input) => (calls.push(`user ${input.email} ${input.role} [${input.projectIds.join(',')}]`), { id: id() }),
    createCashBox: async (input) => (calls.push(`box ${input.name} ${input.projectId ?? '-'}`), { id: id() }),
    setCashBoxOwner: async () => undefined,
    listDevices: async () => [],
    close: async () => undefined,
  };
}

const plan = demoPlanSchema.parse({
  projects: [{ code: 'P1', name: 'مشروع 1' }],
  users: [
    { email: 'accountant@example.com', name: 'المحاسب', role: 'accountant' },
    { email: 'engineer@example.com', name: 'المهندس', role: 'engineer', projects: ['P1'] },
  ],
  cashBoxes: [{ name: 'عهدة المهندس', kind: 'custody', accountCode: '1105-ENG', project: 'P1' }],
});

describe('demo plan (M1c)', () => {
  it('creates projects, then users with their projects, then cash boxes, in that order', async () => {
    const client = fakeClient();
    const report = await runPlan(client, plan, () => 'generated-password-1');
    expect(client.calls).toEqual([
      'project P1',
      'user accountant@example.com accountant []',
      'user engineer@example.com engineer [00000000-0000-4000-8000-000000000001]',
      'box عهدة المهندس 00000000-0000-4000-8000-000000000001',
    ]);
    expect(report.users.map((user) => user.password)).toEqual(['generated-password-1', 'generated-password-1']);
  });

  it('gives every user a different random password by default', async () => {
    const report = await runPlan(fakeClient(), plan);
    const [first, second] = report.users.map((user) => user.password);
    expect(first).not.toBe(second);
    expect(first?.length).toBe(20);
  });

  it('stops at a project code the plan does not define', async () => {
    const broken = demoPlanSchema.parse({ users: [{ email: 'e@example.com', name: 'e', role: 'engineer', projects: ['P9'] }] });
    await expect(runPlan(fakeClient(), broken)).rejects.toThrow('Project P9 is not in this plan');
  });

  it('refuses a plan with a bad e-mail or an unknown role', () => {
    expect(demoPlanSchema.safeParse({ users: [{ email: 'nope', name: 'x', role: 'accountant' }] }).success).toBe(false);
    expect(demoPlanSchema.safeParse({ users: [{ email: 'a@example.com', name: 'x', role: 'boss' }] }).success).toBe(false);
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `pnpm --filter @engaz/api exec vitest run test/bootstrap.test.ts`
Expected: FAIL: `Cannot find module '../scripts/bootstrap-company'`. (اختبارات `@engaz/admin` بتتشغّل في Step 4 بعد ما الحزمة تتعمل.)

- [ ] **Step 3: اكتب الكود**

`apps/api/scripts/bootstrap-company.ts`:
```ts
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { companies, createDb, userCredentials, users, withAppRole, withTenant, type Db } from '@engaz/db';
import { newId, syncScopeFor } from '@engaz/domain';
import { writeAudit } from '../src/audit';
import { hashPassword } from '../src/auth/passwords';

export const bootstrapInput = z.object({
  companyName: z.string().trim().min(2).max(80),
  ownerEmail: z.email().max(254),
  ownerName: z.string().trim().min(1).max(120),
});

export interface BootstrapResult {
  companyId: string;
  ownerId: string;
  /** Shown once and never stored in clear: the owner signs in with it; the other users come from the admin API. */
  password: string;
}

/** 15 random bytes: 20 characters, inside the password policy (A1: 10 to 128). */
export function newPassword(): string {
  return randomBytes(15).toString('base64url');
}

/**
 * M1c: the first company and its owner on a server, where the dev seed never runs. Everything after it (users,
 * projects, cash boxes) goes through the admin API (tools/admin). Runs as the API's own database role, under RLS.
 */
export async function bootstrapCompany(db: Db, raw: unknown): Promise<BootstrapResult> {
  const input = bootstrapInput.parse(raw);
  const email = input.ownerEmail.toLowerCase();
  const taken = await withAppRole(db, async (tx) => (await tx.execute(sql`select 1 from engaz_login_lookup(${email})`)).rows.length > 0);
  if (taken) throw new Error(`A user with ${email} already exists`);
  const companyId = newId();
  const ownerId = newId();
  const password = newPassword();
  const passwordHash = await hashPassword(password);
  await withTenant(db, companyId, async (tx) => {
    await tx.insert(companies).values({ id: companyId, name: input.companyName });
    await tx.insert(users).values({ id: ownerId, companyId, email, displayName: input.ownerName, role: 'owner', syncScope: syncScopeFor('owner'), approvalLimit: null });
    await tx.insert(userCredentials).values({ userId: ownerId, companyId, passwordHash });
    await writeAudit(tx, { companyId, userId: ownerId, deviceId: null, action: 'company.bootstrap', tableName: 'companies', rowId: companyId });
  });
  return { companyId, ownerId, password };
}

// CLI (inside the API container): ENGAZ_COMPANY_NAME, ENGAZ_OWNER_EMAIL and ENGAZ_OWNER_NAME in the environment.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await bootstrapCompany(db, {
      companyName: process.env.ENGAZ_COMPANY_NAME,
      ownerEmail: process.env.ENGAZ_OWNER_EMAIL,
      ownerName: process.env.ENGAZ_OWNER_NAME,
    });
    console.error('The password shows once: hand it to the owner and keep no copy.');
    console.log(JSON.stringify({ companyId: result.companyId, ownerId: result.ownerId, email: process.env.ENGAZ_OWNER_EMAIL?.toLowerCase(), password: result.password }));
  } finally {
    await pool.end();
  }
}
```

`tools/admin/package.json`:
```json
{
  "name": "@engaz/admin",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "admin": "tsx src/cli.ts",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "dependencies": {
    "@engaz/domain": "workspace:*",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/node": "^26.6.11",
    "tsx": "^4.23.15",
    "vitest": "^5.1.2"
  }
}
```

`tools/admin/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "vitest.config.ts"]
}
```

`tools/admin/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

`tools/admin/src/client.ts`:
```ts
import type { Role } from '@engaz/domain';

export class AdminApiError extends Error {
  override name = 'AdminApiError';

  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`HTTP ${status}: ${code}`);
  }
}

export interface AdminDeviceRow {
  id: string;
  code: string;
  kind: string;
  displayName: string;
  revokedAt: string | null;
  lastSeenAt: string | null;
}

export interface AdminClient {
  createProject(input: { code: string; name: string }): Promise<{ id: string }>;
  createUser(input: { email: string; displayName: string; role: Role; password: string; projectIds: string[] }): Promise<{ id: string }>;
  createCashBox(input: { name: string; kind: 'cash' | 'bank' | 'custody'; accountCode: string; projectId: string | null }): Promise<{ id: string }>;
  setCashBoxOwner(cashBoxId: string, deviceId: string): Promise<void>;
  listDevices(): Promise<AdminDeviceRow[]>;
  /** Signs the CLI's own web device out (A7): the owner sees it as signed out, never as a live device. */
  close(): Promise<void>;
}

/** Signs in as the owner and talks to the admin API of M1a Task 10; every rule (A9, A12, RLS) stays on the server. */
export async function openAdminClient(apiUrl: string, email: string, password: string, fetchImpl: typeof fetch = fetch): Promise<AdminClient> {
  async function call<T>(method: string, path: string, body: unknown, token?: string): Promise<T> {
    const response = await fetchImpl(`${apiUrl}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    if (!response.ok) {
      let code = 'http_error';
      try {
        const parsed = JSON.parse(text) as { error?: unknown };
        if (typeof parsed.error === 'string') code = parsed.error;
      } catch {
        // Not JSON: keep the generic code.
      }
      throw new AdminApiError(response.status, code);
    }
    return (text ? JSON.parse(text) : {}) as T;
  }

  const session = await call<{ accessToken: string; refreshToken: string; device: { id: string } }>('POST', '/api/auth/login', {
    identifier: email,
    password,
    device: { kind: 'web' },
  });
  const token = session.accessToken;
  return {
    createProject: (input) => call('POST', '/api/admin/projects', input, token),
    createUser: (input) => call('POST', '/api/admin/users', input, token),
    createCashBox: (input) => call('POST', '/api/admin/cash-boxes', input, token),
    setCashBoxOwner: async (cashBoxId, deviceId) => {
      await call('PUT', `/api/admin/cash-boxes/${cashBoxId}/owner`, { deviceId }, token);
    },
    listDevices: async () => (await call<{ devices: AdminDeviceRow[] }>('GET', '/api/admin/devices', undefined, token)).devices,
    close: async () => {
      await call('POST', '/api/auth/logout', { refreshToken: session.refreshToken, deviceId: session.device.id });
    },
  };
}
```

`tools/admin/src/plan.ts`:
```ts
import { randomBytes } from 'node:crypto';
import { ROLES } from '@engaz/domain';
import { z } from 'zod';
import type { AdminClient } from './client';

const text = (max: number) => z.string().trim().min(1).max(max);

/** The demo company's data (decision C1). The real file names real people: keep it as tools/admin/*.local.json. */
export const demoPlanSchema = z.object({
  projects: z.array(z.object({ code: text(32), name: text(200) })).default([]),
  users: z.array(z.object({ email: z.email().max(254), name: text(120), role: z.enum(ROLES), projects: z.array(text(32)).default([]) })).default([]),
  cashBoxes: z.array(z.object({ name: text(120), kind: z.enum(['cash', 'bank', 'custody']), accountCode: text(32), project: text(32).optional() })).default([]),
});

export type DemoPlan = z.infer<typeof demoPlanSchema>;

export interface PlanReport {
  projects: { code: string; id: string }[];
  users: { email: string; role: string; id: string; password: string }[];
  cashBoxes: { name: string; id: string }[];
}

/** 15 random bytes: 20 characters, inside the password policy (A1). */
export function newPassword(): string {
  return randomBytes(15).toString('base64url');
}

/** Projects first (users and boxes name them by code), then users, then cash boxes. Stops at the first refusal. */
export async function runPlan(client: AdminClient, plan: DemoPlan, password: () => string = newPassword): Promise<PlanReport> {
  const report: PlanReport = { projects: [], users: [], cashBoxes: [] };
  const projectIds = new Map<string, string>();
  for (const project of plan.projects) {
    const { id } = await client.createProject(project);
    projectIds.set(project.code, id);
    report.projects.push({ code: project.code, id });
  }
  const idOf = (code: string): string => {
    const id = projectIds.get(code);
    if (!id) throw new Error(`Project ${code} is not in this plan`);
    return id;
  };
  for (const user of plan.users) {
    const projectIdsOfUser = user.projects.map(idOf);
    const secret = password();
    const { id } = await client.createUser({ email: user.email, displayName: user.name, role: user.role, password: secret, projectIds: projectIdsOfUser });
    report.users.push({ email: user.email, role: user.role, id, password: secret });
  }
  for (const box of plan.cashBoxes) {
    const { id } = await client.createCashBox({ name: box.name, kind: box.kind, accountCode: box.accountCode, projectId: box.project ? idOf(box.project) : null });
    report.cashBoxes.push({ name: box.name, id });
  }
  return report;
}
```

`tools/admin/src/cli.ts`:
```ts
import { readFileSync } from 'node:fs';
import { openAdminClient } from './client';
import { demoPlanSchema, runPlan } from './plan';

const USAGE = `Usage (ENGAZ_API_URL, ENGAZ_ADMIN_EMAIL and ENGAZ_ADMIN_PASSWORD in the environment, never on the command line):
  pnpm --filter @engaz/admin admin apply <plan.json>                 projects, users, cash boxes; each new password shows once
  pnpm --filter @engaz/admin admin devices                           the company's devices
  pnpm --filter @engaz/admin admin assign-box <box-id> <device-code> the device that pays out of that box (spec 5.4)`;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required\n${USAGE}`);
  return value;
}

const [command, ...args] = process.argv.slice(2);
if (command !== 'apply' && command !== 'devices' && command !== 'assign-box') {
  console.error(USAGE);
  process.exit(2);
}
const client = await openAdminClient(env('ENGAZ_API_URL').replace(/\/+$/, ''), env('ENGAZ_ADMIN_EMAIL'), env('ENGAZ_ADMIN_PASSWORD'));
try {
  if (command === 'apply') {
    const file = args[0];
    if (!file) throw new Error(USAGE);
    const report = await runPlan(client, demoPlanSchema.parse(JSON.parse(readFileSync(file, 'utf8'))));
    console.error('Each password below shows once: hand it to its user and keep no copy.');
    console.log(JSON.stringify(report, null, 2));
  } else if (command === 'devices') {
    for (const device of await client.listDevices()) {
      console.log([device.code, device.kind, device.displayName, device.revokedAt ? 'revoked' : 'active', device.lastSeenAt ?? 'never'].join('\t'));
    }
  } else {
    const [boxId, code] = args;
    if (!boxId || !code) throw new Error(USAGE);
    const device = (await client.listDevices()).find((candidate) => candidate.code === code && candidate.revokedAt === null);
    if (!device) throw new Error(`No active device ${code}`);
    await client.setCashBoxOwner(boxId, device.id);
    console.log(`cash box ${boxId} -> ${code}`);
  }
} finally {
  await client.close().catch(() => undefined);
}
```

`tools/admin/demo-plan.example.json` (مثال بأسامي وإيميلات وهمية؛ الملف الحقيقي `tools/admin/demo-plan.local.json`):
```json
{
  "projects": [{ "code": "P1", "name": "مشروع تجريبي" }],
  "users": [
    { "email": "accountant@example.com", "name": "المحاسب", "role": "accountant" },
    { "email": "treasurer@example.com", "name": "أمين الخزنة", "role": "treasurer" },
    { "email": "storekeeper@example.com", "name": "أمين المخزن", "role": "storekeeper" },
    { "email": "engineer@example.com", "name": "مهندس الموقع", "role": "engineer", "projects": ["P1"] },
    { "email": "auditor@example.com", "name": "المراجع", "role": "auditor" }
  ],
  "cashBoxes": [
    { "name": "الخزنة الرئيسية", "kind": "cash", "accountCode": "1101-MAIN" },
    { "name": "عهدة مهندس الموقع", "kind": "custody", "accountCode": "1105-P1", "project": "P1" }
  ]
}
```

في `.gitignore` بعد السطر `infra/staging/.env` ضيف:
```
tools/admin/*.local.json
```

- [ ] **Step 4: شغّل الاختبارات**

Run:
```bash
pnpm install
pnpm --filter @engaz/api test && pnpm --filter @engaz/admin test && pnpm typecheck && pnpm lint
```
Expected: api `296 passed` (293 + 3)، admin `4 passed`، typecheck (ومعاه `@engaz/admin`) نضيف، الـ lint نضيف.

- [ ] **Step 5: Commit**

```bash
git add apps/api/scripts/bootstrap-company.ts apps/api/test/bootstrap.test.ts tools/admin .gitignore pnpm-lock.yaml
git commit -m "feat: bootstrap the first company on a server; admin CLI for the demo users, projects and cash boxes"
git push
```

---

### Task 9: باقي ملاحظات M1b: `t()` مابيقعش، والتباين، والحجب حسب نوعه (D3)، والتنبيه مع الحجب، ونص الجهاز اللي ماتسجلش، وسبب فشل ملف المزامنة، وقاعدة الفترة المقفولة

**Files:**
- Modify: `packages/i18n/src/translate.ts`، `packages/i18n/src/messages/ar.ts`، `packages/i18n/src/messages/en.ts`
- Create: `packages/i18n/src/translate-fallback.test.ts`
- Modify: `packages/ui/src/tokens.ts`، `packages/ui/src/color.ts`
- Create: `packages/ui/src/status-contrast.test.ts`
- Create: `apps/app/src/state/sync-block.ts`، `apps/app/src/state/sync-block.test.ts`
- Modify: `apps/app/src/state/types.ts`، `apps/app/src/state/messages.ts`، `apps/app/src/state/messages.test.ts`، `apps/app/src/state/AppProvider.tsx`، `apps/app/src/shell/SyncBlockBanner.tsx`، `apps/app/src/screens/ApprovalLimitsScreen.tsx`، `apps/app/src/stale/stale.ts`، `apps/app/src/stale/StaleGate.tsx`، `apps/app/src/theme/AppTheme.tsx`
- Create: `apps/app/src/stale/stale-paused.test.ts`
- Modify: `packages/data/src/device.ts`
- Modify: `apps/app/src/sync-files/errors.ts`، `copy.native.ts`، `pick.native.ts`، `pick.web.ts`، `backups.native.ts`
- Create: `apps/app/src/sync-files/errors.test.ts`
- Modify: `packages/data/src/vouchers.ts`، `packages/data/test/vouchers.test.ts`، `apps/app/app/vouchers.tsx`

**Interfaces:**
- Consumes: `AuthFailure` (`@engaz/data`)، والمفاتيح `state.block.expired`/`unknown` و`state.blocked.revoked`/`disabled`.
- Produces:
  - `createTranslator` مابيرميش لمفتاح مش في القاموس (M1b m3): النص العربي لو الإنجليزي ناقصه، وإلا المفتاح نفسه.
  - ألوان الحالة الفاتحة: ok وdone `#03694c`، وdanger `#b91c1c` (M1b m4، T8-m4)، و`blendOver(rgba, base): string` في `@engaz/ui/color`، واختبار لكل حالة على لونها فوق الصفحة وفوق الكارت الصلب في الثيمين (اتحسبت وقت كتابة الخطة: أقل قيمة 4.69).
  - `SyncBlockKind = 'expired' | 'unknown' | 'revoked' | 'disabled'`، و`syncBlockKindOf(failure)`، و`canPasswordLogin(kind)` (الدخول بالباسورد لكل نوع ما عدا `revoked`، قرار D3)، و`SYNC_BLOCK_TEXT` في `apps/app/src/state/sync-block.ts`.
  - `AppState.syncBlockKind: SyncBlockKind | null` جنب `syncBlock` (النص بقى بيتحسب من النوع وقت العرض، فبيتبع اللغة الحالية).
  - شريط الحجب (قرار D3): الجهاز اللي اتلغى من غير مسح بس هو اللي مابيشوفش "دخول بالباسورد" (كان طريق مسدود، re-review)، وبيشوف `state.blocked.revoked` (صدّر وبعدين امسح الجهاز). المستخدم المتوقف بيفضل معاه الزرار: طول ما الحساب متوقف الدخول بيرجّع نفس الرفض (نفس الشريط، `AppProvider` من M1b)، ولما صاحب الشركة يرجّعه بيكمل على نفس الجهاز من غير مسح؛ ونصه `state.blocked.disabled` بقى: صدّر شغلك، ولو الحساب فضل متوقف امسح الجهاز (عربي وإنجليزي في Step 3).
  - `showStaleWarning(stale: boolean, syncPaused: boolean): boolean` في `apps/app/src/stale/stale.ts`: كارت وشريط الـ 7 أيام مابيظهروش طول ما المزامنة محجوبة (re-review: كانوا بيقولوا "وصّل الجهاز بالنت" والجهاز متصل).
  - `NoLocalDeviceError` في `@engaz/data` (من `requireLocalDevice`)، ونصه في القاموس `state.noDeviceYet` (re-review: تصدير على تسطيبة جديدة كان بيطلّع إنجليزي).
  - `setThemePref`/`setLitePref` مابيرموش أبداً (T14-m2).
  - `asSyncFileError(cause, key): SyncFileError` في `apps/app/src/sync-files/errors.ts` (M1b T13-m1): أي فشل في كتابة ملف المزامنة أو مشاركته أو قرايته أو مسح نسخته بيتحوّل لرسالة القاموس بعد `console.warn` للسبب الأصلي، بدل ما السبب يضيع.
  - `isPeriodClosed(db, companyId, year, month): Promise<boolean>` في `@engaz/data` (M1b T15-m5): قاعدة الفترة المقفولة في مكان واحد، لشاشة السندات ولـ `finalizeVoucher`.
  - i18n 86 → 87، ui 12 → 15، app 93 → 99، data 118 → 119.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`packages/i18n/src/translate-fallback.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { MessageKey } from './messages/ar';
import { createTranslator } from './translate';

describe('a key no catalog has (M1b final review m3)', () => {
  it('shows the key instead of throwing, so a status a newer server adds never crashes an older device', () => {
    expect(createTranslator('ar')('status.not_a_status' as MessageKey)).toBe('status.not_a_status');
    expect(createTranslator('en')('status.not_a_status' as MessageKey)).toBe('status.not_a_status');
  });
});
```

`packages/ui/src/status-contrast.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { blendOver, contrastRatio } from './color';
import { palettes } from './tokens';

describe('status pills on their own tint (M1b final review m4)', () => {
  it('blends an rgba fill over an opaque surface', () => {
    expect(blendOver('rgba(0,0,0,.5)', '#ffffff')).toBe('#808080');
    expect(blendOver('rgba(255,255,255,1)', '#000000')).toBe('#ffffff');
  });

  it.each(['light', 'dark'] as const)('keeps every status text readable on its tint over the page and over a solid card in %s (WCAG AA)', (scheme) => {
    const palette = palettes[scheme];
    for (const [tone, colors] of Object.entries(palette.status)) {
      for (const surface of [palette.background, palette.solidBg]) {
        expect(contrastRatio(colors.fg, blendOver(colors.bg, surface)), `${scheme} ${tone} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
```

`apps/app/src/state/sync-block.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { canPasswordLogin, SYNC_BLOCK_TEXT, syncBlockKindOf, type SyncBlockKind } from './sync-block';

describe('paused sync by kind (M1b final re-review)', () => {
  it('names the kind of every auth failure', () => {
    expect(syncBlockKindOf({ kind: 'device_revoked', wipe: false })).toBe('revoked');
    expect(syncBlockKindOf({ kind: 'device_unknown' })).toBe('unknown');
    expect(syncBlockKindOf({ kind: 'signed_out', reason: 'user_disabled' })).toBe('disabled');
    expect(syncBlockKindOf({ kind: 'signed_out', reason: 'invalid_refresh' })).toBe('expired');
  });

  it('offers the password login everywhere but on a device revoked without wipe (D3)', () => {
    const kinds: (SyncBlockKind | null)[] = ['expired', 'unknown', 'revoked', 'disabled', null];
    expect(kinds.map(canPasswordLogin)).toEqual([true, true, false, true, false]);
  });

  it('tells a revoked device to export, then erase; a disabled user to export, and to erase only if the account stays disabled (D3)', () => {
    expect(SYNC_BLOCK_TEXT.revoked).toBe('state.blocked.revoked');
    expect(SYNC_BLOCK_TEXT.disabled).toBe('state.blocked.disabled');
  });
});
```

في `apps/app/src/state/messages.test.ts` بدّل أول سطر:
```ts
import { SyncFileTooLargeError } from '@engaz/data';
```
بـ:
```ts
import { NoLocalDeviceError, SyncFileTooLargeError } from '@engaz/data';
```
وضيف في آخر الملف:
```ts

describe('an installation that never signed in (M1b final re-review, T13-m5)', () => {
  it('says there is nothing to export, from the catalog, on every screen', () => {
    expect(errorText(new NoLocalDeviceError())).toBe(t('state.noDeviceYet'));
    expect(loginErrorText(new NoLocalDeviceError())).toBe(t('state.noDeviceYet'));
  });
});
```

`apps/app/src/stale/stale-paused.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { showStaleWarning } from './stale';

describe('the stale warning while sync is paused (M1b final re-review)', () => {
  it('shows only for a stale device whose sync is not paused: the paused banner already says why and what to do', () => {
    expect([showStaleWarning(true, false), showStaleWarning(true, true), showStaleWarning(false, false), showStaleWarning(false, true)]).toEqual([true, false, false, false]);
  });
});
```

`apps/app/src/sync-files/errors.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asSyncFileError, SyncFileError } from './errors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a sync-file failure keeps its cause (M1b T13-m1)', () => {
  it('passes a SyncFileError through, and warns the cause of anything else before it maps it to the catalog', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const known = new SyncFileError('syncFiles.shareUnavailable');
    expect(asSyncFileError(known, 'syncFiles.copyFailed')).toBe(known);
    expect(warn).not.toHaveBeenCalled();
    const disk = new Error('ENOSPC: no space left on device');
    const mapped = asSyncFileError(disk, 'syncFiles.copyFailed');
    expect([mapped instanceof SyncFileError, mapped.key]).toEqual([true, 'syncFiles.copyFailed']);
    expect(warn).toHaveBeenCalledWith('ENGAZ: syncFiles.copyFailed', disk);
  });
});
```

في `packages/data/test/vouchers.test.ts` بدّل:
```ts
  InvalidVoucherError,
  NotDraftError,
```
بـ:
```ts
  InvalidVoucherError,
  isPeriodClosed,
  NotDraftError,
```
وبدّل:
```ts
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });
```
بـ:
```ts
    const id = await createDraftVoucher(db, { ...voucherInput, docDate: '2026-10-15' });
    await expect(finalizeVoucher(db, id)).rejects.toBeInstanceOf(PeriodClosedError);
  });

  it('reads a closed period the same way for the voucher screen and for finalize (M1b T15-m5)', async () => {
    const opened = await openRegisteredDb();
    db = opened;
    await opened.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 10, 'closed']);
    await opened.execute('INSERT INTO periods (id, company_id, year, month, status) VALUES (?, ?, ?, ?, ?)', [newId(), DEV_COMPANY_ID, 2026, 11, 'open']);
    const closed = await Promise.all([10, 11, 12].map((month) => isPeriodClosed(opened, DEV_COMPANY_ID, 2026, month)));
    expect(closed).toEqual([true, false, false]);
  });
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run:
```bash
pnpm --filter @engaz/i18n exec vitest run src/translate-fallback.test.ts
pnpm --filter @engaz/ui exec vitest run src/status-contrast.test.ts
pnpm --filter @engaz/app exec vitest run src/state/sync-block.test.ts src/state/messages.test.ts src/stale/stale-paused.test.ts src/sync-files/errors.test.ts
pnpm --filter @engaz/data exec vitest run test/vouchers.test.ts
```
Expected: FAIL: i18n `TypeError: Cannot read properties of undefined (reading 'replace')`؛ ui `blendOver is not a function` (وبعد ما يتكتب: `light ok on #edf0f4: expected 4.19… to be greater than or equal to 4.5`)؛ app `Cannot find module './sync-block'`، و`NoLocalDeviceError` مش متصدّر، و`showStaleWarning is not a function`، و`asSyncFileError is not a function`؛ data `isPeriodClosed is not a function`.

- [ ] **Step 3: اكتب الكود**

في `packages/i18n/src/translate.ts` بدّل:
```ts
export function createTranslator(language: Language): Translate {
  const catalog = CATALOGS[language];
  return (key, params) => interpolate(catalog[key], params);
}
```
بـ:
```ts
/**
 * M1b final review m3: a key built from synced data (a status or a cash-box kind that a newer server added) must not
 * crash an older device: the Arabic source text if only English lacks it, else the key itself.
 */
export function createTranslator(language: Language): Translate {
  const catalog: Readonly<Record<string, string>> = CATALOGS[language];
  const source: Readonly<Record<string, string>> = CATALOGS.ar;
  return (key, params) => interpolate(catalog[key] ?? source[key] ?? key, params);
}
```

في `packages/i18n/src/messages/ar.ts` امسح السطرين:
```ts
  'state.block.revoked': 'الجهاز ده اتلغى من الإدارة. شغلك المحلي محفوظ على الجهاز. صدّر ملف مزامنة وابعته للمحاسب.',
```
```ts
  'state.block.disabled': 'الحساب ده اتوقف. شغلك المحلي محفوظ على الجهاز. صدّر ملف مزامنة وابعته للمحاسب.',
```
وقبل `} as const satisfies Record<string, string>;` ضيف:
```ts
  // M1c-1 Task 9
  'state.noDeviceYet': 'الجهاز ده لسه ماسجّلش دخول على السيرفر، فمفيش شغل يتصدّر.',
```
وبدّل (قرار D3: المستخدم المتوقف بيصدّر، وبيمسح بس لو الحساب فضل متوقف):
```ts
  'state.blocked.disabled': 'الحساب ده اتوقف وبيانات الجهاز لسه عليه. صدّر الشغل اللي ماترفعش في ملف مزامنة وابعته للمحاسب، وبعدين امسح بيانات الجهاز.',
```
بـ:
```ts
  'state.blocked.disabled': 'الحساب ده متوقف، وشغلك المحلي محفوظ على الجهاز. صدّر شغلك في ملف مزامنة وابعته للمحاسب. لو الحساب فضل متوقف، امسح بيانات الجهاز.',
```

في `packages/i18n/src/messages/en.ts` امسح السطرين:
```ts
  'state.block.revoked': 'This device was revoked by the administration. Your local work is kept on this device. Export a sync file and send it to the accountant.',
```
```ts
  'state.block.disabled': 'This account was disabled. Your local work is kept on this device. Export a sync file and send it to the accountant.',
```
وقبل `};` الأخير ضيف:
```ts
  // M1c-1 Task 9
  'state.noDeviceYet': 'This device has not signed in to the server yet, so there is no work to export.',
```
وبدّل (قرار D3):
```ts
  'state.blocked.disabled': 'This account was disabled and the device data is still on it. Export the work that was not uploaded to a sync file, send it to the accountant, then erase this device.',
```
بـ:
```ts
  'state.blocked.disabled': 'This account is disabled, and your local work is kept on this device. Export your work to a sync file and send it to the accountant. If the account stays disabled, erase this device.',
```

في `packages/ui/src/tokens.ts` (الثيم الفاتح بس) بدّل:
```ts
      ok: { fg: '#047857', bg: 'rgba(5,150,105,.12)' },
```
بـ:
```ts
      ok: { fg: '#03694c', bg: 'rgba(5,150,105,.12)' },
```
وبدّل:
```ts
      done: { fg: '#047857', bg: 'rgba(16,185,129,.1)' },
      danger: { fg: '#c81e1e', bg: 'rgba(200,30,30,.1)' },
```
بـ:
```ts
      done: { fg: '#03694c', bg: 'rgba(16,185,129,.1)' },
      danger: { fg: '#b91c1c', bg: 'rgba(200,30,30,.1)' },
```

في آخر `packages/ui/src/color.ts` ضيف:
```ts

/** The opaque color an rgba() fill shows over an opaque #rrggbb surface: how a tinted pill really looks (M1b m4). */
export function blendOver(rgba: string, base: string): string {
  const match = /^rgba\((\d{1,3}),(\d{1,3}),(\d{1,3}),([\d.]+)\)$/.exec(rgba.replace(/\s+/g, ''));
  if (!match) throw new Error(`Not an rgba() color: ${rgba}`);
  const baseMatch = /^#([0-9a-f]{6})$/i.exec(base);
  if (!baseMatch) throw new Error(`Not a #rrggbb color: ${base}`);
  const [, r = '0', g = '0', b = '0', a = '1'] = match;
  const alpha = Number(a);
  const under = parseInt(baseMatch[1] ?? '000000', 16);
  const below = [(under >> 16) & 255, (under >> 8) & 255, under & 255];
  const mixed = [r, g, b].map((value, index) => Math.round(Number(value) * alpha + (below[index] ?? 0) * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
```

`apps/app/src/state/sync-block.ts`:
```ts
import type { AuthFailure } from '@engaz/data';
import type { MessageKey } from '@engaz/i18n';

/** Why sync waits while local work goes on behind the PIN (M1a local-work rule). */
export type SyncBlockKind = 'expired' | 'unknown' | 'revoked' | 'disabled';

export function syncBlockKindOf(failure: AuthFailure): SyncBlockKind {
  switch (failure.kind) {
    case 'device_revoked':
      return 'revoked';
    case 'device_unknown':
      return 'unknown';
    case 'signed_out':
      return failure.reason === 'user_disabled' ? 'disabled' : 'expired';
  }
}

/**
 * M1b final re-review + D3: the password login is a way on for an expired session (it resumes as the same device), for
 * an unknown device (the login screen's guarded wipe registers a new one), and for a disabled user: while the account
 * stays disabled it brings the same refusal back, and once the owner enables it again it resumes as the same device,
 * with no wipe. Only a device revoked without wipe never gets past it (the re-review's dead end): that one sees the
 * export and how to erase the device instead.
 */
export function canPasswordLogin(kind: SyncBlockKind | null): boolean {
  return kind !== null && kind !== 'revoked';
}

export const SYNC_BLOCK_TEXT: Readonly<Record<SyncBlockKind, MessageKey>> = {
  expired: 'state.block.expired',
  unknown: 'state.block.unknown',
  revoked: 'state.blocked.revoked',
  disabled: 'state.blocked.disabled',
};
```

في `apps/app/src/state/types.ts` بدّل:
```ts
import type { TokenManager } from '@engaz/data';
```
بـ:
```ts
import type { TokenManager } from '@engaz/data';
import type { SyncBlockKind } from './sync-block';
```
وبدّل:
```ts
  /** Why sync is paused while local work goes on behind the PIN (expired session, revoked device, disabled user, unknown device). */
  syncBlock: string | null;
```
بـ:
```ts
  /** Why sync is paused while local work goes on behind the PIN (expired session, revoked device, disabled user, unknown device). */
  syncBlock: string | null;
  /** The same reason as a kind (M1b re-review): decides whether the password login is offered. */
  syncBlockKind: SyncBlockKind | null;
```

في `apps/app/src/state/messages.ts` بدّل أول سطر:
```ts
import { ApiError, EXPORT_OP_LIMIT, PendingWorkError, SyncFileTooLargeError, type AuthFailure } from '@engaz/data';
```
بـ:
```ts
import { ApiError, EXPORT_OP_LIMIT, NoLocalDeviceError, PendingWorkError, SyncFileTooLargeError } from '@engaz/data';
```
وبدّل:
```ts
import { LocalWorkKeptError } from './types';
```
بـ:
```ts
import { SYNC_BLOCK_TEXT, type SyncBlockKind } from './sync-block';
import { LocalWorkKeptError } from './types';
```
وبدّل:
```ts
  if (cause instanceof SyncFileTooLargeError) return t('syncFiles.tooManyOps', { max: formatCount(EXPORT_OP_LIMIT) });
  return cause instanceof Error ? cause.message : String(cause);
```
بـ:
```ts
  if (cause instanceof SyncFileTooLargeError) return t('syncFiles.tooManyOps', { max: formatCount(EXPORT_OP_LIMIT) });
  // M1b re-review: an export on an installation that never signed in (the login screen of a fresh install).
  if (cause instanceof NoLocalDeviceError) return t('state.noDeviceYet');
  return cause instanceof Error ? cause.message : String(cause);
```
وبدّل:
```ts
/** What the home screen says while sync waits; local work goes on (local-work rule). */
export function syncBlockText(failure: AuthFailure): string {
  switch (failure.kind) {
    case 'device_revoked':
      return t('state.block.revoked');
    case 'device_unknown':
      return t('state.block.unknown');
    case 'signed_out':
      return failure.reason === 'user_disabled' ? t('state.block.disabled') : t('state.block.expired');
  }
}
```
بـ:
```ts
/** What the paused-sync banner says; local work goes on (local-work rule). Made at render, so it follows the language. */
export function syncBlockText(kind: SyncBlockKind): string {
  return t(SYNC_BLOCK_TEXT[kind]);
}
```

في `apps/app/src/state/AppProvider.tsx`:

بعد `import { escrowKeysFrom, openEscrowCopy, shouldWriteEscrowAfterLogin, type EscrowKeys } from './escrow';` ضيف:
```tsx
import { syncBlockKindOf, type SyncBlockKind } from './sync-block';
```
بدّل:
```tsx
  const [syncBlock, setSyncBlock] = useState<string | null>(null);
```
بـ:
```tsx
  const [blockKind, setBlockKind] = useState<SyncBlockKind | null>(null);
```
بدّل (في `start`):
```tsx
    setTokens(manager);
    setSyncBlock(null);
```
بـ:
```tsx
    setTokens(manager);
    setBlockKind(null);
```
بدّل (في `handleFailure`):
```tsx
    setSyncBlock(syncBlockText(failure));
```
بـ:
```tsx
    setBlockKind(syncBlockKindOf(failure));
```
بدّل (في `resetSession`):
```tsx
    setTokens(null);
    setSyncBlock(null);
    setUploadRefused(null);
  }
```
بـ:
```tsx
    setTokens(null);
    setBlockKind(null);
    setUploadRefused(null);
  }
```
بدّل (في `login`):
```tsx
          setSyncBlock(syncBlockText(error.code === 'device_revoked' ? { kind: 'device_revoked', wipe: false } : { kind: 'signed_out', reason: 'user_disabled' }));
```
بـ:
```tsx
          setBlockKind(error.code === 'device_revoked' ? 'revoked' : 'disabled');
```
وبدّل (في `value`):
```tsx
    syncBlock,
    uploadRefused,
    canResume: syncBlock !== null && db !== null,
```
بـ:
```tsx
    syncBlock: blockKind === null ? null : syncBlockText(blockKind),
    syncBlockKind: blockKind,
    uploadRefused,
    canResume: blockKind !== null && db !== null,
```
وبدّل:
```tsx
    reauthenticate: () => setPhase({ name: 'login', message: syncBlock ?? undefined }),
```
بـ:
```tsx
    reauthenticate: () => setPhase({ name: 'login', message: blockKind === null ? undefined : syncBlockText(blockKind) }),
```

في `apps/app/src/shell/SyncBlockBanner.tsx` بدّل:
```tsx
import { createSingleFlight } from '../state/single-flight';
```
بـ:
```tsx
import { createSingleFlight } from '../state/single-flight';
import { canPasswordLogin } from '../state/sync-block';
```
وبدّل:
```tsx
        <Clay testID="sync-block-login" label={t('action.passwordLogin')} disabled={exporting} onPress={() => void flight(async () => app.reauthenticate())} />
```
بـ:
```tsx
        {canPasswordLogin(app.syncBlockKind) ? (
          <Clay testID="sync-block-login" label={t('action.passwordLogin')} disabled={exporting} onPress={() => void flight(async () => app.reauthenticate())} />
        ) : null}
```

في `apps/app/src/screens/ApprovalLimitsScreen.tsx` بدّل:
```tsx
import { createSingleFlight } from '../state/single-flight';
```
بـ:
```tsx
import { createSingleFlight } from '../state/single-flight';
import { canPasswordLogin } from '../state/sync-block';
```
وبدّل:
```tsx
      {app.syncBlock ? <Clay label={t('action.passwordLogin')} disabled={busy} onPress={() => void passwordLogin()} /> : null}
```
بـ:
```tsx
      {canPasswordLogin(app.syncBlockKind) ? <Clay label={t('action.passwordLogin')} disabled={busy} onPress={() => void passwordLogin()} /> : null}
```

في آخر `apps/app/src/stale/stale.ts` ضيف:
```ts

/**
 * M1b final re-review: while sync waits for a password login or an export (the paused-sync banner says so and offers
 * both), "connect the device to the internet" would be wrong: no stale card or banner until sync runs again.
 */
export function showStaleWarning(stale: boolean, syncPaused: boolean): boolean {
  return stale && !syncPaused;
}
```

في `apps/app/src/stale/StaleGate.tsx` بدّل:
```tsx
import { staleNotice } from './stale';
```
بـ:
```tsx
import { showStaleWarning, staleNotice } from './stale';
```
وبدّل:
```tsx
  const notice = staleNotice(status.lastSyncedAt ?? null, now);
  const stale = notice !== null;
```
بـ:
```tsx
  const notice = staleNotice(status.lastSyncedAt ?? null, now);
  const stale = notice !== null;
  const showStale = showStaleWarning(stale, app.syncBlock !== null);
```
وبدّل:
```tsx
  const cardUp = stale && !dismissed;
```
بـ:
```tsx
  const cardUp = showStale && !dismissed;
```
وبدّل:
```tsx
      {!stale ? null : dismissed ? (
```
بـ:
```tsx
      {!showStale ? null : dismissed ? (
```

في `apps/app/src/theme/AppTheme.tsx` بدّل:
```tsx
      async setThemePref(pref) {
        setTheme(pref);
        await writePref('theme', pref);
      },
      async setLitePref(pref) {
        setLite(pref);
        await writePref('lite', pref);
      },
```
بـ:
```tsx
      // M1b T14-m2: the choice applies now even if the device refuses to store it, and these promises never reject.
      async setThemePref(pref) {
        setTheme(pref);
        await writePref('theme', pref).catch((cause: unknown) => console.warn('ENGAZ: the theme choice was not saved', cause));
      },
      async setLitePref(pref) {
        setLite(pref);
        await writePref('lite', pref).catch((cause: unknown) => console.warn('ENGAZ: the light-mode choice was not saved', cause));
      },
```

في `packages/data/src/device.ts` بدّل:
```ts
export async function requireLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const device = await getLocalDevice(db);
  if (!device) throw new Error('This installation has no registered device yet');
  return device;
}
```
بـ:
```ts
/** M1b final re-review: an export on an installation that never signed in; the screens show it from the catalog. */
export class NoLocalDeviceError extends Error {
  override name = 'NoLocalDeviceError';

  constructor() {
    super('This installation has no registered device yet');
  }
}

export async function requireLocalDevice(db: AbstractPowerSyncDatabase): Promise<LocalDevice> {
  const device = await getLocalDevice(db);
  if (!device) throw new NoLocalDeviceError();
  return device;
}
```

في آخر `apps/app/src/sync-files/errors.ts` ضيف:
```ts

/**
 * M1b T13-m1: maps an unexpected failure to the catalog message the screen shows, and warns the original cause first,
 * so the reason a file could not be written, shared or read is not lost. A SyncFileError passes through as it is.
 */
export function asSyncFileError(cause: unknown, key: MessageKey): SyncFileError {
  if (cause instanceof SyncFileError) return cause;
  console.warn(`ENGAZ: ${key}`, cause);
  return new SyncFileError(key);
}
```

في `apps/app/src/sync-files/copy.native.ts` بدّل:
```ts
import { SyncFileError } from './errors';
```
بـ:
```ts
import { asSyncFileError } from './errors';
```
وبدّل:
```ts
  } catch {
    // The export must fail: without its copy on the device it would hold nothing the user can keep.
    throw new SyncFileError('syncFiles.copyFailed');
  }
```
بـ:
```ts
  } catch (cause) {
    // The export must fail: without its copy on the device it would hold nothing the user can keep.
    throw asSyncFileError(cause, 'syncFiles.copyFailed');
  }
```

في `apps/app/src/sync-files/pick.native.ts` بدّل:
```ts
import { SyncFileError } from './errors';
```
بـ:
```ts
import { asSyncFileError, SyncFileError } from './errors';
```
وبدّل:
```ts
  } catch (cause) {
    if (cause instanceof SyncFileError) throw cause;
    throw new SyncFileError('syncFiles.unreadable');
```
بـ:
```ts
  } catch (cause) {
    throw asSyncFileError(cause, 'syncFiles.unreadable');
```

في `apps/app/src/sync-files/pick.web.ts` بدّل:
```ts
import { SyncFileError } from './errors';
```
بـ:
```ts
import { asSyncFileError, SyncFileError } from './errors';
```
وبدّل:
```ts
        () => reject(new SyncFileError('syncFiles.unreadable')),
```
بـ:
```ts
        (cause: unknown) => reject(asSyncFileError(cause, 'syncFiles.unreadable')),
```

في `apps/app/src/sync-files/backups.native.ts` بدّل:
```ts
import { SyncFileError } from './errors';
```
بـ:
```ts
import { asSyncFileError, SyncFileError } from './errors';
```
وبدّل:
```ts
    throw cause instanceof SyncFileError ? cause : new SyncFileError('syncFiles.shareUnavailable');
```
بـ:
```ts
    throw asSyncFileError(cause, 'syncFiles.shareUnavailable');
```
وبدّل:
```ts
    throw cause instanceof SyncFileError ? cause : new SyncFileError('syncFiles.deleteFailed');
```
بـ:
```ts
    throw asSyncFileError(cause, 'syncFiles.deleteFailed');
```

في `packages/data/src/vouchers.ts` بدّل:
```ts
/** Gives the draft its official number and posts its entry, all in one local transaction. */
```
بـ:
```ts
/** M1b T15-m5: the one closed-period rule on the device, for the voucher screen and for finalizeVoucher. */
export async function isPeriodClosed(db: Pick<Transaction, 'getOptional'>, companyId: string, year: number, month: number): Promise<boolean> {
  const period = await db.getOptional<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [companyId, year, month]);
  return period?.status === 'closed';
}

/** Gives the draft its official number and posts its entry, all in one local transaction. */
```
وبدّل:
```ts
    const period = await tx.getOptional<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [
      voucher.company_id,
      year,
      month,
    ]);
    if (period?.status === 'closed') throw new PeriodClosedError(`Period ${year}-${month} is closed`);
```
بـ:
```ts
    if (await isPeriodClosed(tx, voucher.company_id, year, month)) throw new PeriodClosedError(`Period ${year}-${month} is closed`);
```

في `apps/app/app/vouchers.tsx` بدّل:
```tsx
  getLocalPrincipal,
  InvalidVoucherError,
```
بـ:
```tsx
  getLocalPrincipal,
  InvalidVoucherError,
  isPeriodClosed,
```
وبدّل:
```tsx
          isPeriodClosed: async (companyId, year, month) => {
            const rows = await db.getAll<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [companyId, year, month]);
            return rows[0]?.status === 'closed';
          },
```
بـ:
```tsx
          isPeriodClosed: (companyId, year, month) => isPeriodClosed(db, companyId, year, month),
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: i18n `87 passed` (اختبار التطابق بين القاموسين بيعدّي: المفتاحين اتشالوا من الاتنين، والجديد اتضاف للاتنين، و`state.blocked.disabled` اتغيّر في الاتنين)، ui `15 passed` (12 + 3)، app `99 passed` (93 + 3 + 1 + 1 + 1)، data `119 passed` (118 + 1). `git grep -n "state.block.revoked\|state.block.disabled" -- apps packages` مابيطلّعش حاجة.

- [ ] **Step 5: Commit**

```bash
git add packages/i18n packages/ui packages/data apps/app
git commit -m "fix(app): t() never throws, readable light status pills, the paused banner by kind (D3), no stale card while paused, fresh-install export text, sync-file failures keep their cause, one closed-period rule"
git push
```

---
### Task 10: قرارات المسح في ملف صافي مختبَر (I2)، وT11-m6 وT11-m7

**Files:**
- Create: `apps/app/src/state/wipe-flow.ts`، `apps/app/src/state/wipe-flow.test.ts`
- Modify: `apps/app/src/state/clear-for-wipe.ts`، `apps/app/src/state/AppProvider.tsx`

**Interfaces:**
- Consumes: `failsOpen`، `forgetAfterFailedWipe`، `WipeClearance` (`wipe-rules.ts`، M1b)؛ `getSession`، `wipeLocalData`، `PendingWorkError` (`@engaz/data`).
- Produces:
  - `decideClearance(steps: ClearanceSteps): Promise<WipeClearance | null>`: قاعدة "الشغل المحلي مابيضيعش" لكل مسح غير A6 (العدّ، التصدير الأول، الموافقة الصريحة، العدّ تاني). `clearForWipe(opened, why)` بقى بيوصّل الحاجات الحقيقية بيها بس.
  - `clearLocalData(steps: WipeSteps, clearance: WipeClearance): Promise<void>`: المسح نفسه وكل قرارات فشله (PendingWorkError، A6، البيانات اللي ماتتقريش، "انسى البيانات" بشرط m6). بيخلص لما المفتاح يقدر يتشال، وبيرمي (بعد ما يرجّع المزامنة) لما المفتاح لازم يفضل. `runWipe` في `AppProvider` بقى بيستخدمه.
  - T11-m6 (مراجعة الخطة m8): الرجوع للمزامنة بعد مسح فشل بيحصل بس لو صف الجلسة لسه موجود في الداتابيز: `WipeSteps.hasSession()`، والقرار جوه `clearLocalData` ومتختبر.
  - T11-m7: `afterOpen` بيفحص تاني قبل `start()` إن مفيش مسح بدأ وإن الداتابيز هي نفسها. السطر ده جوه الـ provider ومالوش اختبار آلي (السبب في المؤجلات تحت).
  - مراجعة M1b النهائية I2: كل فرع في `wipe-flow.ts` متغطي باختبار وحدة؛ ومسارات المستخدم الكاملة (C1، والخروج بشغل معلّق) في E2E في Task 16.
  - app: 99 → 110.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/app/src/state/wipe-flow.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { clearLocalData, decideClearance, type ClearanceSteps, type WipeSteps } from './wipe-flow';

class PendingWork extends Error {}

function clearanceSteps(overrides: Partial<ClearanceSteps> = {}): ClearanceSteps {
  return {
    countPending: async () => 0,
    askWipeLocked: async () => true,
    askExportFirst: async () => true,
    exportFile: async () => 3,
    askSentThenWipe: async () => true,
    countNow: async () => 3,
    countChanged: (exported, now) => new Error(`changed ${exported} -> ${now}`),
    ...overrides,
  };
}

/**
 * counts: the answers of countPending, one per call (the last one repeats); null: the queue could not be read.
 * session: whether the session row is still there after the failure (T11-m6).
 */
function wipeSteps(failure: unknown, counts: (number | null)[] = [0], confirm = true, session = true): WipeSteps & { reconnected: number; asked: number } {
  let call = 0;
  const steps = {
    reconnected: 0,
    asked: 0,
    wipeLocal: async () => {
      if (failure !== undefined) throw failure;
    },
    isPendingWork: (cause: unknown) => cause instanceof PendingWork,
    countPending: async () => counts[Math.min(call++, counts.length - 1)] ?? null,
    confirmForget: async () => {
      steps.asked += 1;
      return confirm;
    },
    hasSession: async () => session,
    reconnect: async () => {
      steps.reconnected += 1;
    },
  };
  return steps;
}

describe('clearance before a wipe (final review I2: the local-work rule)', () => {
  it('goes ahead without a question when nothing waits', async () => {
    const askExportFirst = vi.fn(async () => true);
    expect(await decideClearance(clearanceSteps({ askExportFirst }))).toEqual({ discardPending: false });
    expect(askExportFirst).not.toHaveBeenCalled();
  });

  it('exports first, asks a second time, counts again, and lets only the exported ops go', async () => {
    expect(await decideClearance(clearanceSteps({ countPending: async () => 3 }))).toEqual({ discardPending: true, expectedPending: 3 });
  });

  it('keeps everything when the user does not export, or does not confirm after the export', async () => {
    const exportFile = vi.fn(async () => 3);
    expect(await decideClearance(clearanceSteps({ countPending: async () => 3, askExportFirst: async () => false, exportFile }))).toBeNull();
    expect(exportFile).not.toHaveBeenCalled();
    expect(await decideClearance(clearanceSteps({ countPending: async () => 3, askSentThenWipe: async () => false }))).toBeNull();
  });

  it('stops when an op was written between the export and the second yes', async () => {
    await expect(decideClearance(clearanceSteps({ countPending: async () => 3, countNow: async () => 4 }))).rejects.toThrow('changed 3 -> 4');
  });

  it('asks before losing data nobody can read, and keeps it on a no', async () => {
    expect(await decideClearance(clearanceSteps({ countPending: async () => null }))).toEqual({ discardPending: false, unreadable: true });
    expect(await decideClearance(clearanceSteps({ countPending: async () => null, askWipeLocked: async () => false }))).toBeNull();
  });
});

describe('a wipe that fails (final review M1, review m6, T11-m6)', () => {
  it('lets the key go after a clean wipe, with no reconnect', async () => {
    const steps = wipeSteps(undefined);
    await clearLocalData(steps, { discardPending: false });
    expect(steps.reconnected).toBe(0);
  });

  it('keeps the key and reconnects when an op was written after the count', async () => {
    const steps = wipeSteps(new PendingWork('1 pending'));
    await expect(clearLocalData(steps, { discardPending: true, expectedPending: 2 })).rejects.toThrow('1 pending');
    expect([steps.reconnected, steps.asked]).toEqual([1, 0]);
  });

  it("goes on after any other failure only for the owner's revoke + wipe or a confirmed unreadable wipe", async () => {
    for (const clearance of [{ discardPending: true }, { discardPending: false, unreadable: true }]) {
      const steps = wipeSteps(new Error('disk'), [5]);
      await clearLocalData(steps, clearance);
      expect([steps.reconnected, steps.asked]).toEqual([0, 0]);
    }
  });

  it('offers "forget the data" only with a queue that was read and is empty, and checks it again after the yes', async () => {
    const forgotten = wipeSteps(new Error('disk'), [0, 0]);
    await clearLocalData(forgotten, { discardPending: false });
    expect([forgotten.reconnected, forgotten.asked]).toEqual([0, 1]);
    for (const counts of [[3], [null], [0, 2]]) {
      const kept = wipeSteps(new Error('disk'), counts);
      await expect(clearLocalData(kept, { discardPending: false })).rejects.toThrow('disk');
      expect(kept.reconnected).toBe(1);
    }
  });

  it('keeps the key on a no, and after an export-then-wipe that failed with ops still queued', async () => {
    const no = wipeSteps(new Error('disk'), [0], false);
    await expect(clearLocalData(no, { discardPending: false })).rejects.toThrow('disk');
    expect([no.reconnected, no.asked]).toEqual([1, 1]);
    const exported = wipeSteps(new Error('disk'), [3]);
    await expect(clearLocalData(exported, { discardPending: true, expectedPending: 3 })).rejects.toThrow('disk');
    expect([exported.reconnected, exported.asked]).toEqual([1, 0]);
  });

  it('does not sync again when the failed clear already removed the session row (T11-m6)', async () => {
    const steps = wipeSteps(new Error('disk'), [3], true, false);
    await expect(clearLocalData(steps, { discardPending: false })).rejects.toThrow('disk');
    expect([steps.reconnected, steps.asked]).toEqual([0, 0]);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/app exec vitest run src/state/wipe-flow.test.ts`
Expected: FAIL: `Cannot find module './wipe-flow'`.

- [ ] **Step 3: اكتب الكود**

`apps/app/src/state/wipe-flow.ts`:
```ts
import { failsOpen, forgetAfterFailedWipe, type WipeClearance } from './wipe-rules';

/** What decideClearance needs from the app: the counts, the questions and the export (injected, final review I2). */
export interface ClearanceSteps {
  /** null: the database is locked (web PIN lockout) or unreadable, so nobody can count what is inside. */
  countPending(): Promise<number | null>;
  askWipeLocked(): Promise<boolean>;
  askExportFirst(pending: number): Promise<boolean>;
  /** Writes the sync file (a copy stays on the device) and returns how many ops it holds. */
  exportFile(): Promise<number>;
  askSentThenWipe(exported: number): Promise<boolean>;
  countNow(): Promise<number>;
  countChanged(exported: number, now: number): Error;
}

/**
 * The binding rule "local work is never lost", for every wipe except the owner's revoke + wipe (A6). Nothing pending:
 * go ahead (the wipe still refuses an op written after this count). Work pending: export first, a second and explicit
 * yes, then count again, and only the exported ops may go. Locked or unreadable: only an explicit choice after a
 * warning. null: keep everything.
 */
export async function decideClearance(steps: ClearanceSteps): Promise<WipeClearance | null> {
  const pending = await steps.countPending();
  if (pending === null) return (await steps.askWipeLocked()) ? { discardPending: false, unreadable: true } : null;
  if (pending === 0) return { discardPending: false };
  if (!(await steps.askExportFirst(pending))) return null;
  const exported = await steps.exportFile();
  if (!(await steps.askSentThenWipe(exported))) return null;
  const now = await steps.countNow();
  if (now !== exported) throw steps.countChanged(exported, now);
  return { discardPending: true, expectedPending: exported };
}

/** What clearLocalData needs: the wipe itself and the ways back when it fails. */
export interface WipeSteps {
  wipeLocal(clearance: WipeClearance): Promise<void>;
  isPendingWork(cause: unknown): boolean;
  countPending(): Promise<number | null>;
  confirmForget(cause: unknown): Promise<boolean>;
  /** M1b T11-m6: whether the session row is still there; a failed clear may already have removed it. */
  hasSession(): Promise<boolean>;
  /** Sync again after a failed wipe disconnected it (a no-op while sync is paused). */
  reconnect(): Promise<void>;
}

/**
 * M1b T11-m6: sync again only while the session row is there. With it gone, syncing would download with the old
 * in-memory token into a database that names no device.
 */
async function reconnectWithSession(steps: WipeSteps): Promise<void> {
  if (await steps.hasSession().catch(() => false)) await steps.reconnect();
}

/**
 * Clears the local data. Resolves when the database key may go; throws, after reconnecting sync, when it must stay:
 * - an op written after the count (PendingWorkError): the key stays, and the op uploads or is exported;
 * - any other failure: only A6 or a confirmed wipe of unreadable data goes on (final review M1); otherwise, with an
 *   upload queue that was read and is empty, an explicit "forget the data on this device" goes on (review m6).
 */
export async function clearLocalData(steps: WipeSteps, clearance: WipeClearance): Promise<void> {
  try {
    await steps.wipeLocal(clearance);
    return;
  } catch (cause) {
    if (steps.isPendingWork(cause)) {
      await reconnectWithSession(steps);
      throw cause;
    }
    if (failsOpen(clearance)) return;
    const forget = await forgetAfterFailedWipe(() => steps.countPending(), () => steps.confirmForget(cause));
    if (forget && failsOpen(forget)) return;
    await reconnectWithSession(steps);
    throw cause;
  }
}
```

`apps/app/src/state/clear-for-wipe.ts` (الملف كله):
```ts
import type { AbstractPowerSyncDatabase } from '@powersync/common';
import { ask } from '../ask';
import { t } from '../i18n/runtime';
import { saveSyncFile } from '../sync-files/export';
import { decideClearance } from './wipe-flow';
import type { WipeClearance } from './wipe-rules';

/** null: the database is locked (web PIN lockout) or unreadable (the error screen), so nobody can count what is inside. */
export async function countPending(opened: AbstractPowerSyncDatabase | null): Promise<number | null> {
  if (!opened) return null;
  return opened.getUploadQueueStats().then(
    (stats) => stats.count,
    () => null,
  );
}

/**
 * Every wipe except the owner's revoke + wipe (A6) comes through here. The decisions are in wipe-flow.ts
 * (decideClearance, unit-tested); this only connects them to the real database, dialogs and export.
 */
export async function clearForWipe(opened: AbstractPowerSyncDatabase | null, why: string): Promise<WipeClearance | null> {
  const open = (): AbstractPowerSyncDatabase => {
    if (!opened) throw new Error(t('state.dbNotOpen'));
    return opened;
  };
  return decideClearance({
    countPending: () => countPending(opened),
    askWipeLocked: () => ask(t('state.lockedTitle'), t('state.lockedBody', { why }), t('state.wipeForever')),
    askExportFirst: (pending) => ask(t('state.unsentTitle'), t('state.unsentBody', { why, count: pending }), t('state.exportSyncFile')),
    exportFile: async () => saveSyncFile(open()),
    askSentThenWipe: (exported) => ask(t('state.exportedTitle', { count: exported }), t('state.exportedBody'), t('state.sentWipe')),
    countNow: async () => (await open().getUploadQueueStats()).count,
    countChanged: (exported, now) => new Error(t('state.countChanged', { exported, now })),
  });
}
```

في `apps/app/src/state/AppProvider.tsx`:

بدّل:
```tsx
import { covers, failsOpen, forgetAfterFailedWipe, type WipeClearance } from './wipe-rules';
```
بـ:
```tsx
import { clearLocalData } from './wipe-flow';
import { covers, type WipeClearance } from './wipe-rules';
```

بدّل:
```tsx
      setPhase({ name: 'blocked', message: t('state.serverChangedBlocked', { server: session.apiUrl, count: pending }) });
      return;
    }
    await start(opened);
  }
```
بـ:
```tsx
      setPhase({ name: 'blocked', message: t('state.serverChangedBlocked', { server: session.apiUrl, count: pending }) });
      return;
    }
    // M1b T11-m7: the checks above awaited the database; a wipe that started meanwhile, or a newer database, owns it now.
    if (wiping.current || dbRef.current !== opened) return;
    await start(opened);
  }
```

بدّل:
```tsx
    const current = dbRef.current;
    if (current) {
      try {
        await wipeLocalData(current, clearance);
      } catch (cause) {
        if (cause instanceof PendingWorkError) {
          // Local work is never lost: the wipe stops and the key stays. A late refusal leaves sync disconnected, so
          // reconnect: the new op uploads, or the user exports it from the message this error shows.
          reconnect(current);
          throw cause;
        }
        // Final review M1: only A6, or a confirmed wipe of unreadable data, goes on and drops the key after a failure.
        if (!failsOpen(clearance)) {
          // Review m6 (owner, round 2): this wipe would fail the same way on every try. Only with an upload queue that
          // was read and is empty, an explicit "forget" gives the unreadable clearance, which fails open the same way.
          // Work queued or a queue nobody can read: no question, the key stays, and the screen shows why.
          const forget = await forgetAfterFailedWipe(
            () => countPending(current),
            () => ask(t('state.forgetTitle'), t('state.forgetBody', { reason: errorText(cause) }), t('state.forgetConfirm')),
          );
          if (!forget || !failsOpen(forget)) {
            // The key stays, and so does the work wipeLocalData disconnected: same reconnect as above.
            reconnect(current);
            throw cause;
          }
        }
      }
      setPhase({ name: 'booting' });
      await current.close().catch(() => undefined);
    }
```
بـ:
```tsx
    const current = dbRef.current;
    if (current) {
      // Final review I2: every decision after a failed wipe lives in clearLocalData (wipe-flow.ts) and is unit-tested.
      await clearLocalData(
        {
          wipeLocal: (granted) => wipeLocalData(current, granted),
          isPendingWork: (cause) => cause instanceof PendingWorkError,
          countPending: () => countPending(current),
          confirmForget: (cause) => ask(t('state.forgetTitle'), t('state.forgetBody', { reason: errorText(cause) }), t('state.forgetConfirm')),
          // M1b T11-m6: clearLocalData syncs again only while the session row is still there.
          hasSession: async () => (await getSession(current)) !== null,
          reconnect: async () => reconnect(current),
        },
        clearance,
      );
      setPhase({ name: 'booting' });
      await current.close().catch(() => undefined);
    }
```

- [ ] **Step 4: شغّل الاختبارات وفحص الويب القديم**

Run: `pnpm --filter @engaz/app test && pnpm typecheck && pnpm lint`
Expected: app `110 passed` (99 + 11)، وtypecheck والـ lint نضاف. السلوك على الشاشة ماتغيّرش؛ الإثبات من البداية للنهاية في Task 16 (`sign-out-export-wipe.mjs` وC1).

- [ ] **Step 5: Commit**

```bash
git add apps/app/src/state
git commit -m "refactor(app): wipe decisions in a tested pure module (I2); reconnect only with a session (T11-m6); recheck before start (T11-m7)"
git push
```

---

### Task 11: مفتاح SQLCipher (raw للداتابيز الجديدة)، و`allowBackup: false`، وkeychain الـ iOS، ومسح ملف الداتابيز القديم

**Files:**
- Create: `apps/app/src/db/key-format.ts`، `apps/app/src/db/key-format.test.ts`
- Modify: `apps/app/src/db/key.ts`، `apps/app/src/db/key.native.ts`، `apps/app/src/db/key.web.ts`، `apps/app/src/state/AppProvider.tsx`، `apps/app/app.json`

**Interfaces:**
- Consumes: `KeyVault` (M1a/M1b، و`rewrapEscrow` من Task 6)، و`ANDROID_DATABASE_PATH`/`IOS_LIBRARY_PATH` من `@op-engineering/op-sqlite` (op-sqlite 18.2.5 بيدي المفتاح لـ `sqlite3_key_v2`، وSQLCipher بيعامل `x'<64 hex>'` كمفتاح خام، اتشاف في `cpp/OPBridge.cpp` وقت كتابة الخطة).
- Produces:
  - `sqlcipherKey(hex: string, format: KeyFormat): string`، و`keyFormatOf(stored: string | null): KeyFormat`، و`databaseFileUris(dir: string, name: string): string[]` في `apps/app/src/db/key-format.ts`.
  - `KeyVault.databaseKey(key: string): Promise<string>`: native بيرجّع `x'<hex>'` لمفتاح معلّم `raw`، والـ hex زي ما هو لمفتاح من قبل M1c (قرار C3، من غير rekey)؛ الويب وElectron بيرجّعوا المفتاح زي ما هو (wa-sqlite).
  - SecureStore بـ `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` لكل اللي بيتكتب من M1c (قرار C13؛ مفيش iPhone عليه داتا قبل M1c).
  - `android.allowBackup: false` في `app.json` كقفل تاني (قرار C14). قواعد الباك أب بتاعة plugin الـ `expo-secure-store` (الافتراضي `configureAndroidBackup`) بتفضل زي ما هي: هي اللي مخلّية الداتابيز برا باك أب السحابة وبرا النقل لموبايل تاني، و`allowBackup: false` لوحده مابيمنعش النقل ده على API 31+ (مراجعة الخطة m17). Step 4 بيفحص إن مفيش `configureAndroidBackup: false`.
  - `destroy()` على native بيمسح ملف الداتابيز القديم وملفات الـ journal بتاعته (review R-M10).
  - الإثبات على Android (الداتابيز القديمة بتفتح، والملف القديم بيتمسح، والـ manifest) في Task 17.
  - app: 110 → 114.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/app/src/db/key-format.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { databaseFileUris, keyFormatOf, sqlcipherKey } from './key-format';

const HEX = 'ab'.repeat(32);

describe('SQLCipher key format (decision C3)', () => {
  it("gives SQLCipher a raw 256-bit key for a database made from M1c on, and the hex text as before for an older one", () => {
    expect(sqlcipherKey(HEX, 'raw')).toBe(`x'${HEX}'`);
    expect(sqlcipherKey(HEX, 'raw')).toHaveLength(67);
    expect(sqlcipherKey(HEX, 'passphrase')).toBe(HEX);
  });

  it('refuses anything but 64 lowercase hex characters', () => {
    expect(() => sqlcipherKey('AB'.repeat(32), 'raw')).toThrow();
    expect(() => sqlcipherKey('ab', 'passphrase')).toThrow();
  });

  it('reads a missing marker as the old passphrase format', () => {
    expect(keyFormatOf('raw')).toBe('raw');
    expect(keyFormatOf(null)).toBe('passphrase');
    expect(keyFormatOf('anything else')).toBe('passphrase');
  });

  it('lists a database file and its journals, and nothing for a name that is not a database of this app (R-M10)', () => {
    expect(databaseFileUris('/data/user/0/com.engaz.erp.dev/databases/', 'engaz-mx2k2s57.db')).toEqual([
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-wal',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-shm',
      'file:///data/user/0/com.engaz.erp.dev/databases/engaz-mx2k2s57.db-journal',
    ]);
    expect(databaseFileUris('file:///var/mobile/Library', 'engaz.db')[0]).toBe('file:///var/mobile/Library/engaz.db');
    expect(databaseFileUris('/data/x', '../shared_prefs/x.xml')).toEqual([]);
  });
});
```

- [ ] **Step 2: شغّله واتأكد إنه فاشل**

Run: `pnpm --filter @engaz/app exec vitest run src/db/key-format.test.ts`
Expected: FAIL: `Cannot find module './key-format'`.

- [ ] **Step 3: اكتب الكود**

`apps/app/src/db/key-format.ts`:
```ts
export type KeyFormat = 'raw' | 'passphrase';

const HEX_KEY = /^[0-9a-f]{64}$/;
const DATABASE_NAME = /^engaz(-[0-9a-z]+)?\.db$/;

/**
 * Decision C3: SQLCipher takes x'<64 hex>' as the raw 256-bit key and skips its PBKDF2 (256,000 rounds on every
 * connection open, a slow first screen on a weak site phone). The key is already 32 random bytes from the keychain, so
 * the KDF adds nothing. Databases keyed before M1c used the hex text as a passphrase and keep it: no rekey, ever.
 */
export function sqlcipherKey(hex: string, format: KeyFormat): string {
  if (!HEX_KEY.test(hex)) throw new Error('The database key must be 64 lowercase hex characters');
  return format === 'raw' ? `x'${hex}'` : hex;
}

/** A key saved before M1c has no marker: it stays a passphrase. */
export function keyFormatOf(stored: string | null): KeyFormat {
  return stored === 'raw' ? 'raw' : 'passphrase';
}

/** Review R-M10: a database file of this app and its journals, as file URIs; nothing for any other name. */
export function databaseFileUris(dir: string, name: string): string[] {
  if (!DATABASE_NAME.test(name)) return [];
  const base = dir.replace(/^file:\/\//, '').replace(/\/+$/, '');
  return ['', '-wal', '-shm', '-journal'].map((suffix) => `file://${base}/${name}${suffix}`);
}
```

في `apps/app/src/db/key.ts` بدّل:
```ts
  /** A new random key. Native stores it at once; web keeps it in memory until protectWithPin. */
  createKey(): Promise<string>;
```
بـ:
```ts
  /** A new random key. Native stores it at once; web keeps it in memory until protectWithPin. */
  createKey(): Promise<string>;
  /** Decision C3: the form the database opens with. Native: x'<hex>' for a key made from M1c on, else the hex text. Web: the key. */
  databaseKey(key: string): Promise<string>;
```
وبدّل:
```ts
  /** Forgets the key and switches to a new file name (A6). Web also deletes the old database file; native leaves it (unreadable without the key) until M1c (review R-M10). */
  destroy(): Promise<void>;
```
بـ:
```ts
  /** Forgets the key and switches to a new file name (A6), and deletes the old database file (web since M1a, native since M1c, review R-M10). */
  destroy(): Promise<void>;
```

`apps/app/src/db/key.native.ts` (الملف كله):
```ts
import { ANDROID_DATABASE_PATH, IOS_LIBRARY_PATH } from '@op-engineering/op-sqlite';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { PinKdfParams, UnwrapResult } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { KeyVault } from './key';
import { databaseFileUris, keyFormatOf, sqlcipherKey } from './key-format';

const KEY_NAME = 'engaz.db.key';
const DB_NAME = 'engaz.db.name';
/** Decision C3: 'raw' for a key made from M1c on; no marker for a key from before, which stays a passphrase. */
const KEY_FORMAT = 'engaz.db.keyformat';
/** Decision C13: readable only while the phone is unlocked, and never copied into a backup or onto another device. */
const SECURE: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/**
 * Hermes has no JIT, so the pure-JS argon2id is slow there. Measured on the engaz-test emulator (Android 17, dev build,
 * 2026-11-30): PIN_KDF (t=2, m=19456) took 14.6-15.9 s per derive; t=1 m=4096 1.5-1.8 s; t=1 m=1024 0.39-0.49 s.
 * A 15-second unlock at every cold start is not usable, so native uses t=1 m=1024. This is safe only because the hash
 * sits in local_auth inside the SQLCipher database, whose key is in the OS keychain: reading the hash already means
 * reading the data. The web wrap stays at PIN_KDF, since its blob is in plain localStorage.
 */
const NATIVE_PIN_KDF: PinKdfParams = { t: 1, m: 1_024, p: 1 };

let keyPromise: Promise<string> | undefined;

async function loadOrCreate(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  // The marker before the key: a raw key saved without it would be opened as a passphrase.
  await SecureStore.setItemAsync(KEY_FORMAT, 'raw', SECURE);
  await SecureStore.setItemAsync(KEY_NAME, key, SECURE);
  return key;
}

/** Review R-M10: the old file has no key any more; delete it and its journals (best effort, it is unreadable anyway). */
function deleteDatabaseFiles(name: string): void {
  const dir: string = Platform.OS === 'ios' ? IOS_LIBRARY_PATH : ANDROID_DATABASE_PATH;
  for (const uri of databaseFileUris(dir, name)) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // A leftover without its key is unreadable: nothing to do.
    }
  }
}

/**
 * Native: the key lives in the OS keychain (spec 5.12) and the PIN hash inside the encrypted database. A locked PIN
 * never touches the key (A5): an online password login unlocks the PIN, so there is no escrow copy here.
 */
export const keyVault: KeyVault = {
  pinUnlocksKey: false,
  pinKdf: NATIVE_PIN_KDF,
  loadKey: () => SecureStore.getItemAsync(KEY_NAME),
  createKey() {
    // Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
    keyPromise ??= loadOrCreate().catch((cause: unknown) => {
      keyPromise = undefined;
      throw cause;
    });
    return keyPromise;
  },
  async databaseKey(key) {
    return sqlcipherKey(key, keyFormatOf(await SecureStore.getItemAsync(KEY_FORMAT)));
  },
  async protectWithPin() {
    // Nothing to wrap on native: setPin stores the PIN hash inside the encrypted database.
  },
  async unlockWithPin(): Promise<UnwrapResult> {
    throw new Error('Native unlocks with verifyPin, not with the key vault');
  },
  dropPinCopy() {
    // Native keeps no PIN copy of the key.
  },
  unlockWithEscrow: () => null,
  rewrapEscrow() {
    // Native keeps no escrow copy: the key is in the OS keychain.
  },
  escrowDeviceId: () => null,
  hasProtectedKey: () => false,
  hasEscrowCopy: () => false,
  async destroy() {
    keyPromise = undefined;
    const old = (await SecureStore.getItemAsync(DB_NAME)) ?? 'engaz.db';
    // The new file name first: a kill between the two steps then leaves the old key with a new, empty file. The other
    // order would leave the old file with no key, and the next start would try a new key on it (the error screen).
    await SecureStore.setItemAsync(DB_NAME, `engaz-${Date.now().toString(36)}.db`, SECURE);
    await SecureStore.deleteItemAsync(KEY_NAME);
    await SecureStore.deleteItemAsync(KEY_FORMAT);
    deleteDatabaseFiles(old);
  },
  async dbFilename() {
    return (await SecureStore.getItemAsync(DB_NAME)) ?? 'engaz.db';
  },
};
```

في `apps/app/src/db/key.web.ts` بدّل:
```ts
  createKey: async () => toHex(globalThis.crypto.getRandomValues(new Uint8Array(32))),
```
بـ:
```ts
  createKey: async () => toHex(globalThis.crypto.getRandomValues(new Uint8Array(32))),
  // wa-sqlite (multiple ciphers) on the web and in Electron keeps the M1a form: the key text as given.
  databaseKey: async (key) => key,
```

في `apps/app/src/state/AppProvider.tsx` بدّل:
```tsx
  async function openWith(key: string): Promise<AbstractPowerSyncDatabase> {
    const opened = await openDb(key, await keyVault.dbFilename());
```
بـ:
```tsx
  async function openWith(key: string): Promise<AbstractPowerSyncDatabase> {
    // Decision C3: native opens a database made from M1c on with SQLCipher's raw-key form.
    const opened = await openDb(await keyVault.databaseKey(key), await keyVault.dbFilename());
```

في `apps/app/app.json` بدّل:
```json
    "android": {
      "package": "com.engaz.erp.dev",
```
بـ:
```json
    "android": {
      "package": "com.engaz.erp.dev",
      "allowBackup": false,
```

- [ ] **Step 4: شغّل الاختبارات**

Run: `pnpm --filter @engaz/app test && pnpm typecheck && pnpm lint && pnpm --filter @engaz/app exec expo config --type public --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const c=JSON.parse(s);if(c.android.allowBackup!==false)process.exit(1);console.log('allowBackup false')})" && node -e "const a=require('./apps/app/app.json');const p=a.expo.plugins.find((x)=>(Array.isArray(x)?x[0]:x)==='expo-secure-store');if(!p||(Array.isArray(p)&&p[1]&&p[1].configureAndroidBackup===false))process.exit(1);console.log('secure-store backup rules kept')"`
Expected: app `114 passed` (110 + 4)، typecheck والـ lint نضاف، و`allowBackup false`، و`secure-store backup rules kept`. البناء على Android والفحص على الجهاز في Task 17.

- [ ] **Step 5: Commit**

```bash
git add apps/app/src/db apps/app/src/state/AppProvider.tsx apps/app/app.json
git commit -m "feat(app): raw SQLCipher key for new databases (old ones untouched), no Android backup, device-only keychain, old database files deleted"
git push
```

---
### Task 12: Electron بـ TypeScript ومتقوّي (M0، T20-m1/m2/m3)

**Files:**
- Delete: `apps/desktop/main.mjs`، `apps/desktop/config.mjs`، `apps/desktop/static-server.mjs`، `apps/desktop/config.test.mjs`، `apps/desktop/static-server.test.mjs`
- Create: `apps/desktop/tsconfig.json`، `apps/desktop/vitest.config.ts`، `apps/desktop/scripts/build.ts`
- Create: `apps/desktop/src/config.ts`، `src/static-server.ts`، `src/security.ts`، `src/endpoints.ts`، `src/messages.ts`، `src/main.ts`، ومعاهم `src/config.test.ts`، `src/static-server.test.ts`، `src/security.test.ts`، `src/endpoints.test.ts`، `src/messages.test.ts`
- Modify: `apps/desktop/package.json`، `packages/i18n/src/messages/ar.ts`، `packages/i18n/src/messages/en.ts`، `.gitignore`

**Interfaces:**
- Consumes: `@engaz/i18n` (`createTranslator`)؛ بناء الويب `apps/app/dist`.
- Produces (كل حاجة تحت `apps/desktop/src/`):
  - `resolvePort(value)`، و`portWarning(value): string | null`، و`desktopOptions(env, isPackaged): DesktopOptions` (`{ hidden; userData; documents; testKeyStore; connectOrigins }`، كله مقفول في التطبيق المتسطب، والمسارات absolute بس)، و`windowOptions(options, preload, title): WindowOptions`.
  - `createStaticServer(rootDir, { csp }): http.Server`: realpath (لينك مايطلّعش برا البناء)، و`Content-Security-Policy` و`X-Content-Type-Options: nosniff` على كل رد، و`Cache-Control` (`/_expo/static/` ثابت سنة، والباقي `no-cache`)، و500 حقيقي لملف مايتقريش، وأي مسار مش امتداد معروف (حتى لو فيه نقطة) بيرجّع التطبيق.
  - `contentSecurityPolicy(origins)`، و`isAppUrl(url, origin)`، و`navigationGuard(origin)`، و`windowOpenHandler(openExternal)`، و`denyPermissions(session)`.
  - `originsFor(publicUrl): string[]` (الـ API وPowerSync ونسخة WebSocket منه)، و`readEndpoints(text)`، و`DEV_CONNECT_ORIGINS`.
  - `desktopText(key, params)`: رسالة الـ dialog بالعربي ثم الإنجليزي من القاموس (`desktop.portInUse`، `desktop.loadFailed`)، فمفيش نص عربي مكتوب في الكود.
  - البناء: `pnpm --filter @engaz/desktop build` (esbuild) → `dist/main.cjs` و`dist/endpoints.json` (الأصول من `ENGAZ_PUBLIC_URL` وقت بناء ملف التسطيب، M1c-2). `pnpm --filter @engaz/desktop start` = build ثم `electron .`.
  - عنوان النافذة `ENGAZ <version>` ثابت (الصفحة مابتغيّروش)، عشان المالك يشوف النسخة بعد التحديث (M1c-2).
  - `app.dock.hide()` قبل `ready` في الوضع المستخبي (T20-m2؛ ماينفعش يتفحص أوتوماتيك، الفحص المستخبي بيتأكد إن مفيش نافذة ظاهرة بس).
  - desktop: 17 → 33.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/desktop/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } });
```

`apps/desktop/src/config.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_PORT, desktopOptions, portWarning, resolvePort, windowOptions } from './config';

describe('resolvePort', () => {
  it.each([
    [undefined, 40031],
    ['40031', 40031],
    ['abc', 40031],
    ['0', 40031],
    ['70000', 40031],
    ['8080', 8080],
  ])('%s -> %s', (value, expected) => {
    expect(resolvePort(value)).toBe(expected);
  });

  it('warns only when a port was set but cannot be used (M0 review)', () => {
    expect([undefined, '', '8080', ' 8080 ', String(DEFAULT_PORT)].map(portWarning)).toEqual([null, null, null, null, null]);
    expect(portWarning('abc')).toContain('ENGAZ_DESKTOP_PORT=abc');
    expect(portWarning('70000')).toContain(String(DEFAULT_PORT));
  });
});

describe('desktopOptions (final review T20-m3)', () => {
  const seams = {
    ENGAZ_DESKTOP_HIDDEN: '1',
    ENGAZ_DESKTOP_USER_DATA: '/tmp/engaz-e2e-1',
    ENGAZ_DESKTOP_DOCUMENTS: '/tmp/engaz-docs-1',
    ENGAZ_DESKTOP_KEYSTORE: 'test-file',
    ENGAZ_CONNECT_ORIGINS: 'http://localhost:3110  ws://localhost:8110',
  };

  it('turns every seam off in an installed app', () => {
    expect(desktopOptions(seams, true)).toEqual({ hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null });
  });

  it('reads the seams in development, and nothing that is not set', () => {
    expect(desktopOptions(seams, false)).toEqual({
      hidden: true,
      userData: '/tmp/engaz-e2e-1',
      documents: '/tmp/engaz-docs-1',
      testKeyStore: true,
      connectOrigins: ['http://localhost:3110', 'ws://localhost:8110'],
    });
    expect(desktopOptions({}, false)).toEqual({ hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null });
    expect(desktopOptions({ ENGAZ_DESKTOP_HIDDEN: 'yes', ENGAZ_DESKTOP_USER_DATA: ' /tmp/engaz-e2e-2 ' }, false)).toMatchObject({ hidden: false, userData: '/tmp/engaz-e2e-2' });
  });

  it('refuses a relative profile or backups path', () => {
    expect(() => desktopOptions({ ENGAZ_DESKTOP_USER_DATA: 'profile' }, false)).toThrow('ENGAZ_DESKTOP_USER_DATA must be an absolute path');
    expect(() => desktopOptions({ ENGAZ_DESKTOP_DOCUMENTS: './docs' }, false)).toThrow('ENGAZ_DESKTOP_DOCUMENTS');
  });
});

describe('windowOptions (final review T20-m1)', () => {
  it('shows a sandboxed, isolated window with no webview by default, throttled as usual', () => {
    expect(windowOptions({ hidden: false }, null, 'ENGAZ 0.1.0')).toEqual({
      width: 1440,
      height: 900,
      show: true,
      title: 'ENGAZ 0.1.0',
      webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: true },
    });
  });

  it('keeps a hidden window hidden and unthrottled, with the preload when given', () => {
    const hidden = windowOptions({ hidden: true }, '/app/dist/preload.cjs', 'ENGAZ 0.1.0');
    expect([hidden.show, hidden.webPreferences.backgroundThrottling, hidden.webPreferences.preload]).toEqual([false, false, '/app/dist/preload.cjs']);
  });
});
```

`apps/desktop/src/static-server.test.ts`:
```ts
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStaticServer } from './static-server';

const CSP = "default-src 'self'";
let server: http.Server;
let base: string;
let emptyDir: string;
let webDir: string;
let outsideDir: string;

function listen(target: http.Server): Promise<string> {
  return new Promise((resolve) => target.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${(target.address() as AddressInfo).port}`)));
}

beforeAll(async () => {
  emptyDir = mkdtempSync(path.join(tmpdir(), 'engaz-empty-'));
  outsideDir = mkdtempSync(path.join(tmpdir(), 'engaz-outside-'));
  webDir = mkdtempSync(path.join(tmpdir(), 'engaz-web-'));
  writeFileSync(path.join(webDir, 'index.html'), '<html>app</html>');
  mkdirSync(path.join(webDir, '@powersync'));
  writeFileSync(path.join(webDir, '@powersync', 'worker.js'), 'self.ready = 1;');
  writeFileSync(path.join(webDir, '@powersync', 'a.WASM'), 'x');
  mkdirSync(path.join(webDir, '_expo', 'static', 'js'), { recursive: true });
  writeFileSync(path.join(webDir, '_expo', 'static', 'js', 'entry-abc.js'), 'run();');
  writeFileSync(path.join(outsideDir, 'secret.txt'), 'outside the build');
  symlinkSync(path.join(outsideDir, 'secret.txt'), path.join(webDir, 'leak.txt'));
  writeFileSync(path.join(webDir, 'locked.js'), 'locked');
  chmodSync(path.join(webDir, 'locked.js'), 0o000);
  server = createStaticServer(webDir, { csp: CSP });
  base = await listen(server);
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  chmodSync(path.join(webDir, 'locked.js'), 0o600);
  for (const dir of [emptyDir, webDir, outsideDir]) rmSync(dir, { recursive: true, force: true });
});

describe('static server', () => {
  it('serves files with the right content type', async () => {
    const response = await fetch(`${base}/@powersync/worker.js`);
    expect(response.headers.get('content-type')).toContain('text/javascript');
    expect(await response.text()).toBe('self.ready = 1;');
  });

  it('falls back to index.html for app routes', async () => {
    expect(await (await fetch(`${base}/vouchers/123`)).text()).toBe('<html>app</html>');
  });

  it('serves the app for a route with a dot in it (M0 review)', async () => {
    expect(await (await fetch(`${base}/vouchers/PV.M03`)).text()).toBe('<html>app</html>');
  });

  it('blocks path traversal', async () => {
    expect((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status).toBe(403);
  });

  it('returns 404 for missing assets', async () => {
    const response = await fetch(`${base}/missing.js`);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('text/plain');
    await response.text();
  });

  it('serves wasm with the right content type', async () => {
    const response = await fetch(`${base}/@powersync/a.WASM`);
    expect(response.headers.get('content-type')).toBe('application/wasm');
    await response.arrayBuffer();
  });

  it('returns 400 for malformed encoding', async () => {
    expect((await fetch(`${base}/%E0%A4%A`)).status).toBe(400);
  });

  it('does not serve double-encoded traversal', async () => {
    expect((await fetch(`${base}/%252e%252e%252fetc%252fpasswd`)).status).toBe(400);
  });

  it('sends the CSP and nosniff on every answer (M0 review)', async () => {
    for (const route of ['/', '/@powersync/worker.js', '/missing.js']) {
      const response = await fetch(`${base}${route}`);
      expect(response.headers.get('content-security-policy')).toBe(CSP);
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      await response.arrayBuffer();
    }
  });

  it('caches hashed bundles for good and checks everything else on each load (M0 review)', async () => {
    const bundle = await fetch(`${base}/_expo/static/js/entry-abc.js`);
    expect(bundle.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    await bundle.text();
    const index = await fetch(`${base}/`);
    expect(index.headers.get('cache-control')).toBe('no-cache');
    await index.text();
  });

  it('never follows a link out of the build (M0 review: realpath)', async () => {
    const response = await fetch(`${base}/leak.txt`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('outside the build');
  });

  it.skipIf(process.getuid?.() === 0)('answers 500 for a file it cannot read (M0 review: the 500 branch)', async () => {
    const response = await fetch(`${base}/locked.js`);
    expect(response.status).toBe(500);
    await response.text();
  });
});

describe('static server without a build', () => {
  it('returns 503 with a hint when index.html is missing', async () => {
    const empty = createStaticServer(emptyDir, { csp: CSP });
    const url = await listen(empty);
    for (const route of ['/', '/some/route']) {
      const response = await fetch(`${url}${route}`);
      expect(response.status).toBe(503);
      expect(await response.text()).toBe('web build missing: run pnpm --filter @engaz/app run export:web');
    }
    await new Promise((resolve) => empty.close(resolve));
  });
});
```

`apps/desktop/src/security.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, denyPermissions, isAppUrl, navigationGuard, windowOpenHandler } from './security';

const ORIGIN = 'http://127.0.0.1:40031';

describe('desktop hardening (M0 review)', () => {
  it('lets the page run wasm and talk only to the given origins', () => {
    const csp = contentSecurityPolicy(['https://fin.example.com', 'wss://fin.example.com']);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("connect-src 'self' https://fin.example.com wss://fin.example.com");
    expect(csp).toContain("object-src 'none'");
    expect(csp.replace("'wasm-unsafe-eval'", '')).not.toContain('unsafe-eval');
  });

  it("knows the app's own origin from anything else", () => {
    expect(isAppUrl(`${ORIGIN}/vouchers`, ORIGIN)).toBe(true);
    expect(isAppUrl('http://127.0.0.1:40032/', ORIGIN)).toBe(false);
    expect(isAppUrl('not a url', ORIGIN)).toBe(false);
  });

  it('stops every navigation away from the app', () => {
    let stopped = 0;
    const event = { preventDefault: () => (stopped += 1) };
    const guard = navigationGuard(ORIGIN);
    for (const url of [`${ORIGIN}/settings`, 'https://example.com/', 'file:///etc/passwd']) guard(event, url);
    expect(stopped).toBe(2);
  });

  it('opens no window inside the app, and hands only https links to the system browser', () => {
    const opened: string[] = [];
    const handler = windowOpenHandler((url) => opened.push(url));
    expect(handler({ url: 'https://example.com/help' })).toEqual({ action: 'deny' });
    expect(handler({ url: 'http://example.com/' })).toEqual({ action: 'deny' });
    expect(handler({ url: 'javascript:alert(1)' })).toEqual({ action: 'deny' });
    expect(opened).toEqual(['https://example.com/help']);
  });

  it('says no to every permission request and check but the harmless ones', () => {
    let request: ((contents: unknown, permission: string, callback: (granted: boolean) => void) => void) | undefined;
    let check: ((contents: unknown, permission: string) => boolean) | undefined;
    denyPermissions({ setPermissionRequestHandler: (handler) => (request = handler), setPermissionCheckHandler: (handler) => (check = handler) });
    const answers: Record<string, boolean> = {};
    for (const permission of ['media', 'geolocation', 'notifications', 'clipboard-sanitized-write']) request?.(null, permission, (granted) => (answers[permission] = granted));
    expect(answers).toEqual({ media: false, geolocation: false, notifications: false, 'clipboard-sanitized-write': true });
    expect([check?.(null, 'media'), check?.(null, 'fullscreen')]).toEqual([false, true]);
  });
});
```

`apps/desktop/src/endpoints.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { originsFor, readEndpoints } from './endpoints';

describe('the origins the web build talks to', () => {
  it('adds the WebSocket twin of the public origin (PowerSync streams over it)', () => {
    expect(originsFor('https://fin.example.com')).toEqual(['https://fin.example.com', 'wss://fin.example.com']);
    expect(originsFor('http://localhost:3110/')).toEqual(['http://localhost:3110', 'ws://localhost:3110']);
    expect(() => originsFor('ftp://example.com')).toThrow();
  });

  it('reads the list the installer build wrote, and refuses anything else', () => {
    expect(readEndpoints('{"origins":["https://fin.example.com"]}')).toEqual(['https://fin.example.com']);
    expect(() => readEndpoints('{"origins":"https://fin.example.com"}')).toThrow();
  });
});
```

`apps/desktop/src/messages.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { desktopText } from './messages';

describe('desktop dialogs (M1b: Electron messages from the catalog)', () => {
  it('says it in Arabic, then in English', () => {
    const text = desktopText('desktop.portInUse', { port: 40031 });
    expect(text).toBe('البورت 40031 مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.\n\nPort 40031 is used by another program. Close it and open ENGAZ again.');
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run: `git rm -q apps/desktop/config.test.mjs apps/desktop/static-server.test.mjs && pnpm --filter @engaz/desktop exec vitest run`
Expected: FAIL: `Cannot find module './config'` (وكل ملف تاني بنفس الطريقة).

- [ ] **Step 3: اكتب الكود**

```bash
git rm -q apps/desktop/main.mjs apps/desktop/config.mjs apps/desktop/static-server.mjs
pnpm --filter @engaz/desktop add -D esbuild@0.28.2 tsx@^4.23.15 @types/node@^26.6.11 "@engaz/i18n@workspace:*"
```

`apps/desktop/package.json` (الملف كله بعد الأمر):
```json
{
  "name": "@engaz/desktop",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "dist/main.cjs",
  "description": "ENGAZ desktop: the ENGAZ web app in Electron",
  "author": "ENGAZ",
  "scripts": {
    "build": "tsx scripts/build.ts",
    "start": "pnpm run build && electron .",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "devDependencies": {
    "@engaz/i18n": "workspace:*",
    "@types/node": "^26.6.11",
    "electron": "^45.5.0",
    "esbuild": "0.28.2",
    "tsx": "^4.23.15",
    "vitest": "^5.1.2"
  }
}
```
(كل الكود اللي التطبيق بيشغّله، ومنه `@engaz/i18n`، بيتجمّع في `dist/main.cjs`، فالحزمة مالهاش `dependencies` ومحدش يحتاج `node_modules` جوه ملف التسطيب.)

`apps/desktop/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["src", "scripts", "vitest.config.ts"]
}
```

`apps/desktop/scripts/build.ts`:
```ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { build, type BuildOptions } from 'esbuild';
import { originsFor } from '../src/endpoints';

// One CommonJS bundle for Electron's main process; electron itself comes from the runtime.
const common: BuildOptions = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: 'linked', logLevel: 'warning' };
mkdirSync('dist', { recursive: true });
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'dist/main.cjs' });
// The installed app's CSP allows exactly the origins its web build talks to (ENGAZ_PUBLIC_URL, set by the installer build).
const publicUrl = process.env.ENGAZ_PUBLIC_URL?.trim();
writeFileSync('dist/endpoints.json', JSON.stringify({ origins: publicUrl ? originsFor(publicUrl) : [] }));
console.log(`desktop build: dist/main.cjs${publicUrl ? ` for ${new URL(publicUrl).origin}` : ' (development origins)'}`);
```

`apps/desktop/src/config.ts`:
```ts
import path from 'node:path';

export const DEFAULT_PORT = 40031;

/** Integer 1..65535 from an env-style value, else the fixed default. */
export function resolvePort(value: string | undefined): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return DEFAULT_PORT;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : DEFAULT_PORT;
}

/** M0 review: a port that was set but cannot be used no longer falls back in silence. */
export function portWarning(value: string | undefined): string | null {
  if (value === undefined || value.trim() === '' || String(resolvePort(value)) === value.trim()) return null;
  return `ENGAZ_DESKTOP_PORT=${value} is not a port from 1 to 65535; using ${DEFAULT_PORT}`;
}

export interface DesktopOptions {
  hidden: boolean;
  userData: string | null;
  documents: string | null;
  testKeyStore: boolean;
  connectOrigins: string[] | null;
}

const INSTALLED: DesktopOptions = { hidden: false, userData: null, documents: null, testKeyStore: false, connectOrigins: null };

/**
 * Test seams, off by default and never in an installed app (final review T20-m3). ENGAZ_DESKTOP_HIDDEN=1: the window
 * never shows (checks must not open windows on the developer's screen). ENGAZ_DESKTOP_USER_DATA and
 * ENGAZ_DESKTOP_DOCUMENTS: a separate profile and backups folder, absolute paths only. ENGAZ_DESKTOP_KEYSTORE=test-file:
 * the database key in a plain file instead of the OS keychain, so a check never meets a keychain prompt.
 * ENGAZ_CONNECT_ORIGINS: the API and sync origins of a test stack, separated by spaces.
 */
export function desktopOptions(env: Record<string, string | undefined>, isPackaged: boolean): DesktopOptions {
  if (isPackaged) return INSTALLED;
  const absolute = (name: string): string | null => {
    const value = env[name]?.trim();
    if (!value) return null;
    if (!path.isAbsolute(value)) throw new Error(`${name} must be an absolute path, not ${value}`);
    return value;
  };
  const origins = env.ENGAZ_CONNECT_ORIGINS?.trim();
  return {
    hidden: env.ENGAZ_DESKTOP_HIDDEN === '1',
    userData: absolute('ENGAZ_DESKTOP_USER_DATA'),
    documents: absolute('ENGAZ_DESKTOP_DOCUMENTS'),
    testKeyStore: env.ENGAZ_DESKTOP_KEYSTORE === 'test-file',
    connectOrigins: origins ? origins.split(/\s+/) : null,
  };
}

export interface WindowOptions {
  width: number;
  height: number;
  show: boolean;
  title: string;
  webPreferences: {
    contextIsolation: true;
    sandbox: true;
    nodeIntegration: false;
    webviewTag: false;
    spellcheck: false;
    backgroundThrottling: boolean;
    preload?: string;
  };
}

/** Final review T20-m1: the window's options in one tested place. */
export function windowOptions(options: Pick<DesktopOptions, 'hidden'>, preload: string | null, title: string): WindowOptions {
  return {
    width: 1440,
    height: 900,
    show: !options.hidden,
    title,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
      // A hidden window must still run its timers (sync, the lamp) at full speed during checks.
      backgroundThrottling: !options.hidden,
      ...(preload ? { preload } : {}),
    },
  };
}
```

`apps/desktop/src/static-server.ts`:
```ts
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const MIME: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

export interface StaticServerOptions {
  /** The Content-Security-Policy every answer carries (security.ts contentSecurityPolicy). */
  csp: string;
}

/** Hashed bundles under /_expo/static/ never change; everything else is checked again on every load. */
function cacheControl(pathname: string): string {
  return pathname.startsWith('/_expo/static/') ? 'public, max-age=31536000, immutable' : 'no-cache';
}

/** The real path of a file inside root, or null: a link that leads out of the build is never served (M0 review). */
async function fileInside(root: string, candidate: string): Promise<string | null> {
  try {
    const real = await realpath(candidate);
    if (real !== root && !real.startsWith(root + path.sep)) return null;
    return (await stat(real)).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** Serves a static single-page build. A path that is not a known asset type falls back to index.html. */
export function createStaticServer(rootDir: string, options: StaticServerOptions): http.Server {
  const rootReady = realpath(path.resolve(rootDir)).catch(() => path.resolve(rootDir));
  const headers = { 'content-security-policy': options.csp, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

  const reply = (response: http.ServerResponse, status: number, text: string): void => {
    response.writeHead(status, { ...headers, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end(text);
  };

  const sendFile = (response: http.ServerResponse, file: string, pathname: string): void => {
    const stream = createReadStream(file);
    // M0 review: open first, so a file that cannot be read answers 500, not a 200 with no body.
    stream.once('error', () => {
      if (!response.headersSent) reply(response, 500, 'read error');
      else response.destroy();
    });
    stream.once('open', () => {
      response.writeHead(200, { ...headers, 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': cacheControl(pathname) });
      stream.pipe(response);
    });
  };

  return http.createServer((request, response) => {
    void (async () => {
      let pathname: string;
      try {
        pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://127.0.0.1').pathname);
      } catch {
        reply(response, 400, 'bad request');
        return;
      }
      // A second layer of encoding or a NUL byte is never legitimate here.
      if (pathname.includes('\0') || /%[0-9a-f]{2}/i.test(pathname)) {
        reply(response, 400, 'bad request');
        return;
      }
      const root = await rootReady;
      const candidate = path.resolve(root, `.${pathname}`);
      if (candidate !== root && !candidate.startsWith(root + path.sep)) {
        reply(response, 403, 'forbidden');
        return;
      }
      const file = await fileInside(root, candidate);
      if (file) {
        sendFile(response, file, pathname);
        return;
      }
      // M0 review: only a known asset type is a missing file; any other path (a route, even with a dot) is the app.
      if (MIME[path.extname(pathname).toLowerCase()] !== undefined) {
        reply(response, 404, 'not found');
        return;
      }
      const index = await fileInside(root, path.join(root, 'index.html'));
      if (!index) {
        reply(response, 503, 'web build missing: run pnpm --filter @engaz/app run export:web');
        return;
      }
      sendFile(response, index, '/index.html');
    })().catch(() => {
      if (!response.headersSent) reply(response, 500, 'server error');
    });
  });
}
```

`apps/desktop/src/security.ts`:
```ts
/** M0 review: the page's Content-Security-Policy. Its own files, wasm for SQLite, and only the given API and sync origins. */
export function contentSecurityPolicy(connectOrigins: readonly string[]): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    ["connect-src 'self'", ...connectOrigins].join(' '),
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function isAppUrl(url: string, appOrigin: string): boolean {
  try {
    return new URL(url).origin === appOrigin;
  } catch {
    return false;
  }
}

/** will-navigate (M0 review): the window never leaves the app's own origin. */
export function navigationGuard(appOrigin: string): (event: { preventDefault(): void }, url: string) => void {
  return (event, url) => {
    if (!isAppUrl(url, appOrigin)) event.preventDefault();
  };
}

/** setWindowOpenHandler (M0 review): no new window inside the app; an https link opens in the system browser. */
export function windowOpenHandler(openExternal: (url: string) => void): (details: { url: string }) => { action: 'deny' } {
  return ({ url }) => {
    if (url.startsWith('https://')) openExternal(url);
    return { action: 'deny' };
  };
}

/** The app needs no camera, location or notification; copying text and full screen are harmless. */
const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set(['clipboard-sanitized-write', 'fullscreen']);

interface PermissionSession {
  setPermissionRequestHandler(handler: (contents: unknown, permission: string, callback: (granted: boolean) => void) => void): void;
  setPermissionCheckHandler(handler: (contents: unknown, permission: string) => boolean): void;
}

/** M0 review: a permission handler; every request and check outside the harmless ones says no. */
export function denyPermissions(session: PermissionSession): void {
  session.setPermissionRequestHandler((_contents, permission, callback) => callback(ALLOWED_PERMISSIONS.has(permission)));
  session.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.has(permission));
}
```

`apps/desktop/src/endpoints.ts`:
```ts
/** The dev API (3000) and PowerSync (8080) on this machine, as apps/app/src/config.ts defaults to them. */
export const DEV_CONNECT_ORIGINS: readonly string[] = ['http://localhost:3000', 'http://localhost:8080', 'ws://localhost:8080'];

/** The API and PowerSync share the public origin; PowerSync streams over its WebSocket twin. */
export function originsFor(publicUrl: string): string[] {
  const url = new URL(publicUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`Not an http(s) origin: ${publicUrl}`);
  return [url.origin, `${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}`];
}

/** dist/endpoints.json, written by scripts/build.ts. */
export function readEndpoints(text: string): string[] {
  const parsed = JSON.parse(text) as { origins?: unknown };
  if (!Array.isArray(parsed.origins) || !parsed.origins.every((origin): origin is string => typeof origin === 'string')) {
    throw new Error('endpoints.json must hold { "origins": [string] }');
  }
  return parsed.origins;
}
```

`apps/desktop/src/messages.ts`:
```ts
import { createTranslator, type MessageKey, type MessageParams } from '@engaz/i18n';

const arabic = createTranslator('ar');
const english = createTranslator('en');

/** The main process does not know the user's language, so a dialog says it in Arabic, then in English. */
export function desktopText(key: MessageKey, params?: MessageParams): string {
  return `${arabic(key, params)}\n\n${english(key, params)}`;
}
```

`apps/desktop/src/main.ts`:
```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { desktopOptions, portWarning, resolvePort, windowOptions } from './config';
import { DEV_CONNECT_ORIGINS, readEndpoints } from './endpoints';
import { desktopText } from './messages';
import { contentSecurityPolicy, denyPermissions, navigationGuard, windowOpenHandler } from './security';
import { createStaticServer } from './static-server';

const OPTIONS = desktopOptions(process.env, app.isPackaged);
// Fixed on purpose: browser storage (PowerSync's SQLite) is tied to the origin, port included.
const PORT = resolvePort(process.env.ENGAZ_DESKTOP_PORT);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const WEB_DIR = app.isPackaged ? path.join(process.resourcesPath, 'web') : (process.env.ENGAZ_WEB_DIR ?? path.resolve(app.getAppPath(), '../app/dist'));
const CONNECT = app.isPackaged ? readEndpoints(readFileSync(path.join(process.resourcesPath, 'endpoints.json'), 'utf8')) : (OPTIONS.connectOrigins ?? DEV_CONNECT_ORIGINS);
const TITLE = `ENGAZ ${app.getVersion()}`;

const warning = portWarning(process.env.ENGAZ_DESKTOP_PORT);
if (warning) console.warn(warning);
// Before the single-instance lock: the lock and the browser storage both live in userData.
if (OPTIONS.userData) app.setPath('userData', OPTIONS.userData);
if (OPTIONS.documents) app.setPath('documents', OPTIONS.documents);
// Final review T20-m2: hide the Dock icon before ready, so a hidden check does not flash it.
if (OPTIONS.hidden && process.platform === 'darwin') app.dock?.hide();

let mainWindow: BrowserWindow | null = null;

function showError(message: string): void {
  if (OPTIONS.hidden) console.error(message);
  else dialog.showErrorBox('ENGAZ', message);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow || OPTIONS.hidden) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  // M0 review: every web contents stays on the app's origin, opens no window and attaches no webview.
  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-navigate', navigationGuard(ORIGIN));
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.setWindowOpenHandler(windowOpenHandler((url) => void shell.openExternal(url)));
  });

  void app.whenReady().then(() => {
    denyPermissions(session.defaultSession);
    const server = createStaticServer(WEB_DIR, { csp: contentSecurityPolicy(CONNECT) });
    server.on('error', (error: NodeJS.ErrnoException) => {
      showError(error.code === 'EADDRINUSE' ? desktopText('desktop.portInUse', { port: PORT }) : desktopText('desktop.loadFailed', { reason: error.message }));
      app.exit(1);
    });
    server.listen(PORT, '127.0.0.1', () => {
      mainWindow = new BrowserWindow(windowOptions(OPTIONS, null, TITLE));
      // The page sets its own title; the window keeps the app name and version, which the owner reads after an update.
      mainWindow.on('page-title-updated', (event) => event.preventDefault());
      mainWindow.on('closed', () => {
        mainWindow = null;
      });
      mainWindow.loadURL(ORIGIN).catch((error: Error) => showError(desktopText('desktop.loadFailed', { reason: error.message })));
    });
    app.on('quit', () => server.close());
  });

  app.on('window-all-closed', () => app.quit());
}
```

في `packages/i18n/src/messages/ar.ts` بعد السطر `'state.noDeviceYet': ...` (Task 9) ضيف:
```ts
  // M1c-1 Task 12 (Electron dialogs: Arabic, then English)
  'desktop.portInUse': 'البورت {port} مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.',
  'desktop.loadFailed': 'إنجاز ماقدرش يفتح شاشاته: {reason}',
```
وفي `packages/i18n/src/messages/en.ts` بعد السطر `'state.noDeviceYet': ...` ضيف:
```ts
  // M1c-1 Task 12 (Electron dialogs: Arabic, then English)
  'desktop.portInUse': 'Port {port} is used by another program. Close it and open ENGAZ again.',
  'desktop.loadFailed': 'ENGAZ could not open its screens: {reason}',
```

في `.gitignore` بعد السطر `dist/` ضيف:
```
apps/desktop/release/
```

- [ ] **Step 4: شغّل الاختبارات والبناء وفحص مستخبي سريع**

Run:
```bash
pnpm install
pnpm --filter @engaz/desktop test && pnpm --filter @engaz/i18n test && pnpm typecheck && pnpm lint
pnpm --filter @engaz/desktop build
pnpm --filter @engaz/app export:web
```
Expected: desktop `33 passed` (12 + 13 + 5 + 2 + 1)، i18n `87 passed` (القاموسين متطابقين)، typecheck (ومعاه `@engaz/desktop`) والـ lint نضاف، و`apps/desktop/dist/main.cjs` و`dist/endpoints.json` (`{"origins":[]}`) اتعملوا. الفحص الكامل من غير نافذة (الأدوار الستة، وCSP من غير أي خطأ في الـ console) في Task 16.

- [ ] **Step 5: Commit**

```bash
git add -A apps/desktop packages/i18n .gitignore pnpm-lock.yaml
git commit -m "feat(desktop): Electron in TypeScript, hardened: navigation, window open, permissions, CSP, realpath, caching, seams off when installed"
git push
```

---

### Task 13: مفتاح الديسكتوب في `safeStorage` ومعاه نسخة escrow (D2)، ونسخة ملف المزامنة على الديسكتوب ملف حقيقي

**Files:**
- Create: `apps/desktop/src/key-store.ts`، `src/backups.ts`، `src/ipc-channels.ts`، `src/ipc.ts`، `src/preload.ts`، ومعاهم `src/key-store.test.ts`، `src/backups.test.ts`، `src/ipc.test.ts`
- Modify: `apps/desktop/src/main.ts`، `apps/desktop/scripts/build.ts`
- Rename: `apps/app/src/db/key.web.ts` → `apps/app/src/db/key.browser.ts`
- Create: `apps/app/src/db/key.web.ts` (جديد)، `apps/app/src/db/key.desktop.ts`، `apps/app/src/db/desktop-bridge.ts`، `apps/app/src/db/vault-choice.ts`، `apps/app/src/db/startup-key.ts`، ومعاهم `vault-choice.test.ts` و`key.desktop.test.ts` و`startup-key.test.ts`
- Modify: `apps/app/src/db/key.ts`، `apps/app/src/db/key.native.ts`، `apps/app/src/state/AppProvider.tsx`، `apps/app/src/sync-files/copy.web.ts`، `packages/i18n/src/messages/ar.ts`، `packages/i18n/src/messages/en.ts`

**Interfaces:**
- Consumes: Task 12 (`isAppUrl`، `windowOptions`، `desktopOptions().testKeyStore`/`documents`)؛ `KeyVault` بـ `databaseKey` (Task 11) و`rewrapEscrow` (Task 6)؛ قاعدة نسخة الـ escrow بعد كل دخول بالباسورد و`openWithEscrow` في `AppProvider` (Task 6)؛ `PIN_KDF` و`wrapDbKeyWithEscrow`/`unwrapDbKeyWithEscrow` (`@engaz/data`)؛ `asSyncFileError` (Task 9).
- Produces:
  - Desktop: `createKeyStore(dir, cipher): KeyStore` (`available()`، `hasKey()`، `load()`، `save(hex)`، `clear()`؛ الملف `userData/engaz-db-key.bin` متشفّر بـ `safeStorage`)، و`safeStorageCipher(safeStorage, platform)` (DPAPI على ويندوز وKeychain على ماك؛ على Linux بس لو فيه keyring حقيقي، مش `basic_text`)، و`testFileCipher` (seam للفحص بس)، و`createBackups(dir): Backups` (`save(name, content)` في `Documents/ENGAZ/backups`، أسامي ملفات المزامنة بس، ومابيكتبش فوق نسخة)، و`registerIpc(ipcMain, { appOrigin, keys, backups })` (بيرد على صفحة التطبيق بس)، و`CHANNELS`، والـ preload بيحط `window.engazDesktop` (version 1).
  - التطبيق: `DesktopBridge` و`desktopBridge()`، و`chooseVault(bridge, copies: { browser; desktopEscrow }): 'desktop' | 'browser'`، و`createDesktopVault(bridge): KeyVault` (`pinUnlocksKey: false` زي الموبايل: المفتاح في الـ keychain والـ PIN hash جوه الداتابيز المشفّرة، فالـ profile مافيهوش نسخة متغلّفة بالـ PIN ومحدش يقدر يجرّب PINs على نسخة منه، A16)، و`browserVault` و`deleteWebDatabase` (اتنقلوا من `key.web.ts` لـ `key.browser.ts`)، و`KeyVault.resealKey(key)` (الديسكتوب بس بيعمل حاجة).
  - قرار D2 (مراجعة الخطة I5): الديسكتوب بيحتفظ بنسخة escrow من مفتاح الداتابيز في الـ profile (`engaz.desktop.key.escrow`، اسم غير نسخة المتصفح)، بتتكتب في أول دخول بالباسورد وبتتغلّف تاني بعد تغيير المفتاح الرئيسي بنفس قاعدة Task 6، و`unlockWithEscrow`/`escrowDeviceId`/`hasEscrowCopy` بيقروها. `startupKey(vault)` في `apps/app/src/db/startup-key.ts`: لو نسخة الـ keychain مش موجودة أو مابتتقريش (DPAPI بعد ما الإدارة غيّرت باسورد ويندوز، أو profile اتنقل لجهاز تاني) وفيه نسخة escrow، التطبيق بيفتح شاشة الدخول بالباسورد بنص `state.keychainLost` (عربي وإنجليزي) بدل شاشة الخطأ، ومابيعملش مفتاح جديد فوقها. الدخول بالباسورد (online) بيفتح **نفس** الداتابيز بمفتاح الـ escrow، و`resealKey` بيرجّع نفس المفتاح للـ keychain. مفتاح الـ escrow مابيجيش غير من دخول بالباسورد لنفس الجهاز، فتجريب الـ PIN من نسخة profile لسه مقفول (A16). من غير نسخة escrow: شاشة الخطأ زي الأول.
  - قاعدة الاختيار: مفتاح موجود في الـ keychain أو نسخة escrow بتاعة الديسكتوب بيكسبوا دايماً (لو الـ keychain وقع، الدخول بالباسورد بيرجّع نفس الداتابيز، مش داتابيز جديدة فاضية)؛ profile ديسكتوب من قبل M1c عليه مفتاح متغلّف في المتصفح بيفضل عليه لحد أول مسح (الشغل المحلي مابيضيعش)؛ غير كده الـ keychain لو حقيقي، وإلا الـ browser vault. `keyVault` في `key.web.ts` بيختار تاني بعد كل `destroy()`، فـ profile من قبل M1c بيتنقل للـ keychain بعد أول مسح في نفس الجلسة، من غير reload (مراجعة الخطة m10).
  - مراجعة الخطة m10: قبل أول مفتاح للديسكتوب، لو مفيش أي نسخة لأي مفتاح (لا keychain ولا escrow ولا نسخ المتصفح)، الداتابيز اللي اسمها في الـ profile محدش يقدر يفتحها أبداً (مفتاح اتعمل في شباك أول دخول ومااتحفظش)، فمفيش شغل محلي ممكن يضيع: بتتمسح والمفتاح الجديد بياخد ملف جديد، زي ما الـ browser vault بيعمل. لو فيه أي نسخة، مفيش حاجة بتتمسح.
  - `keepSyncFileCopy` على الديسكتوب بيكتب النسخة بنفسه ويرجّع مسارها (M1b m8)، فرسالة "فيه نسخة محفوظة على الجهاز" بقت صح.
  - على الديسكتوب: فحص المسح قبل الـ PIN (I3) شغال زي الموبايل، لأن الفتح بقى بالمفتاح المحفوظ.
  - desktop: 33 → 43. app: 114 → 122.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/desktop/src/key-store.test.ts`:
```ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createKeyStore, KEY_FILE, safeStorageCipher, testFileCipher, type KeyCipher } from './key-store';

const HEX = 'ab'.repeat(32);
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-keys-'));
  dirs.push(dir);
  return dir;
}

/** Reverses the text: enough to prove the store writes only what the cipher gives it. */
const reversing: KeyCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join(''), 'utf8'),
  decrypt: (data) => [...data.toString('utf8')].reverse().join(''),
};

describe('desktop key store (spec 5.12, A16)', () => {
  it('saves the key only through the cipher, reads it back and forgets it', async () => {
    const dir = tempDir();
    const store = createKeyStore(dir, reversing);
    expect([store.hasKey(), await store.load()]).toEqual([false, null]);
    await store.save(HEX);
    expect(readFileSync(path.join(dir, KEY_FILE), 'utf8')).not.toContain(HEX);
    expect([store.hasKey(), await store.load()]).toEqual([true, HEX]);
    await store.clear();
    expect([store.hasKey(), await store.load()]).toEqual([false, null]);
  });

  it('refuses a key that is not 64 lowercase hex, and a damaged file', async () => {
    const dir = tempDir();
    const store = createKeyStore(dir, testFileCipher);
    await expect(store.save('AB'.repeat(32))).rejects.toThrow('64 lowercase hex');
    writeFileSync(path.join(dir, KEY_FILE), 'not a key');
    await expect(store.load()).rejects.toThrow('damaged');
  });

  it('refuses to save when the keychain is not there', async () => {
    const store = createKeyStore(tempDir(), { ...reversing, available: () => false });
    await expect(store.save(HEX)).rejects.toThrow('keychain');
  });

  it("never counts Linux's plain-text fallback as a keychain", () => {
    const fake = (backend: string) => ({
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => backend,
      encryptString: (text: string) => Buffer.from(text),
      decryptString: (data: Buffer) => data.toString(),
    });
    expect(safeStorageCipher(fake('basic_text'), 'linux').available()).toBe(false);
    expect(safeStorageCipher(fake('gnome_libsecret'), 'linux').available()).toBe(true);
    expect(safeStorageCipher(fake('basic_text'), 'win32').available()).toBe(true);
  });
});
```

`apps/desktop/src/backups.test.ts`:
```ts
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createBackups } from './backups';

const NAME = 'engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync';
const root = mkdtempSync(path.join(tmpdir(), 'engaz-backups-'));
const backups = createBackups(path.join(root, 'ENGAZ', 'backups'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('desktop backups (M1b final review m8)', () => {
  it('writes the copy into the backups folder and returns its path', async () => {
    const file = await backups.save(NAME, '{"v":2}');
    expect(file).toBe(path.join(root, 'ENGAZ', 'backups', NAME));
    expect(readFileSync(file, 'utf8')).toBe('{"v":2}');
  });

  it('never writes over a copy, and refuses an empty file', async () => {
    await expect(backups.save(NAME, '{"v":2,"other":true}')).rejects.toThrow();
    await expect(backups.save('engaz-sync-D01-2026-11-30T10-16-00-000Z.ezsync', '')).rejects.toThrow('Not a sync file');
  });

  it('refuses any name that is not a sync file of this app', async () => {
    for (const name of [`../${NAME}`, 'engaz-sync-D01.txt', 'notes.ezsync']) {
      await expect(backups.save(name, 'x')).rejects.toThrow('Not a sync-file name');
    }
  });
});
```

`apps/desktop/src/ipc.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import type { Backups } from './backups';
import { CHANNELS } from './ipc-channels';
import { registerIpc, type IpcEventLike } from './ipc';
import type { KeyStore } from './key-store';

const ORIGIN = 'http://127.0.0.1:40031';

function setup() {
  const sync = new Map<string, (event: IpcEventLike) => void>();
  const invoke = new Map<string, (event: IpcEventLike, ...args: unknown[]) => Promise<unknown>>();
  const saved: string[] = [];
  const keys: KeyStore = {
    available: () => true,
    hasKey: () => true,
    load: async () => 'ab'.repeat(32),
    save: async (hex) => void saved.push(hex),
    clear: async () => undefined,
  };
  const backups: Backups = { dir: '/docs/ENGAZ/backups', save: async (name) => `/docs/ENGAZ/backups/${name}` };
  registerIpc({ on: (channel, listener) => sync.set(channel, listener), handle: (channel, listener) => invoke.set(channel, listener) }, { appOrigin: ORIGIN, keys, backups });
  const ask = (channel: string, url: string): unknown => {
    const event: IpcEventLike = { senderFrame: { url } };
    sync.get(channel)?.(event);
    return event.returnValue;
  };
  const call = (channel: string, url: string, ...args: unknown[]) => {
    const handler = invoke.get(channel);
    if (!handler) throw new Error(`no handler for ${channel}`);
    return handler({ senderFrame: { url } }, ...args);
  };
  return { ask, call, saved };
}

describe('the preload bridge in the main process', () => {
  it("answers the app's own page", async () => {
    const { ask, call } = setup();
    expect([ask(CHANNELS.keyAvailable, `${ORIGIN}/`), ask(CHANNELS.keyStored, `${ORIGIN}/`)]).toEqual([true, true]);
    expect(await call(CHANNELS.keyLoad, `${ORIGIN}/settings`)).toBe('ab'.repeat(32));
    expect(await call(CHANNELS.backupSave, `${ORIGIN}/`, 'engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync', '{}')).toBe('/docs/ENGAZ/backups/engaz-sync-D01-2026-11-30T10-15-00-000Z.ezsync');
  });

  it('refuses any other page', async () => {
    const { ask, call } = setup();
    expect(ask(CHANNELS.keyAvailable, 'https://example.com/')).toBe(false);
    await expect(call(CHANNELS.keyLoad, 'https://example.com/')).rejects.toThrow('Refused');
  });

  it('takes text only', async () => {
    const { call, saved } = setup();
    await expect(call(CHANNELS.keySave, `${ORIGIN}/`, 42)).rejects.toThrow('Expected text');
    expect(saved).toEqual([]);
  });
});
```

`apps/app/src/db/vault-choice.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { chooseVault } from './vault-choice';

const none = { browser: false, desktopEscrow: false };

describe('desktop or browser vault (spec 5.12, A16, D2)', () => {
  it('uses the keychain when it is real and the profile holds no older browser-wrapped key', () => {
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, none)).toBe('desktop');
    expect(chooseVault(null, none)).toBe('browser');
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: false }, none)).toBe('browser');
  });

  it('never strands a database: a stored keychain key always wins, an older browser key stays until the next wipe', () => {
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: true }, none)).toBe('desktop');
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, { browser: true, desktopEscrow: false })).toBe('browser');
  });

  it("keeps the desktop vault while its escrow copy is there, even with the keychain key gone (D2)", () => {
    expect(chooseVault({ keyStoreAvailable: true, hasStoredKey: false }, { browser: false, desktopEscrow: true })).toBe('desktop');
    expect(chooseVault({ keyStoreAvailable: false, hasStoredKey: false }, { browser: true, desktopEscrow: true })).toBe('desktop');
  });
});
```

`apps/app/src/db/key.desktop.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopBridge } from './desktop-bridge';
import { createDesktopVault, DESKTOP_ESCROW } from './key.desktop';

const DEVICE = '0193a0c4-0000-7000-8000-0000000000d1';
const ESCROW = '44'.repeat(32);
const OTHER = '55'.repeat(32);
const KEY = 'ab'.repeat(32);

/** localStorage of one profile, and the browser databases the vault deleted. */
let storage: Map<string, string>;
let deleted: string[];

beforeEach(() => {
  storage = new Map();
  deleted = [];
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => storage.get(name) ?? null,
    setItem: (name: string, value: string) => void storage.set(name, value),
    removeItem: (name: string) => void storage.delete(name),
  });
  vi.stubGlobal('indexedDB', {
    deleteDatabase(name: string) {
      deleted.push(name);
      const request: { onsuccess?: () => void } = {};
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The preload bridge with a keychain copy (or none); broken: the copy is there but cannot be read (D2). */
function fakeBridge(stored: string | null, broken = false): DesktopBridge & { saved: string[] } {
  let key = stored;
  let unreadable = broken;
  const saved: string[] = [];
  return {
    version: 1,
    keyStoreAvailable: true,
    hasStoredKey: stored !== null,
    saved,
    loadKey: async () => {
      if (unreadable) throw new Error('safeStorage cannot decrypt this file');
      return key;
    },
    saveKey: async (hex) => {
      saved.push(hex);
      key = hex;
      unreadable = false;
    },
    clearKey: async () => {
      key = null;
    },
    saveBackup: async (name) => `/docs/ENGAZ/backups/${name}`,
  };
}

describe('the desktop vault keeps an escrow copy (D2, review I5)', () => {
  it('keeps one escrow copy that opens only with this device escrow key, and never a PIN copy (A16)', async () => {
    const vault = createDesktopVault(fakeBridge(null));
    const key = await vault.createKey();
    expect(vault.hasEscrowCopy()).toBe(false);
    vault.rewrapEscrow(key, { keyHex: ESCROW, deviceId: DEVICE });
    expect([vault.hasEscrowCopy(), vault.escrowDeviceId(), vault.unlockWithEscrow(ESCROW), vault.unlockWithEscrow(OTHER)]).toEqual([true, DEVICE, key, null]);
    expect([vault.pinUnlocksKey, vault.hasProtectedKey()]).toEqual([false, false]);
    // The profile holds the file name and the escrow copy, nothing else: no PIN-wrapped copy, no raw key.
    expect([...storage.keys()].sort()).toEqual(['engaz.db.name', DESKTOP_ESCROW]);
    expect(storage.get(DESKTOP_ESCROW)).not.toContain(key);
  });

  it('seals the same key into the keychain again after the escrow copy reopened the database', async () => {
    const bridge = fakeBridge(KEY, true);
    const vault = createDesktopVault(bridge);
    await expect(vault.loadKey()).rejects.toThrow('cannot decrypt');
    await vault.resealKey(KEY);
    expect(bridge.saved).toEqual([KEY]);
    expect(await vault.loadKey()).toBe(KEY);
  });

  it('deletes, before its first key, only a database that no copy of any key can open (review m10)', async () => {
    storage.set('engaz.db.name', 'engaz-orphan.db');
    const vault = createDesktopVault(fakeBridge(null));
    await vault.createKey();
    expect(deleted).toEqual(['engaz-orphan.db']);
    expect(await vault.dbFilename()).not.toBe('engaz-orphan.db');
    // A copy left anywhere (here the browser vault's escrow copy of a desktop profile from before M1c): nothing goes.
    storage.clear();
    deleted = [];
    storage.set('engaz.db.name', 'engaz-kept.db');
    storage.set('engaz.db.key.escrow', JSON.stringify({ v: 1, deviceId: DEVICE, iv: '00', data: '00' }));
    await createDesktopVault(fakeBridge(null)).createKey();
    expect([deleted, storage.get('engaz.db.name')]).toEqual([[], 'engaz-kept.db']);
  });
});
```

`apps/app/src/db/startup-key.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { startupKey } from './startup-key';

const STORED = 'ab'.repeat(32);
const NEW = 'cd'.repeat(32);

function vault(options: { stored?: string; unreadable?: boolean; escrow?: boolean }) {
  const created: string[] = [];
  return {
    created,
    loadKey: async () => {
      if (options.unreadable) throw new Error('safeStorage cannot decrypt this file');
      return options.stored ?? null;
    },
    createKey: async () => {
      created.push(NEW);
      return NEW;
    },
    hasEscrowCopy: () => options.escrow === true,
  };
}

describe('the key a start opens with (D2, review I5)', () => {
  it('opens with the stored key, and makes a new one only when no copy of any key is left', async () => {
    expect(await startupKey(vault({ stored: STORED, escrow: true }))).toBe(STORED);
    const fresh = vault({});
    expect([await startupKey(fresh), fresh.created]).toEqual([NEW, [NEW]]);
  });

  it('waits for the password login when the keychain copy is gone or unreadable beside an escrow copy; the error screen only without one', async () => {
    for (const options of [{ unreadable: true, escrow: true }, { escrow: true }]) {
      const waiting = vault(options);
      expect([await startupKey(waiting), waiting.created]).toEqual([null, []]);
    }
    await expect(startupKey(vault({ unreadable: true }))).rejects.toThrow('cannot decrypt');
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run:
```bash
pnpm --filter @engaz/desktop exec vitest run src/key-store.test.ts src/backups.test.ts src/ipc.test.ts
pnpm --filter @engaz/app exec vitest run src/db/vault-choice.test.ts src/db/key.desktop.test.ts src/db/startup-key.test.ts
```
Expected: FAIL: `Cannot find module './key-store'` و`./backups` و`./ipc-channels`، و`./vault-choice` و`./key.desktop` و`./startup-key`.

- [ ] **Step 3: اكتب كود الديسكتوب**

`apps/desktop/src/key-store.ts`:
```ts
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface KeyCipher {
  available(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

export interface KeyStore {
  available(): boolean;
  hasKey(): boolean;
  load(): Promise<string | null>;
  save(hex: string): Promise<void>;
  clear(): Promise<void>;
}

export const KEY_FILE = 'engaz-db-key.bin';
const HEX_KEY = /^[0-9a-f]{64}$/;

/** Spec 5.12 + A16: the database key sealed by the OS keychain (Electron safeStorage), never in the web profile. */
export function createKeyStore(dir: string, cipher: KeyCipher): KeyStore {
  const file = path.join(dir, KEY_FILE);
  return {
    available: () => cipher.available(),
    hasKey: () => existsSync(file),
    async load() {
      let data: Buffer;
      try {
        data = await readFile(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
      const hex = cipher.decrypt(data);
      if (!HEX_KEY.test(hex)) throw new Error('The stored database key is damaged');
      return hex;
    },
    async save(hex) {
      if (!HEX_KEY.test(hex)) throw new Error('The database key must be 64 lowercase hex characters');
      if (!cipher.available()) throw new Error('The OS keychain is not available on this machine');
      await mkdir(dir, { recursive: true });
      await writeFile(file, cipher.encrypt(hex), { mode: 0o600 });
    },
    async clear() {
      await rm(file, { force: true });
    },
  };
}

interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  getSelectedStorageBackend?(): string;
  encryptString(text: string): Buffer;
  decryptString(data: Buffer): string;
}

/** Windows DPAPI and the macOS Keychain. On Linux only a real keyring counts, never the plain-text fallback. */
export function safeStorageCipher(safeStorage: SafeStorageLike, platform: NodeJS.Platform): KeyCipher {
  return {
    available: () => safeStorage.isEncryptionAvailable() && (platform !== 'linux' || safeStorage.getSelectedStorageBackend?.() !== 'basic_text'),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data),
  };
}

/** Test seam only (ENGAZ_DESKTOP_KEYSTORE=test-file, never in an installed app): plain text, so checks meet no keychain prompt. */
export const testFileCipher: KeyCipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text, 'utf8'),
  decrypt: (data) => data.toString('utf8'),
};
```

`apps/desktop/src/backups.ts`:
```ts
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** The names apps/app/src/sync-files/names.ts gives an export; nothing else is written here. */
const BACKUP_NAME = /^engaz-sync-[DWM]\d{2,}-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.ezsync$/;
/** A sync file holds at most 10,000 ops (EXPORT_OP_LIMIT); 64 MiB of text is far above that. */
export const MAX_BACKUP_CHARS = 64 * 1024 * 1024;

export interface Backups {
  readonly dir: string;
  save(name: string, content: string): Promise<string>;
}

/**
 * M1b final review m8: on the desktop the copy kept after an export is a file the app writes itself, in
 * Documents/ENGAZ/backups, so "a copy stays on this device" is true. A copy is never overwritten.
 */
export function createBackups(dir: string): Backups {
  return {
    dir,
    async save(name, content) {
      if (!BACKUP_NAME.test(name)) throw new Error('Not a sync-file name');
      if (content.length === 0 || content.length > MAX_BACKUP_CHARS) throw new Error('Not a sync file');
      await mkdir(dir, { recursive: true });
      const file = path.join(dir, name);
      await writeFile(file, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      return file;
    },
  };
}
```

`apps/desktop/src/ipc-channels.ts`:
```ts
/** The preload bridge's channels. Kept apart from ipc.ts: the sandboxed preload bundles this file only. */
export const CHANNELS = {
  keyAvailable: 'engaz:key-available',
  keyStored: 'engaz:key-stored',
  keyLoad: 'engaz:key-load',
  keySave: 'engaz:key-save',
  keyClear: 'engaz:key-clear',
  backupSave: 'engaz:backup-save',
} as const;
```

`apps/desktop/src/ipc.ts`:
```ts
import type { Backups } from './backups';
import { CHANNELS } from './ipc-channels';
import type { KeyStore } from './key-store';
import { isAppUrl } from './security';

export interface IpcEventLike {
  senderFrame?: { url: string } | null;
  returnValue?: unknown;
}

export interface IpcMainLike {
  on(channel: string, listener: (event: IpcEventLike) => void): unknown;
  handle(channel: string, listener: (event: IpcEventLike, ...args: unknown[]) => Promise<unknown>): unknown;
}

/** Only the app's own page may ask (its frame's origin); anything else gets false or an error. */
export function registerIpc(ipc: IpcMainLike, deps: { appOrigin: string; keys: KeyStore; backups: Backups }): void {
  const fromApp = (event: IpcEventLike): boolean => typeof event.senderFrame?.url === 'string' && isAppUrl(event.senderFrame.url, deps.appOrigin);
  const guarded =
    (fn: (...args: unknown[]) => Promise<unknown>) =>
    async (event: IpcEventLike, ...args: unknown[]): Promise<unknown> => {
      if (!fromApp(event)) throw new Error('Refused: not the app page');
      return fn(...args);
    };
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error('Expected text');
    return value;
  };
  ipc.on(CHANNELS.keyAvailable, (event) => {
    event.returnValue = fromApp(event) && deps.keys.available();
  });
  ipc.on(CHANNELS.keyStored, (event) => {
    event.returnValue = fromApp(event) && deps.keys.hasKey();
  });
  ipc.handle(CHANNELS.keyLoad, guarded(() => deps.keys.load()));
  ipc.handle(CHANNELS.keySave, guarded((hex) => deps.keys.save(text(hex))));
  ipc.handle(CHANNELS.keyClear, guarded(() => deps.keys.clear()));
  ipc.handle(CHANNELS.backupSave, guarded((name, content) => deps.backups.save(text(name), text(content))));
}
```

`apps/desktop/src/preload.ts`:
```ts
import { contextBridge, ipcRenderer } from 'electron';
import { CHANNELS } from './ipc-channels';

// What the app reads as window.engazDesktop (apps/app/src/db/desktop-bridge.ts, version 1). Values and calls only, no Node.
contextBridge.exposeInMainWorld('engazDesktop', {
  version: 1,
  keyStoreAvailable: ipcRenderer.sendSync(CHANNELS.keyAvailable) === true,
  hasStoredKey: ipcRenderer.sendSync(CHANNELS.keyStored) === true,
  loadKey: (): Promise<string | null> => ipcRenderer.invoke(CHANNELS.keyLoad),
  saveKey: (hex: string): Promise<void> => ipcRenderer.invoke(CHANNELS.keySave, hex),
  clearKey: (): Promise<void> => ipcRenderer.invoke(CHANNELS.keyClear),
  saveBackup: (name: string, content: string): Promise<string> => ipcRenderer.invoke(CHANNELS.backupSave, name, content),
});
```

في `apps/desktop/scripts/build.ts` بدّل:
```ts
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'dist/main.cjs' });
```
بـ:
```ts
await build({ ...common, entryPoints: ['src/main.ts'], outfile: 'dist/main.cjs' });
// The preload runs in a sandboxed renderer: CommonJS, and nothing but electron and the channel names.
await build({ ...common, entryPoints: ['src/preload.ts'], outfile: 'dist/preload.cjs' });
```

في `apps/desktop/src/main.ts`:

بدّل:
```ts
import { app, BrowserWindow, dialog, session, shell } from 'electron';
import { desktopOptions, portWarning, resolvePort, windowOptions } from './config';
import { DEV_CONNECT_ORIGINS, readEndpoints } from './endpoints';
```
بـ:
```ts
import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from 'electron';
import { createBackups } from './backups';
import { desktopOptions, portWarning, resolvePort, windowOptions } from './config';
import { DEV_CONNECT_ORIGINS, readEndpoints } from './endpoints';
import { registerIpc } from './ipc';
import { createKeyStore, safeStorageCipher, testFileCipher } from './key-store';
```
وبدّل:
```ts
  void app.whenReady().then(() => {
    denyPermissions(session.defaultSession);
```
بـ:
```ts
  void app.whenReady().then(() => {
    denyPermissions(session.defaultSession);
    // Spec 5.12 + A16: the database key in the OS keychain; M1b m8: export copies the app writes and can confirm.
    const keys = createKeyStore(app.getPath('userData'), OPTIONS.testKeyStore ? testFileCipher : safeStorageCipher(safeStorage, process.platform));
    registerIpc(ipcMain, { appOrigin: ORIGIN, keys, backups: createBackups(path.join(app.getPath('documents'), 'ENGAZ', 'backups')) });
```
وبدّل:
```ts
      mainWindow = new BrowserWindow(windowOptions(OPTIONS, null, TITLE));
```
بـ:
```ts
      mainWindow = new BrowserWindow(windowOptions(OPTIONS, path.join(__dirname, 'preload.cjs'), TITLE));
```

- [ ] **Step 4: اكتب كود التطبيق**

```bash
git mv apps/app/src/db/key.web.ts apps/app/src/db/key.browser.ts
```

في `apps/app/src/db/key.browser.ts` بدّل:
```ts
async function deleteWebDatabase(name: string): Promise<void> {
```
بـ:
```ts
export async function deleteWebDatabase(name: string): Promise<void> {
```
وبدّل:
```ts
/**
 * Web and Electron (A5, A16, C2): the key is never stored raw. One copy is wrapped by a PIN-derived key, the other by
 * the device escrow key that only a password login returns, so 5 wrong PINs never lose the database.
 * The PIN parameters stay at PIN_KDF: the wrapped copy sits in localStorage, readable by anyone with the profile.
 */
export const keyVault: KeyVault = {
  pinUnlocksKey: true,
```
بـ:
```ts
/**
 * The browser (A5, A16, C2), and a desktop profile from before M1c until its next wipe: the key is never stored raw.
 * One copy is wrapped by a PIN-derived key, the other by the device escrow key that only a password login returns, so
 * 5 wrong PINs never lose the database. The PIN parameters stay at PIN_KDF: the wrapped copy sits in localStorage,
 * readable by anyone with the profile.
 */
export const browserVault: KeyVault = {
  pinUnlocksKey: true,
```
وبدّل:
```ts
  rewrapEscrow(key, escrow) {
    write(ESCROW, wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId));
  },
```
بـ:
```ts
  rewrapEscrow(key, escrow) {
    write(ESCROW, wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId));
  },
  // D2: nothing to seal again here; after an escrow login the PIN setup writes the PIN copy.
  resealKey: async () => undefined,
```

في `apps/app/src/db/key.ts` بدّل:
```ts
  rewrapEscrow(key: string, escrow: { keyHex: string; deviceId: string }): void;
```
بـ:
```ts
  rewrapEscrow(key: string, escrow: { keyHex: string; deviceId: string }): void;
  /**
   * Desktop (D2, review I5): after the escrow copy reopened the database because the keychain copy was gone or could
   * not be read, seals the same key into the OS keychain again. Web and native: nothing to do.
   */
  resealKey(key: string): Promise<void>;
```

في `apps/app/src/db/key.native.ts` بدّل:
```ts
  rewrapEscrow() {
    // Native keeps no escrow copy: the key is in the OS keychain.
  },
```
بـ:
```ts
  rewrapEscrow() {
    // Native keeps no escrow copy: the key is in the OS keychain.
  },
  async resealKey() {
    // Native keeps no escrow copy, so nothing ever reopens a database without the keychain.
  },
```

`apps/app/src/db/desktop-bridge.ts`:
```ts
/** What apps/desktop/src/preload.ts puts on window.engazDesktop (version 1). */
export interface DesktopBridge {
  readonly version: 1;
  /** safeStorage can seal on this machine (Windows DPAPI, macOS Keychain; never a plain-text Linux fallback). */
  readonly keyStoreAvailable: boolean;
  /** A key is already sealed in this profile. */
  readonly hasStoredKey: boolean;
  loadKey(): Promise<string | null>;
  saveKey(hex: string): Promise<void>;
  clearKey(): Promise<void>;
  /** Writes a sync-file copy into Documents/ENGAZ/backups and returns its full path. */
  saveBackup(name: string, content: string): Promise<string>;
}

/** The bridge inside the ENGAZ desktop app; null in a browser. */
export function desktopBridge(): DesktopBridge | null {
  const candidate = (globalThis as { engazDesktop?: Partial<DesktopBridge> }).engazDesktop;
  return candidate !== undefined && candidate.version === 1 ? (candidate as DesktopBridge) : null;
}
```

`apps/app/src/db/vault-choice.ts`:
```ts
export interface BridgeKeyState {
  keyStoreAvailable: boolean;
  hasStoredKey: boolean;
}

/** The key copies a profile already holds. */
export interface ProfileCopies {
  /** The browser vault's PIN or escrow copy: a desktop profile from before M1c. */
  browser: boolean;
  /** The desktop vault's own escrow copy (D2). */
  desktopEscrow: boolean;
}

/**
 * Which vault a window uses (spec 5.12, A16, D2). A key sealed in the keychain store, or the desktop's escrow copy,
 * always wins: if the keychain fails later, the password login reopens the same database (D2), never a new empty one.
 * A desktop profile from before M1c whose key the browser vault wrapped keeps it until its next wipe (local work is
 * never lost); key.web.ts chooses again after every wipe, so that profile moves to the keychain then (review m10).
 * Otherwise the keychain when it is a real one, else the browser vault.
 */
export function chooseVault(bridge: BridgeKeyState | null, copies: ProfileCopies): 'desktop' | 'browser' {
  if (!bridge) return 'browser';
  if (bridge.hasStoredKey || copies.desktopEscrow) return 'desktop';
  return bridge.keyStoreAvailable && !copies.browser ? 'desktop' : 'browser';
}
```

`apps/app/src/db/key.desktop.ts`:
```ts
import { PIN_KDF, unwrapDbKeyWithEscrow, wrapDbKeyWithEscrow, type EscrowWrappedDbKey } from '@engaz/data';
import { toHex } from '@engaz/sync';
import type { DesktopBridge } from './desktop-bridge';
import type { KeyVault } from './key';
import { browserVault, deleteWebDatabase } from './key.browser';

const DB_NAME = 'engaz.db.name';
/** D2: the desktop's escrow copy, under its own name, so chooseVault never takes it for a browser-vault copy. */
export const DESKTOP_ESCROW = 'engaz.desktop.key.escrow';

function readEscrow(): EscrowWrappedDbKey | null {
  const raw = globalThis.localStorage.getItem(DESKTOP_ESCROW);
  return raw ? (JSON.parse(raw) as EscrowWrappedDbKey) : null;
}

export function hasDesktopEscrowCopy(): boolean {
  return readEscrow() !== null;
}

/**
 * Review m10, before the first key: with no keychain key, no escrow copy and no browser copy, nobody can ever open the
 * database file this profile names (a key made in a first-login window and never protected), so no local work can be
 * lost: the new key gets a new file and the old one goes, as the browser vault's boot does. Any copy left: nothing goes.
 */
async function forgetUnopenableDatabase(): Promise<void> {
  if (hasDesktopEscrowCopy() || browserVault.hasProtectedKey() || browserVault.hasEscrowCopy()) return;
  const old = globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db';
  globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
  await deleteWebDatabase(old);
}

/**
 * The desktop app with the OS keychain (spec 5.12, A16): the key sits in safeStorage behind the preload bridge, and the
 * PIN hash inside the encrypted database, as on the phone (pinUnlocksKey false). The profile holds no PIN-wrapped copy
 * of the key, so nobody can guess the PIN from a copied profile (A16).
 * D2 (review I5): a second copy, wrapped with this device's escrow key (written at each password login that needs it,
 * as on the web), stays in the profile. When the keychain copy cannot be read (Windows after an administrator reset the
 * account password, a profile moved to another computer), the online password login reopens the same database with
 * it, and resealKey puts the key back into the keychain. The escrow key comes only from that login, never from a PIN.
 * The PIN parameters stay at PIN_KDF: V8 derives them in about 100 ms.
 */
export function createDesktopVault(bridge: DesktopBridge): KeyVault {
  let keyPromise: Promise<string> | undefined;
  const loadOrCreate = async (): Promise<string> => {
    const existing = await bridge.loadKey();
    if (existing) return existing;
    await forgetUnopenableDatabase();
    const key = toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
    await bridge.saveKey(key);
    return key;
  };
  return {
    pinUnlocksKey: false,
    pinKdf: PIN_KDF,
    loadKey: () => bridge.loadKey(),
    createKey() {
      // Memoized: concurrent first-launch calls share one key and never overwrite a stored one.
      keyPromise ??= loadOrCreate().catch((cause: unknown) => {
        keyPromise = undefined;
        throw cause;
      });
      return keyPromise;
    },
    // wa-sqlite (multiple ciphers) keeps the M1a form: the key text as given.
    databaseKey: async (key) => key,
    async protectWithPin() {
      // Nothing to wrap: setPin stores the PIN hash inside the encrypted database.
    },
    async unlockWithPin() {
      throw new Error('The desktop unlocks with verifyPin, not with the key vault');
    },
    dropPinCopy() {
      // No PIN copy of the key on the desktop.
    },
    unlockWithEscrow(escrowKeyHex) {
      const copy = readEscrow();
      return copy ? unwrapDbKeyWithEscrow(copy, escrowKeyHex) : null;
    },
    rewrapEscrow(key, escrow) {
      globalThis.localStorage.setItem(DESKTOP_ESCROW, JSON.stringify(wrapDbKeyWithEscrow(key, escrow.keyHex, escrow.deviceId)));
    },
    async resealKey(key) {
      await bridge.saveKey(key);
    },
    escrowDeviceId: () => readEscrow()?.deviceId ?? null,
    hasProtectedKey: () => false,
    hasEscrowCopy: hasDesktopEscrowCopy,
    async destroy() {
      keyPromise = undefined;
      const old = globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db';
      // The new file name first, as on the phone: a crash in between leaves the old key with a new, empty file.
      globalThis.localStorage.setItem(DB_NAME, `engaz-${Date.now().toString(36)}.db`);
      globalThis.localStorage.removeItem(DESKTOP_ESCROW);
      await bridge.clearKey();
      await deleteWebDatabase(old);
    },
    dbFilename: async () => globalThis.localStorage.getItem(DB_NAME) ?? 'engaz.db',
  };
}
```

`apps/app/src/db/key.web.ts` (جديد):
```ts
import { desktopBridge } from './desktop-bridge';
import type { KeyVault } from './key';
import { browserVault } from './key.browser';
import { createDesktopVault, hasDesktopEscrowCopy } from './key.desktop';
import { chooseVault } from './vault-choice';

const bridge = desktopBridge();
let chosen: KeyVault | null = null;

/** Web and desktop share this bundle: the desktop app gets the keychain vault, a browser the PIN-wrapped one (A16). */
function vault(): KeyVault {
  if (chosen === null) {
    const copies = { browser: browserVault.hasProtectedKey() || browserVault.hasEscrowCopy(), desktopEscrow: hasDesktopEscrowCopy() };
    chosen = bridge && chooseVault(bridge, copies) === 'desktop' ? createDesktopVault(bridge) : browserVault;
  }
  return chosen;
}

/**
 * The vault is chosen when first used, and again after every wipe (review m10): a desktop profile from before M1c
 * keeps the browser vault until its first wipe, then moves to the keychain, with no window reload.
 */
export const keyVault: KeyVault = {
  get pinUnlocksKey() {
    return vault().pinUnlocksKey;
  },
  get pinKdf() {
    return vault().pinKdf;
  },
  loadKey: () => vault().loadKey(),
  createKey: () => vault().createKey(),
  databaseKey: (key) => vault().databaseKey(key),
  protectWithPin: (key, pin, escrow) => vault().protectWithPin(key, pin, escrow),
  unlockWithPin: (pin) => vault().unlockWithPin(pin),
  dropPinCopy: () => vault().dropPinCopy(),
  unlockWithEscrow: (escrowKeyHex) => vault().unlockWithEscrow(escrowKeyHex),
  rewrapEscrow: (key, escrow) => vault().rewrapEscrow(key, escrow),
  resealKey: (key) => vault().resealKey(key),
  escrowDeviceId: () => vault().escrowDeviceId(),
  hasProtectedKey: () => vault().hasProtectedKey(),
  hasEscrowCopy: () => vault().hasEscrowCopy(),
  async destroy() {
    await vault().destroy();
    chosen = null;
  },
  dbFilename: () => vault().dbFilename(),
};
```

`apps/app/src/db/startup-key.ts`:
```ts
import type { KeyVault } from './key';

/**
 * D2 (review I5): the key a start opens the database with, for a vault whose key is not behind the PIN (native, the
 * desktop). null: the keychain copy is gone or cannot be read (Windows after an administrator reset the account
 * password, a profile moved to another computer) while an escrow copy is left, so the password login reopens that same
 * database. Never a new key while such a copy exists; without one, an unreadable keychain still reaches the error screen.
 */
export async function startupKey(vault: Pick<KeyVault, 'loadKey' | 'createKey' | 'hasEscrowCopy'>): Promise<string | null> {
  let stored: string | null;
  try {
    stored = await vault.loadKey();
  } catch (cause) {
    if (vault.hasEscrowCopy()) return null;
    throw cause;
  }
  if (stored !== null) return stored;
  if (vault.hasEscrowCopy()) return null;
  return vault.createKey();
}
```

في `apps/app/src/state/AppProvider.tsx`:

بعد السطر `import { openDb } from '../db/open';` ضيف:
```tsx
import { startupKey } from '../db/startup-key';
```

بدّل (في `boot`):
```tsx
      const opened = await openWith((await keyVault.loadKey()) ?? (await keyVault.createKey()));
      await afterOpen(opened, message, false);
```
بـ:
```tsx
      // D2 (review I5): a keychain copy that is gone or cannot be read, beside an escrow copy, waits for the password
      // login that reopens the same database: never a new key over it, and never the error screen.
      const key = await startupKey(keyVault);
      if (key === null) {
        setPhase({ name: 'login', message: message ?? t('state.keychainLost') });
        return;
      }
      const opened = await openWith(key);
      await afterOpen(opened, message, false);
```

بدّل (في `openWithEscrow`):
```tsx
    pendingKey.current = opened.key;
    return openWith(opened.key);
  }
```
بـ:
```tsx
    pendingKey.current = opened.key;
    const reopened = await openWith(opened.key);
    // D2 (review I5): the desktop's keychain copy was lost or unreadable; the same key goes back into the keychain. Best
    // effort: without it the next start asks for the password again, and the database stays the same one.
    await keyVault.resealKey(opened.key).catch((cause: unknown) => console.warn('ENGAZ: the database key was not sealed into the keychain again', cause));
    return reopened;
  }
```

في `packages/i18n/src/messages/ar.ts` بعد السطر `'desktop.loadFailed': ...` (Task 12) ضيف:
```ts
  // M1c-1 Task 13 (D2: the desktop's keychain copy of the data key cannot be read)
  'state.keychainLost': 'مفتاح بياناتك اللي محفوظ على الجهاز مابقاش يتقري (باسورد النظام اتغيّر من الإدارة، أو البرنامج اتنقل لجهاز تاني). سجّل دخول بالباسورد وهيفتح نفس البيانات.',
```
وفي `packages/i18n/src/messages/en.ts` بعد السطر `'desktop.loadFailed': ...` ضيف:
```ts
  // M1c-1 Task 13 (D2: the desktop's keychain copy of the data key cannot be read)
  'state.keychainLost': 'The data key saved on this computer cannot be read any more (an administrator reset the system password, or the app moved to another computer). Sign in with your password to open the same data.',
```

`apps/app/src/sync-files/copy.web.ts` (الملف كله):
```ts
import { desktopBridge } from '../db/desktop-bridge';
import { asSyncFileError } from './errors';

/**
 * Web: the browser download is the copy that survives the wipe (it lands outside the browser's site storage); the app
 * cannot confirm it, so it returns null. Desktop (M1b final review m8): the app writes the copy itself into
 * Documents/ENGAZ/backups and returns its path, or the export fails.
 */
export async function keepSyncFileCopy(name: string, content: string): Promise<string | null> {
  const bridge = desktopBridge();
  if (bridge) {
    try {
      return await bridge.saveBackup(name, content);
    } catch (cause) {
      // M1b T13-m1 (Task 9): the export fails with the catalog message, and the cause is warned, not dropped.
      throw asSyncFileError(cause, 'syncFiles.copyFailed');
    }
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return null;
}
```

- [ ] **Step 5: شغّل الاختبارات والبناء**

Run:
```bash
pnpm --filter @engaz/desktop test && pnpm --filter @engaz/app test && pnpm --filter @engaz/i18n test && pnpm typecheck && pnpm lint
pnpm --filter @engaz/desktop build && ls apps/desktop/dist
pnpm --filter @engaz/app export:web
```
Expected: desktop `43 passed` (33 + 4 + 3 + 3)، app `122 passed` (114 + 3 + 3 + 2)، i18n `87 passed` (`state.keychainLost` في القاموسين)، typecheck والـ lint نضاف، و`dist/` فيه `main.cjs` و`preload.cjs` و`endpoints.json`. فحص الديسكتوب المستخبي (المفتاح في `engaz-db-key.bin`، ومفيش نسخة متغلّفة بالـ PIN في الـ localStorage لكن فيه نسخة escrow الديسكتوب، والنسخة في `Documents/ENGAZ/backups`، والـ keychain اللي وقع بيرجع بالباسورد لنفس الجهاز ونفس المفتاح) في Task 16.

- [ ] **Step 6: Commit**

```bash
git add -A apps/desktop apps/app/src/db apps/app/src/sync-files/copy.web.ts apps/app/src/state/AppProvider.tsx packages/i18n
git commit -m "feat(desktop): database key in safeStorage behind a guarded preload bridge, with an escrow copy a password login reopens when the keychain fails (D2); export copies the app writes itself"
git push
```

---
### Task 14: stack السيرفر في الريبو (1 من 2): صورة API صغيرة، وdigests، وhealthchecks، وحدود، وUptime Kuma، و`make-env.sh` وأدوات المفتاح الرئيسي

**Files:**
- Rename: `infra/staging/` → `infra/server/` (`git mv`، والملفات القديمة `nginx/*` و`web.htaccess` و`robots.txt` بتتنقل زي ما هي؛ M1c-2 بيحدّثهم)
- Replace: `infra/server/docker-compose.yaml`، `infra/server/api.Dockerfile`، `infra/server/.env.example`
- Create: `infra/server/powersync/service.yaml`، `infra/server/make-env.sh`، `infra/server/master-key.sh`، `infra/server/RUNBOOK.md`
- Create: `apps/api/scripts/bundle.mjs`، `tools/ops/package.json`، `tools/ops/tsconfig.json`، `tools/ops/vitest.config.ts`، `tools/ops/test/make-env.test.ts`، `tools/ops/test/master-key.test.ts`
- Modify: `apps/api/package.json`، `infra/dev/docker-compose.yaml`، `infra/dev/.env.example`، `.dockerignore`، `.gitignore`

**Interfaces:**
- Consumes: `packages/db/sql/server-roles.sql` (Task 3)، و`migrate.ts` و`bootstrap-company.ts` (Task 8)، و`scripts/master-keys.ts` و`masterKeyId` (Task 6)، و`/api/health` و`CORS_ORIGINS` و`SYNC_FILE_KEY_PREVIOUS_HEX` (Tasks 4 و6).
- Produces:
  - `infra/server/docker-compose.yaml` (اسم المشروع الافتراضي `engaz-staging`، فالـ volumes بتاعة staging `engaz-staging_pg_data` و`engaz-staging_pg_storage_data` بتتاخد زي ما هي): `pg-db` (Postgres 18 بالـ digest، `wal_level=logical`، وسكريبت الأدوار متركّب على `/engaz/server-roles.sql`)، و`pg-storage`، و`powersync` (بالـ digest، بدور `engaz_powersync`، و`service.yaml` بتاع السيرفر بـ audience `engaz-server`)، و`api` (صورة `engaz-api:${ENGAZ_RELEASE:-local}`، بدور `engaz_api`)، و`migrate` (profile `tools`، بصاحب الداتابيز)، و`uptime-kuma` (profile `monitoring`). كل البورتات على `127.0.0.1` (`ENGAZ_API_PORT` 3110، `ENGAZ_POWERSYNC_PORT` 8110، `ENGAZ_PG_PORT` 5442، `ENGAZ_KUMA_PORT` 3410)، وكل خدمة ليها `mem_limit` و`cpus` وlogs محدودة (10MB × 3، سيرفر مشترك)، وapi وpowersync وPostgres ليهم healthcheck (تقرير M0). pgBackRest وخدمة الباك أب وتجربة الاسترجاع في Task 15.
  - صورة الـ API multi-stage: `node dist/server.mjs` على Node من غير devDependencies ولا tsx (تقرير M0: 1.33GB)، ومعاها `dist/migrate.mjs` و`dist/bootstrap-company.mjs` و`dist/master-keys.mjs` و`migrations/`، والـ native الوحيد `argon2@0.45.2`. `pnpm --filter @engaz/api bundle` بيعمل الـ bundles بـ esbuild.
  - `infra/server/make-env.sh new|upgrade` (مراجعة الخطة I3): `new` بيكتب `.env` و`<env>.pgbackrest` بأسرار جديدة. `upgrade <old> <new>` بيحافظ على كل قيمة في `<old>` و`<old>.pgbackrest` (باسوردات الداتابيز اللي الـ volumes اتعملت بيها، والمفتاح الرئيسي، وسر الـ JWT، وكلمة سر تشفير الباك أب، وrepo2، وأي مفتاح تاني زي `ENGAZ_RELEASE`)، وبيزوّد الناقص بس. التدوير بفلاج صريح: `--rotate-master-key` بيحط المفتاح القديم أول القايمة في `SYNC_FILE_KEY_PREVIOUS_HEX` (قرار D1)، وبيفضل فيها لحد ما `master-key.sh drop` يلاقي إن مفيش جهاز محتاجه، و`--rotate-jwt` بيعمل سر JWT جديد. على staging (قرار C17، M1c-2 Task 9): `upgrade ... --rotate-master-key --rotate-jwt`، وبعدها `master-key.sh drop` بيعدّي لأن migration `0004` مسحت كل أجهزة M0. لو `<old>.pgbackrest` مش موجود و`<old>` بيسمّي ملف في `ENGAZ_PGBACKREST_ENV` (ملف اتنسخ أو اتغيّر اسمه من غير زوجه): بيقرا الملف المسمّى، ولو مش موجود هو كمان بيرفض (exit 2) من غير ما يكتب حاجة، لأن كلمة سر تشفير جديدة مابتقراش الـ repo اللي موجود؛ كلمة سر جديدة بس لو الملف القديم مابيسمّيش ملف (M0، قرار C17) (مراجعة ثانية N2). الملفين بصلاحية 600 ومابيتكتبش عليهم أبداً، ومابيطبعش غير أسامي المفاتيح، و`ENGAZ_PGBACKREST_ENV` مسار absolute (m12).
  - `infra/server/master-key.sh` (قرار D1): `ids <env-file>` بيطبع id المفتاح الحالي وكل مفتاح قديم (زي `masterKeyId`)، و`end-sessions <env-file> <key-id> --project <p>` (قرار D-R1، مراجعة ثانية N1) بيشغّل `master-keys.mjs end-sessions` في خدمة `migrate`: بينهي جلسات الـ refresh بس لأجهزة الويب والديسكتوب النشطة اللي نسخة الـ escrow بتاعتها على المفتاح القديم ده، فكل واحد منهم يظهر له التنبيه مرة ويدخل بالباسورد مرة وبعدها يطلع من الفحص (مابيشيلش مفتاح ومابيعدّلش الملف)، و`drop <env-file> <key-id> --project <p>` بيشغّل `master-keys.mjs devices-on` في الخدمة نفسها وبيرفض طول ما فيه جهاز محتاج المفتاح، وبيطلب السطر `no device needs master key <id>` بالظبط، فأي ناتج تاني، حتى exit 0 من غير السطر، رفض (N3)، وبعدها بس بيشيله من القايمة. ولا واحد منهم بيطبع مفتاح، و`end-sessions` و`drop` بيرفضوا id مش في القايمة.
  - `infra/server/RUNBOOK.md`: `upgrade` من غير ما قيمة تضيع (I3، وملاحظة C1)، وتغيير المفتاح الرئيسي وشيل القديم (D1).
  - `infra/dev/docker-compose.yaml` بقى مثبت بالـ digest كمان (تقرير M0: الـ tags `postgres:18` وPowerSync من غير digest).
  - `.gitignore` و`.dockerignore` بيغطّوا `*.env` و`*.env.pgbackrest` (m13)، و`.dockerignore` بيشيل `e2e/out` بس مش `e2e` كله (m4: `e2e` بيبقى حزمة في الـ workspace في Task 16، والـ lockfile فيه importer ليها).
  - ops: 10 اختبارات جديدة (5 لـ `make-env.sh` و5 لـ `master-key.sh`).

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`tools/ops/package.json`:
```json
{
  "name": "@engaz/ops",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.json"
  },
  "devDependencies": {
    "@types/node": "^26.6.11",
    "vitest": "^5.1.2"
  }
}
```

`tools/ops/tsconfig.json`:
```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "types": ["node"] },
  "include": ["test", "vitest.config.ts"]
}
```

`tools/ops/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
```

`tools/ops/test/make-env.test.ts`:
```ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../../infra/server/make-env.sh', import.meta.url));
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-env-'));
  dirs.push(dir);
  return dir;
}

const run = (args: string[], cwd?: string): string => execFileSync('bash', [SCRIPT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

function parse(file: string): Record<string, string> {
  const entries = readFileSync(file, 'utf8')
    .trim()
    .split('\n')
    .map((line): [string, string] => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]);
  return Object.fromEntries(entries);
}

/** An env file from before: the database owner and storage, a master key and a JWT secret (and whatever else is given). */
function oldEnv(dir: string, extra: string[] = []): string {
  const file = path.join(dir, 'old.env');
  const lines = [
    'PG_USER=engaz',
    'PG_PASSWORD=old-owner-password',
    'PG_DB=engaz',
    'PG_STORAGE_USER=powersync_storage',
    'PG_STORAGE_PASSWORD=old-storage-password',
    'PG_STORAGE_DB=powersync_storage',
    `SYNC_FILE_KEY_HEX=${'cd'.repeat(32)}`,
    `PS_JWT_SECRET_B64URL=${'j'.repeat(43)}`,
    'ENGAZ_BACKUP_DIR=/backups/engaz/pgbackrest',
    ...extra,
  ];
  writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

describe('make-env.sh (M1c)', () => {
  it('writes every key with fresh secrets, mode 600, an absolute path to its pgBackRest file, and prints no value', () => {
    const dir = tempDir();
    // A relative <env-file>: Compose would read a relative ENGAZ_PGBACKREST_ENV from infra/server/ (review m12).
    const output = run(['new', 'server.env', '--backup-dir', '/backups/engaz/pgbackrest'], dir);
    const file = path.join(dir, 'server.env');
    const env = parse(file);
    expect(Object.keys(env)).toHaveLength(20);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
    expect(env.SYNC_FILE_KEY_PREVIOUS_HEX).toBe('');
    expect(Buffer.from(env.PS_JWT_SECRET_B64URL ?? '', 'base64url')).toHaveLength(32);
    expect(env.ENGAZ_API_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(env.ENGAZ_POWERSYNC_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(env.ENGAZ_BACKUP_DIR).toBe('/backups/engaz/pgbackrest');
    expect(path.isAbsolute(env.ENGAZ_PGBACKREST_ENV ?? '')).toBe(true);
    expect(realpathSync(env.ENGAZ_PGBACKREST_ENV ?? '')).toBe(realpathSync(`${file}.pgbackrest`));
    expect(parse(`${file}.pgbackrest`).PGBACKREST_REPO1_CIPHER_PASS).toMatch(/^[0-9a-f]{64}$/);
    for (const target of [file, `${file}.pgbackrest`]) expect(statSync(target).mode & 0o777).toBe(0o600);
    for (const value of Object.values(env).filter((entry) => entry.length >= 24)) expect(output).not.toContain(value);
  });

  it('keeps every value of the old pair on an upgrade and only adds the missing keys (review I3)', () => {
    const dir = tempDir();
    const old = oldEnv(dir, ['POWERSYNC_TAG=1.29.1']);
    writeFileSync(`${old}.pgbackrest`, `PGBACKREST_REPO1_CIPHER_PASS=${'ef'.repeat(32)}\nPGBACKREST_REPO2_TYPE=s3\n`);
    const file = path.join(dir, 'server.env');
    run(['upgrade', old, file]);
    const env = parse(file);
    expect(env).toMatchObject({
      PG_PASSWORD: 'old-owner-password',
      PG_STORAGE_PASSWORD: 'old-storage-password',
      SYNC_FILE_KEY_HEX: 'cd'.repeat(32),
      SYNC_FILE_KEY_PREVIOUS_HEX: '',
      PS_JWT_SECRET_B64URL: 'j'.repeat(43),
      ENGAZ_BACKUP_DIR: '/backups/engaz/pgbackrest',
      POWERSYNC_TAG: '1.29.1',
    });
    expect(env.ENGAZ_API_DB_PASSWORD).toMatch(/^[0-9a-f]{48}$/);
    expect(parse(`${file}.pgbackrest`)).toEqual({ PGBACKREST_REPO1_CIPHER_PASS: 'ef'.repeat(32), PGBACKREST_REPO2_TYPE: 's3' });
    // An upgrade of the result changes nothing but the path of its own pgBackRest file.
    const again = path.join(dir, 'again.env');
    run(['upgrade', file, again]);
    expect({ ...parse(again), ENGAZ_PGBACKREST_ENV: '' }).toEqual({ ...env, ENGAZ_PGBACKREST_ENV: '' });
    expect(parse(`${again}.pgbackrest`)).toEqual(parse(`${file}.pgbackrest`));
  });

  it('rotates only on request: the old master key leads the previous list, and the JWT secret is replaced (review I3, D1)', () => {
    const dir = tempDir();
    const old = oldEnv(dir, [`SYNC_FILE_KEY_PREVIOUS_HEX=${'ab'.repeat(32)}`]);
    const rotated = path.join(dir, 'rotated.env');
    const output = run(['upgrade', old, rotated, '--rotate-master-key', '--rotate-jwt']);
    const env = parse(rotated);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
    expect(env.SYNC_FILE_KEY_HEX).not.toBe('cd'.repeat(32));
    expect(env.SYNC_FILE_KEY_PREVIOUS_HEX).toBe(`${'cd'.repeat(32)},${'ab'.repeat(32)}`);
    expect(env.PS_JWT_SECRET_B64URL).not.toBe('j'.repeat(43));
    for (const value of [env.SYNC_FILE_KEY_HEX ?? '', 'cd'.repeat(32), env.PS_JWT_SECRET_B64URL ?? '']) expect(output).not.toContain(value);
    // One flag rotates one secret: --rotate-master-key alone keeps the JWT secret.
    const keyOnly = path.join(dir, 'key-only.env');
    run(['upgrade', old, keyOnly, '--rotate-master-key']);
    expect([parse(keyOnly).SYNC_FILE_KEY_PREVIOUS_HEX, parse(keyOnly).PS_JWT_SECRET_B64URL]).toEqual([`${'cd'.repeat(32)},${'ab'.repeat(32)}`, 'j'.repeat(43)]);
  });

  it('never makes a new backup cipher pass for an env file that names one: it reads the file it names, or refuses (second review N2)', () => {
    const dir = tempDir();
    // An M1c-era env file copied away without its pgBackRest pair: the file it names is gone too.
    const named = path.join(dir, 'named.pgbackrest');
    const old = oldEnv(dir, [`ENGAZ_PGBACKREST_ENV=${named}`]);
    const refused = path.join(dir, 'refused.env');
    expect(() => run(['upgrade', old, refused])).toThrow(/pgBackRest/);
    expect([existsSync(refused), existsSync(`${refused}.pgbackrest`)]).toEqual([false, false]);
    // The file it names is there: its cipher pass travels on.
    writeFileSync(named, `PGBACKREST_REPO1_CIPHER_PASS=${'ef'.repeat(32)}\n`);
    const kept = path.join(dir, 'kept.env');
    run(['upgrade', old, kept]);
    expect(parse(`${kept}.pgbackrest`)).toEqual({ PGBACKREST_REPO1_CIPHER_PASS: 'ef'.repeat(32) });
    // An old file that names none (M0, decision C17) gets a new pass.
    const m0Dir = tempDir();
    const fresh = path.join(m0Dir, 'server.env');
    run(['upgrade', oldEnv(m0Dir), fresh]);
    expect(parse(`${fresh}.pgbackrest`).PGBACKREST_REPO1_CIPHER_PASS).toMatch(/^[0-9a-f]{64}$/);
  });

  it('never writes over an existing file', () => {
    const file = path.join(tempDir(), 'server.env');
    writeFileSync(file, 'KEEP=1\n');
    expect(() => run(['new', file, '--backup-dir', '/backups/engaz/pgbackrest'])).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('KEEP=1\n');
  });
});
```

`tools/ops/test/master-key.test.ts`:
```ts
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../../infra/server/master-key.sh', import.meta.url));
const CURRENT = 'ab'.repeat(32);
const NEWER = 'cd'.repeat(32);
const OLDER = 'ef'.repeat(32);
/** The id apps/api/src/master-keys.ts gives a key; its test pins the same vector. */
const idOf = (key: string): string => createHash('sha256').update(`engaz-master-key-id-v1:${key.toLowerCase()}`).digest('hex').slice(0, 16);
const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'engaz-keys-'));
  dirs.push(dir);
  return dir;
}

function envFile(dir: string): string {
  const file = path.join(dir, 'server.env');
  writeFileSync(file, `PG_USER=engaz\nSYNC_FILE_KEY_HEX=${CURRENT}\nSYNC_FILE_KEY_PREVIOUS_HEX=${NEWER},${OLDER}\nENGAZ_RELEASE=abc\n`, { mode: 0o600 });
  return file;
}

/** A docker on PATH that logs its arguments, prints `output` (the CLI's answer) and exits with `exitCode`. */
function withFakeDocker(dir: string, exitCode: number, output = ''): NodeJS.ProcessEnv {
  const bin = path.join(dir, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'docker'), '#!/bin/sh\necho "$@" >>"$FAKE_DOCKER_LOG"\n[ -z "$FAKE_DOCKER_OUT" ] || echo "$FAKE_DOCKER_OUT"\nexit "$FAKE_DOCKER_EXIT"\n');
  chmodSync(path.join(bin, 'docker'), 0o755);
  return {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ''}`,
    FAKE_DOCKER_LOG: path.join(dir, 'docker.log'),
    FAKE_DOCKER_EXIT: String(exitCode),
    FAKE_DOCKER_OUT: output,
  };
}

const run = (args: string[], env: NodeJS.ProcessEnv = process.env): string =>
  execFileSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });

describe('master-key.sh (D1, review I2)', () => {
  it('names every key by the id the API records, never by the key', () => {
    expect(idOf('ab'.repeat(32))).toBe('19179fcec722c4db');
    const output = run(['ids', envFile(tempDir())]);
    expect(output).toBe(`current ${idOf(CURRENT)}\nprevious ${idOf(NEWER)}\nprevious ${idOf(OLDER)}\n`);
  });

  it('keeps a previous key while the device check refuses, and leaves the file as it was', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    const env = withFakeDocker(dir, 1, `1 device(s) still need master key ${idOf(OLDER)}`);
    expect(() => run(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], env)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).toContain(`--profile tools run --rm -T migrate node dist/master-keys.mjs devices-on ${idOf(OLDER)}`);
  });

  it('takes only that key out once no device needs it, keeps every other line and mode 600, and prints no key', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const output = run(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(dir, 0, `no device needs master key ${idOf(OLDER)}`));
    expect(readFileSync(file, 'utf8')).toBe(`PG_USER=engaz\nSYNC_FILE_KEY_HEX=${CURRENT}\nSYNC_FILE_KEY_PREVIOUS_HEX=${NEWER}\nENGAZ_RELEASE=abc\n`);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    for (const key of [CURRENT, NEWER, OLDER]) expect(output).not.toContain(key);
  });

  it('does not take it as clean when the check exits 0 without printing its all-clear line, as when the CLI never ran (review N3)', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    expect(() => run(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(dir, 0))).toThrow();
    expect(() => run(['drop', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(tempDir(), 0, `no device needs master key ${idOf(NEWER)}`))).toThrow();
    expect(readFileSync(file, 'utf8')).toBe(before);
  });

  it('ends the sessions of web and desktop devices on a previous key through the same service, leaves the env file alone, and refuses an id it does not hold (D-R1, review N1)', () => {
    const dir = tempDir();
    const file = envFile(dir);
    const before = readFileSync(file, 'utf8');
    const output = run(['end-sessions', file, idOf(OLDER), '--project', 'engaz-staging'], withFakeDocker(dir, 0, 'ended the sessions of 2 web or desktop device(s)'));
    expect(output).toContain('ended the sessions of 2');
    expect(readFileSync(file, 'utf8')).toBe(before);
    expect(readFileSync(path.join(dir, 'docker.log'), 'utf8')).toContain(`--profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions ${idOf(OLDER)}`);
    // Not the current key, and not an id the file does not hold: those refusals never reach docker.
    for (const id of [idOf(CURRENT), '0000000000000000']) {
      const other = tempDir();
      expect(() => run(['end-sessions', file, id, '--project', 'engaz-staging'], withFakeDocker(other, 0))).toThrow(/holds no key/);
      expect(existsSync(path.join(other, 'docker.log'))).toBe(false);
    }
  });
});
```

Run: `pnpm install && pnpm --filter @engaz/ops test`
Expected: FAIL: الـ 10 بيقعوا بـ `bash: .../infra/server/make-env.sh: No such file or directory` (وبنفس الشكل لـ `master-key.sh`).

- [ ] **Step 2: انقل الفولدر واكتب السكريبتات**

```bash
git mv infra/staging infra/server
```

في `.gitignore` بدّل السطر:
```
infra/staging/.env
```
بـ:
```
infra/server/.env
# make-env.sh writes <name>.env and <name>.env.pgbackrest anywhere (review m13)
*.env
*.env.pgbackrest
```
(`.env` و`.env.*` متغطيين من M0 زي ما هم.)

`infra/server/make-env.sh`:
```bash
#!/usr/bin/env bash
# Writes the server stack's .env and its pgBackRest secrets file (<env>.pgbackrest), mode 600. Never prints a value,
# only key names. On the server it runs there, so no secret travels.
#   make-env.sh new <env-file> --backup-dir <dir> [--cors <origins>] [--rate-limit <n>]
#   make-env.sh upgrade <old-env> <env-file> [--backup-dir <dir>] [--cors <origins>] [--rate-limit <n>]
#                       [--rotate-master-key] [--rotate-jwt]
# upgrade keeps every value of <old-env> and <old-env>.pgbackrest (the database passwords its volumes were made with,
# the master key, the JWT secret, the backup cipher pass, repo2) and only adds the keys that are missing (review I3).
# A rotation is a flag: --rotate-master-key puts the old SYNC_FILE_KEY_HEX first in SYNC_FILE_KEY_PREVIOUS_HEX (D1),
# where it stays until master-key.sh drop finds no device that needs it (RUNBOOK.md); --rotate-jwt makes a new
# PS_JWT_SECRET_B64URL. Neither file is ever overwritten.
# If <old-env>.pgbackrest is missing but <old-env> names a pgBackRest file (ENGAZ_PGBACKREST_ENV: an env file copied or
# renamed without its pair), that file is read; if it is missing too, upgrade refuses with exit 2 and writes nothing,
# because a new backup cipher pass cannot read the repo that exists (second review N2). Only an old file that names no
# pgBackRest file (M0) gets a new pass.
set -euo pipefail
umask 077

usage() {
  sed -n '2,11p' "$0" >&2
  exit 2
}
hex() { openssl rand -hex "$1"; }
b64url() { openssl rand -base64 "$1" | tr '+/' '-_' | tr -d '=\n'; }
has_key() { grep -qE "^$1=" "$2"; }
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }

KEYS='PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB ENGAZ_API_DB_PASSWORD
ENGAZ_POWERSYNC_DB_PASSWORD PS_JWT_SECRET_B64URL SYNC_FILE_KEY_HEX SYNC_FILE_KEY_PREVIOUS_HEX CORS_ORIGINS
AUTH_RATE_LIMIT_PER_MINUTE ENGAZ_BACKUP_DIR ENGAZ_PGBACKREST_ENV ENGAZ_BACKUP_PUSH_URL ENGAZ_API_PORT
ENGAZ_POWERSYNC_PORT ENGAZ_PG_PORT ENGAZ_KUMA_PORT'

# The value a key gets when the old file does not have it.
fresh() {
  case $1 in
    PG_USER | PG_DB) echo engaz ;;
    PG_STORAGE_USER | PG_STORAGE_DB) echo powersync_storage ;;
    PG_PASSWORD | PG_STORAGE_PASSWORD | ENGAZ_API_DB_PASSWORD | ENGAZ_POWERSYNC_DB_PASSWORD) hex 24 ;;
    PS_JWT_SECRET_B64URL) b64url 32 ;;
    SYNC_FILE_KEY_HEX) hex 32 ;;
    CORS_ORIGINS) echo 'https://fin.ahmedhelal.dev,http://127.0.0.1:40031' ;;
    AUTH_RATE_LIMIT_PER_MINUTE) echo 10 ;;
    ENGAZ_API_PORT) echo 3110 ;;
    ENGAZ_POWERSYNC_PORT) echo 8110 ;;
    ENGAZ_PG_PORT) echo 5442 ;;
    ENGAZ_KUMA_PORT) echo 3410 ;;
    *) echo '' ;;
  esac
}

mode=${1:-}
[ "$mode" = new ] || [ "$mode" = upgrade ] || usage
shift
old=''
if [ "$mode" = upgrade ]; then
  old=${1:-}
  [ -f "$old" ] || { echo "no such file: $old" >&2; exit 2; }
  shift
fi
out=${1:-}
[ -n "$out" ] || usage
shift
backup_dir='' cors='' rate='' rotate_master=0 rotate_jwt=0
while [ $# -gt 0 ]; do
  case $1 in
    --backup-dir) backup_dir=${2:?}; shift 2 ;;
    --cors) cors=${2:?}; shift 2 ;;
    --rate-limit) rate=${2:?}; shift 2 ;;
    --rotate-master-key) rotate_master=1; shift ;;
    --rotate-jwt) rotate_jwt=1; shift ;;
    *) usage ;;
  esac
done
if [ "$mode" = new ] && [ "$rotate_master$rotate_jwt" != 00 ]; then usage; fi
if [ -n "$old" ]; then
  for name in PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB; do
    if ! has_key "$name" "$old" || [ -z "$(value_of "$name" "$old")" ]; then
      echo "$old has no $name: its database volumes were made with one" >&2
      exit 2
    fi
  done
fi
if [ -z "$backup_dir" ] && { [ -z "$old" ] || ! has_key ENGAZ_BACKUP_DIR "$old" || [ -z "$(value_of ENGAZ_BACKUP_DIR "$old")" ]; }; then
  echo '--backup-dir is required (the old file has no ENGAZ_BACKUP_DIR)' >&2
  exit 2
fi
if [ -e "$out" ] || [ -e "$out.pgbackrest" ]; then
  echo "$out or $out.pgbackrest exists: move it away first (never overwritten)" >&2
  exit 2
fi
# Second review N2: where the backup cipher pass comes from, decided before anything is written. <old>.pgbackrest first;
# else the file <old> names in ENGAZ_PGBACKREST_ENV, and when that is gone too, refuse (has_key first, so set -e never
# stops on a missing key). No source at all (M0, decision C17): a new pass below.
pgbackrest_src=''
if [ -n "$old" ]; then
  if [ -f "$old.pgbackrest" ]; then
    pgbackrest_src="$old.pgbackrest"
  elif has_key ENGAZ_PGBACKREST_ENV "$old" && [ -n "$(value_of ENGAZ_PGBACKREST_ENV "$old")" ]; then
    named=$(value_of ENGAZ_PGBACKREST_ENV "$old")
    if [ ! -f "$named" ]; then
      echo "$old names $named as its pgBackRest file, and neither it nor $old.pgbackrest exists: a new backup cipher pass cannot read the repo that exists. Put the file back and run again" >&2
      exit 2
    fi
    pgbackrest_src=$named
  fi
fi
# Review m12: Compose reads a relative env_file path from infra/server/, not from here, so the path is absolute.
out_abs="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"

old_master=''
for key in $KEYS; do
  if [ -n "$old" ] && has_key "$key" "$old"; then value=$(value_of "$key" "$old"); else value=$(fresh "$key"); fi
  case $key in
    PS_JWT_SECRET_B64URL) if [ "$rotate_jwt" = 1 ]; then value=$(b64url 32); fi ;;
    SYNC_FILE_KEY_HEX) if [ "$rotate_master" = 1 ]; then
      old_master=$value
      value=$(hex 32)
    fi ;;
    SYNC_FILE_KEY_PREVIOUS_HEX) if [ -n "$old_master" ]; then value=$old_master${value:+,$value}; fi ;;
    CORS_ORIGINS) if [ -n "$cors" ]; then value=$cors; fi ;;
    AUTH_RATE_LIMIT_PER_MINUTE) if [ -n "$rate" ]; then value=$rate; fi ;;
    ENGAZ_BACKUP_DIR) if [ -n "$backup_dir" ]; then value=$backup_dir; fi ;;
    ENGAZ_PGBACKREST_ENV) value="$out_abs.pgbackrest" ;;
  esac
  printf '%s=%s\n' "$key" "$value" >>"$out"
done
# Every other key of the old file stays as it was (ENGAZ_RELEASE, a key a later milestone adds, an M0 leftover).
if [ -n "$old" ]; then
  known=" $(printf '%s' "$KEYS" | tr '\n' ' ') "
  (grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$old" || true) | while IFS= read -r line; do
    case $known in
      *" ${line%%=*} "*) ;;
      *) printf '%s\n' "$line" >>"$out" ;;
    esac
  done
fi
# The backup cipher pass and repo2 stay: a new pass cannot read the backups the repo already holds.
if [ -n "$pgbackrest_src" ]; then cat "$pgbackrest_src" >"$out.pgbackrest"; else : >"$out.pgbackrest"; fi
has_key PGBACKREST_REPO1_CIPHER_PASS "$out.pgbackrest" || printf 'PGBACKREST_REPO1_CIPHER_PASS=%s\n' "$(hex 32)" >>"$out.pgbackrest"

echo "wrote $out and $out.pgbackrest (mode 600) with these keys:"
cut -d= -f1 "$out" "$out.pgbackrest" | paste -sd' ' -
if [ "$rotate_master" = 1 ]; then
  echo 'SYNC_FILE_KEY_HEX is new and the old one leads SYNC_FILE_KEY_PREVIOUS_HEX: see the ids with master-key.sh ids (RUNBOOK.md)'
fi
```

`infra/server/master-key.sh`:
```bash
#!/usr/bin/env bash
# The master key after a rotation (D1, review I2). The API keeps every key of SYNC_FILE_KEY_PREVIOUS_HEX (newest first)
# for sync-file import and escrow copies, and a key may leave that list only when no device needs it any more.
#   master-key.sh ids <env-file>                                         the id of the current key, then of each previous
#   master-key.sh end-sessions <env-file> <key-id> --project <project>   ends the sessions of web and desktop devices still on that key (D-R1)
#   master-key.sh drop <env-file> <key-id> --project <project>           takes that previous key out, after the check
# A key is named by its id, never printed: the first 16 hex of SHA-256 over "engaz-master-key-id-v1:<key>", as
# apps/api/src/master-keys.ts. end-sessions and drop run master-keys.mjs in the stack's migrate service (the database
# owner). drop refuses unless the check prints "no device needs master key <id>" (an exit code alone is not enough,
# review N3) and while any device still needs the key (RUNBOOK.md). Restart the API after a drop.
set -euo pipefail
umask 077
HERE=$(cd "$(dirname "$0")" && pwd)

usage() {
  sed -n '2,10p' "$0" >&2
  exit 2
}
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }
# printf is a shell builtin: a key reaches openssl on stdin, never on a command line.
key_id() { printf 'engaz-master-key-id-v1:%s' "$1" | tr 'A-F' 'a-f' | openssl dgst -sha256 -r | cut -c1-16; }

mode=${1:-}
[ "$mode" = ids ] || [ "$mode" = end-sessions ] || [ "$mode" = drop ] || usage
shift
env_file=${1:-}
[ -f "$env_file" ] || { echo "no such file: $env_file" >&2; exit 2; }
shift
previous=''
if grep -qE '^SYNC_FILE_KEY_PREVIOUS_HEX=' "$env_file"; then previous=$(value_of SYNC_FILE_KEY_PREVIOUS_HEX "$env_file" | tr ',' ' '); fi

if [ "$mode" = ids ]; then
  echo "current $(key_id "$(value_of SYNC_FILE_KEY_HEX "$env_file")")"
  for key in $previous; do echo "previous $(key_id "$key")"; done
  exit 0
fi

id=${1:-}
[ -n "$id" ] || usage
shift
project=''
while [ $# -gt 0 ]; do
  case $1 in
    --project) project=${2:?}; shift 2 ;;
    *) usage ;;
  esac
done
[ -n "$project" ] || { echo '--project is required' >&2; exit 2; }
keep='' found=0
for key in $previous; do
  if [ "$(key_id "$key")" = "$id" ]; then found=1; else keep=${keep:+$keep,}$key; fi
done
[ "$found" = 1 ] || { echo "SYNC_FILE_KEY_PREVIOUS_HEX in $env_file holds no key with id $id (see: master-key.sh ids)" >&2; exit 2; }
cli() {
  docker compose -p "$project" -f "$HERE/docker-compose.yaml" --env-file "$env_file" --profile tools \
    run --rm -T migrate node dist/master-keys.mjs "$@"
}

if [ "$mode" = end-sessions ]; then
  # D-R1 (review N1): an active web or desktop device never meets a password login while its session works, so end its
  # refresh sessions with the quiet reason of a user disable. The env file stays as it is.
  cli end-sessions "$id"
  echo "each of those devices shows the paused banner once; after its owner signs in with the password it leaves the check"
  echo "the key stays until: master-key.sh drop $env_file $id --project $project (RUNBOOK.md, step 3a)"
  exit 0
fi

# The check (review N3): the all-clear is the exact line the CLI prints, not only an exit code, so a CLI that never ran
# (exit 0 and no output) can never drop a key. Any other answer keeps the key.
rc=0
checked=$(cli devices-on "$id") || rc=$?
checked=$(printf '%s\n' "$checked" | tr -d '\r')
printf '%s\n' "$checked"
if [ "$rc" -ne 0 ] || ! printf '%s\n' "$checked" | grep -qxF "no device needs master key $id"; then
  echo "kept: master key $id stays in SYNC_FILE_KEY_PREVIOUS_HEX until no device needs it (RUNBOOK.md)" >&2
  exit 1
fi
tmp=$(mktemp "$(dirname "$env_file")/.master-key.XXXXXX")
while IFS= read -r line || [ -n "$line" ]; do
  case $line in
    SYNC_FILE_KEY_PREVIOUS_HEX=*) printf 'SYNC_FILE_KEY_PREVIOUS_HEX=%s\n' "$keep" ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$env_file" >"$tmp"
mv "$tmp" "$env_file"
echo "master key $id left SYNC_FILE_KEY_PREVIOUS_HEX; restart the API so it reads the list again:"
echo "  docker compose -p $project -f $HERE/docker-compose.yaml --env-file $env_file up -d api"
```

`infra/server/.env.example` (الملف كله):
```
# ENGAZ server stack (infra/server). The real file is written by make-env.sh (mode 600) and never committed.
# Database owner: the migrations and the dev seed only
PG_USER=engaz
PG_PASSWORD=generate-me
PG_DB=engaz
# PowerSync bucket storage
PG_STORAGE_USER=powersync_storage
PG_STORAGE_PASSWORD=generate-me
PG_STORAGE_DB=powersync_storage
# The least-privilege roles of packages/db/sql/server-roles.sql (24+ characters, URL-safe)
ENGAZ_API_DB_PASSWORD=generate-me
ENGAZ_POWERSYNC_DB_PASSWORD=generate-me
# HS256 secret shared by the API and PowerSync (base64url of 32 random bytes) and the master key (64 hex)
PS_JWT_SECRET_B64URL=generate-me
SYNC_FILE_KEY_HEX=generate-me
# The master keys before a rotation, newest first, separated by commas, while a device may still need one (R-M6, D1;
# infra/server/master-key.sh and RUNBOOK.md); empty otherwise
SYNC_FILE_KEY_PREVIOUS_HEX=
# Browser origins of the web app and the desktop app
CORS_ORIGINS=https://fin.ahmedhelal.dev,http://127.0.0.1:40031
AUTH_RATE_LIMIT_PER_MINUTE=10
# pgBackRest: repo1's host folder (owned by uid 999) and the file with the pgBackRest secrets (and repo2, decision C8)
ENGAZ_BACKUP_DIR=generate-me
ENGAZ_PGBACKREST_ENV=generate-me
# Uptime Kuma push URL for the backup heartbeat (M1c-2); empty until the monitor exists
ENGAZ_BACKUP_PUSH_URL=
# Ports, on 127.0.0.1 only
ENGAZ_API_PORT=3110
ENGAZ_POWERSYNC_PORT=8110
ENGAZ_PG_PORT=5442
ENGAZ_KUMA_PORT=3410
```

`infra/server/api.Dockerfile` (الملف كله):
```dockerfile
# Build: the workspace with its dev dependencies, then four bundles (server, migrate, bootstrap-company, master-keys).
FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS build
WORKDIR /repo
# Node 26 images ship without corepack; install the pnpm version pinned in package.json.
RUN npm install -g pnpm@12.23.0
COPY . .
RUN pnpm install --frozen-lockfile --filter "@engaz/api..." && pnpm --filter @engaz/api run bundle

# Run: plain Node with the bundles, the migrations and argon2 (the only native module). No dev dependencies, no tsx
# (M0 report: the old image was 1.33 GB).
FROM node:26-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9
ENV NODE_ENV=production
WORKDIR /app
RUN npm install --omit=dev --no-audit --no-fund --no-save argon2@0.45.2 && chown -R node:node /app
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --from=build --chown=node:node /repo/packages/db/migrations ./migrations
USER node
EXPOSE 3000
CMD ["node", "dist/server.mjs"]
```

`apps/api/scripts/bundle.mjs`:
```js
import { build } from 'esbuild';

// The API image runs plain Node on these bundles (M0 report: no dev dependencies or tsx in the image). argon2 is native
// and installed beside them; pg-native is an optional pg add-on that is never loaded. The banner gives the CommonJS
// parts of the bundle (Fastify, pg) a require() inside an ES module.
await build({
  entryPoints: {
    server: 'src/server.ts',
    migrate: '../../packages/db/scripts/migrate.ts',
    'bootstrap-company': 'scripts/bootstrap-company.ts',
    // D1: the old-master-key check (infra/server/master-key.sh), run in the migrate service as the database owner.
    'master-keys': 'scripts/master-keys.ts',
  },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['argon2', 'pg-native'],
  banner: { js: "import { createRequire as engazCreateRequire } from 'node:module'; const require = engazCreateRequire(import.meta.url);" },
  sourcemap: 'linked',
  logLevel: 'warning',
});
console.log('api bundles: dist/server.mjs, dist/migrate.mjs, dist/bootstrap-company.mjs, dist/master-keys.mjs');
```

```bash
pnpm --filter @engaz/api add -D esbuild@0.28.2
```
وفي `apps/api/package.json` بدّل:
```json
    "seed:dev": "tsx --env-file=../../infra/dev/.env scripts/seed-dev.ts",
```
بـ:
```json
    "seed:dev": "tsx --env-file=../../infra/dev/.env scripts/seed-dev.ts",
    "bundle": "node scripts/bundle.mjs",
```

`infra/server/powersync/service.yaml`:
```yaml
# yaml-language-server: $schema=https://unpkg.com/@powersync/service-schema@latest/json-schema/powersync-config.json
# PowerSync on a server (M1c). Same as infra/dev/powersync/service.yaml except the audience, which is fixed here and
# in the compose file's JWT_AUDIENCE for the API (M0 review: the dev audience was hard-coded for every environment).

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
  audience: ["engaz-server"]
  jwks:
    keys:
      - kty: oct
        alg: HS256
        k: !env PS_JWT_SECRET_B64URL
        kid: dev-key-1
```

`infra/server/docker-compose.yaml` (الملف كله):
```yaml
# The ENGAZ stack on a server (M1c). The same file runs the staging instance on the server (project engaz-staging),
# the smoke run on a developer machine and in CI (smoke.sh, project engaz-smoke) and, later, production (another .env
# and project name). Every port is on 127.0.0.1: nginx on the host reaches the API and PowerSync. Images are pinned.
name: engaz-staging

# A shared server: no container log grows without bound.
x-logging: &logging
  logging:
    driver: json-file
    options:
      max-size: 10m
      max-file: "3"

services:
  pg-db:
    image: postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
    restart: unless-stopped
    <<: *logging
    environment:
      POSTGRES_USER: ${PG_USER:?PG_USER must be set in the .env}
      POSTGRES_PASSWORD: ${PG_PASSWORD:?PG_PASSWORD must be set in the .env}
      POSTGRES_DB: ${PG_DB:?PG_DB must be set in the .env}
      # Read by packages/db/sql/server-roles.sql through psql's \getenv, never from a command line.
      ENGAZ_API_DB_PASSWORD: ${ENGAZ_API_DB_PASSWORD:?ENGAZ_API_DB_PASSWORD must be set in the .env}
      ENGAZ_POWERSYNC_DB_PASSWORD: ${ENGAZ_POWERSYNC_DB_PASSWORD:?ENGAZ_POWERSYNC_DB_PASSWORD must be set in the .env}
    command: ["postgres", "-c", "wal_level=logical"]
    ports:
      - "127.0.0.1:${ENGAZ_PG_PORT:-5442}:5432"
    volumes:
      - pg_data:/var/lib/postgresql
      - ../../packages/db/sql/server-roles.sql:/engaz/server-roles.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \"$$POSTGRES_USER\" -d \"$$POSTGRES_DB\""]
      interval: 5s
      timeout: 5s
      retries: 20
    mem_limit: 1g
    cpus: 1.5

  pg-storage:
    image: postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
    restart: unless-stopped
    <<: *logging
    environment:
      POSTGRES_USER: ${PG_STORAGE_USER:?PG_STORAGE_USER must be set in the .env}
      POSTGRES_PASSWORD: ${PG_STORAGE_PASSWORD:?PG_STORAGE_PASSWORD must be set in the .env}
      POSTGRES_DB: ${PG_STORAGE_DB:?PG_STORAGE_DB must be set in the .env}
    volumes:
      - pg_storage_data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \"$$POSTGRES_USER\" -d \"$$POSTGRES_DB\""]
      interval: 5s
      timeout: 5s
      retries: 20
    mem_limit: 512m
    cpus: 0.5

  powersync:
    image: journeyapps/powersync-service:1.29.1@sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635
    restart: unless-stopped
    <<: *logging
    command: ["start", "-r", "unified"]
    depends_on:
      pg-db:
        condition: service_healthy
      pg-storage:
        condition: service_healthy
    environment:
      POWERSYNC_CONFIG_PATH: /config/service.yaml
      NODE_OPTIONS: --max-old-space-size=1000
      # M1c: the replication role (REPLICATION BYPASSRLS, read-only), never the database owner.
      PS_DATA_SOURCE_URI: postgres://engaz_powersync:${ENGAZ_POWERSYNC_DB_PASSWORD:?ENGAZ_POWERSYNC_DB_PASSWORD must be set in the .env}@pg-db:5432/${PG_DB:?PG_DB must be set in the .env}
      PS_STORAGE_SOURCE_URI: postgres://${PG_STORAGE_USER:?PG_STORAGE_USER must be set in the .env}:${PG_STORAGE_PASSWORD:?PG_STORAGE_PASSWORD must be set in the .env}@pg-storage:5432/${PG_STORAGE_DB:?PG_STORAGE_DB must be set in the .env}
      PS_PORT: "8080"
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL:?PS_JWT_SECRET_B64URL must be set in the .env}
    volumes:
      - ./powersync/service.yaml:/config/service.yaml:ro
      - ../dev/powersync/sync-config.yaml:/config/sync-config.yaml:ro
    ports:
      - "127.0.0.1:${ENGAZ_POWERSYNC_PORT:-8110}:8080"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://localhost:8080/probes/liveness').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 20
    mem_limit: 1200m
    cpus: 1.0

  api:
    build:
      context: ../..
      dockerfile: infra/server/api.Dockerfile
    image: engaz-api:${ENGAZ_RELEASE:-local}
    restart: unless-stopped
    <<: *logging
    depends_on:
      pg-db:
        condition: service_healthy
    environment:
      API_HOST: 0.0.0.0
      API_PORT: "3000"
      # nginx on the host reaches the container from the Docker bridge (a private address); M1c-2 sets the real client IP there.
      TRUST_PROXY: uniquelocal
      # M1c: engaz_api owns nothing and never bypasses RLS (packages/db/sql/server-roles.sql).
      DATABASE_URL: postgres://engaz_api:${ENGAZ_API_DB_PASSWORD:?ENGAZ_API_DB_PASSWORD must be set in the .env}@pg-db:5432/${PG_DB:?PG_DB must be set in the .env}
      PS_JWT_SECRET_B64URL: ${PS_JWT_SECRET_B64URL:?PS_JWT_SECRET_B64URL must be set in the .env}
      # Must match client_auth.audience in ./powersync/service.yaml.
      JWT_AUDIENCE: engaz-server
      SYNC_FILE_KEY_HEX: ${SYNC_FILE_KEY_HEX:?SYNC_FILE_KEY_HEX must be set in the .env}
      SYNC_FILE_KEY_PREVIOUS_HEX: ${SYNC_FILE_KEY_PREVIOUS_HEX:-}
      CORS_ORIGINS: ${CORS_ORIGINS:?CORS_ORIGINS must be set in the .env}
      AUTH_RATE_LIMIT_PER_MINUTE: ${AUTH_RATE_LIMIT_PER_MINUTE:-10}
    ports:
      - "127.0.0.1:${ENGAZ_API_PORT:-3110}:3000"
    healthcheck:
      test: ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
      interval: 10s
      timeout: 3s
      retries: 6
    mem_limit: 512m
    cpus: 1.0

  # One-shot, as the database owner: docker compose ... run --rm migrate
  migrate:
    image: engaz-api:${ENGAZ_RELEASE:-local}
    profiles: ["tools"]
    depends_on:
      pg-db:
        condition: service_healthy
    environment:
      DATABASE_URL: postgres://${PG_USER:?PG_USER must be set in the .env}:${PG_PASSWORD:?PG_PASSWORD must be set in the .env}@pg-db:5432/${PG_DB:?PG_DB must be set in the .env}
    command: ["node", "dist/migrate.mjs"]

  uptime-kuma:
    image: louislam/uptime-kuma:2.5.12@sha256:8e4b6bef96417ec98a35dc103c99cc64fc229a01e584e56d95d9004d2003c02a
    profiles: ["monitoring"]
    restart: unless-stopped
    <<: *logging
    ports:
      - "127.0.0.1:${ENGAZ_KUMA_PORT:-3410}:3001"
    volumes:
      - kuma_data:/app/data
    mem_limit: 256m
    cpus: 0.5

volumes:
  pg_data:
  pg_storage_data:
  kuma_data:
```

```bash
chmod +x infra/server/make-env.sh infra/server/master-key.sh
```

في `infra/dev/docker-compose.yaml` بدّل الحتتين:
```yaml
  pg-db:
    image: postgres:18
```
بـ:
```yaml
  pg-db:
    image: postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
```
و:
```yaml
  pg-storage:
    image: postgres:18
```
بـ:
```yaml
  pg-storage:
    image: postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
```
و:
```yaml
    image: journeyapps/powersync-service:${POWERSYNC_TAG}
```
بـ:
```yaml
    image: journeyapps/powersync-service:1.29.1@sha256:4c6c2c4312e7339206dfbc5cc385ae2a6e29e2908fa0b2a2d669f07f3c959635
```
وفي `infra/dev/.env.example` امسح السطر `POWERSYNC_TAG=1.29.1`.

`.dockerignore` (الملف كله):
```
**/node_modules
**/.env
**/.env.*
!**/.env.example
**/*.env
**/*.env.pgbackrest
**/dist
**/*.pem
**/*.key
**/*.p12
.git
.turbo
.superpowers
apps/app/ios
apps/app/android
apps/desktop/release
docs
e2e/out
*.mp4
SERVER.md
```

`infra/server/RUNBOOK.md`:
````markdown
# ENGAZ: تشغيل stack السيرفر

الملف ده للي بيشغّل `infra/server` على سيرفر. كل أمر بيتشغّل على السيرفر نفسه من فولدر الريبو، ومفيش سر بيتطبع أو بيتكتب على سطر أمر. `<env-file>` هو ملف الـ stack اللي `make-env.sh` كتبه (ومعاه `<env-file>.pgbackrest`)، و`<project>` اسم مشروع Compose (staging: `engaz-staging`).

## ملف الأسرار: `make-env.sh upgrade` مابيضيّعش قيمة

- `upgrade` بياخد كل قيمة من الملف القديم ومن `<old>.pgbackrest` زي ما هي: باسوردات الداتابيز (الـ volumes اتعملت بيها)، والمفتاح الرئيسي، وسر الـ JWT، وكلمة سر تشفير الباك أب، وإعدادات repo2، وأي مفتاح تاني. بيزوّد المفاتيح الناقصة بس.
- ممنوع `make-env.sh new` لسيرفر عليه داتا: كلمة سر باك أب جديدة مابتقراش الباك أبات اللي في الـ repo، ومفتاح رئيسي جديد من غير القديم بيضيّع ملفات المزامنة ونسخ الـ escrow اللي اتعملت بيه.
- من ساعة ما شركة الديمو بقى عليها أجهزة (قرار C1)، staging مابقاش للتجربة وبس: كل upgrade وكل تغيير للمفتاح الرئيسي لازم يحافظ على المفتاح القديم وعلى كلمة سر الباك أب. `upgrade` من غير فلاجات بيعمل كده.
- الملفين مابيتكتبش عليهم أبداً، و`ENGAZ_PGBACKREST_ENV` جواهم مسار absolute. عشان كده: انقل الزوج القديم لاسم تاني، واعمل الجديد بالاسم الأصلي، وبعدين شغّل الـ stack:

```bash
mv <env-file> <env-file>.before
mv <env-file>.pgbackrest <env-file>.before.pgbackrest
bash infra/server/make-env.sh upgrade <env-file>.before <env-file>
docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> up -d --wait
```

- نسخة من القيم اللي لو ضاعت الداتا مابتتقريش (المفتاح الرئيسي وكلمات سر الباك أب) بتتحفظ برا السيرفر في مدير الباسوردات بتاع أحمد، ولا في الريبو ولا في الشات.

## تغيير المفتاح الرئيسي (`SYNC_FILE_KEY_HEX`، قرار D1)

1. نفس خطوات الـ upgrade اللي فوق، بس بـ `--rotate-master-key`: المفتاح القديم بيبقى أول واحد في `SYNC_FILE_KEY_PREVIOUS_HEX`. الـ API بيفضل يقبل ملفات المزامنة اللي اتقفلت بمفتاح قديم، وبيدي مفاتيح الـ escrow القديمة في الدخول بالباسورد، فمفيش ملف ولا نسخة escrow بتضيع. (لو عايز الأجهزة الأونلاين تاخد مفتاح الملف الجديد في ثواني، مش بعد 15 دقيقة، زوّد `--rotate-jwt`.) (من M0 لـ M1c على staging، قرار C17: M1c-2 Task 9 بيعمل الـ upgrade بـ `--rotate-master-key --rotate-jwt`، وخطوة 5 بتعدّي على طول لأن migration `0004` مسحت كل جهاز خد مفتاح من مفتاح M0.)
2. أسامي المفاتيح (id، مش المفتاح نفسه):

```bash
bash infra/server/master-key.sh ids <env-file>
```

3. الأجهزة الموبايل بتنقل لوحدها: أول refresh بعد التغيير بيدي الجهاز مفتاح ملف المزامنة الجديد. أما الويب والديسكتوب فنسخة الـ escrow بتتغلّف بالمفتاح الجديد بدخول بالباسورد بس، والجهاز النشط مابيلاقيش الدخول ده في التطبيق طول ما جلسته شغالة (الـ refresh بيمدّها)، فالخطوة 3a بتعمله. الفحص بيعدّ اللي الجهاز **أثبت** إنه خزّنه، مش اللي اتبعت له: الجهاز بيطلع من القايمة في الـ refresh اللي بعد الرد اللي سلّمه المفتاح الجديد (refresh أو دخول بالباسورد)، لما يقدّم التوكن اللي جه مع الرد ده. التطبيق بيعمل الـ refresh ده لوحده خلال حوالي 15 دقيقة طول ما الجهاز أونلاين (عمر الـ access token). مين لسه محتاج مفتاح قديم:

```bash
docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on <id>
```

   - جهاز ويب أو ديسكتوب نشط: الخطوة 3a.
   - موبايل: بعد ما يتصل بالنت ويعمل refresh مرتين (الأول بيسلّمه المفتاح الجديد، والتاني بيثبت إنه خزّنه)، يعني حوالي ربع ساعة أونلاين.
   - جهاز اتلغى من غير مسح: ملفاته لسه بتتقبل وبتتحجز (A6)، فبيفضل محسوب. إلغاء عادي مايشيلوش من الفحص: لما المحاسب يستورد آخر ملف منه، صاحب الشركة يعمل له "إلغاء ومسح" (revoke + wipe).
   - جهاز عمل تسجيل خروج وهو أونلاين: بيتحسب 30 يوم من الخروج لو آخر مفتاح ملف أثبته هو القديم، عشان التصدير اللي بيسبق الخروج لسه ممكن ماوصلش للمحاسب (راجع 4). الخروج نفسه مش إثبات، فجهاز خد المفتاح الجديد في refresh وخرج قبل الـ refresh اللي بعده بيتحسب كمان. بعد الـ 30 يوم بيطلع لوحده.
   - جهاز نشط مش هيرجع (موبايل ضاع من غير ما يتلغى، أو بيانات المتصفح اتمسحت، أو خروج offline ماوصلش السيرفر، C12): بعد ما آخر ملف منه يتستورد، صاحب الشركة يعمل "إلغاء ومسح". من غير كده بيفضل محسوب وبيمنع الشيل للأبد.
   - جهاز مستخدم متوقف: لحد ما صاحب الشركة يرجّعه ويسجّل دخول بالباسورد (والـ refresh اللي بعده، لوحده خلال ربع ساعة)، أو يلغي الجهاز (إلغاء ومسح بعد استيراد ملفه).

3a. (قرار D-R1) الويب والديسكتوب النشطين اللي الفحص لسه بيعدّهم: الأمر ده بينهي جلسة الـ refresh لكل جهاز منهم بالسبب الهادي بتاع إيقاف المستخدم (`admin_disable`)، ومابيلغيش جهاز ومابيمسح حاجة ومابيلمسش موبايل. قول لأصحاب الأجهزة قبل ما تشغّله:

```bash
bash infra/server/master-key.sh end-sessions <env-file> <id> --project <project>
```

   - كل جهاز بيظهر له تنبيه "المزامنة واقفة" مرة واحدة، وصاحبه بيدوس "دخول بالباسورد" ويدخل مرة: الجهاز نفسه بيكمّل، والشغل المحلي كله موجود، ونسخة الـ escrow بتتغلّف بالمفتاح الحالي قبل ما توكن الدخول يتخزّن.
   - الجهاز بيطلع من الفحص في أول refresh بعد الدخول ده، مش في الدخول نفسه (رد الدخول ممكن يضيع في السكة)، والتطبيق بيعمله لوحده خلال حوالي 15 دقيقة طول ما الجهاز أونلاين. فشغّل الفحص (خطوة 3) تاني بعد ربع ساعة من آخر دخول.
   - جهاز دخل بالباسورد وماعملش refresh بعدها (اتقفل على طول، أو فضل offline): بيفضل في الفحص. خلّي صاحبه يفتح التطبيق عليه وهو أونلاين ربع ساعة (الـ refresh بيحصل لوحده، من غير دخول تاني)، وبعدين الفحص تاني. لو الجهاز مش هيرجع أونلاين: نفس "جهاز نشط مش هيرجع" في خطوة 3 (بعد ما آخر ملف منه يتستورد، صاحب الشركة يعمل له "إلغاء ومسح").
   - الأمر آمن يتعاد: بيجيب بس الأجهزة اللي لسه على المفتاح (جهاز كان في refresh وقت التشغيل ممكن يطلع له جلسة جديدة)، ومابينهيش تاني جلسة جهاز أحدث جلسة ليه دخول بالباسورد شغال على مفتاح غير ده (دخل وبس لسه ماعملش refresh)، فمحدش بيشوف التنبيه مرتين.
   - جهاز كان آخر رد refresh ليه ضاع في السكة ممكن يسيب صف `auth.refresh_reuse` في الـ audit بعد الأمر ده: ده متوقع ومش اختراق، ومفيش حاجة بتضيع.
   - الـ `drop` في خطوة 5 بيفضل مرفوض لحد ما الفحص (خطوة 3) يطبع `no device needs master key <id>`، ومفيش طريقة لتخطي ده.
4. قبل الشيل: كل ملف مزامنة وصل للمحاسب اتستورد (ملف اتصدّر قبل ما الجهاز ياخد المفتاح الجديد مقفول بالقديم)، ومعاهم ملفات التصدير اللي اتعملت قبل تسجيل خروج أونلاين في آخر 30 يوم.
5. الشيل خطوة متفحوصة: الأمر بيشغّل نفس الفحص وبيرفض طول ما فيه جهاز محتاج المفتاح، ولما مفيش بيشيله من الملف. وبعدها الـ API يقوم تاني عشان يقرا القايمة:

```bash
bash infra/server/master-key.sh drop <env-file> <id> --project <project>
docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> up -d --wait api
```
````

- [ ] **Step 3: شغّل الاختبارات، وفحص قصير للصور والأدوار على Docker محلي**

Run:
```bash
pnpm install
pnpm --filter @engaz/ops test && pnpm lint && pnpm typecheck
CHECK=$(mktemp -d)
bash infra/server/make-env.sh new "$CHECK/server.env" --backup-dir "$CHECK/pgbackrest" >/dev/null
check() { docker compose -p engaz-check -f infra/server/docker-compose.yaml --env-file "$CHECK/server.env" "$@"; }
check --profile tools --profile monitoring config -q && echo compose-ok
check build api && docker image ls engaz-api:local --format '{{.Size}}'
check up -d --wait pg-db pg-storage
check --profile tools run --rm -T migrate
set -a; . "$CHECK/server.env"; set +a
check exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql >/dev/null
check up -d --wait powersync api
curl -fsS "http://127.0.0.1:$ENGAZ_API_PORT/api/ready"; echo
check exec -T pg-db psql -U "$PG_USER" -d "$PG_DB" -tAc "select usename from pg_stat_activity where usename in ('engaz_api', 'engaz_powersync') group by 1 order by 1"
check --profile tools --profile monitoring down -v --remove-orphans
rm -rf "$CHECK"
pnpm stack:down && pnpm stack:up   # the dev stack on its new digests; same images as before (the digests are the ones it ran)
```
Expected:
- ops `10 passed`؛ الـ lint والـ typecheck نضاف (ومعاهم `@engaz/ops`)؛ `compose-ok`.
- صورة `engaz-api:local` أصغر من 300MB (أول بناء حوالي 5 دقايق).
- `migrations applied` (`0000..0013`)، وسكريبت الأدوار عدّى، و`{"ok":true}` من `/api/ready`، وسطرين `engaz_api` و`engaz_powersync` (الـ API وPowerSync شغالين بالأدوار الجديدة، مش بصاحب الداتابيز). بعدها `docker ps --filter name=engaz-check -q` فاضي.
- الـ dev stack بيرجع healthy على نفس الصور.
- التجربة الكاملة (converge والباك أب والاسترجاع) في Task 15.

- [ ] **Step 4: Commit**

```bash
git add -A infra .dockerignore .gitignore apps/api/package.json apps/api/scripts/bundle.mjs tools/ops pnpm-lock.yaml
git commit -m "feat(infra): server stack with least-privilege roles, digests, limits, healthchecks and Uptime Kuma; make-env keeps every value, rotations by flag; master-key tool and runbook"
git push
```

---
### Task 15: stack السيرفر في الريبو (2 من 2): pgBackRest، وتجربة الاسترجاع من repo1 وrepo2، وتجربة كاملة على Docker محلي

**Files:**
- Create: `infra/server/postgres/Dockerfile`، `infra/server/postgres/pgbackrest.conf`، `infra/server/postgres/backup-loop.sh`، `infra/server/postgres/restore-drill.sh`، `infra/server/smoke-s3.yaml`، `infra/server/smoke.sh`
- Modify: `infra/server/docker-compose.yaml`

**Interfaces:**
- Consumes: Task 14 (الـ compose، و`make-env.sh` اللي بيكتب `ENGAZ_BACKUP_DIR` و`ENGAZ_PGBACKREST_ENV` و`<env>.pgbackrest`، وصورة الـ API)، وconverge (`tools/spike`) والـ seed (`apps/api/scripts/seed-dev.ts`).
- Produces:
  - `pg-db` بقى صورة `engaz-postgres:18` (Postgres 18 بالـ digest + pgBackRest من PGDG) بـ WAL archiving، وخدمة `backup` (باك أب كل يوم 01:30 بتوقيت القاهرة: full يوم الجمعة وdiff باقي الأيام، repo1 وrepo2 لو متعرّف، وبعدها نبضة لـ Uptime Kuma لو `ENGAZ_BACKUP_PUSH_URL` موجود؛ الـ URL ده فيه توكن الـ monitor، فـ curl بياخده من config على stdin بـ `-K -`، ومابيظهرش على سطر أمر). الـ compose في الآخر هو نفس اللي M1c-2 بيستهلكه.
  - `infra/server/postgres/restore-drill.sh <project> [repo]`: تجربة استرجاع في volume مؤقت من غير ما الـ archive يتلمس. repo1: الاسترجاع والـ recovery من غير شبكة خالص. repo تاني (S3): الاسترجاع والـ recovery الاتنين على شبكة الـ stack، لأن الـ `restore_command` اللي pgBackRest بيكتبه بيفضل فيه `--repo` فالـ recovery بيجيب الـ WAL من نفس الـ repo (مراجعة M1c-2، I9)؛ ومن غير ولا بورت، وبـ `archive_mode=off`.
  - `infra/server/smoke-s3.yaml`: MinIO محلي (المخطط 4.3) على TLS بشهادة ومفاتيح للتشغيلة دي بس، لـ `smoke.sh` بس، فالاسترجاع من repo2 بيتجرب في كل smoke وفي كل CI قبل ما يتجرب على السيرفر. الصورة بالـ digest (Step 3).
  - `infra/server/smoke.sh [local|ci]`: الـ stack كله على الجهاز (أو CI): build، migrate، roles، seed بباسورد للتشغيلة دي بس، converge (`36/36 PASS`)، باك أب على repo1 وrepo2، واسترجاع من الاتنين. بيرفض يبدأ لو 8081 مشغول، وبيتشغّل تاني على Linux بعد فولدر باك أب ملك uid 999 (m11). Task 16 بيضيف عليه فحوصات الويب والديسكتوب. مابيسيبش حاجة شغالة.

- [ ] **Step 1: الفحص الفاشل**

Run:
```bash
test -f infra/server/postgres/Dockerfile && test -f infra/server/smoke-s3.yaml \
  && bash -n infra/server/postgres/restore-drill.sh && sh -n infra/server/postgres/backup-loop.sh && bash -n infra/server/smoke.sh \
  && grep -q 'archive_command=pgbackrest' infra/server/docker-compose.yaml && grep -q '^  backup:' infra/server/docker-compose.yaml \
  && echo PASS || echo FAIL
```
Expected: `FAIL`.

- [ ] **Step 2: pgBackRest في الصورة والـ compose**

`infra/server/postgres/Dockerfile`:
```dockerfile
# Postgres 18 with pgBackRest from the PGDG repository the official image already uses (spec 11: daily backups + WAL).
FROM postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
RUN apt-get update \
  && apt-get install -y --no-install-recommends pgbackrest curl ca-certificates tzdata \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -o postgres -g postgres -m 0750 /var/lib/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest
# A REPLICATION role (engaz_powersync) could open a logical slot of its own with test_decoding and read every change of
# the unpublished tables (password and refresh-token hashes). PowerSync decodes with pgoutput, which stays held to the
# publication, so the image keeps pgoutput and drops test_decoding (Task 3 review, Important 2). That closes this one
# route only: REPLICATION still allows BASE_BACKUP over the same connection (a copy of the whole cluster), which stock
# Postgres cannot refuse, so the PowerSync password is as sensitive as the owner's. Every password hash made with the
# API's pepper (Task 19, decision D-T3; on the server, all of them) stays safe from offline cracking in such a copy.
RUN rm -f /usr/lib/postgresql/18/lib/test_decoding.so \
  && rm -rf /usr/lib/postgresql/18/lib/bitcode/test_decoding /usr/lib/postgresql/18/lib/bitcode/test_decoding.index.bc \
  && test ! -e /usr/lib/postgresql/18/lib/test_decoding.so \
  && test -e /usr/lib/postgresql/18/lib/pgoutput.so
COPY pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY --chmod=0755 backup-loop.sh /usr/local/bin/engaz-backup-loop
```

`infra/server/postgres/pgbackrest.conf`:
```ini
# pgBackRest for the ENGAZ stack (spec 11). repo1 is this server's backup folder (ENGAZ_BACKUP_DIR, bind-mounted).
# repo2, the copy in another place (decision C8), exists only when PGBACKREST_REPO2_* are set in the .env.pgbackrest
# file, with its cipher pass. Both repos are encrypted; PGBACKREST_REPO1_CIPHER_PASS lives only in that file.
[global]
repo1-path=/var/lib/pgbackrest
repo1-cipher-type=aes-256-cbc
repo1-retention-full-type=time
repo1-retention-full=14
repo1-bundle=y
compress-type=zst
start-fast=y
archive-async=y
archive-push-queue-max=4GiB
spool-path=/var/spool/pgbackrest
log-path=/var/log/pgbackrest
log-level-console=info
log-level-file=detail

[engaz]
pg1-path=/var/lib/postgresql/18/docker
pg1-socket-path=/var/run/postgresql
```

`infra/server/postgres/backup-loop.sh`:
```sh
#!/bin/sh
# The backup service (spec 11): every day at ENGAZ_BACKUP_AT (Cairo time, default 01:30) a full backup on Friday and a
# differential on the other days, to repo1 and, when it is set, repo2; then a check, then the monitor's heartbeat.
#   engaz-backup-loop          run forever
#   engaz-backup-loop --now    one backup now, then exit (the smoke run and the restore drill use it)
set -eu
STANZA=engaz
RUN_AT=${ENGAZ_BACKUP_AT:-01:30}

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
repos() { if [ -n "${PGBACKREST_REPO2_TYPE:-}" ]; then echo '1 2'; else echo 1; fi; }

backup_once() {
  type='diff'
  if [ "$(TZ=Africa/Cairo date +%u)" = 5 ]; then type='full'; fi
  for repo in $(repos); do
    log "backup repo$repo type=$type"
    pgbackrest --stanza="$STANZA" --repo="$repo" --type="$type" backup
  done
  pgbackrest --stanza="$STANZA" check
  if [ -n "${ENGAZ_BACKUP_PUSH_URL:-}" ]; then
    # The push URL holds the monitor's token: curl reads it from a config on stdin (printf is a shell builtin), so the
    # token never shows on a command line (ps).
    printf 'url = "%s?status=up&msg=backup-ok"\n' "$ENGAZ_BACKUP_PUSH_URL" | curl -fsS -m 10 -K - >/dev/null || log 'the monitor did not take the heartbeat'
  fi
  log 'backup done'
}

until pg_isready -q -h /var/run/postgresql; do sleep 5; done
# Idempotent: creates the stanza the first time, checks it afterwards. Until it exists, archive_command keeps the WAL.
pgbackrest --stanza="$STANZA" stanza-create
if [ "${1:-}" = --now ]; then
  backup_once
  exit 0
fi
while true; do
  now=$(date +%s)
  next=$(TZ=Africa/Cairo date -d "today $RUN_AT" +%s)
  if [ "$next" -le "$now" ]; then next=$(TZ=Africa/Cairo date -d "tomorrow $RUN_AT" +%s); fi
  log "next backup at $(TZ=Africa/Cairo date -d "@$next" '+%Y-%m-%d %H:%M') Cairo time"
  sleep $((next - now))
  # A failed run is logged; the monitor alerts when its heartbeat stops.
  backup_once || log 'backup FAILED'
done
```

`infra/server/postgres/restore-drill.sh`:
```bash
#!/usr/bin/env bash
# Restore drill (spec 11: one every month). Restores the newest backup of repo N into a throwaway volume, starts
# Postgres on it with archiving off and no published port, and compares its row counts with the live database. The
# live stack is only read, and repo1 is mounted read-only.
#   bash infra/server/postgres/restore-drill.sh <compose-project> [repo]
set -euo pipefail
PROJECT=${1:?usage: restore-drill.sh <compose-project> [repo]}
REPO=${2:-1}
LIVE="$PROJECT-pg-db-1"
DRILL="$PROJECT-restore-drill"
IMAGE=$(docker inspect -f '{{.Config.Image}}' "$LIVE")
REPO_DIR=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/pgbackrest"}}{{.Source}}{{end}}{{end}}' "$LIVE")
PG_USER=$(docker exec "$LIVE" printenv POSTGRES_USER)
PG_DB=$(docker exec "$LIVE" printenv POSTGRES_DB)
SECRETS=$(mktemp)
cleanup() {
  docker rm -f "$DRILL" >/dev/null 2>&1 || true
  docker volume rm -f "$DRILL" >/dev/null 2>&1 || true
  rm -f "$SECRETS"
}
trap cleanup EXIT

# The cipher pass (and repo2's settings) exactly as the live container has them; never printed.
docker exec "$LIVE" sh -c 'env | grep "^PGBACKREST_"' >"$SECRETS"
# Repo 1 is a folder on this host: its restore and its recovery run with no network at all. Another repo (S3: Cloudflare
# R2 on the server, MinIO in the smoke run) is read over the network by the restore AND by the recovery, because the
# restore_command pgBackRest writes keeps --repo (M1c-2 review I9): the recovery fetches its WAL from that repo too.
# Both then run on the live stack's network; neither publishes a port, and archiving stays off.
NETWORK=none
if [ "$REPO" != 1 ]; then
  NETWORK=$(docker inspect -f '{{range $name, $net := .NetworkSettings.Networks}}{{$name}} {{end}}' "$LIVE" | awk '{ print $1 }')
fi
docker volume create "$DRILL" >/dev/null
docker run --rm --network "$NETWORK" --user postgres --env-file "$SECRETS" \
  -v "$DRILL:/var/lib/postgresql" -v "$REPO_DIR:/var/lib/pgbackrest:ro" "$IMAGE" \
  sh -c "install -d -m 0700 /var/lib/postgresql/18/docker && pgbackrest --stanza=engaz --repo=$REPO --pg1-path=/var/lib/postgresql/18/docker --archive-mode=off restore"
docker run -d --name "$DRILL" --network "$NETWORK" --user postgres --env-file "$SECRETS" -e PGDATA=/var/lib/postgresql/18/docker \
  -v "$DRILL:/var/lib/postgresql" -v "$REPO_DIR:/var/lib/pgbackrest:ro" "$IMAGE" postgres -c archive_mode=off >/dev/null

recovered() { [ "$(docker exec "$DRILL" psql -U "$PG_USER" -d "$PG_DB" -tAc 'select pg_is_in_recovery()' 2>/dev/null || true)" = f ]; }
for _ in $(seq 1 90); do
  if recovered; then break; fi
  sleep 2
done
recovered || { echo "FAIL restore drill repo$REPO: the restored database did not finish recovery"; docker logs --tail 40 "$DRILL"; exit 1; }

count() { docker exec "$1" psql -U "$PG_USER" -d "$PG_DB" -tAc "select count(*) from $2"; }
for table in companies users devices payment_vouchers journal_entries audit_log drizzle.__drizzle_migrations; do
  live=$(count "$LIVE" "$table")
  restored=$(count "$DRILL" "$table")
  echo "$table live=$live restored=$restored"
  [ "$restored" -le "$live" ] || { echo "FAIL restore drill repo$REPO: $table has more rows restored than live"; exit 1; }
done
[ "$(count "$DRILL" companies)" -gt 0 ] || { echo "FAIL restore drill repo$REPO: no company was restored"; exit 1; }
[ "$(count "$DRILL" drizzle.__drizzle_migrations)" = "$(count "$LIVE" drizzle.__drizzle_migrations)" ] || { echo "FAIL restore drill repo$REPO: the restored schema is not the live one"; exit 1; }
echo "PASS restore drill repo$REPO"
```

في `infra/server/docker-compose.yaml` بدّل:
```yaml
name: engaz-staging

# A shared server: no container log grows without bound.
```
بـ:
```yaml
name: engaz-staging

x-pgbackrest: &pgbackrest
  env_file:
    - path: ${ENGAZ_PGBACKREST_ENV:?ENGAZ_PGBACKREST_ENV must be set in the .env}
      required: true

# A shared server: no container log grows without bound.
```
وبدّل:
```yaml
  pg-db:
    image: postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
    restart: unless-stopped
    <<: *logging
    environment:
      POSTGRES_USER: ${PG_USER:?PG_USER must be set in the .env}
      POSTGRES_PASSWORD: ${PG_PASSWORD:?PG_PASSWORD must be set in the .env}
      POSTGRES_DB: ${PG_DB:?PG_DB must be set in the .env}
      # Read by packages/db/sql/server-roles.sql through psql's \getenv, never from a command line.
      ENGAZ_API_DB_PASSWORD: ${ENGAZ_API_DB_PASSWORD:?ENGAZ_API_DB_PASSWORD must be set in the .env}
      ENGAZ_POWERSYNC_DB_PASSWORD: ${ENGAZ_POWERSYNC_DB_PASSWORD:?ENGAZ_POWERSYNC_DB_PASSWORD must be set in the .env}
    command: ["postgres", "-c", "wal_level=logical"]
    ports:
      - "127.0.0.1:${ENGAZ_PG_PORT:-5442}:5432"
    volumes:
      - pg_data:/var/lib/postgresql
      - ../../packages/db/sql/server-roles.sql:/engaz/server-roles.sql:ro
```
بـ:
```yaml
  pg-db:
    build: ./postgres
    image: engaz-postgres:18
    restart: unless-stopped
    <<: [*pgbackrest, *logging]
    environment:
      POSTGRES_USER: ${PG_USER:?PG_USER must be set in the .env}
      POSTGRES_PASSWORD: ${PG_PASSWORD:?PG_PASSWORD must be set in the .env}
      POSTGRES_DB: ${PG_DB:?PG_DB must be set in the .env}
      PGBACKREST_PG1_USER: ${PG_USER:?PG_USER must be set in the .env}
      # Read by packages/db/sql/server-roles.sql through psql's \getenv, never from a command line.
      ENGAZ_API_DB_PASSWORD: ${ENGAZ_API_DB_PASSWORD:?ENGAZ_API_DB_PASSWORD must be set in the .env}
      ENGAZ_POWERSYNC_DB_PASSWORD: ${ENGAZ_POWERSYNC_DB_PASSWORD:?ENGAZ_POWERSYNC_DB_PASSWORD must be set in the .env}
    command:
      - postgres
      - -c
      - wal_level=logical
      - -c
      - archive_mode=on
      - -c
      - archive_command=pgbackrest --stanza=engaz archive-push %p
      - -c
      - archive_timeout=900
    ports:
      - "127.0.0.1:${ENGAZ_PG_PORT:-5442}:5432"
    volumes:
      - pg_data:/var/lib/postgresql
      - pg_socket:/var/run/postgresql
      - pg_spool:/var/spool/pgbackrest
      - ${ENGAZ_BACKUP_DIR:?ENGAZ_BACKUP_DIR must be set in the .env}:/var/lib/pgbackrest
      - ../../packages/db/sql/server-roles.sql:/engaz/server-roles.sql:ro
```
وبدّل:
```yaml
  uptime-kuma:
```
بـ:
```yaml
  backup:
    image: engaz-postgres:18
    restart: unless-stopped
    <<: [*pgbackrest, *logging]
    user: postgres
    depends_on:
      pg-db:
        condition: service_healthy
    environment:
      PGBACKREST_PG1_USER: ${PG_USER:?PG_USER must be set in the .env}
      ENGAZ_BACKUP_PUSH_URL: ${ENGAZ_BACKUP_PUSH_URL:-}
      ENGAZ_BACKUP_AT: ${ENGAZ_BACKUP_AT:-01:30}
    entrypoint: ["engaz-backup-loop"]
    volumes:
      - pg_data:/var/lib/postgresql
      - pg_socket:/var/run/postgresql
      - ${ENGAZ_BACKUP_DIR:?ENGAZ_BACKUP_DIR must be set in the .env}:/var/lib/pgbackrest
    mem_limit: 256m
    cpus: 0.5

  uptime-kuma:
```
وبدّل:
```yaml
volumes:
  pg_data:
  pg_storage_data:
  kuma_data:
```
بـ:
```yaml
volumes:
  pg_data:
  pg_storage_data:
  pg_socket:
  pg_spool:
  kuma_data:
```

- [ ] **Step 3: repo2 المحلي للـ smoke (MinIO) بالـ digest**

`infra/server/smoke-s3.yaml`:
```yaml
# The smoke run's repo2 (decision C8: an S3 bucket in another place, Cloudflare R2 on the server): a local MinIO over
# TLS with this run's throwaway key pair and certificate, on the stack's network. So the restore drill from repo2, whose
# recovery fetches its WAL over the network (M1c-2 review I9), runs on every smoke before it runs on the server.
# Only infra/server/smoke.sh uses this file, beside docker-compose.yaml; the server never does.
services:
  minio:
    image: __MINIO_IMAGE__
    command: ["server", "/data", "--address", ":9000", "--certs-dir", "/certs"]
    environment:
      MINIO_ROOT_USER: ${SMOKE_S3_KEY:?smoke.sh writes SMOKE_S3_KEY}
      MINIO_ROOT_PASSWORD: ${SMOKE_S3_SECRET:?smoke.sh writes SMOKE_S3_SECRET}
    volumes:
      - ${SMOKE_S3_CERTS:?smoke.sh writes SMOKE_S3_CERTS}:/certs:ro
      - s3_data:/data
    mem_limit: 512m
    cpus: 0.5

volumes:
  s3_data:
```

الخطة اتكتبت من غير نت، فالـ digest بيتقرا دلوقتي وبيتكتب مكان `__MINIO_IMAGE__` (الصورة للـ smoke والـ CI بس، عمرها ما بتشتغل على السيرفر):
```bash
docker pull minio/minio:latest >/dev/null
MINIO_IMAGE=$(docker image inspect --format '{{index .RepoDigests 0}}' minio/minio:latest)
case $MINIO_IMAGE in *minio/minio@sha256:*) echo "$MINIO_IMAGE" ;; *) echo "not a digest: $MINIO_IMAGE"; exit 1 ;; esac
sed -i.bak "s#__MINIO_IMAGE__#$MINIO_IMAGE#" infra/server/smoke-s3.yaml && rm infra/server/smoke-s3.yaml.bak
grep -c '__MINIO_IMAGE__' infra/server/smoke-s3.yaml
```
Expected: سطر `minio/minio@sha256:<64 hex>`، وبعدين `0`. (لو Docker Hub مابقاش فيه `minio/minio:latest`: نفس الأوامر على `quay.io/minio/minio:latest`. لو الاتنين مابيتسحبوش: وقّف واسأل أحمد قبل أي صورة S3 تانية، مفيش بديل متفق عليه، والـ smoke محتاج S3 على TLS بـ path-style زي R2؛ مراجعة ثانية N8.)

- [ ] **Step 4: اكتب `smoke.sh`**

`infra/server/smoke.sh`:
```bash
#!/usr/bin/env bash
# The production-like stack on this machine, never on the server (M1c): build the images, migrate, create the roles,
# seed the dev company with a password made for this run (never printed), run converge against the containers, take
# one backup to repo1 and repo2 and run a restore drill from each. repo2 is a local MinIO over TLS (smoke-s3.yaml), so a
# restore from an S3 repo has run before it runs on the server (M1c-2 review I9). Usage, from anywhere in the repo:
#   bash infra/server/smoke.sh [local|ci]
# Leaves nothing running: the stack and its volumes go at the end, and the logs stay in $OUT.
set -euo pipefail
MODE=${1:-local}
ROOT=$(git rev-parse --show-toplevel)
OUT=${ENGAZ_SMOKE_OUT:-${RUNNER_TEMP:-${TMPDIR:-/tmp}}/engaz-smoke}
PROJECT=engaz-smoke
ENV_FILE="$OUT/server.env"
cd "$ROOT"

# Review m11: the web checks serve the web build on :8081; a Metro (or anything else) there would be tested instead.
port_busy() { (exec 3<>"/dev/tcp/$1/$2") 2>/dev/null; }
if port_busy 127.0.0.1 8081 || port_busy ::1 8081; then
  echo 'FAIL smoke: port 8081 is in use (a Metro or a web server?): stop it first'
  exit 1
fi
# Review m11: after a run on Linux the backup repo belongs to the container's postgres user (uid 999).
if [ -d "$OUT" ]; then
  if [ "$(uname -s)" = Linux ]; then sudo rm -rf "$OUT"; else rm -rf "$OUT"; fi
fi
mkdir -p "$OUT/pgbackrest" "$OUT/s3-certs"
compose() { docker compose -p "$PROJECT" -f infra/server/docker-compose.yaml -f infra/server/smoke-s3.yaml --env-file "$ENV_FILE" "$@"; }
WEB_PID=''
cleanup() {
  status=$?
  if [ -n "$WEB_PID" ]; then kill "$WEB_PID" 2>/dev/null || true; fi
  compose --profile tools --profile monitoring logs --no-color >"$OUT/stack.log" 2>&1 || true
  compose --profile tools --profile monitoring down -v --remove-orphans >/dev/null 2>&1 || true
  if [ "$status" -eq 0 ]; then echo "PASS smoke ($MODE)"; else echo "FAIL smoke ($MODE): logs in $OUT"; fi
}
trap cleanup EXIT

# 1. Secrets for this run only. The backup repo must belong to the container's postgres user (uid 999) on Linux.
bash infra/server/make-env.sh new "$ENV_FILE" --backup-dir "$OUT/pgbackrest" --cors "http://localhost:8081,http://127.0.0.1:40031" --rate-limit 1000 >/dev/null
# repo2 for this run: a local MinIO with a throwaway key pair and certificate (pgBackRest talks to S3 over TLS only).
S3_KEY="smoke-$(openssl rand -hex 4)"
S3_SECRET=$(openssl rand -hex 16)
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=minio -keyout "$OUT/s3-certs/private.key" -out "$OUT/s3-certs/public.crt" 2>/dev/null
chmod 644 "$OUT/s3-certs/private.key" "$OUT/s3-certs/public.crt"
printf 'SMOKE_S3_KEY=%s\nSMOKE_S3_SECRET=%s\nSMOKE_S3_CERTS=%s\n' "$S3_KEY" "$S3_SECRET" "$OUT/s3-certs" >>"$ENV_FILE"
printf '%s\n' PGBACKREST_REPO2_TYPE=s3 PGBACKREST_REPO2_S3_ENDPOINT=minio PGBACKREST_REPO2_STORAGE_PORT=9000 \
  PGBACKREST_REPO2_STORAGE_VERIFY_TLS=n PGBACKREST_REPO2_S3_BUCKET=engaz-smoke PGBACKREST_REPO2_S3_REGION=us-east-1 \
  PGBACKREST_REPO2_S3_URI_STYLE=path PGBACKREST_REPO2_PATH=/engaz-smoke PGBACKREST_REPO2_CIPHER_TYPE=aes-256-cbc \
  PGBACKREST_REPO2_RETENTION_FULL=2 >>"$ENV_FILE.pgbackrest"
printf 'PGBACKREST_REPO2_S3_KEY=%s\nPGBACKREST_REPO2_S3_KEY_SECRET=%s\nPGBACKREST_REPO2_CIPHER_PASS=%s\n' "$S3_KEY" "$S3_SECRET" "$(openssl rand -hex 32)" >>"$ENV_FILE.pgbackrest"
if [ "$(uname -s)" = Linux ]; then sudo chown 999:999 "$OUT/pgbackrest"; fi
set -a
# shellcheck source=/dev/null
. "$ENV_FILE"
set +a

# 2. repo2's bucket first (the WAL goes to both repos from the start), then the images, the database, its roles and the rest.
compose up -d minio
# shellcheck disable=SC2016 # expanded inside the container: no secret on a command line here
bucket() { compose exec -T minio sh -c 'MC_HOST_smoke="https://$MINIO_ROOT_USER:$MINIO_ROOT_PASSWORD@localhost:9000" mc --insecure mb --ignore-existing smoke/engaz-smoke' >/dev/null 2>&1; }
for _ in $(seq 1 60); do
  if bucket; then break; fi
  sleep 2
done
bucket || { echo 'FAIL smoke: the local S3 (MinIO) did not come up'; exit 1; }
compose build
compose up -d --wait pg-db pg-storage
compose run --rm migrate
compose exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql >/dev/null
# The sync role decodes WAL only through pgoutput (held to the publication): the image has no test_decoding, so a slot
# of its own cannot stream the unpublished tables' changes (Task 3 review, Important 2). That closes this one route
# only: REPLICATION still allows BASE_BACKUP (a copy of the whole cluster), so the PowerSync password is as sensitive as
# the owner's, and only the pepper keeps a password hash in such a copy safe from offline cracking: every hash made with
# it, which on the server is all of them (Task 19, decision D-T3). Local socket, no password.
if compose exec -T pg-db psql -X -U engaz_powersync -d "$PG_DB" -tAc \
  "select pg_create_logical_replication_slot('engaz_probe', 'test_decoding')" >"$OUT/decoding-probe.log" 2>&1; then
  compose exec -T pg-db psql -X -U "$PG_USER" -d "$PG_DB" -tAc "select pg_drop_replication_slot('engaz_probe')" >/dev/null
  echo "FAIL: engaz_powersync created a test_decoding slot"
  exit 1
fi
grep -q 'could not access file' "$OUT/decoding-probe.log" || { cat "$OUT/decoding-probe.log"; echo "FAIL: unexpected decoding probe result"; exit 1; }
echo "PASS no test_decoding for the sync role"
compose up -d --wait powersync api backup

# 3. The dev company with this run's password, then converge against the API and PowerSync containers.
OWNER_URL="postgres://$PG_USER:$PG_PASSWORD@127.0.0.1:$ENGAZ_PG_PORT/$PG_DB"
DEV_SEED_PASSWORD=$(openssl rand -hex 16)
export DEV_SEED_PASSWORD
DATABASE_URL="$OWNER_URL" pnpm --filter @engaz/api exec tsx scripts/seed-dev.ts
if ! SPIKE_API_URL="http://127.0.0.1:$ENGAZ_API_PORT" POWERSYNC_URL="http://127.0.0.1:$ENGAZ_POWERSYNC_PORT" DATABASE_URL="$OWNER_URL" \
  pnpm --filter @engaz/spike exec tsx src/converge.ts >"$OUT/converge.log" 2>&1; then
  tail -n 60 "$OUT/converge.log"
  exit 1
fi
grep -E '^36/36 PASS$' "$OUT/converge.log"
# Second review N3: master-key.sh drop trusts master-keys.mjs, so the bundled CLI runs for real here, not first on a server.
# The dev devices hold the current master key: its check must refuse and say so; an id nobody holds must be clean, with
# the all-clear line drop requires; and end-sessions on that id must find no device.
CURRENT_ID=$(bash infra/server/master-key.sh ids "$ENV_FILE" | sed -n 's/^current //p')
if compose --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on "$CURRENT_ID" >"$OUT/master-key-busy.log" 2>&1; then
  echo 'FAIL smoke: the master-key check passed while devices hold the current key'
  exit 1
fi
grep -E 'device\(s\) still need master key' "$OUT/master-key-busy.log"
compose --profile tools run --rm -T migrate node dist/master-keys.mjs devices-on 0000000000000000 | grep -Fx 'no device needs master key 0000000000000000'
compose --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions 0000000000000000 | grep -F 'ended the sessions of 0 web or desktop device(s)'

# 4. (Task 16) the web and desktop checks.

# 5. One backup to repo1 and repo2, then a restore drill from each into a throwaway volume.
compose exec -T backup engaz-backup-loop --now >"$OUT/backup.log" 2>&1 || { tail -n 40 "$OUT/backup.log"; exit 1; }
grep -E 'backup repo2 type=' "$OUT/backup.log"
bash infra/server/postgres/restore-drill.sh "$PROJECT" 1
bash infra/server/postgres/restore-drill.sh "$PROJECT" 2
```

```bash
chmod +x infra/server/smoke.sh infra/server/postgres/backup-loop.sh infra/server/postgres/restore-drill.sh
```

- [ ] **Step 5: شغّل الفحص والتجربة الكاملة على Docker محلي**

Run:
```bash
# the Step 1 check again
test -f infra/server/postgres/Dockerfile && test -f infra/server/smoke-s3.yaml \
  && bash -n infra/server/postgres/restore-drill.sh && sh -n infra/server/postgres/backup-loop.sh && bash -n infra/server/smoke.sh \
  && grep -q 'archive_command=pgbackrest' infra/server/docker-compose.yaml && grep -q '^  backup:' infra/server/docker-compose.yaml \
  && echo PASS || echo FAIL
CHECK=$(mktemp -d)
bash infra/server/make-env.sh new "$CHECK/server.env" --backup-dir "$CHECK/pgbackrest" >/dev/null
docker compose -p engaz-check -f infra/server/docker-compose.yaml --env-file "$CHECK/server.env" --profile tools --profile monitoring config -q && echo compose-ok
SMOKE_S3_KEY=check SMOKE_S3_SECRET=check-only SMOKE_S3_CERTS="$CHECK" docker compose -p engaz-check -f infra/server/docker-compose.yaml -f infra/server/smoke-s3.yaml --env-file "$CHECK/server.env" config -q && echo smoke-compose-ok
rm -rf "$CHECK"
bash infra/server/smoke.sh local
```
Expected:
- `PASS`، و`compose-ok`، و`smoke-compose-ok`.
- `smoke.sh local` (حوالي 10 دقايق أول مرة بسبب البناء): الـ migrations `0000..0013`، وسكريبت الأدوار عدّى، و`PASS no test_decoding for the sync role`، و`36/36 PASS` من converge قصاد الـ API وPowerSync جوه الكونتينرات (يعني PowerSync شغال بـ `engaz_powersync` بقراية الجداول المنشورة بس، والـ API بـ `engaz_api`)، وفحص المفتاح الرئيسي على الـ bundle الحقيقي: سطر `N device(s) still need master key <id>` (والـ exit غير 0) للمفتاح الحالي، وسطر `no device needs master key 0000000000000000`، وسطر `ended the sessions of 0 web or desktop device(s)` (مراجعة ثانية N3)، وسطر `backup repo2 type=...` و`backup done` في `$OUT/backup.log`، و`PASS restore drill repo1` و`PASS restore drill repo2` بأعداد صفوف (companies ≥ 1)، وفي الآخر `PASS smoke (local)`. بعدها `docker ps --filter name=engaz-smoke -q` فاضي و`docker volume ls -q --filter name=engaz-smoke` فاضي.
- `bash infra/server/smoke.sh local` مرة تانية بيعدّي كمان (فولدر التشغيلة اللي فاتت بيتمسح، m11).
- لو converge فشل في فحص بيقرا داتا PowerSync (مثلاً 0 صفوف): يبقى دور `engaz_powersync` ناقصه صلاحية. شوف `$OUT/stack.log` (سطور powersync). الصلاحيات المطلوبة في توثيق PowerSync لـ Postgres (REPLICATION، وBYPASSRLS، وSELECT على جداول الـ publication) هي اللي في `server-roles.sql` بالظبط؛ أي سطر زيادة يتسجل في التقرير، ومن غير ما `user_credentials` و`refresh_sessions` ياخدوا أي صلاحية (I4).
- لو `PASS restore drill repo2` فشل بـ "did not finish recovery": `docker logs` للكونتينر في الرسالة؛ الـ recovery لازم يكون على نفس شبكة الاسترجاع (I9).

- [ ] **Step 6: Commit**

```bash
git add -A infra/server
git commit -m "feat(infra): pgBackRest with WAL archiving, a daily backup to both repos, a restore drill from each (S3 on the stack network), and a local smoke run with MinIO as repo2"
git push
```

---
### Task 16: فحوصات التسليم في الريبو: الويب والديسكتوب، وC1 باسمه، والخروج بشغل معلّق، والـ keychain اللي وقع

**Files:**
- Modify: `pnpm-workspace.yaml`، `.gitignore`، `infra/server/smoke.sh`
- Create: `e2e/package.json`، `e2e/serve-web.mjs`، `e2e/lib/env.mjs`، `e2e/lib/check.mjs`، `e2e/lib/stack.mjs`، `e2e/lib/roles.mjs`، `e2e/web/six-roles.mjs`، `e2e/web/c1-paused-sync.mjs`، `e2e/web/sign-out-export-wipe.mjs`، `e2e/desktop/six-roles.mjs`، `e2e/desktop/keychain-lost.mjs`

**Interfaces:**
- Consumes: `smoke.sh` (Task 15)؛ الـ testIDs (`home-<role>`، `sync-block`، `sync-block-login`، `sync-lamp`)؛ `ENGAZ_DESKTOP_*` (Tasks 12 و13)؛ سكريبتات M1b اللي اتشغّلت فعلاً (`m1b-exit-web.mjs`، `m1b-exit-electron.mjs`، و`final-c1/c1-check.mjs` في الـ scratchpad) اتنقلت هنا من غير أي قيمة سيرفر.
- Produces:
  - حزمة `@engaz/e2e` (Playwright 1.65.1) وفيها: `six-roles.mjs` على الويب (شرط M1b: الأدوار الستة بالعربي RTL ثم الإنجليزي LTR، والمهندس بعرض موبايل كمان، وملفين لفحص الاستيراد على Android في `$E2E_OUT`)، و`c1-paused-sync.mjs` (C1 بالاسم، مراجعة M1b النهائية)، و`sign-out-export-wipe.mjs` (قاعدة الشغل المحلي من الأول للآخر: خروج بسند معلّق → تصدير → موافقة → مسح، والملف المستورد بيرحّل السند على السيرفر بنفس الجهاز، والضغطة المزدوجة على "ترحيل" بترحّل سند واحد بس، M1b T12-m6)، و`desktop/six-roles.mjs` (Electron مستخبي: الأدوار الستة، والمفتاح في مخزن الديسكتوب، ومفيش نسخة متغلّفة بالـ PIN في الـ profile لكن نسخة escrow الديسكتوب موجودة، ومفيش خطأ CSP، ونسخة التصدير في `Documents/ENGAZ/backups`)، و`desktop/keychain-lost.mjs` (قرار D2: نسخة الـ keychain مابتتقريش → شاشة الدخول بالباسورد مش شاشة الخطأ → نفس الجهاز ونفس الداتابيز ونفس المفتاح رجع للـ keychain).
  - الإعدادات من البيئة بس: `E2E_WEB_URL` (`http://localhost:8081`)، `E2E_API_URL` (`http://localhost:3000`)، `E2E_COMPOSE_PROJECT` (`engaz-dev`)، `E2E_OUT` (`e2e/out`، متجاهل في git)، `DEV_SEED_PASSWORD`، `PG_USER`/`PG_DB`، `E2E_ELECTRON_ARGS`.
  - `smoke.sh` بيشغّلهم كلهم على stack السيرفر (الويب على `:8081` من `e2e/serve-web.mjs`، والديسكتوب تحت `xvfb-run` في CI).

- [ ] **Step 1: اكتب الحزمة والمكتبة**

في `pnpm-workspace.yaml` بدّل:
```yaml
  - "tools/*"
```
بـ:
```yaml
  - "tools/*"
  - "e2e"
```
وفي `.gitignore` بعد `apps/desktop/release/` ضيف:
```
e2e/out/
```

`e2e/package.json`:
```json
{
  "name": "@engaz/e2e",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "devDependencies": {
    "playwright": "1.65.1"
  }
}
```

`e2e/lib/env.mjs`:
```js
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Every setting comes from the environment; nothing here is a secret or a server address. */
export const WEB_URL = process.env.E2E_WEB_URL ?? 'http://localhost:8081';
export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:3000';
export const COMPOSE_PROJECT = process.env.E2E_COMPOSE_PROJECT ?? 'engaz-dev';
export const OUT = process.env.E2E_OUT ?? fileURLToPath(new URL('../out/', import.meta.url));
export const PIN = '482917';
mkdirSync(OUT, { recursive: true });

/** The dev seed password, from the environment only and never printed (M1b review I6). */
export function password() {
  const value = process.env.DEV_SEED_PASSWORD;
  if (!value) throw new Error('DEV_SEED_PASSWORD is required (set -a; . infra/dev/.env; set +a)');
  return value;
}
```

`e2e/lib/check.mjs`:
```js
export function check(condition, message) {
  if (!condition) throw new Error(`FAIL: ${message}`);
  console.log(`PASS ${message}`);
}
```

`e2e/lib/stack.mjs`:
```js
import { execFileSync } from 'node:child_process';
import { API_URL, COMPOSE_PROJECT } from './env.mjs';

export const PG_CONTAINER = `${COMPOSE_PROJECT}-pg-db-1`;
export const SYNC_CONTAINER = `${COMPOSE_PROJECT}-powersync-1`;

/** Read-only SQL through the stack's own psql (PG_USER and PG_DB from the sourced .env; nothing is printed). */
export function sql(query) {
  const user = process.env.PG_USER;
  const db = process.env.PG_DB;
  if (!user || !db) throw new Error('PG_USER and PG_DB are required (source the stack .env)');
  return execFileSync('docker', ['exec', PG_CONTAINER, 'psql', '-U', user, '-d', db, '-tAc', query], { encoding: 'utf8' }).trim();
}

export function docker(...args) {
  execFileSync('docker', args, { stdio: 'ignore' });
}

export async function waitHealthy(container, timeoutMs) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const health = execFileSync('docker', ['inspect', '-f', '{{.State.Health.Status}}', container], { encoding: 'utf8' }).trim();
    if (health === 'healthy') return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`FAIL: ${container} did not come back healthy`);
}

export async function apiJson(method, path, token, body) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}`);
  return response.status === 204 ? null : response.json();
}

export const isLogin = (response) => response.url().endsWith('/api/auth/login') && response.request().method() === 'POST';

/** Only ids and the status leave a login response; tokens and keys are never printed. */
export async function readLogin(pending) {
  const response = await pending;
  const body = await response.json();
  return { status: response.status(), deviceId: body.device?.id ?? null, deviceCode: body.device?.code ?? null, userId: body.user?.id ?? null };
}
```

`e2e/lib/roles.mjs`:
```js
import { PIN } from './env.mjs';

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
  await page.getByLabel('الباسورد', { exact: true }).fill(password);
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
```

`e2e/serve-web.mjs`:
```js
// The web export served on localhost with the single-page fallback, for the E2E checks only (on the server the web
// root is served by the hosting panel's web server). Both loopback addresses, so "localhost" works either way.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const [root = 'apps/app/dist', port = '8081'] = process.argv.slice(2);
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
};
const base = path.resolve(root);

async function handle(request, response) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  let file = path.resolve(base, `.${pathname}`);
  if (file !== base && !file.startsWith(base + path.sep)) {
    response.writeHead(403).end();
    return;
  }
  const isFile = await stat(file).then((entry) => entry.isFile(), () => false);
  if (!isFile) file = path.join(base, 'index.html');
  response.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
  createReadStream(file).pipe(response);
}

for (const host of ['127.0.0.1', '::1']) {
  http
    .createServer((request, response) => void handle(request, response))
    .on('error', (error) => console.warn(`not listening on ${host}: ${error.message}`))
    .listen(Number(port), host);
}
console.log(`serving ${base} on http://localhost:${port}`);
```

- [ ] **Step 2: اكتب فحوصات الويب**

`e2e/web/six-roles.mjs`:
```js
// M1b delivery criterion 2 on the web, now in the repo (M1b final review, recommendation 1): every role signs in and
// sees its home in Arabic (RTL), then in English (LTR), at desktop width, and the engineer also at phone width. Then two
// files for the Android import check: a real export of a web device, and a file that is not a sync file.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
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
  await (await download).saveAs(join(OUT, 'import-ok.ezsync'));
  writeFileSync(join(OUT, 'import-bad.ezsync'), 'not a sync file\n');
  console.log('PASS web export: two files for the Android import check');
  await context.close();
} finally {
  await browser.close();
}
```

`e2e/web/c1-paused-sync.mjs`:
```js
// M1b final review C1, by name (M1b carry-forward): the session ends, or the user is disabled and enabled again, while
// the device is out of reach -> the paused-sync banner on every screen and layout -> local work and an export while
// paused -> a password login from the banner -> the SAME device uploads its queued vouchers -> the lamp says synced.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { check } from '../lib/check.mjs';
import { OUT, password, PIN, WEB_URL } from '../lib/env.mjs';
import { apiJson, docker, isLogin, readLogin, sql, SYNC_CONTAINER, waitHealthy } from '../lib/stack.mjs';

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

const browser = await chromium.launch({ headless: true });
const errors = [];
let owner = null;
let disabledUser = null;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 160)}`);
  });

  // 1. A new web device for the accountant, synced.
  await page.goto(WEB_URL);
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(USER, { timeout: 180_000 });
  await page.getByLabel('الباسورد', { exact: true }).fill(PASSWORD);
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
  check(true, `cash box "${boxName}" synced to the device`);

  // 3. Out of reach: the sync service stops and the page's upload route is cut; a voucher posted now waits in the queue.
  await page.route('**/api/sync/upload', (route) => route.abort());
  docker('stop', SYNC_CONTAINER);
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
  docker('start', SYNC_CONTAINER);
  await waitHealthy(SYNC_CONTAINER, 120_000);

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
  check(secondVoucher !== firstVoucher, `local work goes on while paused: voucher ${secondVoucher} posted behind the banner`);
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
  await page.unroute('**/api/sync/upload');
  await loginButton.click();
  await page.getByLabel('الباسورد', { exact: true }).waitFor({ timeout: 30_000 });
  check(await page.getByText(EXPIRED, { exact: true }).isVisible(), 'the password screen repeats why sync waits');
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).fill(USER);
  await page.getByLabel('الباسورد', { exact: true }).fill(PASSWORD);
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
} finally {
  try {
    docker('start', SYNC_CONTAINER);
  } catch {
    console.log('WARN could not start the sync container');
  }
  if (owner && disabledUser) await apiJson('PATCH', `/api/admin/users/${disabledUser}`, owner.accessToken, { disabled: false }).catch(() => undefined);
  // The owner's script device is retired (A7 sign-out), so no live owner session is left behind.
  if (owner) await apiJson('POST', '/api/auth/logout', null, { refreshToken: owner.refreshToken, deviceId: owner.device.id }).catch(() => undefined);
  await browser.close();
}
console.log(errors.length === 0 ? 'PASS no page errors' : `INFO console/page errors (${errors.length}, the stopped sync service and the cut route are expected):\n${[...new Set(errors)].join('\n')}`);
```

`e2e/web/sign-out-export-wipe.mjs`:
```js
// The local-work rule end to end (M1a A7, M1b final review I2): the accountant signs out with a voucher that never
// reached the server -> export first -> an explicit yes -> wipe. The exported file still holds the voucher, and the
// owner's import posts it on the server as the accountant's device (a signed-out device's file applies, A7 round 2).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { check } from '../lib/check.mjs';
import { OUT, password, PIN, WEB_URL } from '../lib/env.mjs';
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
  await page.getByLabel('الباسورد', { exact: true }).fill(PASSWORD);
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

  const result = await apiJson('POST', '/api/sync/import-file', owner.accessToken, { file: readFileSync(saved, 'utf8') });
  check(result.applied >= 1, `the owner imported the exported file: ${JSON.stringify(result)}`);
  const row = sql(`select status || ' ' || (device_id = '${device.deviceId}') from payment_vouchers where doc_number = '${number}'`);
  check(row === 'posted true', `${number} reached the server as posted, from the accountant's device`);
  check(sql(`select count(*) from payment_vouchers where device_id = '${device.deviceId}'`) === '1', 'the double click posted one voucher, not two (T12-m6)');
  await context.close();
} finally {
  if (owner) await apiJson('POST', '/api/auth/logout', null, { refreshToken: owner.refreshToken, deviceId: owner.device.id }).catch(() => undefined);
  await browser.close();
}
```

- [ ] **Step 3: اكتب فحص الديسكتوب**

`e2e/desktop/six-roles.mjs`:
```js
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
```

`e2e/desktop/keychain-lost.mjs`:
```js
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
```

- [ ] **Step 4: وصّلهم بـ `smoke.sh`**

في `infra/server/smoke.sh` بدّل:
```bash
# 4. (Task 16) the web and desktop checks.
```
بـ:
```bash
# 4. The web and desktop checks against this stack: a web build that talks to it, served on :8081 (CORS allows it).
EXPO_PUBLIC_API_URL="http://localhost:$ENGAZ_API_PORT" EXPO_PUBLIC_POWERSYNC_URL="http://localhost:$ENGAZ_POWERSYNC_PORT" \
  pnpm --filter @engaz/app export:web >"$OUT/export-web.log" 2>&1 || { tail -n 40 "$OUT/export-web.log"; exit 1; }
pnpm --filter @engaz/desktop build >"$OUT/desktop-build.log" 2>&1
node e2e/serve-web.mjs apps/app/dist 8081 >"$OUT/serve-web.log" 2>&1 &
WEB_PID=$!
export E2E_WEB_URL=http://localhost:8081 E2E_API_URL="http://localhost:$ENGAZ_API_PORT" E2E_COMPOSE_PROJECT="$PROJECT" E2E_OUT="$OUT/e2e"
export ENGAZ_CONNECT_ORIGINS="http://localhost:$ENGAZ_API_PORT http://localhost:$ENGAZ_POWERSYNC_PORT ws://localhost:$ENGAZ_POWERSYNC_PORT"
node e2e/web/six-roles.mjs
node e2e/web/c1-paused-sync.mjs
node e2e/web/sign-out-export-wipe.mjs
desktop() { if [ "$MODE" = ci ]; then xvfb-run -a node "$@"; else node "$@"; fi; }
desktop e2e/desktop/six-roles.mjs
desktop e2e/desktop/keychain-lost.mjs
```

- [ ] **Step 5: شغّل كله**

Run:
```bash
pnpm install
pnpm --filter @engaz/e2e exec playwright install chromium
pnpm lint
bash infra/server/smoke.sh local
```
Expected (كل حاجة headless، ومفيش نافذة على الشاشة؛ الـ Dock ممكن يبان لحظة على ماك، T20-m2):
- converge `36/36 PASS`.
- الويب: 7 سطور `PASS web ...` و`PASS web export`.
- C1: كل سطور `PASS` (نفس فحوصات تشغيلة M1b)، و`PASS no page errors` أو `INFO` فيها بس الأخطاء المتوقعة (خدمة المزامنة الواقفة، والمسار المقطوع، و401 الـ refresh).
- الخروج بشغل معلّق: 7 سطور `PASS`، آخرهم `PV-W..-2026-...... reached the server as posted, from the accountant's device` و`the double click posted one voucher, not two (T12-m6)`.
- الديسكتوب: لكل دور `no window on the screen`، و`PASS desktop <role>`، و`the database key is in the desktop key store`، و`no PIN-wrapped key in the web profile (A16)`، و`the escrow copy a password login reopens is in the profile (D2)`، و`no Content-Security-Policy error`، وللمهندس `the export left its copy in Documents/ENGAZ/backups`. وبعدهم `keychain-lost.mjs`: `the next start shows the password login and says why (state.keychainLost)`، و`the password login resumed as the same device`، و`the same database opened, with no new PIN`، و`the same key is sealed into the keychain store again`.
- `backup repo2 type=...`، و`PASS restore drill repo1`، و`PASS restore drill repo2`، و`PASS smoke (local)`. بعدها مفيش Electron ولا Chromium شغال (`pgrep -f 'apps/desktop|chrome-headless' ` فاضي) ومفيش حاجة على 8081.
- لو الديسكتوب طلّع خطأ CSP: صلّح `contentSecurityPolicy` في `apps/desktop/src/security.ts` بأقل إضافة تخلي الخطأ يختفي، وضيف الحالة لـ `security.test.ts`، ووثّق السبب في الكود.

- [ ] **Step 6: Commit**

```bash
git add pnpm-workspace.yaml .gitignore pnpm-lock.yaml e2e infra/server/smoke.sh
git commit -m "test(e2e): M1b exit checks in the repo: six roles on web and desktop, C1 by name, sign-out keeps local work, one voucher per double click, the desktop keychain lost and back (D2)"
git push
```

---
### Task 17: Android على emulator صريح: الأدوار الستة، والاستيراد، وC1، والداتابيز القديمة بتفتح، والملف القديم بيتمسح

**Files:**
- Modify: `apps/app/app/vouchers.tsx` (testIDs بس)
- Create: `e2e/android/lib.sh`، `e2e/android/start-emulator.sh`، `e2e/android/build-apk.sh`، `e2e/android/run.sh`، `e2e/android/owner.mjs`
- Create: `e2e/android/flows/cold-start.yaml`، `signin.yaml`، `role.yaml`، `pick.yaml`، `import.yaml`، `import-gate.yaml`، `home.yaml`، `sign-out-empty.yaml`، `legacy-first-start.yaml`، `legacy-open.yaml`، `c1-wait-box.yaml`، `c1-post.yaml`، `c1-resume.yaml`

**Interfaces:**
- Consumes: `import-ok.ezsync` و`import-bad.ezsync` من `e2e/web/six-roles.mjs` (Task 16)، و`apiJson` و`password()` من `e2e/lib`، والـ testIDs بتاعة M1b وTask 9 (`sync-block`، `sync-block-login`)، وTask 11 (raw key، `allowBackup`، مسح الملف القديم).
- Produces:
  - `testID="voucher-amount"` و`testID="voucher-post"` على شاشة السندات.
  - `e2e/android/start-emulator.sh`: `engaz-test` headless على `ENGAZ_EMULATOR_PORT` (الافتراضي `5556`)، بيرفض `5554` وبيرفض أي جهاز تاني على البورت.
  - `e2e/android/build-apk.sh debug` (الشجرة الحالية، الـ JavaScript من Metro) و`build-apk.sh legacy <ref>` (commit قديم كـ release، الـ JavaScript جوه الـ APK، في git worktree مؤقت)؛ prebuild + Gradle، ومش `expo run:android` (بيعمل reverse على كل جهاز موصّل).
  - `e2e/android/flows/cold-start.yaml` (مراجعة الخطة I1): الـ APK الـ debug هو dev client، فـ `launchApp` لوحده بيقف عند الـ launcher. الـ flow ده بيعمل `stopApp` وبعدين `openLink` على Metro (`__expo_url=http://localhost:8081`، و`__expo_disable_onboarding=1`، و`__expo_disable_fab=1`) وبيقفل الـ dev menu لو ظهر (الطريقة اللي اشتغلت في M1a وM1b Task 20). `signin.yaml` بيشغّله بعد `launchApp: clearState: true`، و`legacy-open.yaml` و`c1-resume.yaml` بيشغّلوه بدل `launchApp`؛ `legacy-first-start.yaml` زي ما هو (الـ APK القديم release، مالوش launcher).
  - `e2e/android/run.sh`: كل أمر `adb` بـ `-s "$ENGAZ_ANDROID_SERIAL"`، والباسورد من البيئة كـ `MAESTRO_PASSWORD` (Maestro بيدي كل متغير `MAESTRO_*` للـ flows)، فمابيظهرش على سطر أمر `maestro` (مراجعة الخطة m1)، وكل log Maestro بيعدّي على `redact`، و`--debug-output` بتاع Maestro على فولدر مؤقت بيتمسح مع التشغيلة (مابيسيبش الباسورد في `~/.maestro/tests`، مراجعة ثانية N8). السطور: `PASS mobile legacy-database-opens`، `PASS mobile no-backup`، الأدوار الستة، `import`، `import-gate`، `PASS mobile old-database-file-deleted`، و`PASS mobile C1 ...` (C1 على Android، M1b re-review).
  - الإثبات اليدوي على iPhone للحاجات دي في M1c-2 (TestFlight)؛ مفيش iOS simulator (بيفتح نافذة).

- [ ] **Step 1: الـ testIDs (الكود الوحيد اللي بيتغيّر في التطبيق)**

في `apps/app/app/vouchers.tsx` بدّل:
```tsx
          <Field label={t('vouchers.amount')} keyboardType="decimal-pad" ltr value={amount} onChangeText={setAmount} />
```
بـ:
```tsx
          <Field testID="voucher-amount" label={t('vouchers.amount')} keyboardType="decimal-pad" ltr value={amount} onChangeText={setAmount} />
```
وبدّل:
```tsx
          <Clay variant="primary" label={t('vouchers.post')} busy={busy} disabled={words === null || target === null} onPress={() => void post()} />
```
بـ:
```tsx
          <Clay testID="voucher-post" variant="primary" label={t('vouchers.post')} busy={busy} disabled={words === null || target === null} onPress={() => void post()} />
```

- [ ] **Step 2: اكتب السكريبتات**

`e2e/android/lib.sh`:
```bash
# Shared by the Android E2E scripts. Never a physical phone, never another project's emulator: every adb command names
# ENGAZ_ANDROID_SERIAL, which must be the headless engaz-test emulator on an explicit port (never 5554).
APP_ID=com.engaz.erp.dev
: "${ENGAZ_EMULATOR_PORT:=5556}"
ENGAZ_ANDROID_SERIAL="emulator-$ENGAZ_EMULATOR_PORT"
if [ "$ENGAZ_EMULATOR_PORT" = 5554 ]; then
  echo "FAIL: port 5554 may be another project's emulator; set ENGAZ_EMULATOR_PORT to a free even port (default 5556)" >&2
  exit 1
fi
adb_() { adb -s "$ENGAZ_ANDROID_SERIAL" "$@"; }
is_engaz_test() { [ "$(adb_ emu avd name 2>/dev/null | head -n 1 | tr -d '\r')" = engaz-test ]; }
# Fixed-string replacement (awk index, no regex); the secret comes from the environment, never from the command line.
redact() { awk 'BEGIN { secret = ENVIRON["DEV_SEED_PASSWORD"] } { if (secret != "") while ((i = index($0, secret)) > 0) $0 = substr($0, 1, i - 1) "***" substr($0, i + length(secret)); print }'; }
wait_until() { # seconds, failure message, then the command to poll
  local deadline=$((SECONDS + $1)) message=$2
  shift 2
  until "$@"; do
    if [ "$SECONDS" -ge "$deadline" ]; then
      echo "FAIL: $message" >&2
      exit 1
    fi
    sleep 5
  done
}
```

`e2e/android/start-emulator.sh`:
```bash
#!/usr/bin/env bash
# Boots the engaz-test AVD headless (-no-window) on ENGAZ_EMULATOR_PORT (default 5556). A port another device holds is
# refused, so another project's emulator is never touched.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
. "$ROOT/e2e/android/lib.sh"
OUT=${E2E_OUT:-$ROOT/e2e/out}
mkdir -p "$OUT"
if adb devices | tr -d '\r' | grep -q "^$ENGAZ_ANDROID_SERIAL[[:space:]]"; then
  is_engaz_test || { echo "FAIL: $ENGAZ_ANDROID_SERIAL is another device; pick another ENGAZ_EMULATOR_PORT" >&2; exit 1; }
  echo "engaz-test already runs as $ENGAZ_ANDROID_SERIAL"
  exit 0
fi
emulator -avd engaz-test -port "$ENGAZ_EMULATOR_PORT" -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect >"$OUT/emulator.log" 2>&1 &
booted() { [ "$(adb_ shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; }
wait_until 300 "the emulator did not boot in 5 minutes (see $OUT/emulator.log)" booted
is_engaz_test || { echo "FAIL: $ENGAZ_ANDROID_SERIAL booted but is not engaz-test" >&2; exit 1; }
echo "engaz-test booted as $ENGAZ_ANDROID_SERIAL"
```

`e2e/android/build-apk.sh`:
```bash
#!/usr/bin/env bash
# Builds an APK of the dev app (com.engaz.erp.dev) with prebuild + Gradle. Never `expo run:android`: its launch step
# reverses ports on every attached device. Touches no device.
#   build-apk.sh debug              the current tree, JavaScript from Metro          -> $E2E_OUT/engaz-debug.apk
#   build-apk.sh legacy <git-ref>   that commit as a release build, JavaScript inside -> $E2E_OUT/engaz-legacy.apk
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
OUT=${E2E_OUT:-$ROOT/e2e/out}
mkdir -p "$OUT"
kind=${1:-}

build_in() { # app dir, gradle task, apk inside the app dir, output file
  # --clean: the native project always comes fresh from app.json (allowBackup, plugins), never from an older prebuild.
  if ! (cd "$1" && CI=1 npx expo prebuild --platform android --clean --no-install && cd android && ./gradlew --quiet "$2") >"$OUT/gradle-$kind.log" 2>&1; then
    tail -n 40 "$OUT/gradle-$kind.log"
    exit 1
  fi
  cp "$1/$3" "$4"
}

case $kind in
  debug)
    build_in "$ROOT/apps/app" assembleDebug android/app/build/outputs/apk/debug/app-debug.apk "$OUT/engaz-debug.apk"
    ;;
  legacy)
    ref=${2:?usage: build-apk.sh legacy <git-ref>}
    tree=$(mktemp -d "${TMPDIR:-/tmp}/engaz-legacy-XXXXXX")
    git -C "$ROOT" worktree add --detach "$tree" "$ref" >/dev/null
    trap 'git -C "$ROOT" worktree remove --force "$tree" >/dev/null 2>&1 || true' EXIT
    (cd "$tree" && pnpm install --frozen-lockfile) >"$OUT/legacy-install.log" 2>&1 || { tail -n 40 "$OUT/legacy-install.log"; exit 1; }
    build_in "$tree/apps/app" assembleRelease android/app/build/outputs/apk/release/app-release.apk "$OUT/engaz-legacy.apk"
    ;;
  *)
    echo 'usage: build-apk.sh debug | legacy <git-ref>' >&2
    exit 2
    ;;
esac
echo "built $OUT/engaz-$kind.apk"
```

`e2e/android/owner.mjs`:
```js
// The owner's side of the Android C1 check, through the admin API; the password comes from the environment only.
//   node e2e/android/owner.mjs box <deviceId> <name> <accountCode>     a cash box that device pays out of (spec 5.4)
//   node e2e/android/owner.mjs disable-enable <userId>                  the user's refresh sessions end quietly (R1)
import { password } from '../lib/env.mjs';
import { apiJson } from '../lib/stack.mjs';

const [command, ...args] = process.argv.slice(2);
const owner = await apiJson('POST', '/api/auth/login', null, { identifier: 'owner@engaz.test', password: password(), device: { kind: 'web' } });
try {
  if (command === 'box') {
    const [deviceId, name, accountCode] = args;
    const box = await apiJson('POST', '/api/admin/cash-boxes', owner.accessToken, { name, kind: 'cash', accountCode });
    await apiJson('PUT', `/api/admin/cash-boxes/${box.id}/owner`, owner.accessToken, { deviceId });
    console.log(`cash box "${name}" -> ${deviceId}`);
  } else if (command === 'disable-enable') {
    const [userId] = args;
    await apiJson('PATCH', `/api/admin/users/${userId}`, owner.accessToken, { disabled: true });
    await apiJson('PATCH', `/api/admin/users/${userId}`, owner.accessToken, { disabled: false });
    console.log(`user ${userId} disabled, then enabled again`);
  } else {
    throw new Error('usage: owner.mjs box <deviceId> <name> <accountCode> | disable-enable <userId>');
  }
} finally {
  await apiJson('POST', '/api/auth/logout', null, { refreshToken: owner.refreshToken, deviceId: owner.device.id }).catch(() => undefined);
}
```

`e2e/android/run.sh`:
```bash
#!/usr/bin/env bash
# The Android checks on the headless engaz-test emulator (M1b exit, plus M1c): a database from before M1c still opens
# (decision C3), the manifest allows no backup (C14), the six roles in Arabic then English, sync-file import and its
# gate, a wipe deletes the old database file (R-M10), and C1 by name. Needs, from the repo root after
# `set -a; . infra/dev/.env; set +a`: the dev stack (pnpm stack:up), the dev API on :3000, e2e/out/import-*.ezsync
# (e2e/web/six-roles.mjs), start-emulator.sh, and both APKs from build-apk.sh. Starts Metro itself and stops it.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
. "$ROOT/e2e/android/lib.sh"
: "${DEV_SEED_PASSWORD:?DEV_SEED_PASSWORD is required (set -a; . infra/dev/.env; set +a)}"
: "${PG_USER:?PG_USER is required (set -a; . infra/dev/.env; set +a)}"
# Review m1: the flows read the password as ${MAESTRO_PASSWORD} (Maestro hands every MAESTRO_* variable to them), so it
# is never on maestro's command line (visible in ps). The log redaction below still masks it.
export MAESTRO_PASSWORD="$DEV_SEED_PASSWORD"
OUT=${E2E_OUT:-$ROOT/e2e/out}
FLOWS="$ROOT/e2e/android/flows"
# Second review N8: Maestro keeps every resolved command, the typed password included, under ~/.maestro/tests. Its debug
# output goes to a folder made for this run instead, and cleanup deletes it.
MAESTRO_DEBUG=$(mktemp -d)
cd "$ROOT"
is_engaz_test || { echo "FAIL: $ENGAZ_ANDROID_SERIAL is not the engaz-test emulator (run start-emulator.sh)" >&2; exit 1; }
for file in engaz-debug.apk engaz-legacy.apk import-ok.ezsync import-bad.ezsync; do
  test -s "$OUT/$file" || { echo "missing $OUT/$file" >&2; exit 1; }
done
curl -fs http://localhost:3000/api/health >/dev/null || { echo 'FAIL: the dev API is not up on :3000' >&2; exit 1; }

cleanup() {
  rm -rf "$MAESTRO_DEBUG"
  lsof -ti tcp:8081 -sTCP:LISTEN | xargs kill 2>/dev/null || true
  for port in 3000 8080 8081; do adb_ reverse --remove "tcp:$port" 2>/dev/null || true; done
  adb_ shell rm -f /sdcard/Download/import-ok.ezsync /sdcard/Download/import-bad.ezsync 2>/dev/null || true
}
trap cleanup EXIT

sql() { docker exec engaz-dev-pg-db-1 psql -U "$PG_USER" -d "$PG_DB" -tAc "$1"; }
reverse() { for port in "$@"; do adb_ reverse "tcp:$port" "tcp:$port" >/dev/null; done; }
flow() { # name, then the maestro test arguments
  local name=$1
  shift
  local log="$OUT/maestro-$name.log"
  if maestro --device "$ENGAZ_ANDROID_SERIAL" test --debug-output "$MAESTRO_DEBUG/$name" "$@" 2>&1 | redact >"$log"; then
    echo "PASS mobile $name"
  else
    echo "FAIL mobile $name (log with the password masked: $log)"
    tail -n 40 "$log"
    exit 1
  fi
}
role() { flow "$1" -e EMAIL="$1" -e TITLE_AR="$2" -e TITLE_EN="$3" "$FLOWS/role.yaml"; }

# 1. Decision C3: the app from before M1c (release build, its own JavaScript) makes its database with the passphrase
#    form; the M1c build over it (same package and debug key) must open that database, so its login screen shows.
adb_ uninstall "$APP_ID" >/dev/null 2>&1 || true
adb_ install "$OUT/engaz-legacy.apk" >/dev/null
flow legacy-first-start "$FLOWS/legacy-first-start.yaml"
adb_ install -r "$OUT/engaz-debug.apk" >/dev/null
(cd apps/app && EXPO_PUBLIC_DEV_HOST=localhost CI=1 npx expo start --port 8081 >"$OUT/metro.log" 2>&1 &)
metro_up() { curl -fs http://localhost:8081/status | grep -q running; }
wait_until 240 "Metro did not start (see $OUT/metro.log)" metro_up
reverse 3000 8080 8081
flow legacy-open "$FLOWS/legacy-open.yaml"
echo 'PASS mobile legacy-database-opens'

# 2. Decision C14: the manifest of this build allows no backup.
if adb_ shell dumpsys package "$APP_ID" | tr -d '\r' | grep -E '^ +(pkgFlags|flags)=' | grep -q ALLOW_BACKUP; then
  echo 'FAIL mobile no-backup: the package still allows backup'
  exit 1
fi
echo 'PASS mobile no-backup'

# 3. The M1b exit: six roles in Arabic, then English.
role owner@engaz.test "نظرة عامة" "Overview"
role accountant@engaz.test "مهام النهارده" "Today's tasks"
role treasurer@engaz.test "الخزائن والبنوك" "Cash and banks"
role storekeeper@engaz.test "المخازن" "Stores"
role engineer1@engaz.test "عهدتي" "My custody"
role auditor@engaz.test "فهرس التقارير" "Reports index"

# 4. Decision D15: import on the phone, and the gate for a role without sync.import.
for file in import-ok.ezsync import-bad.ezsync; do adb_ push "$OUT/$file" "/sdcard/Download/$file" >/dev/null; done
adb_ shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1 || true
flow import -e EMAIL=accountant@engaz.test -e TITLE_AR="مهام النهارده" "$FLOWS/import.yaml"
flow import-gate -e EMAIL=engineer1@engaz.test -e TITLE_AR="عهدتي" "$FLOWS/import-gate.yaml"

# 5. Review R-M10: a sign-out with nothing pending wipes, and the old database file goes with its key.
flow sign-out-empty -e EMAIL=auditor@engaz.test -e TITLE_AR="فهرس التقارير" "$FLOWS/sign-out-empty.yaml"
files=$(adb_ shell run-as "$APP_ID" ls databases | tr -d '\r')
if echo "$files" | grep -qx 'engaz.db' || ! echo "$files" | grep -qE '^engaz-[0-9a-z]+\.db$'; then
  echo "FAIL mobile old-database-file-deleted: databases/ holds $(echo "$files" | paste -sd' ' -)"
  exit 1
fi
echo 'PASS mobile old-database-file-deleted'

# 6. C1 by name on Android (M1b re-review): paused sync, password login from the banner, the same device uploads.
flow c1-signin -e EMAIL=accountant@engaz.test -e TITLE_AR="مهام النهارده" "$FLOWS/home.yaml"
read -r device_id device_code user_id < <(sql "select id || ' ' || code || ' ' || user_id from devices where user_id = (select id from users where email = 'accountant@engaz.test') order by created_at desc limit 1")
node e2e/android/owner.mjs box "$device_id" "cash C1 $device_code" "1101-$device_code"
flow c1-wait-box -e BOX="cash C1 $device_code" "$FLOWS/c1-wait-box.yaml"
for port in 3000 8080; do adb_ reverse --remove "tcp:$port"; done
flow c1-post "$FLOWS/c1-post.yaml"
[ "$(sql "select count(*) from payment_vouchers where device_id = '$device_id'")" = 0 ] || { echo 'FAIL mobile C1: the voucher reached the server while the phone was cut off'; exit 1; }
node e2e/android/owner.mjs disable-enable "$user_id"
[ "$(sql "select count(*) from refresh_sessions where device_id = '$device_id' and revoked_at is null")" = 0 ] || { echo 'FAIL mobile C1: a live refresh session is left'; exit 1; }
reverse 3000 8080
flow c1-resume -e EMAIL=accountant@engaz.test -e TITLE_AR="مهام النهارده" "$FLOWS/c1-resume.yaml"
posted() { [ "$(sql "select string_agg(status, ',') from payment_vouchers where device_id = '$device_id'")" = posted ]; }
wait_until 180 'mobile C1: the queued voucher did not reach the server as posted' posted
[ "$(sql "select count(*) from devices where user_id = '$user_id' and created_at > (select created_at from devices where id = '$device_id')")" = 0 ] || { echo 'FAIL mobile C1: a new device was registered'; exit 1; }
echo "PASS mobile C1: the paused banner, a password login from it, and $device_code uploaded its queued voucher as the same device"
```

- [ ] **Step 3: اكتب الـ flows**

`e2e/android/flows/cold-start.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# Review I1 (M1a and M1b Task 20 reports): the debug APK is an expo-dev-client build (its JavaScript comes from Metro).
# Opened by launchApp it stops at the dev-client launcher, and a link sent while the launcher starts is lost. So: stop
# the app, then cold-start it on the Metro URL (localhost:8081, which run.sh forwards with adb reverse), with the
# onboarding and the floating button off. After a clear the dev menu shows once over the app: close it when it is there.
# SCREEN: a text of the first app screen the caller expects (a regex), passed with runFlow env.
- stopApp
- openLink: "exp+engaz-erp://?__expo_url=http%3A%2F%2Flocalhost%3A8081&__expo_disable_onboarding=1&__expo_disable_fab=1"
- extendedWaitUntil:
    visible: "Close|${SCREEN}"
    timeout: 180000
- runFlow:
    when:
      visible: "Close"
    commands:
      - tapOn: "Close"
```

`e2e/android/flows/signin.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# Shared sign-in: EMAIL comes from the caller (maestro -e), the password from the environment as MAESTRO_PASSWORD (run.sh
# exports it), never from a command line (review m1). launchApp clears the app and grants its permissions; the debug APK
# is a dev client, so cold-start.yaml then opens it on Metro (review I1).
- launchApp:
    clearState: true
- runFlow:
    file: cold-start.yaml
    env:
      SCREEN: "تسجيل الدخول"
- extendedWaitUntil:
    visible:
      id: "login-identifier"
    timeout: 120000
- tapOn:
    id: "login-identifier"
- inputText: ${EMAIL}
- tapOn:
    id: "login-password"
- inputText: ${MAESTRO_PASSWORD}
- hideKeyboard
- tapOn: "دخول"
- extendedWaitUntil:
    visible:
      id: "pin"
    timeout: 60000
- tapOn:
    id: "pin"
- inputText: "482917"
- hideKeyboard
- tapOn: "حفظ الـ PIN"
- runFlow:
    when:
      visible:
        id: "limit-accountant"
    commands:
      - tapOn:
          id: "limit-accountant"
      - inputText: "100000"
      - tapOn:
          id: "limit-treasurer"
      - inputText: "20000"
      - tapOn:
          id: "limit-storekeeper"
      - inputText: "0"
      - tapOn:
          id: "limit-engineer"
      - inputText: "5000"
      - hideKeyboard
      - tapOn: "حفظ الحدود"
```

`e2e/android/flows/home.yaml`:
```yaml
appId: com.engaz.erp.dev
---
- runFlow: signin.yaml
- extendedWaitUntil:
    visible: ${TITLE_AR}
    timeout: 90000
```

`e2e/android/flows/role.yaml`:
```yaml
appId: com.engaz.erp.dev
---
- runFlow: home.yaml
- tapOn: "حسابي"
- scrollUntilVisible:
    element: "English"
    direction: DOWN
- tapOn: "English"
- extendedWaitUntil:
    visible: "Enter your PIN"
    timeout: 120000
- tapOn:
    id: "pin"
- inputText: "482917"
- hideKeyboard
- tapOn: "Open"
- extendedWaitUntil:
    visible: ${TITLE_EN}
    timeout: 90000
```

`e2e/android/flows/pick.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# The system document picker opens on Recent or on the last folder; Downloads holds the files run.sh pushed.
- runFlow:
    when:
      notVisible: ${FILE}
    commands:
      - tapOn: "Show roots"
      - tapOn: "Downloads"
- tapOn: ${FILE}
```

`e2e/android/flows/import.yaml`:
```yaml
appId: com.engaz.erp.dev
---
- runFlow: home.yaml
- tapOn: "ملفات المزامنة"
- extendedWaitUntil:
    visible: "اختار ملف واستورده"
    timeout: 30000
# A real export of a web device: the server takes it and the screen gives the honest count.
- tapOn: "اختار ملف واستورده"
- runFlow:
    file: pick.yaml
    env:
      FILE: "import-ok.ezsync"
- extendedWaitUntil:
    visible: 'الملف مافيهوش عمليات.|السيرفر استلم .*'
    timeout: 120000
# A file that is not a sync file: one clear message.
- tapOn: "اختار ملف واستورده"
- runFlow:
    file: pick.yaml
    env:
      FILE: "import-bad.ezsync"
- extendedWaitUntil:
    visible: 'الملف ده مش ملف مزامنة سليم.*'
    timeout: 60000
```

`e2e/android/flows/import-gate.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# A13: a role without sync.import sees the export only.
- runFlow: home.yaml
- tapOn: "ملفات المزامنة"
- extendedWaitUntil:
    visible: "تصدير ملف مزامنة"
    timeout: 30000
- assertNotVisible: "اختار ملف واستورده"
```

`e2e/android/flows/sign-out-empty.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# Nothing pending: the sign-out wipes at once (no question), and the old database file goes with its key (R-M10).
- runFlow: home.yaml
- tapOn: "حسابي"
- scrollUntilVisible:
    element: "تسجيل خروج"
    direction: DOWN
- tapOn: "تسجيل خروج"
- extendedWaitUntil:
    visible: "اتسجّل الخروج"
    timeout: 60000
```

`e2e/android/flows/legacy-first-start.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# The app from before M1c (a release build with its own JavaScript) opens: it has made its database by now.
- launchApp:
    clearState: true
- extendedWaitUntil:
    visible:
      id: "login-identifier"
    timeout: 120000
```

`e2e/android/flows/legacy-open.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# The M1c build over it, same data: the old passphrase-keyed database opens, so the login screen shows (not the error
# screen). launchApp (no clear) only grants the debug build's permissions: without them the dev launcher asks for
# "nearby devices" (M1b Task 20 report). Then the dev client cold-starts on Metro (cold-start.yaml, review I1).
- launchApp:
    clearState: false
    permissions:
      all: allow
- runFlow:
    file: cold-start.yaml
    env:
      SCREEN: "تسجيل الدخول"
- extendedWaitUntil:
    visible:
      id: "login-identifier"
    timeout: 180000
```

`e2e/android/flows/c1-wait-box.yaml`:
```yaml
appId: com.engaz.erp.dev
---
- tapOn: "سندات الصرف"
- extendedWaitUntil:
    visible: ${BOX}
    timeout: 120000
```

`e2e/android/flows/c1-post.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# The phone cannot reach the API or PowerSync now (run.sh removed those port forwards): the voucher waits in the queue.
- tapOn:
    id: "voucher-amount"
- inputText: "1234.50"
- hideKeyboard
- tapOn:
    id: "voucher-post"
- extendedWaitUntil:
    visible: "اترحّل: PV-.*"
    timeout: 60000
```

`e2e/android/flows/c1-resume.yaml`:
```yaml
appId: com.engaz.erp.dev
---
# C1 by name: the session ended while the phone was away. A cold start of the dev client (cold-start.yaml, review I1),
# the PIN opens local work, sync pauses with the banner, the password login comes from the banner, and the same device
# goes on.
- runFlow:
    file: cold-start.yaml
    env:
      SCREEN: "اكتب الـ PIN"
- extendedWaitUntil:
    visible:
      id: "pin"
    timeout: 120000
- tapOn:
    id: "pin"
- inputText: "482917"
- hideKeyboard
- tapOn: "فتح"
- extendedWaitUntil:
    visible:
      id: "sync-block"
    timeout: 120000
- assertVisible: "الجلسة خلصت. شغلك المحلي محفوظ على الجهاز. سجّل دخول بالباسورد عشان المزامنة ترجع."
- tapOn:
    id: "sync-block-login"
- extendedWaitUntil:
    visible:
      id: "login-password"
    timeout: 60000
- tapOn:
    id: "login-identifier"
- eraseText
- inputText: ${EMAIL}
- tapOn:
    id: "login-password"
- inputText: ${MAESTRO_PASSWORD}
- hideKeyboard
- tapOn: "دخول"
- extendedWaitUntil:
    visible: ${TITLE_AR}
    timeout: 120000
- extendedWaitUntil:
    notVisible:
      id: "sync-block"
    timeout: 120000
```

```bash
chmod +x e2e/android/start-emulator.sh e2e/android/build-apk.sh e2e/android/run.sh
```

- [ ] **Step 4: شغّل الفحص على الـ emulator (headless، بورت صريح)**

Run (من جذر الريبو؛ الباسورد في البيئة بس، M1b review I6):
```bash
set -a; . infra/dev/.env; set +a
mkdir -p e2e/out
pnpm stack:up && pnpm --filter @engaz/db db:migrate && pnpm --filter @engaz/api seed:dev
pnpm --filter @engaz/api dev > e2e/out/api.log 2>&1 &   # 127.0.0.1:3000, stopped at the end
(cd apps/app && BROWSER=none CI=1 npx expo start --web --port 8081 > ../../e2e/out/expo-web.log 2>&1 &)
node e2e/web/six-roles.mjs                               # e2e/out/import-ok.ezsync and import-bad.ezsync
lsof -ti tcp:8081 -sTCP:LISTEN | xargs kill               # run.sh starts its own Metro for the phone
bash e2e/android/build-apk.sh legacy f0c78e0
bash e2e/android/build-apk.sh debug
ENGAZ_EMULATOR_PORT=5556 bash e2e/android/start-emulator.sh
ENGAZ_EMULATOR_PORT=5556 bash e2e/android/run.sh
adb -s emulator-5556 emu kill
lsof -ti tcp:3000 -sTCP:LISTEN | xargs kill
```
Expected:
- `built .../engaz-legacy.apk` و`built .../engaz-debug.apk` (أول بناء حوالي 5 دقايق لكل واحد).
- `engaz-test booted as emulator-5556` (لو فيه emulator لمشروع تاني على `emulator-5554`، ماحدش بيبعتله أي أمر).
- من `run.sh`: `PASS mobile legacy-first-start`، `PASS mobile legacy-open`، `PASS mobile legacy-database-opens`، `PASS mobile no-backup`، 6 سطور `PASS mobile <email>`، `PASS mobile import`، `PASS mobile import-gate`، `PASS mobile sign-out-empty`، `PASS mobile old-database-file-deleted`، `PASS mobile c1-signin`، `PASS mobile c1-wait-box`، `PASS mobile c1-post`، `PASS mobile c1-resume`، و`PASS mobile C1: ...`.
- بعدها: `adb devices` مافيهوش `emulator-5556`، ومفيش `adb reverse` على السيريال ده، ومفيش حاجة سامعة على 3000 ولا 8081، و`grep -cF -- "$DEV_SEED_PASSWORD" e2e/out/maestro-*.log` بيطبع `:0` لكل ملف (الأمر فيه اسم المتغير بس).
- لو `pick.yaml` فشل (نسخة تانية من منتقي الملفات بأسامي تانية): شوف العناصر بـ `maestro --device emulator-5556 hierarchy` والمنتقي مفتوح، وظبّط `pick.yaml` بس.

- [ ] **Step 5: Commit**

```bash
git add apps/app/app/vouchers.tsx e2e/android
git commit -m "test(android): six roles, import, C1, an old database still opens and its file goes after a wipe, on an explicit headless emulator"
git push
```

---
### Task 18: الـ CI على GitHub Actions (فحوصات، وstack السيرفر، وconverge، وE2E، وSIGKILL، وباك أب)

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `pnpm lint` (Task 2)، و`turbo run test`، و`packages/data/test/crash.test.ts` (SIGKILL حقيقي من M1a Task 18)، و`infra/server/smoke.sh ci` (Tasks 15 و16).
- Produces:
  - workflow `ci` على `push` لأي فرع و`workflow_dispatch` بس (قرار C6)، `permissions: contents: read`، من غير أي secret، ومن غير `pull_request`.
  - job `checks`: lint، typecheck، كل الاختبارات (بحد اتنين حزم في نفس الوقت، M1b T4 flake)، وبعدين اختبار SIGKILL 5 مرات زيادة (المعيار 5).
  - job `stack`: `smoke.sh ci` (صور السيرفر، والأدوار، وconverge `36/36`، وفحوصات الويب، وC1، والخروج بشغل معلّق، والديسكتوب تحت `xvfb-run` ومعاه الـ keychain اللي وقع، وباك أب على repo1 وrepo2 (MinIO محلي)، واسترجاع من الاتنين). لو فشل، الـ logs والصور وملفات الـ E2E بس بتترفع كـ artifact: من غير `server.env*` ولا فولدر الباك أب ولا شهادة MinIO ولا أي `*.local.json`، لأن الـ artifact بيتنزّل من صفحة Actions بتاعة ريبو public (مراجعة الخطة m2).
  - الـ jobs بتتخطى لحد ما المالك يحط متغير الريبو `ENGAZ_LINUX_RUNNER` (Step 4، نقطة توقف).

- [ ] **Step 1: اكتب الـ workflow**

`.github/workflows/ci.yml`:
```yaml
name: ci

# Decision C6: a push to any branch of this repository, or by hand. No pull_request trigger (a fork's pull request runs
# nothing), no secret anywhere, a read-only token. The Linux runner label comes from the repository variable
# ENGAZ_LINUX_RUNNER (GitHub's standard Linux x64 label: its name is on the repo's public-scan list, so no file holds it).
on:
  push:
  workflow_dispatch:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  checks:
    if: vars.ENGAZ_LINUX_RUNNER != ''
    runs-on: ${{ vars.ENGAZ_LINUX_RUNNER }}
    timeout-minutes: 45
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      # M1b triage (T4 flake): at most two packages start their Testcontainers at the same time on a shared runner.
      - run: pnpm exec turbo run test --concurrency=2
      - name: SIGKILL in the middle of finalize, five more runs (spec 5.14 criterion 5)
        run: for run in 1 2 3 4 5; do pnpm --filter @engaz/data exec vitest run test/crash.test.ts; done

  stack:
    if: vars.ENGAZ_LINUX_RUNNER != ''
    runs-on: ${{ vars.ENGAZ_LINUX_RUNNER }}
    timeout-minutes: 75
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version-file: .nvmrc
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - name: Chromium for Playwright, a virtual display and user namespaces for Electron's sandbox
        run: |
          pnpm --filter @engaz/e2e exec playwright install --with-deps chromium
          sudo apt-get install -y --no-install-recommends xvfb
          sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0 || true
      - name: Server stack, converge, web and desktop E2E, backup and restore drill
        run: bash infra/server/smoke.sh ci
        env:
          ENGAZ_SMOKE_OUT: ${{ runner.temp }}/engaz-smoke
      # Review m2: logs, screenshots and the E2E files only. Never the run's env files (server.env*), the backup repo,
      # the MinIO certificate or a *.local.json: the artifact downloads from the Actions page of a public repository.
      - name: Keep the logs of a failed run
        if: failure()
        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: stack-logs
          path: |
            ${{ runner.temp }}/engaz-smoke/*.log
            ${{ runner.temp }}/engaz-smoke/e2e/
            !${{ runner.temp }}/engaz-smoke/e2e/**/*.local.json
          retention-days: 7
```

- [ ] **Step 2: شغّل نفس أوامر الـ checks محلي**

Run:
```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck
pnpm exec turbo run test --concurrency=2 --force
for run in 1 2 3 4 5; do pnpm --filter @engaz/data exec vitest run test/crash.test.ts; done
```
Expected: الـ lint والـ typecheck نضاف؛ turbo: 11 task `successful` (domain 117، i18n 87، ui 15، db 25، sync 12، api 296، data 119، desktop 43، app 122، admin 4، ops 10 = 850؛ Task 19 بيوصّلهم لـ 866)؛ والـ crash test بيعدّي 5 مرات. (`smoke.sh` اتشغّل في Task 16 بالأوامر نفسها اللي الـ job التاني بيشغّلها.)

- [ ] **Step 3: فحص الريبو public وCommit**

Run:
```bash
WORDS=.superpowers/public-scan-words.txt
test -s "$WORDS" || { echo "missing $WORDS: ask the controller for it"; exit 1; }
git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs .github infra e2e | sort -u
git status --short
```
Expected: الأول فاضي، والتاني بيطلّع بالظبط `0.0.0.0` و`10.0.2.2` و`127.0.0.1` (زي Global Constraints: `docs` فيها `10.0.2.2` أصلاً من M1a، مراجعة الخطة m5)، والتالت فيه `.github/workflows/ci.yml` بس.

```bash
git add .github/workflows/ci.yml
git commit -m "ci: lint, typecheck, tests, SIGKILL x5, and the server stack with converge, E2E, backup and restore, on push"
git push
```
Expected: GitHub بيشغّل الـ workflow والـ jobs التنين بيتخطوا (`skipped`) لأن المتغير لسه مش موجود؛ مفيش run أحمر.

- [ ] **Step 4: [نقطة توقف للمالك] متغير الريبو `ENGAZ_LINUX_RUNNER` وأول CI أخضر**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الخطوة دي بتغيّر إعدادات الريبو على GitHub (برا الريبو).

- **قبل (الباك أب):** `REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner); gh variable list --repo "$REPO"` واحفظ الناتج في تقرير الـ task (المتوقع مفيش `ENGAZ_LINUX_RUNNER`).
- **التنفيذ (أحمد بنفسه، أو الـ agent بعد موافقته ما عدا كتابة القيمة):** القيمة هي اسم الـ runner الـ Linux x64 القياسي بتاع GitHub للريبوهات الـ public، أول اسم في جدول "Standard GitHub-hosted runners for public repositories" في `https://docs.github.com/en/actions/reference/runners/github-hosted-runners` (اللي آخره `-latest`). `gh variable set` من غير `--body` بيسأل عن القيمة، فأحمد بيلصقها في الـ prompt ومابتتكتبش في أي ملف ولا في الـ shell history:
  ```bash
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  gh variable set ENGAZ_LINUX_RUNNER --repo "$REPO"
  gh workflow run ci.yml --repo "$REPO" --ref m1c1-repo-ci-hardening
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow ci.yml --branch m1c1-repo-ci-hardening --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // empty')
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  ```
- **التحقق:** `gh variable get ENGAZ_LINUX_RUNNER --repo "$REPO"` بيطبع الاسم، و`gh run watch` بيخلص بـ exit 0 والـ job التنين `success` (`checks` حوالي 15 دقيقة، و`stack` حوالي 35 دقيقة). سجّل رابط الـ run في تقرير الـ task.
- **الرجوع:** `gh variable delete ENGAZ_LINUX_RUNNER --repo "$REPO"` بيرجّع الـ jobs لحالة `skipped` من غير أي أثر تاني.
- لو `stack` فشل على GitHub بس (وعدّى محلي): `gh run download "$run_id" --repo "$REPO" -n stack-logs -D "$TMPDIR/stack-logs"`، والسبب الغالب Electron تحت xvfb (لو الـ sandbox اتقفل: `E2E_ELECTRON_ARGS: --no-sandbox` في `env` بتاع خطوة الـ smoke، مع سطر تعليق بالسبب).

---

### Task 19: pepper للباسوردات (قرار D-T3)

**Files:**
- Modify: `packages/db/src/schema.ts`
- Create (مولّد، ومعاه trigger بالإيد): `packages/db/migrations/0014_password_pepper.sql` و`meta/0014_snapshot.json` وسطر في `meta/_journal.json`
- Modify: `apps/api/src/auth/passwords.ts` (الملف كله)، `apps/api/src/config.ts`، `apps/api/src/auth/sessions.ts`، `apps/api/src/routes/auth.ts`، `apps/api/src/routes/admin-users.ts`، `apps/api/scripts/bootstrap-company.ts`، `apps/api/scripts/seed-dev.ts`، `apps/api/scripts/bundle.mjs`
- Create: `apps/api/scripts/set-password.ts`، `apps/api/test/pepper.test.ts`، `tools/ops/test/compose.test.ts`
- Modify: `apps/api/test/helpers.ts`، `apps/api/test/config.test.ts`، `apps/api/test/passwords.test.ts` (الملف كله)، `apps/api/test/bootstrap.test.ts` (الملف كله)، `tools/ops/test/make-env.test.ts`
- Modify: `infra/server/make-env.sh`، `infra/server/.env.example`، `infra/server/docker-compose.yaml`، `infra/server/api.Dockerfile` (تعليق)، `infra/server/smoke.sh`، `infra/server/RUNBOOK.md`، `infra/dev/.env.example`
- محلي بس (متجاهل في git، مابيتعملوش commit): سطر `PASSWORD_PEPPER_HEX` في `infra/dev/.env`

**Interfaces:**
- Consumes: `hashPassword` و`verifyPassword` و`verifyDummyPassword` و`DUMMY_HASH` و`isAcceptablePassword` (M1a، `apps/api/src/auth/passwords.ts`)؛ `login` و`MAX_FAILED_LOGINS` بشكل Task 6 (ومعاه fix round 1)؛ صيغة `masterKeyId` (Task 6) لاسم الـ pepper؛ `ApiConfig` و`testConfig` بشكل Tasks 4 و6؛ `bootstrapCompany` و`bootstrap.test.ts` (Task 8)؛ `make-env.sh` و`make-env.test.ts` و`bundle.mjs` و`api.Dockerfile` و`RUNBOOK.md` (Task 14)، والـ compose و`smoke.sh` بشكل Tasks 15 و16؛ `writeAudit`؛ وفي `RUNBOOK.md` أدوات M1c-2 (`backup.sh` و`run.sh` و`stack.sh`) لإجراء الـ pepper اللي ضاع بس.
- Produces (قرار D-T3، مراجعة Task 3: دور PowerSync لازمه `REPLICATION`، و`REPLICATION` بيسمح كمان بـ `BASE_BACKUP` على نفس اتصال `replication=database`، يعني نسخة كاملة من الـ cluster ومعاها hashes الباسوردات، وPostgres العادي مالوش طريقة يرفضه. الـ pepper سر الـ API بس اللي معاه، فكل hash اتعمل بيه مابيتكسرش offline في نسخة زي دي؛ ومراجعة Task 19، `.superpowers/sdd/m1c1-plan-pepper-review.md`: pepper غلط لازم يبان، ومايتعملش واحد جديد من غير قصد، ومفيش نسخة تتمسح قبل ما الـ id يثبت إنها غلط):
  - migration `0014` (مولّدة، ومعاها trigger مكتوب بالإيد في نفس الملف): `user_credentials.pepper_key_id text` (بيقبل `NULL`). `NULL` = hash من قبل الـ pepper (من غير `secret`)، وأي قيمة تانية = id الـ pepper اللي الـ hash اتعمل بيه. كل صف موجود بياخد `NULL` لوحده. الـ trigger `user_credentials_pepper_named` (مراجعة m4) بيرفض بـ `23502` أي كتابة hash من غير id: صف جديد من غيره، أو hash جديد على صف `NULL`، أو شيل الـ id من صف؛ فصف `NULL` مابيكونش غير صف من قبل الـ migration دي، وكاتب نسي الـ id بيقع على طول بدل ما يسيب مستخدم مابيعرفش يدخل. في Drizzle: `userCredentials.pepperKeyId` (`text('pepper_key_id')`).
  - `apps/api/src/auth/passwords.ts` (argon2 0.45.2 بياخد `secret: Buffer` في `hash` وفي `verify`، ومابيكتبوش في نص الـ PHC، فـ hash بـ pepper وhash من غيره شكلهم واحد، والـ id هو اللي بيفرّق):
    ```ts
    export function pepperKeyId(pepper: Buffer): string;
    export interface PasswordHashRow { passwordHash: string; pepperKeyId: string }
    export interface StoredPassword { passwordHash: string; pepperKeyId: string | null }
    export class PepperMismatchError extends Error { readonly rowPepperKeyId: string; readonly apiPepperKeyId: string }
    export function randomPassword(): string;
    export async function hashPassword(password: string, pepper: Buffer): Promise<PasswordHashRow>;
    export async function verifyPassword(stored: StoredPassword, password: string, pepper: Buffer): Promise<boolean>;
    export async function verifyDummyPassword(password: string): Promise<false>;
    ```
    `pepperKeyId` (مراجعة I1): أول 16 hex من SHA-256 على `engaz-password-pepper-id-v1:` + الـ pepper hex بحروف صغيرة، زي `masterKeyId`؛ و`make-env.sh pepper-id` بيحسب نفس الـ id بـ openssl (اختبارين بيثبّتوا `d62f96d961f588c1` لـ `'5e'.repeat(32)`). ده اسم الـ pepper عند المشغّل وعند أحمد، مش الـ pepper. `hashPassword` هو الطريق الوحيد لعمل hash: argon2id بنفس الإعدادات والـ pepper كـ `secret`، وبيرجّع العمودين مع بعض، فكل كتابة (`admin-users.ts`، و`bootstrap-company.ts`، و`set-password.ts`، و`seed-dev.ts`، وترقية الدخول، و`seedTestCompany`) بتعمل spread للنتيجة وبتكتب الـ id في نفس الأمر. `verifyPassword`: صف `NULL` من غير `secret`، وصف عليه id الـ pepper بتاع الـ API بالـ pepper، فـ pepper غلط مابيتحققش أبداً؛ صف عليه أي id تاني بيرمي `PepperMismatchError` (رسالته فيها الـ id التنين بس، ومش `false` أبداً). pepper مش 32 بايت بيترفض. `verifyDummyPassword` و`isAcceptablePassword` زي ما هم. `randomPassword()`: 20 حرف (A1)، و`bootstrap-company.ts` بيستعمله بدل `newPassword` بتاعه (مراجعة m8).
  - `apps/api/src/config.ts`: `passwordPepperFromEnv(env?: NodeJS.ProcessEnv): Buffer` و`ApiConfig.passwordPepper: Buffer` (إجباري). ناقص أو فاضي: `Missing environment variable PASSWORD_PEPPER_HEX`؛ مش 64 hex: `PASSWORD_PEPPER_HEX must be 64 hex characters (openssl rand -hex 32)`. القيمة عمرها ما بتدخل رسالة خطأ ولا log. الـ seed والـ CLIs بيقروها بنفس الدالة.
  - `login` (مراجعة I1): صف عليه id غير id الـ pepper بتاع الـ API بيرجّع `{ kind: 'pepper_mismatch'; rowPepperKeyId: string; apiPepperKeyId: string }` قبل فحص القفل ومن غير argon2: ولا محاولة فاشلة بتتعد، ولا قفل، ولا صف `auth.locked`. الـ route بيرد `500 { error: 'server_misconfigured' }` (التطبيق بيعرض `login.refused` بالكود ده، مش "باسورد غلط") وبيكتب سطر log `password_pepper_mismatch` فيه الـ id التنين بس. وأي دخول باسورده صح على صف `NULL` بيعمل الـ hash تاني بالـ pepper في نفس فتحة الـ argon2 gate (من غير transaction مفتوحة، مراجعة M6)، ما عدا باسورد قواعد النهارده بترفضه (مراجعة m2: `hashPassword` كان هيرمي، فالصف بيفضل زي ما هو وبيتحقق عادي)، وبيكتبه في نفس transaction الدخول، بعد فحص القفل، وعلى نفس الـ hash اللي اتحقق بس (`WHERE pepper_key_id IS NULL AND password_hash = <القديم>`)، فباسورد اتغيّر في النص (`set-password`) مابيرجعش للقديم (مراجعة m3: اختبار بيثبّته). ده بيحصل في كل رد بعد باسورد صح (الـ 200، و`user_disabled`، و`device_revoked`، و`device_unknown`). باسورد غلط مابيلمسش الصف.
  - `bootstrapCompany(db: Db, raw: unknown, pepper: Buffer): Promise<BootstrapResult>`؛ الـ CLI بياخد الـ pepper من `PASSWORD_PEPPER_HEX` قبل أي شغل على الداتابيز (خدمة `api`، زي ما M1c-2 Tasks 11 و17 بيشغّلوه).
  - `setPassword(db: Db, raw: unknown, pepper: Buffer): Promise<SetPasswordResult>` (`{ userId: string; companyId: string; password: string }`) في `apps/api/scripts/set-password.ts`، وCLI `node dist/set-password.mjs <email-or-phone>` في خدمة `api` (زي `bootstrap-company.mjs`؛ مراجعة m1: الـ pepper للـ API بس): باسورد عشوائي 20 حرف بيظهر مرة واحدة، بالـ pepper بتاع الخدمة، والقفل بيتفك، وسطر audit `user.password_set` فيه `after: { via: 'set-password' }` (مراجعة m8: مفيش حد عامل دخول، فالـ user بتاع السطر هو صاحب الباسورد)؛ الأجهزة والجلسات والشغل المحلي زي ما هم. ده طريق الرجوع لو الـ pepper ضاع (`RUNBOOK.md`)، ومافيش أي طريق CLI تاني في الخطة بيدّي مستخدم موجود باسورد جديد.
  - `TEST_PEPPER_HEX` (`'5e'.repeat(32)`، ثابت) و`testConfig.passwordPepper` في `apps/api/test/helpers.ts`.
  - `make-env.sh` (مراجعة I2): `PASSWORD_PEPPER_HEX` (64 hex) في المفاتيح. `new` بيعمله. `upgrade` بيحافظ على pepper سليم زي أي قيمة (ومع `--rotate-master-key` و`--rotate-jwt` كمان)، وعمره ما بيعمل واحد جديد من نفسه لملف كان فيه pepper: pepper جديد بس لملف M0 (مابيسمّيش ملف pgBackRest: أول upgrade، M1c-2 Task 9) أو بـ `--new-pepper`؛ وأي ملف تاني من غير pepper سليم بيترفض (exit 2) قبل ما يكتب حاجة، ورسالته بتشاور على `RUNBOOK.md`. `--new-pepper` بيرفض ملف لسه فيه pepper سليم. كل pepper جديد بيتطبع معاه سطر `PASSWORD_PEPPER_HEX is new, id <id>: ...`. `make-env.sh pepper-id <env-file>` بيطبع `pepper <id>` بس، وبيرفض ملف من غير pepper سليم. مفيش فلاج تدوير (`--rotate-pepper` بيترفض بـ exit 2)؛ والـ pepper عمره ما بيروح `<env>.pgbackrest`. ملف الـ stack بقى فيه 21 مفتاح.
  - `docker-compose.yaml`: `PASSWORD_PEPPER_HEX: ${PASSWORD_PEPPER_HEX:?...}` في خدمة `api` بس (الدخول، و`bootstrap-company.mjs`، و`set-password.mjs`؛ مراجعة m1). ولا `migrate` ولا `powersync` ولا `pg-db` ولا `pg-storage` ولا `backup` ولا `uptime-kuma`، ولا أي بلوك `x-` بيتدمج في خدمة، والـ `env_file` الوحيد في الملف هو ملف pgBackRest (`compose.test.ts`، مراجعة m7).
  - `smoke.sh` بيشغّل `dist/set-password.mjs` الحقيقي في خدمة `api` على مستخدم مش موجود (مابيغيّرش حاجة)، زي ما بيشغّل `master-keys.mjs`، و`make-env.sh pepper-id` على ملف التشغيلة.
  - `infra/server/.env.example` و`infra/dev/.env.example` فيهم المفتاح، و`infra/dev/.env` المحلي بياخد قيمة لو المفتاح ناقص، من غير ما حاجة تتطبع.
  - `RUNBOOK.md`: قسم الـ pepper: إيه اللي بيحميه، و`api` بس، والـ id ونسخة أحمد باسمها، وقواعد `make-env.sh`، وإن pepper غلط بيرد `server_misconfigured` من غير قفل، وممنوع التدوير من غير خطة مكتوبة، وفحص الـ ids؛ ولو الدخول بيرد `server_misconfigured`: ممنوع إعادة إنشاء `api` قبل ما كل نسخة لسه موجودة (كونتينر الـ `api`، وباك أبات ملف الأسرار، ونسخة أحمد) تتقارن بالـ id، والنسخة اللي الـ id بتاعها مطابق بترجع بنسخة من الملف القديم بختم الوقت؛ ولو مفيش ولا واحدة: pepper جديد بـ `--new-pepper` بس لملف مافيهوش pepper سليم، وقايمة بالدور والشركة (صاحب الشركة الأول، والمتوقفين في الآخر)، و`set-password` لكل واحد، وملفات شركة الفحص على الماك بتتحدّث؛ ورجوع لكل خطوة (مراجعة I3 وm5).
  - الـ CI (Task 18) مالوش تغيير، لأن مفيش job بيكتب `infra/dev/.env`: `checks` بيشغّل الاختبارات على `testConfig` (فيه `TEST_PEPPER_HEX`)، و`stack` بيشغّل `smoke.sh ci`، و`make-env.sh new` بتاعه بيعمل الـ pepper، والـ seed (على الجهاز، بعد `set -a; . "$ENV_FILE"`) والـ API (في الكونتينر) بيقروه من نفس ملف التشغيلة. نفس الكلام لـ E2E (Tasks 16 و17): الـ seed والـ API بيقروا نفس الـ env (`smoke.sh`، أو `infra/dev/.env`).
  - api: 296 → 309. ops: 10 → 13.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/api/test/passwords.test.ts` (الملف كله):
```ts
import argon2 from 'argon2';
import { describe, expect, it, vi } from 'vitest';
import { DUMMY_HASH, hashPassword, isAcceptablePassword, PepperMismatchError, pepperKeyId, verifyDummyPassword, verifyPassword } from '../src/auth/passwords';

/** D-T3: the pepper these tests hash with, and another one that must never verify. */
const PEPPER = Buffer.alloc(32, 0x5e);
const OTHER_PEPPER = Buffer.alloc(32, 0xa7);
/** A row as hashPassword writes it: always the id of the pepper it used. */
const peppered = (passwordHash: string) => ({ passwordHash, pepperKeyId: pepperKeyId(PEPPER) });
/** A hash as the API made it before D-T3: argon2id with the same parameters and no secret. */
const legacyHash = (password: string) => argon2.hash(password, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 });

describe('passwords (A1)', () => {
  it('hashes with argon2id and verifies', async () => {
    const hash = await hashPassword('correct horse battery', PEPPER);
    expect(hash.passwordHash.startsWith('$argon2id$v=19$m=65536,t=3,p=4$')).toBe(true);
    expect(await verifyPassword(hash, 'correct horse battery', PEPPER)).toBe(true);
    expect(await verifyPassword(hash, 'wrong password!!', PEPPER)).toBe(false);
  });

  it('enforces 10 to 128 characters', async () => {
    expect(isAcceptablePassword('short')).toBe(false);
    expect(isAcceptablePassword('x'.repeat(10))).toBe(true);
    expect(isAcceptablePassword('x'.repeat(129))).toBe(false);
    await expect(hashPassword('short', PEPPER)).rejects.toThrow();
  });

  it('never throws on a malformed hash', async () => {
    expect(await verifyPassword(peppered('not-a-hash'), 'whatever123', PEPPER)).toBe(false);
  });

  it('spends a real verification on unknown users', async () => {
    expect(await verifyDummyPassword('whatever123')).toBe(false);
  });
});

describe('passwords hardening', () => {
  it('counts code points, not UTF-16 units', async () => {
    expect(isAcceptablePassword('\u{1F600}'.repeat(5))).toBe(false);
    expect(isAcceptablePassword('\u{1F600}'.repeat(10))).toBe(true);
    expect(isAcceptablePassword('\u{1F600}'.repeat(128))).toBe(true);
    expect(isAcceptablePassword('x'.repeat(129))).toBe(false);
    expect(isAcceptablePassword('x'.repeat(100_000))).toBe(false);
  });

  it('rejects an over-long password without calling argon2', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    expect(await verifyPassword(peppered('$argon2id$v=19$m=65536,t=3,p=4$x$y'), 'x'.repeat(129), PEPPER)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('matches decomposed and precomposed forms (NFKC)', async () => {
    const pre = 'café-password';
    const dec = 'café-password';
    expect(await verifyPassword(await hashPassword(pre, PEPPER), dec, PEPPER)).toBe(true);
    expect(await verifyPassword(await hashPassword(dec, PEPPER), pre, PEPPER)).toBe(true);
  });

  it('DUMMY_HASH carries the production parameters', async () => {
    const prefix = (h: string) => h.split('$').slice(0, 4).join('$');
    expect(DUMMY_HASH.startsWith('$argon2id$')).toBe(true);
    expect(prefix(DUMMY_HASH)).toBe(prefix((await hashPassword('correct horse battery', PEPPER)).passwordHash));
  });

  it('verifyDummyPassword runs argon2.verify against DUMMY_HASH', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    await verifyDummyPassword('whatever123');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toBe(DUMMY_HASH);
    expect(spy.mock.calls[0]![0]).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    spy.mockRestore();
  });

  it('returns false for a non-argon2 hash without calling argon2', async () => {
    const spy = vi.spyOn(argon2, 'verify');
    expect(await verifyPassword(peppered('$2b$10$abcdefghijklmnopqrstuv'), 'whatever123', PEPPER)).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('returns false for a malformed argon2 hash (parse error)', async () => {
    expect(await verifyPassword(peppered('$argon2id$garbage'), 'whatever123', PEPPER)).toBe(false);
  });

  it('rethrows internal argon2 failures instead of reporting a wrong password', async () => {
    const hash = await hashPassword('correct horse battery', PEPPER);
    const spy = vi.spyOn(argon2, 'verify').mockRejectedValueOnce(new Error('memory allocation failed'));
    await expect(verifyPassword(hash, 'correct horse battery', PEPPER)).rejects.toThrow('memory allocation failed');
    spy.mockRestore();
  });
});

describe('the password pepper (D-T3)', () => {
  it('names a pepper by an id, never by the pepper: the id make-env.sh pepper-id prints (review I1)', () => {
    expect(pepperKeyId(PEPPER)).toBe('d62f96d961f588c1');
    expect(pepperKeyId(OTHER_PEPPER)).toMatch(/^[0-9a-f]{16}$/);
    expect(pepperKeyId(OTHER_PEPPER)).not.toBe(pepperKeyId(PEPPER));
  });

  it("hashes with the pepper as argon2's secret and stores its id: only that pepper verifies it, never none and never another", async () => {
    const hash = await hashPassword('correct horse battery', PEPPER);
    expect(hash.pepperKeyId).toBe(pepperKeyId(PEPPER));
    expect(await argon2.verify(hash.passwordHash, 'correct horse battery', { secret: PEPPER })).toBe(true);
    expect(await argon2.verify(hash.passwordHash, 'correct horse battery')).toBe(false);
    expect(await argon2.verify(hash.passwordHash, 'correct horse battery', { secret: OTHER_PEPPER })).toBe(false);
    expect(await verifyPassword({ ...hash, pepperKeyId: null }, 'correct horse battery', PEPPER)).toBe(false);
    await expect(hashPassword('correct horse battery', Buffer.alloc(0))).rejects.toThrow('32 bytes');
  });

  it('still verifies a hash from before the pepper (no pepper id) with no secret, whatever the pepper, and never as a peppered one', async () => {
    const legacy = await legacyHash('correct horse battery');
    for (const pepper of [PEPPER, OTHER_PEPPER]) {
      expect(await verifyPassword({ passwordHash: legacy, pepperKeyId: null }, 'correct horse battery', pepper)).toBe(true);
    }
    expect(await verifyPassword({ passwordHash: legacy, pepperKeyId: null }, 'wrong password!!', PEPPER)).toBe(false);
    expect(await verifyPassword(peppered(legacy), 'correct horse battery', PEPPER)).toBe(false);
  });

  it('answers a row made with another pepper with an error naming both ids, never a false: the login would count a false (review I1)', async () => {
    const hash = await hashPassword('correct horse battery', OTHER_PEPPER);
    const failure = await verifyPassword(hash, 'correct horse battery', PEPPER).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(PepperMismatchError);
    expect(failure).toMatchObject({ rowPepperKeyId: pepperKeyId(OTHER_PEPPER), apiPepperKeyId: pepperKeyId(PEPPER) });
    expect((failure as Error).message).toBe(`user_credentials.pepper_key_id ${pepperKeyId(OTHER_PEPPER)} is not the pepper this API holds (${pepperKeyId(PEPPER)})`);
  });
});
```

`apps/api/test/pepper.test.ts`:
```ts
import argon2 from 'argon2';
import { and, eq, sql } from 'drizzle-orm';
import { auditLog, userCredentials } from '@engaz/db';
import { newId } from '@engaz/domain';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { setPassword, type SetPasswordResult } from '../scripts/set-password';
import { buildApp } from '../src/app';
import { pepperKeyId } from '../src/auth/passwords';
import { MAX_FAILED_LOGINS } from '../src/auth/sessions';
import { loginAs, seedTestCompany, startTestEnv, TEST_PASSWORD, testConfig, type TestEnv } from './helpers';

/** D-T3: the same database behind an API that holds another pepper, as after a wrong or lost pepper. */
const OTHER_PEPPER = Buffer.alloc(32, 0xa7);
/** The id of the pepper the test API holds (TEST_PEPPER_HEX). */
const API_PEPPER_ID = pepperKeyId(testConfig.passwordPepper);
let env: TestEnv;
let otherPepper: FastifyInstance;

beforeAll(async () => {
  env = await startTestEnv();
  otherPepper = buildApp({ db: env.db, cfg: { ...testConfig, passwordPepper: OTHER_PEPPER } });
  await otherPepper.ready();
});

afterAll(async () => {
  await otherPepper.close();
  await env.stop();
});

const login = (app: FastifyInstance, identifier: string, password: string = TEST_PASSWORD) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier, password, device: { kind: 'web' } } });

async function credentialOf(userId: string): Promise<typeof userCredentials.$inferSelect> {
  const [row] = await env.db.select().from(userCredentials).where(eq(userCredentials.userId, userId));
  if (!row) throw new Error(`no credential row for ${userId}`);
  return row;
}

/**
 * A row as the API wrote it before D-T3: argon2id with no secret, and no pepper id. Only a row from before migration
 * 0014 may have none, so it is written the way that migration found it: with the table's triggers off for this one
 * transaction (session_replication_role, a superuser setting; the test database runs as the superuser).
 */
async function legacyRow(userId: string, password: string = TEST_PASSWORD): Promise<string> {
  const passwordHash = await argon2.hash(password.normalize('NFKC'), { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 });
  await env.db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL session_replication_role = replica`);
    await tx.update(userCredentials).set({ passwordHash, pepperKeyId: null }).where(eq(userCredentials.userId, userId));
  });
  return passwordHash;
}

describe('the password pepper at login (D-T3)', () => {
  it('makes a hash from before the pepper again with it at the first right password, in the login itself; the next login verifies with the pepper', async () => {
    const company = await seedTestCompany(env.db, newId());
    const legacy = await legacyRow(company.users.accountant);
    expect((await credentialOf(company.users.accountant)).pepperKeyId).toBeNull();
    expect((await login(env.app, company.emails.accountant)).statusCode).toBe(200);
    const upgraded = await credentialOf(company.users.accountant);
    expect(upgraded.pepperKeyId).toBe(API_PEPPER_ID);
    expect(upgraded.passwordHash).not.toBe(legacy);
    expect(await argon2.verify(upgraded.passwordHash, TEST_PASSWORD, { secret: testConfig.passwordPepper })).toBe(true);
    expect(await argon2.verify(upgraded.passwordHash, TEST_PASSWORD)).toBe(false);
    expect((await login(env.app, company.emails.accountant)).statusCode).toBe(200);
  });

  it('leaves a hash from before the pepper as it is after a wrong password', async () => {
    const company = await seedTestCompany(env.db, newId());
    const legacy = await legacyRow(company.users.treasurer);
    expect((await login(env.app, company.emails.treasurer, 'wrong-password-1')).statusCode).toBe(401);
    expect(await credentialOf(company.users.treasurer)).toMatchObject({ passwordHash: legacy, pepperKeyId: null, failedAttempts: 1 });
  });

  it("signs in with a hash from before the pepper whose password today's rules refuse, and leaves that hash as it is (review m2)", async () => {
    const company = await seedTestCompany(env.db, newId());
    // Five emoji: ten UTF-16 units passed the first M1a rule; five code points fail today's (A1): hashPassword throws.
    const old = '\u{1F600}'.repeat(5);
    const legacy = await legacyRow(company.users.engineer, old);
    expect((await login(env.app, company.emails.engineer, old)).statusCode).toBe(200);
    expect(await credentialOf(company.users.engineer)).toMatchObject({ passwordHash: legacy, pepperKeyId: null });
  });

  it('never puts the old password back over one set while the login ran (review m3)', async () => {
    const company = await seedTestCompany(env.db, newId());
    await legacyRow(company.users.storekeeper);
    const realVerify = argon2.verify;
    let changed: SetPasswordResult | undefined;
    // set-password commits after this login checked the old hash and before the transaction that upgrades it.
    const spy = vi.spyOn(argon2, 'verify').mockImplementationOnce(async (digest, password, options) => {
      const ok = await realVerify(digest, password, options);
      changed = await setPassword(env.db, { identifier: company.emails.storekeeper }, testConfig.passwordPepper);
      return ok;
    });
    try {
      expect((await login(env.app, company.emails.storekeeper)).statusCode).toBe(200);
    } finally {
      spy.mockRestore();
    }
    if (!changed) throw new Error('set-password did not run inside the login');
    const row = await credentialOf(company.users.storekeeper);
    expect(row.pepperKeyId).toBe(API_PEPPER_ID);
    expect(await argon2.verify(row.passwordHash, changed.password, { secret: testConfig.passwordPepper })).toBe(true);
    expect((await login(env.app, company.emails.storekeeper)).statusCode).toBe(401);
    expect((await login(env.app, company.emails.storekeeper, changed.password)).statusCode).toBe(200);
  });

  it('answers a row made with another pepper with 500 server_misconfigured: no failed attempt, no lock and no auth.locked row, however often (review I1)', async () => {
    const company = await seedTestCompany(env.db, newId());
    for (let attempt = 0; attempt <= MAX_FAILED_LOGINS; attempt += 1) {
      const refused = await login(otherPepper, company.emails.auditor);
      expect([refused.statusCode, refused.json()]).toEqual([500, { error: 'server_misconfigured' }]);
    }
    expect(await credentialOf(company.users.auditor)).toMatchObject({ pepperKeyId: API_PEPPER_ID, failedAttempts: 0, lockedUntil: null });
    expect(await env.db.select().from(auditLog).where(and(eq(auditLog.rowId, company.users.auditor), eq(auditLog.action, 'auth.locked')))).toEqual([]);
    // The row is untouched: the API with the right pepper still signs the same user in.
    expect((await login(env.app, company.emails.auditor)).statusCode).toBe(200);
  });

  it("stores the API's pepper id with every hash it writes: a user the owner creates signs in under this pepper only", async () => {
    const company = await seedTestCompany(env.db, newId());
    const owner = await loginAs(env.app, company, 'owner', 'web');
    const email = `pepper-${newId().slice(-6)}@engaz.test`;
    const created = await env.app.inject({
      method: 'POST',
      url: '/api/admin/users',
      headers: { authorization: `Bearer ${owner.token}` },
      payload: { email, displayName: 'مراجع', role: 'auditor', password: 'a-new-password-1' },
    });
    expect(created.statusCode).toBe(201);
    const { id } = created.json() as { id: string };
    expect((await credentialOf(id)).pepperKeyId).toBe(API_PEPPER_ID);
    expect((await login(env.app, email, 'a-new-password-1')).statusCode).toBe(200);
    expect((await login(otherPepper, email, 'a-new-password-1')).statusCode).toBe(500);
  });

  it('refuses a password hash written without its pepper id: only a row from before the pepper keeps none (review m4)', async () => {
    const company = await seedTestCompany(env.db, newId());
    const refused = { cause: { code: '23502', message: expect.stringContaining('pepper_key_id') } };
    const row = await credentialOf(company.users.accountant);
    // A writer that forgets the spread of hashPassword: a new row without the id...
    await env.db.delete(userCredentials).where(eq(userCredentials.userId, row.userId));
    await expect(env.db.insert(userCredentials).values({ userId: row.userId, companyId: row.companyId, passwordHash: row.passwordHash })).rejects.toMatchObject(refused);
    await env.db.insert(userCredentials).values(row);
    // ...the id taken off a row...
    await expect(env.db.update(userCredentials).set({ pepperKeyId: null }).where(eq(userCredentials.userId, row.userId))).rejects.toMatchObject(refused);
    // ...or a new hash on a row from before the pepper, still without the id.
    await legacyRow(company.users.treasurer);
    await expect(env.db.update(userCredentials).set({ passwordHash: row.passwordHash }).where(eq(userCredentials.userId, company.users.treasurer))).rejects.toMatchObject(refused);
    expect(await credentialOf(company.users.accountant)).toMatchObject({ passwordHash: row.passwordHash, pepperKeyId: API_PEPPER_ID });
  });
});

describe('set-password, the way back after a lost pepper (D-T3)', () => {
  it('gives a user a new password under the current pepper and clears the lock; the old password stops, the sessions go on', async () => {
    const company = await seedTestCompany(env.db, newId());
    const phone = await loginAs(env.app, company, 'engineer');
    await env.db.update(userCredentials).set({ failedAttempts: 3, lockedUntil: new Date(Date.now() + 600_000) }).where(eq(userCredentials.userId, company.users.engineer));
    const result = await setPassword(env.db, { identifier: company.emails.engineer.toUpperCase() }, testConfig.passwordPepper);
    expect(result).toMatchObject({ userId: company.users.engineer, companyId: company.companyId });
    expect(result.password).toHaveLength(20);
    expect(await credentialOf(company.users.engineer)).toMatchObject({ pepperKeyId: API_PEPPER_ID, failedAttempts: 0, lockedUntil: null });
    expect((await login(env.app, company.emails.engineer)).statusCode).toBe(401);
    expect((await login(env.app, company.emails.engineer, result.password)).statusCode).toBe(200);
    // Only the credential row changed: the phone's session still refreshes.
    const refreshed = await env.app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: phone.refreshToken, deviceId: phone.deviceId } });
    expect(refreshed.statusCode).toBe(200);
    // Nobody signed in, so the audit row names its user and the tool (review m8).
    const audit = await env.db.select().from(auditLog).where(and(eq(auditLog.rowId, company.users.engineer), eq(auditLog.action, 'user.password_set')));
    expect(audit.map((entry) => [entry.userId, entry.after])).toEqual([[company.users.engineer, { via: 'set-password' }]]);
    await expect(setPassword(env.db, { identifier: `nobody-${newId()}@engaz.test` }, testConfig.passwordPepper)).rejects.toThrow('No user with');
  });
});
```

`apps/api/test/bootstrap.test.ts` (الملف كله):
```ts
import { eq } from 'drizzle-orm';
import { companies, userCredentials, users } from '@engaz/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bootstrapCompany } from '../scripts/bootstrap-company';
import { pepperKeyId } from '../src/auth/passwords';
import { startTestEnv, testConfig, type TestEnv } from './helpers';

let env: TestEnv;
/** D-T3: the pepper the test API verifies with. */
const pepper = testConfig.passwordPepper;

beforeAll(async () => {
  env = await startTestEnv();
});

afterAll(async () => {
  await env.stop();
});

describe('the first company on a server (M1c)', () => {
  it('creates the company and its owner, who signs in with the password shown once', async () => {
    const result = await bootstrapCompany(env.db, { companyName: 'شركة الديمو', ownerEmail: 'Owner@Demo.test', ownerName: 'صاحب الشركة' }, pepper);
    const [company] = await env.db.select().from(companies).where(eq(companies.id, result.companyId));
    expect(company?.name).toBe('شركة الديمو');
    const [owner] = await env.db.select().from(users).where(eq(users.id, result.ownerId));
    expect(owner).toMatchObject({ companyId: result.companyId, email: 'owner@demo.test', role: 'owner', syncScope: 'full', approvalLimit: null });
    // D-T3: the owner's hash is made with the pepper, and its row names that pepper.
    const [credential] = await env.db.select().from(userCredentials).where(eq(userCredentials.userId, result.ownerId));
    expect(credential?.pepperKeyId).toBe(pepperKeyId(pepper));
    expect(result.password).toHaveLength(20);
    const login = await env.app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifier: 'owner@demo.test', password: result.password, device: { kind: 'web' } } });
    expect(login.statusCode).toBe(200);
    expect((login.json() as { user: { role: string } }).user.role).toBe('owner');
  });

  it('refuses an e-mail that already exists, in any case', async () => {
    await bootstrapCompany(env.db, { companyName: 'Company One', ownerEmail: 'same@demo.test', ownerName: 'One' }, pepper);
    await expect(bootstrapCompany(env.db, { companyName: 'Company Two', ownerEmail: 'SAME@demo.test', ownerName: 'Two' }, pepper)).rejects.toThrow('already exists');
  });

  it('refuses a name or an e-mail that does not pass the rules', async () => {
    await expect(bootstrapCompany(env.db, { companyName: 'x', ownerEmail: 'a@demo.test', ownerName: 'n' }, pepper)).rejects.toThrow();
    await expect(bootstrapCompany(env.db, { companyName: 'Valid Co', ownerEmail: 'not-an-email', ownerName: 'n' }, pepper)).rejects.toThrow();
  });
});
```

في `apps/api/test/config.test.ts` بدّل:
```ts
  SYNC_FILE_KEY_HEX: 'ab'.repeat(32),
};
```
بـ:
```ts
  SYNC_FILE_KEY_HEX: 'ab'.repeat(32),
  PASSWORD_PEPPER_HEX: '5e'.repeat(32),
};
```
وبدّل:
```ts
    for (const name of ['PS_JWT_SECRET_B64URL', 'SYNC_FILE_KEY_HEX', 'DATABASE_URL'] as const) {
```
بـ:
```ts
    for (const name of ['PS_JWT_SECRET_B64URL', 'SYNC_FILE_KEY_HEX', 'DATABASE_URL', 'PASSWORD_PEPPER_HEX'] as const) {
```
وبدّل آخر الملف (آخر سطر في اختبار المفاتيح القديمة بتاع Task 6، وقفلته، وقفلة `describe('loadConfig', ...)`):
```ts
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'xyz' })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
  });
});
```
بـ:
```ts
    expect(() => loadConfig({ ...base, SYNC_FILE_KEY_PREVIOUS_HEX: 'xyz' })).toThrow('SYNC_FILE_KEY_PREVIOUS_HEX');
  });

  it('reads PASSWORD_PEPPER_HEX as 32 bytes and refuses anything but 64 hex characters, without ever showing the value (D-T3)', () => {
    expect(loadConfig(base).passwordPepper).toEqual(Buffer.alloc(32, 0x5e));
    for (const bad of ['generate-me', '5e'.repeat(31), `${'5e'.repeat(32)}00`, `${'5e'.repeat(31)}zz`]) {
      let message = '';
      try {
        loadConfig({ ...base, PASSWORD_PEPPER_HEX: bad });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message, bad).toBe('PASSWORD_PEPPER_HEX must be 64 hex characters (openssl rand -hex 32)');
    }
  });
});
```

في `tools/ops/test/make-env.test.ts` بدّل:
```ts
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
```
بـ:
```ts
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
```
وبدّل:
```ts
const SCRIPT = fileURLToPath(new URL('../../../infra/server/make-env.sh', import.meta.url));
const dirs: string[] = [];
```
بـ:
```ts
const SCRIPT = fileURLToPath(new URL('../../../infra/server/make-env.sh', import.meta.url));
/** The id apps/api/src/auth/passwords.ts (pepperKeyId) gives a pepper; its test pins the same value (D-T3). */
const pepperIdOf = (hex: string): string => createHash('sha256').update(`engaz-password-pepper-id-v1:${hex.toLowerCase()}`).digest('hex').slice(0, 16);
const dirs: string[] = [];
```
وبدّل:
```ts
    expect(Object.keys(env)).toHaveLength(20);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
```
بـ:
```ts
    expect(Object.keys(env)).toHaveLength(21);
    expect(env.SYNC_FILE_KEY_HEX).toMatch(/^[0-9a-f]{64}$/);
    expect(env.PASSWORD_PEPPER_HEX).toMatch(/^[0-9a-f]{64}$/);
```
وبدّل (الملف القديم في اختبار I3 هو ملف M1c: له زوج pgBackRest، فلازم يبقى فيه pepper، مراجعة I2):
```ts
    const old = oldEnv(dir, ['POWERSYNC_TAG=1.29.1']);
```
بـ:
```ts
    const old = oldEnv(dir, ['POWERSYNC_TAG=1.29.1', `PASSWORD_PEPPER_HEX=${'9a'.repeat(32)}`]);
```
وبدّل:
```ts
      ENGAZ_BACKUP_DIR: '/backups/engaz/pgbackrest',
      POWERSYNC_TAG: '1.29.1',
    });
```
بـ:
```ts
      ENGAZ_BACKUP_DIR: '/backups/engaz/pgbackrest',
      POWERSYNC_TAG: '1.29.1',
      PASSWORD_PEPPER_HEX: '9a'.repeat(32),
    });
```
وبدّل (نفس السبب في اختبار N2: الملف بيسمّي ملف pgBackRest؛ أول تشغيلة بترفض بسبب ملف pgBackRest قبل ما توصل للـ pepper):
```ts
    const old = oldEnv(dir, [`ENGAZ_PGBACKREST_ENV=${named}`]);
```
بـ:
```ts
    const old = oldEnv(dir, [`ENGAZ_PGBACKREST_ENV=${named}`, `PASSWORD_PEPPER_HEX=${'9a'.repeat(32)}`]);
```
وبدّل:
```ts
    expect(() => run(['new', file, '--backup-dir', '/backups/engaz/pgbackrest'])).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('KEEP=1\n');
  });
});
```
بـ:
```ts
    expect(() => run(['new', file, '--backup-dir', '/backups/engaz/pgbackrest'])).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('KEEP=1\n');
  });

  it('keeps the password pepper on every upgrade, rotations included, and never makes a new one silently for an M1c file (D-T3, review I2)', () => {
    const dir = tempDir();
    const pepper = '9a'.repeat(32);
    // An M1c env file: it names its pgBackRest file.
    const named = path.join(dir, 'named.pgbackrest');
    writeFileSync(named, `PGBACKREST_REPO1_CIPHER_PASS=${'ef'.repeat(32)}\n`);
    const old = oldEnv(dir, [`ENGAZ_PGBACKREST_ENV=${named}`, `PASSWORD_PEPPER_HEX=${pepper}`]);
    const kept = path.join(dir, 'kept.env');
    const output = run(['upgrade', old, kept, '--rotate-master-key', '--rotate-jwt']);
    expect(parse(kept).PASSWORD_PEPPER_HEX).toBe(pepper);
    expect(output).not.toContain(pepper);
    expect(output).not.toContain('PASSWORD_PEPPER_HEX is new');
    // Only the api service gets it (compose.test.ts): never the pgBackRest file that pg-db and backup read.
    expect(parse(`${kept}.pgbackrest`)).not.toHaveProperty('PASSWORD_PEPPER_HEX');
    // The same file without a pepper that works (the line lost, empty or cut short): refused, nothing written.
    const refused = path.join(dir, 'refused.env');
    for (const line of ['', 'PASSWORD_PEPPER_HEX=\n', `PASSWORD_PEPPER_HEX=${pepper.slice(2)}\n`]) {
      const lost = path.join(tempDir(), 'lost.env');
      writeFileSync(lost, readFileSync(old, 'utf8').replace(`PASSWORD_PEPPER_HEX=${pepper}\n`, line));
      expect(() => run(['upgrade', lost, refused])).toThrow(/PASSWORD_PEPPER_HEX/);
      expect([existsSync(refused), existsSync(`${refused}.pgbackrest`)]).toEqual([false, false]);
    }
    // --new-pepper makes one on purpose and names it by its id, never by its value...
    const lost = path.join(dir, 'lost.env');
    writeFileSync(lost, readFileSync(old, 'utf8').replace(`PASSWORD_PEPPER_HEX=${pepper}\n`, ''));
    const renewed = path.join(dir, 'renewed.env');
    const renewedOutput = run(['upgrade', lost, renewed, '--new-pepper']);
    const fresh = parse(renewed).PASSWORD_PEPPER_HEX ?? '';
    expect(fresh).toMatch(/^[0-9a-f]{64}$/);
    expect(renewedOutput).toContain(`PASSWORD_PEPPER_HEX is new, id ${pepperIdOf(fresh)}`);
    expect(renewedOutput).not.toContain(fresh);
    // ...and refuses a file that still has a pepper: replacing one is never a flag away.
    const twice = path.join(dir, 'twice.env');
    expect(() => run(['upgrade', old, twice, '--new-pepper'])).toThrow(/still has/);
    expect(existsSync(twice)).toBe(false);
  });

  it('makes a pepper for a new file and for an M0 file and says so by its id, prints ids only, and has no flag to rotate it (D-T3)', () => {
    expect(pepperIdOf('5e'.repeat(32))).toBe('d62f96d961f588c1');
    const dir = tempDir();
    const created = path.join(dir, 'created.env');
    const createdOutput = run(['new', created, '--backup-dir', '/backups/engaz/pgbackrest']);
    const pepper = parse(created).PASSWORD_PEPPER_HEX ?? '';
    expect(createdOutput).toContain(`PASSWORD_PEPPER_HEX is new, id ${pepperIdOf(pepper)}`);
    expect(run(['pepper-id', created])).toBe(`pepper ${pepperIdOf(pepper)}\n`);
    // An M0 file names no pgBackRest file: its first upgrade makes the pepper (M1c-2 Task 9).
    const m0Dir = tempDir();
    const m0 = path.join(m0Dir, 'server.env');
    const m0Output = run(['upgrade', oldEnv(m0Dir), m0]);
    const m0Pepper = parse(m0).PASSWORD_PEPPER_HEX ?? '';
    expect(m0Pepper).toMatch(/^[0-9a-f]{64}$/);
    expect(m0Output).toContain(`PASSWORD_PEPPER_HEX is new, id ${pepperIdOf(m0Pepper)}`);
    // No secret value in any output: every one of them is 64 hex.
    for (const output of [createdOutput, m0Output]) expect(output).not.toMatch(/[0-9a-f]{64}/);
    // A file without a pepper that works has no id to print.
    const none = path.join(dir, 'none.env');
    writeFileSync(none, 'PASSWORD_PEPPER_HEX=generate-me\n');
    expect(() => run(['pepper-id', none])).toThrow(/64 hex/);
    const rotated = path.join(dir, 'rotated.env');
    expect(() => run(['upgrade', m0, rotated, '--rotate-pepper'])).toThrow();
    expect(existsSync(rotated)).toBe(false);
  });
});
```

`tools/ops/test/compose.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const COMPOSE = readFileSync(new URL('../../../infra/server/docker-compose.yaml', import.meta.url), 'utf8');
const PEPPER = 'PASSWORD_PEPPER_HEX';
/** The lines of the file that count: a comment or a blank line never does. */
const LINES = COMPOSE.split('\n').filter((line) => !/^\s*(#|$)/.test(line));

/**
 * The services of infra/server/docker-compose.yaml with the lines of each block. A line scan is enough for this file:
 * service names sit two spaces in under `services:`.
 */
function servicesOf(lines: string[]): Map<string, string[]> {
  const services = new Map<string, string[]>();
  let inServices = false;
  let block: string[] | null = null;
  for (const line of lines) {
    if (!line.startsWith(' ')) {
      inServices = line === 'services:';
      block = null;
      continue;
    }
    const name = inServices ? /^ {2}([a-z0-9-]+):$/.exec(line)?.[1] : undefined;
    if (name !== undefined) {
      block = [];
      services.set(name, block);
    } else if (block !== null) {
      block.push(line);
    }
  }
  return services;
}

/** Every entry of every env_file key: an inline value, or an item of its list (a path, or `- path: <file>`). */
function envFilesOf(lines: string[]): string[] {
  const entries: string[] = [];
  lines.forEach((line, index) => {
    const key = /^(\s*)env_file:\s*(.*)$/.exec(line);
    if (!key) return;
    const [, indent = '', inline = ''] = key;
    if (inline !== '') entries.push(inline);
    for (const next of lines.slice(index + 1)) {
      if (next.length - next.trimStart().length <= indent.length) break;
      const value = /^\s*-\s*(?:path:\s*)?(.+)$/.exec(next)?.[1];
      if (value !== undefined) entries.push(value);
    }
  });
  return entries;
}

describe('the server compose file (D-T3)', () => {
  it('gives the password pepper to the api service only, and no service a whole env file but the pgBackRest one', () => {
    const services = servicesOf(LINES);
    expect([...services.keys()].sort()).toEqual(['api', 'backup', 'migrate', 'pg-db', 'pg-storage', 'powersync', 'uptime-kuma']);
    const holders = [...services].filter(([, lines]) => lines.some((line) => line.includes(PEPPER))).map(([name]) => name);
    expect(holders).toEqual(['api']);
    // Nowhere else either: not in an x- block a service merges in (the x-pgbackrest env_file of pg-db and backup).
    expect(LINES.filter((line) => line.includes(PEPPER))).toHaveLength(1);
    // Review m7: an env_file naming the stack's .env would hand the pepper, and every other secret, to a service
    // without any line naming the key. The only one is the pgBackRest file, which make-env.sh writes without the pepper.
    expect(envFilesOf(LINES)).toEqual(['${ENGAZ_PGBACKREST_ENV:?ENGAZ_PGBACKREST_ENV must be set in the .env}']);
  });
});
```

- [ ] **Step 2: شغّلهم واتأكد إنهم فاشلين**

Run:
```bash
pnpm --filter @engaz/api exec vitest run test/passwords.test.ts test/pepper.test.ts test/config.test.ts test/bootstrap.test.ts
pnpm --filter @engaz/ops test
```
Expected: FAIL:
- `passwords.test.ts`: `pepperKeyId` و`PepperMismatchError` مش موجودين، و`hashPassword` القديم بيرجّع نص: كل اختبار بيستعمل `peppered` أو بيقرا `.passwordHash` أو `.pepperKeyId` بيقع (`pepperKeyId is not a function`، `Cannot read properties of undefined (reading 'startsWith')`)، ومعاهم الأربعة بتوع الـ pepper.
- `pepper.test.ts`: `Cannot find module '../scripts/set-password'` (الملف كله).
- `config.test.ts`: الـ loop بتاع `throws when a required variable is unset` بيقع عند `PASSWORD_PEPPER_HEX` (لسه مش إجباري)، والاختبار الجديد بيطلّع `expected undefined to deeply equal Buffer…`.
- `bootstrap.test.ts`: الأول بيقع بـ `pepperKeyId is not a function`.
- ops: `make-env.test.ts` بيطلّع `expected [ …(20) ] to have a length of 21 but got 20`، والاختبارين الجداد بيقعوا (`new` مابيعملش pepper، ومفيش `pepper-id` ولا `--new-pepper`، فالـ usage بيرد exit 2)؛ واختباري I3 وN2 بيعدّوا من دلوقتي لأن السكريبت القديم بيعدّي أي مفتاح مش معروف زي ما هو؛ و`compose.test.ts` بيطلّع `expected [] to deeply equal [ 'api' ]`.
الباقي بيعدّي.

- [ ] **Step 3: العمود والـ migration والـ trigger**

في `packages/db/src/schema.ts` (جدول `userCredentials`) بدّل:
```ts
  passwordHash: text('password_hash').notNull(),
  failedAttempts: integer('failed_attempts').notNull().default(0),
```
بـ:
```ts
  passwordHash: text('password_hash').notNull(),
  /**
   * D-T3 (review I1): the id of the pepper password_hash was made with (pepperKeyId in apps/api/src/auth/passwords.ts);
   * null: none, a hash from before the pepper. Migration 0014's trigger refuses a hash written without it (review m4).
   */
  pepperKeyId: text('pepper_key_id'),
  failedAttempts: integer('failed_attempts').notNull().default(0),
```

Run: `pnpm --filter @engaz/db db:generate --name password_pepper`
Expected: `packages/db/migrations/0014_password_pepper.sql` فيه بالظبط:
```sql
ALTER TABLE "user_credentials" ADD COLUMN "pepper_key_id" text;
```
ومعاه `meta/0014_snapshot.json` وسطر في `meta/_journal.json`. (`0014` أول رقم فاضي: Task 3 عمل `0009` و`0010`، وTask 5 `0011`، وTask 6 `0012` و`0013` (`0013_session_key_ids` من fix round 1). `user_credentials` مش في الـ publication، فالعمود مابيوصلش لأي جهاز.) بعدها بدّل محتوى `0014_password_pepper.sql` كله بالـ SQL ده (الـ snapshot مابيتغيّرش: Drizzle مابيتابعش الـ triggers):
```sql
ALTER TABLE "user_credentials" ADD COLUMN "pepper_key_id" text;--> statement-breakpoint
-- D-T3 (plan review m4): a NULL pepper_key_id means a hash from before the pepper, and only a row from before this
-- migration may keep one. Every other write of a hash names the pepper it was made with: a writer that forgot it would
-- leave a peppered hash no login can verify, and its user would lock the account with the right password.
CREATE FUNCTION engaz_password_pepper_named() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.pepper_key_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.pepper_key_id IS NULL AND NEW.password_hash = OLD.password_hash THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'a password hash goes into user_credentials with its pepper_key_id (D-T3)' USING ERRCODE = 'not_null_violation';
END
$$;
--> statement-breakpoint
CREATE TRIGGER user_credentials_pepper_named BEFORE INSERT OR UPDATE OF password_hash, pepper_key_id ON user_credentials
  FOR EACH ROW EXECUTE FUNCTION engaz_password_pepper_named();
```
(الـ trigger بيشتغل على `INSERT`، وعلى `UPDATE` بس لما الأمر بيكتب `password_hash` أو `pepper_key_id`، فعدّاد المحاولات الفاشلة وفك القفل على صف `NULL` بيعدّوا زي ما هم. الدالة مالهاش `SECURITY DEFINER` ومابتقراش أي جدول، زي `engaz_audit_log_append_only`، وصاحبها صاحب الداتابيز، فـ `roles.test.ts` (ولا حاجة ملك أدوار السيرفر) زي ما هو.)

- [ ] **Step 4: كود الـ API**

`apps/api/src/auth/passwords.ts` (الملف كله):
```ts
import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** argon2 takes a secret of any length; this API only ever uses the 32 bytes of PASSWORD_PEPPER_HEX. */
const PEPPER_BYTES = 32;

/** argon2id with node-argon2's defaults written out, so a library upgrade cannot weaken them silently. */
const HASH_OPTIONS = { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 4 } as const;

/**
 * Precomputed with HASH_OPTIONS and no pepper for the plaintext "engaz-dummy-password"; verifyDummyPassword runs a real
 * verify against it. argon2's secret adds nothing measurable to the time, so the dummy needs none.
 */
export const DUMMY_HASH = '$argon2id$v=19$m=65536,t=3,p=4$Ku0sC5v2AnZw/x8XY8XONQ$D8ngpAe3PPDcIqjozfuxs8TjcypUa8uYKv/lJ4fNqiA';

/** Well-formed argon2id PHC string; anything else is "not a hash", not an argon2 failure. The secret is never in it. */
const ARGON2ID_PHC = /^\$argon2id\$v=\d+\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;

const codePointLength = (value: string): number => [...value].length;

/** A1: length in code points (NIST SP 800-63B), no composition rules. The early length check keeps a huge input from allocating a huge array. */
export function isAcceptablePassword(password: string): boolean {
  if (password.length > 2 * PASSWORD_MAX_LENGTH) return false;
  const length = codePointLength(password);
  return length >= PASSWORD_MIN_LENGTH && length <= PASSWORD_MAX_LENGTH;
}

/** NFKC so the same password typed on different platforms hashes and verifies identically. */
const normalize = (password: string): string => password.normalize('NFKC');

/**
 * D-T3 (review I1): the id of a pepper, never the pepper: the first 16 hex characters of SHA-256 over
 * "engaz-password-pepper-id-v1:" and the pepper in lowercase hex, the way masterKeyId names a master key. Every
 * user_credentials row records the id of the pepper its hash was made with (pepper_key_id; null: a hash from before the
 * pepper), and infra/server/make-env.sh pepper-id computes the same id from an env file, so a pepper in a file, in a
 * container or in Ahmed's password manager is checked against the rows without ever being shown.
 */
export function pepperKeyId(pepper: Buffer): string {
  return createHash('sha256').update(`engaz-password-pepper-id-v1:${pepper.toString('hex')}`).digest('hex').slice(0, 16);
}

/** The two columns every write of a password hash stores together (D-T3): a peppered hash never goes without its id. */
export interface PasswordHashRow {
  passwordHash: string;
  pepperKeyId: string;
}

/** A stored hash and the id of the pepper it was made with: a user_credentials row (null: no pepper, before D-T3). */
export interface StoredPassword {
  passwordHash: string;
  pepperKeyId: string | null;
}

/**
 * D-T3 (review I1): a row made with another pepper than the one this API holds (a wrong, lost or restored
 * PASSWORD_PEPPER_HEX). An operator fault, never a wrong password: the login answers 500 server_misconfigured and
 * counts no failed attempt (auth/sessions.ts compares the ids before it would get here). The message names the two ids
 * only.
 */
export class PepperMismatchError extends Error {
  override name = 'PepperMismatchError';

  constructor(
    readonly rowPepperKeyId: string,
    readonly apiPepperKeyId: string,
  ) {
    super(`user_credentials.pepper_key_id ${rowPepperKeyId} is not the pepper this API holds (${apiPepperKeyId})`);
  }
}

function assertPepper(pepper: Buffer): void {
  if (pepper.length !== PEPPER_BYTES) throw new Error(`the password pepper must be ${PEPPER_BYTES} bytes (PASSWORD_PEPPER_HEX)`);
}

/**
 * 15 random bytes in base64url: 20 characters, inside the policy (A1). Every password the server makes
 * (bootstrap-company, set-password).
 */
export function randomPassword(): string {
  return randomBytes(15).toString('base64url');
}

/**
 * The only way a password hash is made (D-T3): argon2id with the pepper as argon2's secret, returned with the pepper's
 * id for the same write. Every writer (admin users, bootstrap-company, set-password, the dev seed, the login upgrade)
 * spreads the result into its insert or update; migration 0014's trigger refuses a hash written without the id.
 */
export async function hashPassword(password: string, pepper: Buffer): Promise<PasswordHashRow> {
  if (!isAcceptablePassword(password)) throw new Error('Password does not meet the policy');
  assertPepper(pepper);
  return { passwordHash: await argon2.hash(normalize(password), { ...HASH_OPTIONS, secret: pepper }), pepperKeyId: pepperKeyId(pepper) };
}

/** False for a wrong password or a malformed/non-argon2id hash; any other argon2 failure propagates so the caller answers 5xx. */
async function verifyHash(hash: string, password: string, secret: Buffer | null): Promise<boolean> {
  if (password.length > 2 * PASSWORD_MAX_LENGTH || codePointLength(password) > PASSWORD_MAX_LENGTH) return false;
  if (!ARGON2ID_PHC.test(hash)) return false;
  return secret === null ? argon2.verify(hash, normalize(password)) : argon2.verify(hash, normalize(password), { secret });
}

/**
 * D-T3: a row with no pepper id verifies with no secret, a row with this API's pepper id with the pepper, so a wrong
 * pepper never verifies. A row with any other id throws PepperMismatchError (review I1): never a false, which the login
 * would count as a failed attempt.
 */
export async function verifyPassword(stored: StoredPassword, password: string, pepper: Buffer): Promise<boolean> {
  if (stored.pepperKeyId === null) return verifyHash(stored.passwordHash, password, null);
  assertPepper(pepper);
  const apiPepperKeyId = pepperKeyId(pepper);
  if (stored.pepperKeyId !== apiPepperKeyId) throw new PepperMismatchError(stored.pepperKeyId, apiPepperKeyId);
  return verifyHash(stored.passwordHash, password, pepper);
}

/** Spends the same time as a real check when the user does not exist, so timing does not reveal accounts. */
export async function verifyDummyPassword(password: string): Promise<false> {
  await verifyHash(DUMMY_HASH, password, null);
  return false;
}
```

في `apps/api/src/config.ts` بدّل:
```ts
  /** Browser origins that may call the API (CORS). Native apps send no Origin; the server's web is same-origin. */
  corsOrigins: string[];
}
```
بـ:
```ts
  /** Browser origins that may call the API (CORS). Native apps send no Origin; the server's web is same-origin. */
  corsOrigins: string[];
  /**
   * D-T3: PASSWORD_PEPPER_HEX as 32 bytes, argon2's secret for every password hash (auth/passwords.ts). Only the API
   * holds it, so a copy of the database or of a backup cannot be cracked offline. Never logged, never printed.
   */
  passwordPepper: Buffer;
}
```
وبدّل:
```ts
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
```
بـ:
```ts
/**
 * D-T3: PASSWORD_PEPPER_HEX (64 hex, written by make-env.sh) as the 32 bytes argon2 takes as its secret. The API
 * config, the dev seed and the server CLIs read it here, so they all hash and verify with one pepper. Its value never
 * reaches an error message or a log.
 */
export function passwordPepperFromEnv(env: NodeJS.ProcessEnv = process.env): Buffer {
  const hex = env.PASSWORD_PEPPER_HEX;
  if (!hex) throw new Error('Missing environment variable PASSWORD_PEPPER_HEX');
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('PASSWORD_PEPPER_HEX must be 64 hex characters (openssl rand -hex 32)');
  return Buffer.from(hex, 'hex');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
```
وبدّل:
```ts
    corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
  };
```
بـ:
```ts
    corsOrigins: parseCorsOrigins(env.CORS_ORIGINS),
    passwordPepper: passwordPepperFromEnv(env),
  };
```

في `apps/api/src/auth/sessions.ts` بدّل:
```ts
import { verifyDummyPassword, verifyPassword } from './passwords';
```
بـ:
```ts
import { hashPassword, isAcceptablePassword, pepperKeyId, verifyDummyPassword, verifyPassword, type PasswordHashRow } from './passwords';
```
وبدّل:
```ts
  | { kind: 'device_unknown' };
```
بـ:
```ts
  | { kind: 'device_unknown' }
  // D-T3 (review I1): the row was made with another pepper than this API's: an operator fault, never the user's.
  | { kind: 'pepper_mismatch'; rowPepperKeyId: string; apiPepperKeyId: string };
```
وبدّل:
```ts
  if (credential.lockedUntil && credential.lockedUntil > now) {
    return { kind: 'locked', retryAfterSeconds: retryAfterSeconds(credential.lockedUntil, now) };
  }
  // The gate may answer 503 busy, and an argon2 fault propagates as a 5xx: neither reaches the failed-attempt counter below.
  const passwordOk = await argon2Gate.run(() => verifyPassword(credential.passwordHash, input.password));
```
بـ:
```ts
  // D-T3 (review I1): a row made with another pepper than this API's (a wrong, lost or restored PASSWORD_PEPPER_HEX) is
  // an operator fault, never a wrong password: no argon2, no failed attempt, no lock and no auth.locked row.
  const apiPepperKeyId = pepperKeyId(cfg.passwordPepper);
  if (credential.pepperKeyId !== null && credential.pepperKeyId !== apiPepperKeyId) {
    return { kind: 'pepper_mismatch', rowPepperKeyId: credential.pepperKeyId, apiPepperKeyId };
  }
  if (credential.lockedUntil && credential.lockedUntil > now) {
    return { kind: 'locked', retryAfterSeconds: retryAfterSeconds(credential.lockedUntil, now) };
  }
  // The gate may answer 503 busy, and an argon2 fault propagates as a 5xx: neither reaches the failed-attempt counter below.
  // D-T3: a right password on a hash from before the pepper is hashed again with the pepper in the same gate slot
  // (still no transaction open, review M6); the transaction below stores it. Not a password today's rules refuse
  // (review m2: one the first M1a rule took): hashPassword would throw, so that row stays as it is and still verifies.
  const { passwordOk, upgrade } = await argon2Gate.run(async (): Promise<{ passwordOk: boolean; upgrade: PasswordHashRow | null }> => {
    const ok = await verifyPassword(credential, input.password, cfg.passwordPepper);
    const legacy = ok && credential.pepperKeyId === null && isAcceptablePassword(input.password);
    return { passwordOk: ok, upgrade: legacy ? await hashPassword(input.password, cfg.passwordPepper) : null };
  });
```
وبدّل:
```ts
    if (!unlocked) return { kind: 'locked', retryAfterSeconds: LOCKOUT_MINUTES * 60 };
```
بـ:
```ts
    if (!unlocked) return { kind: 'locked', retryAfterSeconds: LOCKOUT_MINUTES * 60 };
    if (upgrade) {
      // D-T3: in this login's own transaction, and only over the very hash it verified (still with no pepper id), so a
      // password set meanwhile (set-password) is never replaced by the old one (review m3). From here on the row
      // verifies with the pepper only.
      await tx
        .update(userCredentials)
        .set(upgrade)
        .where(and(eq(userCredentials.userId, profile.id), isNull(userCredentials.pepperKeyId), eq(userCredentials.passwordHash, credential.passwordHash)));
    }
```

في `apps/api/src/routes/auth.ts` بدّل:
```ts
      case 'device_unknown':
        return reply.code(409).send({ error: 'device_unknown' });
    }
```
بـ:
```ts
      case 'device_unknown':
        return reply.code(409).send({ error: 'device_unknown' });
      case 'pepper_mismatch':
        // D-T3 (review I1): the operator's fault, never the user's. The log names the two pepper ids, never a pepper
        // (RUNBOOK.md, the pepper section), and the answer says nothing about the account.
        request.log.error({ rowPepperKeyId: outcome.rowPepperKeyId, apiPepperKeyId: outcome.apiPepperKeyId }, 'password_pepper_mismatch');
        return reply.code(500).send({ error: 'server_misconfigured' });
    }
```

في `apps/api/src/routes/admin-users.ts` بدّل:
```ts
    const passwordHash = await hashPassword(body.password);
```
بـ:
```ts
    const credential = await hashPassword(body.password, deps.cfg.passwordPepper);
```
وبدّل:
```ts
        await tx.insert(userCredentials).values({ userId, companyId: claims.company_id, passwordHash });
```
بـ:
```ts
        await tx.insert(userCredentials).values({ userId, companyId: claims.company_id, ...credential });
```

في `apps/api/test/helpers.ts` بدّل:
```ts
import { hashPassword } from '../src/auth/passwords';
```
بـ:
```ts
import { hashPassword, type PasswordHashRow } from '../src/auth/passwords';
```
وبدّل:
```ts
export const TEST_PASSWORD = 'test-password-123';
```
بـ:
```ts
export const TEST_PASSWORD = 'test-password-123';
/** D-T3: the fixed password pepper of every test API (64 hex); a real API reads PASSWORD_PEPPER_HEX. */
export const TEST_PEPPER_HEX = '5e'.repeat(32);
```
وبدّل:
```ts
  previousSyncFileKeysHex: [],
```
بـ:
```ts
  previousSyncFileKeysHex: [],
  passwordPepper: Buffer.from(TEST_PEPPER_HEX, 'hex'),
```
وبدّل:
```ts
let passwordHash: Promise<string> | undefined;
```
بـ:
```ts
let passwordHash: Promise<PasswordHashRow> | undefined;
```
وبدّل:
```ts
  passwordHash ??= hashPassword(TEST_PASSWORD);
  const hash = await passwordHash;
```
بـ:
```ts
  passwordHash ??= hashPassword(TEST_PASSWORD, testConfig.passwordPepper);
  const credential = await passwordHash;
```
وبدّل:
```ts
    await db.insert(userCredentials).values({ userId: id, companyId, passwordHash: hash });
```
بـ:
```ts
    await db.insert(userCredentials).values({ userId: id, companyId, ...credential });
```

- [ ] **Step 5: السكريبتات: أول شركة، و`set-password`، والـ seed، والـ bundle**

في `apps/api/scripts/bootstrap-company.ts` بدّل:
```ts
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
```
بـ:
```ts
import { pathToFileURL } from 'node:url';
```
وبدّل:
```ts
import { hashPassword } from '../src/auth/passwords';
```
بـ:
```ts
import { hashPassword, randomPassword } from '../src/auth/passwords';
import { passwordPepperFromEnv } from '../src/config';
```
وبدّل (مراجعة m8: باسورد واحد بيعمله السيرفر، `randomPassword` في `passwords.ts`، بدل نسخة تانية هنا):
```ts
/** 15 random bytes: 20 characters, inside the password policy (A1: 10 to 128). */
export function newPassword(): string {
  return randomBytes(15).toString('base64url');
}

/**
 * M1c: the first company and its owner on a server, where the dev seed never runs. Everything after it (users,
 * projects, cash boxes) goes through the admin API (tools/admin). Runs as the API's own database role, under RLS.
 */
export async function bootstrapCompany(db: Db, raw: unknown): Promise<BootstrapResult> {
```
بـ:
```ts
/**
 * M1c: the first company and its owner on a server, where the dev seed never runs. Everything after it (users,
 * projects, cash boxes) goes through the admin API (tools/admin). Runs as the API's own database role, under RLS.
 * pepper (D-T3): the API's PASSWORD_PEPPER_HEX, so the owner's hash verifies at login. The password is randomPassword
 * from auth/passwords.ts, the same one set-password makes (review m8).
 */
export async function bootstrapCompany(db: Db, raw: unknown, pepper: Buffer): Promise<BootstrapResult> {
```
وبدّل:
```ts
  const password = newPassword();
  const passwordHash = await hashPassword(password);
```
بـ:
```ts
  const password = randomPassword();
  const credential = await hashPassword(password, pepper);
```
وبدّل:
```ts
    await tx.insert(userCredentials).values({ userId: ownerId, companyId, passwordHash });
```
بـ:
```ts
    await tx.insert(userCredentials).values({ userId: ownerId, companyId, ...credential });
```
وبدّل:
```ts
// CLI (inside the API container): ENGAZ_COMPANY_NAME, ENGAZ_OWNER_EMAIL and ENGAZ_OWNER_NAME in the environment.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await bootstrapCompany(db, {
      companyName: process.env.ENGAZ_COMPANY_NAME,
      ownerEmail: process.env.ENGAZ_OWNER_EMAIL,
      ownerName: process.env.ENGAZ_OWNER_NAME,
    });
```
بـ:
```ts
// CLI (inside the API container): ENGAZ_COMPANY_NAME, ENGAZ_OWNER_EMAIL and ENGAZ_OWNER_NAME in the environment, and
// the service's PASSWORD_PEPPER_HEX (D-T3), read before any database work.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pepper = passwordPepperFromEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await bootstrapCompany(
      db,
      {
        companyName: process.env.ENGAZ_COMPANY_NAME,
        ownerEmail: process.env.ENGAZ_OWNER_EMAIL,
        ownerName: process.env.ENGAZ_OWNER_NAME,
      },
      pepper,
    );
```

`apps/api/scripts/set-password.ts`:
```ts
import { pathToFileURL } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createDb, userCredentials, withAppRole, withTenant, type Db } from '@engaz/db';
import { writeAudit } from '../src/audit';
import { hashPassword, randomPassword } from '../src/auth/passwords';
import { passwordPepperFromEnv } from '../src/config';

// No import from another script, on purpose: esbuild puts a script and what it imports in one bundle with one
// import.meta.url, so another script's CLI check (bootstrap-company.ts) would be true in dist/set-password.mjs too.

export const setPasswordInput = z.object({ identifier: z.string().trim().min(3).max(254) });

export interface SetPasswordResult {
  userId: string;
  companyId: string;
  /** Shown once and never stored in clear: the operator hands it to its user. */
  password: string;
}

/**
 * D-T3: a new random password for one user (the e-mail or phone they sign in with), hashed with the pepper this process
 * holds (its id goes on the row), and the lockout cleared. The way back when the pepper is lost (no hash made with it
 * verifies any more, RUNBOOK.md), or when a user forgot the password. Only the credential row changes: devices, refresh
 * sessions and local work stay, and a device whose session ends signs in with the new password as the same device (C1).
 * Runs under RLS like bootstrap-company: the lookup as engaz_app with no company, the change inside withTenant. Nobody
 * signs in, so the audit row's user is the user whose password changed, and it names the tool (review m8).
 */
export async function setPassword(db: Db, raw: unknown, pepper: Buffer): Promise<SetPasswordResult> {
  const { identifier } = setPasswordInput.parse(raw);
  const found = await withAppRole(db, async (tx) => {
    const result = await tx.execute<{ user_id: string; company_id: string }>(sql`select * from engaz_login_lookup(${identifier})`);
    return result.rows[0] ?? null;
  });
  if (!found) throw new Error(`No user with ${identifier}`);
  const password = randomPassword();
  const credential = await hashPassword(password, pepper);
  await withTenant(db, found.company_id, async (tx) => {
    const changed = await tx
      .update(userCredentials)
      .set({ ...credential, failedAttempts: 0, lockedUntil: null, passwordChangedAt: new Date() })
      .where(eq(userCredentials.userId, found.user_id))
      .returning({ userId: userCredentials.userId });
    if (changed.length === 0) throw new Error(`The user with ${identifier} has no password row`);
    await writeAudit(tx, {
      companyId: found.company_id,
      userId: found.user_id,
      deviceId: null,
      action: 'user.password_set',
      tableName: 'users',
      rowId: found.user_id,
      after: { via: 'set-password' },
    });
  });
  return { userId: found.user_id, companyId: found.company_id, password };
}

// CLI, in the stack's api service like bootstrap-company.mjs: only api holds the pepper (RUNBOOK.md, review m1). The
// operator runs it, and the new password shows once:
//   docker compose ... run --rm -T api node dist/set-password.mjs <email-or-phone>
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const identifier = process.argv[2];
  if (identifier === undefined || process.argv.length > 3) {
    console.error('usage: node dist/set-password.mjs <email-or-phone>');
    process.exit(2);
  }
  const pepper = passwordPepperFromEnv();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { db, pool } = createDb(databaseUrl);
  try {
    const result = await setPassword(db, { identifier }, pepper);
    console.error('The password shows once: hand it to its user and keep no copy.');
    console.log(JSON.stringify({ userId: result.userId, identifier, password: result.password }));
  } finally {
    await pool.end();
  }
}
```

في `apps/api/scripts/seed-dev.ts` بدّل:
```ts
import { hashPassword } from '../src/auth/passwords';
```
بـ:
```ts
import { hashPassword } from '../src/auth/passwords';
import { passwordPepperFromEnv } from '../src/config';
```
وبدّل:
```ts
if (password === 'generate-me') throw new Error('DEV_SEED_PASSWORD is still the .env.example placeholder: set your own value in infra/dev/.env');
```
بـ:
```ts
if (password === 'generate-me') throw new Error('DEV_SEED_PASSWORD is still the .env.example placeholder: set your own value in infra/dev/.env');
// D-T3: the pepper of the API that verifies these hashes (infra/dev/.env, or the env file of a smoke run).
const pepper = passwordPepperFromEnv();
```
وبدّل:
```ts
  const hash = await hashPassword(password);
```
بـ:
```ts
  const credential = await hashPassword(password, pepper);
```
وبدّل:
```ts
      .values({ userId: user.id, companyId: DEV_COMPANY_ID, passwordHash: hash })
      .onConflictDoUpdate({ target: userCredentials.userId, set: { passwordHash: hash, failedAttempts: 0, lockedUntil: null } });
```
بـ:
```ts
      .values({ userId: user.id, companyId: DEV_COMPANY_ID, ...credential })
      .onConflictDoUpdate({ target: userCredentials.userId, set: { ...credential, failedAttempts: 0, lockedUntil: null } });
```

في `apps/api/scripts/bundle.mjs` بدّل:
```js
    'master-keys': 'scripts/master-keys.ts',
  },
```
بـ:
```js
    'master-keys': 'scripts/master-keys.ts',
    // D-T3: a new password for one user under the current pepper (RUNBOOK.md), run in the api service.
    'set-password': 'scripts/set-password.ts',
  },
```
وبدّل:
```js
console.log('api bundles: dist/server.mjs, dist/migrate.mjs, dist/bootstrap-company.mjs, dist/master-keys.mjs');
```
بـ:
```js
console.log('api bundles: dist/server.mjs, dist/migrate.mjs, dist/bootstrap-company.mjs, dist/master-keys.mjs, dist/set-password.mjs');
```

في `infra/server/api.Dockerfile` بدّل:
```dockerfile
# Build: the workspace with its dev dependencies, then four bundles (server, migrate, bootstrap-company, master-keys).
```
بـ:
```dockerfile
# Build: the workspace with its dev dependencies, then five bundles (server, migrate, bootstrap-company, master-keys,
# set-password).
```

- [ ] **Step 6: stack السيرفر: `make-env.sh`، و`.env.example`، والـ compose، و`smoke.sh`، و`RUNBOOK.md`**

في `infra/server/make-env.sh` بدّل:
```bash
# Writes the server stack's .env and its pgBackRest secrets file (<env>.pgbackrest), mode 600. Never prints a value,
# only key names. On the server it runs there, so no secret travels.
#   make-env.sh new <env-file> --backup-dir <dir> [--cors <origins>] [--rate-limit <n>]
#   make-env.sh upgrade <old-env> <env-file> [--backup-dir <dir>] [--cors <origins>] [--rate-limit <n>]
#                       [--rotate-master-key] [--rotate-jwt]
# upgrade keeps every value of <old-env> and <old-env>.pgbackrest (the database passwords its volumes were made with,
# the master key, the JWT secret, the backup cipher pass, repo2) and only adds the keys that are missing (review I3).
```
بـ:
```bash
# Writes the server stack's .env and its pgBackRest secrets file (<env>.pgbackrest), mode 600. Never prints a value,
# only key names and ids. On the server it runs there, so no secret travels.
#   make-env.sh new <env-file> --backup-dir <dir> [--cors <origins>] [--rate-limit <n>]
#   make-env.sh upgrade <old-env> <env-file> [--backup-dir <dir>] [--cors <origins>] [--rate-limit <n>]
#                       [--rotate-master-key] [--rotate-jwt] [--new-pepper]
#   make-env.sh pepper-id <env-file>     the id of its PASSWORD_PEPPER_HEX (decision D-T3), never the pepper
# upgrade keeps every value of <old-env> and <old-env>.pgbackrest (the database passwords its volumes were made with,
# the master key, the JWT secret, the password pepper, the backup cipher pass, repo2) and only adds missing keys (I3).
```
(السطر الجديد بتاع `pepper-id` بيخلّي الـ usage من سطر 2 لـ 12، فـ `usage` بيتعدّل تحت.) وبدّل:
```bash
# pgBackRest file (M0) gets a new pass.
set -euo pipefail
```
بـ:
```bash
# pgBackRest file (M0) gets a new pass.
# PASSWORD_PEPPER_HEX (decision D-T3, review I2) is never made silently: every password hash depends on it. upgrade
# keeps a working pepper (64 hex) as it is, and --new-pepper refuses such a file. A new pepper only for an old file that
# names no pgBackRest file (M0: the first upgrade, M1c-2 Task 9) or with --new-pepper (RUNBOOK.md: no copy left
# anywhere); any other old file without a working pepper lost it, so upgrade refuses with exit 2 and writes nothing (put
# the copy back, RUNBOOK.md). There is no rotation flag. A new pepper is announced by its id, the name Ahmed's copy has.
set -euo pipefail
```
وبدّل:
```bash
  sed -n '2,11p' "$0" >&2
```
بـ:
```bash
  sed -n '2,12p' "$0" >&2
```
وبدّل:
```bash
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }
```
بـ:
```bash
value_of() { grep -E "^$1=" "$2" | tail -n 1 | cut -d= -f2-; }
# Decision D-T3: a pepper is named by its id, never printed: the first 16 hex of SHA-256 over
# "engaz-password-pepper-id-v1:<pepper>", as pepperKeyId in apps/api/src/auth/passwords.ts. printf is a shell builtin,
# so the pepper reaches openssl on stdin, never on a command line.
pepper_id() { printf 'engaz-password-pepper-id-v1:%s' "$1" | tr 'A-F' 'a-f' | openssl dgst -sha256 -r | cut -c1-16; }
# The file holds a pepper that works: its last PASSWORD_PEPPER_HEX line is 64 hex characters.
has_pepper() { has_key PASSWORD_PEPPER_HEX "$1" && [[ $(value_of PASSWORD_PEPPER_HEX "$1") =~ ^[0-9a-fA-F]{64}$ ]]; }
```
وبدّل:
```bash
KEYS='PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB ENGAZ_API_DB_PASSWORD
ENGAZ_POWERSYNC_DB_PASSWORD PS_JWT_SECRET_B64URL SYNC_FILE_KEY_HEX SYNC_FILE_KEY_PREVIOUS_HEX CORS_ORIGINS
AUTH_RATE_LIMIT_PER_MINUTE ENGAZ_BACKUP_DIR ENGAZ_PGBACKREST_ENV ENGAZ_BACKUP_PUSH_URL ENGAZ_API_PORT
ENGAZ_POWERSYNC_PORT ENGAZ_PG_PORT ENGAZ_KUMA_PORT'
```
بـ:
```bash
KEYS='PG_USER PG_PASSWORD PG_DB PG_STORAGE_USER PG_STORAGE_PASSWORD PG_STORAGE_DB ENGAZ_API_DB_PASSWORD
ENGAZ_POWERSYNC_DB_PASSWORD PS_JWT_SECRET_B64URL SYNC_FILE_KEY_HEX SYNC_FILE_KEY_PREVIOUS_HEX PASSWORD_PEPPER_HEX
CORS_ORIGINS AUTH_RATE_LIMIT_PER_MINUTE ENGAZ_BACKUP_DIR ENGAZ_PGBACKREST_ENV ENGAZ_BACKUP_PUSH_URL ENGAZ_API_PORT
ENGAZ_POWERSYNC_PORT ENGAZ_PG_PORT ENGAZ_KUMA_PORT'
```
وبدّل:
```bash
    SYNC_FILE_KEY_HEX) hex 32 ;;
```
بـ:
```bash
    SYNC_FILE_KEY_HEX | PASSWORD_PEPPER_HEX) hex 32 ;;
```
وبدّل:
```bash
mode=${1:-}
[ "$mode" = new ] || [ "$mode" = upgrade ] || usage
```
بـ:
```bash
mode=${1:-}
if [ "$mode" = pepper-id ]; then
  [ $# -eq 2 ] || usage
  [ -f "$2" ] || { echo "no such file: $2" >&2; exit 2; }
  has_pepper "$2" || { echo "$2 has no PASSWORD_PEPPER_HEX of 64 hex characters" >&2; exit 2; }
  echo "pepper $(pepper_id "$(value_of PASSWORD_PEPPER_HEX "$2")")"
  exit 0
fi
[ "$mode" = new ] || [ "$mode" = upgrade ] || usage
```
وبدّل:
```bash
backup_dir='' cors='' rate='' rotate_master=0 rotate_jwt=0
```
بـ:
```bash
backup_dir='' cors='' rate='' rotate_master=0 rotate_jwt=0 new_pepper=0
```
وبدّل:
```bash
    --rotate-jwt) rotate_jwt=1; shift ;;
    *) usage ;;
  esac
done
if [ "$mode" = new ] && [ "$rotate_master$rotate_jwt" != 00 ]; then usage; fi
```
بـ:
```bash
    --rotate-jwt) rotate_jwt=1; shift ;;
    --new-pepper) new_pepper=1; shift ;;
    *) usage ;;
  esac
done
if [ "$mode" = new ] && [ "$rotate_master$rotate_jwt$new_pepper" != 000 ]; then usage; fi
```
وبدّل:
```bash
# Review m12: Compose reads a relative env_file path from infra/server/, not from here, so the path is absolute.
out_abs="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"
```
بـ:
```bash
# Decision D-T3 (review I2): where the password pepper comes from, decided before anything is written. A working pepper
# stays, and --new-pepper refuses it. Without one: a new pepper for a new file, an M0 file (no pgBackRest source above)
# or with --new-pepper. Any other old file lost its pepper: refuse, so its copy goes back (RUNBOOK.md).
pepper_new=0
if [ -z "$old" ]; then
  pepper_new=1
elif has_pepper "$old"; then
  if [ "$new_pepper" = 1 ]; then
    echo "$old still has a PASSWORD_PEPPER_HEX: --new-pepper is only for a file whose pepper is lost everywhere (RUNBOOK.md)" >&2
    exit 2
  fi
elif [ -z "$pgbackrest_src" ] || [ "$new_pepper" = 1 ]; then
  pepper_new=1
else
  echo "$old has no PASSWORD_PEPPER_HEX of 64 hex characters and is not an M0 file: put the pepper back from a copy whose id matches the rows (RUNBOOK.md, the pepper section); --new-pepper only when no copy is left" >&2
  exit 2
fi
# Review m12: Compose reads a relative env_file path from infra/server/, not from here, so the path is absolute.
out_abs="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"
```
وبدّل:
```bash
    ENGAZ_PGBACKREST_ENV) value="$out_abs.pgbackrest" ;;
  esac
```
بـ:
```bash
    ENGAZ_PGBACKREST_ENV) value="$out_abs.pgbackrest" ;;
    PASSWORD_PEPPER_HEX) if [ "$pepper_new" = 1 ]; then value=$(hex 32); fi ;;
  esac
```
وبدّل:
```bash
if [ "$rotate_master" = 1 ]; then
  echo 'SYNC_FILE_KEY_HEX is new and the old one leads SYNC_FILE_KEY_PREVIOUS_HEX: see the ids with master-key.sh ids (RUNBOOK.md)'
fi
```
بـ:
```bash
if [ "$rotate_master" = 1 ]; then
  echo 'SYNC_FILE_KEY_HEX is new and the old one leads SYNC_FILE_KEY_PREVIOUS_HEX: see the ids with master-key.sh ids (RUNBOOK.md)'
fi
if [ "$pepper_new" = 1 ]; then
  echo "PASSWORD_PEPPER_HEX is new, id $(pepper_id "$(value_of PASSWORD_PEPPER_HEX "$out")"): Ahmed copies it now and names his copy by that id (RUNBOOK.md; M1c-2 Task 9 Step 2b)"
fi
```
(الملف التاني `<env>.pgbackrest` مابيتكتبش فيه غير `PGBACKREST_*`، وفلاج مش معروف زي `--rotate-pepper` بيروح لـ `usage` (exit 2) قبل ما حاجة تتكتب. قرار الـ pepper بعد قرار ملف pgBackRest (N2)، فملف بيسمّي ملف pgBackRest مش موجود بيترفض بسبب pgBackRest الأول.)

في `infra/server/.env.example` بدّل:
```
SYNC_FILE_KEY_PREVIOUS_HEX=
# Browser origins of the web app and the desktop app
```
بـ:
```
SYNC_FILE_KEY_PREVIOUS_HEX=
# The password pepper (64 hex, decision D-T3): argon2's secret for every password hash. Only the api service gets it;
# Ahmed's copy is named by its id (make-env.sh pepper-id, RUNBOOK.md). Never rotated without a written plan
PASSWORD_PEPPER_HEX=generate-me
# Browser origins of the web app and the desktop app
```

في `infra/server/docker-compose.yaml` (خدمة `api`) بدّل:
```yaml
      SYNC_FILE_KEY_PREVIOUS_HEX: ${SYNC_FILE_KEY_PREVIOUS_HEX:-}
      CORS_ORIGINS: ${CORS_ORIGINS:?CORS_ORIGINS must be set in the .env}
```
بـ:
```yaml
      SYNC_FILE_KEY_PREVIOUS_HEX: ${SYNC_FILE_KEY_PREVIOUS_HEX:-}
      # D-T3: argon2's secret for every password hash (logins, bootstrap-company.mjs, set-password.mjs); api only.
      PASSWORD_PEPPER_HEX: ${PASSWORD_PEPPER_HEX:?PASSWORD_PEPPER_HEX must be set in the .env}
      CORS_ORIGINS: ${CORS_ORIGINS:?CORS_ORIGINS must be set in the .env}
```
(خدمة `migrate` زي ما هي: ولا `migrate` ولا `powersync` ولا `pg-db` ولا `pg-storage` ولا `backup` ولا `uptime-kuma` بياخدوه، ولا `x-pgbackrest`. الـ CLIs اللي بتعمل hash بتشتغل في `api` بـ `run --rm -T api`، زي `bootstrap-company.mjs` في M1c-2.)

في `infra/server/smoke.sh` بدّل:
```bash
compose --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions 0000000000000000 | grep -F 'ended the sessions of 0 web or desktop device(s)'
```
بـ:
```bash
compose --profile tools run --rm -T migrate node dist/master-keys.mjs end-sessions 0000000000000000 | grep -F 'ended the sessions of 0 web or desktop device(s)'
# Task 19 (D-T3): the bundled set-password CLI, the RUNBOOK's way back after a lost pepper, runs for real here too, in
# the api service as on a server. It reads this run's pepper and finds no such user, so nothing changes and no password
# is made. make-env.sh names this run's pepper by its id, never by its value.
if compose run --rm -T api node dist/set-password.mjs nobody@engaz.test >"$OUT/set-password.log" 2>&1; then
  echo 'FAIL smoke: set-password answered for a user that does not exist'
  exit 1
fi
grep -F 'No user with nobody@engaz.test' "$OUT/set-password.log"
bash infra/server/make-env.sh pepper-id "$ENV_FILE" | grep -E '^pepper [0-9a-f]{16}$'
```
(باقي `smoke.sh` زي ما هو: `make-env.sh new` في الخطوة 1 بيعمل الـ pepper، و`set -a; . "$ENV_FILE"` بيدّيه للـ seed، والـ compose بيدّيه للـ API.)

في `infra/server/RUNBOOK.md` بدّل:
```markdown
- `upgrade` بياخد كل قيمة من الملف القديم ومن `<old>.pgbackrest` زي ما هي: باسوردات الداتابيز (الـ volumes اتعملت بيها)، والمفتاح الرئيسي، وسر الـ JWT، وكلمة سر تشفير الباك أب، وإعدادات repo2، وأي مفتاح تاني. بيزوّد المفاتيح الناقصة بس.
```
بـ:
```markdown
- `upgrade` بياخد كل قيمة من الملف القديم ومن `<old>.pgbackrest` زي ما هي: باسوردات الداتابيز (الـ volumes اتعملت بيها)، والمفتاح الرئيسي، وسر الـ JWT، والـ pepper بتاع الباسوردات، وكلمة سر تشفير الباك أب، وإعدادات repo2، وأي مفتاح تاني. بيزوّد المفاتيح الناقصة بس، ما عدا `PASSWORD_PEPPER_HEX`: ملف M1c من غير pepper سليم بيترفض (exit 2) من غير ما يتكتب حاجة، ورجّع نسخته بالـ id (قسم الـ pepper في الآخر).
```
وبدّل:
```markdown
- نسخة من القيم اللي لو ضاعت الداتا مابتتقريش (المفتاح الرئيسي وكلمات سر الباك أب) بتتحفظ برا السيرفر في مدير الباسوردات بتاع أحمد، ولا في الريبو ولا في الشات.
```
بـ:
```markdown
- نسخة من القيم اللي لو ضاعت الداتا مابتتقريش (المفتاح الرئيسي وكلمات سر الباك أب)، ومن الـ pepper بتاع الباسوردات (لو ضاع كل مستخدم بيحتاج باسورد جديد، القسم الأخير)، بتتحفظ برا السيرفر في مدير الباسوردات بتاع أحمد، ولا في الريبو ولا في الشات.
```
وفي آخر `infra/server/RUNBOOK.md` ضيف:
````markdown

## الـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، قرار D-T3)

- الـ API بيخلط كل باسورد بسر هو بس اللي معاه (الـ `secret` بتاع argon2). كل hash اتعمل بالـ pepper (على السيرفر: كل الـ hashes) مابيتكسرش offline لو حد خد نسخة من الداتابيز أو من باك أب، أو عمل `BASE_BACKUP` بباسورد PowerSync (`REPLICATION` بيسمح بيه، وPostgres العادي مالوش طريقة يمنعه). الـ pepper بيحمي الـ hashes بس، مش باقي الداتا: باسورد PowerSync بيفضل حساس زي باسورد صاحب الداتابيز.
- القيمة في `<env-file>` بس، وخدمة واحدة بس بتاخدها: `api` (الدخول، و`bootstrap-company.mjs`، و`set-password.mjs`). ولا `migrate` ولا PowerSync ولا `pg-db` ولا `backup` ولا Uptime Kuma، ومش في `<env-file>.pgbackrest`. ممنوع تتطبع أو تتكتب على سطر أمر أو في الشات.
- اسمها id من 16 حرف hex، زي أسامي المفتاح الرئيسي: الـ id مش سر، والقيمة نفسها عمرها ما بتظهر. كل صف في `user_credentials` عليه id الـ pepper اللي الـ hash بتاعه اتعمل بيه (`pepper_key_id`؛ فاضي = hash من قبل الـ pepper، على dev بس، وبيترقّى في أول دخول صح). id الملف: `bash infra/server/make-env.sh pepper-id <env-file>`.
- أحمد عنده نسخة منها في مدير الباسوردات، والـ id في اسم الـ entry (`ENGAZ staging password pepper <id>`)، بأمر بيشغّله بنفسه من التيرمينال بتاعه وبيوديها للـ clipboard على طول (M1c-2 Task 9 Step 2b)؛ الـ agent عمره ما بيشغّله.
- `make-env.sh upgrade` بيحافظ عليها زي أي قيمة (ومع فلاجات التدوير كمان)، وعمره ما بيعمل واحدة جديدة من نفسه لملف كان فيه pepper: ملف M1c من غير pepper سليم (64 hex) بيترفض (exit 2) من غير ما يتكتب حاجة. pepper جديد بس لملف M0 (مابيسمّيش ملف pgBackRest: أول upgrade، M1c-2 Task 9)، أو بـ `--new-pepper` لما مفيش ولا نسخة (آخر قسم)، و`--new-pepper` بيرفض ملف لسه فيه pepper سليم. كل pepper جديد بيتطبع معاه سطر `PASSWORD_PEPPER_HEX is new, id <id>`. مفيش فلاج تدوير.
- pepper غلط مش باسورد غلط: صف عليه id غير id الـ pepper اللي الـ API ماسكه بيرد `500 server_misconfigured` (التطبيق بيقول إن السيرفر رفض الدخول)، من غير ما يعدّ محاولة فاشلة ولا يقفل حساب ولا يكتب `auth.locked`، وlog الـ API فيه سطر `password_pepper_mismatch` بالـ id التنين (`rowPepperKeyId` و`apiPepperKeyId`) من غير أي قيمة.
- **ممنوع تغيير الـ pepper من غير خطة مكتوبة أحمد يوافق عليها.** كل صف بيتحقق بالـ pepper اللي الـ id بتاعه عليه بس، فقيمة تانية في الملف بتوقّف الدخول بالباسورد لكل المستخدمين دول. الخطة لازم تقول: إزاي الـ API بيمسك القديم والجديد مع بعض ويختار بالـ id (زي `SYNC_FILE_KEY_PREVIOUS_HEX`)، وإن كل صف بيتنقل للجديد في أول دخول صح (زي ترقية الصفوف الفاضية)، وإمتى القديم يتشال.

### فحص الـ ids (قراية بس)

```bash
bash infra/server/make-env.sh pepper-id <env-file>
PG=$(docker ps -q --filter label=com.docker.compose.project=<project> --filter label=com.docker.compose.service=pg-db)
docker exec "$PG" sh -c 'psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select pepper_key_id, count(*) from user_credentials group by 1 order by 1"'
```

المتوقع: `pepper <id>`، وسطر واحد `<نفس الـ id>|<عدد>` (وعلى dev ممكن كمان سطر `|<عدد>`: hashes من قبل الـ pepper). الأوامر دي بـ `docker` على طول، مش `docker compose`، لأن الـ compose بيرفض يشتغل خالص لو السطر ناقص من `<env-file>`.

### لو الدخول بيرد `server_misconfigured`، أو الـ API مابيقومش بسبب الـ pepper

العلامات: log الـ API فيه `password_pepper_mismatch`، أو `Missing environment variable PASSWORD_PEPPER_HEX`، أو `PASSWORD_PEPPER_HEX must be 64 hex characters`، أو الـ compose بيرفض بـ `PASSWORD_PEPPER_HEX must be set in the .env`:

```bash
for id in $(docker ps -a -q --filter label=com.docker.compose.project=<project> --filter label=com.docker.compose.service=api); do
  docker logs --tail 500 "$id" 2>&1 | grep -E 'password_pepper_mismatch|PASSWORD_PEPPER_HEX' | tail -n 3
done
```

1. **ممنوع `up` أو `down` أو `rm` أو `restart` لـ `api` لحد ما الخطوة 3 تخلص.** الكونتينر اللي موجود (شغال أو واقف) ممكن يكون فيه آخر نسخة من الـ pepper اللي الـ hashes اتعملت بيه، وإعادة إنشائه بتمسحها. الرجوع: مفيش حاجة اتغيّرت.
2. فحص الـ ids اللي فوق، واكتب الـ id اللي على الصفوف (`<rows-id>`). لو id الملف هو هو: الـ pepper مش ضايع، والكونتينر بس شغال بقيمة تانية، فـ `docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> up -d --wait api` بيكفي (ولو نسخة أحمد مش بنفس الـ id: M1c-2 Task 9 Step 2b تاني). لو مش هو، أو الملف مافيهوش pepper سليم: كمّل. الرجوع: مفيش حاجة اتغيّرت.
3. دوّر على نسخة الـ id بتاعها `<rows-id>`. كل نسخة بتتكتب في ملف مؤقت جنب `<env-file>` (صلاحية 600) من غير ما تتطبع، والأمر بيطبع الـ id بتاعها بس:

```bash
umask 077
# أ. كونتينرات الـ api، شغالة أو واقفة
n=0
for id in $(docker ps -a -q --filter label=com.docker.compose.project=<project> --filter label=com.docker.compose.service=api); do
  n=$((n + 1))
  docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$id" | grep '^PASSWORD_PEPPER_HEX=' > "<env-file>.candidate-api-$n" || true
  echo "candidate-api-$n: $(bash infra/server/make-env.sh pepper-id "<env-file>.candidate-api-$n" 2>&1)"
done
# ب. باك أبات ملف الأسرار اللي أدوات النشر بتاخدها قبل كل تغيير (M1c-2: backup.sh server-env)
n=0
for tgz in <backup-dir>/engaz/*server-env*.tgz; do
  n=$((n + 1))
  tar -xzOf "$tgz" | grep '^PASSWORD_PEPPER_HEX=' > "<env-file>.candidate-backup-$n" || true
  echo "candidate-backup-$n ($tgz): $(bash infra/server/make-env.sh pepper-id "<env-file>.candidate-backup-$n" 2>&1)"
done
```

   ج. نسخة أحمد: الـ entry اللي في اسمه `<rows-id>`. أحمد بيلصقها بنفسه على السيرفر في prompt مابيبيّنش حاجة:

```bash
umask 077
IFS= read -rs pepper   # الصق القيمة من مدير الباسوردات؛ مفيش حاجة بتظهر
printf 'PASSWORD_PEPPER_HEX=%s\n' "$pepper" > <env-file>.candidate-ahmed
unset pepper
bash infra/server/make-env.sh pepper-id <env-file>.candidate-ahmed
```

   النسخة الصح هي اللي سطرها `pepper <rows-id>` (`<match>` تحت: آخر جزء من اسم ملفها، زي `api-1`). أي نسخة طبعت id تاني اتثبت إنها غلط، فبتتمسح: `rm -f <env-file>.candidate-<wrong>`. الرجوع: الملفات المؤقتة بس اللي اتعملت.
4. رجّع النسخة اللي الـ id بتاعها مطابق. الملف الحالي بيتنسخ الأول لاسم بختم الوقت (والأمر بيرفض اسم موجود)، وأي نسخة الـ id بتاعها مش `<rows-id>` بتترفض من غير ما حاجة تتغيّر:

```bash
(
  set -eu
  umask 077
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  test ! -e "<env-file>.before-$stamp"
  cp -p <env-file> "<env-file>.before-$stamp"
  { grep -v '^PASSWORD_PEPPER_HEX=' <env-file> || true; cat <env-file>.candidate-<match>; } > <env-file>.new
  if [ "$(bash infra/server/make-env.sh pepper-id <env-file>.new)" != 'pepper <rows-id>' ]; then
    rm -f <env-file>.new "<env-file>.before-$stamp"
    echo 'not the pepper of the rows: nothing changed'
    exit 1
  fi
  mv <env-file>.new <env-file>
  echo "restored; the file before it is <env-file>.before-$stamp"
) && docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> up -d --wait api
```

   التحقق: `restored`، والـ API `healthy`، وفحص الـ ids بيطلّع `<rows-id>` بس، والدخول بالباسورد بيرجع. بعدها `rm -f <env-file>.candidate-*`. لو فيه صفوف على id تالت (اتعملت والـ API ماسك pepper غلط، زي مستخدم اتعمل وقتها): كل واحد منهم محتاج باسورد جديد (الخطوتين 3 و4 من القسم اللي جاي، بـ id الملف). الرجوع: `mv <env-file>.before-<stamp> <env-file>` ثم `up -d --wait api`: الملف بيرجع زي ما كان بالظبط.

### لو مفيش ولا نسخة الـ id بتاعها `<rows-id>` (ضاع خالص)

كل صف عليه `<rows-id>` مابقاش بيتحقق، فأصحابهم محتاجين باسورد جديد. الأجهزة اللي جلستها شغالة بتكمّل مزامنة (توكنات الـ refresh مالهاش دعوة بالـ pepper)، والشغل المحلي مابيضيعش. ممنوع تمسح أي نسخة الـ id بتاعها مااتقارنش.

1. الـ pepper اللي الملف هيمسكه:
   - لو `<env-file>` فيه pepper سليم (`pepper-id` طبع `pepper <file-id>`): بيفضل زي ما هو، ومفيش pepper جديد: كل باسورد جديد بيتعمل بيه. الرجوع: مفيش حاجة اتغيّرت.
   - لو مافيهوش: pepper جديد بـ `--new-pepper`. الزوج الحالي بيتنقل لاسم بختم الوقت (مابيتعدّلش ومابيتمسحش)، والأمر بيرفض اسم موجود، ولو `make-env.sh` رفض بيرجّع الزوج لمكانه:

```bash
(
  set -eu
  umask 077
  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  test ! -e "<env-file>.before-$stamp"
  test ! -e "<env-file>.before-$stamp.pgbackrest"
  mv <env-file> "<env-file>.before-$stamp"
  mv <env-file>.pgbackrest "<env-file>.before-$stamp.pgbackrest"
  if ! bash infra/server/make-env.sh upgrade "<env-file>.before-$stamp" <env-file> --new-pepper; then
    mv "<env-file>.before-$stamp" <env-file>
    mv "<env-file>.before-$stamp.pgbackrest" <env-file>.pgbackrest
    echo 'nothing changed'
    exit 1
  fi
  echo "the pair before it is <env-file>.before-$stamp and <env-file>.before-$stamp.pgbackrest"
) && docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> up -d --wait api
```

     التحقق: سطر `PASSWORD_PEPPER_HEX is new, id <file-id>` (سجّله)، و`pepper-id` بيطبع نفس الـ id، والـ API `healthy`؛ المفتاح الرئيسي وكلمة سر الباك أب وباقي القيم زي ما هي. الرجوع (قبل أي `set-password`): `mv <env-file> <env-file>.failed-<stamp>` و`mv <env-file>.pgbackrest <env-file>.failed-<stamp>.pgbackrest`، وبعدين `mv <env-file>.before-<stamp> <env-file>` و`mv <env-file>.before-<stamp>.pgbackrest <env-file>.pgbackrest`، و`up -d --wait api`. بعد أي `set-password` الرجوع ده بيوقّف الباسوردات الجديدة (صفوفها على `<file-id>`)، فكل واحد منهم محتاج `set-password` تاني بعده.
2. أحمد بياخد نسخة من pepper الملف، باسم فيه `<file-id>`، لو مفيش عنده entry بالـ id ده (نفس أمر M1c-2 Task 9 Step 2b). الرجوع: مفيش حاجة على السيرفر؛ entry غلط بيتمسح.
3. القايمة: كل مستخدم صفه على id غير `<file-id>`، النشطين الأول، ومرتبين بالشركة وصاحب الشركة أول واحد فيها، وبعدهم المتوقفين:

```bash
PG=$(docker ps -q --filter label=com.docker.compose.project=<project> --filter label=com.docker.compose.service=pg-db)
docker exec -i "$PG" sh -c 'psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -v id=<file-id>' <<'SQL'
select case when u.disabled_at is null then 'active' else 'disabled' end, c.name, u.role, coalesce(u.email, u.phone)
  from users u
  join companies c on c.id = u.company_id
  join user_credentials k on k.user_id = u.id
 where k.pepper_key_id <> :'id'
 order by u.disabled_at is not null, c.name, u.role <> 'owner', 4;
SQL
```

   سطور `disabled` بتتكتب في تقرير الإجراء: كل واحد منهم بياخد باسورد بـ `set-password` لما صاحب الشركة يرجّعه، مش دلوقتي. الرجوع: قراية بس.
4. باسورد جديد لكل سطر `active` (أحمد بيشغّله بنفسه، والباسورد بيظهر مرة واحدة: يدّيه لصاحبه ومايحتفظش بنسخة):

```bash
docker compose -p <project> -f infra/server/docker-compose.yaml --env-file <env-file> run --rm -T api node dist/set-password.mjs <email-or-phone>
```

   `set-password` بيغيّر صف الباسورد بس (بالـ pepper اللي `api` ماسكه، وبيفك القفل لو موجود)، ومابيلمسش الأجهزة ولا الجلسات: كل واحد بيحتاج الباسورد الجديد في أول دخول بالباسورد بعدها (جهاز جديد، أو PIN اتقفل، أو جلسة خلصت، C1: نفس الجهاز بيكمّل وشغله المحلي موجود). ولو فيه شك في تسريب وعايز تنهي الجلسات كمان: صاحب الشركة يوقف المستخدم ويرجّعه. مستخدمين شركة الفحص (`@engaz.test`) باسورداتهم في `e2e/out/staging-owner.local.json` و`e2e/out/staging-users.local.json` على الماك (M1c-2 Tasks 7 و11)، فبيتعملوا من الماك والناتج بيروح للملفين على طول من غير ما يتطبع، وإلا فحص الأدوار الستة يقع:

```bash
set -a; . .superpowers/deploy.env; set +a
(umask 077; bash infra/server/deploy/run.sh "cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh run --rm -T api node dist/set-password.mjs <email>" > e2e/out/set-password.local.json)
node -e '
const fs = require("node:fs");
const next = JSON.parse(fs.readFileSync("e2e/out/set-password.local.json", "utf8"));
for (const file of ["e2e/out/staging-owner.local.json", "e2e/out/staging-users.local.json"]) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const entry of file.endsWith("-owner.local.json") ? [data] : data.users) {
    if (entry.email.toLowerCase() === next.identifier.toLowerCase()) entry.password = next.password;
  }
  fs.writeFileSync(file, `${JSON.stringify(data)}\n`);
}
fs.rmSync("e2e/out/set-password.local.json");
console.log(`stored the new password of ${next.identifier}`);
'
```

   الرجوع: الباسورد القديم مابيرجعش (محدش يعرفه)؛ باسورد ضاع أو اتبعت غلط: `set-password` تاني لنفس المستخدم.
5. التحقق: فحص الـ ids بيطلّع `<file-id>` بس (ومعاه الصفوف الفاضية على dev)، والقايمة مافيهاش غير سطور `disabled`، وكل مستخدم بيدخل بباسورده الجديد.
````

- [ ] **Step 7: dev: المفتاح في `.env.example`، وقيمة في `infra/dev/.env` المحلي، والـ migration والـ seed**

في `infra/dev/.env.example` بدّل:
```
SYNC_FILE_KEY_HEX=generate-me
# API (binds 127.0.0.1; a phone on the LAN needs API_HOST=0.0.0.0)
```
بـ:
```
SYNC_FILE_KEY_HEX=generate-me
# The password pepper (64 hex, decision D-T3): argon2's secret for every password hash; the API and seed:dev read it.
# openssl rand -hex 32 makes one
PASSWORD_PEPPER_HEX=generate-me
# API (binds 127.0.0.1; a phone on the LAN needs API_HOST=0.0.0.0)
```

`infra/dev/.env` المحلي (متجاهل في git) بياخد قيمة لو المفتاح مش فيه بس، ومفيش حاجة بتتطبع (القيمة بتروح من `openssl` للملف على طول، و`printf` جوه الـ shell)؛ بعدها الـ migration والـ seed (كل مستخدمين dev بيرجعوا على الـ pepper، وأي مستخدم تاني على صف من غير id بيترقّى في أول دخول صح):

Run:
```bash
test -f infra/dev/.env || { echo 'infra/dev/.env is missing: copy infra/dev/.env.example and fill it first'; exit 1; }
grep -q '^PASSWORD_PEPPER_HEX=' infra/dev/.env || printf 'PASSWORD_PEPPER_HEX=%s\n' "$(openssl rand -hex 32)" >> infra/dev/.env
grep -cE '^PASSWORD_PEPPER_HEX=[0-9a-f]{64}$' infra/dev/.env
pnpm stack:up
pnpm --filter @engaz/db db:migrate && pnpm --filter @engaz/api seed:dev
git status --short infra/dev
```
Expected: أول سطرين مابيطبعوش حاجة؛ `1`؛ `migrations applied` (`0014` على `engaz-dev`)؛ `dev company seeded: 7 users, ...`؛ و`git status` مابيطلّعش `infra/dev/.env` (متجاهل) بس بيطلّع ` M infra/dev/.env.example`.

- [ ] **Step 8: شغّل كله**

Run:
```bash
pnpm install
pnpm --filter @engaz/db test && pnpm --filter @engaz/api test && pnpm --filter @engaz/ops test
pnpm test && pnpm typecheck && pnpm lint
bash -n infra/server/make-env.sh && bash -n infra/server/smoke.sh && shellcheck infra/server/make-env.sh infra/server/smoke.sh
CHECK=$(mktemp -d)
bash infra/server/make-env.sh new "$CHECK/server.env" --backup-dir "$CHECK/pgbackrest" >/dev/null
check() { docker compose -p engaz-check -f infra/server/docker-compose.yaml --env-file "$CHECK/server.env" "$@"; }
check --profile tools --profile monitoring config -q && echo compose-ok
# Service names only: the JSON (with the values) goes straight into node, which prints the names that get the pepper.
check --profile tools --profile monitoring config --format json \
  | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const services = JSON.parse(s).services; console.log(Object.keys(services).filter((name) => "PASSWORD_PEPPER_HEX" in (services[name].environment ?? {})).sort().join(" ")); });'
rm -rf "$CHECK"
bash infra/server/smoke.sh local
```
Expected:
- db `25 passed`، api `309 passed` (296 + 4 في `passwords.test.ts` + 8 في `pepper.test.ts` + 1 في `config.test.ts`)، ops `13 passed` (10 + 2 في `make-env.test.ts` + 1 في `compose.test.ts`). turbo: 11 task `successful` (domain 117، i18n 87، ui 15، db 25، sync 12، api 309، data 119، desktop 43، app 122، admin 4، ops 13 = 866). الـ typecheck بيمسك أي `hashPassword(x)` أو `verifyPassword(hash, x)` بالشكل القديم (مفيش غير اللي اتغيّر فوق)، والـ lint نضيف، وshellcheck من غير ملاحظات.
- `compose-ok`، وبعده `api` بس.
- `smoke.sh local`: الـ migrations `0000..0014`، و`PASS no test_decoding for the sync role`، و`36/36 PASS` من converge (الـ seed على الجهاز والـ API في الكونتينر بنفس الـ pepper اللي `make-env.sh new` عمله)، وسطور فحص المفتاح الرئيسي زي Task 15، وسطر `Error: No user with nobody@engaz.test` من `set-password.mjs` الحقيقي في خدمة `api`، وسطر `pepper <16 hex>`، وكل سطور الويب والديسكتوب زي Task 16، و`PASS restore drill repo1` و`PASS restore drill repo2`، و`PASS smoke (local)`. الـ logs اللي في `$OUT` مافيهاش قيمة الـ pepper: مفيش خطوة في الـ smoke بتطبعها، والـ API مابيكتبش الـ config في أي log.
- لو converge وقع في الدخول بـ `server_misconfigured`: الـ seed والـ API مش شايفين نفس `PASSWORD_PEPPER_HEX` (الصفوف عليها id الـ seed)؛ شوف إن `set -a; . "$ENV_FILE"; set +a` لسه قبل الـ seed في `smoke.sh`، وإن الـ compose بيدّي `api` القيمة.

- [ ] **Step 9: فحص الريبو public، وCommit، والـ CI**

Run:
```bash
WORDS=.superpowers/public-scan-words.txt
test -s "$WORDS" || { echo "missing $WORDS: ask the controller for it"; exit 1; }
git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs .github infra e2e | sort -u
git status --short
```
Expected: الأول فاضي، والتاني `0.0.0.0` و`10.0.2.2` و`127.0.0.1` بس، والتالت فيه الملفات اللي في **Files** بس (ومفيش `infra/dev/.env`).

```bash
git add packages/db apps/api tools/ops infra/server infra/dev/.env.example
git commit -m "feat: password pepper (D-T3): argon2 secret only the API holds, named by an id per row, a wrong pepper answers server_misconfigured, old hashes upgrade at login, set-password, make-env never makes a pepper silently"
git push
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
SHA=$(git rev-parse HEAD)
run_id=""
for try in $(seq 1 30); do
  run_id=$(gh run list --repo "$REPO" --workflow ci.yml --branch m1c1-repo-ci-hardening --event push --limit 5 --json databaseId,headSha --jq ".[] | select(.headSha == \"$SHA\") | .databaseId" | head -n 1)
  [ -n "$run_id" ] && break
  sleep 2
done
gh run watch "$run_id" --repo "$REPO" --exit-status
```
Expected: `gh run watch` بيخلص بـ exit 0، والـ job التنين `success`: `checks` بالـ pepper الثابت بتاع الاختبارات، و`stack` بالـ pepper اللي `make-env.sh new` عمله للتشغيلة (من غير أي secret في الـ CI، قرار C6). القراية دي بس من GitHub، ومفيش إعداد بيتغيّر.

---

## شروط تسليم M1c-1

مشتقة من صف M1c في خريطة الطريق ("الـ CI أخضر ...") ومن مهام M1 رقم 1 و10، ومن كل مؤجل اتعلّم M1c في مراجعات M1a وM1b، ومن مراجعة الخطة دي (`.superpowers/sdd/m1c1-plan-review.md`، وقرارات D1 وD2 وD3). الجزء اللي على السيرفر والحسابات (staging بباك أب وعليه M1a وM1b، وملف التسطيب، وEAS) شروطه في M1c-2.

1. **الاختبارات:** `pnpm test` أخضر، 11 task و866 اختبار: domain 117، i18n 87، ui 15، db 25، sync 12، api 309، data 119، desktop 43، app 122، admin 4، ops 13. و`pnpm lint` من غير ولا تحذير، و`pnpm typecheck` نضيف.
2. **الأدوات (مهمة 1، تقرير M0):** `nodeLinker: isolated` صريح ومفيش `.npmrc`، و`engines`، ومفيش تبعيات native من القالب مش مستخدمة، و`noUncheckedIndexedAccess` في التطبيق، وESLint للريبو كله.
3. **Postgres:** `engaz_app` مثبّت (NOLOGIN NOBYPASSRLS ومابيملكش حاجة)، و`engaz_api` مابيملكش ولا جدول وتحت RLS دايماً، و`engaz_powersync` (REPLICATION BYPASSRLS، وSELECT على جداول الـ publication بس: مفيش أي صلاحية على `user_credentials` ولا `refresh_sessions`)، واختبارات T4 كلها (`roles.test.ts`، و`migrations.test.ts`)، و`withAppRole` بينضّف الشركة. و`REPLICATION` بتاع `engaz_powersync` بيسمح بـ `BASE_BACKUP`، فباسورده حساس زي باسورد صاحب الداتابيز، وكل hash باسورد اتعمل بالـ pepper (على السيرفر: كلهم) محمي في أي نسخة (D-T3، Task 19).
4. **الـ API:** CORS بقايمة، وأكواد خطأ عامة، و`__proto__` بيتشال (C9)، وlogs من غير parameters ولا قيم صفوف، و`/api/ready`، وتنضيف جلسات الـ refresh كل ساعة من غير صفوف جهاز ملغي ولا آخر توكن مع أي جهاز (موبايل مسروق راجع بعد شهور لسه بيتمسح)، وقايمة المفاتيح القديمة للاستيراد والـ escrow (R-M6، D1) والـ refresh بيدي مفتاح الملف الحالي وكل جهاز متسجّل عليه مفاتيحه وشيل مفتاح قديم خطوة متفحوصة، وملف جهاز السيرفر مابقاش يعرفه بيتحجز `device_unknown`، وأداة أول شركة وأداة بيانات الديمو، وكل hash باسورد بالـ pepper (`pepper_key_id` لكل صف هو id الـ pepper، وpepper غلط بيرد `500 server_misconfigured` من غير محاولة فاشلة ولا قفل، والـ trigger بيرفض hash من غير id، والـ hashes القديمة بتترقّى في أول دخول صح ومن غير ما تكتب فوق باسورد اتغيّر، و`set-password` في خدمة `api` للرجوع لو ضاع، D-T3).
5. **التطبيق:** raw key للداتابيز الجديدة والقديمة بتفتح زي ما هي (C3)، و`allowBackup: false` وقواعد الباك أب بتاعة `expo-secure-store` زي ما هي (C14)، وkeychain للجهاز ده بس (C13)، والملف القديم بيتمسح (R-M10)، و`t()` مابيقعش، وألوان الحالة مقروءة، وشريط الحجب حسب نوعه (والمستخدم المتوقف معاه الدخول بالباسورد، D3)، ومفيش تنبيه 7 أيام مع الحجب، وقرارات المسح في ملف مختبَر (I2، وT11-m6)، وسبب فشل ملف المزامنة بيتسجل، وقاعدة الفترة المقفولة في مكان واحد.
6. **الديسكتوب:** TypeScript، وCSP وتنقل ونوافذ وصلاحيات متقفلة، وrealpath وCache-Control، والـ seams مقفولة في التطبيق المتسطب، والمفتاح في `safeStorage` ومعاه نسخة escrow: لو الـ keychain وقع الدخول بالباسورد بيرجّع نفس الداتابيز (D2)، والـ vault بيتختار تاني بعد كل مسح (m10)، ونسخة التصدير ملف حقيقي.
7. **stack السيرفر:** `bash infra/server/smoke.sh local` بيطلّع `36/36 PASS` من converge قصاد الكونتينرات بالأدوار الجديدة، وباك أب على repo1 وrepo2 (MinIO محلي)، و`PASS restore drill repo1` و`PASS restore drill repo2`، و`PASS smoke (local)`، ومابيسيبش حاجة شغالة، وبيتشغّل تاني. `make-env.sh upgrade` مابيضيّعش قيمة (I3)، ومابيعملش `PASSWORD_PEPPER_HEX` جديد من غير قصد (ملف M0 أو `--new-pepper` بس، وملف M1c من غيره بيترفض)، ومن غير فلاج تدوير، و`make-env.sh pepper-id` بيطبع الـ id بس، والـ compose بيديه لـ `api` بس، و`master-key.sh` و`RUNBOOK.md` (ومعاه قسم الـ pepper: فحص الـ ids، والنسخ اللي لسه موجودة بتتقارن بالـ id قبل أي pepper جديد، ورجوع لكل خطوة) موجودين.
8. **فحوصات التسليم في الريبو:** الويب (الأدوار الستة بالعربي والإنجليزي ومعاهم عرض موبايل، وC1 باسمه، والخروج بشغل معلّق والملف بيرحّل السند بنفس الجهاز، والضغطة المزدوجة بترحّل سند واحد)، والديسكتوب المستخبي (الأدوار الستة، والمفتاح في مخزن الديسكتوب، ونسخة escrow من غير نسخة PIN، ومفيش CSP error، والنسخة في `Documents/ENGAZ/backups`، والـ keychain اللي وقع بيرجع بالباسورد)، وAndroid على `emulator-5556` (الأدوار الستة، والاستيراد وبوابته، وC1، والداتابيز القديمة بتفتح، ومفيش backup، والملف القديم بيتمسح) مع cold start للـ dev client. من غير أي نافذة، ومن غير موبايل أحمد، ومن غير لمس `emulator-5554`، ومن غير باسورد على سطر أمر.
9. **الـ CI:** run أخضر على GitHub للـ job التنين بعد متغير `ENGAZ_LINUX_RUNNER` (Task 18 Step 4)، والـ artifact بتاع الفشل مافيهوش ملفات `server.env*`.
10. **الريبو public:** فحص الكلمات وفحص الـ IPs نضاف في كل commit، ومفيش قيمة سيرفر ولا سر.

## المؤجلات لـ M1c: اتعمل فيها إيه

| البند | المصدر | اتقفل في |
|---|---|---|
| تثبيت `engaz_app` NOLOGIN NOBYPASSRLS واختبار إنه مابيملكش حاجة | M1a final review T4 | Task 3 |
| اختبارات T4: تسريب الإعداد في الـ pool، وUPDATE/DELETE لشركة تانية، وDELETE/TRUNCATE على `audit_log`، و`engaz_refresh_lookup`، وقيدين A10 | M1a T4، جدول مؤجلات M1b | Task 3 |
| دور الدخول بتاع الـ API مايملكش جداول، ودور PowerSync بـ BYPASSRLS وقراية الجداول المنشورة بس (I4)، و`GRANT engaz_app` | M1a T4، plan review M12، تعليق `0003_rls.sql`، مراجعة الخطة I4 | Task 3 (`server-roles.sql`)، Task 14 (الـ compose)، M1c-2 (النشر) |
| `users.approval_limit >= 0`، و`withAppRole` بينضّف الشركة | M1a T4 | Task 3 |
| المفتاح الرئيسي هو مفتاح الـ escrow كمان: خطة إعادة التغليف، وإمتى المفتاح القديم يتشال | M1a re-review R-M6، A16، مراجعة الخطة I2 (قرار D1) | Task 6 (الكود: القايمة، والـ refresh، وتسجيل مفاتيح كل جهاز، وفحص الأجهزة، و`end-sessions` لأجهزة الويب والديسكتوب)، Task 14 (`make-env.sh --rotate-master-key`، و`master-key.sh ids|end-sessions|drop`، و`RUNBOOK.md` خطوة 3a)، M1c-2 Task 9 (تغيير staging، C17: `--rotate-master-key --rotate-jwt` ثم `master-key.sh drop`) |
| استيراد ملف من جهاز السيرفر مابقاش يعرفه (سيرفر رجع من نسخة قديمة) | خطة M1a (برا M1a)، plan-fixes C1 | Task 7 |
| تنضيف `refresh_sessions` (M13) والجهاز اللي خرج offline (M10)، من غير ما رسالة المسح لجهاز مسروق تضيع | M1a plan review M13، final review M10، مراجعة الخطة C1 | Task 5 (والجهاز مابيتلغاش أوتوماتيك، قرار C12) |
| `admin-users.ts:156` (صقل التعليق عن الـ refresh بعد إيقاف المستخدم) | re-review M1b (`progress.md:370`) | Task 5 |
| `onProtoPoisoning` | M1a T12 | Task 4 (قرار C9) |
| `cors origin:true`، وأكواد Fastify الداخلية، وأسرار في الـ logs | تقرير M0، M1a final review | Task 4 |
| `isSilent()` واحد (T5-m1)، واختبار حالة جهاز من شركة تانية (T4-m2)، وصحة الأجهزة من غير شركة تانية وبالترتيب والجهاز اللي ماظهرش متأخر (T5-m3) | triage مراجعة M1b | Task 4 |
| `nodeLinker`، وتبعيات القالب، وeslint، و`noUncheckedIndexedAccess`، و`engines` | تقرير M0 (مهمة 1، رقم 2 و6) | Tasks 1 و2 |
| raw key ولا passphrase، و`android.allowBackup`، وkeychain الـ iOS، والملف القديم بعد المسح | تقرير M0 (مهمة 1، رقم 4)، M1a T20، R-M10 | Task 11 (C3، C14، C13) |
| `t()` بيقع لمفتاح مش موجود (m3)، والتباين (m4، T8-m4)، وT14-m2 | مراجعة M1b النهائية | Task 9 |
| كارت الـ 7 أيام مع شريط الحجب، والجهاز اللي اتلغى من غير مسح (طريق مسدود)، ونص تصدير تسطيبة جديدة بالإنجليزي، ولغة نص الحجب بعد تغيير اللغة | re-review M1b | Task 9 (النص بقى بيتحسب من النوع وقت العرض؛ الزرار متشال للجهاز الملغي بس، والمستخدم المتوقف معاه، قرار D3) |
| T13-m1 (سبب فشل ملف المزامنة بيضيع)، وT15-m5 (قاعدة الفترة المقفولة في مكانين) | triage مراجعة M1b | Task 9 (`asSyncFileError`، و`isPeriodClosed`) |
| اختبارات في الريبو لقرارات المسح والخروج والدخول (I2)، وإصلاحات الـ provider من غير اختبار، وT11-m6 | مراجعة M1b النهائية I2، triage | Task 10 (وحدة: `decideClearance` و`clearLocalData`، ومعاهم T11-m6 بـ `hasSession`)، Task 16 (E2E: الخروج بشغل معلّق، وC1) |
| T12-m6 (الضغطة المزدوجة) وT15-m4 (اختبارات مسار الشاشة) | triage مراجعة M1b | Task 16: `sign-out-export-wipe.mjs` بيعمل double click على "ترحيل سند صرف" وبيتأكد من السيرفر إن اتعمل سند واحد؛ والترحيل من شاشة السندات (المبلغ، والترحيل، ورسالة "اترحّل") بيتعمل في E2E الويب (C1 والخروج) وAndroid (`c1-post.yaml`). فروع الفترة المقفولة والمسودة المحفوظة بتفضل على مستوى الوحدة (`post.test.ts`) |
| C1 باسمه، على الويب وعلى Android | M1b carry-forward، re-review | Tasks 16 و17 |
| سكريبتات تسليم M1b في مكان ينفع للـ CI ومن غير قيم سيرفر | M1b carry-forward | Tasks 16 و17 |
| Electron بـ TypeScript، وwill-navigate، وsetWindowOpenHandler، والصلاحيات، وCSP، وrealpath، وCache-Control، وفرع الـ 500، والبورت الغلط، والمسارات اللي فيها نقطة، ورسايل الـ dialog من القاموس، وT20-m1/m2/m3 | تقرير M0 (مهمة 1 رقم 5، ومشاكل Electron)، triage M1b | Task 12 |
| `safeStorage` (يقفل كمان تجريب الـ PIN من نسخة profile، A16)، ونسخة escrow لو الـ keychain وقع (D2)، ونسخة التصدير على الديسكتوب (m8) | المخطط 5.12، A16، مراجعة M1b m8، مراجعة الخطة I5 وm10 | Task 13، وTask 16 (E2E) |
| تقوية الـ staging: `mem_limit` و`cpus`، وhealthchecks، والصور بالـ digest، وصورة multi-stage، و`.dockerignore` للأسرار، وaudience مختلف للسيرفر | تقرير M0 (مهمة 10 رقم 1)، خطة M1a | Task 14 (الملفات)؛ الرؤوس وnginx في M1c-2 |
| pgBackRest وUptime Kuma | خريطة الطريق M1 مهمة 10، المخطط 11 | Task 14 (Uptime Kuma والـ compose)، Task 15 (pgBackRest، والاسترجاع من repo1 وrepo2، والتجربة)، M1c-2 (التشغيل) |
| CI: test وtypecheck وconverge على Docker وSIGKILL، وتذبذب الـ Testcontainers | تقرير M0 (مهمة 10 رقم 3 و4)، triage T4 flake | Tasks 15 و18 |
| باسورد PowerSync (`REPLICATION`) بيفتح `BASE_BACKUP`: نسخة كاملة ومعاها hashes الباسوردات | مراجعة M1c-1 Task 3 (قرار D-T3)، ومراجعة Task 19 (`.superpowers/sdd/m1c1-plan-pepper-review.md`: I1 لـ I3 وm1 لـ m8) | Task 19 (pepper باسمه id لكل صف، وpepper غلط بيرد `server_misconfigured` من غير قفل، ومفيش pepper جديد من غير قصد، وترقية الـ hashes القديمة، و`set-password`، والسر للـ `api` بس، وقسم في `RUNBOOK.md` بيدوّر على كل نسخة بالـ id قبل أي pepper جديد)، وTask 15 (التعليقات بتقول إن شيل `test_decoding` بيقفل طريق واحد بس)، وM1c-2 Task 9 (نسخة أحمد باسم فيه الـ id) |

**اللي اتساب بقصد، وسببه:**

| البند | رايح لـ | السبب |
|---|---|---|
| T4-m5: صفوف `refresh_sessions` من قبل M1b من غير سبب إلغاء | اتقبل | مفيش داتابيز فيها الصفوف دي هتتنشر: staging بيروح من M0 لـ M1c على طول و`0004` بتمسح أجهزة M0، والصفوف دي في dev بس |
| T11-m7 (فحص تاني قبل `start()` في `afterOpen`) من غير اختبار آلي | M2 (مع تقسيم `AppProvider`) | الكود سطر واحد ومتراجع، بس هو سباق بين render ومسح جوه الـ provider: مفيش ملف صافي يتختبر من غير ما الـ provider يتقسم، وE2E مابيوصلش للتوقيت ده. M2 بيقسم الـ provider (handler التصدير في hook واحد) ويتختبر معاه |
| ضجيج PowerSync في `streams.test.ts` | M2 | شكلي ومابيوقعش الـ CI؛ الإصلاح الصح (logger الـ client أو انتظار تحميل الـ sync config) محتاج تشغيلة تحدد مستوى الرسالة، ويتعمل مع اختبارات المزامنة اللي بتكبر في M2 |
| T13-m5: نص عام لأي خطأ مش متوقع | M2 | التطبيق بيرمي `Error` بنص مترجم من القاموس بقصد (`state.dbNotOpen` وغيره)، فنص عام كان هيخبيه؛ الحالة الإنجليزي الوحيدة المعروفة (`NoLocalDeviceError`) اتقفلت في Task 9، وأنواع أخطاء للتطبيق مع شاشات M2 |
| T19-m1 (تركيز قارئ الشاشة على الكارت)، وT17-m4 (اسم فلتر المشروع بالإنجليزي، WCAG 2.5.3)، وT20-m4 (اتجاه كل دور على Android) | M7 (جولة إتاحة على أجهزة حقيقية) | محتاجين قارئ شاشة على جهاز حقيقي (TalkBack وVoiceOver)؛ Maestro مالوش فحص اتجاه، والويب والديسكتوب بيفحصوا `dir` لكل دور |
| T10-m1 وT10-m2 (مسارات نادرة في تغيير الاتجاه والـ fallback) | M2 | مفيش حالة اتشافت على جهاز؛ بيتعملوا مع أي تعديل في `_layout.tsx` |
| اختبارات بس من غير تغيير سلوك: T1-m1، T1-m3، T2-m3، T3-m2، T4-m7، T4-m8، T5-m2، T6-m1، T7-m2، T13-m4، T15-m6/m7، T16-m4، T16-m7، T18-m1، T18-m3 | M2 | M2 بيعيد كتابة نفس الملفات (درج السندات، والرئيسية بأرقام حقيقية، وتقسيم ملف المزامنة، وأوامر Ctrl+K، والدخول قبل المسح M4)، والاختبارات دي بتتكتب معاها. مجهود M1c في الاختبارات راح لقاعدة الشغل المحلي (I2) والـ CI |
| T14-m1 (نص خاص لفشل تسجيل الخروج) | M2 | صياغة بس |
| تتبع الأخطاء بأداة self-hosted (المخطط 11) | M2 | قرار C15 |
| EAS Update (المخطط 5.13) | M2 | محتاج سياسة channels وruntime version وقرار توقيع التحديثات؛ تجربة الديمو بتاخد التحديث بـ build جديد (TestFlight وAPK) |
| باك أب المرفقات وMinIO على السيرفر | M2 | المرفقات أول مرة في M2 (MinIO في M1c-1 للـ smoke بس، كـ repo2 محلي) |
| T12: subtransactions فوق 64 savepoint | M2 | كان متصنّف M2 في مراجعة M1a النهائية (مع حد عدد العمليات في الرفع) |
| تدوير الـ pepper | بخطة مكتوبة لما يتطلب (قرار D-T3) | `pepper_key_id` لكل صف (id مشتق من الـ pepper) بيخلّيه ممكن من غير ترقيم: `PASSWORD_PEPPER_PREVIOUS_HEX` بيختار بالـ id زي `SYNC_FILE_KEY_PREVIOUS_HEX`، والقديم والجديد مع بعض لحد ما كل صف يتنقل في الدخول؛ بس مفيش فلاج ولا خطوة دلوقتي: تدوير غلط بيوقّف الدخول بالباسورد لكل المستخدمين (ولو حصل، بيبان كـ `server_misconfigured` بالـ id التنين) |

## Self-Review

**1. تغطية النطاق:**

| المطلوب | Task |
|---|---|
| خريطة الطريق M1 مهمة 1 (الباقي): PowerSync بالـ digest، وطريقة Electron، والتشفير على كل منصة، وتنضيف كود التجربة | 1، 2، 11، 12، 13، 14 |
| خريطة الطريق M1 مهمة 10 (الجزء اللي في الريبو): CI، وstack السيرفر بـ pgBackRest وUptime Kuma | 14، 15، 16، 18 |
| شرط M1c "الـ CI أخضر" | 18 |
| المخطط 8.4: مستخدم داتابيز بأقل صلاحيات، وrate limiting، وباك أب مشفّر | 3، 14، 15، M1c-2 (real IP) |
| المخطط 5.12: المفتاح في keychain الجهاز (safeStorage وSecureStore) | 11، 13 |
| المخطط 10: CI فيه lint وtypecheck وtests، وE2E لـ الويب وElectron وAndroid | 2، 16، 17، 18 |
| المخطط 11: الباك أب اليومي + WAL وتجربة الاسترجاع (repo1 وrepo2)، والمراقبة | 14، 15 (التشغيل الفعلي في M1c-2) |
| كل مؤجل M1c الإلزامي في الطلب | جدول المؤجلات فوق |
| مراجعة الخطة: C1 وI1 لـ I5 وm1 لـ m17، وقرارات D1 وD2 وD3، وI9 من مراجعة M1c-2 | C1: 5؛ I1: 17؛ I2/D1: 6 و14؛ I3: 14؛ I4: 3؛ I5/D2: 13 و16؛ m16/D3: 9؛ I9: 15 |
| المراجعة التانية: N1 (قرار D-R1) لـ N8 | N1: 6 و14 (`end-sessions`، خطوة 3a)؛ N2: 14؛ N3: 6 و14 و15؛ N4: 6 و14؛ N5: 5؛ N6: 14؛ N7: 6؛ N8: 14 و15 و17 |
| قرار D-T3 (مراجعة Task 3: `BASE_BACKUP` بباسورد PowerSync) | 19 (والتعليقات الصادقة في Task 15)، M1c-2 Task 9 |
| مراجعة Task 19 (`.superpowers/sdd/m1c1-plan-pepper-review.md`): I1 لـ I3 وm1 لـ m8 | I1 (id لكل pepper، و`server_misconfigured` من غير قفل): 19 وM1c-2 Task 9 Step 2 و2b؛ I2 (مفيش pepper جديد من غير قصد): 19 (`make-env.sh`)؛ I3 وm5 (النسخ اللي لسه موجودة الأول، ورجوع لكل خطوة، والقايمة بالدور والشركة): 19 (`RUNBOOK.md`)؛ m1 وm7 (`api` بس، ومفيش `env_file` غير pgBackRest): 19؛ m2 وm3 وm4 وm8: 19؛ m6 (كل hash اتعمل بالـ pepper): 19 و15 والقيود |
| Task 6 fix round 1 (`daf63ea`، "D1 as built"): الـ ids بتتسجل لما الجهاز يثبت إنه خزّن المفاتيح | 6 (النص والـ Interfaces والكود)، 14 (`RUNBOOK.md` خطوات 3 و3a)، والأعداد |
| قرار M1c (iPhone بحساب أحمد) | M1c-2 |

**2. فحص الـ placeholders:** مفيش "TBD" ولا "similar to Task N". كل خطوة كود فيها الكود كامل أو النص القديم والجديد بالحرف. القيم اللي من بره الريبو: `.superpowers/public-scan-words.txt` (محلية)، و`DEV_SEED_PASSWORD` و`PG_USER`/`PG_DB` (من `infra/dev/.env` أو من `.env` بتاع التشغيلة)، واسم الـ runner (أحمد بيكتبه في متغير الريبو بس، Task 18 Step 4)، و`ENGAZ_EMULATOR_PORT` (الافتراضي 5556)، وdigest صورة MinIO (بيتقرا بأمر في Task 15 Step 3 لأن الخطة اتكتبت من غير نت، وبيتكتب مكان `__MINIO_IMAGE__`)، وقيمة `PASSWORD_PEPPER_HEX` (بيعملها `make-env.sh` على السيرفر وفي كل smoke، وسطر Task 19 Step 7 في `infra/dev/.env` المحلي، و`TEST_PEPPER_HEX` ثابت في الاختبارات؛ عمرها ما بتتطبع، والـ id بس اللي بيظهر)، وplaceholders الـ `RUNBOOK.md` (`<env-file>` و`<project>` و`<backup-dir>` و`<rows-id>` و`<file-id>` و`<match>`) اللي المشغّل بيكتبها وقت الإجراء. مفيش أي قيمة سيرفر في M1c-1.

**3. اتساق الأنواع والأسماء:** `server-roles.sql` (Task 3) هو اللي `smoke.sh` بيشغّله على `/engaz/server-roles.sql` (Tasks 14 و15)، والدورين `engaz_api` و`engaz_powersync` هما اللي في `DATABASE_URL` و`PS_DATA_SOURCE_URI` في الـ compose، والباسوردين `ENGAZ_API_DB_PASSWORD`/`ENGAZ_POWERSYNC_DB_PASSWORD` هما اللي `make-env.sh` بيكتبهم. `errorForLog` (Task 4) بيستخدمه `maintenance.ts` (Task 5). `ApiConfig.corsOrigins` (Task 4) و`previousSyncFileKeysHex` (Task 6) في `testConfig` وفي الـ compose (`CORS_ORIGINS`، `SYNC_FILE_KEY_PREVIOUS_HEX` قايمة مفصولة بفاصلة). `masterKeyId` (Task 6) و`key_id` في `master-key.sh` (Task 14) نفس الصيغة ونفس القيمة في اختبارين (`19179fcec722c4db`)، و`devicesNeedingKey`/`endSessionsOnKey` و`dist/master-keys.mjs devices-on|end-sessions` (Task 6، والـ bundle في Task 14) هم اللي `master-key.sh drop` و`master-key.sh end-sessions` بيشغّلوهم في خدمة `migrate`، والسطر `no device needs master key <id>` اللي الـ CLI بيطبعه هو اللي `drop` بيطلبه بالحرف (والـ smoke في Task 15 بيجرّب الاتنين على الـ bundle الحقيقي). `shouldWriteEscrowAfterLogin` (Task 6) هو اللي `AppProvider` بيسأله بعد الدخول بالباسورد. `touchDevice(tx, deviceId, keys?)` بيكتب `devices.file_key_id`/`escrow_key_id` (migration `0012`) من `refresh_sessions.file_key_id`/`escrow_key_id` (migration `0013`) بتاعة الجلسة اللي الجهاز قدّم توكنها، و`startSession` بيكتبهم على الجلسة الجديدة بس، و`registerDevice(tx, { ..., keyId })` بيبدأ الجهاز الجديد على مفتاح دخوله (Task 6 fix round 1). `EscrowKeys` على السيرفر (`dbKeyEscrowHex`/`dbKeyEscrowPreviousHex: string[]`) هو شكل `LoginResponse` في `@engaz/data`، و`escrowKeysFrom` في التطبيق بيقرا نفس الأسامي، و`RefreshResponse.syncFileKeyHex` هو اللي `applyRefresh` بيحفظه. `KeyVault` بقى فيه `rewrapEscrow` (Task 6) و`databaseKey` (Task 11) و`resealKey` (Task 13)، والـ 3 vaults (`key.native.ts`، `browserVault`، `createDesktopVault`) بيطبّقوهم، و`keyVault` في `key.web.ts` بيوصّل لواحد منهم. `startupKey` (Task 13) هو اللي `boot` بيستخدمه، و`openKey` (Task 6) هو اللي قاعدة نسخة الـ escrow بعد الدخول بتستخدمه. `HoldAllReason` فيه `device_unknown` (Task 7) زي `QUARANTINE_REASONS`. `SyncBlockKind` و`canPasswordLogin` (Task 9) هما اللي `SyncBlockBanner` و`ApprovalLimitsScreen` بيستخدموهم، و`AppState.syncBlockKind` بيتحط من `syncBlockKindOf`. `asSyncFileError` (Task 9) بيستخدمه `copy.native.ts` و`pick.*.ts` و`backups.native.ts` و`copy.web.ts` (Task 13)، و`isPeriodClosed` (Task 9) بيستخدمه `finalizeVoucher` وشاشة السندات. `clearLocalData`/`decideClearance` (Task 10) هما اللي `runWipe`/`clearForWipe` بيستخدموهم، و`WipeSteps.hasSession` بييجي من `getSession`. `desktopOptions().testKeyStore`/`documents`/`connectOrigins` (Task 12) هما اللي `main.ts` (Task 13) و`e2e/desktop/*.mjs` (Task 16) بيستخدموهم، و`CHANNELS` (Task 13) بين `preload.ts` و`ipc.ts`، و`DesktopBridge` في التطبيق نفس شكل اللي الـ preload بيحطه (`version`، `keyStoreAvailable`، `hasStoredKey`، `loadKey`، `saveKey`، `clearKey`، `saveBackup`). `engaz.desktop.key.escrow` هو اسم نسخة escrow الديسكتوب في `key.desktop.ts` وفي `e2e/desktop/*.mjs`، و`state.keychainLost` في القاموسين وفي `keychain-lost.mjs`. أسامي ملفات الاستيراد `import-ok.ezsync`/`import-bad.ezsync` (Task 16) هي اللي `run.sh` بيستناها (Task 17). testIDs `voucher-amount` و`voucher-post` (Task 17) هما اللي `c1-post.yaml` بيدوس عليهم. `cold-start.yaml` بياخد `SCREEN` من `runFlow env`، و`MAESTRO_PASSWORD` اللي `run.sh` بيصدّره هو اللي `signin.yaml` و`c1-resume.yaml` بيقروه. السطر `node e2e/web/sign-out-export-wipe.mjs` في `smoke.sh` زي ما هو (M1c-2 بيضيف بعده). `PASSWORD_PEPPER_HEX` (Task 19) نفس الاسم في `make-env.sh` (`KEYS` و`fresh` و`has_pepper`)، و`infra/server/.env.example` و`infra/dev/.env.example`، والـ compose (`api` بس، و`compose.test.ts` بيفحصه بالاسم ومعاه إن الـ `env_file` الوحيد هو ملف pgBackRest)، و`passwordPepperFromEnv` في `config.ts` (اللي `loadConfig` و`seed-dev.ts` و`bootstrap-company.ts` و`set-password.ts` بيستخدموها)، وM1c-2 Task 9 Step 2 و2b. `pepper_key_id` (migration `0014`، ومعاه الـ trigger `user_credentials_pepper_named` اللي بيرفض بـ `23502`) هو `userCredentials.pepperKeyId`، و`pepperKeyId` في `passwords.ts` و`pepper_id` في `make-env.sh` نفس الصيغة (`engaz-password-pepper-id-v1:`) ونفس القيمة في اختبارين (`d62f96d961f588c1`)، و`make-env.sh pepper-id` هو اللي `smoke.sh` و`RUNBOOK.md` وM1c-2 Task 9 Step 2 و2b بيقارنوا بيه، والسطر `PASSWORD_PEPPER_HEX is new, id <id>` هو اللي `make-env.test.ts` والـ RUNBOOK بيدوّروا عليه. `PasswordHashRow` اللي `hashPassword` بيرجّعه هو اللي كل كتابة بتعمله spread، و`PepperMismatchError` هو اللي `verifyPassword` بيرميه، و`login` بيمنعه قبل argon2 بالـ outcome `pepper_mismatch` اللي `routes/auth.ts` بيحوّله لـ `500 server_misconfigured` وسطر log `password_pepper_mismatch`. `dist/set-password.mjs` (الـ bundle في `bundle.mjs`) هو اللي `RUNBOOK.md` و`smoke.sh` بيشغّلوه في خدمة `api` (زي `bootstrap-company.mjs`)، و`randomPassword` بييجي من `passwords.ts` مش من سكريبت تاني (bundle واحد ليه `import.meta.url` واحد)، و`bootstrap-company.ts` بيستعمله هو كمان.

**4. أعداد الاختبارات:** domain 117 (زي ما هو). i18n 86 → 87 (Task 9). ui 12 → 15 (Task 9). db 11 → 25 (Task 3: 23 في الخطة، و2 من مراجعته: `server-roles.sql` بيقف من غير ما يطبع باسورد، وحد موافقة `0.00` مقبول). sync 12. api 259 → 268 (Task 4) → 274 (Task 5) → 293 (Task 6: 11 في الخطة الأولانية و8 من fix round 1) → 293 (Task 7، اختبار اتبدّل) → 296 (Task 8) → 309 (Task 19: 4 في `passwords.test.ts` و8 في `pepper.test.ts` و1 في `config.test.ts`). data 117 → 118 (Task 6) → 119 (Task 9). desktop 17 → 33 (Task 12) → 43 (Task 13). app 89 → 93 (Task 6) → 99 (Task 9) → 110 (Task 10) → 114 (Task 11) → 122 (Task 13). admin 4 (Task 8). ops 10 (Task 14) → 13 (Task 19: 2 في `make-env.test.ts` و1 في `compose.test.ts`). الإجمالي 866 (850 لحد Task 18).

**5. حجم الخطة:** M1c كله كان أكبر من 22 task، فاتقسم: الخطة دي 19 task كلها في الريبو (ونقطة توقف واحدة: متغير GitHub؛ Task 19 اتضاف بعد مراجعة Task 3، قرار D-T3)؛ stack السيرفر اتقسم على Task 14 (الصور والـ compose و`make-env.sh`) وTask 15 (pgBackRest والاسترجاع و`smoke.sh`) عشان كل task يتراجع لوحده (مراجعة الخطة m15). M1c-2 فيه 17 task: من 1 لـ 7 في الريبو (أدوات النشر، وnginx، وتغليف Electron والتحديث، وEAS، وفحص سيرفر منشور)، ومن 8 لـ 17 كل خطوة فيهم بره الريبو نقطة توقف للمالك (نشر staging هو Task 9).
