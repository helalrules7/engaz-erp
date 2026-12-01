# M1c-2: النشر والتغليف (Deploy and Packaging) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** نسخة ديمو للشركة على السيرفر: الـ staging بيتقوّى وعليه M1a وM1b وM1c (أسرار جديدة ومنها المفتاح الرئيسي، وأدوار Postgres بأقل صلاحية، والـ IP الحقيقي للزائر، وpgBackRest محلي وبرا السيرفر، وUptime Kuma وتنبيهات بالإيميل وتجربة استرجاع كل شهر)، والويب عليه، وملف تسطيب ويندوز بتحديث أوتوماتيك، وAPK من EAS، وiPhone عن طريق TestFlight.

**Architecture:** دي الخطة التانية من M1c، وبتبدأ بعد ما `docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md` (M1c-1) يتدمج في `master`. **Tasks 1 لـ 7 شغل ريبو بس** (أدوات النشر واختباراتها على جزئين، وملفات nginx، وتغليف Electron والتحديث، وEAS، وأداة فحص الأدوار على سيرفر منشور) ومن غير أي وصول للسيرفر ولا لحساب، ما عدا أول تشغيل لـ workflow ملف التسطيب في آخر Task 4 (نقطة توقف). **Tasks 8 لـ 17 كل خطوة فيها بره الريبو نقطة توقف للمالك:** الـ agent بيقف ويسأل أحمد قبل ما ينفّذ، ولكل خطوة باك أب وتحقق ورجوع. كل أمر على السيرفر بيعدّي على سكريبتات `infra/server/deploy/` اللي بتاخد كل قيم السيرفر من البيئة بس (ملف محلي متجاهل في git)، وبترفض أي فولدر مش بتاع الدومين ده قبل ما تغيّر حاجة، وبتاخد باك أب قبل أي تغيير، وبترجّع الباك أب لوحدها لو `nginx -t` أو فحص المواقع التانية أو أي أمر بعد الباك أب فشل. نفس stack M1c-1 (`infra/server/`) بيشتغل على السيرفر كمشروع `engaz-staging` بنفس الـ volumes بتاعة M0.

**Tech Stack:** Docker Compose 2.24+ على السيرفر، nginx بتاع لوحة التحكم ورا Cloudflare، pgBackRest (repo1 محلي، repo2 على Cloudflare R2)، Uptime Kuma 2.5.12 (تنبيهات SMTP من حساب Gmail للتنبيهات بس)، electron-builder 26.18.0 (NSIS) + electron-updater 6.8.11، GitHub Actions (runner ويندوز للتسطيب)، EAS CLI 27.11.0 (Android APK وiOS store)، TestFlight، Playwright 1.65.1، Maestro 2.13، Vitest 5.1.2.

**Spec:** `docs/superpowers/specs/2026-11-29-contracting-erp-design.md` (الأقسام 4 و5.12 و8.4 و10 و11، وسطر التحديثات في 5.13) · **Roadmap:** `docs/superpowers/plans/2026-11-29-roadmap.md` (M1 مهمة 10، وشرط M1c) · **M1c-1:** `docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md` (الـ stack والسكريبتات اللي هنا بتشغّلها) · **M0 staging:** `docs/superpowers/plans/2026-11-29-m0-sync-spike.md` Task 15 · **قرارات المالك:** `.superpowers/sdd/m1c-decisions.md` (محلي؛ ومعاه `m1a-decisions.md` و`m1b-decisions.md`، لسه ملزمين) · **مراجعة الخطة:** `.superpowers/sdd/m1c2-plan-review.md` (محلي)

**الفرع:** `m1c2-deploy-packaging` من `master` بعد دمج M1c-1. commit بعد كل task و`git push` بعد كل task. الـ staging بيتنشر من الفرع ده (Task 9) قبل الدمج، والدمج في الآخر (Task 17).

> **قيم السيرفر:** كلها في `SERVER.md` المحلي (مستثنى من git)، ومابتتكتبش في أي ملف في الريبو ولا في أي رسالة commit. الأماكن دي في الخطة بتتملى منه:
> - `<ssh-user>@<server>`: قيمة `ENGAZ_SERVER`. ومسار مفتاح SSH هو قيمة `ENGAZ_SSH_KEY`، مكتوب كامل (absolute، من غير `~`).
> - `<panel-user>`: مستخدم لوحة التحكم اللي الدومين تحته (صاحب ملفات الويب).
> - `<domain-conf-dir>`: فولدر إعدادات nginx بتاع الدومين ده في لوحة التحكم (اللي فيه `nginx.ssl.conf_engaz` و`nginx.conf_engaz` من M0).
> - `<web-root>`: فولدر ملفات الويب بتاع الدومين (اللي M0 نشر فيه الويب). `SERVER.md` مافيهوش سطر بيه: قيمته في تقرير M0 Task 15 (`.superpowers/sdd/m0-archive/task-15-report.md`، Step 7 "web deploy"، والمسار كامل في `task-15-brief.md`، Step 7)، وTask 8 Step 1 بيضيفه سطر في `SERVER.md`.
> - `<backup-dir>`: فولدر النسخ الاحتياطية اللي M0 استخدمه (`<backup-dir>/engaz/`). لو `SERVER.md` مافيهوش سطر بيه، قيمته في تقرير M0 Task 15 (نفس الملف، Step 2)، وTask 8 Step 1 بيضيفه سطر في `SERVER.md`.
> - `<other-site-N>`: المواقع التانية على نفس السيرفر. ممنوع تتلمس؛ `hosts.sh` بيفحص حالتها كلها قبل وبعد كل تغيير من غير ما يطلّع أساميها من السيرفر.
>
> فولدر الإعدادات وفولدر الويب، زي ما لوحة التحكم بتعملهم، فيهم اسم الدومين (`fin.ahmedhelal.dev`) كجزء من المسار؛ السكريبتات بترفض أي قيمة مافيهاش الجزء ده (`need_site_dir`، Task 1).

## Global Constraints

- كل قيود M1c-1 سارية (`docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md`، Global Constraints): TypeScript strict، القواعد الملزمة (الفلوس، المستند المترحّل، السيرفر مابيرفضش بيانات جهاز، RLS)، **الشغل المحلي مابيضيعش أبداً**، النسخ والـ digests المثبتة، نصوص الواجهة من `t()`، وقرارات مش هنرجعلها. وكمان: `npm view <pkg>@<version> version engines` قبل أي تبعية جديدة، وأي build script لتبعية بياخد سطر صريح في `allowBuilds`.
- **قواعد السيرفر (ملزمة، من `SERVER.md`):** (1) باك أب قبل أي تغيير (ملفات أو إعدادات أو كونتينر)؛ (2) المواقع التانية ممنوع تتلمس، وحالتها بتتفحص قبل وبعد كل تغيير (`hosts.sh`)؛ (3) أي تعديل في nginx: باك أب، وبعدين `nginx -t`، وبعدين `systemctl reload nginx`، ولو `nginx -t` فشل الباك أب بيرجع ومفيش reload؛ (4) ممنوع باسورد السيرفر خالص: SSH بالمفتاح بس (`-o BatchMode=yes`، فمستحيل يسأل عن باسورد)، ومن غير ControlMaster (ملاحظة M0: الـ tunnels فضلت شغالة بعد kill).
- **عنوان السيرفر والمفتاح من `ENGAZ_SERVER` و`ENGAZ_SSH_KEY` بس.** كل قيم السيرفر في `.superpowers/deploy.env` (محلي، متجاهل في git)، والسكريبتات بتقراها من البيئة ومابتطبعهاش. أي خطوة بتمسح أو بتكتب فوق ملفات بتتأكد الأول إن الفولدر بتاع الدومين ده (`need_site_dir`، وعلامة `.htaccess` بتاعة ENGAZ، وinclude بتاع M0 في فولدر nginx).
- **مسارات الباك أب في الناتج:** `backup.sh` وسطر FAIL بتاع `hosts.sh` وسطر PASS بتاع `nginx-apply.sh` بيطبعوا مسارات تحت `<backup-dir>`. ده مقبول في التيرمينال وفي تقارير الـ tasks (محلية تحت `.superpowers/`، متجاهلة في git)، وممنوع يتنسخ في commit أو PR أو أي ملف في الريبو.
- **نقطة توقف للمالك:** أي خطوة بره الريبو (أي أمر على السيرفر، تغيير مفاتيح، DNS أو Cloudflare، متغيرات أو أسرار GitHub، تشغيل workflow بيطلّع ملف تسطيب، حسابات Expo/EAS أو Apple أو Gmail، رفع لـ TestFlight، نشر ملف تسطيب أو APK أو ملف تحديث) خطوة لوحدها متعلّمة **[نقطة توقف للمالك]**: الـ agent بيقف ويسأل أحمد، ومايكمّلش غير بموافقته. كل خطوة منهم فيها: **قبل (الباك أب)**، **التنفيذ**، **التحقق**، **الرجوع**.
- **حسابات أحمد:** الدخول لـ Apple وExpo وCloudflare وGmail (حساب التنبيهات) وApp Store Connect و2FA خطوات أحمد بنفسه في التيرمينال أو المتصفح بتاعه. الـ agent عمره ما يكتب باسورد أو كود 2FA، ومايطلبهمش في الشات. الـ App Password بتاع Gmail أحمد بيكتبه في صفحة Uptime Kuma بنفسه، ومابيدخلش الريبو ولا الشات ولا سطر أمر. التوكنات والمفاتيح اللي لازم توصل للسيرفر (R2، Uptime Kuma push، وكلمة سر تشفير repo2) في ملفات محلية تحت `.superpowers/` (600)، والأوامر بتبعتها للسيرفر على stdin بتاع SSH بـ `printf` و`read` (أوامر جوه الـ shell، فمابتظهرش في `ps`)، مش على سطر أمر، ومابتتطبعش.
- **الأسرار:** بتتولد على السيرفر (`make-env.sh`) ومابتتنقلش ومابتتطبعش، ما عدا كلمة سر تشفير repo2: بتتولد على ماك أحمد في `.superpowers/r2.env`، وأحمد بياخد نسخة منها في مدير الباسوردات بتاعه، عشان سيرفر ضايع مايخليش نسخة R2 مستحيل تتفك (قرار D1). باسوردات المستخدمين بتظهر مرة واحدة: لشركة الفحص بتتحفظ في `e2e/out/*.local.json` (صلاحية 600، متجاهلة في git) عشان الفحوصات وأحمد بياخد منها نسخة في مدير الباسوردات، ولشركة الديمو أحمد بيشغّل الأمر بنفسه وبيشوفها هو بس (Task 17). والـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، قرار D-T3، M1c-1 Task 19) بيتولد على السيرفر زي باقي الأسرار، بس أحمد بياخد نسخة منه في مدير الباسوردات بأمر بيشغّله بنفسه من التيرمينال بتاعه وبيوديه للـ clipboard على طول (Task 9 Step 2b؛ الـ agent مابيشغّلوش ومابيشوفش القيمة)، لأنه لو ضاع كل مستخدم بيحتاج باسورد جديد. الـ entry اسمه فيه الـ id بتاع الـ pepper (`make-env.sh pepper-id`، مش سر)، فنسخة أحمد وأي سيرفر راجع من باك أب بيتقارنوا بالـ id من غير ما القيمة تظهر.
- **فحص الريبو public** قبل كل commit (زي M1c-1 Task 18، بيقرا قايمة الكلمات المحلية ومابيكتبش أي كلمة منها، والـ IPs في كل فولدر الخطة دي بتكتب فيه):
  ```bash
  WORDS=.superpowers/public-scan-words.txt
  test -s "$WORDS" || { echo "missing $WORDS: ask the controller for it"; exit 1; }
  git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
  git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs .github infra e2e tools apps/app apps/desktop | sort -u
  ```
  الأول مابيطلّعش حاجة، والتاني مابيطلّعش غير `0.0.0.0` و`10.0.2.2` و`127.0.0.1`. (`apps/api` برا الفحص التاني بقصد: اختباراته فيها عناوين توثيق وشبكات خاصة، والخطة دي مابتلمسهوش.) نطاقات Cloudflare بتتجاب وقت النشر (Task 10) ومابتتكتبش في الريبو، والاختبارات بتولّد عناوينها بالكود.
- **ممنوع أي نافذة على شاشة أحمد:** Playwright headless، وAndroid على الـ emulator الـ headless `engaz-test` على `ENGAZ_EMULATOR_PORT` (الافتراضي `5556`) بس، وكل أمر `adb` بـ `$ENGAZ_ANDROID_SERIAL` (من `e2e/android/lib.sh`)، وممنوع `emulator-5554` وموبايل أحمد. ملف تسطيب ويندوز بيتبني ويتجرب على runner ويندوز في GitHub بس (قرار C7)، والنسخة المتسطبة عمرها ما بتشتغل على جهاز أحمد من الـ agent (التطبيق المتسطب بيفتح نافذته، والـ seams مقفولة فيه). الـ agent مابيفتحش متصفح: أحمد بيفتح Uptime Kuma وGmail وApp Store Connect وCloudflare بنفسه. `eas` بيشتغل في التيرمينال من غير `--open`.
- **CI:** الـ workflow الجديد (`desktop-installer.yml`) من غير أي secret، و`permissions: contents: read`، وملف التسطيب بيتبني بالتشغيل اليدوي بس (قرار C6). عنده كمان `push` محدود بمسار الملف نفسه، والـ jobs التنين بيتخطوا عليه: ده بيسجّل الـ workflow عند GitHub بس، عشان يتشغّل من الفرع قبل الدمج (قرار D2). `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333` (v8.0.2) مش في قايمة M1c-1 المثبتة، فـ Task 4 بيتأكد من الـ SHA بـ `git ls-remote`.
- **EAS:** `requireCommit: true`، فالأرشيف اللي بيترفع لـ Expo هو الـ commit بس (اللي هو أصلاً public)، ومفيش `SERVER.md` ولا `.superpowers/` ولا `e2e/out/` ممكن يتبعتوا.
- **برا M1c-2:** نسخة production منفصلة (قرار C1، M7)؛ توقيع ملف التسطيب (C4)، وده شرط قبل ما ناس الشركة يشتغلوا شغل حقيقي على الديسكتوب؛ وPlay Store (C5)؛ وتطبيق iOS بتاع الشركة على حسابها وبـ bundle id بتاعها قبل التشغيل الفعلي (قرار D3: `com.engaz.erp` على حساب أحمد بيفضل تطبيق الديمو والتجربة؛ كل iPhone بيرفع شغله المعلّق كله الأول (مستني رفع = 0)، وبعدين يسطّب التطبيق الجديد ويدخل تاني، وبياناته بترجع من السيرفر)؛ وEAS Update وتتبع الأخطاء (M2).

## File Structure

| المسار | المسؤولية | Task |
|---|---|---|
| `infra/server/deploy/{lib,run,backup,hosts,nginx-apply}.sh`، `hosts-probe.sh` | SSH بالمفتاح، ورفض أي فولدر مش بتاع الدومين، وباك أب قبل أي تغيير، وفحص المواقع التانية، وnginx بالرجوع الأوتوماتيك من أي فشل بعد الباك أب | 1 |
| `tools/ops/test/fake-server.ts`، `tools/ops/test/deploy.test.ts` | السيرفر المزيف (ssh/scp/rsync/stat/nginx/systemctl/chown/curl/docker) واختبارات الجزء الأول | 1 |
| `infra/server/deploy/{push-code,publish,tunnel}.sh`، `volumes-remote.sh`، `infra/server/stack.sh`، `infra/server/cron/engaz-restore-drill`، `infra/server/web-files.htaccess`، أول سطر في `infra/server/web.htaccess` | الكود (الـ commit بالظبط)، والويب والملفات (بعلامة `.htaccess` ومن غير ما فولدر الويب يتغيّر صاحبه)، والـ tunnel، ونسخة volumes باردة، وcompose على السيرفر، وتجربة الاسترجاع الشهرية | 2 |
| `tools/ops/test/publish.test.ts` | اختبارات الجزء التاني | 2 |
| `tools/ops/src/realip.ts`، `realip-cli.ts`، `test/realip.test.ts`، `infra/server/nginx/engaz-locations.conf`، `infra/server/web.htaccess` | الـ IP الحقيقي للزائر (للموقع ده بس)، والهيدرز، وقواعد فولدر الويب | 3 |
| `apps/desktop/src/builder-config.ts`، `scripts/package.ts`، `.github/workflows/desktop-installer.yml`، `e2e/desktop/installed.mjs` | ملف تسطيب NSIS على runner ويندوز، والـ fuses، وفولدر الداتا `%APPDATA%\ENGAZ`، وفحص التطبيق المتسطب | 4 |
| `apps/desktop/src/updates.ts`، `src/main.ts`، `src/messages.ts`، القاموسين | التحديث الأوتوماتيك من السيرفر | 5 |
| `apps/app/app.config.ts`، `apps/app/eas.json`، `apps/app/app.json`، `e2e/android/release.sh`، `e2e/android/flows/release-home.yaml` | هوية نسخ الناس (`com.engaz.erp`)، وبروفايلات EAS، وفحص الـ APK على الـ emulator | 6 |
| `e2e/web/remote-roles.mjs`، `e2e/staging-check-plan.json` | الأدوار الستة على سيرفر منشور (شركة الفحص) | 7 |
| `apps/app/public/privacy.html` (بس لو Apple طلبت رابط سياسة خصوصية، وبعد موافقة أحمد على النص) | صفحة سياسة الخصوصية في الويب (قرار D5) | 16 |
| (السيرفر والحسابات، مفيش ملفات جديدة غير `extra.eas.projectId` ونسخة الديسكتوب) | نقط توقف المالك | 8 لـ 17 |

## القرارات (أكّدها أحمد في 2026-11-30)

نفس جدول M1c-1 (C1 لـ C15) ومعاه قرارات M1c-2 (C16 لـ C20). **أحمد أكّدها كلها في 2026-11-30، فالـ implementer مابيسألش عنها تاني:** الجولة الأولى C1 وC4 وC5 وC8؛ والجولة التانية الباقي، وفيها C11 اتغيّر لإيميل (حساب Gmail منفصل للتنبيهات)؛ وقرارات مراجعة الخطة دي D1 لـ D5 (الجدول اللي تحت ده بيقولها في صفوفها، وكل واحد مكتوب في الـ task بتاعه)، وقرار D-T3 من مراجعة M1c-1 Task 3 (pepper للباسوردات، M1c-1 Task 19) بيوصل هنا في Task 9 Step 2 و2b. المصدر: `.superpowers/sdd/m1c-decisions.md`. **لو أحمد غيّر حاجة بعد كده، الـ task المذكور بيتعدل قبل ما يبدأ.**

| # | الموضوع | القرار | البدائل والسبب | Task |
|---|---|---|---|---|
| C1 | الديمو الأول للشركة | **على staging نفسه (`fin.ahmedhelal.dev`) بعد تقويته وبالباك أب، في شركة ديمو منفصلة عن شركة الفحص.** نسخة production منفصلة بداتابيز جديدة قبل التشغيل الفعلي (M7)، وداتا الديمو بتتساب | نسخة production دلوقتي بتضاعف الذاكرة على سيرفر مشترك (Postgres مرتين وPowerSync وAPI)، والديمو مافيهوش داتا حقيقية. نفس ملفات `infra/server/` بتشتغل لـ production بـ `.env` تاني واسم مشروع تاني (`engaz`، المخطط 4). من ساعة ما شركة الديمو يبقى ليها أجهزة، staging مابقاش للرمي: أي `make-env.sh upgrade` بعد كده بيحافظ على القيم الموجودة، والتغيير بفلاج صريح بس (M1c-1) | 9، 17 |
| C2 | فين التحديث الأوتوماتيك للديسكتوب | **على السيرفر: `https://fin.ahmedhelal.dev/desktop/` (generic provider)، والملفات بيرفعها المالك** | GitHub Releases على الريبو public: محتاج token في CI وبيربط التوزيع بحساب أحمد على GitHub. لحد التوقيع (C4) الـ sha512 بتاع التحديث جاي من نفس فولدر السيرفر، فاللي يقدر يكتب في `<web-root>/desktop/` يشغّل كود على كل ديسكتوب في خلال 6 ساعات: مقبول للديمو، والتوقيع شرط قبل شغل حقيقي | 4، 5، 14 |
| C3 | مفتاح SQLCipher: raw key ولا passphrase | **raw key (`x'<hex>'`) لأي داتابيز تتعمل من M1c ورايح، والقديمة بتفضل passphrase، من غير rekey** | الـ passphrase بيشغّل PBKDF2 مع كل فتحة؛ والـ rekey مخاطرة على الشغل المحلي | M1c-1 Task 11 |
| C4 | توقيع ملف تسطيب ويندوز | **من غير توقيع للديمو والتجربة** (SmartScreen: "More info" ثم "Run anyway")، وشهادة باسم الشركة قبل التشغيل الفعلي. **التوقيع شرط لازم قبل ما ناس الشركة يشتغلوا شغل حقيقي على الديسكتوب** (C2) | التوقيع محتاج شهادة مدفوعة باسم الشركة، والشركة لسه بتعمل D-U-N-S | 4، 14 |
| C5 | توزيع Android للتجربة | **APK مباشر على السيرفر (`/android/`) من EAS (internal، `buildType: apk`)**، وPlay internal testing قبل التشغيل الفعلي بحساب الشركة | Play محتاج حساب Play Console باسم الشركة وصفحة تطبيق ومراجعة | 6، 15 |
| C6 | نطاق الـ CI على الريبو public | **`push` و`workflow_dispatch` بس، من غير `pull_request` ومن غير أي secret؛ اسم runner الـ Linux في `vars.ENGAZ_LINUX_RUNNER`؛ ملف تسطيب ويندوز بالتشغيل اليدوي بس** (الـ `push` بتاع `desktop-installer.yml` محدود بمسار الملف نفسه وبيسجّله بس، والـ jobs بتتخطى عليه، قرار D2) | PRs من forks بتستهلك الـ runners من غير مكسب، واسم الـ runner القياسي فيه كلمة من قايمة الفحص | M1c-1 Task 18، 4 |
| C7 | فين بيتبني ملف تسطيب ويندوز | **runner ويندوز في GitHub Actions (من غير Wine)، والويب على runner الـ Linux ويتنقل artifact** | المخطط قال "electron-builder + Wine"؛ Wine على ماك ممكن يفتح نوافذ على شاشة أحمد. النتيجة نفس ملف NSIS، وكمان بيتسطب ويتجرب على ويندوز حقيقي | 4 |
| C8 | الباك أب "على مكان تاني" | **repo1 محلي (`<backup-dir>/engaz/pgbackrest`) وrepo2 على Cloudflare R2، الاتنين متشفّرين؛ repo2 بيحتفظ بالـ full الأسبوعي سنة، والـ WAL لآخر 3 full (استرجاع لأي لحظة في آخر 14 لـ 21 يوم برا السيرفر، المخطط 11)؛ وكلمة سر تشفير repo2 بتتعمل على ماك أحمد وعنده نسخة منها في مدير الباسوردات (قرار D1)** | من غير repo2 الباك أب على نفس السيرفر. لو أحمد أجّل الـ bucket، repo1 بيكفي لشرط M1c وrepo2 قبل التشغيل الفعلي. توكن R2 اللي على السيرفر يقدر يمسح نسخ R2 كمان: لـ production (M7) نفكر في bucket lock على R2 أو credential بيكتب بس | 13 |
| C9 | مفتاح `__proto__` في JSON | **يتشال والطلب يكمل** (`onProtoPoisoning: 'remove'`) | 400 بيخلي الجهاز يعيد نفس الدفعة للأبد | M1c-1 Task 4 |
| C10 | هوية تطبيق التجربة | **`com.engaz.erp` واسم "إنجاز" على حساب Apple الفردي بتاع أحمد (TestFlight) هو تطبيق الديمو والتجربة بس. قبل التشغيل الفعلي، حساب الشركة بينشر تطبيقه هو بـ bundle id بتاعه؛ كل iPhone بيرفع شغله المعلّق كله الأول (مستني رفع = 0)، وبعدين يسطّب التطبيق الجديد ويدخل تاني بنفس الحساب، وبياناته بترجع من السيرفر (قرار D3). نسخ التطوير بتفضل `com.engaz.erp.dev`** | App Transfer من Apple محتاج نسخة اتنشرت على App Store، وتطبيق TestFlight بس مايتنقلش. لو "إنجاز" محجوز في App Store Connect، اسم السجل "ENGAZ ERP" والاسم على الموبايل يفضل "إنجاز" | 6، 16 |
| C11 | تنبيهات Uptime Kuma | **بالإيميل: إشعار SMTP في Kuma من حساب Gmail منفصل للتنبيهات بس، وبيروح لإيميل أحمد الأساسي. أحمد بيعمل الحساب ويشغّل 2-Step Verification ويعمل App Password ويكتبه في Kuma بنفسه؛ مابيدخلش الريبو ولا الشات ولا سطر أمر. لو السيرفر مايقدرش يوصل لـ `smtp.gmail.com` على 587 ولا 465: أحمد بيطلب من مزود الاستضافة يفتح واحد منهم، والمراقبة بتشتغل من غير تنبيهات لحد ما يتفتح (قرار D4)** | لو الـ App Password اتسرّب من السيرفر، حساب التنبيهات بس اللي بيتكشف. Telegram كان البديل، وأحمد اختار الإيميل | 8، 12 |
| C12 | جهاز عمل تسجيل خروج offline | **مابيتلغاش أوتوماتيك** | الإلغاء الأوتوماتيك بيكسر "الجلسة اللي خلصت مابتمسحش حاجة" | M1c-1 Task 5 |
| C13 | keychain الـ iOS | **`WHEN_UNLOCKED_THIS_DEVICE_ONLY`** | `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` لو احتجنا مزامنة في الخلفية | M1c-1 Task 11 |
| C14 | `android.allowBackup` | **`false`** (والـ APK بتاع EAS بيتفحص) | الاستبعاد الجزئي بيتنسى مع كل ملف جديد | M1c-1 Task 11، 6، 15 |
| C15 | تتبع الأخطاء | **يتأجل لـ M2** | محتاج قرار في الأداة (التفاصيل في `SERVER.md`) وSDK في التطبيق والسيرفر | — |
| C16 | مين بيجرّب على iPhone | **أحمد في مجموعة TestFlight الداخلية؛ ناس الشركة في مجموعة خارجية بدعوة بالإيميل** (مراجعة Beta من Apple مرة لكل نسخة، حوالي يوم؛ بيانات الفحص بتتجهز قبل الإرسال، والمراجع بيدخل بحساب من شركة الفحص، قرار D5) | الداخلي محتاج كل واحد يبقى مستخدم في حساب App Store Connect بتاع أحمد؛ Ad Hoc بيحتاج UDID كل موبايل وبيتعمل build جديد مع كل موبايل جديد | 16 |
| C17 | الأسرار على staging | **المفتاح الرئيسي وسر الـ JWT جداد (`make-env.sh upgrade --rotate-master-key --rotate-jwt`)، ومفتاح M0 اللي بيتنقل لـ "المفتاح القديم" بيتشال على طول بخطوة M1c-1 المتفحّصة (بتعدّي لأن `0004` مسح أجهزة M0)؛ وباسوردات الأدوار الجديدة وكلمة سر تشفير repo1 والـ pepper بتاع الباسوردات (D-T3) بتتولد لأنها مش موجودة في `.env` بتاع M0؛ وباسوردات صاحب الداتابيز وتخزين PowerSync زي ما هي (الـ volumes اتعملت بيها)** | أجهزة M0 خدت المفتاح الرئيسي، و`0004` بيمسح أجهزة M0 أصلاً، فمفيش ملف مزامنة قديم محتاج المفتاح القديم. كل التوكنات القديمة بتقع، وده المطلوب | 9 |
| C18 | الوصول لـ Uptime Kuma | **عن طريق SSH tunnel بس (`127.0.0.1:3410`)، من غير صفحة حالة عامة ولا دومين** | صفحة عامة محتاجة دومين وnginx وباسورد قوي، ومفيش حد محتاجها غير أحمد | 12 |
| C19 | حسابات الفحص على staging | **"شركة الفحص" بإيميلات `@engaz.test` (نفس أدوار الـ dev) للفحوصات الأوتوماتيك، منفصلة عن شركة الديمو** | الـ seed بتاع dev ممنوع على السيرفر (M1c-1 Task 8)، وفحص الأدوار الستة محتاج باسوردات معروفة للفحص؛ شركة الديمو باسورداتها لأحمد بس | 7، 11 |
| C20 | ملف التسطيب | **NSIS بضغطة واحدة لكل مستخدم (من غير صلاحية Admin، والتحديث من غير سؤال UAC)، والداتا بتفضل بعد إلغاء التسطيب في `%APPDATA%\ENGAZ` (اتحدد قبل أول تسطيب حقيقي)؛ الـ fuses: من غير `RunAsNode` ولا `NODE_OPTIONS`، و`main.cjs` و`preload.cjs` من الـ asar المتفحّص بس. `--inspect` بيفضل شغال لحد التوقيع (C4)** عشان فحص التطبيق المتسطب بـ Playwright | تقفيل `--inspect` بيمنع أي فحص أوتوماتيك للتطبيق المتسطب؛ واللي يقدر يشغّل الملف بـ `--inspect` هو نفس المستخدم اللي يقدر يفك الـ DPAPI أصلاً. الويب و`endpoints.json` (اللي بيحدد عناوين الـ CSP) جنب الـ asar في فولدر المستخدم يقدر يكتب فيه، فالـ asar لوحده مابيحميش التطبيق كله: مع التوقيع (C4) الويب يتحط جوه الـ asar أو الـ hash بتاعه يتفحص وقت الفتح | 4 |

## شكل نقطة التوقف

كل نقطة توقف في الخطة مكتوبة كده، والـ agent بينفّذها بالترتيب ده:

> **[نقطة توقف للمالك] <العنوان>**
> **قف هنا واسأل أحمد قبل ما تنفّذ.** <إيه اللي بيتغيّر وفين>.
> - **قبل (الباك أب):** الأمر اللي بياخد نسخة، والناتج اللي بيتسجل في تقرير الـ task (مسار ملف الباك أب)، و`hosts.sh snapshot <tN-sM>` لحالة المواقع التانية دلوقتي.
> - **التنفيذ:** الأوامر بالحرف.
> - **التحقق:** الناتج المتوقع، ومعاه `hosts.sh compare <tN-sM>` لأي تغيير على السيرفر.
> - **الرجوع:** الأوامر اللي بترجّع الحالة اللي قبلها.

**المواقع التانية، snapshot لكل خطوة:** أي خطوة بتلمس nginx أو فولدر الويب أو كونتينر أو cron بتاخد في **قبل** snapshot جديد باسم الخطوة نفسها (`t<task>s<step>`، مثلاً `t9s4`)، وبتقارن بيه هو بعد التغيير. `m1c-start` (Task 8) مرجع بس، ومفيش خطوة بتقارن بيه: موقع تاني اتغيّر لوحده في يوم من الأيام مايوقفش الشغل ولا يرجّع خطوة ملهاش دعوة. الخطوات اللي بتكتب ملفات في `/opt/engaz-staging/` أو `<backup-dir>/engaz/` بس مابتحتاجش snapshot. لو `compare` فشل (بعد ما بيعيد مرة بعد 30 ثانية): **وقف واسأل**. أحمد بيشوف الفرق بنفسه في `<backup-dir>/engaz/hosts-<tN-sM>.txt.diff` على السيرفر (الأسامي مابتطلعش من السيرفر)؛ لو التغيير ممكن يكون من الخطوة دي (الذاكرة، nginx، فولدر الويب): الرجوع؛ لو موقع تاني اتغيّر لوحده: نكمل بموافقة أحمد.

**الـ shell:** أوامر نقط التوقف كلها بتشتغل في zsh (shell الـ agent وتيرمينال أحمد) وفي bash. ممنوع أمر في متغير نصي (`R='bash ...'; $R ...`)؛ الأوامر دايماً دوال (`R() { bash infra/server/deploy/run.sh "$@"; }`) أو أمر مكتوب بالكامل.

**القيم بين الخطوات:** الـ shell بتاع الـ agent مابيحتفظش بأي متغير بين أمر وأمر. أي قيمة خطوة بتطلّعها وخطوة تانية بتستخدمها (`REL`، `VOL`، `D`، `VERSION`، `run_id`، مسارات الباك أب، `CID`) بتتسجل في تقرير الـ task، وبتتكتب تاني في أول الخطوة اللي بتستخدمها، أو بتتحسب تاني من مصدر ثابت (`server.env`، `app.json`، ملف تحت `e2e/out/` أو `.superpowers/`). وأي `rm` أو `docker image rm` على السيرفر فيه متغير بيكتبه `${VAR:?}`، فمتغير فاضي يوقف الأمر بدل ما يمسح حاجة تانية.

قبل أي أمر على السيرفر في نفس الـ shell:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```
(`R "<أمر>"` بيشغّل أمر على السيرفر، و`R "$S <أمر compose>"` بيشغّل docker compose بتاع الـ stack هناك. `R` و`B` دوال مش متغيّرات نصية: الـ shell بتاع الـ agent وتيرمينال أحمد هو zsh، وzsh مابيقسمش متغير على الكلمات (`R='bash x.sh'; $R y` بيفشل عندهم بـ `command not found`)، والدالة بتشتغل زي بعض في bash وzsh وبتوصّل الـ stdin للأمر. `S` نص بيتحط جوه أمر تاني بس، فبيفضل متغير.)

---

### Task 1: أدوات النشر (1 من 2): مفتاح SSH، وفولدرات الدومين ده بس، وباك أب قبل أي تغيير، وفحص المواقع التانية، وnginx بالرجوع الأوتوماتيك

**Files:**
- Create: `infra/server/deploy/lib.sh`، `run.sh`، `backup.sh`، `hosts.sh`، `hosts-probe.sh`، `nginx-apply.sh`
- Create: `tools/ops/test/fake-server.ts`، `tools/ops/test/deploy.test.ts`

**Interfaces:**
- Consumes: `infra/server/nginx/engaz-upgrade-map.conf` (اتنقل من `infra/staging/` في M1c-1 Task 14)؛ حزمة `@engaz/ops` (`tools/ops`، M1c-1 Task 14: vitest واختبارات `make-env.sh`).
- Produces (كله بيقرا قيم السيرفر من البيئة بس: `ENGAZ_SERVER`، `ENGAZ_SSH_KEY`، `ENGAZ_REMOTE_BACKUP_DIR`، ومعاهم حسب السكريبت `ENGAZ_REMOTE_CONF_DIR` و`ENGAZ_PUBLIC_URL`؛ ولو واحد ناقص السكريبت بيخرج بـ 2 قبل أي اتصال):
  - `lib.sh` (بيتعمله `source`): `need_env <var>...`؛ `need_site_dir <var>...` (كل فولدر لازم يكون فيه host الدومين من `ENGAZ_PUBLIC_URL` كجزء من المسار، غير كده exit 2 قبل أي اتصال؛ و`ENGAZ_PUBLIC_URL` من غير host (`https://`) بيترفض، لأنه كان هيعدّي أي مسار؛ وفولدر الإعدادات وفولدر الويب لو نفس الفولدر أو واحد جوه التاني بيترفضوا)؛ `site_host`؛ `remote <cmd>`؛ `copy_to <local> <remote>`؛ `backup <label> [--exclude <path>]... <path>...` (لو tar على السيرفر فشل بيرجّع 1 ومابيطبعش مسار، فكل استدعاء جوه `$(...)` لازم يكون `x=$(backup ...) || exit 1`، لأن bash مابيوقفش السكريبت على فشل جوه `$(...)`)؛ `stamp`؛ `q`؛ و`SSH_OPTS`/`RSYNC_SSH`. مسار المفتاح بيتحسب مرة واحدة: `~/` في أوله بيتفك لـ `$HOME`، ومسار فيه مسافة أو علامة تنصيص أو backslash أو ملف مش مقروء بيترفض (exit 2) من غير ما المسار يتطبع.
  - `run.sh '<cmd>'`: أمر على السيرفر (stdin بتاعه بيوصل للأمر، فالسر بيعدّي من هناك مش من سطر الأمر).
  - `backup.sh <label> [--exclude <absolute path>]... <absolute path>...`: tar واحد متفحّص (صلاحية 600) في `<backup-dir>/engaz/<stamp>-<label>.tgz` للمسارات الموجودة، وبيطبع مساره.
  - `hosts.sh snapshot|compare <name>`: حالة HTTP لكل موقع تاني بيخدمه nginx؛ الأسامي بتفضل في ملف على السيرفر (`<backup-dir>/engaz/hosts-<name>.txt`)، والناتج أعداد بس (`N/N other sites unchanged`)؛ `compare` بيعيد مرة بعد 30 ثانية قبل ما يقول فشل.
  - `nginx-apply.sh [--first-install] <site.conf>`: بيرفض فولدر إعدادات مش بتاع الدومين، وفولدر مافيهوش `nginx.ssl.conf_engaz` (اللي M0 عمله) إلا بـ `--first-install`؛ وبعدين snapshot (`before-nginx`)، باك أب، الملفين `nginx.ssl.conf_engaz` و`nginx.conf_engaz` في `<domain-conf-dir>` و`engaz-upgrade-map.conf`، `nginx -t`، reload، فحص `/api/health` و`/powersync/probes/liveness` والمواقع التانية. باك أب بيفشل بيوقف السكريبت قبل أي نسخ أو reload (من غير ما حاجة تتغيّر). أي طريق خروج بعد الباك أب غير سطر `PASS` بيرجّع الباك أب: `nginx -t` فشل (من غير reload)، أو فحص بعد الـ reload فشل (وreload تاني)، أو أي أمر في النص فشل.
  - `nginx-apply.sh --restore <tgz>`: بياخد بس `*-nginx*.tgz` تحت فولدر الباك أب وكل ملفاته في فولدر الدومين أو الـ map، وبياخد باك أب للي موجود قبل ما يرجّع (ولو الباك أب فشل: بيقف من غير ما يرجّع حاجة)، وبعدين `nginx -t` وreload؛ ولو `nginx -t` فشل على الملفات المرجّعة: بيرجّع الحالة اللي كانت قبل الـ restore، من غير reload، ويطبع "stop and ask the owner" ويخرج بـ 1.
  - `tools/ops/test/fake-server.ts`: السيرفر المزيف للاختبارات (`fakeServer()`، `run()`، `write()`، `cleanupServers()`، `REPO`، `DEPLOY`)، وTask 2 بيستخدمه.
  - ops: 13 → 23 اختبار (الـ 13 بتوع M1c-1: `make-env.sh` و`master-key.sh` من Task 14 ومعاهم اختبارين الـ pepper من Task 19، وخدمات الـ compose من Task 19).

- [ ] **Step 1: اعمل الفرع**

Run:
```bash
git switch master && git pull --ff-only
test -f .github/workflows/ci.yml && test -x infra/server/make-env.sh && test -f infra/server/postgres/restore-drill.sh && test -f apps/api/scripts/set-password.ts && echo m1c1-merged
git switch -c m1c2-deploy-packaging
```
Expected: `m1c1-merged` ثم `Switched to a new branch 'm1c2-deploy-packaging'`. لو `m1c1-merged` ماظهرش: M1c-1 لسه مااتدمجش، وقف.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`tools/ops/test/fake-server.ts`:
```ts
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const DEPLOY = path.join(REPO, 'infra/server/deploy');
const which = (name: string): string => execFileSync('sh', ['-c', `command -v ${name}`], { encoding: 'utf8' }).trim();
const REAL_RSYNC = which('rsync');
const REAL_STAT = which('stat');

// The "server" is a temporary folder: fake ssh runs the command here, fake scp and rsync make host:path local, stat
// answers in the server's (GNU) form, and nginx, systemctl, chown, curl and docker only log. On request: nginx -t fails,
// the reload fails, a site changes its status when nginx reloads, or the backup's tar fails (FAKE_TAR_FAIL).
const FAKES: Record<string, string> = {
  ssh: `#!/usr/bin/env bash
