# دليل التشغيل والعمليات لمنصة GITA (`OPERATIONS.md`)

يوضّح هذا الدليل خطوات الإطلاق والتشغيل الآمن لمنصة **GITA** (كلية تقنية المعلومات — جامعة غريان) من الطرف إلى الطرف عبر **Staging** ثم **Production**.

---

## 1. معمارية النشر (بلا حالة — Stateless)

| الطبقة | الخدمة | الدور | ملاحظات تشغيلية |
|---|---|---|---|
| الواجهة الأمامية (SPA) | **Netlify** | استضافة الملفات الثابتة في `dist/public` عبر `netlify.toml` | تحقن ترويسات الأمان و `X-Robots-Tag` وتوجّه مسارات الـ SPA |
| الخادم الخلفي (API + WS) | **Render (Free)** | تشغيل Node 22 + Express + tRPC + WebSocket + عامل التلخيص | **بلا حالة تماماً** في الإنتاج؛ لا يكتب أي ملفات رفع على القرص المحلي المؤقت |
| قاعدة البيانات | **TiDB Cloud Starter** | قاعدة بيانات MySQL متوافقة عبر TLSv1.2+ | قاعدة منفصلة لـ Staging عن قاعدة الإنتاج |
| تخزين الملفات والنسخ الاحتياطي | **Backblaze B2** | دلو للملفات الأكاديمية (روابط موقّعة) + دلو معزول للنسخ الاحتياطية المشفّرة | تفعيل حماية الإصدارات (Object Versioning) لمنع الفقدان العرضي |
| البريد الإلكتروني | **Brevo HTTPS API** | رسائل استعادة كلمة المرور عبر المنفذ `443` | سقف يومي محمي عبر `MAIL_DAILY_LIMIT` |

---

## 2. نشر الواجهة على Netlify خطوة بخطوة

1. اربط مستودع GitHub بمشروع جديد في **Netlify**، وسيقرأ الإعدادات تلقائياً من `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist/public`
   - **Node version:** `22`
2. من لوحة **Site configuration → Environment variables** أضف المتغيرات العامة فقط (تذكّر أن أي متغير يبدأ بـ `VITE_` يُضمَّن في حزمة المتصفح، لذا **ممنوع** وضع أي سر فيه):
   - في سياق **Production**:
     - `VITE_API_URL` = رابط خادم Render الإنتاجي بدون `/` في النهاية (مثال: `https://gita-backend.onrender.com`)
     - `VITE_GOOGLE_CLIENT_ID` = معرّف عميل Google OAuth العام
   - في سياق **Deploy Previews / Branch deploys** (لفرع `staging`):
     - `VITE_API_URL` = رابط خادم Render الخاص بـ Staging (مثال: `https://gita-backend-staging.onrender.com`)
     - `VITE_GOOGLE_CLIENT_ID` = معرّف عميل Google OAuth المخصّص لـ Staging
3. تحقّق بعد النشر من منع الفهرسة:
   - افتح `https://<NETLIFY_DOMAIN>/robots.txt` وتأكد أنه يسمح فقط بـ `/` و `/privacy` ويمنع باقي المسارات (`Disallow: /`).
   - تحقّق بـ `curl -I` أن `/files` و `/login` و `/takedown` تُرجع الترويسة `X-Robots-Tag: noindex, nofollow`، بينما `/` و `/privacy` تُرجعان `X-Robots-Tag: index, follow`.

---

## 3. نشر الخادم على Render خطوة بخطوة

