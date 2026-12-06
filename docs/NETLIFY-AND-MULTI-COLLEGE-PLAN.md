# خطة تشغيل Netlify والتوسع إلى عدة كليات — منصة الأرشيف الأكاديمي (GITA)

> **تنبيه أمني:** لا يحتوي هذا الملف على أي أسرار أو كلمات مرور أو مفاتيح اتصال. تُضبط القيم الفعلية حصراً داخل لوحات التحكم (Netlify / Render / GitHub Secrets).

---

## 1. فصل المكونات المعماري

| المكوّن | الاستضافة | الدور |
|---|---|---|
| **الواجهة الأمامية (Vite + React SPA)** | **Netlify** (`publish = "dist/public"`) | ملفات ثابتة + قواعد SPA fallback + معاينات Pull Request |
| **خادم الـ API والـ WebSocket والـ AI Worker** | **خادم Node.js مستمر** (Render حالياً، أو VPS جامعي مستمر مستقبلاً) | Express + tRPC + JWT/2FA + Google OAuth + Brevo + `ws` + `worker.ts` |
| **قاعدة البيانات** | **TiDB Cloud Starter** (MySQL-compatible عبر TLS) | البيانات الوصفية فقط (حسابات، صلاحيات، سجلات الملفات، التعليقات) — **لا يُخزّن محتوى الملفات فيها** |
| **تخزين الملفات الأكاديمية** | **Backblaze B2** (S3-compatible) | رفع وتحميل مباشر عبر Presigned URLs (دعم 5–6 GB وأكثر) |
| **النسخ الاحتياطي اليومي** | **GitHub Actions → B2 Backup Bucket منفصل** | تصدير يومي مضغوط ومشفّر (`SSE-B2 AES256`) باحتفاظ 30 يوماً (`scripts/backup-db.mjs`) |

> **لماذا لا ننقل Express أو WebSocket أو AI Worker إلى Netlify Functions؟**
> Netlify Functions دوال عديمة الحالة محدودة بزمن تنفيذ قصير ولا تدعم اتصالات `WebSocket` المستمرة (`server/ws.ts`) ولا حلقة العامل الخلفي الدائمة (`server/worker.ts`) ولا مخزن معدل الطلبات المستمر بالذاكرة.

---

## 2. إعدادات Netlify للواجهة وتسجيل الدخول

1. **إعدادات البناء (`netlify.toml`):**
   - `command = "npm run build"`
   - `publish = "dist/public"`
   - `NODE_VERSION = "22"`
   - قاعدة SPA fallback: `/* -> /index.html (200)`
2. **فصل بيئة الإنتاج عن المعاينات (Deploy Previews):**
   - في سياق **Production** داخل Netlify:
     - `VITE_API_URL = https://<PRODUCTION_BACKEND_HOST>` (بدون `/` في النهاية)
     - `VITE_GOOGLE_CLIENT_ID = <PUBLIC_GOOGLE_CLIENT_ID>`
   - في سياق **Deploy Previews / Branch Deploys**:
     - `VITE_API_URL = https://<STAGING_BACKEND_HOST>` (خادم وقاعدة وBucket منفصلة تماماً عن الإنتاج)
3. **إعدادات الخادم الخلفي المطلوبة للإنتاج:**
   - `FRONTEND_URL = https://<YOUR_NETLIFY_PROD_DOMAIN>`
   - `ALLOWED_ORIGINS = https://<YOUR_NETLIFY_PROD_DOMAIN>,https://<OPTIONAL_CUSTOM_DOMAIN>`
   - `ALLOW_NETLIFY_PREVIEWS = false` (يُفعّل `true` مع `NETLIFY_SITE_NAME` في بيئة الاختبار Staging فقط)
   - `GOOGLE_REDIRECT_URI = https://<PRODUCTION_BACKEND_HOST>/api/auth/google/callback`
   - تحديث `Authorized redirect URIs` و`Authorized JavaScript origins` في Google Cloud Console.
   - تشغيل `npm run b2:cors` ببيئة الإنتاج لتحديث CORS في Backblaze B2 ليسمح برفع الملفات مباشرة من نطاق Netlify الإنتاجي.
4. **الرجوع السريع (Rollback):**
   - في Netlify يمكن استعادة آخر نشر واجهة ناجح بضغطة زر من **Deploys → Publish deploy** (مع ترويسات `no-cache` لـ `index.html` و`sw.js`).

---

## 3. حدود الخطط المجانية وخطة الانتقال

| الخدمة | الحد المجاني الحالي (2026 — قابل للتغيير) | السلوك عند تجاوز الحد | متى ننتقل؟ |
|---|---|---|---|
| **TiDB Cloud Starter** | 5 GiB تخزين صفي + 50M RU شهرياً لكل مثيل | إيقاف الاتصالات الجديدة بدون حد إنفاق حتى بداية الشهر التالي أو تفعيل الدفع | عند تجاوز 60% من RUs الشهرية أو 3 GiB بيانات (حالياً 600 طالب تستهلك < 50 MB) |
| **Backblaze B2** | 10 GB تخزين مجاني + Egress مجاني حتى 3× المخزون (وغير محدود عبر Cloudflare) | فوترة لكل GB إضافي (~$6.95/TB/شهر) أو توقف عند حدود الحساب | يشمل **الملفات + الإصدارات القديمة + النسخ الاحتياطية**؛ نراقب عند 70% (7 GB) وحرج عند 85% (8.5 GB) عبر `cleanOrphans.ts` |
| **Render Free** | إيقاف تلقائي عند الخمول (Cold Start) + مثيل واحد (توقف وجيز أثناء النشر) | ليس Zero-Downtime ولا يضمن بقاء WebSocket/Worker أثناء الخمول | الانتقال لخادم جامعي دائم أو VPS منخفض التكلفة ($5–7/شهر) عند الحاجة لعدم التوقف |
| **Brevo Free** | سقف يومي (مقيّد أيضاً بـ `MAIL_DAILY_LIMIT=200`) | تأجيل/رفض الإرسال بعد الحد اليومي | ترقية الباقة عند زيادة عدد الكليات والطلاب |

---

## 4. خطة الترحيل الآمن لعدة كليات (Expand → Migrate → Contract)

1. **المرحلة 1 و2 (Expand & Backfill — غير تدميرية):**
   - أخذ نسخة احتياطية مشفّرة كاملة (`node --env-file=.env scripts/backup-db.mjs`) واختبار استعادتها على قاعدة اختبار.
   - تطبيق [0010_multi_college_expand.sql](file:///c:/Users/dell/Downloads/it/drizzle/migrations/0010_multi_college_expand.sql): إنشاء جدول `colleges` وبذر `id = 1` (`كلية تقنية المعلومات - غريان`) وإضافة `collegeId` بقيمة افتراضية `1` وفهارس مركّبة وقيد فريد `(collegeId, studentID)`.
2. **تحديث التطبيق:**
   - يشتق الخادم `collegeId` دائماً من الجلسة الموثوقة وقاعدة البيانات (لا يُوثق بأي `collegeId` قادم من المتصفح).
3. **المرحلة 3 (Contract — اختيارية عند إضافة الكلية الثانية فقط):**
   - بعد التحقق من استقرار الإنتاج وأخذ نسخة احتياطية جديدة، تُزال الفهرسة الفريدة القديمة أحادية العمود على `students.studentID` وفق [0011_multi_college_contract_optional.sql](file:///c:/Users/dell/Downloads/it/drizzle/migrations/0011_multi_college_contract_optional.sql) لإتاحة تكرار رقم القيد بين كليتين مختلفتين بأمان.