while [ $# -gt 0 ]; do
  case $1 in
    -i|-o|-p|-L) shift 2 ;;
    -*) shift ;;
    *) break ;;
  esac
done
shift
echo "ssh $*" >>"$FAKE_LOG"
case "$*" in
  *'tar czf'*)
    if [ -n "$FAKE_TAR_FAIL" ]; then echo 'tar: fake failure' >&2; exit 1; fi
    ;;
esac
exec bash -c "$*"
`,
  scp: `#!/usr/bin/env bash
args=()
while [ $# -gt 0 ]; do
  case $1 in
    -i|-o|-P) shift 2 ;;
    -*) shift ;;
    *) args+=("\${1#fake-host:}"); shift ;;
  esac
done
echo "scp \${args[*]}" >>"$FAKE_LOG"
cp "\${args[0]}" "\${args[1]}"
`,
  rsync: `#!/usr/bin/env bash
# A Mac's openrsync starts its own receiving end through PATH for a local copy: that one is not a call to log.
if [ "\${1:-}" = --server ]; then exec "$REAL_RSYNC" "$@"; fi
args=()
while [ $# -gt 0 ]; do
  case $1 in
    -e) echo "rsync-e $2" >>"$FAKE_LOG"; shift 2 ;;
    *) args+=("\${1#fake-host:}"); shift ;;
  esac
done
echo "rsync \${args[*]}" >>"$FAKE_LOG"
exec "$REAL_RSYNC" "\${args[@]}"
`,
  stat: `#!/usr/bin/env bash
if "$REAL_STAT" -c %U / >/dev/null 2>&1; then exec "$REAL_STAT" "$@"; fi
# A Mac's BSD stat: the one GNU format the deploy scripts read.
if [ "$1" = -c ] && [ "$2" = '%U:%G %a' ]; then exec "$REAL_STAT" -f '%Su:%Sg %Lp' "$3"; fi
echo "fake stat: no BSD form for $*" >&2
exit 64
`,
  nginx: `#!/usr/bin/env bash
case $1 in
  -t)
    echo 'nginx -t' >>"$FAKE_LOG"
    if [ -n "$FAKE_NGINX_FAIL" ]; then echo 'nginx: [emerg] fake failure' >&2; exit 1; fi
    ;;
  -T) cat "$FAKE_NGINX_CONF" ;;
esac
`,
  systemctl: `#!/usr/bin/env bash
echo "systemctl $*" >>"$FAKE_LOG"
if [ -n "$FAKE_RELOAD_FAIL" ]; then echo 'Job for nginx.service failed (fake)' >&2; exit 1; fi
if [ -n "$FAKE_BREAK_ON_RELOAD" ]; then echo "$FAKE_BREAK_ON_RELOAD 502" >>"$FAKE_CODES"; fi
`,
  chown: `#!/usr/bin/env bash
echo "chown $*" >>"$FAKE_LOG"
`,
  docker: `#!/usr/bin/env bash
echo "docker $*" >>"$FAKE_LOG"
`,
  curl: `#!/usr/bin/env bash
for url; do :; done
echo "curl $url" >>"$FAKE_LOG"
case $url in
  */api/health|*/powersync/probes/liveness) exit 0 ;;
esac
host=\${url#https://}
host=\${host%%/*}
code=$(awk -v h="$host" '$1 == h { code = $2 } END { print code }' "$FAKE_CODES")
printf '%s' "\${code:-200}"
`,
};

export interface Server {
  root: string;
  /** This domain's folders on the fake server: each has the host (site.test) as a path part, as the panel's do. */
  conf: string;
  web: string;
  env: NodeJS.ProcessEnv;
  log(): string[];
}

const roots: string[] = [];

export function cleanupServers(): void {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function write(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function fakeServer(): Server {
  // realpath: on macOS /var is a link, and tar refuses to unpack through a link.
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'engaz-deploy-')));
  roots.push(root);
  for (const [name, body] of Object.entries(FAKES)) {
    write(path.join(root, 'bin', name), body);
    chmodSync(path.join(root, 'bin', name), 0o755);
  }
  const conf = path.join(root, 'conf', 'site.test');
  const web = path.join(root, 'web', 'site.test', 'public');
  for (const dir of [path.join(root, 'backups'), path.join(root, 'conf.d'), path.join(root, 'app'), conf, web]) mkdirSync(dir, { recursive: true });
  write(path.join(root, 'log'), '');
  write(path.join(root, 'codes'), '');
  write(
    path.join(root, 'nginx-T.conf'),
    'server {\n  server_name other-a.test www.other-a.test;\n}\nserver {\n  server_name _;\n}\nserver {\n  server_name site.test;\n}\nserver {\n  server_name other-b.test;\n}\n',
  );
  // Nothing from a developer's real deploy.env reaches a test.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('ENGAZ_')));
  const env: NodeJS.ProcessEnv = {
    ...clean,
    PATH: `${path.join(root, 'bin')}:${process.env.PATH ?? ''}`,
    ENGAZ_SERVER: 'fake-host',
    ENGAZ_SSH_KEY: '/dev/null',
    ENGAZ_REMOTE_BACKUP_DIR: path.join(root, 'backups'),
    ENGAZ_REMOTE_CONF_DIR: conf,
    ENGAZ_REMOTE_WEB_ROOT: web,
    ENGAZ_REMOTE_WEB_OWNER: 'web-owner',
    ENGAZ_REMOTE_APP_DIR: path.join(root, 'app'),
    ENGAZ_PUBLIC_URL: 'https://site.test',
    ENGAZ_NGINX_MAP: path.join(root, 'conf.d', 'engaz-upgrade-map.conf'),
    ENGAZ_HOSTS_RETRY_SECONDS: '0',
    FAKE_LOG: path.join(root, 'log'),
    FAKE_CODES: path.join(root, 'codes'),
    FAKE_NGINX_CONF: path.join(root, 'nginx-T.conf'),
    FAKE_NGINX_FAIL: '',
    FAKE_RELOAD_FAIL: '',
    FAKE_BREAK_ON_RELOAD: '',
    FAKE_TAR_FAIL: '',
    REAL_RSYNC,
    REAL_STAT,
  };
  return {
    root,
    conf,
    web,
    env,
    log: () =>
      readFileSync(path.join(root, 'log'), 'utf8')
        .split('\n')
        .filter((line) => line !== ''),
  };
}

export function run(server: Server, script: string, args: string[], extra: NodeJS.ProcessEnv = {}): SpawnSyncReturns<string> {
  return spawnSync('bash', [path.join(DEPLOY, script), ...args], { env: { ...server.env, ...extra }, encoding: 'utf8' });
}
```

`tools/ops/test/deploy.test.ts`:
```ts
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupServers, DEPLOY, fakeServer, run, type Server, write } from './fake-server';

afterEach(cleanupServers);

function applySite(server: Server, content: string, extra: NodeJS.ProcessEnv = {}, flags: string[] = []) {
  const site = path.join(server.root, 'site.conf');
  write(site, content);
  return run(server, 'nginx-apply.sh', [...flags, site], extra);
}

const includeOf = (server: Server, name: string): string => readFileSync(path.join(server.conf, name), 'utf8');
const nginxSteps = (server: Server): string[] => server.log().filter((line) => line === 'nginx -t' || line === 'systemctl reload nginx');

// Each case starts a few shells: more than the 5-second default on a busy CI runner.
describe('deploy scripts (M1c-2): SSH, backups, other sites and nginx with SERVER.md rules, on a fake server', { timeout: 30_000 }, () => {
  it('every script refuses to start without the server values, before any connection', () => {
    const server = fakeServer();
    for (const script of ['run.sh', 'backup.sh', 'hosts.sh', 'nginx-apply.sh']) {
      const result = run(server, script, ['x', 'y'], { ENGAZ_SERVER: '', ENGAZ_SSH_KEY: '' });
      expect(result.status, script).toBe(2);
      expect(result.stderr, script).toContain('missing ENGAZ_SERVER');
    }
    expect(server.log()).toEqual([]);
  });

  it('the SSH key: "~/" is expanded once, so rsync hands ssh the real path; a space or a missing file is refused', () => {
    const server = fakeServer();
    const home = path.join(server.root, 'home');
    write(path.join(home, '.ssh', 'some_key'), 'not a real key');
    const rsyncSsh = (key: string) =>
      spawnSync('bash', ['-c', '. "$0"; printf "%s" "$RSYNC_SSH"', path.join(DEPLOY, 'lib.sh')], { env: { ...server.env, HOME: home, ENGAZ_SSH_KEY: key }, encoding: 'utf8' });
    const tilde = rsyncSsh('~/.ssh/some_key');
    expect(tilde.status, tilde.stderr).toBe(0);
    expect(tilde.stdout).toContain(`ssh -i ${path.join(home, '.ssh', 'some_key')} -o BatchMode=yes`);
    expect(tilde.stdout).not.toContain('\\');
    for (const [key, reason] of [
      [path.join(home, '.ssh', 'some key'), 'has a space'],
      [path.join(home, '.ssh', 'missing_key'), 'is not a readable file'],
    ] as const) {
      const result = rsyncSsh(key);
      expect(result.status, key).toBe(2);
      expect(result.stderr, key).toContain(`ENGAZ_SSH_KEY ${reason}`);
      expect(result.stderr, key).not.toContain(home);
    }
    expect(server.log()).toEqual([]);
  });

  it('nginx: the other sites first, a backup, both includes, nginx -t, then the reload', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const result = applySite(server, 'new include\n');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('3 other sites recorded (before-nginx)');
    expect(result.stdout).toContain('3/3 other sites unchanged (before-nginx)');
    expect(result.stdout).not.toMatch(/other-[ab]\.test/);
    for (const name of ['nginx.ssl.conf_engaz', 'nginx.conf_engaz']) expect(includeOf(server, name)).toBe('new include\n');
    const steps = server.log().flatMap((line) => {
      if (line.startsWith('ssh ') && line.includes('tar czf')) return ['backup'];
      if (line.startsWith('scp ')) return ['copy'];
      if (line === 'nginx -t') return ['test'];
      if (line === 'systemctl reload nginx') return ['reload'];
      return [];
    });
    expect(steps).toEqual(['backup', 'copy', 'copy', 'test', 'reload']);
    const backup = /backup: (\S+)\)/.exec(result.stdout)?.[1] ?? '';
    expect(execFileSync('tar', ['xzOf', backup], { encoding: 'utf8' })).toBe('old include\n');
  });

  it('nginx: when nginx -t fails, the old include comes back, files that were not there go, and nothing reloads', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const result = applySite(server, 'broken include\n', { FAKE_NGINX_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('nginx -t failed: putting the backup back, no reload');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('old include\n');
    expect(existsSync(path.join(server.conf, 'nginx.conf_engaz'))).toBe(false);
    expect(existsSync(path.join(server.root, 'conf.d', 'engaz-upgrade-map.conf'))).toBe(false);
    expect(server.log().some((line) => line.startsWith('systemctl'))).toBe(false);
  });

  it('nginx: a site that changes after the reload brings the old include back, and nginx reloads again', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const result = applySite(server, 'new include\n', { FAKE_BREAK_ON_RELOAD: 'other-b.test' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FAIL: 1 of 3 other sites changed (before-nginx)');
    expect(result.stderr).toContain('a check failed after the reload: putting the backup back, then reloading');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('old include\n');
    expect(existsSync(path.join(server.conf, 'nginx.conf_engaz'))).toBe(false);
    expect(nginxSteps(server)).toEqual(['nginx -t', 'systemctl reload nginx', 'nginx -t', 'systemctl reload nginx']);
  });

  it('nginx: a reload that fails after the backup brings the old include back, with no second reload', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const result = applySite(server, 'new include\n', { FAKE_RELOAD_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('a step failed after the backup: putting the backup back, no reload');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('old include\n');
    expect(nginxSteps(server)).toEqual(['nginx -t', 'systemctl reload nginx', 'nginx -t']);
  });

  it('nginx: --restore takes only a backup of this domain folder, keeps what is there first, then puts it back and reloads', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const applied = applySite(server, 'new include\n');
    expect(applied.status, applied.stderr).toBe(0);
    const backup = /backup: (\S+)\)/.exec(applied.stdout)?.[1] ?? '';
    expect(run(server, 'nginx-apply.sh', ['--restore', path.join(server.root, 'elsewhere.tgz')]).status).toBe(2);
    const foreign = path.join(server.root, 'backups', 'engaz', 'foreign-nginx.tgz');
    write(path.join(server.web, 'index.html'), 'another folder');
    execFileSync('tar', ['czf', foreign, '-C', '/', server.web.slice(1)]);
    const refused = run(server, 'nginx-apply.sh', ['--restore', foreign]);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('outside this domain folder and the map');
    // nginx -t fails on the restored files: what was there before the restore comes back, with no reload (re-review N6).
    const reloads = (): number => server.log().filter((line) => line === 'systemctl reload nginx').length;
    const reloadsBefore = reloads();
    const rolledBack = run(server, 'nginx-apply.sh', ['--restore', backup], { FAKE_NGINX_FAIL: '1' });
    expect(rolledBack.status).toBe(1);
    expect(rolledBack.stderr).toContain('putting back what was there before the restore, no reload');
    expect(rolledBack.stderr).toContain('stop and ask the owner');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('new include\n');
    expect(includeOf(server, 'nginx.conf_engaz')).toBe('new include\n');
    expect(reloads()).toBe(reloadsBefore);
    const restored = run(server, 'nginx-apply.sh', ['--restore', backup]);
    expect(restored.status, restored.stderr).toBe(0);
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('old include\n');
    expect(existsSync(path.join(server.conf, 'nginx.conf_engaz'))).toBe(false);
    const before = /before the restore: (\S+)/.exec(restored.stdout)?.[1] ?? '';
    expect(execFileSync('tar', ['tzf', before], { encoding: 'utf8' })).toContain('nginx.conf_engaz');
    expect(nginxSteps(server).slice(-2)).toEqual(['nginx -t', 'systemctl reload nginx']);
  });

  it("nginx: refuses another domain's folder, and a folder with no ENGAZ include unless --first-install", () => {
    const server = fakeServer();
    const other = applySite(server, 'new include\n', { ENGAZ_REMOTE_CONF_DIR: path.join(server.root, 'conf', 'other.test') });
    expect(other.status).toBe(2);
    expect(other.stderr).toContain('ENGAZ_REMOTE_CONF_DIR is not a folder of site.test');
    // A URL with no host would let every folder through (re-review N8); the web root and the conf folder are two folders (N5).
    const noHost = applySite(server, 'new include\n', { ENGAZ_PUBLIC_URL: 'https://' });
    expect(noHost.status).toBe(2);
    expect(noHost.stderr).toContain('ENGAZ_PUBLIC_URL has no host');
    const same = applySite(server, 'new include\n', { ENGAZ_REMOTE_WEB_ROOT: server.conf });
    expect(same.status).toBe(2);
    expect(same.stderr).toContain('the same folder or one is inside the other');
    expect(server.log()).toEqual([]);
    const empty = applySite(server, 'new include\n');
    expect(empty.status).toBe(2);
    expect(empty.stderr).toContain('no nginx.ssl.conf_engaz in ENGAZ_REMOTE_CONF_DIR');
    expect(server.log().some((line) => line.includes('tar czf') || line.startsWith('scp '))).toBe(false);
    const first = applySite(server, 'new include\n', {}, ['--first-install']);
    expect(first.status, first.stderr).toBe(0);
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('new include\n');
  });

  it('nginx: a backup that fails stops apply and --restore before anything changes: no copy, no nginx -t, no reload', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'old include\n');
    const failed = applySite(server, 'new include\n', { FAKE_TAR_FAIL: '1' });
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain('backup failed: nothing changed');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('old include\n');
    expect(existsSync(path.join(server.conf, 'nginx.conf_engaz'))).toBe(false);
    expect(existsSync(path.join(server.root, 'conf.d', 'engaz-upgrade-map.conf'))).toBe(false);
    expect(server.log().some((line) => line.startsWith('scp ') || line.startsWith('systemctl') || line === 'nginx -t')).toBe(false);
    const applied = applySite(server, 'new include\n');
    expect(applied.status, applied.stderr).toBe(0);
    const backup = /backup: (\S+)\)/.exec(applied.stdout)?.[1] ?? '';
    const steps = nginxSteps(server);
    const noRestore = run(server, 'nginx-apply.sh', ['--restore', backup], { FAKE_TAR_FAIL: '1' });
    expect(noRestore.status).toBe(1);
    expect(noRestore.stderr).toContain('backup failed: nothing changed');
    expect(includeOf(server, 'nginx.ssl.conf_engaz')).toBe('new include\n');
    expect(nginxSteps(server)).toEqual(steps);
  });

  it('other sites: a changed status fails with counts only, and the names stay on the server', () => {
    const server = fakeServer();
    expect(run(server, 'hosts.sh', ['snapshot', 't']).stdout).toContain('3 other sites recorded (t)');
    expect(run(server, 'hosts.sh', ['compare', 't']).stdout).toContain('3/3 other sites unchanged (t)');
    write(path.join(server.root, 'codes'), 'other-b.test 502\n');
    const result = run(server, 'hosts.sh', ['compare', 't']);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('FAIL: 1 of 3 other sites changed (t)');
    expect(result.stdout + result.stderr).not.toMatch(/other-[ab]\.test/);
    expect(readFileSync(path.join(server.root, 'backups', 'engaz', 'hosts-t.txt.diff'), 'utf8')).toContain('other-b.test 502');
  });
});
```

Run: `pnpm --filter @engaz/ops test`
Expected: FAIL: الـ 10 الجداد بيقعوا (`No such file or directory` للسكريبتات)، والـ 12 بتوع M1c-1 (`make-env.sh` و`master-key.sh` وخدمات الـ compose) بيعدّوا.

- [ ] **Step 3: اكتب السكريبتات**

`infra/server/deploy/lib.sh`:
```bash
# Shared by the deploy scripts. They run on the developer's machine and reach the server over SSH. Every server value
# comes from the environment (.superpowers/deploy.env: local, git-ignored, filled from SERVER.md) and is never printed.
# SSH never asks for a password (BatchMode) and never shares a master connection (M0 review).
set -euo pipefail

need_env() {
  local name missing=0
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      echo "missing $name: set -a; . .superpowers/deploy.env; set +a" >&2
      missing=1
    fi
  done
  if [ "$missing" = 1 ]; then exit 2; fi
}