1. أنشئ خدمتي Web Service على Render (الأولى **Staging** لفرع `staging`، والثانية **Production** لفرع `main`) استناداً إلى ملف `render.yaml`:
   - **Runtime:** `Node` (إصدار 22 عبر `engines` في `package.json`)
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/healthz`
2. الفرق بين مساري الفحص في الخادم:
   - `GET /healthz`: يرد فوراً بالحالة `200 OK` **دون أي اتصال بقاعدة البيانات** — مخصّص لفحص Render ولخدمة UptimeRobot كل 14 دقيقة حتى لا يستهلك وحدات اتصال TiDB.
   - `GET /readyz` (وأيضاً `GET /api/readyz`): ينفّذ `SELECT 1` على قاعدة البيانات بمهلة 3 ثوانٍ؛ يرد `200` عند جاهزية القاعدة أو `503` عند تعذّر الاتصال دون كشف أي تفاصيل داخلية.
3. سلوك الاستيقاظ من السكون (Cold Start):
   - خادم Render المجاني ينام بعد 15 دقيقة بلا طلبات ويحتاج نحو 30–60 ثانية للاستيقاظ.
   - في الواجهة، إذا تأخر أول طلب API أكثر من **3 ثوانٍ** أو واجه خطأ بوابة مؤقتاً (`502`/`503`/`504`)، تظهر تلقائياً شاشة/شريط **«جاري تشغيل الخادم، لحظات...»** مع إعادة محاولة تصاعدية تلقائية حتى ينجح الطلب دون شاشة بيضاء أو خطأ.

---

## 4. مرجع متغيرات البيئة الكامل

راجع القالب المرجعي في `.env.example`. الجدول التالي يلخّص مكان ضبط كل متغير:

| المتغير | المكان | إلزامي؟ | الوصف |
|---|---|---|---|
| `NODE_ENV` | Render | نعم | يُضبط على `production` |
| `DATABASE_URL` | Render + GitHub Actions | نعم | رابط اتصال TiDB Cloud المشفّر بـ TLS |
| `STAGING_DATABASE_URL` | جهاز المشغّل / CI | عند الاسترجاع | رابط قاعدة Staging المعزولة لاسترجاع النسخ الاحتياطية (يُمنع مساواته بـ `DATABASE_URL`) |
| `JWT_SECRET` | Render | نعم | مفتاح عشوائي طويل (64 محرف hex على الأقل) لتوقيع جلسات الطلاب والأساتذة والمشرفين |
| `ADMIN_JWT_SECRET` | Render | نعم | مفتاح مستقل لتوقيع جلسات المدير العام (`aud="admin"`) |
| `RESET_TOKEN_SECRET` | Render | نعم | مفتاح مستقل لرموز استعادة كلمة المرور |
| `ADMIN_USERNAME` | Render | نعم | اسم دخول المدير العام |
| `ADMIN_PASSWORD_HASH` | Render | نعم | تجزئة `bcrypt` لكلمة مرور المدير |
| `ADMIN_TOTP_SECRET` | Render | نعم | سر التحقق بخطوتين (TOTP Base32) للمدير |
| `ADMIN_BACKUP_CODE_HASHES` | Render | موصى به | تجزئات SHA-256 مفصولة بفواصل لأكواد الطوارئ أحادية الاستخدام |
| `FRONTEND_URL` | Render | نعم | رابط واجهة Netlify الرسمي (يُستخدم في CORS وروابط البريد) |
| `BACKEND_URL` | Render | نعم | رابط خادم Render الرسمي |
| `ALLOWED_ORIGINS` | Render | اختياري | نطاقات إضافية مسموحة في CORS مفصولة بفواصل |
| `ALLOW_NETLIFY_PREVIEWS` | Render | نعم | `false` في الإنتاج، و `true` في خادم Staging فقط |
| `VITE_API_URL` | Netlify | نعم | رابط خادم Render الموافق للبيئة (Staging أو Production) |
| `GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_ID` | Render + Netlify | عند تفعيل Google | معرّف تطبيق Google OAuth |
| `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | Render | عند تفعيل Google | سر Google OAuth ورابط العودة `/api/oauth/google/callback` |
| `B2_ENDPOINT` / `B2_REGION` / `B2_BUCKET_NAME` | Render | نعم | إعدادات دلو الملفات الأكاديمية في Backblaze B2 |
| `B2_APPLICATION_KEY_ID` / `B2_APPLICATION_KEY` | Render | نعم | مفاتيح تطبيق B2 المحصورة بدلو الملفات الأكاديمية فقط |
| `B2_BACKUP_ENDPOINT` / `B2_BACKUP_REGION` / `B2_BACKUP_BUCKET_NAME` | GitHub Actions + محلي | نعم | إعدادات دلو النسخ الاحتياطية المعزول في Backblaze B2 |
| `B2_BACKUP_KEY_ID` / `B2_BACKUP_APPLICATION_KEY` | GitHub Actions + محلي | نعم | مفاتيح تطبيق B2 المحصورة بدلو النسخ الاحتياطية فقط |
| `BREVO_API_KEY` / `MAIL_FROM` / `MAIL_DAILY_LIMIT` | Render | نعم | مفتاح Brevo وعنوان المرسل الموثّق والسقف اليومي (الافتراضي `200`) |
| `BUILT_IN_FORGE_API_URL` / `BUILT_IN_FORGE_API_KEY` / `GEMINI_API_KEY` | Render | حسب التفعيل | إعدادات تحليل الملفات الحالية بـ Gemini |

