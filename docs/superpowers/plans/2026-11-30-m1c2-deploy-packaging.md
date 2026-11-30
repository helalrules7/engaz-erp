# M1c-2: النشر والتغليف (Deploy and Packaging) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** نسخة ديمو للشركة على السيرفر: الـ staging بيتقوّى وعليه M1a وM1b وM1c (أسرار جديدة ومنها المفتاح الرئيسي، وأدوار Postgres بأقل صلاحية، والـ IP الحقيقي للزائر، وpgBackRest محلي وبرا السيرفر، وUptime Kuma وتنبيهات وتجربة استرجاع كل شهر)، والويب عليه، وملف تسطيب ويندوز بتحديث أوتوماتيك، وAPK من EAS، وiPhone عن طريق TestFlight.

**Architecture:** دي الخطة التانية من M1c، وبتبدأ بعد ما `docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md` (M1c-1) يتدمج في `master`. **Tasks 1 لـ 6 شغل ريبو بس** (أدوات النشر واختباراتها، وملفات nginx، وتغليف Electron والتحديث، وEAS، وأداة فحص الأدوار على سيرفر منشور) ومن غير أي وصول للسيرفر ولا لحساب. **Tasks 7 لـ 16 كل خطوة فيها بره الريبو نقطة توقف للمالك:** الـ agent بيقف ويسأل أحمد قبل ما ينفّذ، ولكل خطوة باك أب وتحقق ورجوع. كل أمر على السيرفر بيعدّي على سكريبتات `infra/server/deploy/` اللي بتاخد كل قيم السيرفر من البيئة بس (ملف محلي متجاهل في git)، وبتاخد باك أب قبل أي تغيير، وبترجّع الباك أب لوحدها لو `nginx -t` أو فحص المواقع التانية فشل. نفس stack M1c-1 (`infra/server/`) بيشتغل على السيرفر كمشروع `engaz-staging` بنفس الـ volumes بتاعة M0.

**Tech Stack:** Docker Compose 2.24+ على السيرفر، nginx بتاع لوحة التحكم ورا Cloudflare، pgBackRest (repo1 محلي، repo2 على Cloudflare R2)، Uptime Kuma 2.5.12، electron-builder 26.18.0 (NSIS) + electron-updater 6.8.11، GitHub Actions (runner ويندوز للتسطيب)، EAS CLI 27.11.0 (Android APK وiOS store)، TestFlight، Playwright 1.65.1، Maestro 2.13، Vitest 5.1.2.

**Spec:** `docs/superpowers/specs/2026-11-29-contracting-erp-design.md` (الأقسام 4 و5.12 و8.4 و10 و11، وسطر التحديثات في 5.13) · **Roadmap:** `docs/superpowers/plans/2026-11-29-roadmap.md` (M1 مهمة 10، وشرط M1c) · **M1c-1:** `docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md` (الـ stack والسكريبتات اللي هنا بتشغّلها) · **M0 staging:** `docs/superpowers/plans/2026-11-29-m0-sync-spike.md` Task 15 · **قرارات المالك:** `.superpowers/sdd/m1c-decisions.md` (محلي)

**الفرع:** `m1c2-deploy-packaging` من `master` بعد دمج M1c-1. commit بعد كل task و`git push` بعد كل task. الـ staging بيتنشر من الفرع ده (Task 8) قبل الدمج، والدمج في الآخر (Task 16).

> **قيم السيرفر:** كلها في `SERVER.md` المحلي (مستثنى من git)، ومابتتكتبش في أي ملف في الريبو ولا في أي رسالة commit. الأماكن دي في الخطة بتتملى منه:
> - `<ssh-user>@<server>`: قيمة `ENGAZ_SERVER`. ومسار مفتاح SSH هو قيمة `ENGAZ_SSH_KEY`.
> - `<panel-user>`: مستخدم لوحة التحكم اللي الدومين تحته (صاحب ملفات الويب).
> - `<domain-conf-dir>`: فولدر إعدادات nginx بتاع الدومين ده في لوحة التحكم (اللي فيه `nginx.ssl.conf_engaz` و`nginx.conf_engaz` من M0).
> - `<web-root>`: فولدر ملفات الويب بتاع الدومين.
> - `<backup-dir>`: فولدر النسخ الاحتياطية اللي M0 استخدمه (`<backup-dir>/engaz/`). لو `SERVER.md` مافيهوش سطر بيه، قيمته في تقرير M0 Task 15 (`.superpowers/sdd/m0-archive/task-15-report.md`، Step 2)، وتتضاف سطر في `SERVER.md`.
> - `<other-site-N>`: المواقع التانية على نفس السيرفر. ممنوع تتلمس؛ `hosts.sh` بيفحص حالتها كلها قبل وبعد كل تغيير من غير ما يطلّع أساميها من السيرفر.

## Global Constraints

- كل قيود M1c-1 سارية (`docs/superpowers/plans/2026-11-30-m1c1-repo-ci-hardening.md`، Global Constraints): TypeScript strict، القواعد الملزمة (الفلوس، المستند المترحّل، السيرفر مابيرفضش بيانات جهاز، RLS)، **الشغل المحلي مابيضيعش أبداً**، النسخ والـ digests المثبتة، نصوص الواجهة من `t()`، وقرارات مش هنرجعلها.
- **قواعد السيرفر (ملزمة، من `SERVER.md`):** (1) باك أب قبل أي تغيير (ملفات أو إعدادات أو كونتينر)؛ (2) المواقع التانية ممنوع تتلمس، وحالتها بتتفحص قبل وبعد كل تغيير (`hosts.sh`)؛ (3) أي تعديل في nginx: باك أب، وبعدين `nginx -t`، وبعدين `systemctl reload nginx`، ولو `nginx -t` فشل الباك أب بيرجع ومفيش reload؛ (4) ممنوع باسورد السيرفر خالص: SSH بالمفتاح بس (`-o BatchMode=yes`، فمستحيل يسأل عن باسورد)، ومن غير ControlMaster (ملاحظة M0: الـ tunnels فضلت شغالة بعد kill).
- **عنوان السيرفر والمفتاح من `ENGAZ_SERVER` و`ENGAZ_SSH_KEY` بس.** كل قيم السيرفر في `.superpowers/deploy.env` (محلي، متجاهل في git)، والسكريبتات بتقراها من البيئة ومابتطبعهاش.
- **نقطة توقف للمالك:** أي خطوة بره الريبو (أي أمر على السيرفر، تغيير مفاتيح، DNS أو Cloudflare، متغيرات أو أسرار GitHub، تشغيل workflow بيطلّع ملف تسطيب، حسابات Expo/EAS أو Apple، رفع لـ TestFlight، نشر ملف تسطيب أو APK أو ملف تحديث) خطوة لوحدها متعلّمة **[نقطة توقف للمالك]**: الـ agent بيقف ويسأل أحمد، ومايكمّلش غير بموافقته. كل خطوة منهم فيها: **قبل (الباك أب)**، **التنفيذ**، **التحقق**، **الرجوع**.
- **حسابات أحمد:** الدخول لـ Apple وExpo وCloudflare وTelegram وApp Store Connect و2FA خطوات أحمد بنفسه في التيرمينال أو المتصفح بتاعه. الـ agent عمره ما يكتب باسورد أو كود 2FA، ومايطلبهمش في الشات. التوكنات اللي لازم توصل للسيرفر (R2، Uptime Kuma push) أحمد بيحطها في ملف محلي تحت `.superpowers/`، والأوامر بتبعتها للسيرفر على stdin بتاع SSH، مش على سطر الأمر، ومابتتطبعش.
- **الأسرار:** بتتولد على السيرفر (`make-env.sh`) ومابتتنقلش ومابتتطبعش. باسوردات المستخدمين بتظهر مرة واحدة: لشركة الفحص بتتحفظ في `e2e/out/*.local.json` (صلاحية 600، متجاهلة في git) عشان الفحوصات، ولشركة الديمو أحمد بيشغّل الأمر بنفسه وبيشوفها هو بس (Task 16).
- **فحص الريبو public** قبل كل commit (زي M1c-1، بيقرا قايمة الكلمات المحلية ومابيكتبش أي كلمة منها):
  ```bash
  WORDS=.superpowers/public-scan-words.txt
  test -s "$WORDS" || { echo "missing $WORDS: ask the controller for it"; exit 1; }
  git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
  git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs | sort -u
  ```
  الأول مابيطلّعش حاجة، والتاني مابيطلّعش غير `0.0.0.0` و`10.0.2.2` و`127.0.0.1`. نطاقات Cloudflare بتتجاب وقت النشر (Task 9) ومابتتكتبش في الريبو، والاختبارات بتولّد عناوينها بالكود.
- **ممنوع أي نافذة على شاشة أحمد:** Playwright headless، وAndroid على الـ emulator الـ headless `engaz-test` على `ENGAZ_EMULATOR_PORT` (الافتراضي `5556`) بس، وممنوع `emulator-5554` وموبايل أحمد. ملف تسطيب ويندوز بيتبني ويتجرب على runner ويندوز في GitHub بس (قرار C7)، والنسخة المتسطبة عمرها ما بتشتغل على جهاز أحمد من الـ agent (التطبيق المتسطب بيفتح نافذته، والـ seams مقفولة فيه). الـ agent مابيفتحش متصفح: أحمد بيفتح Uptime Kuma وApp Store Connect وCloudflare بنفسه. `eas` بيشتغل في التيرمينال من غير `--open`.
- **CI:** الـ workflow الجديد (`desktop-installer.yml`) بالتشغيل اليدوي بس، من غير أي secret، و`permissions: contents: read` (قرار C6).
- **EAS:** `requireCommit: true`، فالأرشيف اللي بيترفع لـ Expo هو الـ commit بس (اللي هو أصلاً public)، ومفيش `SERVER.md` ولا `.superpowers/` ولا `e2e/out/` ممكن يتبعتوا.
- **برا M1c-2:** نسخة production منفصلة (قرار C1، M7)، وتوقيع ملف التسطيب (C4)، وPlay Store (C5)، ونقل تطبيق iOS لحساب الشركة (قرار أحمد، قبل التشغيل الفعلي)، وEAS Update وتتبع الأخطاء (M2).

## File Structure

| المسار | المسؤولية | Task |
|---|---|---|
| `infra/server/stack.sh` | docker compose على السيرفر بملف الـ `.env` بتاعه (من غير أسرار على سطر الأمر)، و`psql` و`roles` | 1 |
| `infra/server/deploy/{lib,run,backup,hosts,nginx-apply,push-code,publish,tunnel}.sh`، `hosts-probe.sh`، `volumes-remote.sh`، `infra/server/cron/engaz-restore-drill` | النشر من جهاز المطوّر: باك أب قبل أي تغيير، وفحص المواقع التانية، وnginx بالرجوع الأوتوماتيك، ورفع الكود والويب والملفات، ونسخة volumes باردة | 1 |
| `tools/ops/test/deploy.test.ts` | اختبارات السكريبتات بـ ssh/scp/rsync/nginx/curl مزيفين | 1 |
| `tools/ops/src/realip.ts`، `realip-cli.ts`، `test/realip.test.ts`، `infra/server/nginx/engaz-locations.conf`، `infra/server/web.htaccess`، `infra/server/web-files.htaccess` | الـ IP الحقيقي للزائر (للموقع ده بس)، والهيدرز، وقواعد فولدر الويب | 2 |
| `apps/desktop/src/builder-config.ts`، `scripts/package.ts`، `.github/workflows/desktop-installer.yml`، `e2e/desktop/installed.mjs` | ملف تسطيب NSIS على runner ويندوز، والـ fuses، وفحص التطبيق المتسطب | 3 |
| `apps/desktop/src/updates.ts`، `src/main.ts`، `src/messages.ts`، القاموسين | التحديث الأوتوماتيك من السيرفر | 4 |
| `apps/app/app.config.ts`، `apps/app/eas.json`، `apps/app/app.json`، `e2e/android/release.sh`، `e2e/android/flows/release-home.yaml` | هوية نسخ الناس (`com.engaz.erp`)، وبروفايلات EAS، وفحص الـ APK على الـ emulator | 5 |
| `e2e/web/remote-roles.mjs`، `e2e/staging-check-plan.json` | الأدوار الستة على سيرفر منشور (شركة الفحص) | 6 |
| (السيرفر والحسابات، مفيش ملفات جديدة غير `extra.eas.projectId` ونسخة الديسكتوب) | نقط توقف المالك | 7 لـ 16 |

## قرارات مفترضة محتاجة تأكيد

نفس جدول M1c-1 (C1 لـ C15) ومعاه قرارات M1c-2 (C16 لـ C20). **لو أحمد غيّر حاجة، الـ task المذكور بيتعدل قبل ما يبدأ.**

| # | الموضوع | الافتراض (المقترح) | البدائل والسبب | Task |
|---|---|---|---|---|
| C1 | الديمو الأول للشركة | **على staging نفسه (`fin.ahmedhelal.dev`) بعد تقويته وبالباك أب، في شركة ديمو منفصلة عن شركة الفحص.** نسخة production منفصلة بداتابيز جديدة قبل التشغيل الفعلي (M7)، وداتا الديمو بتتساب | نسخة production دلوقتي بتضاعف الذاكرة على سيرفر مشترك (Postgres مرتين وPowerSync وAPI)، والديمو مافيهوش داتا حقيقية. نفس ملفات `infra/server/` بتشتغل لـ production بـ `.env` تاني واسم مشروع تاني (`engaz`، المخطط 4) | 8، 16 |
| C2 | فين التحديث الأوتوماتيك للديسكتوب | **على السيرفر: `https://fin.ahmedhelal.dev/desktop/` (generic provider)، والملفات بيرفعها المالك** | GitHub Releases على الريبو public: محتاج token في CI وبيربط التوزيع بحساب أحمد على GitHub. السيرفر بيخلي التوزيع تحت دومين الشركة ومن غير أي secret في CI | 3، 4، 13 |
| C3 | مفتاح SQLCipher: raw key ولا passphrase | **raw key (`x'<hex>'`) لأي داتابيز تتعمل من M1c ورايح، والقديمة بتفضل passphrase، من غير rekey** | الـ passphrase بيشغّل PBKDF2 مع كل فتحة؛ والـ rekey مخاطرة على الشغل المحلي | M1c-1 Task 11 |
| C4 | توقيع ملف تسطيب ويندوز | **من غير توقيع للديمو والتجربة** (SmartScreen: "More info" ثم "Run anyway")، وشهادة باسم الشركة قبل التشغيل الفعلي | التوقيع محتاج شهادة مدفوعة باسم الشركة، والشركة لسه بتعمل D-U-N-S | 3، 13 |
| C5 | توزيع Android للتجربة | **APK مباشر على السيرفر (`/android/`) من EAS (internal، `buildType: apk`)**، وPlay internal testing قبل التشغيل الفعلي بحساب الشركة | Play محتاج حساب Play Console باسم الشركة وصفحة تطبيق ومراجعة | 5، 14 |
| C6 | نطاق الـ CI على الريبو public | **`push` و`workflow_dispatch` بس، من غير `pull_request` ومن غير أي secret؛ اسم runner الـ Linux في `vars.ENGAZ_LINUX_RUNNER`؛ ملف تسطيب ويندوز بالتشغيل اليدوي بس** | PRs من forks بتستهلك الـ runners من غير مكسب، واسم الـ runner القياسي فيه كلمة من قايمة الفحص | M1c-1 Task 17، 3 |
| C7 | فين بيتبني ملف تسطيب ويندوز | **runner ويندوز في GitHub Actions (من غير Wine)، والويب على runner الـ Linux ويتنقل artifact** | المخطط قال "electron-builder + Wine"؛ Wine على ماك ممكن يفتح نوافذ على شاشة أحمد. النتيجة نفس ملف NSIS، وكمان بيتسطب ويتجرب على ويندوز حقيقي | 3 |
| C8 | الباك أب "على مكان تاني" | **repo1 محلي (`<backup-dir>/engaz/pgbackrest`) وrepo2 على Cloudflare R2، الاتنين متشفّرين؛ repo2 بيحتفظ بالـ full الأسبوعي سنة، والـ WAL لآخر 2 full** | من غير repo2 الباك أب على نفس السيرفر. لو أحمد أجّل الـ bucket، repo1 بيكفي لشرط M1c وrepo2 قبل التشغيل الفعلي | 12 |
| C9 | مفتاح `__proto__` في JSON | **يتشال والطلب يكمل** (`onProtoPoisoning: 'remove'`) | 400 بيخلي الجهاز يعيد نفس الدفعة للأبد | M1c-1 Task 4 |
| C10 | هوية تطبيق التجربة | **`com.engaz.erp` واسم "إنجاز" على حساب Apple الفردي بتاع أحمد (TestFlight)، وبيتنقل لحساب الشركة بـ App Transfer قبل التشغيل الفعلي؛ نسخ التطوير بتفضل `com.engaz.erp.dev`** | لو "إنجاز" محجوز في App Store Connect، اسم السجل "ENGAZ ERP" والاسم على الموبايل يفضل "إنجاز" | 5، 15 |
| C11 | تنبيهات Uptime Kuma | **Telegram bot لأحمد** | الإيميل محتاج SMTP وأسرار زيادة | 11 |
| C12 | جهاز عمل تسجيل خروج offline | **مابيتلغاش أوتوماتيك** | الإلغاء الأوتوماتيك بيكسر "الجلسة اللي خلصت مابتمسحش حاجة" | M1c-1 Task 5 |
| C13 | keychain الـ iOS | **`WHEN_UNLOCKED_THIS_DEVICE_ONLY`** | `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` لو احتجنا مزامنة في الخلفية | M1c-1 Task 11 |
| C14 | `android.allowBackup` | **`false`** (والـ APK بتاع EAS بيتفحص) | الاستبعاد الجزئي بيتنسى مع كل ملف جديد | M1c-1 Task 11، 5، 14 |
| C15 | تتبع الأخطاء | **يتأجل لـ M2** | محتاج قرار في الأداة (التفاصيل في `SERVER.md`) وSDK في التطبيق والسيرفر | — |
| C16 | مين بيجرّب على iPhone | **أحمد في مجموعة TestFlight الداخلية؛ ناس الشركة في مجموعة خارجية بدعوة بالإيميل** (مراجعة Beta من Apple مرة لكل نسخة، حوالي يوم) | الداخلي محتاج كل واحد يبقى مستخدم في حساب App Store Connect بتاع أحمد؛ Ad Hoc بيحتاج UDID كل موبايل وبيتعمل build جديد مع كل موبايل جديد | 15 |
| C17 | الأسرار على staging | **كلها جديدة ما عدا باسوردات صاحب الداتابيز وتخزين PowerSync (الـ volumes اتعملت بيهم): المفتاح الرئيسي من غير "مفتاح قديم"، وسر الـ JWT، وباسوردات الأدوار الجديدة** | أجهزة M0 خدت المفتاح الرئيسي، و`0004` بيمسح أجهزة M0 أصلاً، فمفيش ملف مزامنة قديم محتاج المفتاح القديم. كل التوكنات القديمة بتقع، وده المطلوب | 8 |
| C18 | الوصول لـ Uptime Kuma | **عن طريق SSH tunnel بس (`127.0.0.1:3410`)، من غير صفحة حالة عامة ولا دومين** | صفحة عامة محتاجة دومين وnginx وباسورد قوي، ومفيش حد محتاجها غير أحمد | 11 |
| C19 | حسابات الفحص على staging | **"شركة الفحص" بإيميلات `@engaz.test` (نفس أدوار الـ dev) للفحوصات الأوتوماتيك، منفصلة عن شركة الديمو** | الـ seed بتاع dev ممنوع على السيرفر (M1c-1 Task 8)، وفحص الأدوار الستة محتاج باسوردات معروفة للفحص؛ شركة الديمو باسورداتها لأحمد بس | 6، 10 |
| C20 | ملف التسطيب | **NSIS بضغطة واحدة لكل مستخدم (من غير صلاحية Admin، والتحديث من غير سؤال UAC)، والداتا بتفضل بعد إلغاء التسطيب؛ الـ fuses: من غير `RunAsNode` ولا `NODE_OPTIONS`، والتطبيق من الـ asar المتفحّص بس. `--inspect` بيفضل شغال لحد التوقيع (C4)** عشان فحص التطبيق المتسطب بـ Playwright | تقفيل `--inspect` بيمنع أي فحص أوتوماتيك للتطبيق المتسطب؛ واللي يقدر يشغّل الملف بـ `--inspect` هو نفس المستخدم اللي يقدر يفك الـ DPAPI أصلاً | 3 |