need_env ENGAZ_SERVER ENGAZ_SSH_KEY ENGAZ_REMOTE_BACKUP_DIR
# The key path is settled once, here. rsync splits its -e command on spaces and keeps every backslash and quote, so a
# "~" left for a shell, or a space, would reach ssh as another path (plan review I5). The path itself is never printed.
# shellcheck disable=SC2088 # a literal "~/" from the env file, expanded here on purpose
case $ENGAZ_SSH_KEY in '~/'*) ENGAZ_SSH_KEY=$HOME/${ENGAZ_SSH_KEY#'~/'} ;; esac
case $ENGAZ_SSH_KEY in
  *[[:space:]\'\"\\]*)
    echo 'ENGAZ_SSH_KEY has a space, a quote or a backslash: use a key path without them' >&2
    exit 2
    ;;
esac
if [ ! -r "$ENGAZ_SSH_KEY" ]; then
  echo 'ENGAZ_SSH_KEY is not a readable file: the absolute path of the key SERVER.md names' >&2
  exit 2
fi
ENGAZ_REMOTE_APP_DIR=${ENGAZ_REMOTE_APP_DIR:-/opt/engaz-staging}
BACKUPS="$ENGAZ_REMOTE_BACKUP_DIR/engaz"
SSH_OPTS=(-i "$ENGAZ_SSH_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o ControlMaster=no -o ControlPath=none)
RSYNC_SSH="ssh ${SSH_OPTS[*]}"

remote() { ssh "${SSH_OPTS[@]}" "$ENGAZ_SERVER" "$@"; }
copy_to() { scp -q "${SSH_OPTS[@]}" "$1" "$ENGAZ_SERVER:$2"; }
stamp() { date -u +%Y%m%dT%H%M%SZ; }
q() { printf '%q' "$1"; }
# This domain's host, from ENGAZ_PUBLIC_URL (https://<host>[:port][/path]).
site_host() { printf '%s' "$ENGAZ_PUBLIC_URL" | sed -E 's#^[a-z]+://##; s#[/:].*$##'; }

# need_site_dir <variable>...: every script that changes or deletes files in one of these folders runs this first,
# before any connection. Each folder must have this domain's host as one of its path parts, as the panel's folders for
# the domain do, so a value copied from another site's SERVER.md row stops here (plan review I2).
need_site_dir() {
  local name host conf web swapped=0
  need_env ENGAZ_PUBLIC_URL "$@"
  host=$(site_host)
  # A URL such as "https://" has no host: the pattern below would then match every path (plan re-review N8).
  if [ -z "$host" ]; then
    echo 'ENGAZ_PUBLIC_URL has no host: https://<host> is what deploy.env needs' >&2
    exit 2
  fi
  for name in "$@"; do
    case "/${!name}/" in
      */"$host"/*) ;;
      *)
        echo "$name is not a folder of $host (no path part named $host): check .superpowers/deploy.env against SERVER.md" >&2
        exit 2
        ;;
    esac
  done
  # The conf folder and the web root are two folders: the same one, or one inside the other, is a mix-up in deploy.env
  # (plan re-review N5).
  conf=${ENGAZ_REMOTE_CONF_DIR:-}
  web=${ENGAZ_REMOTE_WEB_ROOT:-}
  if [ -n "$conf" ] && [ -n "$web" ]; then
    case "${conf%/}/" in "${web%/}/"*) swapped=1 ;; esac
    case "${web%/}/" in "${conf%/}/"*) swapped=1 ;; esac
    if [ "$swapped" = 1 ]; then
      echo 'ENGAZ_REMOTE_CONF_DIR and ENGAZ_REMOTE_WEB_ROOT are the same folder or one is inside the other: check .superpowers/deploy.env against SERVER.md' >&2
      exit 2
    fi
  fi
}

# backup <label> [--exclude <absolute path>]... <absolute path>...: one tar on the server of the paths that exist (an
# empty tar if none does), checked and mode 600, before anything changes. Prints the tar's path. When the remote tar fails
# it prints nothing on stdout and returns 1: a caller in $(...) must stop on that (`x=$(backup ...) || exit 1`), because
# bash does not stop a script for a failure inside $(...) (plan re-review N2).
backup() {
  local label=$1 file paths='' skip='' path
  shift
  while [ "${1:-}" = --exclude ]; do
    skip="$skip --exclude=$(q "${2#/}")"
    shift 2
  done
  file="$BACKUPS/$(stamp)-$label.tgz"
  for path in "$@"; do paths="$paths $(q "${path#/}")"; done
  remote "set -e; mkdir -p $(q "$BACKUPS"); chmod 700 $(q "$BACKUPS"); keep=''; for p in$paths; do if [ -e \"/\$p\" ]; then keep=\"\$keep \$p\"; fi; done; if [ -n \"\$keep\" ]; then tar czf $(q "$file")$skip -C / \$keep; else tar czf $(q "$file") -T /dev/null; fi; tar tzf $(q "$file") >/dev/null; chmod 600 $(q "$file")" >&2 || {
    echo 'backup failed: nothing changed' >&2
    return 1
  }
  echo "$file"
}
```

`infra/server/deploy/run.sh`:
```bash
#!/usr/bin/env bash
# One command on the server with the deploy SSH options. Its stdin reaches the command, so a secret can travel that way
# instead of on a command line.
#   bash infra/server/deploy/run.sh '<command>'
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
if [ $# -eq 0 ]; then
  echo "usage: run.sh '<command>'" >&2
  exit 2
fi
remote "$@"
```

`infra/server/deploy/backup.sh`:
```bash
#!/usr/bin/env bash
# A backup on the server before a change (SERVER.md rule 1): one checked tar of the paths that exist, mode 600, under
# <backup-dir>/engaz/. Prints its path, which the task report keeps for the rollback.
#   bash infra/server/deploy/backup.sh <label> [--exclude <absolute path>]... <absolute path>...
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
if [ $# -lt 2 ]; then
  echo 'usage: backup.sh <label> [--exclude <absolute path>]... <absolute path>...' >&2
  exit 2
fi
backup "$@"
```

`infra/server/deploy/hosts-probe.sh`:
```bash
# Runs ON the server through `bash -s` (hosts.sh): one "<host> <status>" line for every other site nginx serves,
# sorted. OWN is this site's host. Catch-alls, bare addresses and wildcard names are skipped.
nginx -T 2>/dev/null \
  | awk '$1 == "server_name" { for (i = 2; i <= NF; i++) { name = $i; sub(/;$/, "", name); if (name != "") print name } }' \
  | grep -vxE '_|localhost|[0-9.]+|\[[0-9a-fA-F:]+\]' | grep -vF '*' | grep -vxF "$OWN" | sort -u \
  | while read -r host; do
      printf '%s %s\n' "$host" "$(curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$host/" || true)"
    done
```

`infra/server/deploy/hosts.sh`:
```bash
#!/usr/bin/env bash
# Other sites on the server must not change (SERVER.md). `snapshot <name>` records the HTTP status of every other site
# nginx serves; `compare <name>` probes again and compares, once more after a pause before it calls a change. The site
# names stay in files on the server; only counts come back here.
#   bash infra/server/deploy/hosts.sh snapshot|compare <name>
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
need_env ENGAZ_PUBLIC_URL
mode=${1:-}
name=${2:-}
if [ -z "$name" ] || { [ "$mode" != snapshot ] && [ "$mode" != compare ]; }; then
  echo 'usage: hosts.sh snapshot|compare <name>' >&2
  exit 2
fi
own=$(site_host)
file="$BACKUPS/hosts-$name.txt"

if [ "$mode" = snapshot ]; then
  remote "mkdir -p $(q "$BACKUPS") && OWN=$(q "$own") bash -s > $(q "$file") && wc -l < $(q "$file")" <"$DIR/hosts-probe.sh" | {
    read -r count
    echo "$count other sites recorded ($name)"
  }
  exit 0
fi

result=''
for attempt in 1 2; do
  result=$(remote "OWN=$(q "$own") bash -s > $(q "$file.now"); if cmp -s $(q "$file") $(q "$file.now"); then echo same \$(wc -l < $(q "$file")); else diff $(q "$file") $(q "$file.now") > $(q "$file.diff"); echo changed \$(grep -c '^>' $(q "$file.diff")) \$(wc -l < $(q "$file")); fi" <"$DIR/hosts-probe.sh")
  read -r verdict first second <<<"$result"
  if [ "$verdict" = same ]; then
    echo "$first/$first other sites unchanged ($name)"
    exit 0
  fi
  if [ "$attempt" = 1 ]; then sleep "${ENGAZ_HOSTS_RETRY_SECONDS:-30}"; fi
done
echo "FAIL: $first of $second other sites changed ($name); the diff is in $file.diff on the server" >&2
exit 1
```

`infra/server/deploy/nginx-apply.sh`:
```bash
#!/usr/bin/env bash
# Installs this domain's ENGAZ nginx include with SERVER.md's rules: the other sites' statuses, a backup, the new files,
# `nginx -t`, then the reload. Every way out after the backup but the PASS line puts the backup back: a failed
# `nginx -t` (no reload), a failed check after the reload (nginx reloads again), or any command that fails on the way.
#   bash infra/server/deploy/nginx-apply.sh <site.conf>                   the real-IP lines + engaz-locations.conf (M1c-2 Task 10)
#   bash infra/server/deploy/nginx-apply.sh --first-install <site.conf>   only for a domain that never had an ENGAZ include
#   bash infra/server/deploy/nginx-apply.sh --restore <tgz>               a backup this script took, back in place
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
need_site_dir ENGAZ_REMOTE_CONF_DIR
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
MAP=${ENGAZ_NGINX_MAP:-/etc/nginx/conf.d/engaz-upgrade-map.conf}
SSL_CONF="$ENGAZ_REMOTE_CONF_DIR/nginx.ssl.conf_engaz"
PLAIN_CONF="$ENGAZ_REMOTE_CONF_DIR/nginx.conf_engaz"

# The backup's files back in place; the files that did not exist before it (listed in <tgz>.new) go.
restore() {
  remote "set -e; tar xzf $(q "$1") -C /; if [ -s $(q "$1.new") ]; then xargs rm -f < $(q "$1.new"); fi"
}
# note_new <tgz> <path>...: the paths that do not exist now go in <tgz>.new, for the restore above.
note_new() {
  local file=$1 args='' path
  shift
  for path in "$@"; do args="$args $(q "$path")"; done
  remote "for f in$args; do if [ ! -e \"\$f\" ]; then echo \"\$f\"; fi; done > $(q "$file.new")"
}

if [ "${1:-}" = --restore ]; then
  backup_file=${2:-}
  case $backup_file in
    "$BACKUPS"/*-nginx*.tgz) ;;
    *)
      echo 'usage: nginx-apply.sh --restore <a *-nginx*.tgz under the backup folder>' >&2
      exit 2
      ;;
  esac
  # Only a backup of this domain's folder and the map: every file in it is one of those.
  if ! remote "tar tzf $(q "$backup_file") | awk -v c=$(q "${ENGAZ_REMOTE_CONF_DIR#/}/") -v m=$(q "${MAP#/}") 'index(\$0, c) != 1 && \$0 != m { bad = 1 } END { exit bad }'"; then
    echo 'that backup holds files outside this domain folder and the map: nothing restored' >&2
    exit 2
  fi
  # What is there now is kept as well, so the restore itself can be undone (plan review m11). A backup that fails stops
  # here, with nothing changed (plan re-review N2).
  before=$(backup nginx-before-restore "$SSL_CONF" "$PLAIN_CONF" "$MAP") || exit 1
  echo "before the restore: $before"
  note_new "$before" "$SSL_CONF" "$PLAIN_CONF" "$MAP"
  restore "$backup_file"
  # nginx -t fails on the restored files: what was there before the restore goes back, and nothing reloads (plan
  # re-review N6; the same rule as a failed apply).
  if ! remote 'nginx -t'; then
    echo 'nginx -t failed on the restored files: putting back what was there before the restore, no reload' >&2
    restore "$before" || echo "that restore failed too: stop and ask the owner (backup: $before)" >&2
    remote 'nginx -t' || echo 'nginx -t still fails after putting it back: stop and ask the owner' >&2
    echo 'stop and ask the owner: nothing was reloaded' >&2
    exit 1
  fi
  remote 'systemctl reload nginx'
  echo "restored $backup_file"
  exit 0
fi

first=0
if [ "${1:-}" = --first-install ]; then
  first=1
  shift
fi
SITE=${1:-}
if [ -z "$SITE" ] || [ ! -s "$SITE" ]; then
  echo 'usage: nginx-apply.sh [--first-install] <site.conf> | --restore <tgz>' >&2
  exit 2
fi
# M0 left this domain's ENGAZ include there; a folder without one is not the folder to change (plan review I2).
if [ "$first" = 0 ] && ! remote "test -f $(q "$SSL_CONF")"; then
  echo 'no nginx.ssl.conf_engaz in ENGAZ_REMOTE_CONF_DIR: is it this domain folder? (--first-install is for a domain that never had ENGAZ)' >&2
  exit 2
fi

bash "$DIR/hosts.sh" snapshot before-nginx
# A backup that fails stops here: nothing was copied and nothing was reloaded (plan re-review N2).
backup_file=$(backup nginx "$SSL_CONF" "$PLAIN_CONF" "$MAP") || exit 1
reloaded=0
finished=0
why='a step failed after the backup'
put_back() {
  local status=$?
  set +e
  if [ "$finished" = 1 ]; then return; fi
  if [ "$reloaded" = 1 ]; then
    echo "$why: putting the backup back, then reloading" >&2
    restore "$backup_file" || echo "the restore failed: stop and ask the owner (backup: $backup_file)" >&2
    if ! { remote 'nginx -t' && remote 'systemctl reload nginx'; }; then echo 'nginx did not take the restored files: stop and ask the owner' >&2; fi
  else
    echo "$why: putting the backup back, no reload" >&2
    restore "$backup_file" || echo "the restore failed: stop and ask the owner (backup: $backup_file)" >&2
    remote 'nginx -t' || echo 'nginx -t still fails after the restore: stop and ask the owner' >&2
  fi
  exit "$((status == 0 ? 1 : status))"
}
# From here on (plan review m5).
trap put_back EXIT

note_new "$backup_file" "$SSL_CONF" "$PLAIN_CONF" "$MAP"
incoming="$BACKUPS/incoming-$(stamp)"
remote "mkdir -p $(q "$incoming")"
copy_to "$SITE" "$incoming/site.conf"
copy_to "$ROOT/infra/server/nginx/engaz-upgrade-map.conf" "$incoming/map.conf"
remote "install -m 0644 $(q "$incoming/site.conf") $(q "$SSL_CONF") && install -m 0644 $(q "$incoming/site.conf") $(q "$PLAIN_CONF") && install -m 0644 $(q "$incoming/map.conf") $(q "$MAP") && rm -rf $(q "${incoming:?}")"

if ! remote 'nginx -t'; then
  why='nginx -t failed'
  exit 1
fi
remote 'systemctl reload nginx'
reloaded=1

ok=1
curl -fsS -m 20 -o /dev/null "$ENGAZ_PUBLIC_URL/api/health" || ok=0
curl -fsS -m 20 -o /dev/null "$ENGAZ_PUBLIC_URL/powersync/probes/liveness" || ok=0
bash "$DIR/hosts.sh" compare before-nginx || ok=0
if [ "$ok" = 0 ]; then
  why='a check failed after the reload'
  exit 1
fi
finished=1
echo "PASS nginx applied (backup: $backup_file)"
```

```bash
chmod +x infra/server/deploy/{run,backup,hosts,nginx-apply}.sh
```

- [ ] **Step 4: شغّل الاختبارات**

Run:
```bash
pnpm --filter @engaz/ops test && pnpm lint && pnpm typecheck
for f in infra/server/deploy/*.sh; do bash -n "$f" || echo "SYNTAX $f"; done
```
Expected: ops `23 passed` (13 من M1c-1 + 10)؛ الـ lint والـ typecheck نضاف؛ ومفيش سطر `SYNTAX`.

- [ ] **Step 5: فحص الريبو public وCommit**

Run (فحص Global Constraints) وبعدين:
```bash
git add infra/server/deploy tools/ops/test/fake-server.ts tools/ops/test/deploy.test.ts
git commit -m "feat(infra): deploy scripts part 1: SSH key checks, this domain's folders only, backups, other-site checks, nginx that rolls back on any failure"
git push -u origin m1c2-deploy-packaging
```

---

### Task 2: أدوات النشر (2 من 2): الكود بالـ commit بالظبط، والويب والملفات من غير ما فولدر الويب يتلمس، والـ tunnel، والـ volumes، وتجربة الاسترجاع الشهرية

**Files:**
- Create: `infra/server/deploy/push-code.sh`، `publish.sh`، `tunnel.sh`، `volumes-remote.sh`
- Create: `infra/server/stack.sh`، `infra/server/cron/engaz-restore-drill`، `infra/server/web-files.htaccess`
- Create: `tools/ops/test/publish.test.ts`
- Modify: `infra/server/web.htaccess` (أول سطر بس)

**Interfaces:**
- Consumes: `lib.sh` و`fake-server.ts` (Task 1)؛ `infra/server/docker-compose.yaml` و`make-env.sh` و`postgres/restore-drill.sh` و`packages/db/sql/server-roles.sql` (M1c-1 Tasks 3 و14 و15)؛ `infra/server/web.htaccess` و`robots.txt` (اتنقلوا من `infra/staging/` في M1c-1 Task 14).
- Produces (نفس قواعد البيئة بتاعة Task 1؛ و`publish.sh` بيحتاج كمان `ENGAZ_REMOTE_WEB_ROOT` و`ENGAZ_REMOTE_WEB_OWNER` و`ENGAZ_PUBLIC_URL`):
  - `push-code.sh [--dry-run]`: الـ commit `HEAD` بالظبط (`git archive`) لـ `<app-dir>/repo/`، فمفيش ملف محلي ولا متجاهل في git بيخرج من الجهاز، والسيرفر بيبني نفس الشجرة اللي الـ CI بيبنيها؛ من غير أي `.env` في أي اتجاه (rsync مابيمسحش ملف متستثني)؛ بيرفض شجرة فيها تغييرات مش متسجلة. `--dry-run` بيطبع اللي هيتمسح وعدد اللي هيتبعت، ومابيغيّرش حاجة.
  - `publish.sh web [--first-publish] <dir>`، `desktop <dir>`، `android <file.apk>`، `restore <tgz>`، `remove desktop|android/<file.apk>`: بيرفض فولدر ويب مش بتاع الدومين قبل أي اتصال. **كل النوعات** (الويب، والديسكتوب، وandroid، وrestore، وremove) بتشتغل بس في فولدر `.htaccess` بتاعه أوله `# ENGAZ web root` (العلامة)، والاستثناء الوحيد `web --first-publish`: فـ `desktop` و`android` و`restore` و`remove` بيرفضوا (exit 2) أي فولدر ENGAZ ماكانش نشر فيه الويب، حتى لو فولدر nginx بتاع نفس الدومين اتحط غلط مكان فولدر الويب في `deploy.env` (وده بيعدّي فحص اسم الدومين)؛ وأي باك أب بيفشل بيوقف السكريبت بـ 1 من غير ما حاجة تتغيّر؛ باك أب الويب من غير `desktop/` و`android/` و`.well-known/`؛ dry run بيعدّ الملفات اللي هتتمسح؛ rsync بـ `-rlt` (مش `-a`)؛ فولدر الويب نفسه بيفضل بصاحبه وجروبه وصلاحياته (بتتقرا وقت التشغيل ومابتتكتبش في الريبو)، واللي جواه بس بيتغيّر صاحبه للـ web owner ما عدا `.well-known/`. الديسكتوب بيرفع `latest.yml` في الآخر. `restore` بياخد بس tgz تحت فولدر الباك أب كل ملفاته جوه فولدر الويب، وبياخد باك أب للي موجود الأول (من غير `desktop/` و`android/` لو الـ tgz مافيهوش واحد منهم). `remove` بيشيل `desktop/` أو APK واحد بعد باك أب.
  - `tunnel.sh open <local-port> <server-port>` و`close <pid>`: tunnel لـ Uptime Kuma من غير ControlMaster؛ بيرفض بورت محلي مستخدم، وبيتأكد إن ssh لسه شغال.
  - `volumes-remote.sh save|restore <project> <dir>` (بيشتغل على السيرفر بـ `bash -s`): نسخة باردة من الـ volumes `pg_data` و`pg_storage_data` ورجوعها.
  - `infra/server/stack.sh` (على السيرفر): `docker compose -p "${ENGAZ_PROJECT:-engaz-staging}" -f infra/server/docker-compose.yaml --env-file "$ENGAZ_ENV_FILE" ...`، و`psql '<sql>'` بصاحب الداتابيز، و`roles`.
  - `infra/server/cron/engaz-restore-drill`: سطر cron لتجربة الاسترجاع الشهرية (Task 12 بيركّبه): repo1، وrepo2 كمان من ساعة ما يتعرّف (`PGBACKREST_REPO2_TYPE`)، وبعد ما الاتنين يعدّوا نبضة واحدة بـ `curl -K /opt/engaz-staging/drill-push.curlrc` (ملف 600). الملف ده نفسه مافيهوش توكن.
  - `infra/server/web.htaccess`: أول سطر العلامة `# ENGAZ web root: ...` (Task 3 بيكمّل الملف ويسيب السطر ده أول سطر)؛ و`infra/server/web-files.htaccess` لفولدرات `desktop/` و`android/`: ملف مش موجود = 404، مش `index.html`.
  - ops: 23 → 34.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`tools/ops/test/publish.test.ts`:
```ts
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanupServers, fakeServer, REPO, run, type Server, write } from './fake-server';

afterEach(cleanupServers);

const GIT = ['-c', 'init.defaultBranch=main', '-c', 'user.name=engaz-test', '-c', 'user.email=test@engaz.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const engazHtaccess = (): string => readFileSync(path.join(REPO, 'infra/server/web.htaccess'), 'utf8');

/** A web root as Task 11 finds it: an earlier ENGAZ publish, the installers, the panel's .well-known/, mode 751. */
function publishedWebRoot(server: Server): void {
  for (const file of ['index.html', 'old.js', 'desktop/latest.yml', 'android/engaz-0.1.0.apk', '.well-known/acme-challenge/t']) write(path.join(server.web, file), 'before');
  write(path.join(server.web, '.htaccess'), engazHtaccess());
  chmodSync(server.web, 0o751);
}

function webExport(server: Server, content: string): string {
  const dist = path.join(server.root, `dist-${content.replace(/\W/g, '')}`);
  write(path.join(dist, 'index.html'), content);
  return dist;
}

const backupIn = (stdout: string): string => /backup: (\S+)\)/.exec(stdout)?.[1] ?? '';

// Each case starts a few shells and a real rsync: more than the 5-second default on a busy CI runner.
describe('deploy scripts (M1c-2): code, web, installers and the drill with SERVER.md rules, on a fake server', { timeout: 30_000 }, () => {
  it('every script refuses to start without the server values, before any connection', () => {
    const server = fakeServer();
    for (const script of ['push-code.sh', 'publish.sh', 'tunnel.sh']) {
      const result = run(server, script, ['x', 'y'], { ENGAZ_SERVER: '', ENGAZ_SSH_KEY: '' });
      expect(result.status, script).toBe(2);
      expect(result.stderr, script).toContain('missing ENGAZ_SERVER');
    }
    expect(server.log()).toEqual([]);
  });

  it('code: exactly the committed tree goes; git-ignored files never leave; the server secrets stay; a dry run changes nothing', () => {
    const server = fakeServer();
    const home = path.join(server.root, 'home');
    write(path.join(home, '.ssh', 'some_key'), 'not a real key');
    const source = path.join(server.root, 'source');
    const committed: Record<string, string> = {
      '.gitignore': '.env\n.env.*\n!.env.example\nnode_modules/\ndist/\nSERVER.md\n.superpowers/\ne2e/out/\napps/app/.expo/\ntools/admin/*.local.json\n',
      'apps/api/src/server.ts': 'code',
      'infra/server/.env.example': 'X=generate-me',
      'docs/plan.md': 'plan',
    };
    const ignored: Record<string, string> = {
      '.env': 'LOCAL=1',
      'infra/server/.env': 'SECRET=1',
      'SERVER.md': 'server facts',
      '.superpowers/notes.md': 'notes',
      'node_modules/m/index.js': 'm',
      'e2e/out/owner.local.json': '{}',
      'apps/app/.expo/settings.json': '{}',
      'apps/app/dist/index.html': 'web',
      'tools/admin/demo-plan.local.json': '{"users":[]}',
    };
    for (const [file, content] of Object.entries({ ...committed, ...ignored })) write(path.join(source, file), content);
    const git = (...args: string[]) => execFileSync('git', [...GIT, ...args], { cwd: source, env: { ...process.env, HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, encoding: 'utf8' });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'the tree to push');
    const target = path.join(server.root, 'app', 'repo');
    for (const [file, content] of Object.entries({ 'infra/staging/.env': 'M0 secrets', 'infra/staging/docker-compose.yaml': 'old', 'old.ts': 'old' })) {
      write(path.join(target, file), content);
    }
    const extra = { ENGAZ_PUSH_SOURCE: source, ENGAZ_SSH_KEY: '~/.ssh/some_key', HOME: home };

    const dry = run(server, 'push-code.sh', ['--dry-run'], extra);
    expect(dry.status, dry.stderr).toBe(0);
    expect(dry.stdout).toMatch(/^\*deleting +old\.ts$/m);
    expect(dry.stdout).toContain('to delete; nothing changed');
    expect(dry.stdout).not.toContain('infra/staging/.env');
    expect(readFileSync(path.join(target, 'old.ts'), 'utf8')).toBe('old');

    const result = run(server, 'push-code.sh', [], extra);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/^pushed [0-9a-f]{12} to /m);
    for (const [file, content] of Object.entries(committed)) expect(readFileSync(path.join(target, file), 'utf8'), file).toBe(content);
    expect(readFileSync(path.join(target, 'infra/staging/.env'), 'utf8')).toBe('M0 secrets');
    for (const gone of ['infra/staging/docker-compose.yaml', 'old.ts', ...Object.keys(ignored)]) expect(existsSync(path.join(target, gone)), gone).toBe(false);
    const rsyncSsh = server.log().filter((line) => line.startsWith('rsync-e '));
    expect(rsyncSsh.length).toBeGreaterThan(0);
    for (const line of rsyncSsh) expect(line).toBe(`rsync-e ssh -i ${path.join(home, '.ssh', 'some_key')} -o BatchMode=yes -o IdentitiesOnly=yes -o ControlMaster=no -o ControlPath=none`);

    write(path.join(source, 'apps/api/src/server.ts'), 'changed, not committed');
    const dirty = run(server, 'push-code.sh', [], extra);
    expect(dirty.status).toBe(2);
    expect(dirty.stderr).toContain('changes that are not committed');
  });

  it("web: refuses another domain's web root, and one without the ENGAZ .htaccess unless --first-publish", () => {
    const server = fakeServer();
    const dist = webExport(server, 'new app');
    const other = run(server, 'publish.sh', ['web', dist], { ENGAZ_REMOTE_WEB_ROOT: path.join(server.root, 'web', 'other.test', 'public') });
    expect(other.status).toBe(2);
    expect(other.stderr).toContain('ENGAZ_REMOTE_WEB_ROOT is not a folder of site.test');
    // A URL with no host would let every folder through (re-review N8).
    const noHost = run(server, 'publish.sh', ['web', dist], { ENGAZ_PUBLIC_URL: 'https://', ENGAZ_REMOTE_WEB_ROOT: path.join(server.root, 'web', 'other.test', 'public') });
    expect(noHost.status).toBe(2);
    expect(noHost.stderr).toContain('ENGAZ_PUBLIC_URL has no host');
    expect(server.log()).toEqual([]);
    write(path.join(server.web, 'index.html'), 'the panel page');
    const plain = run(server, 'publish.sh', ['web', dist]);
    expect(plain.status).toBe(2);
    expect(plain.stderr).toContain('the web root has no ENGAZ .htaccess');
    expect(readFileSync(path.join(server.web, 'index.html'), 'utf8')).toBe('the panel page');
    expect(server.log().some((line) => line.includes('tar czf') || line.startsWith('rsync'))).toBe(false);
    const first = run(server, 'publish.sh', ['web', '--first-publish', dist]);
    expect(first.status, first.stderr).toBe(0);
    expect(readFileSync(path.join(server.web, 'index.html'), 'utf8')).toBe('new app');
    expect(readFileSync(path.join(server.web, '.htaccess'), 'utf8').split('\n')[0]).toMatch(/^# ENGAZ web root/);
  });

  it('web: a backup without the installers, a dry-run count, then the export; desktop/, android/ and .well-known/ stay; the folder keeps its owner, group and mode', () => {
    const server = fakeServer();
    publishedWebRoot(server);
    const result = run(server, 'publish.sh', ['web', webExport(server, 'new app')]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('dry run: 1 old files go');
    expect(readFileSync(path.join(server.web, 'index.html'), 'utf8')).toBe('new app');
    expect(existsSync(path.join(server.web, 'old.js'))).toBe(false);
    for (const kept of ['desktop/latest.yml', 'android/engaz-0.1.0.apk', '.well-known/acme-challenge/t']) expect(readFileSync(path.join(server.web, kept), 'utf8')).toBe('before');
    expect(readFileSync(path.join(server.web, '.htaccess'), 'utf8')).toBe(engazHtaccess());
    expect(readFileSync(path.join(server.web, 'robots.txt'), 'utf8')).toBe(readFileSync(path.join(REPO, 'infra/server/robots.txt'), 'utf8'));
    const log = server.log();
    expect(log.findIndex((line) => line.startsWith('ssh ') && line.includes('tar czf'))).toBeLessThan(log.findIndex((line) => line.startsWith('rsync ')));
    // rsync -a would copy the owner, group and mode of the export's files: -rlt and nothing of -a, -p, -o, -g (re-review N10).
    const rsyncs = log.filter((line) => line.startsWith('rsync '));
    expect(rsyncs).toHaveLength(2);
    for (const line of rsyncs) {
      expect(line.startsWith('rsync -rltz '), line).toBe(true);
      expect(line).not.toMatch(/ -[a-z]*[apog][a-z]*(?= |$)/);
    }
    const members = execFileSync('tar', ['tzf', backupIn(result.stdout)], { encoding: 'utf8' });
    expect(members).toContain('public/old.js');
    expect(members).not.toMatch(/desktop|android|well-known/);
    expect(statSync(server.web).mode & 0o777).toBe(0o751);
    const chowns = log.filter((line) => line.startsWith('chown '));
    expect(chowns[0]).toMatch(/^chown -R web-owner:web-owner /);
    expect(chowns[0]).toContain(path.join(server.web, 'index.html'));
    expect(chowns.join('\n')).not.toContain('.well-known');
    expect(chowns.some((line) => line.startsWith('chown -R') && line.split(' ').includes(server.web))).toBe(false);
    expect(chowns.at(-1)).toMatch(/^chown \S+:\S+ \S+$/);
    expect(chowns.at(-1)?.endsWith(` ${server.web}`)).toBe(true);
    expect(chowns.at(-1)).not.toContain('web-owner');
  });

  it('desktop: the installer, then latest.yml last; android: one APK; both folders answer 404 for a missing file', () => {
    const server = fakeServer();
    // Task 11 has published the web before any installer: the web root has the ENGAZ .htaccess.
    write(path.join(server.web, '.htaccess'), engazHtaccess());
    const feed = path.join(server.root, 'feed');
    for (const [file, content] of Object.entries({ 'ENGAZ-Setup-0.1.0.exe': 'exe', 'ENGAZ-Setup-0.1.0.exe.blockmap': 'map', 'latest.yml': 'version: 0.1.0\n' })) write(path.join(feed, file), content);
    const desktop = run(server, 'publish.sh', ['desktop', feed]);
    expect(desktop.status, desktop.stderr).toBe(0);
    for (const file of ['ENGAZ-Setup-0.1.0.exe', 'ENGAZ-Setup-0.1.0.exe.blockmap', 'latest.yml']) expect(existsSync(path.join(server.web, 'desktop', file)), file).toBe(true);
    const rsyncs = server.log().filter((line) => line.startsWith('rsync '));
    expect(rsyncs[0]).toContain('--exclude=latest.yml');
    expect(rsyncs.at(-1)).toContain(`${path.join(feed, 'latest.yml')} ${path.join(server.web, 'desktop', 'latest.yml')}`);
    const apk = path.join(server.root, 'engaz-0.1.0.apk');
    write(apk, 'apk');
    const android = run(server, 'publish.sh', ['android', apk]);
    expect(android.status, android.stderr).toBe(0);
    expect(readFileSync(path.join(server.web, 'android', 'engaz-0.1.0.apk'), 'utf8')).toBe('apk');
    const notFound = readFileSync(path.join(REPO, 'infra/server/web-files.htaccess'), 'utf8');
    for (const dir of ['desktop', 'android']) expect(readFileSync(path.join(server.web, dir, '.htaccess'), 'utf8')).toBe(notFound);
    expect(run(server, 'publish.sh', ['android', path.join(server.root, 'engaz.zip')]).status).toBe(2);
  });

  it('restore and remove: what is there is kept first; only a backup of this web root; remove takes desktop or one APK only', () => {
    const server = fakeServer();
    publishedWebRoot(server);
    const published = run(server, 'publish.sh', ['web', webExport(server, 'new app')]);
    expect(published.status, published.stderr).toBe(0);
    const restored = run(server, 'publish.sh', ['restore', backupIn(published.stdout)]);
    expect(restored.status, restored.stderr).toBe(0);
    expect(readFileSync(path.join(server.web, 'index.html'), 'utf8')).toBe('before');
    const before = /what was there before: (\S+)\)/.exec(restored.stdout)?.[1] ?? '';
    expect(execFileSync('tar', ['xzOf', before, `${server.web.slice(1)}/index.html`], { encoding: 'utf8' })).toBe('new app');
    // The backup restored here holds no installer folder, so the copy of what was there leaves them out (re-review N10).
    expect(execFileSync('tar', ['tzf', before], { encoding: 'utf8' })).not.toMatch(/desktop|android/);
    const foreign = path.join(server.root, 'backups', 'engaz', 'foreign.tgz');
    execFileSync('tar', ['czf', foreign, '-C', '/', server.conf.slice(1)]);
    const refused = run(server, 'publish.sh', ['restore', foreign]);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('outside the web root');
    expect(run(server, 'publish.sh', ['restore', path.join(server.root, 'elsewhere.tgz')]).status).toBe(2);
    const removed = run(server, 'publish.sh', ['remove', 'desktop']);
    expect(removed.status, removed.stderr).toBe(0);
    expect(existsSync(path.join(server.web, 'desktop'))).toBe(false);
    expect(execFileSync('tar', ['tzf', backupIn(removed.stdout)], { encoding: 'utf8' })).toContain('desktop/latest.yml');
    // A backup that holds desktop/ puts it back, and the next restore of it keeps the folder that is there (but not android/).
    const desktopBack = run(server, 'publish.sh', ['restore', backupIn(removed.stdout)]);
    expect(desktopBack.status, desktopBack.stderr).toBe(0);
    expect(readFileSync(path.join(server.web, 'desktop', 'latest.yml'), 'utf8')).toBe('before');
    const desktopAgain = run(server, 'publish.sh', ['restore', backupIn(removed.stdout)]);
    expect(desktopAgain.status, desktopAgain.stderr).toBe(0);
    const keptFirst = execFileSync('tar', ['tzf', /what was there before: (\S+)\)/.exec(desktopAgain.stdout)?.[1] ?? ''], { encoding: 'utf8' });
    expect(keptFirst).toContain('desktop/latest.yml');
    expect(keptFirst).not.toContain('android');
    for (const bad of ['index.html', 'android/../index.apk', 'android']) expect(run(server, 'publish.sh', ['remove', bad]).status, bad).toBe(2);
    expect(existsSync(path.join(server.web, 'index.html'))).toBe(true);
  });

  it('desktop, android, restore and remove refuse a folder that is not this domain web root: the conf folder in its place changes nothing', () => {
    const server = fakeServer();
    write(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'include\n');
    const feed = path.join(server.root, 'feed');
    write(path.join(feed, 'latest.yml'), 'version: 0.1.0\n');
    const apk = path.join(server.root, 'engaz-0.1.0.apk');
    write(apk, 'apk');
    const tgz = path.join(server.root, 'backups', 'engaz', 'web.tgz');
    write(tgz, 'not read: the refusal comes first');
    // The two folders swapped in deploy.env: both pass the site-name check, only the missing marker tells them apart.
    const swapped = { ENGAZ_REMOTE_WEB_ROOT: server.conf, ENGAZ_REMOTE_CONF_DIR: server.web };
    for (const args of [['desktop', feed], ['android', apk], ['restore', tgz], ['remove', 'desktop']]) {
      const result = run(server, 'publish.sh', args, swapped);
      expect(result.status, args[0]).toBe(2);
      expect(result.stderr, args[0]).toContain('the web root has no ENGAZ .htaccess');
    }
    expect(readFileSync(path.join(server.conf, 'nginx.ssl.conf_engaz'), 'utf8')).toBe('include\n');
    for (const dir of ['desktop', 'android']) expect(existsSync(path.join(server.conf, dir)), dir).toBe(false);
    expect(server.log().some((line) => /chown|tar czf|rm -rf/.test(line) || line.startsWith('rsync') || line.startsWith('scp '))).toBe(false);
    // The same folder for both (or one inside the other) is refused before any connection.
    const logged = server.log().length;
    const same = run(server, 'publish.sh', ['desktop', feed], { ENGAZ_REMOTE_WEB_ROOT: server.conf });
    expect(same.status).toBe(2);
    expect(same.stderr).toContain('the same folder or one is inside the other');
    expect(server.log()).toHaveLength(logged);
  });

  it('a backup that fails stops every publish, restore and remove: the web root stays exactly as it was', () => {
    const server = fakeServer();
    publishedWebRoot(server);
    const feed = path.join(server.root, 'feed');
    write(path.join(feed, 'latest.yml'), 'version: 0.2.0\n');
    const apk = path.join(server.root, 'engaz-0.2.0.apk');
    write(apk, 'apk');
    const tgz = path.join(server.root, 'backups', 'engaz', 'web.tgz');
    write(path.join(server.root, 'backups', 'engaz', '.keep'), '');
    execFileSync('tar', ['czf', tgz, '-C', '/', server.web.slice(1)]);
    for (const args of [['web', webExport(server, 'new app')], ['desktop', feed], ['android', apk], ['restore', tgz], ['remove', 'desktop']]) {
      const result = run(server, 'publish.sh', args, { FAKE_TAR_FAIL: '1' });
      expect(result.status, args[0]).toBe(1);
      expect(result.stderr, args[0]).toContain('backup failed: nothing changed');
    }
    expect(readFileSync(path.join(server.web, 'index.html'), 'utf8')).toBe('before');
    expect(existsSync(path.join(server.web, 'old.js'))).toBe(true);
    expect(readFileSync(path.join(server.web, 'desktop', 'latest.yml'), 'utf8')).toBe('before');
    expect(existsSync(path.join(server.web, 'android', 'engaz-0.2.0.apk'))).toBe(false);
    expect(server.log().some((line) => /chown|rm -rf|tar xzf/.test(line) || line.startsWith('rsync') || line.startsWith('scp '))).toBe(false);
  });

  it('tunnel: a local port already in use is refused before ssh starts', async () => {
    const server = fakeServer();
    const busy = createServer();
    await new Promise<void>((resolve) => busy.listen(0, '127.0.0.1', resolve));
    const address = busy.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    try {
      const result = run(server, 'tunnel.sh', ['open', String(port), '3410']);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`local port ${port} is already in use`);
      expect(server.log().some((line) => line.startsWith('ssh '))).toBe(false);
    } finally {
      busy.close();
    }
  });

  it('the monthly drill: repo1, repo2 only once it exists, then one heartbeat from the 600 file; a failed drill sends none', () => {
    const server = fakeServer();
    const app = path.join(server.root, 'app');
    write(path.join(app, 'repo/infra/server/postgres/restore-drill.sh'), 'echo "drill $1 repo$2" >>"$FAKE_LOG"\n[ "$2" != "${FAKE_DRILL_FAIL:-none}" ]\n');
    write(path.join(app, 'server.env.pgbackrest'), 'PGBACKREST_REPO1_CIPHER_PASS=x\n');
    const cron = readFileSync(path.join(REPO, 'infra/server/cron/engaz-restore-drill'), 'utf8');
    expect(cron).not.toMatch(/api\/push|@PUSH_URL@/);
    const line = cron.split('\n').find((entry) => entry.startsWith('5 3 1 * * @USER@ ')) ?? '';
    const command = line.replace('5 3 1 * * @USER@ ', '').replaceAll('/opt/engaz-staging', app);
    const drill = (extra: NodeJS.ProcessEnv = {}) => spawnSync('bash', ['-c', command], { env: { ...server.env, ...extra }, encoding: 'utf8' });
    const steps = () => server.log().filter((entry) => entry.startsWith('drill ') || entry.startsWith('curl '));
    expect(drill().status).toBe(0);
    expect(steps()).toEqual(['drill engaz-staging repo1', `curl ${path.join(app, 'drill-push.curlrc')}`]);
    write(path.join(app, 'server.env.pgbackrest'), 'PGBACKREST_REPO1_CIPHER_PASS=x\nPGBACKREST_REPO2_TYPE=s3\n');
    expect(drill().status).toBe(0);
    expect(steps().slice(2)).toEqual(['drill engaz-staging repo1', 'drill engaz-staging repo2', `curl ${path.join(app, 'drill-push.curlrc')}`]);
    expect(drill({ FAKE_DRILL_FAIL: '2' }).status).not.toBe(0);
    expect(steps().slice(5)).toEqual(['drill engaz-staging repo1', 'drill engaz-staging repo2']);
  });

  it('stack.sh: the project and its .env for compose, psql as the owner, and no secret on a command line', () => {
    const server = fakeServer();
    const envFile = path.join(server.root, 'server.env');
    write(envFile, 'PG_USER=engaz\nPG_PASSWORD=owner-secret-value\nPG_DB=engaz\n');
    const result = spawnSync('bash', [path.join(REPO, 'infra/server/stack.sh'), 'psql', 'select 1'], { env: { ...server.env, ENGAZ_ENV_FILE: envFile }, encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
    expect(server.log()).toEqual([
      `docker compose -p engaz-staging -f ${path.join(REPO, 'infra/server/docker-compose.yaml')} --env-file ${envFile} exec -T pg-db psql -v ON_ERROR_STOP=1 -U engaz -d engaz -tA -c select 1`,
    ]);
    expect(server.log().join('\n')).not.toContain('owner-secret-value');
  });
});
```

Run: `pnpm --filter @engaz/ops test`
Expected: FAIL: الـ 11 الجداد بيقعوا (السكريبتات وملف الـ cron مش موجودين)، والـ 20 اللي قبلهم بيعدّوا.

- [ ] **Step 2: اكتب السكريبتات والملفات**

`infra/server/deploy/push-code.sh`:
```bash
#!/usr/bin/env bash
# The repo to <app-dir>/repo on the server: exactly the files of the commit HEAD (git archive), so no local or
# git-ignored file can travel, and the server builds the same tree as CI, with the same .dockerignore (plan review I6).
# The server's secrets are never touched: every .env file is excluded, and rsync never deletes an excluded file.
#   bash infra/server/deploy/push-code.sh --dry-run    what would change on the server, nothing changes (M0 did this first)
#   bash infra/server/deploy/push-code.sh
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
# ENGAZ_PUSH_SOURCE exists for the tests only: another git repository to push.
SOURCE=${ENGAZ_PUSH_SOURCE:-$ROOT}
dry=0
case ${1:-} in
  '') ;;
  --dry-run) dry=1 ;;
  *)
    echo 'usage: push-code.sh [--dry-run]' >&2
    exit 2
    ;;
esac
if [ -n "$(git -C "$SOURCE" status --porcelain)" ]; then
  echo 'the tree has changes that are not committed: commit and push them first (the server runs a commit)' >&2
  exit 2
fi
tree=$(mktemp -d)
trap 'rm -rf "$tree"' EXIT
git -C "$SOURCE" archive --format=tar HEAD | tar -x -C "$tree"
RULES=(
  --include='.env.example'
  --exclude='.env' --exclude='.env.*' --exclude='*.env' --exclude='*.env.pgbackrest'
  --exclude='*.pem' --exclude='*.key' --exclude='*.p12'
)
target="$ENGAZ_REMOTE_APP_DIR/repo/"
if [ "$dry" = 1 ]; then
  plan=$(rsync -rlptz --delete --dry-run --itemize-changes "${RULES[@]}" -e "$RSYNC_SSH" "$tree/" "$ENGAZ_SERVER:$target")
  printf '%s\n' "$plan" | grep '^\*deleting' || true
  echo "dry run: $(printf '%s\n' "$plan" | grep -c '^[<>]f' || true) files to send, $(printf '%s\n' "$plan" | grep -c '^\*deleting' || true) to delete; nothing changed"
  exit 0
fi
remote "mkdir -p $(q "$target")"
# -rlpt, not -a: the files the server already has keep their owner.
rsync -rlptz --delete "${RULES[@]}" -e "$RSYNC_SSH" "$tree/" "$ENGAZ_SERVER:$target"
echo "pushed $(git -C "$SOURCE" rev-parse --short=12 HEAD) to $target"
```

`infra/server/deploy/publish.sh`:
```bash
#!/usr/bin/env bash
# Publishes into the domain's web root on the server, after a backup of what it replaces (SERVER.md rule 1).
#   publish.sh web [--first-publish] <dir>   the web export with .htaccess and robots.txt from infra/server; desktop/,
#                                            android/ and .well-known/ stay as they are
#   publish.sh desktop <dir>                 the installer and its blockmap, then latest.yml last (no client reads half a feed)
#   publish.sh android <file.apk>            one APK into android/
#   publish.sh restore <tgz>                 a backup this script took, back in place (what is there is kept first)
#   publish.sh remove desktop|android/<file.apk>   undoes a desktop or APK publish (after a backup)
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
need_env ENGAZ_REMOTE_WEB_OWNER
need_site_dir ENGAZ_REMOTE_WEB_ROOT
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
WEB=$ENGAZ_REMOTE_WEB_ROOT
# The first line of infra/server/web.htaccess. A web root whose .htaccess starts with it is ENGAZ's (plan review I2).
MARK='# ENGAZ web root'
# Every kind but the very first web publish needs it: desktop, android, restore and remove all write or delete in the
# folder, and a folder without the marker is not known to be this domain's web root (plan re-review N5). $1 is the hint.
need_marker() {
  if ! remote "head -n 1 $(q "$WEB/.htaccess") 2>/dev/null | grep -q $(q "^$MARK")"; then
    echo "the web root has no ENGAZ .htaccess (first line: $MARK): is ENGAZ_REMOTE_WEB_ROOT this domain's web root? $1" >&2
    exit 2
  fi
}
NEEDS_WEB='(only a web root ENGAZ already published the web to takes this: publish the web first)'
usage() {
  sed -n '3,8p' "$0" >&2
  exit 2
}
kind=${1:-}
[ -n "$kind" ] || usage
shift
first=0
if [ "$kind" = web ] && [ "${1:-}" = --first-publish ]; then
  first=1
  shift
fi
src=${1:-}
[ -n "$src" ] || usage

# The web root folder itself keeps the owner, group and mode the panel gave it: the web server reads through that group
# (M0 report, Step 7). They are read just before a change and put back after it; only what is inside goes to the web
# owner, and .well-known/ stays the panel's (plan review I4). Nothing about them is written in the repo.
ROOT_STATE=''
remember_root() { ROOT_STATE=$(remote "stat -c '%U:%G %a' $(q "$WEB")"); }
own() {
  remote "find $(q "$WEB") -mindepth 1 -maxdepth 1 ! -name .well-known -exec chown -R $(q "$ENGAZ_REMOTE_WEB_OWNER:$ENGAZ_REMOTE_WEB_OWNER") {} + && chown $(q "${ROOT_STATE% *}") $(q "$WEB") && chmod $(q "${ROOT_STATE#* }") $(q "$WEB")"
}

case $kind in
  web)
    test -s "$src/index.html" || { echo "no web export in $src (index.html)" >&2; exit 2; }
    if [ "$first" = 0 ]; then need_marker '(--first-publish is for a web root ENGAZ never published to)'; fi
    stage=$(mktemp -d)
    trap 'rm -rf "$stage"' EXIT
    cp -R "$src/." "$stage/"
    cp "$ROOT/infra/server/web.htaccess" "$stage/.htaccess"
    cp "$ROOT/infra/server/robots.txt" "$stage/robots.txt"
    remember_root
    # desktop/ and android/ hold the installers (about 100 MB each) and have backups of their own; .well-known/ is the
    # panel's. A restore of this backup therefore never touches the desktop feed (plan review m11).
    file=$(backup web --exclude "$WEB/desktop" --exclude "$WEB/android" --exclude "$WEB/.well-known" "$WEB") || exit 1
    RULES=(--delete --exclude='/desktop/' --exclude='/android/' --exclude='/.well-known/')
    # -rlt, not -a: the folder and the files already there keep their owner, group and mode.
    plan=$(rsync -rltz --dry-run --itemize-changes "${RULES[@]}" -e "$RSYNC_SSH" "$stage/" "$ENGAZ_SERVER:$WEB/")
    echo "dry run: $(printf '%s\n' "$plan" | grep -c '^\*deleting' || true) old files go"
    rsync -rltz "${RULES[@]}" -e "$RSYNC_SSH" "$stage/" "$ENGAZ_SERVER:$WEB/"
    ;;
  desktop)
    test -s "$src/latest.yml" || { echo "no latest.yml in $src" >&2; exit 2; }
    need_marker "$NEEDS_WEB"
    remember_root
    file=$(backup desktop "$WEB/desktop") || exit 1
    remote "mkdir -p $(q "$WEB/desktop")"
    copy_to "$ROOT/infra/server/web-files.htaccess" "$WEB/desktop/.htaccess"
    rsync -rltz --exclude='latest.yml' -e "$RSYNC_SSH" "$src/" "$ENGAZ_SERVER:$WEB/desktop/"
    rsync -rltz -e "$RSYNC_SSH" "$src/latest.yml" "$ENGAZ_SERVER:$WEB/desktop/latest.yml"
    ;;
  android)
    case $src in
      *.apk) ;;
      *) echo 'publish.sh android needs an .apk file' >&2; exit 2 ;;
    esac
    test -s "$src" || { echo "no such file: $src" >&2; exit 2; }
    need_marker "$NEEDS_WEB"
    remember_root
    file=$(backup android "$WEB/android") || exit 1
    remote "mkdir -p $(q "$WEB/android")"
    copy_to "$ROOT/infra/server/web-files.htaccess" "$WEB/android/.htaccess"
    rsync -rltz -e "$RSYNC_SSH" "$src" "$ENGAZ_SERVER:$WEB/android/"
    ;;
  restore)
    case $src in
      "$BACKUPS"/*.tgz) ;;
      *) echo 'publish.sh restore takes a .tgz this script took, under the backup folder' >&2; exit 2 ;;
    esac
    need_marker "$NEEDS_WEB"
    # Only a backup of this web root: every file in it is inside the web root.
    if ! remote "tar tzf $(q "$src") | awk -v p=$(q "${WEB#/}/") 'index(\$0, p) != 1 && \$0 != p { bad = 1 } END { exit bad }'"; then
      echo 'that backup holds files outside the web root: nothing restored' >&2
      exit 2
    fi
    remember_root
    # What is there now is kept as well, so the restore itself can be undone (plan review m11). The installer folders
    # (about 100 MB each) are in that copy only if the backup being restored holds them: a restore of a web backup,
    # which leaves them out, never touches them (plan re-review N10).
    skip=()
    for installer in desktop android; do
      if ! remote "tar tzf $(q "$src") | grep -q $(q "^${WEB#/}/$installer/")"; then skip+=(--exclude "$WEB/$installer"); fi
    done
    file=$(backup before-restore --exclude "$WEB/.well-known" ${skip[@]+"${skip[@]}"} "$WEB") || exit 1
    remote "tar xzf $(q "$src") -C /"
    own
    echo "restored $src (what was there before: $file)"
    exit 0
    ;;
  remove)
    case $src in
      desktop | android/*.apk) ;;
      *) echo 'publish.sh remove takes desktop or android/<file>.apk' >&2; exit 2 ;;
    esac
    case $src in
      *..*) echo 'publish.sh remove: no .. in the path' >&2; exit 2 ;;
    esac
    need_marker "$NEEDS_WEB"
    file=$(backup "remove-${src%%/*}" "$WEB/$src") || exit 1
    remote "rm -rf $(q "${WEB:?}/$src")"
    echo "removed $src (backup: $file)"
    exit 0
    ;;
  *) usage ;;
esac
own
echo "published $kind (backup: $file)"
```

`infra/server/deploy/tunnel.sh`:
```bash
#!/usr/bin/env bash
# A local port to a port on the server's 127.0.0.1 (Uptime Kuma, decision C18), in the background and never through a
# shared master connection (M0 review: ControlMaster kept forwards alive after kill). The agent starts `open` in its
# harness's background mode, or with nohup, so the tunnel outlives the tool call while the owner works in his browser.
#   bash infra/server/deploy/tunnel.sh open <local-port> <server-port>    prints the pid
#   bash infra/server/deploy/tunnel.sh close <pid>
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
case ${1:-} in
  open)
    local_port=${2:?usage: tunnel.sh open <local-port> <server-port>}
    server_port=${3:?usage: tunnel.sh open <local-port> <server-port>}
    # Something else listening there would answer the check below while ssh itself stops on ExitOnForwardFailure.
    if nc -z 127.0.0.1 "$local_port" 2>/dev/null; then
      echo "FAIL: local port $local_port is already in use: pick another one" >&2
      exit 1
    fi
    ssh "${SSH_OPTS[@]}" -N -o ExitOnForwardFailure=yes -L "127.0.0.1:$local_port:127.0.0.1:$server_port" "$ENGAZ_SERVER" </dev/null >/dev/null 2>&1 &
    pid=$!
    for _ in $(seq 1 30); do
      if ! kill -0 "$pid" 2>/dev/null; then
        echo 'FAIL: ssh stopped before the tunnel opened (the key, the server, or the port on the server)' >&2
        exit 1
      fi
      if nc -z 127.0.0.1 "$local_port" 2>/dev/null && kill -0 "$pid" 2>/dev/null; then
        echo "$pid"
        exit 0
      fi
      sleep 1
    done
    kill "$pid" 2>/dev/null || true
    echo 'FAIL: the tunnel did not open in 30 seconds' >&2
    exit 1
    ;;
  close) kill "${2:?usage: tunnel.sh close <pid>}" ;;
  *)
    echo 'usage: tunnel.sh open <local-port> <server-port> | close <pid>' >&2
    exit 2
    ;;
esac
```

`infra/server/deploy/volumes-remote.sh`:
```bash
# Runs ON the server through `bash -s` (M1c-2 Task 9): a cold copy of a Compose project's two Postgres volumes, or that
# copy put back. Every container using them must be stopped first. The image is one already on the server (no pull).
#   bash -s -- save|restore <project> <dir> < volumes-remote.sh
set -euo pipefail
mode=${1:?save|restore}
project=${2:?project}
dir=${3:?dir}
image=${ENGAZ_TAR_IMAGE:-engaz-postgres:18}
for volume in pg_data pg_storage_data; do
  docker volume inspect "${project}_$volume" >/dev/null
  case $mode in
    save)
      mkdir -p "$dir"
      chmod 700 "$dir"
      docker run --rm --network none -v "${project}_$volume:/v:ro" -v "$dir:/b" --entrypoint tar "$image" czf "/b/$volume.tgz" -C /v .
      ;;
    restore)
      test -s "$dir/$volume.tgz"
      docker run --rm --network none -v "${project}_$volume:/v" -v "$dir:/b:ro" --entrypoint sh "$image" -c "find /v -mindepth 1 -delete && tar xzf /b/$volume.tgz -C /v"
      ;;
    *)
      echo 'usage: save|restore <project> <dir>' >&2
      exit 2
      ;;
  esac
  echo "$mode ${project}_$volume"
done
```

`infra/server/stack.sh`:
```bash
#!/usr/bin/env bash
# On the server (or any machine that runs the stack): docker compose for infra/server with its .env, so no secret is ever
# on a command line. ENGAZ_ENV_FILE is that file (make-env.sh); ENGAZ_PROJECT the Compose project (engaz-staging).
#   ENGAZ_ENV_FILE=<file> bash infra/server/stack.sh <compose arguments>   e.g. ps, up -d --wait api, logs --since 5m api
#   ENGAZ_ENV_FILE=<file> bash infra/server/stack.sh psql '<sql>'         one query as the database owner, rows only
#   ENGAZ_ENV_FILE=<file> bash infra/server/stack.sh roles                packages/db/sql/server-roles.sql (M1c-1 Task 3)
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)
ENV_FILE=${ENGAZ_ENV_FILE:?ENGAZ_ENV_FILE is required: the stack .env that make-env.sh wrote}
PROJECT=${ENGAZ_PROJECT:-engaz-staging}
set -a
. "$ENV_FILE"
set +a
compose() { docker compose -p "$PROJECT" -f "$DIR/docker-compose.yaml" --env-file "$ENV_FILE" "$@"; }
case ${1:-} in
  psql)
    if [ $# -ne 2 ]; then
      echo "usage: stack.sh psql '<sql>'" >&2
      exit 2
    fi
    compose exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -tA -c "$2"
    ;;
  roles)
    compose exec -T pg-db psql -v ON_ERROR_STOP=1 -U "$PG_USER" -d "$PG_DB" -f /engaz/server-roles.sql >/dev/null
    echo 'roles applied: engaz_api, engaz_powersync'
    ;;
  '')
    echo 'usage: stack.sh <compose arguments> | psql <sql> | roles' >&2
    exit 2
    ;;
  *) compose "$@" ;;
esac
```

`infra/server/cron/engaz-restore-drill`:
```
# The monthly restore drill (spec 11), installed as /etc/cron.d/engaz-restore-drill by M1c-2 Task 12, which fills in
# @USER@ (the deploy user). repo1 every month, then repo2 as well once it exists (decision C8, M1c-2 Task 13). After
# both pass, one heartbeat to the "Restore drill" monitor; its push URL sits in drill-push.curlrc (mode 600, the deploy
# user's), never on a command line or in this world-readable file. A failed drill sends none, so the monitor alerts.
# Edit here, never on the server.
SHELL=/bin/bash
5 3 1 * * @USER@ cd /opt/engaz-staging/repo && { bash infra/server/postgres/restore-drill.sh engaz-staging 1 && if grep -q '^PGBACKREST_REPO2_TYPE=' /opt/engaz-staging/server.env.pgbackrest; then bash infra/server/postgres/restore-drill.sh engaz-staging 2; fi && curl -fsS -m 10 -K /opt/engaz-staging/drill-push.curlrc > /dev/null; } > /opt/engaz-staging/restore-drill.log 2>&1
```

في `infra/server/web.htaccess` (لسه نسخة M0) بدّل السطر الأول:
```
AddType application/wasm .wasm
```
بـ:
```
# ENGAZ web root: publish.sh installs this file as .htaccess, and publishes only into a web root whose .htaccess starts with this line.
AddType application/wasm .wasm
```

`infra/server/web-files.htaccess`:
```
# desktop/ and android/ (publish.sh installs this file there as .htaccess): a missing file is a 404, never the app's
# index.html, so the desktop updater sees "no feed yet" instead of an HTML page.
FallbackResource disabled
```

```bash
chmod +x infra/server/stack.sh infra/server/deploy/{push-code,publish,tunnel}.sh
```

- [ ] **Step 3: شغّل الاختبارات وتجربة الـ volumes على Docker محلي**

Run:
```bash
pnpm --filter @engaz/ops test && pnpm lint && pnpm typecheck
for f in infra/server/deploy/*.sh infra/server/stack.sh; do bash -n "$f" || echo "SYNTAX $f"; done
TMP=$(mktemp -d)
IMG=postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
for v in pg_data pg_storage_data; do docker volume create "engaz-voltest_$v" >/dev/null; done
docker run --rm -v engaz-voltest_pg_data:/v --entrypoint sh "$IMG" -c 'echo before > /v/PG_VERSION'
ENGAZ_TAR_IMAGE=$IMG bash infra/server/deploy/volumes-remote.sh save engaz-voltest "$TMP/copy"
docker run --rm -v engaz-voltest_pg_data:/v --entrypoint sh "$IMG" -c 'echo after > /v/PG_VERSION && touch /v/extra'
ENGAZ_TAR_IMAGE=$IMG bash infra/server/deploy/volumes-remote.sh restore engaz-voltest "$TMP/copy"
docker run --rm -v engaz-voltest_pg_data:/v --entrypoint sh "$IMG" -c 'cat /v/PG_VERSION && ls -A /v'
for v in pg_data pg_storage_data; do docker volume rm "engaz-voltest_$v" >/dev/null; done
rm -rf "$TMP"
```
Expected: ops `34 passed` (23 + 11)؛ الـ lint والـ typecheck نضاف؛ مفيش سطر `SYNTAX`؛ الـ save والـ restore بيطبعوا سطر لكل volume؛ وآخر `docker run` بيطبع `before` ثم `PG_VERSION` بس (من غير `extra`). مفيش volume `engaz-voltest_*` فاضل (`docker volume ls -q --filter name=engaz-voltest` فاضي).

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints) وبعدين:
```bash
git add infra/server/stack.sh infra/server/deploy infra/server/cron infra/server/web.htaccess infra/server/web-files.htaccess tools/ops/test/publish.test.ts
git commit -m "feat(infra): deploy scripts part 2: the exact commit, web and installers without touching the web root folder, guarded restores, tunnel, cold volume copies, monthly drill"
git push
```

---

### Task 3: nginx والـ IP الحقيقي للزائر والهيدرز (ملفات في الريبو)

**Files:**
- Create: `tools/ops/src/realip.ts`، `tools/ops/src/realip-cli.ts`، `tools/ops/test/realip.test.ts`
- Modify: `tools/ops/package.json`، `tools/ops/tsconfig.json`، `infra/server/nginx/engaz-locations.conf`، `infra/server/web.htaccess`

**Interfaces:**
- Consumes: `TRUST_PROXY: uniquelocal` في `infra/server/docker-compose.yaml` (M1c-1 Task 14: الـ API بيثق في الـ Docker bridge بس) وحد الدخول لكل IP (M1a A2)؛ سطر العلامة الأول في `web.htaccess` (`# ENGAZ web root`، Task 2).
- Produces:
  - `parseRanges(text: string, family: 'v4' | 'v6'): string[]` و`realIpConfig(v4: string[], v6: string[]): string` في `tools/ops/src/realip.ts`: سطور `set_real_ip_from` لنطاقات Cloudflare و`real_ip_header CF-Connecting-IP;`، وبيرفضوا أي سطر مش CIDR أو قايمة ناقصة.
  - `pnpm --filter @engaz/ops exec tsx src/realip-cli.ts <out>`: بيجيب القايمتين من Cloudflare وقت التشغيل ويكتب الملف (العناوين عمرها ما بتتكتب في الريبو).
  - `engaz-locations.conf` الجديد: `X-Forwarded-For` و`X-Real-IP` = الزائر (مش قيمة جاية من العميل)، و`X-Forwarded-Proto` على `/powersync/` كمان (مراجعة M0)، و`X-Robots-Tag` على `/api/` و`/powersync/`.
  - `web.htaccess`: أول سطر لسه العلامة بتاعة Task 2، وبعده wasm وapk، والـ fallback، و`X-Robots-Tag` و`nosniff`، و`no-cache` لـ `index.html` و`latest.yml`. (`web-files.htaccess` بتاع `desktop/` و`android/` اتعمل في Task 2.)
  - ops: 34 → 37.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`tools/ops/test/realip.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { parseRanges, realIpConfig } from '../src/realip';

// Made by code: the repo is public, and its docs carry no address.
const v4 = Array.from({ length: 6 }, (_, i) => `${[100 + i, 20 + i, 0, 0].join('.')}/16`);
const v6 = Array.from({ length: 4 }, (_, i) => `2a0${i}:fe00::/32`);

describe("the visitor's address behind Cloudflare (M1c-2)", () => {
  it('trusts only the listed ranges and reads the visitor from CF-Connecting-IP', () => {
    const conf = realIpConfig(v4, v6);
    for (const range of [...v4, ...v6]) expect(conf).toContain(`set_real_ip_from ${range};`);
    expect(conf).toContain('real_ip_header CF-Connecting-IP;');
    expect(conf.match(/set_real_ip_from/g)).toHaveLength(10);
  });

  it('reads the published lists and refuses anything that is not a range (an error page, an empty answer)', () => {
    expect(parseRanges(`${v4.join('\n')}\n`, 'v4')).toEqual(v4);
    expect(parseRanges(v6.join('\r\n'), 'v6')).toEqual(v6);
    expect(() => parseRanges('<html>Error 1020</html>', 'v4')).toThrow('not an IPv4 range');
    expect(() => parseRanges(v6[0] ?? '', 'v4')).toThrow('not an IPv4 range');
    expect(() => parseRanges(`${[300, 1, 0, 0].join('.')}/16`, 'v4')).toThrow('not an IPv4 range');
  });

  it('refuses a list too short to be the real one', () => {
    expect(() => realIpConfig(v4.slice(0, 2), v6)).toThrow('too few Cloudflare ranges');
    expect(() => realIpConfig(v4, [])).toThrow('too few Cloudflare ranges');
  });
});
```

Run: `pnpm --filter @engaz/ops test`
Expected: FAIL: `Failed to resolve import "../src/realip"`.

- [ ] **Step 2: اكتب الكود**

`tools/ops/src/realip.ts`:
```ts
const OCTET = '(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const IPV4_RANGE = new RegExp(`^${OCTET}(\\.${OCTET}){3}/(3[0-2]|[12]?\\d)$`);
const IPV6_RANGE = /^[0-9a-f]{0,4}(:[0-9a-f]{0,4}){2,7}\/(12[0-8]|1[01]\d|[1-9]?\d)$/i;

/** One CIDR per line, as Cloudflare publishes them; any other line refuses the whole list (it goes into nginx as is). */
export function parseRanges(text: string, family: 'v4' | 'v6'): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const pattern = family === 'v4' ? IPV4_RANGE : IPV6_RANGE;
  const bad = lines.find((line) => !pattern.test(line));
  if (bad !== undefined) throw new Error(`not an ${family === 'v4' ? 'IPv4' : 'IPv6'} range: ${bad.slice(0, 60)}`);
  return lines;
}