---

## 5. تطبيق الـ Migrations على Staging ثم الإنتاج

جميع ملفات الترحيل في `drizzle/migrations/` **إضافية فقط (Additive)** ولا تحذف أو تعدّل بيانات قائمة:

1. الترتيب الإلزامي للترحيلات:
   1. `drizzle/migrations/0010_multi_college_expand.sql` — إنشاء جدول `colleges` وزرع كلية تقنية المعلومات غريان (`id = 1`) وإضافة `collegeId`.
   2. *(تخطَّ `0011_multi_college_contract_optional.sql` حالياً — مخصّص فقط عند تفعيل الكلية الثانية رسمياً).*
   3. `drizzle/migrations/0012_announcement_presentation.sql` — أعمدة عرض الإعلانات.
   4. `drizzle/migrations/0013_announcement_image.sql` — عمود صورة الإعلان `imageKey`.
   5. `drizzle/migrations/0014_deletion_source_and_file_reports.sql` — تتبّع مصدر الإخفاء وجدول `fileReports`.
   6. `drizzle/migrations/0015_phase0_settings_and_takedowns.sql` — جدول إعدادات الامتحانات `app_settings` وجدول طلبات الإزالة `takedown_requests`.
   7. `drizzle/migrations/0016_phase1_audit_trusted_reports.sql` — جدول سجل التدقيق `audit_log`، وأعمدة الرافع الموثوق، وأسباب البلاغ المهيكلة.
   8. `drizzle/migrations/0017_phase2_professor_portal.sql` — بوابة الأستاذ أحادية الاتجاه: أعمدة الفيديو ورسائل الأستاذ على `academicFiles`، وجدول مواد الأستاذ `professor_subjects`، وجدول تتبّع التنزيلات `file_downloads`.
   9. `drizzle/migrations/0018_phase3_student_library.sql` — مكتبة الطالب (`مكتبتي`): عمود وضع توفير البيانات `dataSaverEnabled` على `students`، وجدول تتبّع المشاهدات `file_views`، وجدول تتبّع المراجعة `file_reviews` (مع إعادة استخدام جدولي `userCourses` و`studentCourses`).
   10. `drizzle/migrations/0019_invite_codes_hidden_at.sql` — عمود `hiddenAt` لإخفاء أكواد الدعوة المستخدمة دون حذفها نهائياً.

2. **أمر موحّد لتطبيق الترحيلات الناقصة بالترتيب (`apply-migrations.mjs`):**
   - يتعرّف السكربت تلقائياً على الترحيلات من `0010` ثم `0012` إلى `0019`، **ويتجاهل `0011` الاختياري تلقائياً**، ويسجّل ما طُبِّق في جدول `_gita_migrations`، **ويتوقف فوراً عند أول خطأ** دون متابعة ما بعده:
     - معاينة الترحيلات الناقصة دون تعديل (Dry-Run): `npm run db:migrate:dry`
     - التطبيق على قاعدة Staging (`STAGING_DATABASE_URL`): `npm run db:migrate:staging`
     - التطبيق على قاعدة الإنتاج (`DATABASE_URL` — محمي ويرفض العمل بلا راية التأكيد الصريحة): `npm run db:migrate -- --confirm-production`