## شكل نقطة التوقف

كل نقطة توقف في الخطة مكتوبة كده، والـ agent بينفّذها بالترتيب ده:

> **[نقطة توقف للمالك] <العنوان>**
> **قف هنا واسأل أحمد قبل ما تنفّذ.** <إيه اللي بيتغيّر وفين>.
> - **قبل (الباك أب):** الأمر اللي بياخد نسخة، والناتج اللي بيتسجل في تقرير الـ task (مسار ملف الباك أب).
> - **التنفيذ:** الأوامر بالحرف.
> - **التحقق:** الناتج المتوقع، ومعاه `hosts.sh compare` لأي تغيير على السيرفر.
> - **الرجوع:** الأوامر اللي بترجّع الحالة اللي قبلها.

قبل أي أمر على السيرفر في نفس الـ shell:
```bash
set -a; . .superpowers/deploy.env; set +a
R='bash infra/server/deploy/run.sh'
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```
(`$R "<أمر>"` بيشغّل أمر على السيرفر، و`$R "$S <أمر compose>"` بيشغّل docker compose بتاع الـ stack هناك.)

---

### Task 1: أدوات النشر في الريبو: باك أب قبل أي تغيير، وفحص المواقع التانية، وnginx بالرجوع الأوتوماتيك

**Files:**
- Create: `infra/server/stack.sh`، `infra/server/cron/engaz-restore-drill`
- Create: `infra/server/deploy/lib.sh`، `run.sh`، `backup.sh`، `hosts.sh`، `hosts-probe.sh`، `nginx-apply.sh`، `push-code.sh`، `publish.sh`، `tunnel.sh`، `volumes-remote.sh`
- Create: `tools/ops/test/deploy.test.ts`

**Interfaces:**
- Consumes: `infra/server/docker-compose.yaml` و`make-env.sh` و`postgres/restore-drill.sh` و`packages/db/sql/server-roles.sql` (M1c-1 Tasks 3 و14)، و`infra/server/nginx/engaz-upgrade-map.conf` و`web.htaccess` و`robots.txt` (اتنقلوا من `infra/staging/` في M1c-1 Task 14).
- Produces (كله بيقرا قيم السيرفر من البيئة بس: `ENGAZ_SERVER`، `ENGAZ_SSH_KEY`، `ENGAZ_REMOTE_BACKUP_DIR`، ومعاهم حسب السكريبت `ENGAZ_REMOTE_CONF_DIR`، `ENGAZ_REMOTE_WEB_ROOT`، `ENGAZ_REMOTE_WEB_OWNER`، `ENGAZ_REMOTE_APP_DIR` (الافتراضي `/opt/engaz-staging`)، `ENGAZ_PUBLIC_URL`؛ ولو واحد ناقص السكريبت بيخرج بـ 2 قبل أي اتصال):
  - `run.sh '<cmd>'`: أمر على السيرفر (stdin بتاعه بيوصل للأمر، فالسر بيعدّي من هناك مش من سطر الأمر).
  - `backup.sh <label> <path>...`: tar واحد متفحّص (صلاحية 600) في `<backup-dir>/engaz/<stamp>-<label>.tgz` للمسارات الموجودة، وبيطبع مساره.
  - `hosts.sh snapshot|compare <name>`: حالة HTTP لكل موقع تاني بيخدمه nginx؛ الأسامي بتفضل في ملف على السيرفر، والناتج أعداد بس (`N/N other sites unchanged`)؛ `compare` بيعيد مرة بعد 30 ثانية قبل ما يقول فشل.
  - `nginx-apply.sh <site.conf>` و`--restore <tgz>`: snapshot، باك أب، الملفين `nginx.ssl.conf_engaz` و`nginx.conf_engaz` في `<domain-conf-dir>` و`engaz-upgrade-map.conf`، `nginx -t`، reload، فحص `/api/health` و`/powersync/probes/liveness` والمواقع التانية؛ أي فشل بيرجّع الباك أب.
  - `push-code.sh`: rsync للريبو لـ `<app-dir>/repo/`، من غير أي `.env` في أي اتجاه، ومن غير `SERVER.md` و`.superpowers/` و`.git` و`node_modules` و`docs` و`e2e` والـ builds المحلية؛ بيرفض شجرة فيها تغييرات مش متسجلة.
  - `publish.sh web|desktop|android <src>` و`restore <tgz>`: باك أب ثم نشر في `<web-root>`؛ الويب بيسيب `desktop/` و`android/` و`.well-known/`، والديسكتوب بيرفع `latest.yml` في الآخر.
  - `tunnel.sh open <local> <server>` و`close <pid>`: tunnel لـ Uptime Kuma من غير ControlMaster.
  - `volumes-remote.sh save|restore <project> <dir>` (بيشتغل على السيرفر بـ `bash -s`): نسخة باردة من الـ volumes `pg_data` و`pg_storage_data` ورجوعها.
  - `infra/server/stack.sh` (على السيرفر): `docker compose -p "${ENGAZ_PROJECT:-engaz-staging}" -f infra/server/docker-compose.yaml --env-file "$ENGAZ_ENV_FILE" ...`، و`psql '<sql>'` بصاحب الداتابيز، و`roles`.
  - `infra/server/cron/engaz-restore-drill`: سطر cron لتجربة الاسترجاع الشهرية (Task 11 بيركّبه).
  - ops: 3 → 10 اختبارات.

- [ ] **Step 1: اعمل الفرع**

Run:
```bash
git switch master && git pull --ff-only
test -f .github/workflows/ci.yml && test -x infra/server/make-env.sh && test -f infra/server/postgres/restore-drill.sh && echo m1c1-merged
git switch -c m1c2-deploy-packaging
```
Expected: `m1c1-merged` ثم `Switched to a new branch 'm1c2-deploy-packaging'`. لو `m1c1-merged` ماظهرش: M1c-1 لسه مااتدمجش، وقف.

- [ ] **Step 2: اكتب الاختبار الفاشل**

`tools/ops/test/deploy.test.ts`:
```ts
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const DEPLOY = path.join(REPO, 'infra/server/deploy');
const REAL_RSYNC = execFileSync('sh', ['-c', 'command -v rsync'], { encoding: 'utf8' }).trim();

// The "server" is a temporary folder: fake ssh runs the command here, fake scp and rsync make host:path local, and
// nginx, systemctl, chown, curl and docker only log (nginx -t fails, or a site changes its status, on request).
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
args=()
while [ $# -gt 0 ]; do
  case $1 in
    -e) shift 2 ;;
    *) args+=("\${1#fake-host:}"); shift ;;
  esac
done
echo "rsync \${args[*]}" >>"$FAKE_LOG"
exec "$REAL_RSYNC" "\${args[@]}"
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
code=$(awk -v h="$host" '$1 == h { print $2 }' "$FAKE_CODES")
printf '%s' "\${code:-200}"
`,
};

interface Server {
  root: string;
  env: NodeJS.ProcessEnv;
  log(): string[];
}