/**
 * nginx lines that make $remote_addr the visitor for this site only: they go inside the site's server block through
 * its include, never into the http block the other sites share. Only Cloudflare's ranges are trusted hops, so a client
 * that reaches the server directly keeps its own address, and a client value never wins.
 */
export function realIpConfig(v4: string[], v6: string[]): string {
  if (v4.length < 5 || v6.length < 3) {
    throw new Error(`too few Cloudflare ranges (${v4.length} IPv4, ${v6.length} IPv6): refusing a partial list`);
  }
  return [
    "# Generated by tools/ops/src/realip-cli.ts from Cloudflare's published ranges at deploy time; never edited by hand.",
    ...[...v4, ...v6].map((range) => `set_real_ip_from ${range};`),
    'real_ip_header CF-Connecting-IP;',
    '',
  ].join('\n');
}
```

`tools/ops/src/realip-cli.ts`:
```ts
import { writeFileSync } from 'node:fs';
import { parseRanges, realIpConfig } from './realip';

// Usage: pnpm --filter @engaz/ops exec tsx src/realip-cli.ts <out-file>
// Cloudflare's lists are read when this runs, so no address is ever written in the repo (it is public).
const out = process.argv[2];
if (!out) throw new Error('usage: realip-cli.ts <out-file>');

async function list(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`${url} -> HTTP ${response.status}`);
  return response.text();
}

const [v4, v6] = await Promise.all([list('https://www.cloudflare.com/ips-v4'), list('https://www.cloudflare.com/ips-v6')]);
const conf = realIpConfig(parseRanges(v4, 'v4'), parseRanges(v6, 'v6'));
writeFileSync(out, conf);
console.log(`wrote ${out} (${conf.split('\n').filter((line) => line.startsWith('set_real_ip_from')).length} ranges)`);
```

قبل التبعية الجديدة (قاعدة M1c-1):
```bash
npm view tsx@4.23.15 version engines
```
المتوقع: `version = '4.23.15'` و`engines` بيقبل Node 26 (`node: '>=18.0.0'` أو أوسع). لو النسخة مش موجودة أو `engines` مابيقبلش Node 26: وقف واسأل.

في `tools/ops/package.json` بدّل:
```json
  "devDependencies": {
    "@types/node": "^26.6.11",
    "vitest": "^5.1.2"
  }
```
بـ:
```json
  "devDependencies": {
    "@types/node": "^26.6.11",
    "tsx": "^4.23.15",
    "vitest": "^5.1.2"
  }
```
وفي `tools/ops/tsconfig.json` بدّل:
```json
  "include": ["test", "vitest.config.ts"]
```
بـ:
```json
  "include": ["src", "test", "vitest.config.ts"]
```

`infra/server/nginx/engaz-locations.conf` (الملف كله):
```nginx
# ENGAZ on its domain (M1c). nginx-apply.sh installs it, after the generated real-IP lines, as the domain's
# nginx.ssl.conf_engaz and nginx.conf_engaz (inside the site's server block). Edit here, never on the server.
#
# $remote_addr is the visitor (the real-IP lines trust Cloudflare's ranges only). The API trusts only the Docker bridge
# in front of it (TRUST_PROXY=uniquelocal), so the forwarded address is set here, never appended to a client's value:
# the per-IP sign-in limit (M1a A2) counts visitors, not Cloudflare's edges.

location ^~ /api/ {
    proxy_pass http://127.0.0.1:3110;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 25m;
    add_header X-Robots-Tag "noindex, nofollow" always;
}

location ^~ /powersync/ {
    proxy_pass http://127.0.0.1:8110/;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection $engaz_connection_upgrade;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    # Cloudflare drops a connection idle for about 100 seconds; the sync stream sends keepalives well inside that.
    proxy_read_timeout 3600s;
    proxy_send_timeout 3600s;
    add_header X-Robots-Tag "noindex, nofollow" always;
}
```

`infra/server/web.htaccess` (الملف كله؛ أول سطر هو العلامة بتاعة Task 2 زي ما هو):
```
# ENGAZ web root: publish.sh installs this file as .htaccess, and publishes only into a web root whose .htaccess starts with this line.
# The web root's rules (the hosting panel's web server behind nginx).
AddType application/wasm .wasm
AddType application/vnd.android.package-archive .apk
AddType text/yaml .yml
FallbackResource /index.html
<IfModule mod_headers.c>
  Header always set X-Robots-Tag "noindex, nofollow"
  Header always set X-Content-Type-Options "nosniff"
  # A new release shows on the next load; the hashed bundles under _expo/ keep the normal caching.
  <FilesMatch "^(index\.html|latest\.yml)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>
```

- [ ] **Step 3: شغّل الاختبارات وفحص nginx محلي (Docker، من غير السيرفر)**

Run:
```bash
pnpm install
pnpm --filter @engaz/ops test && pnpm lint && pnpm typecheck
TMP=$(mktemp -d)
pnpm --filter @engaz/ops exec tsx src/realip-cli.ts "$TMP/engaz-realip.conf"
cat "$TMP/engaz-realip.conf" infra/server/nginx/engaz-locations.conf > "$TMP/engaz-site.conf"
cp infra/server/nginx/engaz-upgrade-map.conf "$TMP/"
printf 'include /check/engaz-upgrade-map.conf;\nserver {\n    listen 8080;\n    server_name check.invalid;\n    include /check/engaz-site.conf;\n}\n' > "$TMP/default.conf"
docker run --rm --network none -v "$TMP:/check:ro" -v "$TMP/default.conf:/etc/nginx/conf.d/default.conf:ro" \
  nginx:1.30.8-alpine@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3 nginx -t
rm -rf "$TMP"
```
Expected: ops `37 passed` (ومنهم اختبار Task 2 اللي بيقارن `.htaccess` المنشور بالملف ده، وأول سطره لسه العلامة)؛ الـ lint والـ typecheck نضاف؛ `wrote .../engaz-realip.conf (N ranges)` وN أكبر من 15؛ و`nginx: the configuration file /etc/nginx/nginx.conf syntax is ok` و`test is successful` (صورة nginx الرسمية فيها `http_realip_module` زي nginx السيرفر، واتأكد منه في Task 8).

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints). المتوقع: مفيش عنوان IP جديد (القايمة اتكتبت في `$TMP` بس واتمسحت)، وبعدين:
```bash
git add tools/ops infra/server/nginx/engaz-locations.conf infra/server/web.htaccess pnpm-lock.yaml
git commit -m "feat(infra): visitor address from Cloudflare's ranges for this site only, robots and nosniff headers, no-cache feed"
git push
```

---

### Task 4: ملف تسطيب ويندوز (NSIS) على runner ويندوز، والـ fuses، وفولدر الداتا، وفحص التطبيق المتسطب

**Files:**
- Create: `apps/desktop/src/builder-config.ts`، `apps/desktop/src/builder-config.test.ts`، `apps/desktop/scripts/package.ts`
- Create: `.github/workflows/desktop-installer.yml`، `e2e/desktop/installed.mjs`
- Modify: `apps/desktop/package.json`، `pnpm-workspace.yaml`

**Interfaces:**
- Consumes: `originsFor(publicUrl)` (`apps/desktop/src/endpoints.ts`، M1c-1 Task 12)؛ `main.ts` بيقرا `process.resourcesPath/web` و`process.resourcesPath/endpoints.json` لما يكون متسطب (M1c-1 Task 12)؛ خزنة الديسكتوب بتحط ملفاتها (المفتاح في `safeStorage` ونسخة الـ escrow) تحت `app.getPath('userData')` (M1c-1 Task 13)؛ `scripts/build.ts` بيكتب `dist/endpoints.json` من `ENGAZ_PUBLIC_URL`؛ `check()` من `e2e/lib/check.mjs`.
- Produces:
  - `builderConfig(publicUrl: string): Configuration` في `apps/desktop/src/builder-config.ts`: `appId` `com.engaz.erp`، و`productName` `ENGAZ`، و`extraMetadata.productName` `ENGAZ` (فولدر الداتا `%APPDATA%\ENGAZ`، اتحدد قبل أول تسطيب حقيقي)، وNSIS بضغطة واحدة لكل مستخدم (`ENGAZ-Setup-${version}.exe`، والداتا بتفضل بعد إلغاء التسطيب)، والويب و`endpoints.json` جنب `app.asar`، والتحديث من `<publicUrl>/desktop/` (generic)، والـ fuses (قرار C20)، ومن غير توقيع (C4).
  - `pnpm --filter @engaz/desktop run package nsis|dir` (بـ `ENGAZ_PUBLIC_URL`): `nsis` على ويندوز بس (C7)، و`dir` لشكل الملفات على أي جهاز من غير ما يشغّله.
  - `.github/workflows/desktop-installer.yml` (`workflow_dispatch` بـ input `public_url`، و`push` بمسار الملف نفسه بس عشان GitHub يسجّله، والـ jobs التنين بيتخطوا على الـ push، قرار D2): الويب على runner الـ Linux، ثم على `windows-latest` البناء والتسطيب الصامت وفحص التطبيق المتسطب، والـ artifact `engaz-desktop` (الـ exe والـ blockmap و`latest.yml`، 3 أيام).
  - `e2e/desktop/installed.mjs <ENGAZ.exe> <version>`: شاشة الدخول، والـ bridge v1 بالـ keychain بتاع ويندوز (DPAPI)، وعنوان النافذة `ENGAZ <version>`، ومفيش CSP violation، وبيطبع `app.getPath('userData')` ويتأكد إنه `%APPDATA%\ENGAZ`.
  - desktop: 43 → 48.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/desktop/src/builder-config.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { builderConfig } from './builder-config';

describe('the Windows installer (M1c-2: decisions C2, C4, C7, C20)', () => {
  const config = builderConfig('https://fin.ahmedhelal.dev');

  it('installs per user in one click, keeps the data on uninstall, and keeps it in %APPDATA%\\ENGAZ (local work is never lost)', () => {
    expect(config.nsis).toMatchObject({ oneClick: true, perMachine: false, deleteAppDataOnUninstall: false, artifactName: 'ENGAZ-Setup-${version}.${ext}' });
    expect(config.win?.target).toEqual([{ target: 'nsis', arch: ['x64'] }]);
    expect(config).toMatchObject({ appId: 'com.engaz.erp', productName: 'ENGAZ' });
    // Electron names userData after the packaged package.json's productName; without it, @engaz/desktop.
    expect(config.extraMetadata).toEqual({ productName: 'ENGAZ' });
  });

  it('puts the web build and endpoints.json next to app.asar, where main.ts reads them when installed', () => {
    expect(config.extraResources).toEqual([
      { from: '../app/dist', to: 'web' },
      { from: 'dist/endpoints.json', to: 'endpoints.json' },
    ]);
    expect(config.files).toEqual(['dist/**/*', '!dist/**/*.map', '!dist/endpoints.json', 'package.json']);
  });

  it('updates from the server it talks to, with no token anywhere (decision C2)', () => {
    expect(config.publish).toEqual([{ provider: 'generic', url: 'https://fin.ahmedhelal.dev/desktop/' }]);
    expect(builderConfig('https://example.test/some/path').publish).toEqual([{ provider: 'generic', url: 'https://example.test/desktop/' }]);
  });

  it('runs neither as Node nor with NODE_OPTIONS, and loads main and preload only from its checked asar (decision C20)', () => {
    expect(config.electronFuses).toEqual({
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      enableNodeCliInspectArguments: true,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    });
  });

  it('refuses a server address that is not http(s)', () => {
    expect(() => builderConfig('ftp://example.test')).toThrow('Not an http(s) origin');
  });
});
```

Run: `pnpm --filter @engaz/desktop test`
Expected: FAIL: `Failed to resolve import "./builder-config"`.

- [ ] **Step 2: اكتب الكود**

```bash
npm view electron-builder@26.18.0 version engines
pnpm --filter @engaz/desktop add -D electron-builder@26.18.0
```
المتوقع من `npm view`: `version = '26.18.0'` و`engines` بيقبل Node 26؛ غير كده: وقف واسأل (قاعدة M1c-1 لأي تبعية جديدة).

`apps/desktop/src/builder-config.ts`:
```ts
import type { Configuration } from 'electron-builder';
import { originsFor } from './endpoints';

/**
 * The Windows installer (spec 5.12, roadmap M1 task 10). Decisions: C7 built on GitHub's Windows runner; C20 one click,
 * per user (no admin prompt, and updates install without one), the data stays on uninstall (local work is never lost);
 * C2 updates from <server>/desktop/ with no token; C4 not signed yet. The web build and endpoints.json sit next to
 * app.asar, where main.ts reads them when installed.
 */
export function builderConfig(publicUrl: string): Configuration {
  const [origin] = originsFor(publicUrl);
  return {
    appId: 'com.engaz.erp',
    productName: 'ENGAZ',
    // The data folder (userData) is %APPDATA%\ENGAZ, decided before the first real install (plan review m16). Electron
    // names it after the packaged package.json's productName; without this line it would be %APPDATA%\@engaz\desktop
    // (the package name). The desktop vault keeps its key store and escrow copy there (M1c-1 Task 13), so changing the
    // name after an install would leave that data behind.
    extraMetadata: { productName: 'ENGAZ' },
    copyright: 'ENGAZ',
    directories: { output: 'release' },
    files: ['dist/**/*', '!dist/**/*.map', '!dist/endpoints.json', 'package.json'],
    extraResources: [
      { from: '../app/dist', to: 'web' },
      { from: 'dist/endpoints.json', to: 'endpoints.json' },
    ],
    asar: true,
    // Everything the app runs is bundled into dist/ by esbuild: no node_modules and nothing native to rebuild.
    npmRebuild: false,
    nodeGypRebuild: false,
    buildDependenciesFromSource: false,
    electronFuses: {
      runAsNode: false,
      enableCookieEncryption: true,
      enableNodeOptionsEnvironmentVariable: false,
      // On until the installer is signed (C4): the installed-app check drives the app with Playwright through it.
      enableNodeCliInspectArguments: true,
      enableEmbeddedAsarIntegrityValidation: true,
      onlyLoadAppFromAsar: true,
      grantFileProtocolExtraPrivileges: false,
    },
    win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: '../app/assets/images/icon.png' },
    nsis: {
      oneClick: true,
      perMachine: false,
      deleteAppDataOnUninstall: false,
      artifactName: 'ENGAZ-Setup-${version}.${ext}',
      shortcutName: 'ENGAZ',
      uninstallDisplayName: 'ENGAZ',
    },
    // The layout check on a Mac (`package dir`) never signs, so it never meets a keychain prompt.
    mac: { identity: null },
    publish: [{ provider: 'generic', url: `${origin}/desktop/` }],
  };
}
```

`apps/desktop/scripts/package.ts`:
```ts
import { Arch, build, Platform } from 'electron-builder';
import { builderConfig } from '../src/builder-config';

// ENGAZ_PUBLIC_URL=https://<server> pnpm --filter @engaz/desktop run package nsis|dir
// nsis: the installer, on Windows only (decision C7: GitHub's Windows runner, never Wine on a Mac).
// dir: this machine's app folder without an installer, to look at the layout. It is never started from here: an
// installed app opens its window and ignores the test seams.
const publicUrl = process.env.ENGAZ_PUBLIC_URL?.trim();
if (!publicUrl) throw new Error('ENGAZ_PUBLIC_URL is required: the server this build talks to');
const target = process.argv[2] ?? 'nsis';
if (target !== 'nsis' && target !== 'dir') throw new Error('usage: package.ts nsis|dir');
if (target === 'nsis' && process.platform !== 'win32') throw new Error('The installer is built on Windows only (decision C7)');
const platform = target === 'nsis' ? Platform.WINDOWS : Platform.current();
const arch = target === 'dir' && process.arch === 'arm64' ? Arch.arm64 : Arch.x64;
const outputs = await build({ targets: platform.createTarget(target, arch), config: builderConfig(publicUrl), publish: 'never' });
console.log(outputs.join('\n'));
```

في `apps/desktop/package.json` بدّل:
```json
    "build": "tsx scripts/build.ts",
```
بـ:
```json
    "build": "tsx scripts/build.ts",
    "package": "pnpm run build && tsx scripts/package.ts",
```

بعد الأمر ده اقرا قايمة pnpm للـ build scripts اللي اتجاهلت:
```bash
pnpm install 2>&1 | grep -iA20 'ignored build scripts' || echo 'no ignored build scripts'
```
المتوقع: `electron-winstaller` (وعلى ماك ممكن كمان حزمة أو اتنين بتوع ماك بس من أدوات الـ dmg، زي `iconv-corefoundation`). كل اسم في القايمة بياخد سطر `false` تحت `allowBuilds` (قاعدة M1c-1: أي build script بيتقرر صريح): NSIS على runner ويندوز مابيحتاجش ولا واحد منهم، لأن electron-builder بينزّل أدوات NSIS بنفسه وقت البناء. لو ظهر اسم شكله لازم للبناء: وقف واسأل.

في `pnpm-workspace.yaml` بدّل:
```yaml
  esbuild: true
```
بـ (سطر لكل اسم في القايمة، بنفس الشكل):
```yaml
  esbuild: true
  # electron-builder's Squirrel.Windows helper; ENGAZ ships NSIS only.
  electron-winstaller: false
```
وبعدها `pnpm install 2>&1 | grep -ic 'ignored build scripts'` بيطبع `0`.

`e2e/desktop/installed.mjs`:
```js
// The installed app on Windows (M1c-2, the installer workflow only; never on a developer's machine: an installed app
// opens its window). It opens on its login screen with the preload bridge and the Windows keychain (DPAPI), its window
// title carries the version, no Content Security Policy violation shows, and its data folder is %APPDATA%\ENGAZ.
//   node e2e/desktop/installed.mjs <path to ENGAZ.exe> <version>
import { _electron as electron } from 'playwright';
import { check } from '../lib/check.mjs';

const [executablePath, version] = process.argv.slice(2);
if (!executablePath || !version) throw new Error('usage: installed.mjs <ENGAZ.exe> <version>');
const app = await electron.launch({ executablePath, timeout: 120_000 });
try {
  const page = await app.firstWindow({ timeout: 120_000 });
  const csp = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) csp.push(message.text());
  });
  await page.getByLabel('الإيميل أو الموبايل', { exact: true }).waitFor({ timeout: 120_000 });
  check(true, 'the installed app opens on its login screen');
  const bridge = await page.evaluate(() => ({ version: globalThis.engazDesktop?.version, keyStore: globalThis.engazDesktop?.keyStoreAvailable }));
  check(bridge.version === 1 && bridge.keyStore === true, 'preload bridge v1 with the Windows keychain (DPAPI)');
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getTitle() ?? '');
  check(title === `ENGAZ ${version}`, `the window title is ENGAZ ${version}`);
  check(csp.length === 0, 'no Content Security Policy violation');
  // The folder the desktop vault and the database live in (M1c-1 Task 13), decided before the first install (m16).
  const userData = await app.evaluate((electronModule) => electronModule.app.getPath('userData'));
  console.log(`userData ${userData}`);
  check(userData.toLowerCase() === `${process.env.APPDATA ?? ''}\\ENGAZ`.toLowerCase(), 'the data folder is %APPDATA%\\ENGAZ');
} finally {
  await app.close();
}
```

`.github/workflows/desktop-installer.yml`:
```yaml
name: desktop-installer

# The Windows installer (decision C7: GitHub's Windows runner, never Wine on a developer's Mac), built by hand only (C6).
# No secret: the installer is not signed yet (C4) and holds only the public server address. Any signed-in GitHub user
# can download the artifact for 3 days; publishing it on the server is a separate owner step (M1c-2 Task 14).
# The push trigger only registers this workflow (decision D2): GitHub dispatches a workflow that has run once or that is
# on the default branch, and this file reaches master only at the merge. Both jobs skip on a push.
on:
  workflow_dispatch:
    inputs:
      public_url:
        description: The server the installed app talks to
        required: true
        default: https://fin.ahmedhelal.dev
  push:
    paths:
      - .github/workflows/desktop-installer.yml

permissions:
  contents: read

jobs:
  web:
    if: github.event_name == 'workflow_dispatch' && vars.ENGAZ_LINUX_RUNNER != ''
    runs-on: ${{ vars.ENGAZ_LINUX_RUNNER }}
    timeout-minutes: 20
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
      - name: The web export for that server
        run: pnpm --filter @engaz/app export:web
        env:
          EXPO_PUBLIC_API_URL: ${{ inputs.public_url }}
          EXPO_PUBLIC_POWERSYNC_URL: ${{ inputs.public_url }}/powersync
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: web
          path: apps/app/dist
          include-hidden-files: true
          retention-days: 1

  windows:
    needs: web
    if: github.event_name == 'workflow_dispatch' && vars.ENGAZ_LINUX_RUNNER != ''
    runs-on: windows-latest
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
      - run: pnpm install --frozen-lockfile --filter "@engaz/desktop..." --filter "@engaz/e2e"
      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
        with:
          name: web
          path: apps/app/dist
      - name: The installer
        run: pnpm --filter @engaz/desktop run package nsis
        env:
          ENGAZ_PUBLIC_URL: ${{ inputs.public_url }}
      - name: Install it silently, then open the installed app once (its window shows on this runner only)
        shell: pwsh
        run: |
          $version = (Get-Content apps/desktop/package.json -Raw | ConvertFrom-Json).version
          Start-Process -Wait -FilePath "apps/desktop/release/ENGAZ-Setup-$version.exe" -ArgumentList '/S'
          $app = Join-Path $env:LOCALAPPDATA 'Programs\ENGAZ'
          foreach ($file in 'ENGAZ.exe', 'resources\app.asar', 'resources\web\index.html', 'resources\endpoints.json', 'resources\app-update.yml') {
            if (-not (Test-Path (Join-Path $app $file))) { throw "the installed app has no $file" }
          }
          if (-not (Select-String -Path (Join-Path $app 'resources\app-update.yml') -Pattern '/desktop/' -Quiet)) { throw 'app-update.yml has no /desktop/ feed' }
          node e2e/desktop/installed.mjs (Join-Path $app 'ENGAZ.exe') $version
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: engaz-desktop
          path: |
            apps/desktop/release/ENGAZ-Setup-*.exe
            apps/desktop/release/ENGAZ-Setup-*.exe.blockmap
            apps/desktop/release/latest.yml
          retention-days: 3
```

- [ ] **Step 3: شغّل الاختبارات وشكل الملفات على الماك (من غير ما يشتغل)**

Run:
```bash
pnpm install
pnpm --filter @engaz/desktop test && pnpm typecheck && pnpm lint
(cd apps/app && EXPO_PUBLIC_API_URL=https://fin.ahmedhelal.dev EXPO_PUBLIC_POWERSYNC_URL=https://fin.ahmedhelal.dev/powersync pnpm export:web)
CSC_IDENTITY_AUTO_DISCOVERY=false ENGAZ_PUBLIC_URL=https://fin.ahmedhelal.dev pnpm --filter @engaz/desktop run package dir
RES=$(ls -d apps/desktop/release/mac*/ENGAZ.app/Contents/Resources)
test -f "$RES/web/index.html" && cat "$RES/endpoints.json" && echo
npx --yes @electron/asar@4.3.4 list "$RES/app.asar"
ASAR=$(mktemp -d)
npx --yes @electron/asar@4.3.4 extract "$RES/app.asar" "$ASAR/app"
node -p "require('$ASAR/app/package.json').productName"
rm -rf "$ASAR"
npx --yes js-yaml@4.3.2 .github/workflows/desktop-installer.yml >/dev/null && echo 'yaml ok'
git ls-remote https://github.com/actions/download-artifact 'refs/tags/v8.0.2*'
```
Expected: desktop `48 passed` (43 + 5)؛ typecheck والـ lint نضاف؛ `endpoints.json` = `{"origins":["https://fin.ahmedhelal.dev","wss://fin.ahmedhelal.dev"]}`؛ الملفات اللي في الـ asar هي `/dist/main.cjs` و`/dist/preload.cjs` و`/package.json` بس (و`asar list` بيطبع كمان سطر الفولدر `/dist`؛ مفيش `.map` ولا `endpoints.json`)؛ `ENGAZ` (الـ `productName` وصل لـ `package.json` اللي جوه الـ asar، فـ userData هيبقى `ENGAZ`)؛ `yaml ok`؛ وسطر فيه `9000827ccba6bdab643e8b6fd33ac0654aef8333` (على سطر `refs/tags/v8.0.2^{}` لو الـ tag annotated، أو `refs/tags/v8.0.2` لو لأ): ده الـ SHA اللي الـ workflow مثبّت عليه لـ `actions/download-artifact` (مش في قايمة M1c-1، فبيتفحص هنا؛ لو مختلف: وقف واسأل). التطبيق اللي اتبنى **مايتفتحش** (نافذته بتظهر على الشاشة). امسح `apps/desktop/release/` بعدها (`rm -rf apps/desktop/release`، متجاهل في git أصلاً).
لو الماك فيه شهادة Apple في الـ keychain: `CSC_IDENTITY_AUTO_DISCOVERY=false` و`mac.identity: null` بيمنعوا electron-builder يدوّر عليها، فمفيش أي prompt.

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints). كلمة `windows-latest` مش في قايمة الفحص (اتفحصت وقت كتابة الخطة)، ولو الفحص طلّع حاجة: وقف واسأل. وبعدين:
```bash
git add apps/desktop pnpm-workspace.yaml pnpm-lock.yaml .github/workflows/desktop-installer.yml e2e/desktop/installed.mjs
git commit -m "feat(desktop): NSIS installer config with fuses and the ENGAZ data folder, built and checked on GitHub's Windows runner by hand"
git push
```
الـ push ده فيه ملف الـ workflow، فـ GitHub بيعمل run واحد للـ workflow ده والـ jobs التنين `skipped` (قرار D2)؛ مفيش ملف تسطيب بيتبني. ده اللي بيخلي Step 5 يقدر يشغّله من الفرع.

- [ ] **Step 5: [نقطة توقف للمالك] أول تشغيل لـ workflow ملف التسطيب**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** التشغيل ده بيطلّع ملف تسطيب كـ artifact على GitHub يقدر ينزّله أي حد عنده حساب GitHub لمدة 3 أيام (مافيهوش غير عنوان السيرفر العام). مفيش نشر على السيرفر هنا.

- **قبل (الباك أب):** مفيش حاجة بتتغيّر في الريبو ولا السيرفر.
  ```bash
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  gh workflow list --repo "$REPO"
  gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 3 --json event,conclusion --jq '.[] | .event + " " + .conclusion'
  ```
  المتوقع: `desktop-installer` في قايمة الـ workflows (اتسجّل بالـ push، قرار D2)، وrun واحد بس `push skipped` (الـ jobs اتخطت). لو الـ workflow مش في القايمة: الـ dispatch هيفشل؛ وقف واسأل.
- **التنفيذ:**
  ```bash
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --branch m1c2-deploy-packaging --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // empty')
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  gh api "repos/$REPO/actions/runs/$run_id/artifacts" --jq '.artifacts[] | .name + " " + (.size_in_bytes | tostring)'
  ```
- **التحقق:** الـ run بيخلص بـ exit 0؛ في log خطوة التسطيب سطر `userData C:\Users\...\AppData\Roaming\ENGAZ` و5 سطور: `PASS the installed app opens on its login screen` و`PASS preload bridge v1 with the Windows keychain (DPAPI)` و`PASS the window title is ENGAZ 0.1.0` و`PASS no Content Security Policy violation` و`PASS the data folder is %APPDATA%\ENGAZ`؛ والـ artifacts `web` و`engaz-desktop` (الأخير حوالي 100MB). سجّل `run_id` في تقرير الـ task.
- **الرجوع:** `gh run delete "$run_id" --repo "$REPO"` بيمسح الـ run والـ artifacts بتوعه.
- لو `resources\app-update.yml` مش موجود: وقف واسأل. (electron-builder بيكتبه لهدف `nsis` عنده `publish`، والمفروض يكون موجود؛ ماتنقلش `electron-updater` لـ `dependencies`: Task 5 بيجمّعه جوه `dist/main.cjs`، والـ asar مافيهوش `node_modules`.) لو `installed.mjs` وقف عند `electron.launch`: الـ fuse `enableNodeCliInspectArguments` لازم يفضل `true` (قرار C20).

---

### Task 5: التحديث الأوتوماتيك للديسكتوب من السيرفر

**Files:**
- Create: `apps/desktop/src/updates.ts`، `apps/desktop/src/updates.test.ts`
- Modify: `apps/desktop/src/messages.ts`، `apps/desktop/src/messages.test.ts`، `apps/desktop/src/main.ts`، `apps/desktop/package.json`، `packages/i18n/src/messages/ar.ts`، `packages/i18n/src/messages/en.ts`

**Interfaces:**
- Consumes: `desktopText` (M1c-1 Task 12)؛ `app-update.yml` اللي electron-builder بيحطه جنب `app.asar` من `publish` (Task 4)؛ `NsisUpdater` من `electron-updater@6.8.11` (بيتجمّع في `dist/main.cjs` زي باقي الكود).
- Produces:
  - `startUpdates(deps: UpdateDeps): void` و`CHECK_EVERY_MS` (6 ساعات) و`interface Updater` في `apps/desktop/src/updates.ts`: تحميل في الخلفية، وسؤال واحد قبل إعادة التشغيل، و"بعدين" = يتسطب لما البرنامج يتقفل، وأي فشل (والـ offline هو الطبيعي في المواقع) بيتسجل بس من غير أي رسالة.
  - `desktopLabel(key): string` في `messages.ts`: زرار بالعربي والإنجليزي على سطر واحد.
  - مفاتيح القاموس `desktop.updateReady` (`{version}`) و`desktop.updateRestart` و`desktop.updateLater`.
  - `main.ts`: التحديث شغال في التطبيق المتسطب على ويندوز بس، وعمره ما بيشتغل في التطوير ولا الفحوصات.
  - desktop: 48 → 53.

- [ ] **Step 1: اكتب الاختبارات الفاشلة**

`apps/desktop/src/updates.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { desktopLabel, desktopText } from './messages';
import { CHECK_EVERY_MS, startUpdates, type Updater } from './updates';

class FakeUpdater implements Updater {
  autoDownload = false;
  autoInstallOnAppQuit = false;
  readonly checkForUpdates = vi.fn(async (): Promise<unknown> => null);
  readonly quitAndInstall = vi.fn();
  private readonly listeners = new Map<string, (value: never) => void>();

  on(event: 'update-downloaded', listener: (info: { version: string }) => void): this;
  on(event: 'error', listener: (error: Error) => void): this;
  on(event: string, listener: (value: never) => void): this {
    this.listeners.set(event, listener);
    return this;
  }

  emit(event: 'update-downloaded' | 'error', value: { version: string } | Error): void {
    (this.listeners.get(event) as ((value: unknown) => void) | undefined)?.(value);
  }
}

function start(updater: FakeUpdater, choice = 1) {
  const asked: string[] = [];
  const logged: string[] = [];
  const timers: number[] = [];
  let again: (() => void) | undefined;
  startUpdates({
    updater,
    ask: async (message, buttons) => {
      asked.push(message, ...buttons);
      return choice;
    },
    text: desktopText,
    label: desktopLabel,
    log: (message) => {
      logged.push(message);
    },
    every: (ms, run) => {
      timers.push(ms);
      again = run;
    },
  });
  return { asked, logged, timers, again: () => again?.() };
}

describe('desktop updates from the server (M1c-2, decision C2)', () => {
  it('downloads by itself, installs on quit, and checks at start and every 6 hours', () => {
    const updater = new FakeUpdater();
    const run = start(updater);
    expect(updater.autoDownload).toBe(true);
    expect(updater.autoInstallOnAppQuit).toBe(true);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(run.timers).toEqual([CHECK_EVERY_MS]);
    expect(CHECK_EVERY_MS).toBe(6 * 60 * 60 * 1000);
    run.again();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('asks once, in Arabic then English, and "Restart now" restarts into the new version', async () => {
    const updater = new FakeUpdater();
    const run = start(updater, 0);
    updater.emit('update-downloaded', { version: '0.1.1' });
    updater.emit('update-downloaded', { version: '0.1.1' });
    await vi.waitFor(() => expect(updater.quitAndInstall).toHaveBeenCalledWith(false, true));
    expect(run.asked).toEqual([desktopText('desktop.updateReady', { version: '0.1.1' }), desktopLabel('desktop.updateRestart'), desktopLabel('desktop.updateLater')]);
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it('"Later" leaves the update for the next quit', async () => {
    const updater = new FakeUpdater();
    const run = start(updater, 1);
    updater.emit('update-downloaded', { version: '0.1.1' });
    await vi.waitFor(() => expect(run.asked).toHaveLength(3));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    expect(updater.autoInstallOnAppQuit).toBe(true);
  });

  it('a failed check (offline is normal on a site) is only logged, never shown', async () => {
    const updater = new FakeUpdater();
    updater.checkForUpdates.mockRejectedValueOnce(new Error('net::ERR_INTERNET_DISCONNECTED'));
    const run = start(updater);
    updater.emit('error', new Error('net::ERR_NAME_NOT_RESOLVED'));
    await vi.waitFor(() => expect(run.logged).toHaveLength(2));
    expect(run.logged.every((line) => line.startsWith('update check failed: net::'))).toBe(true);
    expect(run.asked).toEqual([]);
  });
});
```