3. **الخطوة أ — التطبيق على قاعدة Staging أولاً:**
   - خذ نسخة احتياطية فورية قبل أي تغيير.
   - نفّذ ملفات SQL بالترتيب أعلاه عبر محرر TiDB Cloud SQL Editor لقاعدة **Staging** أو عبر عميل `mysql` متصلاً بـ `STAGING_DATABASE_URL`.
   - افتح `GET https://<STAGING_BACKEND>/readyz` وتأكد من عودة `{"status":"ready","db":"ok"}`.
   - اختبر من واجهة Staging:
     - تعديل السنة والفصل الحاليين من تبويب **سياسة الامتحانات** في لوحة المدير (`/admin`).
     - محاولة رفع امتحان نصفي لنفس السنة والفصل الحاليين والتأكد من رفضه، ثم رفع امتحان فصل سابق مع تحديد خانة التأكيد الإلزامية.
     - إرسال نموذج `/takedown` والتحقق من ظهوره في تبويب **طلبات الإزالة** وتغيير حالته إلى `قيد المعالجة` ثم `تم`.

3. **الخطوة ب — التطبيق على قاعدة الإنتاج (Production):**
   - شغّل workflow النسخ الاحتياطي اليدوي من GitHub Actions (`Daily TiDB Cloud Backup to Backblaze B2` → **Run workflow**) وتأكد من نجاحه قبل لمس الإنتاج.
   - طبّق نفس الترحيل `0015_phase0_settings_and_takedowns.sql` (وما سبقه إن لم يكن مطبّقاً) على قاعدة الإنتاج في TiDB Cloud.
   - تحقّق من `GET https://<PRODUCTION_BACKEND>/readyz`.

---

## 6. إعداد UptimeRobot لإبقاء Render مستيقظاً

1. أنشئ حساباً في **UptimeRobot** وأضف مراقباً جديداً (**Add New Monitor**):
   - **Monitor Type:** `HTTP(s)`
   - **Friendly Name:** `GITA Backend Healthz`
   - **URL:** `https://<PRODUCTION_BACKEND>/healthz`
   - **Monitoring Interval:** كل **14 دقيقة** (أقل بدقيقة من مهلة نوم Render البالغة 15 دقيقة).
2. لا توجّه UptimeRobot إلى `/readyz` بتكرار عالٍ حتى لا تُستهلك وحدات طلبات TiDB Starter بلا داعٍ؛ استخدم `/readyz` فقط عند فحص ما بعد النشر أو مراقبة متباعدة (مثلاً كل 6 ساعات).

---

## 7. تفعيل إصدارات Backblaze B2 وحمايته من الحذف العرضي

لحماية الملفات الأكاديمية والنسخ الاحتياطية من الحذف الخاطئ أو تسرب مفتاح:

1. **افصل الدلوين والمفاتيح:**
   - دلو `B2_BUCKET_NAME` للملفات الأكاديمية بمفتاح تطبيق محصور فيه فقط.
   - دلو `B2_BACKUP_BUCKET_NAME` للنسخ الاحتياطية (Private) بمفتاح تطبيق مستقل محصور فيه فقط.