const roots: string[] = [];

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function write(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function fakeServer(): Server {
  // realpath: on macOS /var is a link, and tar refuses to unpack through a link.
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'engaz-deploy-')));
  roots.push(root);
  for (const [name, body] of Object.entries(FAKES)) {
    write(path.join(root, 'bin', name), body);
    chmodSync(path.join(root, 'bin', name), 0o755);
  }
  for (const dir of ['backups', 'conf', 'conf.d', 'web', 'app']) mkdirSync(path.join(root, dir));
  write(path.join(root, 'log'), '');
  write(path.join(root, 'codes'), '');
  write(
    path.join(root, 'nginx-T.conf'),
    'server {\n  server_name other-a.test www.other-a.test;\n}\nserver {\n  server_name _;\n}\nserver {\n  server_name site.test;\n}\nserver {\n  server_name other-b.test;\n}\n',
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${path.join(root, 'bin')}:${process.env.PATH ?? ''}`,
    ENGAZ_SERVER: 'fake-host',
    ENGAZ_SSH_KEY: '/dev/null',
    ENGAZ_REMOTE_BACKUP_DIR: path.join(root, 'backups'),
    ENGAZ_REMOTE_CONF_DIR: path.join(root, 'conf'),
    ENGAZ_REMOTE_WEB_ROOT: path.join(root, 'web'),
    ENGAZ_REMOTE_WEB_OWNER: 'web-owner',
    ENGAZ_REMOTE_APP_DIR: path.join(root, 'app'),
    ENGAZ_PUBLIC_URL: 'https://site.test',
    ENGAZ_NGINX_MAP: path.join(root, 'conf.d', 'engaz-upgrade-map.conf'),
    ENGAZ_HOSTS_RETRY_SECONDS: '0',
    FAKE_LOG: path.join(root, 'log'),
    FAKE_CODES: path.join(root, 'codes'),
    FAKE_NGINX_CONF: path.join(root, 'nginx-T.conf'),
    FAKE_NGINX_FAIL: '',
    REAL_RSYNC,
  };
  return {
    root,
    env,
    log: () =>
      readFileSync(path.join(root, 'log'), 'utf8')
        .split('\n')
        .filter((line) => line !== ''),
  };
}

function run(server: Server, script: string, args: string[], extra: NodeJS.ProcessEnv = {}): SpawnSyncReturns<string> {
  return spawnSync('bash', [path.join(DEPLOY, script), ...args], { env: { ...server.env, ...extra }, encoding: 'utf8' });
}

// Each case starts a few shells and a real rsync: more than the 5-second default on a busy CI runner.
describe('deploy scripts (M1c-2): SERVER.md rules, on a fake server', { timeout: 30_000 }, () => {
  it('every script refuses to start without the server values, before any connection', () => {
    const server = fakeServer();
    for (const script of ['run.sh', 'backup.sh', 'hosts.sh', 'nginx-apply.sh', 'push-code.sh', 'publish.sh', 'tunnel.sh']) {
      const result = run(server, script, ['x', 'y'], { ENGAZ_SERVER: '', ENGAZ_SSH_KEY: '' });
      expect(result.status, script).toBe(2);
      expect(result.stderr, script).toContain('missing ENGAZ_SERVER');
    }
    expect(server.log()).toEqual([]);
  });

  it('nginx: the other sites first, a backup, both includes, nginx -t, then the reload', () => {
    const server = fakeServer();
    write(path.join(server.root, 'conf', 'nginx.ssl.conf_engaz'), 'old include\n');
    const site = path.join(server.root, 'site.conf');
    write(site, 'new include\n');
    const result = run(server, 'nginx-apply.sh', [site]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain('3 other sites recorded (before-nginx)');
    expect(result.stdout).toContain('3/3 other sites unchanged (before-nginx)');
    expect(result.stdout).not.toMatch(/other-[ab]\.test/);
    for (const name of ['nginx.ssl.conf_engaz', 'nginx.conf_engaz']) expect(readFileSync(path.join(server.root, 'conf', name), 'utf8')).toBe('new include\n');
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
    write(path.join(server.root, 'conf', 'nginx.ssl.conf_engaz'), 'old include\n');
    const site = path.join(server.root, 'site.conf');
    write(site, 'broken include\n');
    const result = run(server, 'nginx-apply.sh', [site], { FAKE_NGINX_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('nginx -t failed: putting the backup back, no reload');
    expect(readFileSync(path.join(server.root, 'conf', 'nginx.ssl.conf_engaz'), 'utf8')).toBe('old include\n');
    expect(existsSync(path.join(server.root, 'conf', 'nginx.conf_engaz'))).toBe(false);
    expect(existsSync(path.join(server.root, 'conf.d', 'engaz-upgrade-map.conf'))).toBe(false);
    expect(server.log().some((line) => line.startsWith('systemctl'))).toBe(false);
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

  it('code: the server part goes and old code goes; server secrets stay; private files never leave', () => {
    const server = fakeServer();
    const source = path.join(server.root, 'source');
    const files: Record<string, string> = {
      'apps/api/src/server.ts': 'code',
      'infra/server/.env.example': 'X=generate-me',
      '.env': 'LOCAL=1',
      'infra/server/.env': 'SECRET=1',
      'SERVER.md': 'server facts',
      '.superpowers/notes.md': 'notes',
      'node_modules/m/index.js': 'm',
      'docs/plan.md': 'plan',
      'e2e/out/owner.local.json': '{}',
      'apps/app/dist/index.html': 'web',
      'apps/desktop/release/x.exe': 'exe',
    };
    for (const [file, content] of Object.entries(files)) write(path.join(source, file), content);
    const target = path.join(server.root, 'app', 'repo');
    for (const [file, content] of Object.entries({ 'infra/staging/.env': 'M0 secrets', 'infra/staging/docker-compose.yaml': 'old', 'old.ts': 'old' })) {
      write(path.join(target, file), content);
    }
    const result = run(server, 'push-code.sh', [], { ENGAZ_PUSH_SOURCE: source });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(path.join(target, 'apps/api/src/server.ts'), 'utf8')).toBe('code');
    expect(readFileSync(path.join(target, 'infra/server/.env.example'), 'utf8')).toBe('X=generate-me');
    expect(readFileSync(path.join(target, 'infra/staging/.env'), 'utf8')).toBe('M0 secrets');
    for (const gone of ['infra/staging/docker-compose.yaml', 'old.ts', '.env', 'infra/server/.env', 'SERVER.md', '.superpowers', 'node_modules', 'docs', 'e2e', 'apps/app/dist', 'apps/desktop/release']) {
      expect(existsSync(path.join(target, gone)), gone).toBe(false);
    }
  });

  it('web: a backup first; desktop/, android/ and .well-known/ stay; .htaccess comes from infra/server', () => {
    const server = fakeServer();
    const web = path.join(server.root, 'web');
    for (const file of ['index.html', 'old.js', 'desktop/latest.yml', 'android/engaz-0.1.0.apk', '.well-known/acme-challenge/t']) write(path.join(web, file), 'before');
    const dist = path.join(server.root, 'dist');
    write(path.join(dist, 'index.html'), 'new app');
    const result = run(server, 'publish.sh', ['web', dist]);
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(path.join(web, 'index.html'), 'utf8')).toBe('new app');
    expect(existsSync(path.join(web, 'old.js'))).toBe(false);
    for (const kept of ['desktop/latest.yml', 'android/engaz-0.1.0.apk', '.well-known/acme-challenge/t']) expect(readFileSync(path.join(web, kept), 'utf8')).toBe('before');
    expect(readFileSync(path.join(web, '.htaccess'), 'utf8')).toBe(readFileSync(path.join(REPO, 'infra/server/web.htaccess'), 'utf8'));
    const log = server.log();
    const backupAt = log.findIndex((line) => line.startsWith('ssh ') && line.includes('tar czf'));
    expect(backupAt).toBeGreaterThanOrEqual(0);
    expect(backupAt).toBeLessThan(log.findIndex((line) => line.startsWith('rsync ')));
    expect(log).toContain(`chown -R web-owner:web-owner ${web}`);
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
Expected: FAIL: الـ 7 الجداد بيقعوا (`No such file or directory` للسكريبتات)، والـ 3 بتوع `make-env.sh` بيعدّوا.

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
ENGAZ_REMOTE_APP_DIR=${ENGAZ_REMOTE_APP_DIR:-/opt/engaz-staging}
BACKUPS="$ENGAZ_REMOTE_BACKUP_DIR/engaz"
SSH_OPTS=(-i "$ENGAZ_SSH_KEY" -o BatchMode=yes -o IdentitiesOnly=yes -o ControlMaster=no -o ControlPath=none)
RSYNC_SSH="ssh $(printf '%q ' "${SSH_OPTS[@]}")"

remote() { ssh "${SSH_OPTS[@]}" "$ENGAZ_SERVER" "$@"; }
copy_to() { scp -q "${SSH_OPTS[@]}" "$1" "$ENGAZ_SERVER:$2"; }
stamp() { date -u +%Y%m%dT%H%M%SZ; }
q() { printf '%q' "$1"; }

# backup <label> <absolute path>...: one tar on the server of the paths that exist (an empty tar if none does), checked
# and mode 600, before anything changes. Prints the tar's path.
backup() {
  local label=$1 file paths='' path
  shift
  file="$BACKUPS/$(stamp)-$label.tgz"
  for path in "$@"; do paths="$paths $(q "${path#/}")"; done
  remote "set -e; mkdir -p $(q "$BACKUPS"); chmod 700 $(q "$BACKUPS"); keep=''; for p in$paths; do if [ -e \"/\$p\" ]; then keep=\"\$keep \$p\"; fi; done; if [ -n \"\$keep\" ]; then tar czf $(q "$file") -C / \$keep; else tar czf $(q "$file") -T /dev/null; fi; tar tzf $(q "$file") >/dev/null; chmod 600 $(q "$file")" >&2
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
#   bash infra/server/deploy/backup.sh <label> <absolute path>...
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
if [ $# -lt 2 ]; then
  echo 'usage: backup.sh <label> <absolute path>...' >&2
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
own=$(printf '%s' "$ENGAZ_PUBLIC_URL" | sed -E 's#^[a-z]+://##; s#[/:].*$##')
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
# `nginx -t`, then the reload. If `nginx -t` fails the backup comes back and nothing reloads. If this site or another
# site is not right after the reload, the backup comes back and nginx reloads again.
#   bash infra/server/deploy/nginx-apply.sh <site.conf>        the real-IP lines + engaz-locations.conf (M1c-2 Task 9)
#   bash infra/server/deploy/nginx-apply.sh --restore <tgz>    a backup this script took, back in place
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
need_env ENGAZ_REMOTE_CONF_DIR ENGAZ_PUBLIC_URL
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
MAP=${ENGAZ_NGINX_MAP:-/etc/nginx/conf.d/engaz-upgrade-map.conf}
SSL_CONF="$ENGAZ_REMOTE_CONF_DIR/nginx.ssl.conf_engaz"
PLAIN_CONF="$ENGAZ_REMOTE_CONF_DIR/nginx.conf_engaz"

# The backup's files back in place; the files that did not exist before it (listed in <tgz>.new) go.
restore() {
  remote "set -e; tar xzf $(q "$1") -C /; if [ -s $(q "$1.new") ]; then xargs rm -f < $(q "$1.new"); fi"
}

if [ "${1:-}" = --restore ]; then
  backup_file=${2:-}
  if [ -z "$backup_file" ]; then
    echo 'usage: nginx-apply.sh --restore <tgz>' >&2
    exit 2
  fi
  restore "$backup_file"
  remote 'nginx -t'
  remote 'systemctl reload nginx'
  echo "restored $backup_file"
  exit 0
fi

SITE=${1:-}
if [ -z "$SITE" ] || [ ! -s "$SITE" ]; then
  echo 'usage: nginx-apply.sh <site.conf> | --restore <tgz>' >&2
  exit 2
fi

bash "$DIR/hosts.sh" snapshot before-nginx
backup_file=$(backup nginx "$SSL_CONF" "$PLAIN_CONF" "$MAP")
remote "for f in $(q "$SSL_CONF") $(q "$PLAIN_CONF") $(q "$MAP"); do if [ ! -e \"\$f\" ]; then echo \"\$f\"; fi; done > $(q "$backup_file.new")"
incoming="$BACKUPS/incoming-$(stamp)"
remote "mkdir -p $(q "$incoming")"
copy_to "$SITE" "$incoming/site.conf"
copy_to "$ROOT/infra/server/nginx/engaz-upgrade-map.conf" "$incoming/map.conf"
remote "install -m 0644 $(q "$incoming/site.conf") $(q "$SSL_CONF") && install -m 0644 $(q "$incoming/site.conf") $(q "$PLAIN_CONF") && install -m 0644 $(q "$incoming/map.conf") $(q "$MAP") && rm -rf $(q "$incoming")"

if ! remote 'nginx -t'; then
  echo 'nginx -t failed: putting the backup back, no reload' >&2
  restore "$backup_file"
  remote 'nginx -t' || echo 'nginx -t still fails after the restore: stop and ask the owner' >&2
  exit 1
fi
remote 'systemctl reload nginx'

ok=1
curl -fsS -m 20 -o /dev/null "$ENGAZ_PUBLIC_URL/api/health" || ok=0
curl -fsS -m 20 -o /dev/null "$ENGAZ_PUBLIC_URL/powersync/probes/liveness" || ok=0
bash "$DIR/hosts.sh" compare before-nginx || ok=0
if [ "$ok" = 0 ]; then
  echo 'a check failed after the reload: putting the backup back' >&2
  restore "$backup_file"
  remote 'nginx -t'
  remote 'systemctl reload nginx'
  exit 1
fi
echo "PASS nginx applied (backup: $backup_file)"
```

`infra/server/deploy/push-code.sh`:
```bash
#!/usr/bin/env bash
# The repo's server part to <app-dir>/repo on the server with rsync, as M0 did. Secrets on the server are never touched:
# every .env file is excluded, and rsync never deletes an excluded file. Nothing private leaves this machine: SERVER.md,
# .superpowers/, .git, node_modules, docs, e2e and local builds stay here. Only a committed tree goes.
#   bash infra/server/deploy/push-code.sh
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
# ENGAZ_PUSH_SOURCE exists for the tests only.
SOURCE=${ENGAZ_PUSH_SOURCE:-$ROOT}
if [ "$SOURCE" = "$ROOT" ] && [ -n "$(git -C "$ROOT" status --porcelain)" ]; then
  echo 'the tree has changes that are not committed: commit and push them first (the server runs a commit)' >&2
  exit 2
fi
RULES=(
  --include='.env.example'
  --exclude='.env' --exclude='.env.*' --exclude='*.pem' --exclude='*.key' --exclude='*.p12'
  --exclude='.git/' --exclude='node_modules/' --exclude='.turbo/' --exclude='dist/' --exclude='*.mp4'
  --exclude='/.superpowers/' --exclude='/SERVER.md' --exclude='/docs/' --exclude='/design/' --exclude='/e2e/'
  --exclude='/apps/app/ios/' --exclude='/apps/app/android/' --exclude='/apps/desktop/release/'
)
target="$ENGAZ_REMOTE_APP_DIR/repo/"
remote "mkdir -p $(q "$target")"
rsync -az --delete "${RULES[@]}" -e "$RSYNC_SSH" "$SOURCE/" "$ENGAZ_SERVER:$target"
if [ "$SOURCE" = "$ROOT" ]; then
  echo "pushed $(git -C "$ROOT" rev-parse --short=12 HEAD) to $target"
else
  echo "pushed $SOURCE to $target"
fi
```

`infra/server/deploy/publish.sh`:
```bash
#!/usr/bin/env bash
# Publishes into the domain's web root on the server, after a backup of what it replaces (SERVER.md rule 1).
#   publish.sh web <dir>             the web export, with .htaccess and robots.txt from infra/server; desktop/, android/
#                                    and .well-known/ stay as they are
#   publish.sh desktop <dir>         the installer and its blockmap, then latest.yml last (no client reads half a feed)
#   publish.sh android <file.apk>    one APK into android/
#   publish.sh restore <tgz>         a backup this script took, back in place
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
need_env ENGAZ_REMOTE_WEB_ROOT ENGAZ_REMOTE_WEB_OWNER
ROOT=$(git -C "$DIR" rev-parse --show-toplevel)
WEB=$ENGAZ_REMOTE_WEB_ROOT
kind=${1:-}
src=${2:-}
usage() {
  sed -n '3,7p' "$0" >&2
  exit 2
}
[ -n "$src" ] || usage
own() { remote "chown -R $(q "$ENGAZ_REMOTE_WEB_OWNER:$ENGAZ_REMOTE_WEB_OWNER") $(q "$WEB")"; }

case $kind in
  web)
    test -s "$src/index.html" || { echo "no web export in $src (index.html)" >&2; exit 2; }
    stage=$(mktemp -d)
    trap 'rm -rf "$stage"' EXIT
    cp -R "$src/." "$stage/"
    cp "$ROOT/infra/server/web.htaccess" "$stage/.htaccess"
    cp "$ROOT/infra/server/robots.txt" "$stage/robots.txt"
    file=$(backup web "$WEB")
    rsync -az --delete --exclude='/desktop/' --exclude='/android/' --exclude='/.well-known/' -e "$RSYNC_SSH" "$stage/" "$ENGAZ_SERVER:$WEB/"
    ;;
  desktop)
    test -s "$src/latest.yml" || { echo "no latest.yml in $src" >&2; exit 2; }
    file=$(backup desktop "$WEB/desktop")
    remote "mkdir -p $(q "$WEB/desktop")"
    copy_to "$ROOT/infra/server/web-files.htaccess" "$WEB/desktop/.htaccess"
    rsync -az --exclude='latest.yml' -e "$RSYNC_SSH" "$src/" "$ENGAZ_SERVER:$WEB/desktop/"
    rsync -az -e "$RSYNC_SSH" "$src/latest.yml" "$ENGAZ_SERVER:$WEB/desktop/latest.yml"
    ;;
  android)
    case $src in
      *.apk) ;;
      *) echo 'publish.sh android needs an .apk file' >&2; exit 2 ;;
    esac
    test -s "$src" || { echo "no such file: $src" >&2; exit 2; }
    file=$(backup android "$WEB/android")
    remote "mkdir -p $(q "$WEB/android")"
    copy_to "$ROOT/infra/server/web-files.htaccess" "$WEB/android/.htaccess"
    rsync -az -e "$RSYNC_SSH" "$src" "$ENGAZ_SERVER:$WEB/android/"
    ;;
  restore)
    remote "tar xzf $(q "$src") -C /"
    own
    echo "restored $src"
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
# shared master connection (M0 review: ControlMaster kept forwards alive after kill).
#   bash infra/server/deploy/tunnel.sh open <local-port> <server-port>    prints the pid
#   bash infra/server/deploy/tunnel.sh close <pid>
DIR=$(cd "$(dirname "$0")" && pwd)
. "$DIR/lib.sh"
case ${1:-} in
  open)
    local_port=${2:?usage: tunnel.sh open <local-port> <server-port>}
    server_port=${3:?usage: tunnel.sh open <local-port> <server-port>}
    ssh "${SSH_OPTS[@]}" -N -o ExitOnForwardFailure=yes -L "127.0.0.1:$local_port:127.0.0.1:$server_port" "$ENGAZ_SERVER" </dev/null >/dev/null 2>&1 &
    pid=$!
    for _ in $(seq 1 30); do
      if nc -z 127.0.0.1 "$local_port" 2>/dev/null; then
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
# Runs ON the server through `bash -s` (M1c-2 Task 8): a cold copy of a Compose project's two Postgres volumes, or that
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
# The monthly restore drill (spec 11), installed as /etc/cron.d/engaz-restore-drill by M1c-2 Task 11, which fills in
# @USER@ (the deploy user) and @PUSH_URL@ (the Uptime Kuma push URL of the "Restore drill" monitor). A failed drill
# sends no heartbeat, so the monitor alerts. Edit here, never on the server.
SHELL=/bin/bash
5 3 1 * * @USER@ cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 1 > /opt/engaz-staging/restore-drill.log 2>&1 && curl -fsS -m 10 '@PUSH_URL@' > /dev/null
```

```bash
chmod +x infra/server/stack.sh infra/server/deploy/{run,backup,hosts,nginx-apply,push-code,publish,tunnel}.sh
```

- [ ] **Step 4: شغّل الاختبارات وتجربة الـ volumes على Docker محلي**

Run:
```bash
pnpm --filter @engaz/ops test && pnpm lint && pnpm typecheck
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
Expected: ops `10 passed` (3 + 7)؛ الـ lint والـ typecheck نضاف؛ الـ save والـ restore بيطبعوا سطر لكل volume؛ وآخر `docker run` بيطبع `before` ثم `PG_VERSION` بس (من غير `extra`). مفيش volume `engaz-voltest_*` فاضل (`docker volume ls -q --filter name=engaz-voltest` فاضي).

- [ ] **Step 5: فحص الريبو public وCommit**

Run (فحص Global Constraints) وبعدين:
```bash
git add infra/server/stack.sh infra/server/deploy infra/server/cron tools/ops/test/deploy.test.ts
git commit -m "feat(infra): deploy scripts with a backup before every change, other-site checks, nginx with automatic rollback, cold volume copies"
git push -u origin m1c2-deploy-packaging
```

---

### Task 2: nginx والـ IP الحقيقي للزائر والهيدرز (ملفات في الريبو)

**Files:**
- Create: `tools/ops/src/realip.ts`، `tools/ops/src/realip-cli.ts`، `tools/ops/test/realip.test.ts`، `infra/server/web-files.htaccess`
- Modify: `tools/ops/package.json`، `tools/ops/tsconfig.json`، `infra/server/nginx/engaz-locations.conf`، `infra/server/web.htaccess`

**Interfaces:**
- Consumes: `TRUST_PROXY: uniquelocal` في `infra/server/docker-compose.yaml` (M1c-1 Task 14: الـ API بيثق في الـ Docker bridge بس) وحد الدخول لكل IP (M1a A2).
- Produces:
  - `parseRanges(text: string, family: 'v4' | 'v6'): string[]` و`realIpConfig(v4: string[], v6: string[]): string` في `tools/ops/src/realip.ts`: سطور `set_real_ip_from` لنطاقات Cloudflare و`real_ip_header CF-Connecting-IP;`، وبيرفضوا أي سطر مش CIDR أو قايمة ناقصة.
  - `pnpm --filter @engaz/ops exec tsx src/realip-cli.ts <out>`: بيجيب القايمتين من Cloudflare وقت التشغيل ويكتب الملف (العناوين عمرها ما بتتكتب في الريبو).
  - `engaz-locations.conf` الجديد: `X-Forwarded-For` و`X-Real-IP` = الزائر (مش قيمة جاية من العميل)، و`X-Forwarded-Proto` على `/powersync/` كمان (مراجعة M0)، و`X-Robots-Tag` على `/api/` و`/powersync/`.
  - `web.htaccess`: wasm وapk، والـ fallback، و`X-Robots-Tag` و`nosniff`، و`no-cache` لـ `index.html` و`latest.yml`. و`web-files.htaccess` لفولدرات `desktop/` و`android/`: ملف مش موجود = 404، مش `index.html`.
  - ops: 10 → 13.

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

`infra/server/web.htaccess` (الملف كله):
```
# The web root's rules (the hosting panel's web server behind nginx). publish.sh installs this file as .htaccess.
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

`infra/server/web-files.htaccess`:
```
# desktop/ and android/ (publish.sh installs this file there as .htaccess): a missing file is a 404, never the app's
# index.html, so the desktop updater sees "no feed yet" instead of an HTML page.
FallbackResource disabled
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
Expected: ops `13 passed`؛ الـ lint والـ typecheck نضاف؛ `wrote .../engaz-realip.conf (N ranges)` وN أكبر من 15؛ و`nginx: the configuration file /etc/nginx/nginx.conf syntax is ok` و`test is successful` (صورة nginx الرسمية فيها `http_realip_module` زي nginx السيرفر، واتأكد منه في Task 7).

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints). المتوقع: مفيش عنوان IP جديد (القايمة اتكتبت في `$TMP` بس واتمسحت)، وبعدين:
```bash
git add tools/ops infra/server/nginx/engaz-locations.conf infra/server/web.htaccess infra/server/web-files.htaccess pnpm-lock.yaml
git commit -m "feat(infra): visitor address from Cloudflare's ranges for this site only, robots and nosniff headers, no-cache feed"
git push
```

---

### Task 3: ملف تسطيب ويندوز (NSIS) على runner ويندوز، والـ fuses، وفحص التطبيق المتسطب

**Files:**
- Create: `apps/desktop/src/builder-config.ts`، `apps/desktop/src/builder-config.test.ts`، `apps/desktop/scripts/package.ts`
- Create: `.github/workflows/desktop-installer.yml`، `e2e/desktop/installed.mjs`
- Modify: `apps/desktop/package.json`، `pnpm-workspace.yaml`

**Interfaces:**
- Consumes: `originsFor(publicUrl)` (`apps/desktop/src/endpoints.ts`، M1c-1 Task 12)؛ `main.ts` بيقرا `process.resourcesPath/web` و`process.resourcesPath/endpoints.json` لما يكون متسطب (M1c-1 Task 12)؛ `scripts/build.ts` بيكتب `dist/endpoints.json` من `ENGAZ_PUBLIC_URL`؛ `check()` من `e2e/lib/check.mjs`.
- Produces:
  - `builderConfig(publicUrl: string): Configuration` في `apps/desktop/src/builder-config.ts`: `appId` `com.engaz.erp`، و`productName` `ENGAZ`، وNSIS بضغطة واحدة لكل مستخدم (`ENGAZ-Setup-${version}.exe`، والداتا بتفضل بعد إلغاء التسطيب)، والويب و`endpoints.json` جنب `app.asar`، والتحديث من `<publicUrl>/desktop/` (generic)، والـ fuses (قرار C20)، ومن غير توقيع (C4).
  - `pnpm --filter @engaz/desktop run package nsis|dir` (بـ `ENGAZ_PUBLIC_URL`): `nsis` على ويندوز بس (C7)، و`dir` لشكل الملفات على أي جهاز من غير ما يشغّله.
  - `.github/workflows/desktop-installer.yml` (`workflow_dispatch` بس، input `public_url`): الويب على runner الـ Linux، ثم على `windows-latest` البناء والتسطيب الصامت وفحص التطبيق المتسطب، والـ artifact `engaz-desktop` (الـ exe والـ blockmap و`latest.yml`، 3 أيام).
  - `e2e/desktop/installed.mjs <ENGAZ.exe> <version>`: شاشة الدخول، والـ bridge v1 بالـ keychain بتاع ويندوز (DPAPI)، وعنوان النافذة `ENGAZ <version>`، ومفيش CSP violation.
  - desktop: 43 → 48.

- [ ] **Step 1: اكتب الاختبار الفاشل**

`apps/desktop/src/builder-config.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { builderConfig } from './builder-config';

describe('the Windows installer (M1c-2: decisions C2, C4, C7, C20)', () => {
  const config = builderConfig('https://fin.ahmedhelal.dev');

  it('installs per user in one click, and an uninstall keeps the data (local work is never lost)', () => {
    expect(config.nsis).toMatchObject({ oneClick: true, perMachine: false, deleteAppDataOnUninstall: false, artifactName: 'ENGAZ-Setup-${version}.${ext}' });
    expect(config.win?.target).toEqual([{ target: 'nsis', arch: ['x64'] }]);
    expect(config).toMatchObject({ appId: 'com.engaz.erp', productName: 'ENGAZ' });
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

  it('runs neither as Node nor with NODE_OPTIONS, and loads the app only from its checked asar (decision C20)', () => {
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
pnpm --filter @engaz/desktop add -D electron-builder@26.18.0
```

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

في `pnpm-workspace.yaml` بدّل:
```yaml
  esbuild: true
```
بـ:
```yaml
  esbuild: true
  # electron-builder's Squirrel.Windows helper; ENGAZ ships NSIS only.
  electron-winstaller: false
```

`e2e/desktop/installed.mjs`:
```js
// The installed app on Windows (M1c-2, the installer workflow only; never on a developer's machine: an installed app
// opens its window). It opens on its login screen with the preload bridge and the Windows keychain (DPAPI), its window
// title carries the version, and no Content Security Policy violation shows.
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
} finally {
  await app.close();
}
```

`.github/workflows/desktop-installer.yml`:
```yaml
name: desktop-installer

# The Windows installer (decision C7: GitHub's Windows runner, never Wine on a developer's Mac), by hand only (C6). No
# secret: the installer is not signed yet (C4) and holds only the public server address. Any signed-in GitHub user can
# download the artifact for 3 days; publishing it on the server is a separate owner step (M1c-2 Task 13).
on:
  workflow_dispatch:
    inputs:
      public_url:
        description: The server the installed app talks to
        required: true
        default: https://fin.ahmedhelal.dev

permissions:
  contents: read

jobs:
  web:
    if: vars.ENGAZ_LINUX_RUNNER != ''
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
python3 -c "import yaml,sys; [yaml.safe_load(open(f)) for f in sys.argv[1:]]; print('yaml ok')" .github/workflows/desktop-installer.yml
```
Expected: desktop `48 passed` (43 + 5)؛ typecheck والـ lint نضاف؛ `endpoints.json` = `{"origins":["https://fin.ahmedhelal.dev","wss://fin.ahmedhelal.dev"]}`؛ الـ asar فيه `/dist/main.cjs` و`/dist/preload.cjs` و`/package.json` بس (من غير `.map` ولا `endpoints.json`)؛ `yaml ok`. التطبيق اللي اتبنى **مايتفتحش** (نافذته بتظهر على الشاشة). امسح `apps/desktop/release/` بعدها (`rm -rf apps/desktop/release`، متجاهل في git أصلاً).
لو الماك فيه شهادة Apple في الـ keychain: `CSC_IDENTITY_AUTO_DISCOVERY=false` و`mac.identity: null` بيمنعوا electron-builder يدوّر عليها، فمفيش أي prompt.

- [ ] **Step 4: فحص الريبو public وCommit**

Run (فحص Global Constraints). كلمة `windows-latest` مش في قايمة الفحص (اتفحصت وقت كتابة الخطة)، ولو الفحص طلّع حاجة: وقف واسأل. وبعدين:
```bash
git add apps/desktop pnpm-workspace.yaml pnpm-lock.yaml .github/workflows/desktop-installer.yml e2e/desktop/installed.mjs
git commit -m "feat(desktop): NSIS installer config with fuses, built and checked on GitHub's Windows runner by hand"
git push
```

- [ ] **Step 5: [نقطة توقف للمالك] أول تشغيل لـ workflow ملف التسطيب**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** التشغيل ده بيطلّع ملف تسطيب كـ artifact على GitHub يقدر ينزّله أي حد عنده حساب GitHub لمدة 3 أيام (مافيهوش غير عنوان السيرفر العام). مفيش نشر على السيرفر هنا.

- **قبل (الباك أب):** مفيش حاجة بتتغيّر في الريبو ولا السيرفر. `REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner); gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 3` (المتوقع فاضي).
- **التنفيذ:**
  ```bash
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --branch m1c2-deploy-packaging --limit 1 --json databaseId --jq '.[0].databaseId // empty')
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  gh api "repos/$REPO/actions/runs/$run_id/artifacts" --jq '.artifacts[] | .name + " " + (.size_in_bytes | tostring)'
  ```
- **التحقق:** الـ run بيخلص بـ exit 0؛ في log خطوة التسطيب سطور `PASS the installed app opens on its login screen` و`PASS preload bridge v1 with the Windows keychain (DPAPI)` و`PASS the window title is ENGAZ 0.1.0` و`PASS no Content Security Policy violation`؛ والـ artifacts `web` و`engaz-desktop` (الأخير حوالي 100MB). سجّل `run_id` في تقرير الـ task (Task 13 بيستخدمه).
- **الرجوع:** `gh run delete "$run_id" --repo "$REPO"` بيمسح الـ run والـ artifacts بتوعه.
- لو `resources\app-update.yml` مش موجود: electron-builder ماعرفش إن فيه تحديث؛ حط `electron-updater` في `dependencies` بتاعة `apps/desktop/package.json` (بدل `devDependencies`، Task 4) وأعد. لو `installed.mjs` وقف عند `electron.launch`: الـ fuse `enableNodeCliInspectArguments` لازم يفضل `true` (قرار C20).

---

### Task 4: التحديث الأوتوماتيك للديسكتوب من السيرفر

**Files:**
- Create: `apps/desktop/src/updates.ts`، `apps/desktop/src/updates.test.ts`
- Modify: `apps/desktop/src/messages.ts`، `apps/desktop/src/messages.test.ts`، `apps/desktop/src/main.ts`، `apps/desktop/package.json`، `packages/i18n/src/messages/ar.ts`، `packages/i18n/src/messages/en.ts`

**Interfaces:**
- Consumes: `desktopText` (M1c-1 Task 12)؛ `app-update.yml` اللي electron-builder بيحطه جنب `app.asar` من `publish` (Task 3)؛ `NsisUpdater` من `electron-updater@6.8.11` (بيتجمّع في `dist/main.cjs` زي باقي الكود).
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
pnpm --filter @engaz/desktop add -D electron-updater@6.8.11
```
(`electron-updater` كود JavaScript بس ومن غير install script، وesbuild بيجمّعه في `dist/main.cjs`، فالتطبيق المتسطب مالوش `node_modules`.)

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
  // M1c-2 Task 4 (desktop updates: Arabic, then English)
  'desktop.updateReady': 'نسخة جديدة من إنجاز ({version}) نزلت. تقفل البرنامج وتفتحه دلوقتي عشان تتسطب؟ لو اخترت بعدين، هتتسطب لما تقفله. بياناتك مش هتتلمس.',
  'desktop.updateRestart': 'اقفل وافتح دلوقتي',
  'desktop.updateLater': 'بعدين',
```
وفي `packages/i18n/src/messages/en.ts` بعد السطر `'desktop.loadFailed': ...` ضيف:
```ts
  // M1c-2 Task 4 (desktop updates: Arabic, then English)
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

```bash
git add apps/desktop packages/i18n pnpm-lock.yaml
git commit -m "feat(desktop): auto-update from the server it talks to; asks once, installs on quit, offline is silent"
git push
```

---

### Task 5: EAS (Android وiOS) وهوية نسخ الناس وفحص الـ APK على الـ emulator

**Files:**
- Create: `apps/app/app.config.ts`، `apps/app/eas.json`، `apps/app/src/release-config.test.ts`
- Create: `e2e/android/release.sh`، `e2e/android/flows/release-home.yaml`
- Modify: `apps/app/app.json`

**Interfaces:**
- Consumes: `apps/app/app.json` (ومنه `android.allowBackup: false` من M1c-1 Task 11)؛ `e2e/android/lib.sh` (`ENGAZ_ANDROID_SERIAL`، `adb_`، `is_engaz_test`، `redact`) من M1c-1 Task 16؛ الـ testIDs `login-identifier` و`login-password` و`pin`.
- Produces:
  - `appConfig({ config }): ExpoConfig` (default export) و`RELEASE_ID = 'com.engaz.erp'` في `apps/app/app.config.ts`: `APP_VARIANT=release` → `com.engaz.erp` على المنصتين (قرار C10)، وأي build تاني بيفضل `com.engaz.erp.dev`؛ والباقي من `app.json` زي ما هو.
  - `apps/app/eas.json`: `requireCommit: true`، و`appVersionSource: remote`، وبروفايل `base` (Node 26.13.1، pnpm 12.23.0، `APP_VARIANT=release`، وعناوين staging العامة)، و`demo-android` (APK internal، قرار C5)، و`testflight` (store)، و`adhoc` (internal iOS، البديل)، و`submit.testflight`.
  - `app.json`: `version` `0.1.0`.
  - `e2e/android/release.sh <apk>` (بـ `E2E_EMAIL` و`E2E_PASSWORD` و`E2E_TITLE_AR`): الـ APK بتاع EAS على `engaz-test`: من غير backup (C14)، ومستخدم بيوصل لرئيسيته على السيرفر اللي الـ APK اتبنى له. Task 14 بيشغّله.
  - app: 113 → 117.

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
# The EAS release build against the server it was built for (M1c-2 Task 14): sign in, set the PIN, reach the home.
# EMAIL, PASSWORD and TITLE_AR come from the caller (maestro -e); release.sh masks the password in the log.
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
- inputText: ${PASSWORD}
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
# The EAS release APK (com.engaz.erp) on the headless engaz-test emulator (M1c-2 Task 14): it installs, it allows no
# backup (decision C14), and a user reaches their home on the server the APK was built for. Never a physical phone and
# never another project's emulator (lib.sh). The password comes from the environment and is masked in the log.
#   E2E_EMAIL=engineer1@engaz.test E2E_PASSWORD=... E2E_TITLE_AR=عهدتي bash e2e/android/release.sh <apk>
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel)
. "$ROOT/e2e/android/lib.sh"
APK=${1:?usage: release.sh <apk>}
: "${E2E_EMAIL:?E2E_EMAIL is required}" "${E2E_PASSWORD:?E2E_PASSWORD is required}" "${E2E_TITLE_AR:?E2E_TITLE_AR is required}"
RELEASE_ID=com.engaz.erp
OUT=${E2E_OUT:-$ROOT/e2e/out}
mkdir -p "$OUT"
is_engaz_test || { echo "FAIL: $ENGAZ_ANDROID_SERIAL is not the engaz-test emulator (run start-emulator.sh)" >&2; exit 1; }

adb_ uninstall "$RELEASE_ID" >/dev/null 2>&1 || true
adb_ install "$APK" >/dev/null
if adb_ shell dumpsys package "$RELEASE_ID" | tr -d '\r' | grep -E '^ +(pkgFlags|flags)=' | grep -q ALLOW_BACKUP; then
  echo 'FAIL release no-backup: the package allows backup'
  exit 1
fi
echo 'PASS release no-backup'

log="$OUT/maestro-release-home.log"
if maestro --device "$ENGAZ_ANDROID_SERIAL" test -e EMAIL="$E2E_EMAIL" -e PASSWORD="$E2E_PASSWORD" -e TITLE_AR="$E2E_TITLE_AR" \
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
bash -n e2e/android/release.sh && python3 -c "import yaml; list(yaml.safe_load_all(open('e2e/android/flows/release-home.yaml'))); print('flow ok')"
```
Expected: app `117 passed` (113 + 4)؛ typecheck والـ lint نضاف؛ `com.engaz.erp com.engaz.erp false 0.1.0`؛ ثم `com.engaz.erp.dev com.engaz.erp.dev`؛ و`flow ok`. فحص الـ APK نفسه بيحتاج build من EAS وسيرفر شغال بـ M1c، فبيتعمل في Task 14 (build الـ release بيمنع http، فمايتجربش قصاد الـ dev stack المحلي).

- [ ] **Step 4: فحص الريبو public وCommit**

```bash
git add apps/app/app.config.ts apps/app/eas.json apps/app/app.json apps/app/src/release-config.test.ts e2e/android/release.sh e2e/android/flows/release-home.yaml
git commit -m "feat(app): release identity com.engaz.erp, EAS profiles for the demo APK, TestFlight and ad hoc, and an emulator check for the APK"
git push
```

---

### Task 6: فحص الأدوار الستة على سيرفر منشور (شركة الفحص)

**Files:**
- Create: `e2e/web/remote-roles.mjs`، `e2e/staging-check-plan.json`
- Modify: `infra/server/smoke.sh`

**Interfaces:**
- Consumes: `ROLES` و`checkRole(page, entry, { desktop }, password)` من `e2e/lib/roles.mjs`، و`check` و`WEB_URL` (M1c-1 Task 15)؛ `demoPlanSchema` وCLI `apply` بتاع `@engaz/admin` (M1c-1 Task 8، بيطبع تقرير JSON فيه `users[].email` و`users[].password`)؛ ناتج `bootstrap-company.mjs` (سطر JSON فيه `email` و`password`).
- Produces:
  - `node e2e/web/remote-roles.mjs <owner.local.json> <users.local.json>` (بـ `E2E_WEB_URL`): كل دور من الستة بيدخل في context جديد (Chromium headless) ويشوف رئيسيته بالعربي (RTL) ثم بالإنجليزي (LTR)، والباسوردات من الملفين بس ومابتتطبعش.
  - `e2e/staging-check-plan.json`: مستخدمين شركة الفحص الخمسة بنفس إيميلات `ROLES` (قرار C19)، ومشروع `CHK1`، وخزنة.
  - `smoke.sh` بيشغّل `remote-roles.mjs` كمان (بمستخدمين الـ seed وباسورد التشغيلة)، فبيتجرب في كل CI قبل ما يتشغّل على السيرفر.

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
# M1c-2: the deployed-server check, here with the seed's users (this run's password, one for all of them).
node -e 'const fs = require("fs"); const p = process.env.DEV_SEED_PASSWORD; fs.writeFileSync(process.argv[1], JSON.stringify({ email: "owner@engaz.test", password: p })); fs.writeFileSync(process.argv[2], JSON.stringify({ users: ["accountant", "treasurer", "storekeeper", "engineer1", "auditor"].map((name) => ({ email: `${name}@engaz.test`, password: p })) }));' \
  "$OUT/e2e/owner.local.json" "$OUT/e2e/users.local.json"
node e2e/web/remote-roles.mjs "$OUT/e2e/owner.local.json" "$OUT/e2e/users.local.json"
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
Expected: كل اللي في M1c-1 Task 15 (converge `36/36 PASS`، وسطور الويب وC1 والخروج والديسكتوب، و`backup done`، و`PASS restore drill repo1`)، ومعاهم 6 سطور `PASS remote <role>: home in Arabic, then English, on localhost:8081`، وفي الآخر `PASS smoke (local)`. مفيش نافذة على الشاشة، ومفيش حاجة شغالة بعدها.

- [ ] **Step 4: فحص الريبو public وCommit**

```bash
git add e2e/web/remote-roles.mjs e2e/staging-check-plan.json infra/server/smoke.sh
git commit -m "test(e2e): the six roles on a deployed server from local credential files; smoke and CI run it too"
git push
```
بعد الـ push، الـ CI (M1c-1 Task 17) بيشغّل `smoke.sh ci` وفيه الفحص الجديد؛ استنى الـ run يخلص أخضر قبل Task 7 (`gh run watch` على آخر run للفرع).

---

### Task 7: [نقط توقف] ملف النشر المحلي، وفحص السيرفر (قراية بس)، ونسخة احتياطية كاملة لـ staging

**Files:** مفيش ملف في الريبو. محلي بس: `.superpowers/deploy.env`.

**Interfaces:**
- Consumes: `run.sh` و`backup.sh` و`hosts.sh` (Task 1)؛ `SERVER.md`؛ تقرير M0 Task 15 (فولدر الباك أب).
- Produces: `.superpowers/deploy.env` (صلاحية 600، متجاهل في git)؛ والباك أبات دي على السيرفر، ومساراتها في تقرير الـ task (هي الرجوع لـ Tasks 8 لـ 10): `*-staging-app.tgz` (كود M0 و`.env` بتاعه)، و`*-nginx-engaz.tgz`، و`*-web-root.tgz`، و`*-staging-m0.sql.gz`، و`hosts-m1c-start.txt`.

- [ ] **Step 1: ملف النشر المحلي (على جهاز المطوّر بس، من غير السيرفر)**

اكتب `.superpowers/deploy.env` بالقيم الحقيقية من `SERVER.md` مكان الأماكن (ده الشكل بس):
```bash
umask 077
cat > .superpowers/deploy.env <<'EOF'
# Local only (git-ignored with .superpowers/). The values come from SERVER.md and never go anywhere else.
ENGAZ_SERVER='<ssh-user>@<server>'
ENGAZ_SSH_KEY='<the SSH key path in SERVER.md>'
ENGAZ_REMOTE_BACKUP_DIR='<backup-dir>'
ENGAZ_REMOTE_CONF_DIR='<domain-conf-dir>'
ENGAZ_REMOTE_WEB_ROOT='<web-root>'
ENGAZ_REMOTE_WEB_OWNER='<panel-user>'
ENGAZ_REMOTE_APP_DIR=/opt/engaz-staging
ENGAZ_PUBLIC_URL=https://fin.ahmedhelal.dev
EOF
git check-ignore -q .superpowers/deploy.env && echo ignored
grep -c '<' .superpowers/deploy.env
git status --short
```
Expected: `ignored`، و`0` (مفيش مكان فاضي)، و`git status` مابيطلّعش الملف. ممنوع أي قيمة منه في الشات أو في أي ملف تاني.

- [ ] **Step 2: [نقطة توقف للمالك] فحص السيرفر (قراية بس)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أوامر على السيرفر بتقرا بس، ومابتغيّرش حاجة.

- **قبل (الباك أب):** مفيش حاجة بتتغيّر.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R='bash infra/server/deploy/run.sh'
  $R 'docker compose version --short'
  $R 'nginx -V 2>&1 | grep -o with-http_realip_module'
  $R 'free -m | sed -n 2p; df -h / | tail -n 1'
  $R 'ss -ltn | grep -E ":(3110|8110|5442|3410) " || true'
  $R "docker ps -a --filter label=com.docker.compose.project=engaz-staging --format '{{.Names}} {{.Status}}'"
  $R 'docker volume ls -q --filter name=engaz-staging_'
  $R 'ls -l /opt/engaz-staging/repo/infra/staging/.env'
  bash infra/server/deploy/hosts.sh snapshot m1c-start
  ```
- **التحقق:** نسخة compose `2.24.0` أو أحدث (الملف بيستخدم `env_file: required`)؛ `with-http_realip_module`؛ عمود `available` في `free` أكبر من 2500 (حدود الـ stack الجديد مجموعها حوالي 3.7GB كحد أقصى، والاستخدام العادي أقل من 1.5GB) والمساحة الفاضية أكبر من 20G؛ البورتات `3110` و`8110` و`5442` بس (بتوع M0) و`3410` فاضي؛ الكونتينرات الأربعة `engaz-staging-api-1` و`engaz-staging-powersync-1` و`engaz-staging-pg-db-1` و`engaz-staging-pg-storage-1` شغالة؛ الـ volumes `engaz-staging_pg_data` و`engaz-staging_pg_storage_data`؛ الـ `.env` موجود؛ و`N other sites recorded (m1c-start)` وN أكبر من 0. لو أي حاجة من دول مختلفة: **وقف واسأل** (مثلاً compose أقدم محتاج تحديث على السيرفر، وده تغيير لوحده بموافقة).
- **الرجوع:** مفيش.

- [ ] **Step 3: [نقطة توقف للمالك] نسخة احتياطية لكل حاجة M1c هيغيّرها**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتعمل ملفات جديدة في `<backup-dir>/engaz/` بس، ومن غير ما حاجة شغالة تتلمس.

- **قبل (الباك أب):** الخطوة دي هي الباك أب.
- **التنفيذ:**
  ```bash
  B='bash infra/server/deploy/backup.sh'
  $B staging-app /opt/engaz-staging
  $B nginx-engaz "$ENGAZ_REMOTE_CONF_DIR" /etc/nginx/conf.d/engaz-upgrade-map.conf
  $B web-root "$ENGAZ_REMOTE_WEB_ROOT"
  DUMP="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-staging-m0.sql.gz"
  $R "set -o pipefail; docker exec engaz-staging-pg-db-1 sh -c 'pg_dumpall -U \"\$POSTGRES_USER\"' | gzip > '$DUMP' && chmod 600 '$DUMP' && gunzip -t '$DUMP' && zcat '$DUMP' | grep -c '^CREATE TABLE'"
  $R "ls -l '$ENGAZ_REMOTE_BACKUP_DIR/engaz' | tail -n 6"
  ```
- **التحقق:** كل `backup.sh` بيطبع مسار ملف؛ الـ dump بيعدّي `gunzip -t` وعدد `CREATE TABLE` أكبر من 0؛ الملفات كلها `-rw-------`. سجّل الـ 4 مسارات في تقرير الـ task.
- **الرجوع:** مفيش حاجة اتغيّرت؛ الباك أبات بتفضل (هي الرجوع لـ Tasks 8 و9 و10).

---

### Task 8: [نقط توقف] نشر stack M1c على staging (ومعاه M1a وM1b): أسرار جديدة، وأدوار بأقل صلاحية، وباك أب وتجربة استرجاع

**Files:** مفيش ملف جديد. لو احتجت تعدّل حاجة في الريبو وقت النشر: commit وpush، وبعدين `push-code.sh` تاني (السيرفر بيشغّل commit بس).

**Interfaces:**
- Consumes: `push-code.sh` و`volumes-remote.sh` و`infra/server/stack.sh` (Task 1)؛ `make-env.sh upgrade` و`docker-compose.yaml` و`restore-drill.sh` و`server-roles.sql` (M1c-1)؛ باك أبات Task 7.
- Produces: على السيرفر: `/opt/engaz-staging/repo` على commit الفرع، و`/opt/engaz-staging/server.env` و`server.env.pgbackrest` (600)، و`<backup-dir>/engaz/pgbackrest` (repo1، `999:999`، 700)، والصور `engaz-api:<REL>` و`engaz-postgres:18`، والـ stack `engaz-staging` الجديد على نفس الـ volumes، والمفتاح الرئيسي جديد من غير مفتاح قديم (قرار C17)، وأول backup، و`PASS restore drill repo1`. ونسخة باردة من الـ volumes قبل الـ migrations (`*-volumes-m0/`).

قبل كل خطوة في الـ task ده:
```bash
set -a; . .superpowers/deploy.env; set +a
R='bash infra/server/deploy/run.sh'
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] رفع الكود**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتغيّر الكود في `/opt/engaz-staging/repo` على السيرفر؛ الكونتينرات اللي شغالة (M0) مابتتلمسش.

- **قبل (الباك أب):** `*-staging-app.tgz` من Task 7. وكمان: `git status --porcelain` فاضي و`git rev-parse HEAD` = `git rev-parse origin/m1c2-deploy-packaging`.
- **التنفيذ:** `bash infra/server/deploy/push-code.sh`
- **التحقق:** `pushed <sha> to /opt/engaz-staging/repo/`؛ و`$R 'ls /opt/engaz-staging/repo/infra/server/docker-compose.yaml; ls -A /opt/engaz-staging/repo/infra/staging'` بيطبع ملف الـ compose الجديد و`.env` بس في `infra/staging` (الـ `.env` القديم اتحمى)؛ و`curl -fsS https://fin.ahmedhelal.dev/api/health` لسه `{"ok":true}` (M0 شغال).
- **الرجوع:** `$R "tar xzf '<staging-app.tgz من Task 7>' -C /"` بيرجّع ملفات M0 (الملفات الجديدة بتفضل من غير ما حاجة تستخدمها).

- [ ] **Step 2: [نقطة توقف للمالك] الأسرار الجديدة (تغيير المفتاح الرئيسي، قرار C17)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بيتعمل ملف أسرار جديد على السيرفر: المفتاح الرئيسي (`SYNC_FILE_KEY_HEX`) وسر الـ JWT وباسوردات الأدوار الجديدة جداد، وباسوردات صاحب الداتابيز وتخزين PowerSync زي ما هي. كل التوكنات القديمة هتقع لما الـ stack الجديد يقوم (Step 4)، وأجهزة M0 أصلاً بتتمسح بـ `0004`.

- **قبل (الباك أب):** `*-staging-app.tgz` من Task 7 (فيه الـ `.env` القديم). الملف القديم نفسه مابيتغيّرش.
- **التنفيذ:**
  ```bash
  REL=$(git rev-parse --short=12 HEAD)
  $R "cd /opt/engaz-staging && chmod 600 repo/infra/staging/.env && bash repo/infra/server/make-env.sh upgrade repo/infra/staging/.env /opt/engaz-staging/server.env --backup-dir '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest' && echo 'ENGAZ_RELEASE=$REL' >> /opt/engaz-staging/server.env && install -d -o 999 -g 999 -m 0700 '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest'"
  ```
- **التحقق:**
  ```bash
  $R "stat -c '%a %u:%g %n' /opt/engaz-staging/server.env /opt/engaz-staging/server.env.pgbackrest '$ENGAZ_REMOTE_BACKUP_DIR/engaz/pgbackrest'"
  $R "grep -c generate-me /opt/engaz-staging/server.env; grep -c '^[A-Z0-9_]*=' /opt/engaz-staging/server.env; grep -cx 'SYNC_FILE_KEY_PREVIOUS_HEX=' /opt/engaz-staging/server.env"
  $R "a=\$(grep '^SYNC_FILE_KEY_HEX=' /opt/engaz-staging/repo/infra/staging/.env); b=\$(grep '^SYNC_FILE_KEY_HEX=' /opt/engaz-staging/server.env); [ \${#b} -eq 82 ] && [ \"\$a\" != \"\$b\" ] && echo 'master key rotated'"
  ```
  المتوقع: سطر `make-env.sh` بأسامي المفاتيح بس (من غير قيم)؛ `600` للملفين و`700 999:999` لفولدر repo1؛ `0` ثم `21` ثم `1` (مفيش مفتاح قديم)؛ و`master key rotated`.
- **الرجوع:** `$R 'rm -f /opt/engaz-staging/server.env /opt/engaz-staging/server.env.pgbackrest'` (لسه محدش بيستخدمهم).

- [ ] **Step 3: [نقطة توقف للمالك] بناء الصور على السيرفر (من غير توقف)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بناء `engaz-api:<REL>` و`engaz-postgres:18` على السيرفر (حوالي 10 دقايق CPU على سيرفر مشترك، زي M0).

- **قبل (الباك أب):** `$R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}}' | grep -E '^engaz' || true"` (سجّله).
- **التنفيذ:** `$R "$S build"`
- **التحقق:** `$R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.Size}}' | grep -E '^engaz-(api|postgres)'"` بيطلّع `engaz-api:<REL>` أصغر من 300MB و`engaz-postgres:18`؛ و`bash infra/server/deploy/hosts.sh compare m1c-start` بيطلّع `N/N other sites unchanged (m1c-start)`.
- **الرجوع:** `$R "docker image rm engaz-api:$REL engaz-postgres:18"`.

- [ ] **Step 4: [نقطة توقف للمالك] التبديل: M0 يقف، نسخة باردة، الـ migrations، الأدوار، الـ stack الجديد، أول باك أب، تجربة استرجاع**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** staging بيقف حوالي 10 دقايق. الـ migrations `0001` لـ `0011` بتشتغل على داتابيز M0، و`0004` بيمسح بيانات التجربة بتاعة M0 (قرار M1a A14). الويب القديم بيفضل مش شغال لحد Task 10.

- **قبل (الباك أب):** نسخة باردة من الـ volumes بعد ما M0 يقف:
  ```bash
  VOL="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-volumes-m0"
  $R 'docker stop engaz-staging-api-1 engaz-staging-powersync-1 engaz-staging-pg-db-1 engaz-staging-pg-storage-1'
  $R "bash -s -- save engaz-staging '$VOL'" < infra/server/deploy/volumes-remote.sh
  $R "ls -l '$VOL' && tar tzf '$VOL/pg_data.tgz' | grep -c PG_VERSION"
  ```
  المتوقع: `save engaz-staging_pg_data` و`save engaz-staging_pg_storage_data`، وملفين مش فاضيين، وعدد `PG_VERSION` أكبر من 0. سجّل `$VOL` في التقرير.
- **التنفيذ:**
  ```bash
  $R "$S up -d --wait pg-db pg-storage"
  $R "$S run --rm -T migrate"
  $R "$S roles"
  $R "$S up -d --wait --remove-orphans powersync api backup"
  $R "$S exec -T backup engaz-backup-loop --now"
  $R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 1"
  ```
- **التحقق:**
  ```bash
  curl -fsS https://fin.ahmedhelal.dev/api/health; echo
  curl -fsS https://fin.ahmedhelal.dev/api/ready; echo
  curl -fsS -o /dev/null -w '%{http_code}\n' https://fin.ahmedhelal.dev/powersync/probes/liveness
  $R "$S ps --format '{{.Service}} {{.Status}}'"
  $R "$S psql \"select rolname, rolcanlogin, rolbypassrls, rolreplication from pg_roles where rolname like 'engaz%' order by 1\""
  $R "$S psql \"select count(*) from pg_tables where schemaname = 'public' and tableowner in ('engaz_api', 'engaz_powersync', 'engaz_app')\""
  $R "$S psql \"select usename, count(*) from pg_stat_activity where usename in ('engaz_api', 'engaz_powersync') group by 1 order by 1\""
  $R "$S psql 'select count(*) from drizzle.__drizzle_migrations'"
  bash infra/server/deploy/hosts.sh compare m1c-start
  ```
  المتوقع: `migrate` بيخلص بـ exit 0، و`roles applied: engaz_api, engaz_powersync`، و`backup done` (أول مرة full)، و`PASS restore drill repo1`؛ ثم `{"ok":true}` مرتين و`200`؛ والخدمات `api` و`pg-db` و`pg-storage` و`powersync` `Up ... (healthy)` و`backup` `Up`؛ والأدوار `engaz_api|t|f|f` و`engaz_app|f|f|f` و`engaz_powersync|t|t|t`؛ و`0` جداول ملك الأدوار دي؛ واتصالات من `engaz_api` و`engaz_powersync` الاتنين (يعني الخدمات شغالة بالأدوار الجديدة مش بصاحب الداتابيز)؛ و`12` migration؛ و`N/N other sites unchanged (m1c-start)`.
- **الرجوع (لو أي حاجة فوق فشلت):**
  ```bash
  $R "$S down"
  $R "bash -s -- restore engaz-staging '$VOL'" < infra/server/deploy/volumes-remote.sh
  $R "tar xzf '<staging-app.tgz من Task 7>' -C / && cd /opt/engaz-staging/repo && docker compose -p engaz-staging -f infra/staging/docker-compose.yaml --env-file infra/staging/.env up -d --wait"
  curl -fsS https://fin.ahmedhelal.dev/api/health; echo
  bash infra/server/deploy/hosts.sh compare m1c-start
  ```
  (`down` من غير `-v` بيسيب الـ volumes؛ صور M0 لسه على السيرفر، فـ `up` مابيبنيش حاجة.) وبعدين وقف واسأل.

---

### Task 9: [نقطة توقف] nginx: الـ IP الحقيقي للزائر والهيدرز

**Files:** مفيش ملف جديد (الملفات من Task 2؛ نطاقات Cloudflare بتتجاب دلوقتي في `$TMP` بس).

**Interfaces:**
- Consumes: `realip-cli.ts` و`engaz-locations.conf` (Task 2)، و`nginx-apply.sh` (Task 1)، و`TRUST_PROXY: uniquelocal` (M1c-1).
- Produces: `nginx.ssl.conf_engaz` و`nginx.conf_engaz` في `<domain-conf-dir>` بالـ IP الحقيقي (للموقع ده بس) والهيدرز؛ الـ API بيشوف عنوان الزائر، فحد الدخول لكل IP (M1a A2) بقى بيعدّ الزوار مش أطراف Cloudflare.

- [ ] **Step 1: [نقطة توقف للمالك] تركيب إعداد nginx الجديد**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** تغيير في nginx على السيرفر المشترك، في ملفات الدومين ده بس. `nginx-apply.sh` بياخد الباك أب، وبيعمل `nginx -t` قبل الـ reload، وبيرجّع الباك أب لوحده لو حاجة فشلت (قواعد `SERVER.md`).

- **قبل (الباك أب):** `nginx-apply.sh` بياخده بنفسه (المسار في آخر سطر)، ومعاه snapshot للمواقع التانية. وكمان `*-nginx-engaz.tgz` من Task 7.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  TMP=$(mktemp -d)
  pnpm --filter @engaz/ops exec tsx src/realip-cli.ts "$TMP/engaz-realip.conf"
  cat "$TMP/engaz-realip.conf" infra/server/nginx/engaz-locations.conf > "$TMP/engaz-site.conf"
  bash infra/server/deploy/nginx-apply.sh "$TMP/engaz-site.conf"
  ```
- **التحقق:**
  ```bash
  R='bash infra/server/deploy/run.sh'
  S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
  MY_IP=$(curl -fsS https://fin.ahmedhelal.dev/cdn-cgi/trace | sed -n 's/^ip=//p')
  MARK="realip-$(date +%s)"
  curl -fsS -o /dev/null "https://fin.ahmedhelal.dev/api/health?$MARK"
  $R "$S logs --since 2m api" | grep "$MARK" | grep -c "\"remoteAddress\":\"$MY_IP\""
  curl -sI https://fin.ahmedhelal.dev/api/health | grep -i '^x-robots-tag'
  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' http://fin.ahmedhelal.dev/
  ```
  المتوقع: `PASS nginx applied (backup: ...)` وقبله `N/N other sites unchanged (before-nginx)`؛ العدد `1` أو أكتر (الـ API شاف عنوانك أنت، مش عنوان طرف Cloudflare)؛ `x-robots-tag: noindex, nofollow`؛ و`301` (أو `308`) لـ `https://fin.ahmedhelal.dev/`. لو الأخير رجّع `200`: "Always Use HTTPS" مقفول في Cloudflare للدومين ده؛ التطبيقات كلها بتستخدم https فده مش شرط لـ M1c، لكن قوله لأحمد يفتحه من لوحة Cloudflare بنفسه (تغيير في Cloudflare = موافقة لوحده).
- **الرجوع:** `bash infra/server/deploy/nginx-apply.sh --restore '<مسار الباك أب من آخر سطر>'` ثم `bash infra/server/deploy/hosts.sh compare before-nginx`.

`rm -rf "$TMP"` بعد ما تخلص (القايمة مش سر، بس مالهاش مكان في الريبو).

---

### Task 10: [نقط توقف] نشر الويب، وشركة الفحص، والأدوار الستة على staging

**Files:** مفيش ملف في الريبو. محلي بس: `e2e/out/staging-owner.local.json` و`e2e/out/staging-users.local.json` (600، متجاهلين في git).

**Interfaces:**
- Consumes: `publish.sh` (Task 1)، و`web.htaccess` (Task 2)، و`remote-roles.mjs` و`staging-check-plan.json` (Task 6)، و`bootstrap-company.mjs` وCLI `@engaz/admin` (M1c-1 Task 8).
- Produces: ويب M1a+M1b على `https://fin.ahmedhelal.dev/`؛ "شركة الفحص" على staging بالمستخدمين الستة (`@engaz.test`، قرار C19)، وباسورداتهم في الملفين المحليين بس؛ والأدوار الستة شغالة على السيرفر.

- [ ] **Step 1: [نقطة توقف للمالك] نشر الويب**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملفات الويب في `<web-root>` بتتبدّل (`desktop/` و`android/` و`.well-known/` مابيتلمسوش).

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه (المسار في آخر سطر)، وكمان `*-web-root.tgz` من Task 7.
- **التنفيذ:**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  (cd apps/app && EXPO_PUBLIC_API_URL="$ENGAZ_PUBLIC_URL" EXPO_PUBLIC_POWERSYNC_URL="$ENGAZ_PUBLIC_URL/powersync" pnpm export:web)
  bash infra/server/deploy/publish.sh web apps/app/dist
  ```
- **التحقق:**
  ```bash
  curl -fsS "$ENGAZ_PUBLIC_URL/" | grep -c '<div id="root"'
  curl -sI "$ENGAZ_PUBLIC_URL/" | grep -iE '^(cache-control|x-robots-tag|x-content-type-options):'
  curl -s -o /dev/null -w '%{http_code}\n' "$ENGAZ_PUBLIC_URL/vouchers"
  bash infra/server/deploy/hosts.sh compare m1c-start
  ```
  المتوقع: `published web (backup: ...)`؛ `1`؛ `cache-control: no-cache` و`x-robots-tag: noindex, nofollow` و`x-content-type-options: nosniff`؛ `200` للمسار الداخلي (الـ fallback)؛ والمواقع التانية زي ما هي.
- **الرجوع:** `bash infra/server/deploy/publish.sh restore '<مسار الباك أب من آخر سطر>'`.

- [ ] **Step 2: [نقطة توقف للمالك] شركة الفحص (قرار C19)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بتتعمل شركة جديدة على staging ("شركة الفحص") بصاحبها و5 مستخدمين ومشروع وخزنة، عن طريق أداة أول شركة والـ admin API. الباسوردات بتتكتب في ملفين محليين بس.

- **قبل (الباك أب):** `$R "$S psql 'select count(*) from companies'"` (سجّل العدد). الباك أب اليومي بتاع pgBackRest شغال من Task 8.
- **التنفيذ:**
  ```bash
  R='bash infra/server/deploy/run.sh'
  S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
  mkdir -p e2e/out && chmod 700 e2e/out
  (umask 077; $R "$S run --rm -T -e ENGAZ_COMPANY_NAME='شركة الفحص' -e ENGAZ_OWNER_EMAIL=owner@engaz.test -e ENGAZ_OWNER_NAME='صاحب شركة الفحص' api node dist/bootstrap-company.mjs" > e2e/out/staging-owner.local.json)
  (umask 077; ENGAZ_API_URL="$ENGAZ_PUBLIC_URL" ENGAZ_ADMIN_EMAIL=owner@engaz.test ENGAZ_ADMIN_PASSWORD="$(node -p "require('./e2e/out/staging-owner.local.json').password")" \
    pnpm --filter @engaz/admin exec tsx src/cli.ts apply "$PWD/e2e/staging-check-plan.json" > e2e/out/staging-users.local.json)
  node -e "const o = require('./e2e/out/staging-owner.local.json'); const u = require('./e2e/out/staging-users.local.json').users; console.log(o.email, u.length, u.map((x) => x.role).join(' '))"
  ```
- **التحقق:** آخر سطر `owner@engaz.test 5 accountant treasurer storekeeper engineer auditor`؛ `stat -f '%Lp' e2e/out/staging-*.local.json` بيطبع `600` مرتين (على ماك)؛ ومفيش باسورد ظهر في التيرمينال (الرسالتين على stderr كلام بس)؛ و`$R "$S psql \"select count(*) from companies\""` زاد واحد.
- **الرجوع:** مفيش API لمسح شركة؛ شركة الفحص بتفضل على staging (بيانات فحص، معزولة بالـ RLS عن شركة الديمو). لو الأمر وقف في النص (مثلاً إيميل موجود): سجّل الخطأ ووقف واسأل، وامسح الملفين المحليين.

- [ ] **Step 3: [نقطة توقف للمالك] الأدوار الستة على staging (headless)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** 6 تسجيلات دخول من Chromium headless على staging (أجهزة ويب جديدة لمستخدمين شركة الفحص، وحدود اعتماد صاحبها من شاشة A10).

- **قبل (الباك أب):** مفيش (استخدام عادي للتطبيق).
- **التنفيذ:** `E2E_WEB_URL="$ENGAZ_PUBLIC_URL" node e2e/web/remote-roles.mjs e2e/out/staging-owner.local.json e2e/out/staging-users.local.json`
- **التحقق:** 6 سطور `PASS remote <role>: home in Arabic, then English, on fin.ahmedhelal.dev` (owner، accountant، treasurer، storekeeper، engineer، auditor). ده شرط M1c: الـ staging عليه M1a وM1b وشغال.
- **الرجوع:** مفيش؛ أجهزة الفحص بتتلغي من شاشة الأجهزة بتاعة صاحب شركة الفحص لو احتجنا.

---

### Task 11: [نقط توقف] Uptime Kuma والتنبيهات ونبضة الباك أب وتجربة الاسترجاع الشهرية

**Files:** مفيش ملف جديد. محلي بس: `.superpowers/kuma.env` (أحمد بيكتبه).

**Interfaces:**
- Consumes: خدمة `uptime-kuma` (profile `monitoring`) و`ENGAZ_BACKUP_PUSH_URL` في `backup-loop.sh` (M1c-1 Task 14)؛ `tunnel.sh` و`infra/server/cron/engaz-restore-drill` (Task 1).
- Produces: Uptime Kuma على `127.0.0.1:3410` بس (قرار C18) وتنبيهات Telegram (C11)؛ 5 monitors (API ready، PowerSync، الويب، الباك أب، تجربة الاسترجاع)؛ الباك أب اليومي بيبعت نبضة؛ `/etc/cron.d/engaz-restore-drill` بيعمل تجربة استرجاع أول كل شهر (المخطط 11) وبيبعت نبضة.

قبل كل خطوة:
```bash
set -a; . .superpowers/deploy.env; set +a
R='bash infra/server/deploy/run.sh'
S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
```

- [ ] **Step 1: [نقطة توقف للمالك] تشغيل Uptime Kuma**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** كونتينر جديد على السيرفر (256MB حد أقصى) على `127.0.0.1:3410`.

- **قبل (الباك أب):** `$R "$S ps --format '{{.Service}}'"` (سجّله)، والبورت `3410` كان فاضي في Task 7.
- **التنفيذ:** `$R "$S --profile monitoring up -d --wait uptime-kuma"`
- **التحقق:** `$R "$S --profile monitoring ps --format '{{.Service}} {{.Status}}' uptime-kuma"` بيطلّع `uptime-kuma Up`؛ `$R 'ss -ltn | grep ":3410 "'` بيطلّع `127.0.0.1:3410` بس؛ و`bash infra/server/deploy/hosts.sh compare m1c-start`.
- **الرجوع:** `$R "$S --profile monitoring rm -sf uptime-kuma"` (والـ volume `engaz-staging_kuma_data` يتمسح بـ `docker volume rm` لو اتلغى خالص).

- [ ] **Step 2: [نقطة توقف للمالك] أحمد بيجهّز Kuma بنفسه (المتصفح بتاعه)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الـ agent بيفتح tunnel بس؛ أحمد هو اللي بيفتح الصفحة وبيعمل الحساب والـ monitors والـ Telegram bot. مفيش باسورد ولا توكن بيعدّي في الشات.

- **قبل (الباك أب):** مفيش.
- **التنفيذ:** `PID=$(bash infra/server/deploy/tunnel.sh open 13410 3410); echo "tunnel pid $PID"`، وبعدين أحمد في متصفحه على `http://127.0.0.1:13410`:
  1. يعمل حساب الأدمن بباسورد بتاعه (بيحتفظ بيه هو).
  2. Settings ← Notifications ← Setup Notification ← Telegram: bot من `@BotFather` على حسابه، والـ Chat ID بتاعه؛ يعلّم "Default enabled" و"Apply on all existing monitors"؛ Test.
  3. الـ monitors:

     | الاسم | النوع | الإعداد | كل |
     |---|---|---|---|
     | API ready | HTTP(s) - Keyword | `https://fin.ahmedhelal.dev/api/ready`، الكلمة `"ok":true` | 60 ثانية، retries 2 |
     | PowerSync | HTTP(s) | `https://fin.ahmedhelal.dev/powersync/probes/liveness` | 60 ثانية، retries 2 |
     | Web | HTTP(s) - Keyword | `https://fin.ahmedhelal.dev/`، الكلمة `<div id="root"` | 300 ثانية |
     | Backup | Push | Heartbeat Interval `93600` (26 ساعة) | — |
     | Restore drill | Push | Heartbeat Interval `2764800` (32 يوم) | — |

  4. يكتب في `.superpowers/kuma.env` (محلي، 600) سطرين: `KUMA_BACKUP_TOKEN=<الجزء اللي بعد /api/push/ في Push URL بتاع Backup>` و`KUMA_DRILL_TOKEN=<نفس الحاجة لـ Restore drill>`.
- **التحقق:** رسالة الـ Test وصلت Telegram؛ أول 3 monitors خضرا؛ `git check-ignore -q .superpowers/kuma.env && echo ignored`.
- **الرجوع:** أحمد بيمسح الـ monitors أو الـ notification من الصفحة؛ `bash infra/server/deploy/tunnel.sh close "$PID"` في كل الأحوال في الآخر.

- [ ] **Step 3: [نقطة توقف للمالك] نبضة الباك أب اليومي**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** سطر واحد في `/opt/engaz-staging/server.env` بيتغيّر (`ENGAZ_BACKUP_PUSH_URL`)، وكونتينر `backup` بيتعمل من جديد.

- **قبل (الباك أب):** `bash infra/server/deploy/backup.sh server-env /opt/engaz-staging/server.env` (سجّل المسار).
- **التنفيذ:**
  ```bash
  . .superpowers/kuma.env
  printf 'http://uptime-kuma:3001/api/push/%s\n' "$KUMA_BACKUP_TOKEN" | $R 'IFS= read -r url && sed -i "s#^ENGAZ_BACKUP_PUSH_URL=.*#ENGAZ_BACKUP_PUSH_URL=$url#" /opt/engaz-staging/server.env'
  $R "$S up -d --wait backup"
  $R "$S exec -T backup engaz-backup-loop --now"
  ```
  (التوكن بيعدّي على stdin بتاع SSH، مش على سطر الأمر.)
- **التحقق:** `$R "grep -c '^ENGAZ_BACKUP_PUSH_URL=http://uptime-kuma:3001/api/push/' /opt/engaz-staging/server.env"` بيطلّع `1`؛ الباك أب بيطبع `backup done` ومن غير `the monitor did not take the heartbeat`؛ و"Backup" بقى أخضر عند أحمد.
- **الرجوع:** `$R "tar xzf '<server-env backup>' -C /"` ثم `$R "$S up -d --wait backup"`.

- [ ] **Step 4: [نقطة توقف للمالك] تجربة الاسترجاع كل شهر (cron)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملف جديد `/etc/cron.d/engaz-restore-drill` (ملف لوحده؛ الـ crontab بتاع المستخدم والمواقع التانية مابيتلمسوش).

- **قبل (الباك أب):** `$R 'ls -l /etc/cron.d/engaz-restore-drill 2>/dev/null || echo absent'` (المتوقع `absent`) و`bash infra/server/deploy/backup.sh cron-d /etc/cron.d`.
- **التنفيذ:**
  ```bash
  . .superpowers/kuma.env
  PUSH="http://127.0.0.1:3410/api/push/$KUMA_DRILL_TOKEN?status=up&msg=drill-ok"
  sed "s#@PUSH_URL@#${PUSH//&/\\&}#" infra/server/cron/engaz-restore-drill | $R 'sed "s#@USER@#$(id -un)#" > /etc/cron.d/engaz-restore-drill && chmod 644 /etc/cron.d/engaz-restore-drill'
  $R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 1"
  printf '%s\n' "$PUSH" | $R 'IFS= read -r url && curl -fsS -m 10 "$url" >/dev/null && echo "drill heartbeat sent"'
  ```
- **التحقق:** `$R "grep -c '@USER@\|@PUSH_URL@' /etc/cron.d/engaz-restore-drill; grep -c 'restore-drill.sh engaz-staging 1' /etc/cron.d/engaz-restore-drill; stat -c '%a' /etc/cron.d/engaz-restore-drill"` بيطلّع `0` ثم `1` ثم `644`؛ `PASS restore drill repo1` و`drill heartbeat sent`؛ و"Restore drill" أخضر عند أحمد. أول تشغيل أوتوماتيك: يوم 1 في الشهر الجاي الساعة 03:05 بتوقيت السيرفر.
- **الرجوع:** `$R 'rm -f /etc/cron.d/engaz-restore-drill'`.

---

### Task 12: [نقط توقف] نسخة الباك أب التانية برا السيرفر (repo2 على Cloudflare R2، قرار C8)

**Files:** مفيش ملف جديد. محلي بس: `.superpowers/r2.env` (أحمد بيكتبه).

**Interfaces:**
- Consumes: `PGBACKREST_REPO2_*` من الـ env file (`pgbackrest.conf` و`backup-loop.sh` و`restore-drill.sh repo 2` من M1c-1 Task 14).
- Produces: كل باك أب وكل WAL على repo1 وrepo2 (متشفّرين بمفتاحين مختلفين)؛ repo2 بيحتفظ بكل full أسبوعي سنة (`time` 365) وبالـ WAL لآخر 2 full؛ و`PASS restore drill repo2`.

**لو أحمد أجّل الـ bucket:** الـ task ده كله بيتأجل، وrepo1 بيكفي لشرط M1c (قرار C8)، وده بيتكتب في تقرير التسليم.

- [ ] **Step 1: [نقطة توقف للمالك] أحمد بيعمل الـ bucket والتوكن في Cloudflare**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** خطوة في حساب Cloudflare بتاع أحمد، وهو اللي بيعملها.

- **قبل (الباك أب):** مفيش.
- **التنفيذ (أحمد):** R2 ← Create bucket باسم `engaz-staging-backup` (private)؛ R2 ← Manage API tokens ← Create token بصلاحية "Object Read & Write" على الـ bucket ده بس؛ وبيكتب `.superpowers/r2.env` (محلي، 600):
  ```
  R2_ENDPOINT=<account-id>.r2.cloudflarestorage.com
  R2_BUCKET=engaz-staging-backup
  R2_KEY=<Access Key ID>
  R2_SECRET=<Secret Access Key>
  ```
- **التحقق:** `git check-ignore -q .superpowers/r2.env && echo ignored`؛ و`grep -c '^R2_' .superpowers/r2.env` بيطلّع `4`.
- **الرجوع:** أحمد بيمسح التوكن والـ bucket من لوحة Cloudflare.

- [ ] **Step 2: [نقطة توقف للمالك] repo2 على السيرفر، وباك أب، وتجربة استرجاع منه**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** سطور جديدة في `/opt/engaz-staging/server.env.pgbackrest`، وPostgres بيقوم من جديد (ثواني) عشان الـ WAL يتبعت لـ repo2 كمان.

- **قبل (الباك أب):** `bash infra/server/deploy/backup.sh pgbackrest-env /opt/engaz-staging/server.env.pgbackrest` (سجّل المسار).
- **التنفيذ:**
  ```bash
  . .superpowers/r2.env
  {
    printf 'PGBACKREST_REPO2_TYPE=s3\nPGBACKREST_REPO2_PATH=/engaz-staging\nPGBACKREST_REPO2_S3_REGION=auto\nPGBACKREST_REPO2_S3_URI_STYLE=path\n'
    printf 'PGBACKREST_REPO2_S3_ENDPOINT=%s\nPGBACKREST_REPO2_S3_BUCKET=%s\nPGBACKREST_REPO2_S3_KEY=%s\nPGBACKREST_REPO2_S3_KEY_SECRET=%s\n' "$R2_ENDPOINT" "$R2_BUCKET" "$R2_KEY" "$R2_SECRET"
    printf 'PGBACKREST_REPO2_CIPHER_TYPE=aes-256-cbc\nPGBACKREST_REPO2_BUNDLE=y\n'
    printf 'PGBACKREST_REPO2_RETENTION_FULL_TYPE=time\nPGBACKREST_REPO2_RETENTION_FULL=365\nPGBACKREST_REPO2_RETENTION_ARCHIVE_TYPE=full\nPGBACKREST_REPO2_RETENTION_ARCHIVE=2\n'
  } | $R 'cat >> /opt/engaz-staging/server.env.pgbackrest && printf "PGBACKREST_REPO2_CIPHER_PASS=%s\n" "$(openssl rand -hex 32)" >> /opt/engaz-staging/server.env.pgbackrest'
  $R "$S up -d --wait --force-recreate pg-db backup"
  $R "$S exec -T backup engaz-backup-loop --now"
  $R "cd /opt/engaz-staging/repo && bash infra/server/postgres/restore-drill.sh engaz-staging 2"
  ```
  (أسرار R2 بتعدّي على stdin بتاع SSH بس؛ وكلمة سر تشفير repo2 بتتولد على السيرفر ومابتخرجش منه.)
- **التحقق:** سطور `backup repo1 type=...` و`backup repo2 type=full` و`backup done`؛ `PASS restore drill repo2`؛ `$R "$S exec -T backup pgbackrest --stanza=engaz info"` بيطلّع `status: ok` وrepo1 وrepo2 الاتنين فيهم backups؛ `curl -fsS https://fin.ahmedhelal.dev/api/ready` و`curl -fsS -o /dev/null -w '%{http_code}\n' https://fin.ahmedhelal.dev/powersync/probes/liveness` (`{"ok":true}` و`200`؛ لو لأ: `$R "$S restart api powersync"`)؛ و`bash infra/server/deploy/hosts.sh compare m1c-start`. أحمد بيشوف ملفات متشفّرة في الـ bucket.
- **الرجوع:** `$R "tar xzf '<pgbackrest-env backup>' -C /"` ثم `$R "$S up -d --wait --force-recreate pg-db backup"`.

---

### Task 13: [نقط توقف] ملف تسطيب الديسكتوب: البناء والنشر وتجربة التحديث

**Files:**
- Modify (Step 4 بس): `apps/desktop/package.json` (`0.1.0` → `0.1.1`)

**Interfaces:**
- Consumes: `desktop-installer.yml` (Task 3)، والتحديث (Task 4)، و`publish.sh desktop` و`web-files.htaccess` (Tasks 1 و2).
- Produces: `https://fin.ahmedhelal.dev/desktop/ENGAZ-Setup-<version>.exe` و`latest.yml` (الـ feed، قرار C2)؛ نسخة 0.1.0 متسطبة على جهاز ويندوز، واتحدّثت لوحدها لـ 0.1.1.

- [ ] **Step 1: [نقطة توقف للمالك] بناء 0.1.0 من آخر commit (فيه التحديث)**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** تشغيل الـ workflow (artifact لمدة 3 أيام، زي Task 3). تشغيلة Task 3 اتعملت قبل التحديث (Task 4)، فمابتتنشرش.

- **قبل (الباك أب):** مفيش.
- **التنفيذ:**
  ```bash
  V=0.1.0
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  before=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 1 --json databaseId --jq '.[0].databaseId // 0')
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 1 --json databaseId --jq ".[0].databaseId | select(. != $before)")
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  D=$(mktemp -d)/desktop
  gh run download "$run_id" --repo "$REPO" -n engaz-desktop -D "$D"
  ls -l "$D"
  expected=$(sed -n 's/^sha512: //p' "$D/latest.yml")
  actual=$(openssl dgst -sha512 -binary "$D/ENGAZ-Setup-$V.exe" | base64 | tr -d '\n')
  [ "$expected" = "$actual" ] && echo 'feed hash matches'
  ```
- **التحقق:** الـ 4 سطور `PASS` في log الـ run (زي Task 3)؛ `ENGAZ-Setup-0.1.0.exe` و`.blockmap` و`latest.yml` (أوله `version: 0.1.0`)؛ و`feed hash matches`.
- **الرجوع:** `gh run delete "$run_id" --repo "$REPO"`.

- [ ] **Step 2: [نقطة توقف للمالك] نشر 0.1.0 على السيرفر**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** فولدر جديد `desktop/` في `<web-root>` فيه ملف التسطيب والـ feed. من اللحظة دي أي ديسكتوب متسطب بيشوف النسخة دي.

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه (الفولدر مش موجود، فالـ tar فاضي).
- **التنفيذ:** `set -a; . .superpowers/deploy.env; set +a; bash infra/server/deploy/publish.sh desktop "$D"`
- **التحقق:**
  ```bash
  curl -fsS "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | head -n 1
  curl -sI "$ENGAZ_PUBLIC_URL/desktop/ENGAZ-Setup-0.1.0.exe" | grep -iE '^(HTTP|content-length)'
  curl -sI "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | grep -i '^cache-control'
  curl -s -o /dev/null -w '%{http_code}\n' "$ENGAZ_PUBLIC_URL/desktop/missing.exe"
  ```
  المتوقع: `version: 0.1.0`؛ `200` وحجم الملف؛ `cache-control: no-cache`؛ و`404` (مش `index.html`).
- **الرجوع:** `bash infra/server/deploy/run.sh "rm -rf '$ENGAZ_REMOTE_WEB_ROOT/desktop'"` (الفولدر ماكانش موجود قبل الخطوة دي).

- [ ] **Step 3: [نقطة توقف للمالك] أحمد بيسطّب 0.1.0 على جهاز ويندوز (يدوي)**

> **قف هنا واسأل أحمد.** على جهاز ويندوز 10 أو 11 يختاره أحمد (مش جهاز الـ agent).

- **التنفيذ (أحمد):** ينزّل `https://fin.ahmedhelal.dev/desktop/ENGAZ-Setup-0.1.0.exe` ← SmartScreen "Windows protected your PC" ← "More info" ← "Run anyway" (قرار C4) ← بيتسطب من غير صلاحية Admin وبيفتح.
- **التحقق:** عنوان النافذة `ENGAZ 0.1.0`؛ شاشة الدخول بالعربي؛ الدخول بمستخدم من شركة الفحص (أحمد بيقرا الباسورد بنفسه من `e2e/out/staging-users.local.json`) بيوصل لرئيسيته، ولمبة المزامنة "متصل".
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

- **قبل (الباك أب):** `publish.sh` بياخد باك أب لفولدر `desktop/` (فيه 0.1.0 و`latest.yml` بتاعها).
- **التنفيذ:**
  ```bash
  V=0.1.1
  REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
  before=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 1 --json databaseId --jq '.[0].databaseId // 0')
  gh workflow run desktop-installer.yml --repo "$REPO" --ref m1c2-deploy-packaging -f public_url=https://fin.ahmedhelal.dev
  run_id=""
  for try in $(seq 1 30); do
    run_id=$(gh run list --repo "$REPO" --workflow desktop-installer.yml --limit 1 --json databaseId --jq ".[0].databaseId | select(. != $before)")
    [ -n "$run_id" ] && break
    sleep 2
  done
  gh run watch "$run_id" --repo "$REPO" --exit-status
  D=$(mktemp -d)/desktop
  gh run download "$run_id" --repo "$REPO" -n engaz-desktop -D "$D"
  expected=$(sed -n 's/^sha512: //p' "$D/latest.yml")
  actual=$(openssl dgst -sha512 -binary "$D/ENGAZ-Setup-$V.exe" | base64 | tr -d '\n')
  [ "$expected" = "$actual" ] && echo 'feed hash matches'
  set -a; . .superpowers/deploy.env; set +a
  bash infra/server/deploy/publish.sh desktop "$D"
  ```
- **التحقق:** `curl -fsS "$ENGAZ_PUBLIC_URL/desktop/latest.yml" | head -n 1` بيطلّع `version: 0.1.1`، والملفين `ENGAZ-Setup-0.1.0.exe` و`ENGAZ-Setup-0.1.1.exe` الاتنين `200`.
- **الرجوع:** `bash infra/server/deploy/publish.sh restore '<مسار الباك أب من آخر سطر>'` (`latest.yml` بيرجع 0.1.0؛ الجهاز اللي اتحدّث بيفضل على 0.1.1، electron-updater مابيرجّعش لنسخة أقدم).

- [ ] **Step 6: [نقطة توقف للمالك] أحمد بيشوف التحديث على جهاز الويندوز (يدوي)**

- **التنفيذ (أحمد):** يقفل ENGAZ ويفتحه (الفحص بيحصل مع كل فتحة وكل 6 ساعات) ← في خلال دقايق رسالة "نسخة جديدة من إنجاز (0.1.1) نزلت..." ← "اقفل وافتح دلوقتي / Restart now".
- **التحقق:** البرنامج بيرجع بعنوان `ENGAZ 0.1.1`، ونفس المستخدم ونفس البيانات (فتح بالـ PIN، ومفيش دخول من الأول ولا داتا ضاعت).
- **الرجوع:** زي Step 5.

---

### Task 14: [نقط توقف] Android: build بـ EAS، وفحصه على الـ emulator، ونشر الـ APK

**Files:**
- Modify: `apps/app/app.json` (`extra.eas.projectId` بس، من `eas init`)

**Interfaces:**
- Consumes: `eas.json` و`app.config.ts` و`release.sh` و`release-home.yaml` (Task 5)؛ `start-emulator.sh` (M1c-1 Task 16)؛ `publish.sh android` (Task 1)؛ مستخدم المهندس في شركة الفحص (Task 10).
- Produces: مشروع EAS على حساب Expo بتاع أحمد؛ `engaz-0.1.0.apk` (`com.engaz.erp`، موقّع بمفتاح EAS) متجرب على `emulator-5556` ومنشور على `https://fin.ahmedhelal.dev/android/engaz-0.1.0.apk` (قرار C5).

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
  npx --yes eas-cli@27.11.0 project:info
  ```
  (`project:info` جوه `apps/app`) بيطبع اسم المشروع والـ id.
- **الرجوع:** `git revert HEAD` وأحمد بيمسح المشروع من expo.dev.

- [ ] **Step 2: [نقطة توقف للمالك] build الـ APK على EAS**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** الـ commit بيترفع لـ Expo ويتبني على سيرفراتهم (الريبو public أصلاً، و`requireCommit` بيمنع أي ملف مش متسجل). أول مرة EAS بيسأل عن مفتاح Android: أحمد بيختار يتعمل جديد ويتحفظ في EAS.

- **قبل (الباك أب):** `git status --porcelain` فاضي.
- **التنفيذ:**
  ```bash
  cd apps/app
  npx --yes eas-cli@27.11.0 build --platform android --profile demo-android
  URL=$(npx --yes eas-cli@27.11.0 build:list --platform android --status finished --limit 10 --json --non-interactive | node -e "const b = JSON.parse(require('fs').readFileSync(0, 'utf8')).find((x) => x.buildProfile === 'demo-android'); console.log(b.artifacts.buildUrl ?? b.artifacts.applicationArchiveUrl)")
  VERSION=$(node -p "require('./app.json').expo.version")
  cd ../..
  curl -fsSL -o "e2e/out/engaz-$VERSION.apk" "$URL"
  ls -l "e2e/out/engaz-$VERSION.apk"
  ```
- **التحقق:** الـ build `finished`؛ ملف APK حوالي 60 لـ 120MB في `e2e/out/` (متجاهل في git). وأحمد بينزّل نسخة من مفتاح Android لنفسه: `npx --yes eas-cli@27.11.0 credentials --platform android` ← "Download existing keystore" ← يحفظه في مكان آمن بتاعه (مش الريبو)؛ المفتاح ده لازم لأي تحديث لـ `com.engaz.erp` بعد كده.
- **الرجوع:** `npx --yes eas-cli@27.11.0 build:cancel` لو لسه شغال؛ غير كده مفيش حاجة اتغيّرت.

- [ ] **Step 3: فحص الـ APK على الـ emulator الـ headless**

```bash
bash e2e/android/start-emulator.sh
E2E_EMAIL=engineer1@engaz.test E2E_TITLE_AR='عهدتي' \
  E2E_PASSWORD="$(node -p "require('./e2e/out/staging-users.local.json').users.find((u) => u.role === 'engineer').password")" \
  bash e2e/android/release.sh "e2e/out/engaz-$VERSION.apk"
adb -s emulator-5556 emu kill
```
Expected: `PASS release no-backup` و`PASS release home (engineer1@engaz.test)` (الـ APK بيكلّم staging على https). مفيش نافذة، ومفيش أمر على `emulator-5554` ولا موبايل أحمد.

- [ ] **Step 4: [نقطة توقف للمالك] نشر الـ APK**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** ملف APK جديد في `<web-root>/android/`، وأي حد معاه اللينك يقدر ينزّله.

- **قبل (الباك أب):** `publish.sh` بياخده بنفسه.
- **التنفيذ:** `set -a; . .superpowers/deploy.env; set +a; bash infra/server/deploy/publish.sh android "e2e/out/engaz-$VERSION.apk"`
- **التحقق:** `curl -sI "$ENGAZ_PUBLIC_URL/android/engaz-$VERSION.apk" | grep -iE '^(HTTP|content-type|content-length)'` بيطلّع `200` و`application/vnd.android.package-archive` والحجم. أحمد بيسطّب على موبايله **بنفسه** (Install unknown apps للمتصفح)، والـ agent مابيلمسش موبايله.
- **الرجوع:** `bash infra/server/deploy/run.sh "rm -f '$ENGAZ_REMOTE_WEB_ROOT/android/engaz-$VERSION.apk'"`.

---

### Task 15: [نقط توقف] iPhone: build بـ EAS وTestFlight (حساب Apple الفردي بتاع أحمد)

**Files:** مفيش.

**Interfaces:**
- Consumes: بروفايلات `testflight` و`adhoc` في `eas.json` (Task 5)، ومشروع EAS (Task 14)، وقرارات M1c (حساب أحمد الفردي، TestFlight، Ad Hoc بديل)، وC10 وC16.
- Produces: `com.engaz.erp` في حساب Apple بتاع أحمد، وسجل "إنجاز" في App Store Connect، وbuild في TestFlight متسطب على iPhone أحمد، ومجموعة خارجية للشركة.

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

- [ ] **Step 3: [نقطة توقف للمالك] App Store Connect: التشفير والمجموعات (أحمد في المتصفح)**

- **التنفيذ (أحمد):**
  1. سؤال التشفير (Export Compliance) للـ build: الحقايق اللي محتاجها: التطبيق بيستخدم HTTPS (TLS)، وبيشفّر الداتابيز على الجهاز بـ SQLCipher (AES-256، خوارزمية قياسية) للبيانات المحفوظة، ومافيهوش تشفير خاص. الإجابة وأي ورق بيطلبوه قرار أحمد.
  2. TestFlight ← Internal Testing ← مجموعة "ENGAZ" فيها أحمد.
  3. مجموعة خارجية "الشركة" (قرار C16) بإيميلات الناس، وSubmit for Beta App Review: "What to Test" بالعربي والإنجليزي، وبيانات دخول للمراجع من Apple: مستخدم المراجع في شركة الفحص (`auditor@engaz.test`، أحمد بينقل الباسورد بنفسه من `e2e/out/staging-users.local.json`).
- **التحقق:** الـ build "Ready to Test" للمجموعة الداخلية؛ المجموعة الخارجية "Waiting for Review".
- **البديل لو TestFlight اتعطّل:** `npx --yes eas-cli@27.11.0 device:create` (أحمد بيفتح اللينك على كل iPhone بنفسه) ثم `npx --yes eas-cli@27.11.0 build --platform ios --profile adhoc`، والتسطيب من لينك EAS.
- **الرجوع:** أحمد بيشيل المختبرين أو بيوقف المراجعة.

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

### Task 16: [نقط توقف] شركة الديمو، والتسليم، والتنضيف، والدمج

**Files:** مفيش ملف في الريبو. محلي بس: `tools/admin/demo-plan.local.json` (متجاهل في git).

**Interfaces:**
- Consumes: `bootstrap-company.mjs` و`admin apply` (M1c-1 Task 8)، وكل اللي فات.
- Produces: شركة الديمو على staging (قرار C1) ومستخدمينها، وباسورداتهم عند أحمد بس؛ صور M0 القديمة متشالة؛ الفرع متدمج في `master`.

- [ ] **Step 1: [نقطة توقف للمالك] أحمد بيعمل شركة الديمو بنفسه**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** أحمد بيكتب اسم الشركة وصاحبها و`tools/admin/demo-plan.local.json` (من `tools/admin/demo-plan.example.json`، بإيميلات الناس الحقيقية)، وبيشغّل الأمرين بنفسه، فالباسوردات بتظهر قدامه هو بس (الـ agent مابيشوفهاش).

- **قبل (الباك أب):** `$R "$S exec -T backup engaz-backup-loop --now"` (باك أب قبل البيانات الجديدة) و`$R "$S psql 'select count(*) from companies'"`.
- **التنفيذ (أحمد في التيرمينال بتاعه):**
  ```bash
  set -a; . .superpowers/deploy.env; set +a
  R='bash infra/server/deploy/run.sh'
  S="cd $ENGAZ_REMOTE_APP_DIR/repo && ENGAZ_ENV_FILE=$ENGAZ_REMOTE_APP_DIR/server.env bash infra/server/stack.sh"
  $R "$S run --rm -T -e ENGAZ_COMPANY_NAME='<اسم الشركة>' -e ENGAZ_OWNER_EMAIL='<إيميل صاحبها>' -e ENGAZ_OWNER_NAME='<اسمه>' api node dist/bootstrap-company.mjs"
  read -rs ENGAZ_ADMIN_PASSWORD && export ENGAZ_ADMIN_PASSWORD
  ENGAZ_API_URL="$ENGAZ_PUBLIC_URL" ENGAZ_ADMIN_EMAIL='<إيميل صاحبها>' pnpm --filter @engaz/admin exec tsx src/cli.ts apply "$PWD/tools/admin/demo-plan.local.json"
  unset ENGAZ_ADMIN_PASSWORD
  ```
  (`read -rs` بياخد باسورد صاحب الشركة من السطر اللي قبله من غير ما يتكتب في الـ history.)
- **التحقق:** عدد `companies` زاد واحد؛ أحمد معاه باسورد كل مستخدم (ظهر مرة واحدة) وبيسلّمها للناس.
- **الرجوع:** مفيش API لمسح شركة؛ لو فيه غلطة في مستخدم: صاحب الشركة بيقفله من الواجهة.

- [ ] **Step 2: [نقطة توقف للمالك] الديمو مع الشركة (يدوي)**

- **التنفيذ (أحمد مع الشركة):** الويب (`https://fin.ahmedhelal.dev`، صاحب الشركة والمحاسب)، والديسكتوب على جهاز ويندوز (`/desktop/ENGAZ-Setup-0.1.1.exe`)، وAndroid (`/android/engaz-0.1.0.apk`)، وiPhone (TestFlight، المجموعة الخارجية بعد المراجعة). كل واحد بيدخل بمستخدمه، وسند من موبايل offline بيظهر على الويب لما النت يرجع.
- **التحقق:** النقط دي في تقرير التسليم (اللي اشتغل واللي لأ).
- **الرجوع:** مفيش.

- [ ] **Step 3: [نقطة توقف للمالك] التنضيف على السيرفر**

> **قف هنا واسأل أحمد قبل ما تنفّذ.** بعد ما أحمد يأكد إن الديمو شغال بس: صور API بتاعة M0 بتتشال (حوالي 1.3GB لكل واحدة)، والـ `.env` القديم بيتنقل لفولدر الباك أب. بعدها الرجوع لـ M0 محتاج بناء من `*-staging-app.tgz`.

- **قبل (الباك أب):** `$R "docker image ls --format '{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}' | grep -E '^engaz-staging-api' || true"` (سجّله). `*-staging-app.tgz` و`*-volumes-m0/` من Tasks 7 و8 بيفضلوا 30 يوم.
- **التنفيذ:**
  ```bash
  $R "docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^engaz-staging-api:' | xargs -r docker image rm"
  OLD_ENV="$ENGAZ_REMOTE_BACKUP_DIR/engaz/$(date -u +%Y%m%dT%H%M%SZ)-m0-staging.env"
  $R "mv /opt/engaz-staging/repo/infra/staging/.env '$OLD_ENV' && chmod 600 '$OLD_ENV' && rmdir /opt/engaz-staging/repo/infra/staging"
  ```
- **التحقق:** `$R "docker image ls --format '{{.Repository}}' | grep -c '^engaz-staging-api' || true"` بيطلّع `0`؛ `curl -fsS https://fin.ahmedhelal.dev/api/ready` بيطلّع `{"ok":true}`؛ و`bash infra/server/deploy/hosts.sh compare m1c-start`.
- **الرجوع:** `$R "mkdir -p /opt/engaz-staging/repo/infra/staging && mv '$OLD_ENV' /opt/engaz-staging/repo/infra/staging/.env"`؛ والصور بتتبني تاني من `*-staging-app.tgz` لو احتجناها (مش متوقع).

- [ ] **Step 4: فحوصات التسليم والدمج**

Run:
```bash
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
WORDS=.superpowers/public-scan-words.txt
git grep -niE "$(paste -sd'|' "$WORDS")" -- . ':!pnpm-lock.yaml'
git grep -hoE '([0-9]{1,3}\.){3}[0-9]{1,3}' -- docs | sort -u
REPO=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
gh run list --repo "$REPO" --workflow ci.yml --branch m1c2-deploy-packaging --limit 1 --json conclusion --jq '.[0].conclusion'
```
Expected: الـ lint والـ typecheck نضاف؛ `pnpm test`: 11 task و834 اختبار (domain 117، i18n 87، ui 15، db 22، sync 12، api 277، data 117، desktop 53، app 117، admin 4، ops 13)؛ فحص الكلمات فاضي، والـ IPs `0.0.0.0` و`10.0.2.2` و`127.0.0.1` بس؛ وآخر CI `success`. بعدين superpowers:finishing-a-development-branch، والدمج في `master` قرار أحمد (زي M0 وM1a وM1b).

---

## شروط تسليم M1c-2 (ومعاها شرط M1c في خريطة الطريق)

شرط M1c: "الـ CI أخضر، والـ staging شغال بباك أب وعليه M1a [وM1b]، وملف تسطيب Electron وEAS Build جاهزين"، وهدف أحمد بعد M1c: ديمو على السيرفر (ويب + ملف تسطيب ديسكتوب + Android + iPhone عن طريق TestFlight).

1. **الاختبارات والـ CI:** `pnpm test` أخضر بـ 834 اختبار، والـ lint والـ typecheck نضاف، وآخر CI على الفرع وعلى `master` بعد الدمج `success`.
2. **staging عليه M1a وM1b وM1c:** الأدوار الستة لشركة الفحص بتدخل وتشوف رئيسيتها بالعربي والإنجليزي على `https://fin.ahmedhelal.dev` (Task 10)؛ `engaz_api` و`engaz_powersync` شغالين ومابيملكوش ولا جدول، و`engaz_api` تحت RLS؛ المفتاح الرئيسي وسر الـ JWT اتغيّروا (C17)؛ الـ API بيشوف عنوان الزائر الحقيقي.
3. **الباك أب:** pgBackRest يومي + WAL على repo1 (وrepo2 على R2 لو أحمد ماأجّلش، C8)، و`PASS restore drill repo1` (و`repo2`)، والتجربة الشهرية في cron، ونبضة الباك أب والتجربة في Uptime Kuma، وتنبيهات Telegram شغالة.
4. **المواقع التانية:** `N/N other sites unchanged` بعد كل تغيير على السيرفر، وكل تعديل nginx عدّى `nginx -t` قبل الـ reload.
5. **الديسكتوب:** ملف التسطيب اتبنى واتسطب واتفحص على runner ويندوز (4 سطور PASS)، ومنشور مع الـ feed، و0.1.0 اتحدّثت لوحدها لـ 0.1.1 على جهاز ويندوز حقيقي من غير ما بيانات تضيع.
6. **Android:** الـ APK من EAS عدّى `release.sh` على `emulator-5556` (من غير backup، ورئيسية المهندس على staging)، ومنشور على `/android/`.
7. **iPhone:** build في TestFlight متسطب على iPhone أحمد، والفحص اليدوي الستة نقط عدّى (ومنه سند offline وصل السيرفر)، والمجموعة الخارجية للشركة اتبعتت للمراجعة.
8. **الديمو:** شركة الديمو موجودة ومستخدمينها معاهم باسورداتهم من أحمد.
9. **الريبو public:** فحص الكلمات والـ IPs نضيف في كل commit، ومفيش قيمة سيرفر ولا سر ولا توكن في أي ملف.

## المؤجلات: اتعمل فيها إيه

**مؤجلات M1c اللي اتقفلت هنا (والباقي في M1c-1):**

| البند | المصدر | اتقفل في |
|---|---|---|
| تغيير `SYNC_FILE_KEY_HEX` على staging (أجهزة M0 خدت المفتاح الرئيسي) | M1a carry-forward، final review | Task 8 (C17) |
| دور الـ API مابيملكش جداول، ودور PowerSync بـ BYPASSRLS، على السيرفر نفسه | M1a T4، plan review M12 | Task 8 (`roles` والتحقق من الاتصالات) |
| nginx real IP عشان حد الدخول لكل IP ورا الـ proxy | M1a I6، M1c-1 Task 14 | Tasks 2 و9 |
| ملف تسطيب Electron والتحديث الأوتوماتيك (من غير Wine) | خريطة الطريق M1 مهمة 10، المخطط 5.12 | Tasks 3 و4 و13 (C7) |
| EAS Build لـ Android وiOS، وiPhone حقيقي بحساب أحمد الفردي (TestFlight وAd Hoc بديل) | خريطة الطريق، قرارات M1c | Tasks 5 و14 و15 |
| pgBackRest (مكان تاني) وUptime Kuma وتجربة استرجاع كل شهر | المخطط 11، خريطة الطريق | Tasks 8 و11 و12 |
| نسخة احتياطية لـ staging قبل نشر M1a (A14) | قرار M1a A14 | Task 7 وTask 8 Step 4 |
| `X-Robots-Tag` أقوى من robots.txt، و`X-Forwarded-Proto` على `/powersync/`، وصور M0 الكبيرة، وtunnels من غير ControlMaster | مراجعة M0 (Task 15) | Tasks 2 و1 و16 |
| فحص iOS (simulator أو iPhone) | M1b | Task 15 (يدوي على iPhone) |

**اللي اتساب بقصد، وسببه:**

| البند | رايح لـ | السبب |
|---|---|---|
| نسخة production منفصلة | M7 (قرار C1) | الديمو مافيهوش داتا حقيقية؛ نفس `infra/server/` بـ `.env` ومشروع تاني (`engaz`) |
| توقيع ملف التسطيب، وقفل `--inspect` (fuse) | قبل التشغيل الفعلي (C4، C20) | محتاج شهادة باسم الشركة؛ الـ fuse بيتقفل مع التوقيع ويتغيّر فحص التطبيق المتسطب |
| Play Store، ونقل تطبيق iOS لحساب الشركة | قبل التشغيل الفعلي | قرار أحمد: حساب الشركة بعد D-U-N-S |
| converge على staging نفسه | اتقبل | الـ seed بتاع dev ممنوع على السيرفر؛ نفس الصور بتعدّي converge في كل CI، وstaging بيتفحص بالأدوار الستة |
| مراقب من برا السيرفر | M7 | Uptime Kuma على نفس السيرفر مابيبلّغش لو السيرفر كله وقع؛ محتاج خدمة برا |
| EAS Update، وتتبع الأخطاء، وباك أب المرفقات | M2 | زي M1c-1 (C15، والمرفقات أول مرة في M2) |
| Maestro لـ iOS | M7 | من غير simulator (بيفتح نافذة) مفيش طريقة أوتوماتيك؛ M1c بفحص يدوي على iPhone |

## Self-Review

**1. تغطية النطاق:**

| المطلوب | Task |
|---|---|
| شرط M1c: الـ staging شغال بباك أب وعليه M1a وM1b | 7، 8، 10، 11 |
| شرط M1c: ملف تسطيب Electron جاهز (وتحديث أوتوماتيك، خريطة الطريق M1 مهمة 10) | 3، 4، 13 |
| شرط M1c: EAS Build جاهز لـ Android وiOS | 5، 14، 15 |
| قرار M1c: iPhone بحساب أحمد الفردي عن طريق TestFlight، وAd Hoc بديل، وخطوات Apple بتاعته | 15 |
| هدف الديمو (ويب + ديسكتوب + Android + iPhone) | 10، 13، 14، 15، 16 |
| تغيير `SYNC_FILE_KEY_HEX` على staging | 8 |
| أدوار السيرفر (دور الـ API مابيملكش، PowerSync بـ BYPASSRLS) | 8 |
| nginx real_ip لحد الدخول لكل IP | 2، 9 |
| pgBackRest وUptime Kuma (المخطط 11) | 8، 11، 12 |
| قواعد السيرفر (باك أب، المواقع التانية، `nginx -t`، من غير باسورد) | 1 (مختبَرة)، وكل نقطة توقف |
| كل خطوة بره الريبو نقطة توقف بباك أب وتحقق ورجوع | 3 (Step 5)، 7 لـ 16 |
| من غير نوافذ: headless، و`emulator-5556`، وملف التسطيب على runner ويندوز | 3، 5، 6، 14 |

**2. فحص الـ placeholders:** مفيش "TBD". القيم اللي بين `< >` نوعين بس: قيم السيرفر من `SERVER.md` (`<ssh-user>@<server>`، `<panel-user>`، `<domain-conf-dir>`، `<web-root>`، `<backup-dir>`، `<other-site-N>`)، والحاجات اللي بتطلع وقت التنفيذ (مسار باك أب طبعه السكريبت، كود جهاز، الـ id اللي `eas init` طبعه، اسم شركة الديمو اللي أحمد بيختاره). كل خطوة كود فيها الكود كامل.

**3. اتساق الأسماء:** `ENGAZ_SERVER`/`ENGAZ_SSH_KEY`/`ENGAZ_REMOTE_*`/`ENGAZ_PUBLIC_URL` نفس الأسامي في `lib.sh` و`deploy.env` والاختبارات. `stack.sh` بياخد `ENGAZ_ENV_FILE` و`ENGAZ_PROJECT` (الافتراضي `engaz-staging` = اسم المشروع في `docker-compose.yaml` بتاع M1c-1)، و`psql`/`roles` هما اللي Tasks 8 و10 و16 بيستخدموهم. `ENGAZ_BACKUP_PUSH_URL` هو اللي `backup-loop.sh` بيقراه، و`PGBACKREST_REPO2_*` هو اللي `repos()` فيه بيدوّر عليه و`restore-drill.sh` بيمرّره. `builderConfig().extraResources` (`web`، `endpoints.json`) هما اللي `main.ts` بيقراهم من `process.resourcesPath`، و`publish` (`/desktop/`) هو اللي `publish.sh desktop` بينشر فيه و`NsisUpdater` بيقراه من `app-update.yml`. `desktop.updateReady`/`updateRestart`/`updateLater` في القاموسين و`updates.ts`. `RELEASE_ID` (`com.engaz.erp`) هو `appId` في `release-home.yaml` و`RELEASE_ID` في `release.sh` و`appId` في `builderConfig`. إيميلات `staging-check-plan.json` هي إيميلات `ROLES`، وملفات `e2e/out/staging-*.local.json` هي اللي `remote-roles.mjs` و`release.sh` وTask 15 بيقروها.

**4. أعداد الاختبارات:** ops 3 → 10 (Task 1) → 13 (Task 2). desktop 43 → 48 (Task 3) → 53 (Task 4). app 113 → 117 (Task 5). الباقي زي M1c-1. الإجمالي 810 → 834.

**5. حجم الخطة:** 16 task: 6 في الريبو من غير أي وصول برا (ما عدا تشغيل workflow واحد في آخر Task 3 كنقطة توقف)، و10 فيهم نقط التوقف. أوامر السيرفر كلها بتعدّي على سكريبتات مختبَرة في Task 1، فالرجوع وفحص المواقع التانية مش معتمدين على ذاكرة اللي بينفّذ.