`apps/desktop/src/messages.test.ts` (الملف كله):
```ts
import { describe, expect, it } from 'vitest';
import { desktopLabel, desktopText } from './messages';

describe('desktop dialogs (M1b: Electron messages from the catalog)', () => {
  it('says it in Arabic, then in English', () => {
    const text = desktopText('desktop.portInUse', { port: 40031 });
    expect(text).toBe('البورت 40031 مستخدم من برنامج تاني. اقفله وافتح إنجاز تاني.\n\nPort 40031 is used by another program. Close it and open ENGAZ again.');
  });

  it('labels a button in both languages on one line (M1c-2)', () => {
    expect(desktopLabel('desktop.updateLater')).toBe('بعدين / Later');
  });
});
```

Run: `pnpm --filter @engaz/desktop test`
Expected: FAIL: `Failed to resolve import "./updates"` و`desktopLabel is not a function` (والمفاتيح الجديدة مش في القاموس).

- [ ] **Step 2: اكتب الكود**

```bash
npm view electron-updater@6.8.11 version engines
pnpm --filter @engaz/desktop add -D electron-updater@6.8.11
```
(المتوقع من `npm view`: `version = '6.8.11'` ومفيش `engines` بيرفض Node 26؛ غير كده وقف واسأل. `electron-updater` كود JavaScript بس ومن غير install script، فـ `pnpm install` مابيطبعش build scripts جديدة، وesbuild بيجمّعه في `dist/main.cjs`، فالتطبيق المتسطب مالوش `node_modules`.)

`apps/desktop/src/updates.ts`:
```ts
import type { MessageKey, MessageParams } from '@engaz/i18n';

/** The part of electron-updater's NsisUpdater that startUpdates drives (structural, so a test passes a fake). */
export interface Updater {
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  on(event: 'update-downloaded', listener: (info: { version: string }) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

export interface UpdateDeps {
  updater: Updater;
  /** Shows the question; resolves with the index of the chosen button. */
  ask(message: string, buttons: [string, string]): Promise<number>;
  text(key: MessageKey, params?: MessageParams): string;
  label(key: MessageKey): string;
  log(message: string): void;
  every(ms: number, run: () => void): void;
}

export const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

/**
 * The installed desktop app updates itself from the server it talks to (spec 5.13, decision C2). It downloads in the
 * background and asks once before it restarts; "Later" installs on the next quit, and the user's data stays where it is
 * (an update replaces the program only). Offline is the normal state on a site, so a failed check is only logged and
 * tried again later: the user never sees an update error.
 */
export function startUpdates(deps: UpdateDeps): void {
  const { updater } = deps;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  let asked = false;
  updater.on('error', (error) => deps.log(`update check failed: ${error.message}`));
  updater.on('update-downloaded', (info) => {
    if (asked) return;
    asked = true;
    void deps
      .ask(deps.text('desktop.updateReady', { version: info.version }), [deps.label('desktop.updateRestart'), deps.label('desktop.updateLater')])
      .then((choice) => {
        if (choice === 0) updater.quitAndInstall(false, true);
      });
  });
  const check = (): void => {
    void updater.checkForUpdates().catch((error: unknown) => deps.log(`update check failed: ${error instanceof Error ? error.message : String(error)}`));
  };
  check();
  deps.every(CHECK_EVERY_MS, check);
}
```

`apps/desktop/src/messages.ts` (الملف كله):
```ts
import { createTranslator, type MessageKey, type MessageParams } from '@engaz/i18n';

const arabic = createTranslator('ar');
const english = createTranslator('en');

/** The main process does not know the user's language, so a dialog says it in Arabic, then in English. */
export function desktopText(key: MessageKey, params?: MessageParams): string {
  return `${arabic(key, params)}\n\n${english(key, params)}`;
}

/** A dialog button: both languages on one line. */
export function desktopLabel(key: MessageKey): string {
  return `${arabic(key)} / ${english(key)}`;
}
```

في `packages/i18n/src/messages/ar.ts` بعد السطر `'desktop.loadFailed': ...` (M1c-1 Task 12) ضيف:
```ts
  // M1c-2 Task 5 (desktop updates: Arabic, then English)
  'desktop.updateReady': 'نسخة جديدة من إنجاز ({version}) نزلت. تقفل البرنامج وتفتحه دلوقتي عشان تتسطب؟ لو اخترت بعدين، هتتسطب لما تقفله. بياناتك مش هتتلمس.',
  'desktop.updateRestart': 'اقفل وافتح دلوقتي',
  'desktop.updateLater': 'بعدين',
```
وفي `packages/i18n/src/messages/en.ts` بعد السطر `'desktop.loadFailed': ...` ضيف:
```ts
  // M1c-2 Task 5 (desktop updates: Arabic, then English)
  'desktop.updateReady': 'A new ENGAZ version ({version}) is downloaded. Restart now to install it? If you choose Later, it installs when you close ENGAZ. Your data is not touched.',
  'desktop.updateRestart': 'Restart now',
  'desktop.updateLater': 'Later',
```

في `apps/desktop/src/main.ts`:

بدّل:
```ts
import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from 'electron';
```
بـ:
```ts
import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } from 'electron';
import { NsisUpdater } from 'electron-updater';
```
وبدّل:
```ts
import { desktopText } from './messages';
```
بـ:
```ts
import { desktopLabel, desktopText } from './messages';
```
وبدّل:
```ts
import { createStaticServer } from './static-server';
```
بـ:
```ts
import { createStaticServer } from './static-server';
import { startUpdates } from './updates';
```
وبدّل:
```ts
      mainWindow.loadURL(ORIGIN).catch((error: Error) => showError(desktopText('desktop.loadFailed', { reason: error.message })));
```
بـ:
```ts
      mainWindow.loadURL(ORIGIN).catch((error: Error) => showError(desktopText('desktop.loadFailed', { reason: error.message })));
      // M1c-2: the installed Windows app updates itself from the server it talks to (decision C2). Never in development
      // or a check: an unpackaged app has no app-update.yml.
      if (app.isPackaged && process.platform === 'win32') {
        startUpdates({
          updater: new NsisUpdater(),
          ask: async (message, buttons) =>
            (await dialog.showMessageBox({ type: 'info', title: 'ENGAZ', message, buttons, defaultId: 0, cancelId: 1, noLink: true })).response,
          text: desktopText,
          label: desktopLabel,
          log: (message) => console.warn(message),
          every: (ms, run) => {
            setInterval(run, ms).unref();
          },
        });
      }
```

- [ ] **Step 3: شغّل الاختبارات والبناء**

Run:
```bash
pnpm install
pnpm --filter @engaz/desktop test && pnpm --filter @engaz/i18n test && pnpm typecheck && pnpm lint
pnpm --filter @engaz/desktop build && grep -c 'NsisUpdater' apps/desktop/dist/main.cjs
```
Expected: desktop `53 passed` (48 + 4 + 1)، i18n `87 passed` (القاموسين متطابقين)، typecheck والـ lint نضاف، والـ grep أكبر من 0 (electron-updater جوه الـ bundle). فحص الديسكتوب المستخبي بتاع M1c-1 (`e2e/desktop/six-roles.mjs`) مابيتأثرش: التطبيق مش متسطب فالتحديث مابيبدأش.

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints)، وبعدين:
```bash
git add apps/desktop packages/i18n pnpm-lock.yaml
git commit -m "feat(desktop): auto-update from the server it talks to; asks once, installs on quit, offline is silent"
git push
```

---

### Task 6: EAS (Android وiOS) وهوية نسخ الناس وفحص الـ APK على الـ emulator

**Files:**
- Create: `apps/app/app.config.ts`، `apps/app/eas.json`، `apps/app/src/release-config.test.ts`
- Create: `e2e/android/release.sh`، `e2e/android/flows/release-home.yaml`
- Modify: `apps/app/app.json`

**Interfaces:**
- Consumes: `apps/app/app.json` (ومنه `android.allowBackup: false` من M1c-1 Task 11)؛ `e2e/android/lib.sh` (`ENGAZ_ANDROID_SERIAL`، `adb_`، `is_engaz_test`، `redact`) من M1c-1 Task 17؛ الـ testIDs `login-identifier` و`login-password` و`pin`.
- Produces:
  - `appConfig({ config }): ExpoConfig` (default export) و`RELEASE_ID = 'com.engaz.erp'` في `apps/app/app.config.ts`: `APP_VARIANT=release` → `com.engaz.erp` على المنصتين (تطبيق الديمو والتجربة على حساب أحمد، قرار C10 بعد D3)، وأي build تاني بيفضل `com.engaz.erp.dev`؛ والباقي من `app.json` زي ما هو.
  - `apps/app/eas.json`: `requireCommit: true`، و`appVersionSource: remote`، وبروفايل `base` (Node 26.13.1، pnpm 12.23.0، `APP_VARIANT=release`، وعناوين staging العامة)، و`demo-android` (APK internal، قرار C5)، و`testflight` (store)، و`adhoc` (internal iOS، البديل)، و`submit.testflight`.
  - `app.json`: `version` `0.1.0`.
  - `e2e/android/release.sh <apk>` (بـ `E2E_EMAIL` و`E2E_PASSWORD` و`E2E_TITLE_AR`): الـ APK بتاع EAS على `engaz-test`: من غير backup (C14)، ومستخدم بيوصل لرئيسيته على السيرفر اللي الـ APK اتبنى له. الباسورد بيوصل لـ Maestro في `MAESTRO_PASSWORD` من البيئة (مش على سطر أمر)، والـ debug output بتاع Maestro في فولدر مؤقت بيتمسح. Task 15 بيشغّله.
  - app: 122 → 126.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/app/src/release-config.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import appConfig, { RELEASE_ID } from '../app.config';

interface EasProfile {
  extends?: string;
  distribution?: string;
  env?: Record<string, string>;
  android?: { buildType?: string };
}

const appJson = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')) as { expo: ExpoConfig };
const easJson = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8')) as { cli: { requireCommit?: boolean }; build: Record<string, EasProfile> };

function resolve(variant: string): ExpoConfig {
  vi.stubEnv('APP_VARIANT', variant);
  return appConfig({ config: appJson.expo });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the app people install (M1c-2, decisions C5 and C10)', () => {
  it('a release build is com.engaz.erp on both platforms and keeps the name إنجاز', () => {
    const config = resolve('release');
    expect(config.ios?.bundleIdentifier).toBe(RELEASE_ID);
    expect(config.android?.package).toBe(RELEASE_ID);
    expect(RELEASE_ID).toBe('com.engaz.erp');
    expect(config.name).toBe('إنجاز');
  });

  it('every other build stays com.engaz.erp.dev', () => {
    for (const variant of ['', 'development', 'Release']) {
      const config = resolve(variant);
      expect(config.ios?.bundleIdentifier, variant).toBe('com.engaz.erp.dev');
      expect(config.android?.package, variant).toBe('com.engaz.erp.dev');
    }
  });

  it('keeps app.json otherwise: no Android backup (C14), the same plugins, version 0.1.0', () => {
    const config = resolve('release');
    expect(config.android?.allowBackup).toBe(false);
    expect(config.plugins).toEqual(appJson.expo.plugins);
    expect(config.version).toBe('0.1.0');
  });

  it('EAS builds committed code only, for the demo server, with nothing secret in eas.json', () => {
    expect(easJson.cli.requireCommit).toBe(true);
    const { base, 'demo-android': demo, testflight, adhoc } = easJson.build;
    expect(base?.env).toEqual({
      APP_VARIANT: 'release',
      EXPO_PUBLIC_API_URL: 'https://fin.ahmedhelal.dev',
      EXPO_PUBLIC_POWERSYNC_URL: 'https://fin.ahmedhelal.dev/powersync',
    });
    expect(demo).toMatchObject({ extends: 'base', distribution: 'internal', android: { buildType: 'apk' } });
    expect(testflight).toMatchObject({ extends: 'base', distribution: 'store' });
    expect(adhoc).toMatchObject({ extends: 'base', distribution: 'internal' });
    for (const profile of Object.values(easJson.build)) {
      for (const key of Object.keys(profile.env ?? {})) expect(key === 'APP_VARIANT' || key.startsWith('EXPO_PUBLIC_'), key).toBe(true);
    }
  });
});
```

Run: `pnpm --filter @engaz/app test`
Expected: FAIL: `Failed to resolve import "../app.config"`.

- [ ] **Step 2: اكتب الإعدادات**

`apps/app/app.config.ts`:
```ts
import type { ExpoConfig } from 'expo/config';

/** The application id of the builds people install (decision C10). */
export const RELEASE_ID = 'com.engaz.erp';

/**
 * Decision C10: a build for people (APP_VARIANT=release, set by every EAS profile in eas.json) is com.engaz.erp; every
 * other build keeps app.json's com.engaz.erp.dev, so a developer's phone keeps the two apart. Everything else, the
 * Android backup rule included (C14), comes from app.json as it is.
 */
export default function appConfig({ config }: { config: Partial<ExpoConfig> }): ExpoConfig {
  const release = process.env.APP_VARIANT === 'release';
  return {
    ...config,
    name: config.name ?? 'إنجاز',
    slug: config.slug ?? 'engaz-erp',
    ios: { ...config.ios, ...(release ? { bundleIdentifier: RELEASE_ID } : {}) },
    android: { ...config.android, ...(release ? { package: RELEASE_ID } : {}) },
  };
}
```

`apps/app/eas.json`:
```json
{
  "cli": {
    "version": ">= 27.11.0",
    "appVersionSource": "remote",
    "requireCommit": true
  },
  "build": {
    "base": {
      "node": "26.13.1",
      "pnpm": "12.23.0",
      "env": {
        "APP_VARIANT": "release",
        "EXPO_PUBLIC_API_URL": "https://fin.ahmedhelal.dev",
        "EXPO_PUBLIC_POWERSYNC_URL": "https://fin.ahmedhelal.dev/powersync"
      }
    },
    "demo-android": {
      "extends": "base",
      "distribution": "internal",
      "autoIncrement": true,
      "android": {
        "buildType": "apk"
      }
    },
    "testflight": {
      "extends": "base",
      "distribution": "store",
      "autoIncrement": true
    },
    "adhoc": {
      "extends": "base",
      "distribution": "internal",
      "autoIncrement": true
    }
  },
  "submit": {
    "testflight": {}
  }
}
```

في `apps/app/app.json` بدّل:
```json
    "version": "0.0.1",
```
بـ:
```json
    "version": "0.1.0",
```

`e2e/android/flows/release-home.yaml`:
```yaml
appId: com.engaz.erp
---
# The EAS release build against the server it was built for (M1c-2 Task 15): sign in, set the PIN, reach the home.
# EMAIL and TITLE_AR come from the caller (maestro -e). The password comes from MAESTRO_PASSWORD in the environment
# (Maestro reads MAESTRO_* variables), so it is never on a command line; release.sh masks it in the log.
- launchApp:
    clearState: true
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
- extendedWaitUntil:
    visible: ${TITLE_AR}
    timeout: 120000
```

`e2e/android/release.sh`:
```bash
#!/usr/bin/env bash
# The EAS release APK (com.engaz.erp) on the headless engaz-test emulator (M1c-2 Task 15): it installs, it allows no
# backup (decision C14), and a user reaches their home on the server the APK was built for. Never a physical phone and
# never another project's emulator (lib.sh). The password comes from the environment, reaches Maestro as
# MAESTRO_PASSWORD (never on a command line, where ps shows it), and is masked in the log. Maestro's debug output, which
# keeps the flow's resolved inputs, goes to a temporary folder this script deletes.
#   E2E_EMAIL=engineer1@engaz.test E2E_PASSWORD=... E2E_TITLE_AR=عهدتي bash e2e/android/release.sh <apk>
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
. "$ROOT/e2e/android/lib.sh"
APK=${1:?usage: release.sh <apk>}
: "${E2E_EMAIL:?E2E_EMAIL is required}" "${E2E_PASSWORD:?E2E_PASSWORD is required}" "${E2E_TITLE_AR:?E2E_TITLE_AR is required}"
RELEASE_ID=com.engaz.erp
OUT=${E2E_OUT:-$ROOT/e2e/out}
mkdir -p "$OUT"
DEBUG=$(mktemp -d)
trap 'rm -rf "$DEBUG"' EXIT
is_engaz_test || { echo "FAIL: $ENGAZ_ANDROID_SERIAL is not the engaz-test emulator (run start-emulator.sh)" >&2; exit 1; }

adb_ uninstall "$RELEASE_ID" >/dev/null 2>&1 || true
adb_ install "$APK" >/dev/null
if adb_ shell dumpsys package "$RELEASE_ID" | tr -d '\r' | grep -E '^ +(pkgFlags|flags)=' | grep -q ALLOW_BACKUP; then
  echo 'FAIL release no-backup: the package allows backup'
  exit 1
fi
echo 'PASS release no-backup'

log="$OUT/maestro-release-home.log"
export MAESTRO_PASSWORD="$E2E_PASSWORD"
# redact (lib.sh) masks the secret it reads from the environment; both names carry it.
if maestro --device "$ENGAZ_ANDROID_SERIAL" test --debug-output "$DEBUG" -e EMAIL="$E2E_EMAIL" -e TITLE_AR="$E2E_TITLE_AR" \
  "$ROOT/e2e/android/flows/release-home.yaml" 2>&1 | DEV_SEED_PASSWORD="$E2E_PASSWORD" redact >"$log"; then
  echo "PASS release home ($E2E_EMAIL)"
else
  echo "FAIL release home (log with the password masked: $log)"
  tail -n 40 "$log"
  exit 1
fi
```

```bash
chmod +x e2e/android/release.sh
```

- [ ] **Step 3: شغّل الاختبارات وفحص الإعدادات (من غير حساب Expo)**

Run:
```bash
pnpm --filter @engaz/app test && pnpm typecheck && pnpm lint
(cd apps/app && APP_VARIANT=release npx expo config --type public --json) | node -e "const c = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(c.ios.bundleIdentifier, c.android.package, c.android.allowBackup, c.version)"
(cd apps/app && npx expo config --type public --json) | node -e "const c = JSON.parse(require('fs').readFileSync(0, 'utf8')); console.log(c.ios.bundleIdentifier, c.android.package)"
bash -n e2e/android/release.sh && npx --yes js-yaml@4.3.2 e2e/android/flows/release-home.yaml >/dev/null && echo 'flow ok'
grep -c -- '-e PASSWORD=' e2e/android/release.sh
```
Expected: app `126 passed` (122 + 4)؛ typecheck والـ lint نضاف؛ `com.engaz.erp com.engaz.erp false 0.1.0`؛ ثم `com.engaz.erp.dev com.engaz.erp.dev`؛ و`flow ok` (الـ flow فيه مستندين YAML، و`js-yaml` بيقراهم الاتنين)؛ و`0` (الباسورد مابيعدّيش على سطر أمر Maestro). فحص الـ APK نفسه بيحتاج build من EAS وسيرفر شغال بـ M1c، فبيتعمل في Task 15 (build الـ release بيمنع http، فمايتجربش قصاد الـ dev stack المحلي).

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints)، وبعدين:
```bash
git add apps/app/app.config.ts apps/app/eas.json apps/app/app.json apps/app/src/release-config.test.ts e2e/android/release.sh e2e/android/flows/release-home.yaml
git commit -m "feat(app): release identity com.engaz.erp, EAS profiles for the demo APK, TestFlight and ad hoc, and an emulator check for the APK"
git push
```

---

### Task 7: فحص الأدوار الستة على سيرفر منشور (شركة الفحص)

**Files:**
- Create: `e2e/web/remote-roles.mjs`، `e2e/staging-check-plan.json`
- Modify: `infra/server/smoke.sh`

**Interfaces:**
- Consumes: `ROLES` و`checkRole(page, entry, { desktop }, password)` من `e2e/lib/roles.mjs`، و`check` و`WEB_URL` (M1c-1 Task 16)؛ `demoPlanSchema` وCLI `apply` بتاع `@engaz/admin` (M1c-1 Task 8، بيطبع تقرير JSON فيه `users[].email` و`users[].password`)؛ ناتج `bootstrap-company.mjs` (سطر JSON فيه `companyId` و`email` و`password`)؛ `smoke.sh` (M1c-1 Tasks 15 و16).
- Produces:
  - `node e2e/web/remote-roles.mjs <owner.local.json> <users.local.json>` (بـ `E2E_WEB_URL`): كل دور من الستة بيدخل في context جديد (Chromium headless) ويشوف رئيسيته بالعربي (RTL) ثم بالإنجليزي (LTR)، والباسوردات من الملفين بس ومابتتطبعش.
  - `e2e/staging-check-plan.json`: مستخدمين شركة الفحص الخمسة بنفس إيميلات `ROLES` (قرار C19)، ومشروع `CHK1`، وخزنة.
  - `smoke.sh` بيشغّل `remote-roles.mjs` كمان (بمستخدمين الـ seed وباسورد التشغيلة، في فولدر مؤقت برا `$OUT` بيتمسح بعدها، فمابيدخلش في logs الـ CI)، فبيتجرب في كل CI قبل ما يتشغّل على السيرفر.

- [ ] **Step 1: اكتب السكريبت والخطة**

`e2e/web/remote-roles.mjs`:
```js
// The six roles on a deployed server (M1c-2): each user of the check company signs in on the web build that server
// serves, in a fresh browser context, and sees their home in Arabic (right to left), then in English. Headless
// Chromium. The users and their passwords come from two local files only (mode 600, git-ignored), never printed.
//   E2E_WEB_URL=https://<server> node e2e/web/remote-roles.mjs <owner.local.json> <users.local.json>
// owner.local.json is bootstrap-company's output ({ email, password }); users.local.json is `admin apply`'s report.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { check } from '../lib/check.mjs';
import { WEB_URL } from '../lib/env.mjs';
import { checkRole, ROLES } from '../lib/roles.mjs';

const [ownerFile, usersFile] = process.argv.slice(2);
if (!ownerFile || !usersFile) throw new Error('usage: remote-roles.mjs <owner.local.json> <users.local.json>');
const owner = JSON.parse(readFileSync(ownerFile, 'utf8'));
const { users } = JSON.parse(readFileSync(usersFile, 'utf8'));
const passwords = new Map([[owner.email, owner.password], ...users.map((user) => [user.email, user.password])]);

const browser = await chromium.launch({ headless: true });
try {
  for (const entry of ROLES) {
    const password = passwords.get(entry.email);
    if (!password) throw new Error(`no password for ${entry.email} in the local files`);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(WEB_URL);
    await checkRole(page, entry, { desktop: true }, password);
    check(true, `remote ${entry.role}: home in Arabic, then English, on ${new URL(WEB_URL).host}`);
    await context.close();
  }
} finally {
  await browser.close();
}
```

`e2e/staging-check-plan.json`:
```json
{
  "projects": [{ "code": "CHK1", "name": "مشروع الفحص" }],
  "users": [
    { "email": "accountant@engaz.test", "name": "محاسب الفحص", "role": "accountant" },
    { "email": "treasurer@engaz.test", "name": "أمين خزنة الفحص", "role": "treasurer" },
    { "email": "storekeeper@engaz.test", "name": "أمين مخزن الفحص", "role": "storekeeper" },
    { "email": "engineer1@engaz.test", "name": "مهندس الفحص", "role": "engineer", "projects": ["CHK1"] },
    { "email": "auditor@engaz.test", "name": "مراجع الفحص", "role": "auditor" }
  ],
  "cashBoxes": [{ "name": "خزنة الفحص", "kind": "cash", "accountCode": "1101-CHK" }]
}
```

في `infra/server/smoke.sh` بدّل:
```bash
node e2e/web/sign-out-export-wipe.mjs
```
بـ:
```bash
node e2e/web/sign-out-export-wipe.mjs
# M1c-2: the deployed-server check, here with the seed's users (this run's password, one for all of them). The two
# files sit outside $OUT, which a failed CI run uploads, and go right after.
CREDS=$(mktemp -d)
node -e 'const fs = require("fs"); const p = process.env.DEV_SEED_PASSWORD; fs.writeFileSync(process.argv[1], JSON.stringify({ email: "owner@engaz.test", password: p }), { mode: 0o600 }); fs.writeFileSync(process.argv[2], JSON.stringify({ users: ["accountant", "treasurer", "storekeeper", "engineer1", "auditor"].map((name) => ({ email: `${name}@engaz.test`, password: p })) }), { mode: 0o600 });' \
  "$CREDS/owner.local.json" "$CREDS/users.local.json"
node e2e/web/remote-roles.mjs "$CREDS/owner.local.json" "$CREDS/users.local.json"
rm -rf "$CREDS"
```

- [ ] **Step 2: اتأكد إن خطة الفحص صحيحة**

Run:
```bash
pnpm --filter @engaz/admin exec tsx -e "(async () => { const { readFileSync } = await import('node:fs'); const { demoPlanSchema } = await import('./src/plan.ts'); const plan = demoPlanSchema.parse(JSON.parse(readFileSync('../../e2e/staging-check-plan.json', 'utf8'))); console.log(plan.users.map((user) => user.email).join(' ')); })()"
node -e "const roles = ['owner','accountant','treasurer','storekeeper','engineer1','auditor'].map((n) => n + '@engaz.test'); const plan = require('./e2e/staging-check-plan.json'); const all = ['owner@engaz.test', ...plan.users.map((u) => u.email)]; if (JSON.stringify(all) !== JSON.stringify(roles)) process.exit(1); console.log('same six e-mails as e2e/lib/roles.mjs')"
```
Expected: `accountant@engaz.test treasurer@engaz.test storekeeper@engaz.test engineer1@engaz.test auditor@engaz.test`، ثم `same six e-mails as e2e/lib/roles.mjs`.

- [ ] **Step 3: شغّل الـ smoke كله (ومعاه الفحص الجديد)**

Run:
```bash
pnpm lint
bash infra/server/smoke.sh local
```
Expected: كل سطور `smoke.sh` بتاعة M1c-1 Tasks 15 و16 (converge `36/36 PASS`، وسطور الويب وC1 والخروج والديسكتوب، وسطر `backup repo2 type=…` على الشاشة و`backup done` في `$OUT/backup.log` (الـ smoke بيكتب ناتج الباك أب هناك مش على الشاشة)، و`PASS restore drill repo1`، و`PASS restore drill repo2` على MinIO المحلي)، ومعاهم 6 سطور `PASS remote <role>: home in Arabic, then English, on localhost:8081`، وفي الآخر `PASS smoke (local)`. مفيش نافذة على الشاشة، ومفيش حاجة شغالة بعدها، ومفيش `owner.local.json` ولا `users.local.json` تحت `$OUT`.

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints)، وبعدين:
```bash
git add e2e/web/remote-roles.mjs e2e/staging-check-plan.json infra/server/smoke.sh
git commit -m "test(e2e): the six roles on a deployed server from local credential files; smoke and CI run it too"
git push
```
بعد الـ push، الـ CI (M1c-1 Task 18) بيشغّل `smoke.sh ci` وفيه الفحص الجديد؛ استنى الـ run يخلص أخضر قبل Task 8 (`gh run watch` على آخر run للفرع).

---

### Task 8: [نقط توقف] ملف النشر المحلي، وفحص السيرفر (قراية بس)، ونسخة احتياطية كاملة لـ staging

**Files:** مفيش ملف في الريبو. محلي بس: `.superpowers/deploy.env`، وسطرين في `SERVER.md` لو ناقصين.

**Interfaces:**
- Consumes: `lib.sh` و`run.sh` و`backup.sh` و`hosts.sh` (Task 1)؛ `SERVER.md`؛ تقرير M0 Task 15 وbrief بتاعه (فولدر الباك أب في Step 2، وفولدر الويب في Step 7).
- Produces: `.superpowers/deploy.env` (صلاحية 600، متجاهل في git)؛ سطر `<backup-dir>` وسطر `<web-root>` في `SERVER.md` (محلي)؛ نتيجة فحص منافذ SMTP بتاعة Gmail (465 و587) من السيرفر (قرار C11، وD4 لو الاتنين مقفولين)؛ والباك أبات دي على السيرفر، ومساراتها في تقرير الـ task (هي الرجوع لـ Tasks 9 لـ 11): `*-staging-app.tgz` (كود M0 و`.env` بتاعه)، و`*-nginx-engaz.tgz`، و`*-web-root.tgz`، و`*-staging-m0.sql.gz`، و`hosts-m1c-start.txt` (مرجع بس؛ كل خطوة بعد كده بتاخد snapshot بتاعها).

- [ ] **Step 1: `SERVER.md` وملف النشر المحلي (على جهاز المطوّر بس، من غير السيرفر)**

أولاً `SERVER.md` (محلي ومستثنى من git): لو مافيهوش سطر لفولدر الباك أب ولفولدر الويب بتوع ENGAZ، ضيفهم من تقرير M0 بالقيم الحقيقية مكان `<backup-dir>` و`<web-root>` (القيم دي بتتكتب هنا وفي `deploy.env` بس):
```bash
grep -c 'ENGAZ backup folder\|ENGAZ web root' SERVER.md
cat >> SERVER.md <<'EOF'

## ENGAZ (fin.ahmedhelal.dev)
- **ENGAZ backup folder:** `<backup-dir>` (M0 Task 15 report, Step 2: every M0 backup is under `<backup-dir>/engaz/`). Retention: the ENGAZ backups there are kept 30 days, then the monthly cleanup of the M1c-2 runbook removes them (never `pgbackrest/`, repo1).
- **ENGAZ web root:** `<web-root>` (M0 Task 15 report, Step 7 "web deploy"; the full path is in the M0 Task 15 brief, Step 7). Its owner and group stay the panel's: publish.sh reads them before a change and puts them back.
EOF
grep -c 'ENGAZ backup folder\|ENGAZ web root' SERVER.md
```
المتوقع: أول `grep` بيطبع `0` (ضيف) أو `2` (موجودين، ماتضيفش ولا تشغّل `cat`)؛ وبعد الإضافة `2`.

بعدين اكتب `.superpowers/deploy.env` بالقيم الحقيقية من `SERVER.md` مكان الأماكن (ده الشكل بس):
```bash
umask 077
cat > .superpowers/deploy.env <<'EOF'
# Local only (git-ignored with .superpowers/). The values come from SERVER.md and never go anywhere else.
ENGAZ_SERVER='<ssh-user>@<server>'
# The absolute path of the SSH key SERVER.md names, written out in full: no tilde (rsync would hand ssh another path).
ENGAZ_SSH_KEY='<the absolute path of the SSH key in SERVER.md>'
ENGAZ_REMOTE_BACKUP_DIR='<backup-dir>'
ENGAZ_REMOTE_CONF_DIR='<domain-conf-dir>'
ENGAZ_REMOTE_WEB_ROOT='<web-root>'
ENGAZ_REMOTE_WEB_OWNER='<panel-user>'
ENGAZ_REMOTE_APP_DIR=/opt/engaz-staging
ENGAZ_PUBLIC_URL=https://fin.ahmedhelal.dev
EOF
git check-ignore -q .superpowers/deploy.env && echo ignored
grep -c '<' .superpowers/deploy.env
stat -f '%Lp' .superpowers/deploy.env
set -a; . .superpowers/deploy.env; set +a
bash -c '. infra/server/deploy/lib.sh && need_site_dir ENGAZ_REMOTE_CONF_DIR ENGAZ_REMOTE_WEB_ROOT && echo "deploy.env ok: the key is readable and both folders are $(site_host) folders"'
git status --short
```
Expected: `ignored`، و`0` (مفيش مكان فاضي)، و`600`، و`deploy.env ok: the key is readable and both folders are fin.ahmedhelal.dev folders` (من غير أي اتصال بالسيرفر)، و`git status` مابيطلّعش الملف. لو `lib.sh` قال إن فولدر مش بتاع الدومين، أو إن `ENGAZ_PUBLIC_URL` مالوش host، أو إن فولدر الإعدادات وفولدر الويب نفس الفولدر أو واحد جوه التاني: القيمة غلط في `deploy.env`، وقف وراجعها مع أحمد. ممنوع أي قيمة من الملف في الشات أو في أي ملف تاني.

- [ ] **Step 2: [نقطة توقف للمالك] فحص السيرفر (قراية بس)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أوامر على السيرفر بتقرا بس، ومابتغيّرش حاجة.

- **قبل (الباك أب):** مفيش حاجة بتتغيّر.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R() { bash infra/server/deploy/run.sh "$@"; }
  R 'docker compose version --short'
  R 'nginx -V 2>&1 | grep -o with-http_realip_module'
  R 'free -m | sed -n 2p; df -h / | tail -n 1'
  R 'ss -ltn | grep -E ":(3110|8110|5442|3410) " || true'
  R "docker ps -a --filter label=com.docker.compose.project=engaz-staging --format '{{.Names}} {{.Status}}'"
  R 'docker volume ls -q --filter name=engaz-staging_'
  R 'ls -l /opt/engaz-staging/repo/infra/staging/.env'
  R 'for port in 465 587; do if timeout 5 bash -c "</dev/tcp/smtp.gmail.com/$port" 2>/dev/null; then echo "smtp-$port open"; else echo "smtp-$port closed"; fi; done'
  bash infra/server/deploy/hosts.sh snapshot m1c-start
  ```
- **التحقق:** نسخة compose `2.24.0` أو أحدث (الملف بيستخدم `env_file: required`)؛ `with-http_realip_module`؛ عمود `available` في `free` أكبر من 2500 (حدود الـ stack الجديد مجموعها حوالي 3.7GB كحد أقصى، والاستخدام العادي أقل من 1.5GB) والمساحة الفاضية أكبر من 20G؛ البورتات `3110` و`8110` و`5442` بس (بتوع M0) و`3410` فاضي؛ الكونتينرات الأربعة `engaz-staging-api-1` و`engaz-staging-powersync-1` و`engaz-staging-pg-db-1` و`engaz-staging-pg-storage-1` شغالة؛ الـ volumes `engaz-staging_pg_data` و`engaz-staging_pg_storage_data`؛ الـ `.env` موجود؛ سطر SMTP واحد على الأقل `open` (سجّل أنهي بورت في التقرير: Task 12 بيستخدمه)؛ و`N other sites recorded (m1c-start)` وN أكبر من 0. لو أي حاجة من دول مختلفة: **وقف واسأل** (مثلاً compose أقدم محتاج تحديث على السيرفر، وده تغيير لوحده بموافقة).
- **لو `smtp-465 closed` و`smtp-587 closed` الاتنين (قرار D4):** وقف، وادّي أحمد النص ده يبعته لمزود الاستضافة من حسابه (هو بيحط اسم السيرفر أو رقم الخدمة مكان `<server>`):
  ```
  Subject: Outbound SMTP (587 or 465) for monitoring alerts

  Hello,
  Our server <server> needs to send monitoring alerts by email through Gmail (smtp.gmail.com), on port 587
  (STARTTLS) or 465 (SSL/TLS). Connections from the server to these ports do not open today. Could you please allow
  outbound TCP to smtp.gmail.com on port 587 or 465 for this server? It is used only for a few alert emails to our
  own address.

  Thank you.
  ```
  وبعدين كمّل الخطة: المراقبة بتشتغل من غير تنبيهات لحد ما البورت يتفتح (Task 12 Step 2 بيسيب إشعار الإيميل، والـ Runbook بيضيفه لما يتفتح). الإيميل بيفضل القناة؛ مفيش قناة تانية من غير قرار أحمد.
- **الرجوع:** مفيش.

- [ ] **Step 3: [نقطة توقف للمالك] نسخة احتياطية لكل حاجة M1c هيغيّرها**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتعمل ملفات جديدة في `<backup-dir>/engaz/` بس، ومن غير ما حاجة شغالة تتلمس.

- **قبل (الباك أب):** الخطوة دي هي الباك أب.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R() { bash infra/server/deploy/run.sh "$@"; }
  B() { bash infra/server/deploy/backup.sh "$@"; }
  B staging-app /opt/engaz-staging
  B nginx-engaz "$ENGAZ_REMOTE_CONF_DIR" /etc/nginx/conf.d/engaz-upgrade-map.conf
  B web-root "$ENGAZ_REMOTE_WEB_ROOT"
  DUMP="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-staging-m0.sql.gz"
  R "set -o pipefail; docker exec engaz-staging-pg-db-1 sh -c 'pg_dumpall -U \"\$POSTGRES_USER\"' | gzip > '$DUMP' && chmod 600 '$DUMP' && gunzip -t '$DUMP' && zcat '$DUMP' | grep -c '^CREATE TABLE'"
  R "ls -l '$ENGAZ_REMOTE_BACKUP_DIR/engaz' | tail -n 6"
  ```
- **التحقق:** كل `backup.sh` بيطبع مسار ملف؛ الـ dump بيعدّي `gunzip -t` وعدد `CREATE TABLE` أكبر من 0؛ الملفات كلها `-rw-------`. سجّل الـ 4 مسارات في تقرير الـ task.
- **الرجوع:** مفيش حاجة اتغيّرت؛ الباك أبات بتفضل (هي الرجوع لـ Tasks 9 و10 و11، و30 يوم بعدها التنضيف الشهري في الـ Runbook).

---

### Task 9: [نقط توقف] نشر stack M1c على staging (ومعاه M1a وM1b): أسرار جديدة، وأدوار بأقل صلاحية، وأول باك أب

**Files:** مفيش ملف جديد. لو احتجت تعدّل حاجة في الريبو وقت النشر: commit وpush، وبعدين Step 1 تاني (`push-code.sh` بيبعت commit بس)، و`ENGAZ_RELEASE` بيتحدّث بنفس أمر Step 2 قبل أي build.

**Interfaces:**
- Consumes: `push-code.sh` و`volumes-remote.sh` و`infra/server/stack.sh` (Task 2)؛ `make-env.sh upgrade <old> <new> --backup-dir <dir> --rotate-master-key --rotate-jwt` و`master-key.sh ids|drop` و`RUNBOOK.md` (M1c-1 Task 14)؛ `docker-compose.yaml` و`server-roles.sql` (دور PowerSync بيقرا جداول الـ publication بس، M1c-1 Task 3) وpgBackRest و`backup-loop.sh` (M1c-1 Task 15)؛ و`PASSWORD_PEPPER_HEX` (M1c-1 Task 19: `make-env.sh upgrade` بيعمله لملف M0 بس ومعاه سطر `PASSWORD_PEPPER_HEX is new, id <id>`، و`make-env.sh pepper-id` بيطبع الـ id بس، والـ compose بيديه لـ `api` بس، وقسمه في `RUNBOOK.md`)؛ باك أبات Task 8.
- Produces: على السيرفر: `/opt/engaz-staging/repo` على commit الفرع بالظبط، و`/opt/engaz-staging/server.env` و`server.env.pgbackrest` (600): مفتاح رئيسي جديد ومفتاح M0 اتشال بالخطوة المتفحّصة (قرار C17)، وسر JWT جديد، وباسوردات الأدوار وكلمة سر تشفير repo1 والـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، قرار D-T3) جداد، وباسوردات صاحب الداتابيز والتخزين زي ما هي، و`ENGAZ_RELEASE`؛ والـ id بتاع الـ pepper في تقرير الـ task (مش سر)؛ ونسخة من الـ pepper في مدير الباسوردات بتاع أحمد، والـ entry اسمه فيه نفس الـ id (Step 2b)؛ و`<backup-dir>/engaz/pgbackrest` (repo1، `999:999`، 700)؛ والصور `engaz-api:<REL>` و`engaz-postgres:18`؛ والـ stack `engaz-staging` الجديد على نفس الـ volumes؛ وأول backup (full واحد على repo1، و`pgbackrest info` بيقول `status: ok`)؛ ونسخة باردة من الـ volumes قبل الـ migrations (`*-volumes-m0/`). أول تجربة استرجاع في Task 11 Step 3 بعد ما شركة الفحص تتعمل: قبلها الداتابيز مافيهاش ولا شركة، و`restore-drill.sh` بيرفض استرجاع من غير شركة.

قبل كل خطوة في الـ task ده:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

**Steps 1 لـ 4 (ومعاهم 2b) بيتعملوا ورا بعض في نفس القعدة.** من Step 1، فولدر `infra/dev/powersync/` على السيرفر فيه إعدادات المزامنة بتاعة M1c، وPowerSync بتاع M0 (اللي بيقرا الفولدر ده وقت ما يقوم بس) لو قام تاني لأي سبب قبل Step 4 هيقرا إعدادات M1c على schema بتاعة M0. الـ API وPostgres بتوع M0 مابيتأثروش (الكود جوه صورهم). Step 4 بيتأكد من ده، وبيشيك على الـ replication slots بعد التبديل.

- [ ] **Step 1: [نقطة توقف للمالك] رفع الكود**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتغيّر الكود في `/opt/engaz-staging/repo` على السيرفر (الـ commit بالظبط)؛ الكونتينرات اللي شغالة (M0) مابتتلمسش.

- **قبل (الباك أب):** `*-staging-app.tgz` من Task 8. وكمان: `git status --porcelain` فاضي و`git rev-parse HEAD` = `git rev-parse origin/m1c2-deploy-packaging`، وسجّل الوقت (`date -u`) في التقرير (Step 4 بيقارن بيه).
- **التنفيذ (أ: الـ dry run، قراية بس):**
  ```bash
  bash infra/server/deploy/push-code.sh --dry-run
  ```
  **اقرا الناتج كله قبل الأمر اللي بعده، وسجّل سطور `*deleting` في التقرير.** الـ dry run بيطبع سطور `*deleting` لحاجات M0 اللي مش في الـ commit بس (ملفات `infra/staging/` ما عدا `.env`، وملفات كانت متجاهلة في git ورفعها rsync بتاع M0 زي `apps/app/public/@powersync/` و`apps/app/.expo/`)، وبعدها `dry run: N files to send, M to delete; nothing changed`. لو فيه `.env` أو أي حاجة تانية في سطور الـ delete: **وقف واسأل أحمد**، ومتشغّلش الرفع.
- **التنفيذ (ب: الرفع، بعد قراية الـ dry run بس):**
  ```bash
  bash infra/server/deploy/push-code.sh
  ```
- **التحقق:** `pushed <REL> to /opt/engaz-staging/repo/` (سجّل `REL`، الـ 12 حرف، في التقرير)؛ و`R 'ls /opt/engaz-staging/repo/infra/server/docker-compose.yaml; ls -A /opt/engaz-staging/repo/infra/staging'` بيطبع ملف الـ compose الجديد و`.env` بس في `infra/staging` (الـ `.env` القديم اتحمى)؛ و`curl -fsS https://fin.ahmedhelal.dev/api/health` لسه `{"ok":true}` (M0 شغال).
- **الرجوع:** `R "tar xzf '<staging-app.tgz من Task 8>' -C /"` بيرجّع ملفات M0 (الملفات الجديدة بتفضل من غير ما حاجة تستخدمها).