2. **تفعيل Object Versioning و Lifecycle Rules:**
   - في لوحة Backblaze B2، افتح **Bucket Settings → Lifecycle Settings** لكلا الدلوين.
   - اختر **Keep prior versions for this number of days** واضبطها مثلاً على **30 يوماً** لدلو الملفات الأكاديمية (بحيث يتحول أي حذف عبر الـ API إلى نسخة مخفية قابلة للاستعادة لمدة 30 يوماً بدلاً من التلف الفوري).
   - لدلو النسخ الاحتياطية `B2_BACKUP_BUCKET_NAME`، فعّل **Keep prior versions** لمدة **14–30 يوماً**، أو فعّل **Object Lock (Governance/Compliance)** إذا رغبت في منع حذف النسخ الحديثة حتى لو استُخدم مفتاح الكتابة.
3. **ضبط CORS لدلو الملفات الأكاديمية فقط:**
   - اسمح بطلبات `PUT` و `GET` و `HEAD` من نطاق Netlify الرسمي فقط عبر السكربت:
     ```bash
     npm run b2:cors
     ```
   - دلو النسخ الاحتياطية `B2_BACKUP_BUCKET_NAME` لا يحتاج أي إعداد CORS لأنه لا يتصل بالمتصفح إطلاقاً.

---

## 8. اختبار النسخ الاحتياطي والاسترجاع (`restore-db.mjs`)

يجب اختبار الاسترجاع فعلياً على قاعدة **Staging** قبل الإطلاق ثم مرة شهرياً:

1. أضف في ملف `.env` المحلي (غير المتتبّع في Git) رابط `STAGING_DATABASE_URL` لقاعدة بيانات تحتوي في اسمها على `staging` أو `restore` أو `test`، بالإضافة إلى متغيرات `B2_BACKUP_*`.
2. **فحص جاف (Dry-Run)** للتحقق من الاتصال بـ B2 وسلامة حارس الأمان دون لمس القاعدة:
   ```bash
   node --env-file=.env scripts/restore-db.mjs --dry-run
   ```
3. **تنفيذ الاسترجاع الكامل لآخر نسخة احتياطية من B2 إلى قاعدة Staging:**
   ```bash
   npm run db:restore:staging
   ```
   أو لتحديد نسخة بعينها من B2:
   ```bash
   node --env-file=.env scripts/restore-db.mjs --key backups/gita-db-YYYY-MM-DDTHH-MM-SS-MMMZ.sql.gz
   ```
4. يتحقق السكربت تلقائياً من:
   - أن `STAGING_DATABASE_URL` لا يطابق `DATABASE_URL` نصاً ولا يطابق نفس `(host, port, dbName)`، ولا يحمل اسم إنتاج (`prod` / `production`).
   - تنزيل أحدث ملف `.sql.gz` من `B2_BACKUP_BUCKET_NAME` وفك ضغطه وتنفيذه بالترتيب الطوبولوجي للمفاتيح الأجنبية.
   - طباعة عدد الصفوف وبصمة `SHA-256` لكل جدول بعد الاسترجاع لمطابقتها مع سجل النسخة الاحتياطية في GitHub Actions.

---

## 9. أسرار GitHub Actions (`Secrets`)

من إعدادات مستودع GitHub (**Settings → Secrets and variables → Actions → Repository secrets**)، أضف الأسرار التالية لتشغيل النسخ الاحتياطي اليومي التلقائي (`.github/workflows/db-backup.yml` الساعة 05:00 صباحاً بتوقيت طرابلس):

- **أسرار إلزامية للنسخ الاحتياطي:**
  - `DATABASE_URL`
  - `B2_BACKUP_ENDPOINT`
  - `B2_BACKUP_REGION`
  - `B2_BACKUP_BUCKET_NAME`
  - `B2_BACKUP_KEY_ID`
  - `B2_BACKUP_APPLICATION_KEY`
- **أسرار اختيارية لتنبيه البريد عند فشل النسخة الاحتياطية:**
  - `SMTP_HOST`، `SMTP_PORT`، `SMTP_USER`، `SMTP_PASS`، `BACKUP_ALERT_EMAIL`
  *(ملاحظة: يرسل GitHub Actions أيضاً تنبيهاً تلقائياً لمالك المستودع عند فشل أي تشغيل لـ workflow).*