- [ ] **Step 2: [نقطة توقف للمالك] الأسرار الجديدة (تغيير المفتاح الرئيسي وسر الـ JWT، قرار C17)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتعمل ملف أسرار جديد على السيرفر من `.env` بتاع M0: `make-env.sh upgrade` بيحافظ على كل قيمة موجودة، وبالفلاجات الصريحة المفتاح الرئيسي (`SYNC_FILE_KEY_HEX`) وسر الـ JWT بيتغيّروا (مفتاح M0 بيروح لـ `SYNC_FILE_KEY_PREVIOUS_HEX` لحد Step 5)، وباسوردات الأدوار الجديدة وكلمة سر تشفير repo1 والـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، M1c-1 Task 19) بتتولد لأنها مش في ملف M0 (ملف M0 مابيسمّيش ملف pgBackRest، فده الحالة الوحيدة اللي `upgrade` بيعمل فيها pepper من غير `--new-pepper`، وبيطبع الـ id بتاعه)؛ باسوردات صاحب الداتابيز وتخزين PowerSync زي ما هي. كل التوكنات القديمة هتقع لما الـ stack الجديد يقوم (Step 4)، وأجهزة M0 أصلاً بتتمسح بـ `0004`.

- **قبل (الباك أب):** `*-staging-app.tgz` من Task 8 (فيه الـ `.env` القديم). الملف القديم نفسه مابيتغيّرش.
- **التنفيذ:**
  ```bash
  REL=$(git rev-parse --short=12 HEAD)
  R "cd /opt/engaz-staging && chmod 600 repo/infra/staging/.env && bash repo/infra/server/make-env.sh upgrade repo/infra/staging/.env /opt/engaz-staging/server.env --backup-dir '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest' --rotate-master-key --rotate-jwt && install -d -o 999 -g 999 -m 0700 '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest'"
  printf '%s\n' "${REL:?}" | R 'set -e; umask 077; IFS= read -r rel; [ -n "$rel" ] || { echo "empty release: nothing changed" >&2; exit 2; }; f=/opt/engaz-staging/server.env; grep -v "^ENGAZ_RELEASE=" "$f" > "$f.new" || true; printf "ENGAZ_RELEASE=%s\n" "$rel" >> "$f.new"; mv "$f.new" "$f"'
  ```
  (`REL` لازم يساوي اللي `push-code.sh` طبعه في Step 1. الأمر التاني بيرفض قيمة فاضية (`${REL:?}` عندنا، و`[ -n "$rel" ]` على السيرفر) فمابيكتبش `ENGAZ_RELEASE=` فاضي أبداً، وبيحدّث `ENGAZ_RELEASE` بعد أي push تاني.)
- **التحقق:**
  ```bash
  R "stat -c '%a %u:%g %n' /opt/engaz-staging/server.env /opt/engaz-staging/server.env.pgbackrest '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest'"
  R "grep -c generate-me /opt/engaz-staging/server.env; grep -c '^PGBACKREST_REPO1_CIPHER_PASS=' /opt/engaz-staging/server.env.pgbackrest; grep -c '^ENGAZ_RELEASE=' /opt/engaz-staging/server.env"
  R "grep -cE '^PASSWORD_PEPPER_HEX=[0-9a-f]{64}\$' /opt/engaz-staging/server.env; grep -c PASSWORD_PEPPER_HEX /opt/engaz-staging/server.env.pgbackrest || true"
  R "cd /opt/engaz-staging/repo && bash infra/server/make-env.sh pepper-id /opt/engaz-staging/server.env"
  R "$S config -q && echo compose-ok"
  R "cd /opt/engaz-staging/repo && bash infra/server/master-key.sh ids /opt/engaz-staging/server.env"
  R "old=/opt/engaz-staging/repo/infra/staging/.env new=/opt/engaz-staging/server.env; v() { grep \"^\$1=\" \"\$2\" | tail -n 1 | cut -d= -f2-; }; [ \"\$(v SYNC_FILE_KEY_HEX \$new)\" != \"\$(v SYNC_FILE_KEY_HEX \$old)\" ] && [ \"\$(v SYNC_FILE_KEY_PREVIOUS_HEX \$new)\" = \"\$(v SYNC_FILE_KEY_HEX \$old)\" ] && echo 'master key rotated, the M0 key is the only previous one'; [ \"\$(v PS_JWT_SECRET_B64URL \$new)\" != \"\$(v PS_JWT_SECRET_B64URL \$old)\" ] && echo 'JWT secret rotated'; for k in PG_PASSWORD PG_STORAGE_PASSWORD; do [ \"\$(v \$k \$new)\" = \"\$(v \$k \$old)\" ] && echo \"\$k kept\"; done"
  ```
  المتوقع: `make-env.sh` بيطبع أسامي المفاتيح بس (من غير قيم) وسطر `SYNC_FILE_KEY_HEX is new and the old one leads SYNC_FILE_KEY_PREVIOUS_HEX` وسطر `PASSWORD_PEPPER_HEX is new, id <id>: ...`؛ `600` للملفين و`700 999:999` لفولدر repo1؛ `0` ثم `1` ثم `1`؛ و`1` ثم `0` (الـ pepper موجود في `server.env` بالاسم بقيمة 64 hex مابتتطبعش، ومش في ملف pgBackRest اللي `pg-db` و`backup` بياخدوه)؛ `pepper <id>` بنفس الـ id اللي في سطر `is new` (الـ id مش سر: سجّله في التقرير، Step 2b بيقارن بيه)؛ `compose-ok` (الملف فيه كل مفتاح الـ compose بيطلبه)؛ سطر `current <id>` وسطر `previous <id>` واحد (الـ ids مش أسرار: سجّلهم في التقرير، والـ previous هو مفتاح M0 اللي Step 5 بيشيله)؛ و`master key rotated, the M0 key is the only previous one` و`JWT secret rotated` و`PG_PASSWORD kept` و`PG_STORAGE_PASSWORD kept`. مفيش قيمة سر اتطبعت.
- **الرجوع:** `R 'rm -f /opt/engaz-staging/server.env /opt/engaz-staging/server.env.pgbackrest'` (لسه محدش بيستخدمهم).

- [ ] **Step 2b: [نقطة توقف للمالك] نسخة أحمد من الـ pepper، باسمها (الـ id)، بأمره هو (قرار D-T3)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** مفيش حاجة بتتغيّر على السيرفر (قراية بس). أحمد بياخد نسخة من `PASSWORD_PEPPER_HEX` اللي Step 2 عمله في مدير الباسوردات بتاعه، ومعاها الـ id بتاعها، عشان لو `server.env` ضاع مايبقاش كل مستخدم محتاج باسورد جديد (`RUNBOOK.md`، قسم الـ pepper). الـ id مش سر (أول 16 hex من SHA-256 على `engaz-password-pepper-id-v1:` والقيمة، زي `make-env.sh pepper-id`)، فنسخة أحمد وأي سيرفر راجع من باك أب بيتقارنوا بيه من غير ما القيمة تظهر (مراجعة M1c-1 Task 19، I1). الأمر بيشغّله أحمد بنفسه في التيرمينال بتاعه على الماك، والقيمة بتروح من السيرفر للـ clipboard على طول من غير ما تتطبع، والأمر بيحسب الـ id بتاع اللي في الـ clipboard ويقارنه بالـ id اللي السيرفر بيطبعه؛ الـ agent عمره ما بيشغّله ولا بيشوف القيمة.

- **قبل (الباك أب):** مفيش حاجة بتتغيّر. اتأكد إن تحقق Step 2 طبع `1` ثم `0` لسطر الـ pepper (موجود بالاسم في `server.env` بس)، وإن الـ id بتاعه متسجّل في التقرير (`pepper <id>`).
- **التنفيذ (أحمد بنفسه، من جذر الريبو على الماك):**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  bash infra/server/deploy/run.sh 'sed -n "s/^PASSWORD_PEPPER_HEX=//p" /opt/engaz-staging/server.env | tr -d "\n"' | pbcopy
  server_id=$(bash infra/server/deploy/run.sh 'cd /opt/engaz-staging/repo && bash infra/server/make-env.sh pepper-id /opt/engaz-staging/server.env' | sed -n 's/^pepper //p')
  clip_id=$(printf 'engaz-password-pepper-id-v1:%s' "$(pbpaste)" | tr 'A-F' 'a-f' | openssl dgst -sha256 -r | cut -c1-16)
  if [ -n "$server_id" ] && [ "$clip_id" = "$server_id" ]; then echo "the pepper is on the clipboard: id $server_id"; else echo 'the clipboard does not hold the pepper of server.env: stop and ask'; fi
  ```
  (`printf` builtin في zsh وbash، فالقيمة بتروح لـ `openssl` على stdin ومابتظهرش على سطر أمر.) لو السطر قال `on the clipboard`: أحمد بيلصق القيمة في entry جديد في مدير الباسوردات اسمه `ENGAZ staging password pepper <id>` (الـ id اللي السطر طبعه)، وبعدين بيفضّي الـ clipboard:
  ```bash
  pbcopy < /dev/null
  ```
- **التحقق:** أحمد بيقول إن الأمر طبع `the pepper is on the clipboard: id <id>` بس، وإن الـ entry اتحفظ بالاسم ده، وإن الـ clipboard اتفضّى. الـ agent بيقارن الـ id اللي أحمد قاله بالـ id اللي في التقرير من Step 2 (لازم يبقوا واحد)، وبيكتب في التقرير "الـ pepper في مدير الباسوردات (أحمد)، id `<id>`" من غير أي قيمة.
- **الرجوع:** مفيش حاجة اتغيّرت على السيرفر. لو الأمر طبع `does not hold the pepper`: `pbcopy < /dev/null`، ووقف واسأل (الـ agent بيعيد فحص Step 2 بالاسم وبـ `make-env.sh pepper-id`). ولو Step 2 اترجع بعد كده (`server.env` اتمسح): الـ pepper ده مابقاش موجود، فأحمد يمسح الـ entry اللي في اسمه الـ id ده؛ الـ upgrade الجاي بيعمل pepper تاني بـ id تاني، وStep 2b بيتعاد. entry قديم مابيتلخبطش مع الجديد لأن الـ id في الاسم.

- [ ] **Step 3: [نقطة توقف للمالك] بناء الصور على السيرفر (من غير توقف)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بناء `engaz-api:<REL>` و`engaz-postgres:18` على السيرفر (حوالي 10 دقايق CPU على سيرفر مشترك، زي M0).

- **قبل (الباك أب):**
  ```bash
  REL=$(R "grep '^ENGAZ_RELEASE=' /opt/engaz-staging/server.env | cut -d= -f2")
  R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -E '^engaz' || true"
  bash infra/server/deploy/hosts.sh snapshot t9s3
  ```
  (سجّل قايمة الصور.)
- **التنفيذ:** `R "$S build"`
- **التحقق:** `R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep -E '^engaz-(api|postgres)'"` بيطلّع `engaz-api:<REL>` أصغر من 300MB و`engaz-postgres:18`؛ و`bash infra/server/deploy/hosts.sh compare t9s3` بيطلّع `N/N other sites unchanged (t9s3)`.
- **الرجوع:** `R "docker image rm engaz-api:${REL:?} engaz-postgres:18"`.

- [ ] **Step 4: [نقطة توقف للمالك] التبديل: M0 يقف، نسخة باردة، الـ migrations، الأدوار، الـ stack الجديد، أول باك أب**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** staging بيقف حوالي 10 دقايق. الـ migrations كلها بتشتغل على داتابيز M0، و`0004` بيمسح بيانات التجربة بتاعة M0 (قرار M1a A14). الويب القديم بيفضل مش شغال لحد Task 11. تجربة الاسترجاع مش هنا: الداتابيز لسه مافيهاش شركة (Task 11 Step 3).

- **قبل (الباك أب):** PowerSync بتاع M0 ماقامش تاني من Step 1، وبعدين نسخة باردة من الـ volumes بعد ما M0 يقف:
  ```bash
  R "docker inspect -f '{{.State.StartedAt}}' engaz-staging-powersync-1"
  bash infra/server/deploy/hosts.sh snapshot t9s4
  VOL="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-volumes-m0"
  R 'docker stop engaz-staging-api-1 engaz-staging-powersync-1 engaz-staging-pg-db-1 engaz-staging-pg-storage-1'
  R "bash -s -- save engaz-staging '$VOL'" < infra/server/deploy/volumes-remote.sh
  R "ls -l '$VOL' && tar tzf '$VOL/pg_data.tgz' | grep -c PG_VERSION"
  ```
  المتوقع: وقت قيام PowerSync قبل وقت Step 1 اللي في التقرير (لو بعده: اكتبه في التقرير؛ التبديل ده بيوقفه ويقوّم الجديد على كل حال)؛ `N other sites recorded (t9s4)`؛ `save engaz-staging_pg_data` و`save engaz-staging_pg_storage_data`، وملفين مش فاضيين، وعدد `PG_VERSION` أكبر من 0. سجّل `$VOL` في التقرير.
- **التنفيذ:**
  ```bash
  R "$S up -d --wait pg-db pg-storage"
  R "$S run --rm -T migrate"
  R "$S roles"
  R "$S up -d --wait --remove-orphans powersync api backup"
  R "$S exec -T backup engaz-backup-loop --now"
  ```
- **التحقق:**
  ```bash
  curl -fsS https://fin.ahmedhelal.dev/api/health; echo
  curl -fsS https://fin.ahmedhelal.dev/api/ready; echo
  curl -fsS -o /dev/null -w '%{http_code}\n' https://fin.ahmedhelal.dev/powersync/probes/liveness
  R "$S ps --format '{{.Service}} {{.Status}}'"
  R "$S psql \"select rolname, rolcanlogin, rolbypassrls, rolreplication from pg_roles where rolname in ('engaz_api', 'engaz_app', 'engaz_powersync') order by 1\""
  R "$S psql \"select count(*) from pg_tables where schemaname = 'public' and tableowner in ('engaz_api', 'engaz_powersync', 'engaz_app')\""
  R "$S psql \"select has_table_privilege('engaz_powersync', 'user_credentials', 'select'), has_table_privilege('engaz_powersync', 'refresh_sessions', 'select'), has_table_privilege('engaz_powersync', 'payment_vouchers', 'select')\""
  R "$S psql \"select usename, count(*) from pg_stat_activity where usename in ('engaz_api', 'engaz_powersync') group by 1 order by 1\""
  R "$S psql 'select count(*) from drizzle.__drizzle_migrations'"
  node -p "require('./packages/db/migrations/meta/_journal.json').entries.length"
  R "$S exec -T backup pgbackrest --stanza=engaz info"
  R "$S psql \"select slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) from pg_replication_slots order by 1\""
  bash infra/server/deploy/hosts.sh compare t9s4
  ```
  المتوقع: `migrate` بيخلص بـ exit 0، و`roles applied: engaz_api, engaz_powersync`، و`backup repo1 type=diff` (أو `type=full` يوم جمعة بتوقيت القاهرة؛ pgBackRest بيحوّل أول backup لـ full لوحده) و`backup done`؛ ثم `{"ok":true}` مرتين و`200`؛ والخدمات `api` و`pg-db` و`pg-storage` و`powersync` `Up ... (healthy)` و`backup` `Up`؛ والأدوار بالظبط `engaz_api|t|f|f` و`engaz_app|f|f|f` و`engaz_powersync|t|t|t` (ومفيش صف لصاحب الداتابيز: الاستعلام بيسمّي الأدوار التلاتة)؛ و`0` جداول ملك الأدوار دي؛ و`f|f|t` (PowerSync بيقرا جداول الـ publication بس، ومابيقراش الباسوردات ولا جلسات الـ refresh، M1c-1 Task 3)؛ واتصالات من `engaz_api` و`engaz_powersync` الاتنين (يعني الخدمات شغالة بالأدوار الجديدة مش بصاحب الداتابيز)؛ وعدد الـ migrations على السيرفر = الرقم اللي `node` طبعه من الـ journal؛ و`pgbackrest info` فيه `status: ok` وسطر `full backup:` واحد وتحته `repo1:`؛ وكل replication slot `active` = `t` (لو فيه slot `f` بعد 10 دقايق من التبديل، زي slot قديم من M0: بيحجز WAL على الديسك المشترك للأبد ومفيش monitor للديسك؛ وقف واسأل، ومسحه بـ `select pg_drop_replication_slot('<slot>')` تغيير لوحده بموافقة أحمد)؛ و`N/N other sites unchanged (t9s4)`.
- **الرجوع (لو أي حاجة فوق فشلت ما عدا الـ slot):** لو `hosts.sh compare` بس اللي فشل: وقف واسأل الأول (شكل نقطة التوقف: أحمد بيشوف الفرق؛ لو ممكن يكون من الذاكرة، الرجوع). الرجوع:
  ```bash
  VOL='<VOL من التقرير>'
  R "$S down"
  R "docker volume rm engaz-staging_pg_spool"
  R "mv '${ENGAZ_REMOTE_BACKUP_DIR:?}/engaz/pgbackrest' '${ENGAZ_REMOTE_BACKUP_DIR:?}/engaz/$(date -u +%Y%m%dT%H%M%SZ)-pgbackrest-failed' && install -d -o 999 -g 999 -m 0700 '${ENGAZ_REMOTE_BACKUP_DIR:?}/engaz/pgbackrest'"
  R "bash -s -- restore engaz-staging '${VOL:?}'" < infra/server/deploy/volumes-remote.sh
  R "tar xzf '<staging-app.tgz من Task 8>' -C / && cd /opt/engaz-staging/repo && docker compose -p engaz-staging -f infra/staging/docker-compose.yaml --env-file infra/staging/.env up -d --wait"
  curl -fsS https://fin.ahmedhelal.dev/api/health; echo
  bash infra/server/deploy/hosts.sh compare t9s4
  ```
  (`down` من غير `-v` بيسيب الـ volumes؛ صور M0 لسه على السيرفر، فـ `up` مابيبنيش حاجة.) المحاولة الجاية بتبدأ بـ repo1 فاضي: repo1 بتاع المحاولة دي (الـ stanza والـ WAL والـ full) بيتنقل جنبه باسم `*-pgbackrest-failed`، والـ spool بتاعها بيتمسح، لأن Postgres بعد الرجوع بيكمّل من نفس مكان الـ WAL، فنفس أسامي الـ segments كانت هترجع بمحتوى تاني وpgBackRest هيرفضها ويوقف الأرشفة (مراجعة الخطة I3). وبعدين وقف واسأل.

- [ ] **Step 5: [نقطة توقف للمالك] شيل مفتاح M0 القديم (الخطوة المتفحّصة، قرار C17)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** `master-key.sh drop` (M1c-1، `RUNBOOK.md`) بيفحص في الداتابيز إن مفيش ولا جهاز لسه محتاج مفتاح M0، وبعدين بس بيشيله من `SYNC_FILE_KEY_PREVIOUS_HEX`؛ الـ API بيقوم تاني عشان يقرا القايمة (ثواني). الفحص بيعدّي لأن migration `0004` مسحت كل أجهزة M0.

- **قبل (الباك أب):**
  ```bash
  OLD_ID='<الـ id اللي بعد previous في Step 2 من التقرير>'
  bash infra/server/deploy/backup.sh server-env-t9s5 /opt/engaz-staging/server.env
  bash infra/server/deploy/hosts.sh snapshot t9s5
  ```
  (سجّل مسار الباك أب.)
- **التنفيذ:**
  ```bash
  R "cd /opt/engaz-staging/repo && bash infra/server/master-key.sh drop /opt/engaz-staging/server.env '${OLD_ID:?}' --project engaz-staging"
  R "$S up -d --wait api"
  ```
- **التحقق:**
  ```bash
  R "cd /opt/engaz-staging/repo && bash infra/server/master-key.sh ids /opt/engaz-staging/server.env"
  R "grep -cx 'SYNC_FILE_KEY_PREVIOUS_HEX=' /opt/engaz-staging/server.env; stat -c '%a' /opt/engaz-staging/server.env"
  curl -fsS https://fin.ahmedhelal.dev/api/ready; echo
  bash infra/server/deploy/hosts.sh compare t9s5
  ```
  المتوقع: الـ drop بيطبع `no device needs master key <OLD_ID>` وبعدها `master key <OLD_ID> left SYNC_FILE_KEY_PREVIOUS_HEX`؛ `ids` بيطبع سطر `current <id>` بس (من غير `previous`)؛ `1` و`600`؛ `{"ok":true}`؛ و`N/N other sites unchanged (t9s5)`. لو الـ drop رفض (جهاز لسه محتاج المفتاح): مفيش حاجة اتغيّرت، وقف واسأل.
- **الرجوع:** `R "tar xzf '<server-env-t9s5 backup>' -C /"` ثم `R "$S up -d --wait api"` (المفتاح القديم بيرجع للقايمة).

---

### Task 10: [نقطة توقف] nginx: الـ IP الحقيقي للزائر والهيدرز

**Files:** مفيش ملف جديد (الملفات من Task 3؛ نطاقات Cloudflare بتتجاب دلوقتي في `$TMP` بس).

**Interfaces:**
- Consumes: `realip-cli.ts` و`engaz-locations.conf` (Task 3)، و`nginx-apply.sh` (Task 1)، و`TRUST_PROXY: uniquelocal` (M1c-1 Task 14).
- Produces: `nginx.ssl.conf_engaz` و`nginx.conf_engaz` في `<domain-conf-dir>` بالـ IP الحقيقي (للموقع ده بس) والهيدرز؛ الـ API بيشوف عنوان الزائر، فحد الدخول لكل IP (M1a A2) بقى بيعدّ الزوار مش أطراف Cloudflare.

- [ ] **Step 1: [نقطة توقف للمالك] تركيب إعداد nginx الجديد**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** تغيير في nginx على السيرفر المشترك، في ملفات الدومين ده بس. `nginx-apply.sh` بيرفض فولدر مش بتاع الدومين أو مافيهوش include بتاع M0، وبياخد الباك أب وsnapshot جديد للمواقع التانية (`before-nginx`)، وبيعمل `nginx -t` قبل الـ reload، وبيرجّع الباك أب لوحده لو أي حاجة فشلت (قواعد `SERVER.md`).

- **قبل (الباك أب):** `nginx-apply.sh` بياخده بنفسه (المسار في آخر سطر)، ومعاه snapshot للمواقع التانية. وكمان `*-nginx-engaz.tgz` من Task 8.
- **التنفيذ (الخطوة كلها في shell واحد، لأن `$TMP` بيتمسح في آخرها):**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  TMP=$(mktemp -d)
  pnpm --filter @engaz/ops exec tsx src/realip-cli.ts "$TMP/engaz-realip.conf"
  cat "$TMP/engaz-realip.conf" infra/server/nginx/engaz-locations.conf > "$TMP/engaz-site.conf"
  bash infra/server/deploy/nginx-apply.sh "$TMP/engaz-site.conf"
  rm -rf "$TMP"
  ```
- **التحقق:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R() { bash infra/server/deploy/run.sh "$@"; }
  S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
  MY_IP=$(curl -fsS https://fin.ahmedhelal.dev/cdn-cgi/trace | sed -n 's/^ip=//p')
  MARK="realip-$(date +%s)"
  curl -fsS -o /dev/null "https://fin.ahmedhelal.dev/api/health?$MARK"
  R "$S logs --since 2m api" | grep "$MARK" | grep -c "\"remoteAddress\":\"$MY_IP\""
  curl -sI https://fin.ahmedhelal.dev/api/health | grep -i '^x-robots-tag'
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://fin.ahmedhelal.dev/
  ```
  المتوقع: `PASS nginx applied (backup: ...)` وقبله `N/N other sites unchanged (before-nginx)` (سجّل مسار الباك أب في التقرير)؛ العدد `1` أو أكتر (الـ API شاف عنوانك أنت، مش عنوان طرف Cloudflare)؛ `x-robots-tag: noindex, nofollow`؛ و`301` (أو `308`) لـ `https://fin.ahmedhelal.dev/`. لو الأخير رجّع `200`: "Always Use HTTPS" مقفول في Cloudflare للدومين ده؛ التطبيقات كلها بتستخدم https فده مش شرط لـ M1c، لكن قوله لأحمد يفتحه من لوحة Cloudflare بنفسه (تغيير في Cloudflare = موافقة لوحده).
- **الرجوع:** `bash infra/server/deploy/nginx-apply.sh --restore '<مسار الباك أب من آخر سطر>'` (بياخد باك أب للي موجود الأول) ثم `bash infra/server/deploy/hosts.sh compare before-nginx`.

---

### Task 11: [نقط توقف] نشر الويب، وشركة الفحص، وأول تجربة استرجاع، والأدوار الستة على staging

**Files:** مفيش ملف في الريبو. محلي بس: `e2e/out/staging-owner.local.json` و`e2e/out/staging-users.local.json` (600، متجاهلين في git).

**Interfaces:**
- Consumes: `publish.sh` (Task 2)، و`web.htaccess` (Tasks 2 و3)، و`remote-roles.mjs` و`staging-check-plan.json` (Task 7)، و`bootstrap-company.mjs` وCLI `@engaz/admin` (M1c-1 Task 8)، و`restore-drill.sh` (M1c-1 Task 15).
- Produces: ويب M1a+M1b على `https://fin.ahmedhelal.dev/`، وفولدر الويب بنفس صاحبه وجروبه وصلاحياته؛ "شركة الفحص" على staging بالمستخدمين الستة (`@engaz.test`، قرار C19)، وباسورداتهم في الملفين المحليين بس (وأحمد عنده نسخة)؛ **أول `PASS restore drill repo1` في M1c** (من باك أب فيه شركة الفحص: ده دليل الاسترجاع لشرط التسليم 3)؛ والأدوار الستة شغالة على السيرفر.

قبل كل خطوة:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] نشر الويب**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملفات الويب في `<web-root>` بتتبدّل (`desktop/` و`android/` و`.well-known/` مابيتلمسوش، وفولدر الويب نفسه بيفضل بصاحبه وجروبه وصلاحياته). أول نشر بعد M0 بـ `--first-publish`: الـ `.htaccess` اللي هناك بتاع M0 ومافيهوش العلامة.

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه (المسار في آخر سطر)، وكمان `*-web-root.tgz` من Task 8. وقبلها:
  ```bash
  bash infra/server/deploy/hosts.sh snapshot t11s1
  R "cat '$ENGAZ_REMOTE_WEB_ROOT/.htaccess'"
  R "stat -c '%U:%G %a' '$ENGAZ_REMOTE_WEB_ROOT' > /opt/engaz-staging/web-root.state && echo state-saved"
  ```
  المتوقع: `N other sites recorded (t11s1)`؛ الـ `.htaccess` هو بتاع M0 بالظبط، سطرين: `AddType application/wasm .wasm` و`FallbackResource /index.html` (يعني ده فولدر الويب اللي M0 نشر فيه؛ أي محتوى تاني: وقف واسأل، وماتستعملش `--first-publish`)؛ و`state-saved` (صاحب الفولدر وجروبه وصلاحياته في ملف على السيرفر، مابيتطبعوش هنا).
- **التنفيذ:**
  ```bash
  (cd apps/app && EXPO_PUBLIC_API_URL="$ENGAZ_PUBLIC_URL" EXPO_PUBLIC_POWERSYNC_URL="$ENGAZ_PUBLIC_URL/powersync" pnpm export:web)
  bash infra/server/deploy/publish.sh web --first-publish apps/app/dist
  ```
- **التحقق:**
  ```bash
  curl -fsS "$ENGAZ_PUBLIC_URL/" | grep -c '<div id="root"'
  curl -sI "$ENGAZ_PUBLIC_URL/" | grep -iE '^(cache-control|x-robots-tag|x-content-type-options):'
  curl -s -o /dev/null -w '%{http_code}\n' "$ENGAZ_PUBLIC_URL/vouchers"
  R "[ \"\$(stat -c '%U:%G %a' '$ENGAZ_REMOTE_WEB_ROOT')\" = \"\$(cat /opt/engaz-staging/web-root.state)\" ] && echo 'web root owner, group and mode unchanged'; head -n 1 '$ENGAZ_REMOTE_WEB_ROOT/.htaccess' | cut -c1-16"
  bash infra/server/deploy/hosts.sh compare t11s1
  ```
  المتوقع: `dry run: N old files go` (البندلز القديمة بتاعة M0) و`published web (backup: ...)` (سجّل المسار)؛ `1`؛ `cache-control: no-cache` و`x-robots-tag: noindex, nofollow` و`x-content-type-options: nosniff`؛ `200` للمسار الداخلي (الـ fallback)؛ `web root owner, group and mode unchanged` و`# ENGAZ web root` (النشر الجاي مش محتاج `--first-publish`)؛ والمواقع التانية زي ما هي.
- **الرجوع:** `bash infra/server/deploy/publish.sh restore '<مسار الباك أب من آخر سطر>'` (بياخد باك أب للي موجود الأول، وبيرجّع صاحب الفولدر وجروبه وصلاحياته) ثم `bash infra/server/deploy/hosts.sh compare t11s1`. `restore` (زي `desktop` و`android` و`remove`) بيرفض أي فولدر مافيهوش علامة ENGAZ في `.htaccess`: لو رفض هنا بـ `the web root has no ENGAZ .htaccess`، يبقى الرفع وقف قبل ما العلامة تتكتب وفولدر الويب لسه زي M0 (ملفات جديدة ناقصة بس): وقف واسأل أحمد، مفيش أمر رجوع تاني.

- [ ] **Step 2: [نقطة توقف للمالك] شركة الفحص (قرار C19)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بتتعمل شركة جديدة على staging ("شركة الفحص") بصاحبها و5 مستخدمين ومشروع وخزنة، عن طريق أداة أول شركة والـ admin API. الباسوردات بتتكتب في ملفين محليين بس.

- **قبل (الباك أب):** `R "$S psql 'select count(*) from companies'"` (المتوقع `0`؛ سجّل العدد). الباك أب اليومي بتاع pgBackRest شغال من Task 9.
- **التنفيذ:**
  ```bash
  mkdir -p e2e/out && chmod 700 e2e/out
  (umask 077; R "$S run --rm -T -e ENGAZ_COMPANY_NAME='شركة الفحص' -e ENGAZ_OWNER_EMAIL=owner@engaz.test -e ENGAZ_OWNER_NAME='صاحب شركة الفحص' api node dist/bootstrap-company.mjs" > e2e/out/staging-owner.local.json)
  (umask 077; ENGAZ_API_URL="$ENGAZ_PUBLIC_URL" ENGAZ_ADMIN_EMAIL=owner@engaz.test ENGAZ_ADMIN_PASSWORD="$(node -p "require('./e2e/out/staging-owner.local.json').password")" \
    pnpm --filter @engaz/admin exec tsx src/cli.ts apply "$PWD/e2e/staging-check-plan.json" > e2e/out/staging-users.local.json)
  node -e "const o = require('./e2e/out/staging-owner.local.json'); const u = require('./e2e/out/staging-users.local.json').users; console.log(o.email, u.length, u.map((x) => x.role).join(' '))"
  node -p "require('./e2e/out/staging-owner.local.json').companyId"
  ```
- **التحقق:** سطر `owner@engaz.test 5 accountant treasurer storekeeper engineer auditor`، ثم الـ `companyId` (مش سر: سجّله في التقرير كـ `CID`)؛ `stat -f '%Lp' e2e/out/staging-*.local.json` بيطبع `600` مرتين (على ماك)؛ ومفيش باسورد ظهر في التيرمينال (الرسالتين على stderr كلام بس)؛ و`R "$S psql \"select count(*) from companies\""` زاد واحد. بعدها أحمد بياخد نسخة من الملفين في مدير الباسوردات بتاعه بنفسه (من غير ما الـ agent يطبعهم): لو الملفين ضاعوا (`git clean -X` أو clone جديد) الإيميلات دي مابتتعملش تاني.
- **الرجوع (لو أي أمر وقف في النص، أو شركة الفحص لازم تتشال):** مفيش API لمسح شركة، و`apply` اللي وقف في النص بيسيب مستخدمين باسورداتهم ماظهرتش. لشركة مافيهاش مستندات، تنضيف بدور صاحب الداتابيز في transaction واحدة بالـ id بتاعها (سجّل الخطأ في التقرير الأول):
  ```bash
  CID=$(node -p "const id = require('./e2e/out/staging-owner.local.json').companyId; if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('not a company id'); id")
  R "$S psql \"select (select count(*) from payment_vouchers where company_id = '$CID') + (select count(*) from journal_entries where company_id = '$CID') + (select count(*) from sync_quarantine where company_id = '$CID')\""
  ```
  المتوقع `0` (لو أكتر: وقف واسأل، الشركة فيها شغل). بعدين:
  ```bash
  R "$S psql \"begin; alter table audit_log disable trigger audit_log_append_only; delete from audit_log where company_id = '$CID'; alter table audit_log enable trigger audit_log_append_only; delete from refresh_sessions where company_id = '$CID'; delete from user_credentials where company_id = '$CID'; delete from user_projects where company_id = '$CID'; delete from cash_boxes where company_id = '$CID'; delete from warehouses where company_id = '$CID'; delete from devices where company_id = '$CID'; delete from periods where company_id = '$CID'; delete from projects where company_id = '$CID'; delete from users where company_id = '$CID'; delete from companies where id = '$CID'; commit;\""
  R "$S psql 'select count(*) from companies'"
  rm -f e2e/out/staging-owner.local.json e2e/out/staging-users.local.json
  ```
  المتوقع: `COMMIT` والعدد رجع زي ما كان في "قبل". أي خطأ في النص (مثلاً جدول جديد مربوط بالمستخدمين) بيوقف الـ transaction كلها ومفيش حاجة بتتمسح: وقف واسأل. (الـ trigger بتاع `audit_log` بيتقفل جوه الـ transaction بس، ولو حاجة فشلت بيرجع زي ما كان.)

- [ ] **Step 3: [نقطة توقف للمالك] أول باك أب فيه شركة، وأول تجربة استرجاع (دليل M1c)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** باك أب جديد على repo1، وبعدين `restore-drill.sh` بيرجّع أحدث باك أب في volume وكونتينر مؤقتين ويقارن عدد الصفوف بالداتابيز الشغالة (Postgres تاني لمدة دقيقة تقريباً). الـ stack الشغال بيتقري بس. التجربة دي مابترجّعش التبديل (Task 9) أبداً: لو فشلت، المشكلة في الباك أب ومكانها هنا.

- **قبل (الباك أب):** `bash infra/server/deploy/hosts.sh snapshot t11s3`. مفيش حاجة شغالة بتتغيّر.
- **التنفيذ:**
  ```bash
  R "$S exec -T backup engaz-backup-loop --now"
  R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 1"
  R "docker ps -aq --filter name=engaz-staging-restore-drill; docker volume ls -q --filter name=engaz-staging-restore-drill"
  bash infra/server/deploy/hosts.sh compare t11s3
  ```
- **التحقق:** `backup done`؛ سطور الجداول (`companies live=1 restored=1` وباقي الجداول restored ≤ live)، وفي الآخر `PASS restore drill repo1`؛ الأمر التالت مابيطلّعش حاجة (الكونتينر والـ volume المؤقتين اتمسحوا)؛ و`N/N other sites unchanged (t11s3)`. سجّل الناتج في التقرير: ده دليل تجربة الاسترجاع بتاع M1c (شرط التسليم 3).
- **الرجوع:** مفيش حاجة اتغيّرت (السكريبت بيمسح كونتينره والـ volume بتاعه لوحده). لو `FAIL`: سيب الـ stack زي ما هو، سجّل الناتج، ووقف واسأل.

- [ ] **Step 4: [نقطة توقف للمالك] الأدوار الستة على staging (headless)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** 6 تسجيلات دخول من Chromium headless على staging (أجهزة ويب جديدة لمستخدمين شركة الفحص، وحدود اعتماد صاحبها من شاشة A10).

- **قبل (الباك أب):** مفيش (استخدام عادي للتطبيق).
- **التنفيذ:** `E2E_WEB_URL="$ENGAZ_PUBLIC_URL" node e2e/web/remote-roles.mjs e2e/out/staging-owner.local.json e2e/out/staging-users.local.json`
- **التحقق:** 6 سطور `PASS remote <role>: home in Arabic, then English, on fin.ahmedhelal.dev` (owner، accountant، treasurer، storekeeper، engineer، auditor). ده شرط M1c: الـ staging عليه M1a وM1b وشغال.
- **الرجوع:** مفيش؛ أجهزة الفحص بتتلغي من شاشة الأجهزة بتاعة صاحب شركة الفحص لو احتجنا.

---

### Task 12: [نقط توقف] Uptime Kuma، والتنبيهات بالإيميل، ونبضة الباك أب، وتجربة الاسترجاع الشهرية

**Files:** مفيش ملف جديد. محلي بس: `.superpowers/kuma.env` (أحمد بيكتبه) و`.superpowers/kuma-tunnel.pid`.

**Interfaces:**
- Consumes: خدمة `uptime-kuma` (profile `monitoring`، M1c-1 Task 14) و`ENGAZ_BACKUP_PUSH_URL` في `backup-loop.sh` (M1c-1 Task 15)؛ `tunnel.sh` و`infra/server/cron/engaz-restore-drill` (Task 2)؛ نتيجة فحص SMTP (Task 8 Step 2).
- Produces: Uptime Kuma على `127.0.0.1:3410` بس (قرار C18)؛ إشعار SMTP في Kuma من حساب Gmail للتنبيهات بس لإيميل أحمد الأساسي (قرار C11)، أو، لو SMTP مقفول، طلب لمزود الاستضافة والمراقبة من غير تنبيهات لحد ما يتفتح (D4)؛ 5 monitors (API ready، PowerSync، الويب، الباك أب، تجربة الاسترجاع)؛ الباك أب اليومي بيبعت نبضة؛ `/etc/cron.d/engaz-restore-drill` بيعمل تجربة استرجاع أول كل شهر (المخطط 11؛ repo1، وrepo2 من ساعة Task 13) وبيبعت نبضة من `/opt/engaz-staging/drill-push.curlrc` (600). مفيش توكن push في ملف كل الناس تقدر تقراه ولا على سطر أمر (مراجعة الخطة I7).

قبل كل خطوة:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] تشغيل Uptime Kuma**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** كونتينر جديد على السيرفر (256MB حد أقصى) على `127.0.0.1:3410`.

- **قبل (الباك أب):** `R "$S ps --format '{{.Service}}'"` (سجّله)، والبورت `3410` كان فاضي في Task 8؛ و`bash infra/server/deploy/hosts.sh snapshot t12s1`.
- **التنفيذ:** `R "$S --profile monitoring up -d --wait uptime-kuma"`
- **التحقق:** `R "$S --profile monitoring ps --format '{{.Service}} {{.Status}}' uptime-kuma"` بيطلّع `uptime-kuma Up`؛ `R 'ss -ltn | grep ":3410 "'` بيطلّع `127.0.0.1:3410` بس؛ و`bash infra/server/deploy/hosts.sh compare t12s1`.
- **الرجوع:** `R "$S --profile monitoring rm -sf uptime-kuma"` (والـ volume `engaz-staging_kuma_data` يتمسح بـ `docker volume rm` لو اتلغى خالص).

- [ ] **Step 2: [نقطة توقف للمالك] أحمد بيجهّز حساب التنبيهات وKuma بنفسه (المتصفح بتاعه)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الـ agent بيفتح tunnel بس؛ أحمد هو اللي بيعمل حساب Gmail والـ App Password وبيفتح Kuma وبيعمل الحساب والـ monitors وإشعار الإيميل. مفيش باسورد ولا توكن ولا إيميل بيعدّي في الشات، ومفيش إيميل حقيقي بيتكتب في الريبو.

- **قبل (الباك أب):** مفيش.
- **التنفيذ:**
  1. **حساب التنبيهات (أحمد في متصفحه، لو Task 8 لقى بورت SMTP مفتوح):** يعمل حساب Gmail جديد للتنبيهات بس (مش حسابه الأساسي) ← Security ← يشغّل 2-Step Verification ← App passwords ← App Password باسم "Uptime Kuma" ← يسيبه مفتوح عنده لحد البند 3 (مابيتنسخش في الشات ولا في ملف ولا في أمر).
  2. **الـ tunnel (الـ agent):** شغّل الأمر ده بالـ background mode بتاع الـ harness (أو بـ `nohup` لو مفيش)، عشان الـ tunnel يفضل شغال بعد ما الأمر يخلص وأحمد شغال في متصفحه، لحد آخر Step 4:
     ```bash
     bash infra/server/deploy/tunnel.sh open 13410 3410 > .superpowers/kuma-tunnel.pid
     cat .superpowers/kuma-tunnel.pid
     ```
     المتوقع: رقم pid واحد (سجّله في التقرير). لو `13410 is already in use`: نفس الأمر ببورت محلي تاني، وأحمد يفتح البورت ده.
  3. **أحمد في متصفحه على `http://127.0.0.1:13410`:**
     1. أول مرة Kuma بيسأل عن نوع الداتابيز: **SQLite** (الـ MariaDB المدمجة مش هتكفي حد الـ 256MB بتاع الكونتينر). وبعدين حساب الأدمن بباسورد بتاعه (بيحتفظ بيه هو).
     2. **إشعار الإيميل (لو SMTP مفتوح):** Settings ← Notifications ← Setup Notification ← Notification Type "Email (SMTP)": Hostname `smtp.gmail.com`؛ Port `465` مع Security "SSL/TLS"، أو `587` مع "STARTTLS" (البورت اللي Task 8 لقاه مفتوح)؛ Username والـ From Email = إيميل حساب التنبيهات؛ Password = الـ App Password (أحمد بيكتبه بنفسه)؛ To Email = إيميله الأساسي (بيكتبه بنفسه)؛ يعلّم "Default enabled" و"Apply on all existing monitors"؛ Test؛ Save. لو البورتين كانوا مقفولين (D4): البند ده بيستنى لحد ما مزود الاستضافة يفتح واحد (الـ Runbook).
     3. الـ monitors:

        | الاسم | النوع | الإعداد | كل |
        |---|---|---|---|
        | API ready | HTTP(s) - Keyword | `https://fin.ahmedhelal.dev/api/ready`، الكلمة `"ok":true` | 60 ثانية، retries 2 |
        | PowerSync | HTTP(s) | `https://fin.ahmedhelal.dev/powersync/probes/liveness` | 60 ثانية، retries 2 |
        | Web | HTTP(s) - Keyword | `https://fin.ahmedhelal.dev/`، الكلمة `<div id="root"` | 300 ثانية |
        | Backup | Push | Heartbeat Interval `93600` (26 ساعة) | — |
        | Restore drill | Push | Heartbeat Interval `2764800` (32 يوم) | — |

     4. يكتب `.superpowers/kuma.env` (محلي، 600) فيه سطرين: `KUMA_BACKUP_TOKEN=<التوكن بس من Push URL بتاع Backup>` و`KUMA_DRILL_TOKEN=<نفس الحاجة لـ Restore drill>`. التوكن هو الجزء اللي بعد `/api/push/` ولحد `?` بس، من غير `?status=up&msg=OK&ping=`.
- **التحقق:** رسالة الـ Test وصلت إيميل أحمد الأساسي (أو، في حالة D4، الطلب اتبعت لمزود الاستضافة وده في التقرير)؛ أول 3 monitors خضرا؛ وعلى جهاز المطوّر:
  ```bash
  git check-ignore -q .superpowers/kuma.env && echo ignored
  stat -f '%Lp' .superpowers/kuma.env
  grep -cE '^KUMA_(BACKUP|DRILL)_TOKEN=[A-Za-z0-9]+$' .superpowers/kuma.env
  ```
  المتوقع: `ignored`، و`600`، و`2` (توكنين بس، من غير `?` ولا باقي الرابط).
- **الرجوع:** أحمد بيمسح الـ monitors أو الإشعار من الصفحة، والـ App Password من حساب Google؛ والـ tunnel بيتقفل في آخر Step 4 في كل الأحوال.

- [ ] **Step 3: [نقطة توقف للمالك] نبضة الباك أب اليومي**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** سطر واحد في `/opt/engaz-staging/server.env` بيتغيّر (`ENGAZ_BACKUP_PUSH_URL`)، وكونتينر `backup` بيتعمل من جديد.

- **قبل (الباك أب):** `bash infra/server/deploy/backup.sh server-env /opt/engaz-staging/server.env` (سجّل المسار) و`bash infra/server/deploy/hosts.sh snapshot t12s3`.
- **التنفيذ:**
  ```bash
  . .superpowers/kuma.env
  printf 'http://uptime-kuma:3001/api/push/%s\n' "$KUMA_BACKUP_TOKEN" | R 'set -e; umask 077; IFS= read -r url; f=/opt/engaz-staging/server.env; grep -v "^ENGAZ_BACKUP_PUSH_URL=" "$f" > "$f.new"; printf "ENGAZ_BACKUP_PUSH_URL=%s\n" "$url" >> "$f.new"; mv "$f.new" "$f"'
  R "$S up -d --wait backup"
  R "$S exec -T backup engaz-backup-loop --now"
  ```
  (التوكن بيعدّي على stdin بتاع SSH، وبيتكتب في الملف بـ `read` و`printf`، وهما أوامر جوه الـ shell: مش على سطر أمر، فمابيظهرش في `ps` لأي حساب تاني على السيرفر المشترك.)
- **التحقق:** `R "grep -c '^ENGAZ_BACKUP_PUSH_URL=http://uptime-kuma:3001/api/push/' /opt/engaz-staging/server.env; stat -c '%a' /opt/engaz-staging/server.env"` بيطلّع `1` و`600`؛ الباك أب بيطبع `backup done` ومن غير `the monitor did not take the heartbeat`؛ "Backup" بقى أخضر عند أحمد؛ و`bash infra/server/deploy/hosts.sh compare t12s3`.
- **الرجوع:** `R "tar xzf '<server-env backup>' -C /"` ثم `R "$S up -d --wait backup"`.

- [ ] **Step 4: [نقطة توقف للمالك] تجربة الاسترجاع كل شهر (cron)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملف جديد `/etc/cron.d/engaz-restore-drill` (ملف لوحده؛ الـ crontab بتاع المستخدم والمواقع التانية مابيتلمسوش، ومافيهوش أي توكن) وملف `/opt/engaz-staging/drill-push.curlrc` (600، فيه رابط النبضة بالتوكن).

- **قبل (الباك أب):** `R 'ls -l /etc/cron.d/engaz-restore-drill /opt/engaz-staging/drill-push.curlrc 2>/dev/null || echo absent'` (المتوقع `absent`)، و`bash infra/server/deploy/backup.sh cron-d /etc/cron.d`، و`bash infra/server/deploy/hosts.sh snapshot t12s4`.
- **التنفيذ:**
  ```bash
  . .superpowers/kuma.env
  printf 'url = "http://127.0.0.1:3410/api/push/%s?status=up&msg=drill-ok"\n' "$KUMA_DRILL_TOKEN" | R 'set -e; umask 077; IFS= read -r line; printf "%s\n" "$line" > /opt/engaz-staging/drill-push.curlrc'
  R 'sed "s#@USER@#$(id -un)#" > /etc/cron.d/engaz-restore-drill && chmod 644 /etc/cron.d/engaz-restore-drill' < infra/server/cron/engaz-restore-drill
  R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 1"
  R 'curl -fsS -m 10 -K /opt/engaz-staging/drill-push.curlrc > /dev/null && echo "drill heartbeat sent"'
  ```
- **التحقق:** `R "grep -c '@USER@' /etc/cron.d/engaz-restore-drill; grep -c 'drill-push.curlrc' /etc/cron.d/engaz-restore-drill; grep -c 'api/push' /etc/cron.d/engaz-restore-drill; stat -c '%a' /etc/cron.d/engaz-restore-drill /opt/engaz-staging/drill-push.curlrc"` بيطلّع `0` ثم `2` (اسم الملف في سطر الكومنت وفي سطر الـ job، من غير توكن) ثم `0` (مفيش توكن في الملف اللي كل الناس تقراه) ثم `644` و`600`؛ `PASS restore drill repo1` و`drill heartbeat sent`؛ "Restore drill" أخضر عند أحمد؛ و`bash infra/server/deploy/hosts.sh compare t12s4`. أول تشغيل أوتوماتيك: يوم 1 في الشهر الجاي الساعة 03:05 بتوقيت السيرفر؛ من بعد Task 13 بيجرّب repo2 كمان لوحده. بعدها اقفل الـ tunnel:
  ```bash
  bash infra/server/deploy/tunnel.sh close "$(cat .superpowers/kuma-tunnel.pid)" && rm -f .superpowers/kuma-tunnel.pid
  ```
- **الرجوع:** `R 'rm -f /etc/cron.d/engaz-restore-drill /opt/engaz-staging/drill-push.curlrc'`، واقفل الـ tunnel بنفس الأمر.

---

### Task 13: [نقط توقف] نسخة الباك أب التانية برا السيرفر (repo2 على Cloudflare R2، قرارات C8 وD1)

**Files:** مفيش ملف جديد. محلي بس: `.superpowers/r2.env` (أحمد بيكتب مفاتيح R2، وكلمة سر التشفير بتتولد على ماكه).

**Interfaces:**
- Consumes: `PGBACKREST_REPO2_*` من ملف `server.env.pgbackrest` (`pgbackrest.conf` و`backup-loop.sh` و`restore-drill.sh <project> 2` من M1c-1 Task 15: الـ recovery بتاع repo2 بيشتغل على نفس شبكة خطوة الاسترجاع، والـ smoke بيجرّب repo2 على MinIO محلي في كل CI، فالسيرفر مش أول تجربة)؛ سطر الـ cron (Task 12) اللي بيجرّب repo2 لوحده من ساعة ما يتعرّف.
- Produces: كل باك أب وكل WAL على repo1 وrepo2 (متشفّرين بمفتاحين مختلفين)؛ repo2 بيحتفظ بكل full أسبوعي سنة (`time` 365) وبالـ WAL لآخر 3 full (استرجاع لأي لحظة في آخر 14 لـ 21 يوم برا السيرفر، المخطط 11)؛ كلمة سر تشفير repo2 اتعملت على ماك أحمد وعنده نسخة منها في مدير الباسوردات (قرار D1)، فسيرفر ضايع مايخليش نسخة R2 مستحيل تتفك؛ `PASS restore drill repo2`؛ والتجربة الشهرية بتجرّب repo2 كمان من دلوقتي.

**لو أحمد أجّل الـ bucket:** الـ task ده كله بيتأجل، وrepo1 بيكفي لشرط M1c (قرار C8)، وده بيتكتب في تقرير التسليم.

قبل كل خطوة على السيرفر:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] أحمد بيعمل الـ bucket والتوكن، وكلمة سر التشفير على ماكه**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** خطوة في حساب Cloudflare بتاع أحمد (هو اللي بيعملها)، وبعدها كلمة سر تشفير repo2 بتتولد على الماك في `.superpowers/r2.env` ومابتتطبعش.

- **قبل (الباك أب):** مفيش.
- **التنفيذ:**
  1. **أحمد في Cloudflare:** R2 ← Create bucket باسم `engaz-staging-backup` (private)؛ R2 ← Manage API tokens ← Create token بصلاحية "Object Read & Write" على الـ bucket ده بس؛ وبيكتب `.superpowers/r2.env` (محلي):
     ```
     R2_ENDPOINT=<account-id>.r2.cloudflarestorage.com
     R2_BUCKET=engaz-staging-backup
     R2_KEY=<Access Key ID>
     R2_SECRET=<Secret Access Key>
     ```
  2. **الـ agent على الماك (القيمة بتروح للملف على طول، ومابتظهرش):**
     ```bash
     printf 'R2_CIPHER_PASS=%s\n' "$(openssl rand -hex 32)" >> .superpowers/r2.env
     chmod 600 .superpowers/r2.env
     ```
  3. **أحمد بأمر من عنده** (الـ agent مابيشغّلوش): ياخد كلمة السر للـ clipboard، ويحطها في مدير الباسوردات بتاعه في entry باسم "ENGAZ staging repo2 cipher pass"، ويفضّي الـ clipboard:
     ```bash
     sed -n 's/^R2_CIPHER_PASS=//p' .superpowers/r2.env | tr -d '\n' | pbcopy
     pbcopy < /dev/null
     ```
     (لو السيرفر ضاع، الاسترجاع من R2 محتاج 3 حاجات برا السيرفر: مفاتيح R2 من Cloudflare، وكلمة السر دي من مدير الباسوردات، والكود من الريبو.)
- **التحقق:**
  ```bash
  git check-ignore -q .superpowers/r2.env && echo ignored
  stat -f '%Lp' .superpowers/r2.env
  grep -c '^R2_' .superpowers/r2.env
  grep -cE '^R2_CIPHER_PASS=[0-9a-f]{64}$' .superpowers/r2.env
  ```
  المتوقع: `ignored`، و`600`، و`5`، و`1`؛ وأحمد بيقول إن كلمة السر في مدير الباسوردات.
- **الرجوع:** أحمد بيمسح التوكن والـ bucket من لوحة Cloudflare؛ والملف المحلي بيتمسح (`rm .superpowers/r2.env`) لو الـ task اتلغى.

- [ ] **Step 2: [نقطة توقف للمالك] repo2 على السيرفر، وباك أب، وتجربة استرجاع منه**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** سطور جديدة في `/opt/engaz-staging/server.env.pgbackrest`، وPostgres بيقوم من جديد (ثواني) عشان الـ WAL يتبعت لـ repo2 كمان.

- **قبل (الباك أب):** `bash infra/server/deploy/backup.sh pgbackrest-env /opt/engaz-staging/server.env.pgbackrest` (سجّل المسار) و`bash infra/server/deploy/hosts.sh snapshot t13s2`.
- **التنفيذ:**
  ```bash
  . .superpowers/r2.env
  {
    printf 'PGBACKREST_REPO2_TYPE=s3\nPGBACKREST_REPO2_PATH=/engaz-staging\nPGBACKREST_REPO2_S3_REGION=auto\nPGBACKREST_REPO2_S3_URI_STYLE=path\n'
    printf 'PGBACKREST_REPO2_S3_ENDPOINT=%s\nPGBACKREST_REPO2_S3_BUCKET=%s\nPGBACKREST_REPO2_S3_KEY=%s\nPGBACKREST_REPO2_S3_KEY_SECRET=%s\n' "$R2_ENDPOINT" "$R2_BUCKET" "$R2_KEY" "$R2_SECRET"
    printf 'PGBACKREST_REPO2_CIPHER_TYPE=aes-256-cbc\nPGBACKREST_REPO2_CIPHER_PASS=%s\nPGBACKREST_REPO2_BUNDLE=y\n' "$R2_CIPHER_PASS"
    printf 'PGBACKREST_REPO2_RETENTION_FULL_TYPE=time\nPGBACKREST_REPO2_RETENTION_FULL=365\nPGBACKREST_REPO2_RETENTION_ARCHIVE_TYPE=full\nPGBACKREST_REPO2_RETENTION_ARCHIVE=3\n'
  } | R 'umask 077; cat >> /opt/engaz-staging/server.env.pgbackrest'
  R "$S up -d --wait --force-recreate pg-db backup"
  R "$S exec -T backup engaz-backup-loop --now"
  R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 2"
  ```
  (أسرار R2 وكلمة سر التشفير بتعدّي على stdin بتاع SSH بس: `printf` جوه الـ shell، و`cat` على السيرفر بيقرا من stdin؛ مفيش ولا قيمة على سطر أمر.)
- **التحقق:** سطور `backup repo1 type=diff` (أو `type=full` يوم جمعة) و`backup repo2 type=diff` (أو `type=full`؛ الـ loop بيكتب نوعه هو، وpgBackRest بيحوّل أول backup على repo2 لـ full لوحده) و`backup done`؛ `PASS restore drill repo2`؛ `R "$S exec -T backup pgbackrest --stanza=engaz info"` بيطلّع `status: ok`، وrepo1 وrepo2 الاتنين فيهم backups، وفيه `full backup:` تحته سطر `repo2:` (أول full على repo2)؛ `R "stat -c '%a' /opt/engaz-staging/server.env.pgbackrest"` بيطلّع `600`؛ `curl -fsS https://fin.ahmedhelal.dev/api/ready` و`curl -fsS -o /dev/null -w '%{http_code}\n' https://fin.ahmedhelal.dev/powersync/probes/liveness` (`{"ok":true}` و`200`؛ لو لأ: `R "$S restart api powersync"`)؛ و`bash infra/server/deploy/hosts.sh compare t13s2`. أحمد بيشوف ملفات متشفّرة في الـ bucket.
- **الرجوع:** `R "tar xzf '<pgbackrest-env backup>' -C /"` ثم `R "$S up -d --wait --force-recreate pg-db backup"`.

---

### Task 14: [نقط توقف] ملف تسطيب الديسكتوب: البناء والنشر وتجربة التحديث

**Files:**
- Modify (Step 4 بس): `apps/desktop/package.json` (`0.1.0` → `0.1.1`)

**Interfaces:**
- Consumes: `desktop-installer.yml` (Task 4؛ اتسجّل عند GitHub بالـ push، قرار D2)، والتحديث (Task 5)، و`publish.sh desktop|restore|remove` و`web-files.htaccess` (Task 2).
- Produces: `https://fin.ahmedhelal.dev/desktop/ENGAZ-Setup-<version>.exe` و`latest.yml` (الـ feed، قرار C2)؛ نسخة 0.1.0 متسطبة على جهاز ويندوز، واتحدّثت لوحدها لـ 0.1.1، وداتاها في `%APPDATA%\ENGAZ`. ده ديمو: من غير توقيع (C4) مايشتغلش عليه شغل حقيقي لناس الشركة.

قبل كل خطوة:
```bash
set -a; . .superpowers/deploy.env; set +a
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
```

- [ ] **Step 1: [نقطة توقف للمالك] بناء 0.1.0 من آخر commit (فيه التحديث)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** تشغيل الـ workflow (artifact لمدة 3 أيام، زي Task 4). تشغيلة Task 4 اتعملت قبل التحديث (Task 5)، فمابتتنشرش.

- **قبل (الباك أب):** مفيش.
- **التنفيذ:**
  ```bash
  V=0.1.0
  D="e2e/out/desktop-$V"
  before=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // 0')
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --event workflow_dispatch --limit 1 --json databaseId --jq ".[0].databaseId | select(. != $before)")
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  rm -rf "$D" && mkdir -p "$D"
  gh run download "$run_id" --repo "$REPO" -n engaz-desktop -D "$D"
  ls -l "$D"
  expected=$(sed -n 's/^sha512: //p' "$D/latest.yml")
  actual=$(openssl dgst -sha512 -binary "$D/ENGAZ-Setup-$V.exe" | base64 | tr -d '\n')
  [ "$expected" = "$actual" ] && echo 'feed hash matches'
  ```
- **التحقق:** الـ 5 سطور `PASS` في log الـ run (زي Task 4، ومنهم `PASS the data folder is %APPDATA%\ENGAZ`)؛ `ENGAZ-Setup-0.1.0.exe` و`.blockmap` و`latest.yml` (أوله `version: 0.1.0`) في `e2e/out/desktop-0.1.0/` (متجاهل في git)؛ و`feed hash matches`. سجّل `run_id` في التقرير.
- **الرجوع:** `gh run delete "$run_id" --repo "$REPO"`.

- [ ] **Step 2: [نقطة توقف للمالك] نشر 0.1.0 على السيرفر**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** فولدر جديد `desktop/` في `<web-root>` فيه ملف التسطيب والـ feed. من اللحظة دي أي ديسكتوب متسطب بيشوف النسخة دي.

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه (الفولدر مش موجود، فالـ tar فاضي)؛ و`bash infra/server/deploy/hosts.sh snapshot t14s2`.
- **التنفيذ:** `V=0.1.0; bash infra/server/deploy/publish.sh desktop "e2e/out/desktop-$V"`
- **التحقق:**
  ```bash
  curl -fsS "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | head -n 1
  curl -sI "$ENGAZ_PUBLIC_URL/desktop/ENGAZ-Setup-0.1.0.exe" | grep -iE '^(HTTP|content-length)'
  curl -sI "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | grep -i '^cache-control'
  curl -s -o /dev/null -w '%{http_code}\n' "$ENGAZ_PUBLIC_URL/desktop/missing.exe"
  bash infra/server/deploy/hosts.sh compare t14s2
  ```
  المتوقع: `published desktop (backup: ...)`؛ `version: 0.1.0`؛ `200` وحجم الملف؛ `cache-control: no-cache`؛ `404` (مش `index.html`)؛ والمواقع التانية زي ما هي.
- **الرجوع:** `bash infra/server/deploy/publish.sh remove desktop` (الفولدر ماكانش موجود قبل الخطوة دي؛ السكريبت بيتأكد إنه فولدر الويب بتاع الدومين وبياخد باك أب قبل ما يمسح).

- [ ] **Step 3: [نقطة توقف للمالك] أحمد بيسطّب 0.1.0 على جهاز ويندوز (يدوي)**

> **قف هنا واسأل أحمد.** على جهاز ويندوز 10 أو 11 يختاره أحمد (مش جهاز الـ agent).

- **التنفيذ (أحمد):** ينزّل `https://fin.ahmedhelal.dev/desktop/ENGAZ-Setup-0.1.0.exe` ← SmartScreen "Windows protected your PC" ← "More info" ← "Run anyway" (قرار C4) ← بيتسطب من غير صلاحية Admin وبيفتح.
- **التحقق:** عنوان النافذة `ENGAZ 0.1.0`؛ شاشة الدخول بالعربي؛ الدخول بمستخدم من شركة الفحص (أحمد بيقرا الباسورد بنفسه من `e2e/out/staging-users.local.json`) بيوصل لرئيسيته، ولمبة المزامنة "متصل"؛ والفولدر `%APPDATA%\ENGAZ` موجود.
- **الرجوع:** إلغاء التسطيب من "Apps" في ويندوز (البيانات بتفضل في `%APPDATA%\ENGAZ`، قرار C20).

- [ ] **Step 4: نسخة 0.1.1 (في الريبو)**

في `apps/desktop/package.json` بدّل:
```json
  "version": "0.1.0",
```
بـ:
```json
  "version": "0.1.1",
```
```bash
git add apps/desktop/package.json
git commit -m "chore(desktop): 0.1.1, to prove the update path from the server"
git push
```

- [ ] **Step 5: [نقطة توقف للمالك] بناء 0.1.1 ونشره**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** نفس Steps 1 و2 بالنسخة الجديدة؛ الـ feed بيتبدّل في الآخر، فأي ديسكتوب متسطب هيحمّل 0.1.1.

- **قبل (الباك أب):** `publish.sh` بياخد باك أب لفولدر `desktop/` (فيه 0.1.0 و`latest.yml` بتاعها)؛ و`bash infra/server/deploy/hosts.sh snapshot t14s5`.
- **التنفيذ:**
  ```bash
  V=0.1.1
  D="e2e/out/desktop-$V"
  before=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --event workflow_dispatch --limit 1 --json databaseId --jq '.[0].databaseId // 0')
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --event workflow_dispatch --limit 1 --json databaseId --jq ".[0].databaseId | select(. != $before)")
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  rm -rf "$D" && mkdir -p "$D"
  gh run download "$run_id" --repo "$REPO" -n engaz-desktop -D "$D"
  expected=$(sed -n 's/^sha512: //p' "$D/latest.yml")
  actual=$(openssl dgst -sha512 -binary "$D/ENGAZ-Setup-$V.exe" | base64 | tr -d '\n')
  [ "$expected" = "$actual" ] && echo 'feed hash matches'
  bash infra/server/deploy/publish.sh desktop "$D"
  ```
- **التحقق:** `feed hash matches`؛ `published desktop (backup: ...)` (سجّل المسار)؛ `curl -fsS "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | head -n 1` بيطلّع `version: 0.1.1`، والملفين `ENGAZ-Setup-0.1.0.exe` و`ENGAZ-Setup-0.1.1.exe` الاتنين `200`؛ و`bash infra/server/deploy/hosts.sh compare t14s5`.
- **الرجوع:** `bash infra/server/deploy/publish.sh restore '<مسار الباك أب من آخر سطر>'` (`latest.yml` بيرجع 0.1.0؛ الجهاز اللي اتحدّث بيفضل على 0.1.1، electron-updater مابيرجّعش لنسخة أقدم).

- [ ] **Step 6: [نقطة توقف للمالك] أحمد بيشوف التحديث على جهاز الويندوز (يدوي)**

- **التنفيذ (أحمد):** يقفل ENGAZ ويفتحه (الفحص بيحصل مع كل فتحة وكل 6 ساعات) ← في خلال دقايق رسالة "نسخة جديدة من إنجاز (0.1.1) نزلت..." ← "اقفل وافتح دلوقتي / Restart now".
- **التحقق:** البرنامج بيرجع بعنوان `ENGAZ 0.1.1`، ونفس المستخدم ونفس البيانات (فتح بالـ PIN، ومفيش دخول من الأول ولا داتا ضاعت).
- **الرجوع:** زي Step 5.

---

### Task 15: [نقط توقف] Android: build بـ EAS، وفحصه على الـ emulator، ونشر الـ APK

**Files:**
- Modify: `apps/app/app.json` (`extra.eas.projectId` بس، من `eas init`)

**Interfaces:**
- Consumes: `eas.json` و`app.config.ts` و`release.sh` و`release-home.yaml` (Task 6)؛ `e2e/android/lib.sh` و`start-emulator.sh` (M1c-1 Task 17)؛ `publish.sh android|remove` (Task 2)؛ مستخدم المهندس في شركة الفحص (Task 11).
- Produces: مشروع EAS على حساب Expo بتاع أحمد؛ `engaz-<version>.apk` (`com.engaz.erp`، موقّع بمفتاح EAS) متجرب على `$ENGAZ_ANDROID_SERIAL` (`emulator-5556`) ومنشور على `https://fin.ahmedhelal.dev/android/engaz-<version>.apk` (قرار C5).

- [ ] **Step 1: [نقطة توقف للمالك] حساب Expo ومشروع EAS**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أحمد بيدخل حساب Expo بتاعه بنفسه في التيرمينال، ومشروع جديد بيتعمل على حسابه.

- **قبل (الباك أب):** `git status --porcelain` فاضي.
- **التنفيذ (أحمد بيكتب الحساب والباسورد بنفسه):**
  ```bash
  cd apps/app
  npx --yes eas-cli@27.11.0 login
  npx --yes eas-cli@27.11.0 init
  git diff app.json
  ```
  لو `init` قال إنه مايقدرش يكتب في الـ config الديناميكي: ضيف `"extra": { "eas": { "projectId": "<الـ id اللي طبعه>" } }` جوه `expo` في `app.json` بإيدك.
- **التحقق:** `git diff` فيه `extra.eas.projectId` بس (الـ id ده مش سر، وبيظهر في أي build). لو EAS ضاف `owner` (اسم حساب Expo): اسأل أحمد يفضل في الريبو الـ public ولا يتشال (الحساب الشخصي بيشتغل من غيره). بعدين:
  ```bash
  cd ../..
  pnpm --filter @engaz/app test
  git add apps/app/app.json
  git commit -m "chore(app): EAS project id"
  git push
  (cd apps/app && npx --yes eas-cli@27.11.0 project:info)
  ```
  (`project:info` بيطبع اسم المشروع والـ id.)
- **الرجوع:** `git revert HEAD` وأحمد بيمسح المشروع من expo.dev.

- [ ] **Step 2: [نقطة توقف للمالك] build الـ APK على EAS**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الـ commit بيترفع لـ Expo ويتبني على سيرفراتهم (الريبو public أصلاً، و`requireCommit` بيمنع أي ملف مش متسجل). أول مرة EAS بيسأل عن مفتاح Android: أحمد بيختار يتعمل جديد ويتحفظ في EAS.

- **قبل (الباك أب):** `git status --porcelain` فاضي.
- **التنفيذ:**
  ```bash
  VERSION=$(node -p "require('./apps/app/app.json').expo.version")
  cd apps/app
  npx --yes eas-cli@27.11.0 build --platform android --profile demo-android
  URL=$(npx --yes eas-cli@27.11.0 build:list --platform android --status finished --limit 10 --json --non-interactive | node -e "const b = JSON.parse(require('fs').readFileSync(0, 'utf8')).find((x) => x.buildProfile === 'demo-android'); console.log(b.artifacts.buildUrl ?? b.artifacts.applicationArchiveUrl)")
  cd ../..
  curl -fsSL -o "e2e/out/engaz-$VERSION.apk" "$URL"
  ls -l "e2e/out/engaz-$VERSION.apk"
  ```
- **التحقق:** الـ build `finished`؛ ملف APK حوالي 60 لـ 120MB في `e2e/out/` (متجاهل في git)؛ سجّل `VERSION` في التقرير. وأحمد بينزّل نسخة من مفتاح Android لنفسه: `npx --yes eas-cli@27.11.0 credentials --platform android` ← "Download existing keystore" ← يحفظه في مكان آمن بتاعه (مش الريبو)؛ المفتاح ده لازم لأي تحديث لـ `com.engaz.erp` بعد كده.
- **الرجوع:** `npx --yes eas-cli@27.11.0 build:cancel` لو لسه شغال؛ غير كده مفيش حاجة اتغيّرت.

- [ ] **Step 3: [نقطة توقف للمالك] فحص الـ APK على الـ emulator الـ headless (دخول حقيقي على staging)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الـ emulator `engaz-test` بيدخل على staging بمهندس شركة الفحص، فبيتعمل جهاز موبايل جديد للمستخدم ده على السيرفر (استخدام عادي للتطبيق، زي Task 11 Step 4). مفيش نافذة، ومفيش أمر على `emulator-5554` ولا موبايل أحمد.

- **قبل (الباك أب):** مفيش (استخدام عادي للتطبيق).
- **التنفيذ:**
  ```bash
  VERSION=$(node -p "require('./apps/app/app.json').expo.version")
  . e2e/android/lib.sh
  bash e2e/android/start-emulator.sh
  E2E_EMAIL=engineer1@engaz.test E2E_TITLE_AR='عهدتي' \
    E2E_PASSWORD="$(node -p "require('./e2e/out/staging-users.local.json').users.find((u) => u.role === 'engineer').password")" \
    bash e2e/android/release.sh "e2e/out/engaz-$VERSION.apk"
  is_engaz_test && adb_ emu kill
  ```
- **التحقق:** `engaz-test booted as emulator-5556` (أو `already runs`)؛ `PASS release no-backup` و`PASS release home (engineer1@engaz.test)` (الـ APK بيكلّم staging على https)؛ والـ emulator اتقفل (`adb devices` مافيهوش `$ENGAZ_ANDROID_SERIAL`).
- **الرجوع:** الجهاز الجديد بيتلغي من شاشة الأجهزة بتاعة صاحب شركة الفحص لو احتجنا.

- [ ] **Step 4: [نقطة توقف للمالك] نشر الـ APK**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملف APK جديد في `<web-root>/android/`، وأي حد معاه اللينك يقدر ينزّله.

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه؛ و`bash infra/server/deploy/hosts.sh snapshot t15s4`.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  VERSION=$(node -p "require('./apps/app/app.json').expo.version")
  bash infra/server/deploy/publish.sh android "e2e/out/engaz-$VERSION.apk"
  ```
- **التحقق:** `published android (backup: ...)`؛ `curl -sI "$ENGAZ_PUBLIC_URL/android/engaz-$VERSION.apk" | grep -iE '^(HTTP|content-type|content-length)'` بيطلّع `200` و`application/vnd.android.package-archive` والحجم؛ و`bash infra/server/deploy/hosts.sh compare t15s4`. أحمد بيسطّب على موبايله **بنفسه** (Install unknown apps للمتصفح)، والـ agent مابيلمسش موبايله.
- **الرجوع:** `bash infra/server/deploy/publish.sh remove "android/engaz-$VERSION.apk"` (بعد باك أب، وفي فولدر الويب بتاع الدومين بس).

---

### Task 16: [نقط توقف] iPhone: build بـ EAS وTestFlight (حساب Apple الفردي بتاع أحمد، تطبيق الديمو والتجربة)

**Files:** مفيش، ما عدا `apps/app/public/privacy.html` لو App Store Connect طلب رابط سياسة خصوصية (Step 3، بعد موافقة أحمد على النص).

**Interfaces:**
- Consumes: بروفايلات `testflight` و`adhoc` في `eas.json` (Task 6)، ومشروع EAS (Task 15)، وقرارات M1c (حساب أحمد الفردي، TestFlight، Ad Hoc بديل)، وC10 (بعد D3) وC16 وD5؛ `publish.sh web` (Task 2) لو الصفحة اتعملت.
- Produces: `com.engaz.erp` في حساب Apple بتاع أحمد كتطبيق الديمو والتجربة (تطبيق الشركة نفسه، على حسابها وبـ bundle id بتاعها، قبل التشغيل الفعلي، D3)، وسجل "إنجاز" في App Store Connect، وbuild في TestFlight متسطب على iPhone أحمد، وبيانات فحص Beta جاهزة قبل الإرسال (حساب المراجع من شركة الفحص)، ومجموعة خارجية للشركة اتبعتت للمراجعة.

- [ ] **Step 1: [نقطة توقف للمالك] build الـ iOS**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أحمد بيدخل Apple ID بتاعه و2FA بنفسه في التيرمينال. EAS بيعمل شهادة التوزيع والـ provisioning profile ويسجّل `com.engaz.erp` في حسابه.

- **قبل (الباك أب):** `git status --porcelain` فاضي.
- **التنفيذ (أحمد بيرد على الأسئلة بنفسه):**
  ```bash
  cd apps/app
  npx --yes eas-cli@27.11.0 build --platform ios --profile testflight
  ```
  الإجابات: الدخول لـ Apple (أيوه)، الفريق بتاعه، "Generate a new Apple Distribution Certificate" (أيوه)، "Generate a new Apple Provisioning Profile" (أيوه).
- **التحقق:** الـ build `finished` (حوالي 20 لـ 30 دقيقة).
- **الرجوع:** أحمد بيلغي الشهادة والـ profile من Apple Developer لو اتلغى المسار ده.

- [ ] **Step 2: [نقطة توقف للمالك] الرفع لـ TestFlight**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتعمل سجل التطبيق في App Store Connect (لو مش موجود) ويترفع الـ build.

- **التنفيذ (أحمد بيدخل بنفسه):** `npx --yes eas-cli@27.11.0 submit --platform ios --profile testflight --latest` (جوه `apps/app`). لو EAS سأل عن اسم التطبيق: "إنجاز"، ولو محجوز "ENGAZ ERP" (قرار C10)، واللغة الأساسية العربي.
- **التحقق:** `Submitted to App Store Connect`، والـ build بيظهر في TestFlight في خلال حوالي 30 دقيقة.
- **الرجوع:** أحمد بيعمل Expire للـ build في TestFlight.

- [ ] **Step 3: [نقطة توقف للمالك] App Store Connect: التشفير، والمجموعات، وبيانات الفحص قبل الإرسال (أحمد في المتصفح، قرار D5)**

- **التنفيذ (أحمد، والـ agent بيجهّز النصوص في تقرير الـ task):**
  1. سؤال التشفير (Export Compliance) للـ build: الحقايق اللي محتاجها: التطبيق بيستخدم HTTPS (TLS)، وبيشفّر الداتابيز على الجهاز بـ SQLCipher (AES-256، خوارزمية قياسية) للبيانات المحفوظة، ومافيهوش تشفير خاص. الإجابة وأي ورق بيطلبوه قرار أحمد.
  2. TestFlight ← Internal Testing ← مجموعة "ENGAZ" فيها أحمد.
  3. **بيانات الفحص قبل أي إرسال** (TestFlight ← Test Information):
     - Beta App Description (الـ agent بيكتبها في التقرير وأحمد بيلصقها): "إنجاز: برنامج حسابات لشركات المقاولات، نسخة تجربة. سجّل دخول بالحساب اللي اتبعت لك، واعمل PIN من 6 أرقام، وشوف رئيسيتك." / "ENGAZ: accounting for contracting companies, a test version. Sign in with the account you were sent, set a 6-digit PIN, and look at your home screen."
     - Feedback Email: أحمد بيكتب إيميله بنفسه.
     - Sign-In Information: "Sign-in required" متعلّم؛ المستخدم `auditor@engaz.test` (مراجع **شركة الفحص**: بيانات فحص بس، ودور بيقرا من غير ما يغيّر)، والباسورد أحمد بيكتبه بنفسه من `e2e/out/staging-users.local.json`. ممنوع أي حساب من شركة الديمو للمراجع من Apple.
     - Review Notes: "After sign-in the app asks for a new 6-digit PIN: any 6 digits that are not all the same or in a straight run (for example 482917)."
     - What to Test للـ build ده بالعربي والإنجليزي (الـ agent بيكتبهم في التقرير).
  4. **لو App Store Connect طلب Privacy Policy URL بس:** الـ agent بيكتب `apps/app/public/privacy.html` ويعرض النص على أحمد (`cat apps/app/public/privacy.html`)، ومايكمّلش غير بعد ما أحمد يوافق عليه أو يعدّله.
     `apps/app/public/privacy.html` (مسودة؛ النص اللي بيتنشر هو اللي أحمد وافق عليه):
     ```html
     <!doctype html>
     <html lang="ar" dir="rtl">
     <head>
     <meta charset="utf-8">
     <meta name="viewport" content="width=device-width, initial-scale=1">
     <title>إنجاز: سياسة الخصوصية | ENGAZ: Privacy Policy</title>
     <style>
       body { font-family: system-ui, sans-serif; line-height: 1.7; max-width: 44rem; margin: 2rem auto; padding: 0 1rem; color: #1f2328; background: #ffffff; }
       section + section { margin-top: 3rem; border-top: 1px solid #d0d7de; padding-top: 2rem; }
     </style>
     </head>
     <body>
     <section lang="ar" dir="rtl">
     <h1>سياسة الخصوصية لتطبيق إنجاز</h1>
     <p>إنجاز برنامج حسابات لشركات المقاولات. حساب كل مستخدم بيعمله صاحب الشركة اللي بيشتغل فيها، ومفيش تسجيل من برا الشركة.</p>
     <h2>البيانات اللي التطبيق بيحفظها</h2>
     <ul>
     <li>بيانات حسابك: اسمك، وإيميلك أو رقم موبايلك، ودورك في الشركة. الباسورد نفسه مابيتحفظش، بيتحفظ منه hash بس.</li>
     <li>الشغل اللي بتسجّله في التطبيق: السندات والقيود والمشروعات والخزن.</li>
     <li>اللي المزامنة محتاجاه عن جهازك: كود الجهاز في الشركة، وآخر مرة اتصل فيها.</li>
     </ul>
     <h2>فين بتتحفظ ومين بيشوفها</h2>
     <p>البيانات بتتحفظ على جهازك في داتابيز متشفّرة، وعلى السيرفر اللي الشركة بتستخدمه. مستخدمين نفس الشركة بس اللي بيشوفوها، وكل واحد حسب صلاحيات دوره. الاتصال بالسيرفر متشفّر (HTTPS) وبيعدّي على Cloudflare.</p>
     <p>التطبيق مافيهوش إعلانات ولا تتبّع ولا أدوات تحليل، ومابنبيعش البيانات ولا بنشاركها مع حد برا الشركة.</p>
     <h2>مسح البيانات</h2>
     <p>صاحب الشركة يقدر يوقف حسابك ويمسح بيانات أي جهاز من أجهزتك. لو عايز بياناتك تتمسح، اطلب ده من صاحب الشركة اللي عمل لك الحساب.</p>
     </section>
     <section lang="en" dir="ltr">
     <h1>ENGAZ privacy policy</h1>
     <p>ENGAZ is accounting software for contracting companies. Each user's account is created by the owner of the company they work for; there is no sign-up from outside the company.</p>
     <h2>What the app stores</h2>
     <ul>
     <li>Your account: your name, your email or mobile number, and your role in the company. The password itself is never stored, only a hash of it.</li>
     <li>The work you record in the app: vouchers, journal entries, projects and cash boxes.</li>
     <li>What sync needs about your device: its code in the company and when it last connected.</li>
     </ul>
     <h2>Where it is kept and who sees it</h2>
     <p>The data is kept on your device in an encrypted database and on the server the company uses. Only users of the same company see it, each within the permissions of their role. The connection to the server is encrypted (HTTPS) and passes through Cloudflare.</p>
     <p>The app has no ads, no tracking and no analytics, and the data is never sold or shared with anyone outside the company.</p>
     <h2>Deleting your data</h2>
     <p>The company owner can disable your account and erase the data of any of your devices. To have your data deleted, ask the owner of the company that created your account.</p>
     </section>
     </body>
     </html>
     ```
     بعد الموافقة:
     ```bash
     git add apps/app/public/privacy.html
     git commit -m "docs(app): the privacy policy page for TestFlight, as the owner approved it"
     git push
     ```
     وبعدين نشر الويب (نقطة توقف لوحدها، نفس شكل Task 11 Step 1 من غير `--first-publish`):
     - **قبل (الباك أب):** `publish.sh` بياخده بنفسه؛ و`bash infra/server/deploy/hosts.sh snapshot t16s3`.
     - **التنفيذ:**
       ```bash
       set -a; . .superpowers/deploy.env; set +a
       (cd apps/app && EXPO_PUBLIC_API_URL="$ENGAZ_PUBLIC_URL" EXPO_PUBLIC_POWERSYNC_URL="$ENGAZ_PUBLIC_URL/powersync" pnpm export:web)
       bash infra/server/deploy/publish.sh web apps/app/dist
       ```
     - **التحقق:** `curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$ENGAZ_PUBLIC_URL/privacy.html"` بيطلّع `200 text/html`؛ و`curl -fsS "$ENGAZ_PUBLIC_URL/privacy.html" | grep -c 'سياسة الخصوصية'` أكبر من 0؛ و`bash infra/server/deploy/hosts.sh compare t16s3`. أحمد بيحط `https://fin.ahmedhelal.dev/privacy.html` في App Store Connect.
     - **الرجوع:** `bash infra/server/deploy/publish.sh restore '<مسار الباك أب من آخر سطر>'` و`git revert HEAD`.
  5. مجموعة خارجية "الشركة" (قرار C16) بإيميلات الناس (أحمد بيكتبها)، وبعدين Submit for Beta App Review.
- **التحقق:** الـ build "Ready to Test" للمجموعة الداخلية؛ Test Information كاملة قبل الإرسال (والمراجع على حساب من شركة الفحص)؛ المجموعة الخارجية "Waiting for Review"؛ ولو الصفحة اتعملت: `privacy.html` بيرد `200` بالنص اللي أحمد وافق عليه.
- **البديل لو TestFlight اتعطّل:** `npx --yes eas-cli@27.11.0 device:create` (أحمد بيفتح اللينك على كل iPhone بنفسه) ثم `npx --yes eas-cli@27.11.0 build --platform ios --profile adhoc`، والتسطيب من لينك EAS.
- **الرجوع:** أحمد بيشيل المختبرين أو بيوقف المراجعة؛ والصفحة زي ما فوق.

- [ ] **Step 4: [نقطة توقف للمالك] الفحص اليدوي على iPhone أحمد**

> المحاكي ممنوع (بيفتح نافذة)، فده فحص iOS بتاع M1c (المخطط 10: Maestro لـ iOS بيتأجل).

- **التنفيذ (أحمد على موبايله، والـ agent بيجهّز الخزنة):**
  1. TestFlight ← تسطيب "إنجاز" ← شاشة الدخول بالعربي من اليمين للشمال.
  2. دخول بمحاسب شركة الفحص (`accountant@engaz.test`) ← PIN ← الرئيسية "مهام النهارده".
  3. الـ agent، بعد موافقة أحمد، بيدي خزنة الفحص لجهاز الـ iPhone (زي C1):
     ```bash
     set -a; . .superpowers/deploy.env; set +a
     export ENGAZ_API_URL="$ENGAZ_PUBLIC_URL" ENGAZ_ADMIN_EMAIL=owner@engaz.test
     ENGAZ_ADMIN_PASSWORD="$(node -p "require('./e2e/out/staging-owner.local.json').password")" pnpm --filter @engaz/admin exec tsx src/cli.ts devices
     BOX=$(node -p "require('./e2e/out/staging-users.local.json').cashBoxes[0].id")
     ENGAZ_ADMIN_PASSWORD="$(node -p "require('./e2e/out/staging-owner.local.json').password")" pnpm --filter @engaz/admin exec tsx src/cli.ts assign-box "$BOX" '<كود آخر جهاز mobile نشط في القايمة اللي فوق>'
     ```
  4. وضع الطيران ← سند صرف من الخزنة دي ← بيفضل "مستني رفع".
  5. وضع الطيران يتقفل ← في خلال دقيقة السند بيوصل السيرفر: صاحب شركة الفحص بيشوفه على الويب.
  6. قفل التطبيق وفتحه ← فتح بالـ PIN ← البيانات موجودة؛ الإعدادات ← English ← الشاشة من الشمال لليمين.
- **التحقق:** الـ 6 نقط في تقرير الـ task.
- **الرجوع:** مسح التطبيق من الموبايل.

---

### Task 17: [نقط توقف] شركة الديمو، والتسليم، والتنضيف، والدمج

**Files:** مفيش ملف في الريبو. محلي بس: `tools/admin/demo-plan.local.json` (متجاهل في git، ومابيروحش السيرفر: `push-code.sh` بيبعت الـ commit بس).

**Interfaces:**
- Consumes: `bootstrap-company.mjs` و`admin apply` (M1c-1 Task 8)، وكل اللي فات.
- Produces: شركة الديمو على staging (قرار C1) ومستخدمينها، وباسورداتهم عند أحمد بس (ومافيش حساب منها بيتدي لـ Apple، D5)؛ صور M0 القديمة متشالة؛ الفرع متدمج في `master`.

قبل كل خطوة على السيرفر:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] أحمد بيعمل شركة الديمو بنفسه**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أحمد بيكتب اسم الشركة وصاحبها و`tools/admin/demo-plan.local.json` (من `tools/admin/demo-plan.example.json`، بإيميلات الناس الحقيقية)، وبيشغّل الأمرين بنفسه، فالباسوردات بتظهر قدامه هو بس (الـ agent مابيشوفهاش).

- **قبل (الباك أب):** `R "$S exec -T backup engaz-backup-loop --now"` (باك أب قبل البيانات الجديدة) و`R "$S psql 'select count(*) from companies'"`.
- **التنفيذ (أحمد في التيرمينال بتاعه):**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R() { bash infra/server/deploy/run.sh "$@"; }
  S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
  R "$S run --rm -T -e ENGAZ_COMPANY_NAME='<اسم الشركة>' -e ENGAZ_OWNER_EMAIL='<إيميل صاحبها>' -e ENGAZ_OWNER_NAME='<اسمه>' api node dist/bootstrap-company.mjs"
  read -rs ENGAZ_ADMIN_PASSWORD && export ENGAZ_ADMIN_PASSWORD
  ENGAZ_API_URL="$ENGAZ_PUBLIC_URL" ENGAZ_ADMIN_EMAIL='<إيميل صاحبها>' pnpm --filter @engaz/admin exec tsx src/cli.ts apply "$PWD/tools/admin/demo-plan.local.json"
  unset ENGAZ_ADMIN_PASSWORD
  ```
  (`read -rs` بياخد باسورد صاحب الشركة من السطر اللي قبله من غير ما يتكتب في الـ history.)
- **التحقق:** عدد `companies` زاد واحد؛ أحمد معاه باسورد كل مستخدم (ظهر مرة واحدة) وبيسلّمها للناس.
- **الرجوع:** مفيش API لمسح شركة؛ لو فيه غلطة في مستخدم: صاحب الشركة بيقفله من الواجهة. لو `apply` وقف في النص: نفس تنضيف Task 11 Step 2 بالـ `companyId` اللي أحمد شافه، بس بموافقته وهو قدام الأوامر.

- [ ] **Step 2: [نقطة توقف للمالك] الديمو مع الشركة (يدوي)**

- **التنفيذ (أحمد مع الشركة):** الويب (`https://fin.ahmedhelal.dev`، صاحب الشركة والمحاسب)، والديسكتوب على جهاز ويندوز (`/desktop/ENGAZ-Setup-0.1.1.exe`؛ ديمو بس لحد التوقيع، C4)، وAndroid (`/android/engaz-<version>.apk`)، وiPhone (TestFlight، المجموعة الخارجية بعد المراجعة). كل واحد بيدخل بمستخدمه، وسند من موبايل offline بيظهر على الويب لما النت يرجع.
- **التحقق:** النقط دي في تقرير التسليم (اللي اشتغل واللي لأ).
- **الرجوع:** مفيش.

- [ ] **Step 3: [نقطة توقف للمالك] التنضيف على السيرفر**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بعد ما أحمد يأكد إن الديمو شغال بس: صور API بتاعة M0 بتتشال (حوالي 1.3GB لكل واحدة)، والـ `.env` القديم بيتنقل لفولدر الباك أب. بعدها الرجوع لـ M0 محتاج بناء من `*-staging-app.tgz`.

- **قبل (الباك أب):** `R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}' | grep -E '^engaz-staging-api' || true"` (سجّله)؛ و`bash infra/server/deploy/hosts.sh snapshot t17s3`. `*-staging-app.tgz` و`*-volumes-m0/` من Tasks 8 و9 بيفضلوا 30 يوم (السطر في `SERVER.md`، والتنضيف الشهري في الـ Runbook).
- **التنفيذ:**
  ```bash
  R "docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^engaz-staging-api:' | xargs -r docker image rm"
  OLD_ENV="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-m0-staging.env"
  R "mv /opt/engaz-staging/repo/infra/staging/.env '${OLD_ENV:?}' && chmod 600 '${OLD_ENV:?}' && rmdir /opt/engaz-staging/repo/infra/staging"
  ```
  (سجّل `OLD_ENV` في التقرير.)
- **التحقق:** `R "docker image ls --format '{{.Repository}}' | grep -c '^engaz-staging-api' || true"` بيطلّع `0`؛ `curl -fsS https://fin.ahmedhelal.dev/api/ready` بيطلّع `{"ok":true}`؛ و`bash infra/server/deploy/hosts.sh compare t17s3`.
- **الرجوع:** `OLD_ENV='<من التقرير>'; R "mkdir -p /opt/engaz-staging/repo/infra/staging && mv '${OLD_ENV:?}' /opt/engaz-staging/repo/infra/staging/.env"`؛ والصور بتتبني تاني من `*-staging-app.tgz` لو احتجناها (مش متوقع).

- [ ] **Step 4: فحوصات التسليم والدمج**

Run:
```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
WORDS=.superpowers/public-scan-words.txt
git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs .github infra e2e tools apps/app apps/desktop | sort -u
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
gh run list --repo "$REPO" --workflow ci.yml --branch m1c2-deploy-packaging --limit 1 --json conclusion --jq '.[0].conclusion'
```
Expected: الـ lint والـ typecheck نضاف؛ `pnpm test`: 11 task و904 اختبار (domain 117، i18n 87، ui 15، db 25، sync 12، api 309، data 119، desktop 53، app 126، admin 4، ops 37)؛ فحص الكلمات فاضي، والـ IPs `0.0.0.0` و`10.0.2.2` و`127.0.0.1` بس؛ وآخر CI `success`. بعدين superpowers:finishing-a-development-branch، والدمج في `master` قرار أحمد (زي M0 وM1a وM1b).

---

## شروط تسليم M1c-2 (ومعاها شرط M1c في خريطة الطريق)

شرط M1c: "الـ CI أخضر، والـ staging شغال بباك أب وعليه M1a [وM1b]، وملف تسطيب Electron وEAS Build جاهزين"، وهدف أحمد بعد M1c: ديمو على السيرفر (ويب + ملف تسطيب ديسكتوب + Android + iPhone عن طريق TestFlight).

1. **الاختبارات والـ CI:** `pnpm test` أخضر بـ 904 اختبار، والـ lint والـ typecheck نضاف، وآخر CI على الفرع وعلى `master` بعد الدمج `success`.
2. **staging عليه M1a وM1b وM1c:** الأدوار الستة لشركة الفحص بتدخل وتشوف رئيسيتها بالعربي والإنجليزي على `https://fin.ahmedhelal.dev` (Task 11)؛ `engaz_api` و`engaz_powersync` شغالين ومابيملكوش ولا جدول، و`engaz_api` تحت RLS، و`engaz_powersync` بيقرا جداول الـ publication بس؛ المفتاح الرئيسي وسر الـ JWT اتغيّروا ومفتاح M0 اتشال بالخطوة المتفحّصة (C17)؛ والـ pepper بتاع الباسوردات (`PASSWORD_PEPPER_HEX`، D-T3) في `server.env` بس، لخدمة `api` بس، ونسخة منه في مدير الباسوردات بتاع أحمد باسم فيه الـ id بتاعه، والـ id ده متسجّل في تقرير Task 9 وبيطابق `make-env.sh pepper-id` على السيرفر (Task 9 Step 2 و2b)؛ الـ API بيشوف عنوان الزائر الحقيقي.
3. **الباك أب:** pgBackRest يومي + WAL على repo1 (وrepo2 على R2 لو أحمد ماأجّلش، C8، وكلمة سر تشفيره في مدير الباسوردات بتاع أحمد، D1)؛ دليل تجربة الاسترجاع بتاع M1c هو `PASS restore drill repo1` في Task 11 Step 3، من باك أب فيه شركة الفحص (و`PASS restore drill repo2` في Task 13)؛ التجربة الشهرية في cron (repo1، وrepo2 من ساعة ما يتعرّف)؛ نبضة الباك أب والتجربة في Uptime Kuma؛ وتنبيهات الإيميل شغالة (رسالة الـ Test وصلت إيميل أحمد الأساسي)، أو، لو مزود الاستضافة لسه مافتحش SMTP، الطلب اتبعت والتنبيهات مستنياه (D4).
4. **المواقع التانية:** `N/N other sites unchanged` بعد كل تغيير على السيرفر، قصاد snapshot الخطوة نفسها، وكل تعديل nginx عدّى `nginx -t` قبل الـ reload.
5. **الديسكتوب:** ملف التسطيب اتبنى واتسطب واتفحص على runner ويندوز (5 سطور PASS، ومنهم فولدر الداتا `%APPDATA%\ENGAZ`)، ومنشور مع الـ feed، و0.1.0 اتحدّثت لوحدها لـ 0.1.1 على جهاز ويندوز حقيقي من غير ما بيانات تضيع. من غير توقيع: ديمو بس؛ التوقيع (C4) شرط قبل شغل حقيقي لناس الشركة.
6. **Android:** الـ APK من EAS عدّى `release.sh` على `$ENGAZ_ANDROID_SERIAL` (`emulator-5556`؛ من غير backup، ورئيسية المهندس على staging)، ومنشور على `/android/`.
7. **iPhone:** build في TestFlight متسطب على iPhone أحمد، والفحص اليدوي الستة نقط عدّى (ومنه سند offline وصل السيرفر)، وبيانات الفحص اتجهزت قبل الإرسال (المراجع بحساب من شركة الفحص، D5)، والمجموعة الخارجية للشركة اتبعتت للمراجعة.
8. **الديمو:** شركة الديمو موجودة ومستخدمينها معاهم باسورداتهم من أحمد.
9. **الريبو public:** فحص الكلمات والـ IPs نضيف في كل commit، ومفيش قيمة سيرفر ولا سر ولا توكن في أي ملف.

## المؤجلات: اتعمل فيها إيه

**مؤجلات M1c اللي اتقفلت هنا (والباقي في M1c-1):**

| البند | المصدر | اتقفل في |
|---|---|---|
| تغيير `SYNC_FILE_KEY_HEX` على staging (أجهزة M0 خدت المفتاح الرئيسي) | M1a carry-forward، final review | Task 9 (C17: `--rotate-master-key --rotate-jwt` وبعدين `master-key.sh drop`) |
| دور الـ API مابيملكش جداول، ودور PowerSync بـ BYPASSRLS وبيقرا الـ publication بس، على السيرفر نفسه | M1a T4، plan review M12، مراجعة M1c-1 I4 | Task 9 (`roles` والتحقق من الصلاحيات والاتصالات) |
| nginx real IP عشان حد الدخول لكل IP ورا الـ proxy | M1a I6، M1c-1 Task 14 | Tasks 3 و10 |
| ملف تسطيب Electron والتحديث الأوتوماتيك (من غير Wine) | خريطة الطريق M1 مهمة 10، المخطط 5.12 | Tasks 4 و5 و14 (C7) |
| EAS Build لـ Android وiOS، وiPhone حقيقي بحساب أحمد الفردي (TestFlight وAd Hoc بديل) | خريطة الطريق، قرارات M1c | Tasks 6 و15 و16 |
| pgBackRest (مكان تاني) وUptime Kuma وتجربة استرجاع كل شهر | المخطط 11، خريطة الطريق | Tasks 9 و11 و12 و13 |
| استرجاع لأي لحظة في 14 يوم على الأقل برا السيرفر، ومفتاح repo2 مش على السيرفر بس | المخطط 11، مراجعة الخطة I8، قرار D1 | Task 13 (`RETENTION_ARCHIVE=3`، وكلمة السر من ماك أحمد) |
| repo2 بيتجرّب كل شهر كمان، مش مرة واحدة بس | مراجعة الخطة m23 | Task 2 (سطر الـ cron) وTask 13 |
| نطاقات Cloudflare بتتحدّث | مراجعة الخطة m23 | الـ Runbook (مع كل إصدار) |
| تنبيهات المراقبة | المخطط 11، قرار C11 | Task 12 (إيميل من حساب Gmail للتنبيهات بس) |
| نسخة احتياطية لـ staging قبل نشر M1a (A14) | قرار M1a A14 | Task 8 وTask 9 Step 4 |
| `X-Robots-Tag` أقوى من robots.txt، و`X-Forwarded-Proto` على `/powersync/`، وصور M0 الكبيرة، وtunnels من غير ControlMaster | مراجعة M0 (Task 15) | Tasks 3 و2 و17 |
| فحص iOS (simulator أو iPhone) | M1b | Task 16 (يدوي على iPhone) |

**اللي اتساب بقصد، وسببه:**

| البند | رايح لـ | السبب |
|---|---|---|
| نسخة production منفصلة | M7 (قرار C1) | الديمو مافيهوش داتا حقيقية؛ نفس `infra/server/` بـ `.env` ومشروع تاني (`engaz`) |
| توقيع ملف التسطيب، وقفل `--inspect` (fuse)، والويب جوه الـ asar أو hash بتاعه يتفحص وقت الفتح | شرط قبل ما ناس الشركة يشتغلوا شغل حقيقي على الديسكتوب (C2، C4، C20) | محتاج شهادة باسم الشركة. لحد التوقيع، اللي يقدر يكتب في `<web-root>/desktop/` يشغّل كود على كل ديسكتوب، والويب و`endpoints.json` برا الـ asar في فولدر المستخدم يقدر يكتب فيه |
| Play Store | قبل التشغيل الفعلي (C5) | حساب Play Console باسم الشركة بعد D-U-N-S |
| تطبيق iOS بتاع الشركة | قبل التشغيل الفعلي (قرار D3) | App Transfer محتاج نسخة اتنشرت على App Store. حساب الشركة بينشر تطبيقه بـ bundle id بتاعه؛ كل iPhone بيرفع شغله المعلّق كله الأول (مستني رفع = 0)، وبعدين يسطّب التطبيق الجديد ويدخل تاني، وبياناته بترجع من السيرفر؛ `com.engaz.erp` على حساب أحمد بيفضل تطبيق الديمو والتجربة |
| bucket lock على R2 أو credential بيكتب بس | M7 (قرار C8) | توكن R2 على السيرفر يقدر يمسح النسخ اللي برا كمان، فسيرفر مخترق يقدر يمسح الـ repo الاتنين؛ مقبول للديمو |
| نسخة برا السيرفر من `SYNC_FILE_KEY_HEX` وباسوردات الداتابيز | M7 (ملاحظة قرار D1) | نفس منطق كلمة سر repo2؛ لـ production. الـ pepper بتاع الباسوردات مش منهم: نسخته عند أحمد من دلوقتي (Task 9 Step 2b، قرار D-T3) |
| تحديد المسارات اللي PowerSync بيستخدمها تحت `/powersync/` في nginx | M7 (توصية مراجعة M0 النهائية) | المسارات بتيجي من نسخة الـ SDK (`/sync/stream` و`/write-checkpoint2.json` والـ probes النهارده)، وقايمة غلط بتوقف المزامنة على كل الأجهزة من غير ما حد ياخد باله؛ محتاجة فحص بيسجّل طلبات الـ SDK. لحد كده مسارات المزامنة محتاجة token صالح |
| converge على staging نفسه | اتقبل | الـ seed بتاع dev ممنوع على السيرفر؛ نفس الصور بتعدّي converge في كل CI، وstaging بيتفحص بالأدوار الستة |
| مراقب من برا السيرفر | M7 | Uptime Kuma على نفس السيرفر مابيبلّغش لو السيرفر كله وقع؛ محتاج خدمة برا |
| EAS Update، وتتبع الأخطاء، وباك أب المرفقات | M2 | زي M1c-1 (C15، والمرفقات أول مرة في M2) |
| Maestro لـ iOS | M7 | من غير simulator (بيفتح نافذة) مفيش طريقة أوتوماتيك؛ M1c بفحص يدوي على iPhone |

## Runbook بعد M1c-2 (M2 بيحتاجه)

`infra/server/RUNBOOK.md` (M1c-1) فيه `make-env.sh upgrade` من غير ما قيمة تضيع، وتغيير المفتاح الرئيسي وشيل القديم بـ `master-key.sh`، وقسم الـ pepper (فحص الـ ids، ونسخة أحمد باسمها، والرجوع لو الدخول ردّ `server_misconfigured`: كل نسخة لسه موجودة بتتقارن بالـ id الأول، و`set-password` لو مفيش ولا واحدة). الأربع إجراءات دي بتكمّله على staging، وكل واحد نقطة توقف للمالك بنفس الشكل. قبل أي واحد:
```bash
set -a; . .superpowers/deploy.env; set +a
R() { bash infra/server/deploy/run.sh "$@"; }
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

**1. الإصدار الجاي على staging.**
- **قبل (الباك أب):**
  ```bash
  PREV=$(R "grep '^ENGAZ_RELEASE=' /opt/engaz-staging/server.env | cut -d= -f2")
  echo "PREV=${PREV:?}"
  bash infra/server/deploy/backup.sh server-env /opt/engaz-staging/server.env
  R "$S exec -T backup engaz-backup-loop --now"
  bash infra/server/deploy/hosts.sh snapshot "rel-$(git rev-parse --short=12 HEAD)"
  ```
  (سجّل `PREV` ومسار الباك أب؛ الـ backup قبل الـ migrations.)
- **التنفيذ (أ: الـ dry run، قراية بس):**
  ```bash
  bash infra/server/deploy/push-code.sh --dry-run
  ```
  اقرا سطور `*deleting` وسجّلها في التقرير قبل الأمر اللي بعده (زي Task 9 Step 1): لو فيه `.env` أو أي حاجة مش متوقعة، وقف واسأل ومتشغّلش الرفع.
- **التنفيذ (ب: الرفع والباقي، بعد قراية الـ dry run):**
  ```bash
  REL=$(git rev-parse --short=12 HEAD)
  bash infra/server/deploy/push-code.sh
  printf '%s\n' "${REL:?}" | R 'set -e; umask 077; IFS= read -r rel; [ -n "$rel" ] || { echo "empty release: nothing changed" >&2; exit 2; }; f=/opt/engaz-staging/server.env; grep -v "^ENGAZ_RELEASE=" "$f" > "$f.new" || true; printf "ENGAZ_RELEASE=%s\n" "$rel" >> "$f.new"; mv "$f.new" "$f"'
  R "$S build"
  R "$S run --rm -T migrate"
  R "$S roles"
  R "$S up -d --wait api powersync"
  ```
  لو الإصدار غيّر `infra/server/postgres/`: كمان `R "$S up -d --wait pg-db backup"` (ثواني من غير داتابيز). لو التطبيق اتغيّر: نشر الويب (Task 11 Step 1 من غير `--first-publish`). ومع كل إصدار: نطاقات Cloudflare من جديد (Task 10 Step 1 بقايمة جديدة).
- **التحقق:** `/api/health` و`/api/ready` و`/powersync/probes/liveness`؛ صفوف الأدوار والصلاحيات زي Task 9 Step 4؛ عدد الـ migrations = الـ journal؛ و`hosts.sh compare "rel-$REL"`.
- **الرجوع:** (`PREV` من التقرير؛ shell جديد مابيعرفوش، و`${PREV:?}` بيوقف الأمر لو فاضي: `ENGAZ_RELEASE=` فاضي كان هيخلّي Compose يبني `engaz-api:local` من الكود الجديد اللي لسه مرفوع، يعني "الرجوع" يشغّل الجديد):
  ```bash
  PREV='<PREV من التقرير>'
  printf '%s\n' "${PREV:?}" | R 'set -e; umask 077; IFS= read -r rel; [ -n "$rel" ] || { echo "empty release: nothing changed" >&2; exit 2; }; f=/opt/engaz-staging/server.env; grep -v "^ENGAZ_RELEASE=" "$f" > "$f.new" || true; printf "ENGAZ_RELEASE=%s\n" "$rel" >> "$f.new"; mv "$f.new" "$f"'
  R "$S up -d --wait api powersync"
  ```
  (صورة `engaz-api:<PREV>` لسه على السيرفر.) لو migration اتشغّلت والكود القديم مايشتغلش عليها: وقف واسأل (الرجوع بالـ backup اللي اتاخد قبل، بـ pgBackRest، قرار لوحده).

**2. إشعار الإيميل لما مزود الاستضافة يفتح SMTP (قرار D4).**
- **قبل (الباك أب):** فحص Task 8 Step 2 لبورتات SMTP تاني (قراية بس): لازم `open` لواحد منهم.
- **التنفيذ:** الـ tunnel زي Task 12 Step 2 البند 2، وأحمد بيعمل حساب التنبيهات (لو لسه) وإشعار SMTP زي البند 3.2، وTest.
- **التحقق:** رسالة الـ Test وصلت إيميل أحمد الأساسي، وكل الـ monitors عليها الإشعار؛ وبعدين اقفل الـ tunnel.
- **الرجوع:** أحمد بيمسح الإشعار من Kuma.

**3. تنضيف فولدر الباك أب كل شهر (الاحتفاظ 30 يوم).**
- **قبل (الباك أب):** القايمة بس، وأحمد بيوافق عليها:
  ```bash
  R "find '${ENGAZ_REMOTE_BACKUP_DIR:?}/engaz' -mindepth 1 -maxdepth 1 -mtime +30 ! -name pgbackrest -printf '%TY-%Tm-%Td %f\n' | sort"
  ```
- **التنفيذ:** `R "find '${ENGAZ_REMOTE_BACKUP_DIR:?}/engaz' -mindepth 1 -maxdepth 1 -mtime +30 ! -name pgbackrest -exec rm -rf {} +"`
- **التحقق:** نفس أمر القايمة مابيطلّعش حاجة؛ و`R "$S exec -T backup pgbackrest --stanza=engaz info"` لسه `status: ok` (repo1 مابيتلمسش: pgBackRest بيمسح القديم بتاعه بالـ retention).
- **الرجوع:** مفيش (عشان كده أحمد بيوافق على القايمة الأول).

**4. نطاقات Cloudflare.** Task 10 Step 1 بالظبط (قايمة جديدة وقت التشغيل، و`nginx-apply.sh` بالباك أب والـ snapshot والرجوع الأوتوماتيك)، مع كل إصدار أو لما Cloudflare تعلن تغيير.

## Self-Review

**1. تغطية النطاق:**

| المطلوب | Task |
|---|---|
| شرط M1c: الـ staging شغال بباك أب وعليه M1a وM1b | 8، 9، 11، 12 |
| شرط M1c: ملف تسطيب Electron جاهز (وتحديث أوتوماتيك، خريطة الطريق M1 مهمة 10) | 4، 5، 14 |
| شرط M1c: EAS Build جاهز لـ Android وiOS | 6، 15، 16 |
| قرار M1c: iPhone بحساب أحمد الفردي عن طريق TestFlight، وAd Hoc بديل، وخطوات Apple بتاعته (ومن غير App Transfer، D3) | 16 |
| هدف الديمو (ويب + ديسكتوب + Android + iPhone) | 11، 14، 15، 16، 17 |
| تغيير `SYNC_FILE_KEY_HEX` على staging وشيل القديم بخطوة متفحّصة | 9 |
| قرار D-T3: الـ pepper موجود بالاسم بعد الـ upgrade والـ id بتاعه متسجّل، ونسخة أحمد منه بأمره هو باسم فيه نفس الـ id (مراجعة M1c-1 Task 19، I1) | 9 (Step 2 و2b) |
| أدوار السيرفر (دور الـ API مابيملكش، PowerSync بـ BYPASSRLS والـ publication بس) | 9 |
| nginx real_ip لحد الدخول لكل IP | 3، 10 |
| pgBackRest وUptime Kuma والتنبيهات بالإيميل (المخطط 11، C11) | 9، 11، 12، 13 |
| قواعد السيرفر (باك أب، المواقع التانية، `nginx -t`، من غير باسورد، وفولدرات الدومين ده بس) | 1، 2 (مختبَرة)، وكل نقطة توقف |
| كل خطوة بره الريبو نقطة توقف بباك أب وتحقق ورجوع | 4 (Step 5)، 8 لـ 17، والـ Runbook |
| من غير نوافذ: headless، و`$ENGAZ_ANDROID_SERIAL`، وملف التسطيب على runner ويندوز | 4، 6، 7، 15 |

**2. فحص الـ placeholders:** مفيش "TBD". القيم اللي بين `< >` نوعين بس: قيم السيرفر من `SERVER.md` وتقرير M0 (`<ssh-user>@<server>`، `<panel-user>`، `<domain-conf-dir>`، `<web-root>` ومصدره تقرير M0 Step 7، `<backup-dir>`، `<other-site-N>`)، والحاجات اللي بتطلع وقت التنفيذ وبتتسجل في تقرير الـ task (مسار باك أب طبعه السكريبت، `VOL`، id المفتاح القديم من `master-key.sh ids`، كود جهاز، الـ id اللي `eas init` طبعه، اسم شركة الديمو اللي أحمد بيختاره، و`<server>` في نص طلب مزود الاستضافة). كل خطوة كود فيها الكود كامل، وكود Tasks 1 و2 اتجرّب على سيرفر مزيف قبل ما يتكتب هنا.

**3. اتساق الأسماء:** `ENGAZ_SERVER`/`ENGAZ_SSH_KEY`/`ENGAZ_REMOTE_*`/`ENGAZ_PUBLIC_URL` نفس الأسامي في `lib.sh` و`deploy.env` و`fake-server.ts`. `need_site_dir` بيستخدمه `nginx-apply.sh` (`ENGAZ_REMOTE_CONF_DIR`) و`publish.sh` (`ENGAZ_REMOTE_WEB_ROOT`)، وTask 8 Step 1 بيشغّله على `deploy.env` قبل أي اتصال. علامة `# ENGAZ web root` هي أول سطر في `web.htaccess` (Tasks 2 و3) و`MARK` في `publish.sh`. `stack.sh` بياخد `ENGAZ_ENV_FILE` و`ENGAZ_PROJECT` (الافتراضي `engaz-staging` = اسم المشروع في `docker-compose.yaml` بتاع M1c-1)، و`psql`/`roles`/`config` هما اللي Tasks 9 و11 و17 والـ Runbook بيستخدموهم. `make-env.sh upgrade ... --rotate-master-key --rotate-jwt` و`master-key.sh ids|drop` هما أسامي M1c-1 Task 14. `PASSWORD_PEPPER_HEX` هو اسم M1c-1 Task 19 في `make-env.sh` والـ compose و`RUNBOOK.md`، وهو اللي Task 9 Step 2 بيفحصه بالاسم وStep 2b بينسخه من `server.env`؛ و`make-env.sh pepper-id` (M1c-1 Task 19) هو اللي Step 2 بيسجّل بيه الـ id وStep 2b بيقارن بيه نسخة الـ clipboard، بنفس صيغة الـ id (`engaz-password-pepper-id-v1:`) اللي أمر أحمد بيحسبها بـ openssl، والسطر `PASSWORD_PEPPER_HEX is new, id <id>` هو اللي Step 2 بيستناه من `make-env.sh upgrade`. `ENGAZ_BACKUP_PUSH_URL` هو اللي `backup-loop.sh` بيقراه، و`PGBACKREST_REPO2_*` هو اللي `repos()` فيه وسطر الـ cron بيدوّروا عليه و`restore-drill.sh` بيمرّره. `drill-push.curlrc` هو اللي سطر الـ cron وTask 12 Step 4 بيستخدموه. `builderConfig().extraResources` (`web`، `endpoints.json`) هما اللي `main.ts` بيقراهم من `process.resourcesPath`، و`extraMetadata.productName` (`ENGAZ`) هو اللي `installed.mjs` بيتأكد منه في `app.getPath('userData')`، و`publish` (`/desktop/`) هو اللي `publish.sh desktop` بينشر فيه و`NsisUpdater` بيقراه من `app-update.yml`. `desktop.updateReady`/`updateRestart`/`updateLater` في القاموسين و`updates.ts`. `RELEASE_ID` (`com.engaz.erp`) هو `appId` في `release-home.yaml` و`RELEASE_ID` في `release.sh` و`appId` في `builderConfig`. `MAESTRO_PASSWORD` بين `release.sh` و`release-home.yaml`. إيميلات `staging-check-plan.json` هي إيميلات `ROLES`، وملفات `e2e/out/staging-*.local.json` هي اللي `remote-roles.mjs` و`release.sh` وTasks 14 و16 بيقروها، و`companyId` منها هو `CID` في تنضيف Task 11.

**4. أعداد الاختبارات:** البداية أعداد M1c-1 (866: domain 117، i18n 87، ui 15، db 25، sync 12، api 309، data 119، desktop 43، app 122، admin 4، ops 13؛ ومنهم db 25 من Task 3، وapi 293 بعد Task 6 ومعاه fix round 1، وTask 19 بتاع الـ pepper بمراجعته). ops 13 → 23 (Task 1) → 34 (Task 2) → 37 (Task 3). desktop 43 → 48 (Task 4) → 53 (Task 5). app 122 → 126 (Task 6). الباقي زي M1c-1. الإجمالي 866 → 904.

**5. حجم الخطة:** 17 task: 7 في الريبو من غير أي وصول برا (ما عدا تشغيل workflow واحد في آخر Task 4 كنقطة توقف)، و10 فيهم نقط التوقف. أدوات النشر اتقسمت على Task 1 (SSH وباك أب ومواقع وnginx) وTask 2 (كود وويب وملفات وtunnel وvolumes وcron) عشان كل implementer وreviewer ياخد حتة معقولة. أوامر السيرفر كلها بتعدّي على سكريبتات مختبَرة في Tasks 1 و2، فالرجوع وفحص المواقع التانية وفولدرات الدومين مش معتمدين على ذاكرة اللي بينفّذ.
