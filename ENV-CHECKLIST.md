# قائمة متغيرات البيئة المطلوبة (ENV-CHECKLIST)

> **تنبيه أمني:** هذا الملف يوثّق **أسماء المتغيرات فقط** دون أي قيم أو أسرار. تُضبط القيم الحقيقية داخل لوحات التحكم الخاصة بكل منصة.

---

## 1. Render (الخادم الخلفي — Backend Web Service)

| اسم المتغير | الوصف |
|---|---|
| `NODE_ENV` | بيئة التشغيل، وتُضبط على `production` لتفعيل سياس ات الأمان وCORS   الإنتاجية. |
| `PORT` | رقم المنفذ الذي يستمع عليه الخادم (يمرره Render تلقائياً في البيئة). |
| `DATABASE_URL` | رابط اتصال MySQL الخاص بـ TiDB Cloud Starter على المنفذ `4000`. |
| `JWT_SECRET` | المفتاح السري لتوقيع والتحقق من توكنات جلسات الطلاب (`aud="student"`). |
| `ADMIN_JWT_SECRET` | المفتاح السري المنفصل لتوقيع والتحقق من توكنات جلسة المدير العام (`aud="admin"`، صلاحية ساعتين). |
| `RESET_TOKEN_SECRET` | المفتاح السري المنفصل لتوقيع توكنات استعادة كلمة المرور (`purpose="reset"`). |
| `ADMIN_USERNAME` | اسم المستخدم لحساب المدير العام المركزي. |
| `ADMIN_PASSWORD_HASH` | تجزئة كلمة مرور المدير العام (Bcrypt بتكلفة عالية `12` مولّدة عبر `scripts/hash-admin-password.mjs`). |
| `ADMIN_TOTP_SECRET` | السر الخاص بالمصادقة الثنائية (TOTP Base32) للمدير العام المولّد عبر `scripts/setup-admin-totp.mjs`. |
| `ADMIN_BACKUP_CODE_HASHES` | قائمة تجزئات SHA-256 للرموز الاحتياطية الثمانية الخاصة بالمدير العام (مفصولة بفواصل). |
| `FRONTEND_URL` | الرابط الكامل للواجهة الأمامية على **Netlify** (الإنتاج فقط، بدون `/` في النهاية) لبناء روابط استعادة كلمة المرور وGoogle OAuth وCORS. |
| `ALLOWED_ORIGINS` | اختياري: قائمة نطاقات إنتاجية إضافية مسموح لها بـ CORS مفصولة بفواصل (مثال: النطاق المخصص للكلية + نطاق Netlify الإنتاجي). |
| `BACKEND_URL` | الرابط العام للخادم الخلفي (بدون `/` في النهاية) لبناء `GOOGLE_REDIRECT_URI` عند عدم تعيينه صراحةً. |
| `ALLOW_NETLIFY_PREVIEWS` | يُضبط على `false` في الإنتاج؛ ويُفعّل (`true`) فقط في بيئة الاختبار (Staging) مع `NETLIFY_SITE_NAME` للسماح بمعاينات Netlify بشكل مقيد. |
| `NETLIFY_SITE_NAME` | (لبيئة الاختبار فقط عند تفعيل `ALLOW_NETLIFY_PREVIEWS=true`) اسم موقع Netlify للسماح بمعاينات `https://<branch>--<site>.netlify.app` حصراً. |
| `B2_ENDPOINT` | رابط نقطة النهاية المتوافقة مع S3 في Backblaze B2 لـ bucket الملفات الأكاديمية. |
| `B2_REGION` | اسم المنطقة الخاصة بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `B2_BUCKET_NAME` | اسم الـ bucket المخصص لرفع وتحميل الملفات الأكاديمية في Backblaze B2. |
| `B2_APPLICATION_KEY_ID` | معرّف مفتاح التطبيق (Key ID) المقيّد بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `B2_APPLICATION_KEY` | المفتاح السري للتطبيق (Application Key) الخاص بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `B2_STORAGE_LIMIT_GB` | اختياري: سقف التنبيه لمراقبة مساحة B2 بالجيجابايت (الافتراضي `10`، تنبيه عند 70% وحرج عند 85%). |
| `BUILT_IN_FORGE_API_URL` | (اختياري) رابط نقطة نهاية واجهة الذكاء الاصطناعي المستخدمة في `server/_core/llm.ts`. |
| `BUILT_IN_FORGE_API_KEY` | (اختياري) مفتاح واجهة الذكاء الاصطناعي المستخدمة في `server/_core/llm.ts` لتحليل وتلخيص الملفات في الـ Worker. |
| `BREVO_API_KEY` | مفتاح واجهة Brevo Transactional Email HTTP API (عبر HTTPS المنفذ `443`) لإرسال رسائل استعادة كلمة المرور. |
| `MAIL_FROM` | عنوان المرسِل الموثّق في Brevo لرسائل استعادة كلمة المرور (مثل `noreply@domain.com` أو `"GITA Platform" <noreply@domain.com>`). |
| `MAIL_DAILY_LIMIT` | اختياري: السقف اليومي العام لعدد رسائل البريد الصادرة في اليوم (الافتراضي `200`). |
| `GOOGLE_CLIENT_ID` | معرّف عميل Google OAuth لتسجيل الدخول عبر حساب Google (للطلبة فقط). |
| `GOOGLE_CLIENT_SECRET` | السر الخاص بعميل Google OAuth في الخادم الخلفي لتبادل `code` والتحقق من `id_token`. |
| `GOOGLE_REDIRECT_URI` | رابط إعادة التوجيه المسجّل في Google Cloud Console (مثال: `https://<backend-domain>/api/auth/google/callback`). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | البريد الإلكتروني لحساب الخدمة (Service Account) المشارَك معه جدول Google Sheet. |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | المفتاح الخاص (Private Key PEM) لحساب الخدمة للكتابة في Google Sheets API v4. |
| `GOOGLE_SHEET_ID` | معرّف جدول Google Sheet الخاص بنسخة بيانات الطلاب المسجلين. |
| `GOOGLE_SHEET_RANGE` | اسم الورقة والنطاق في Google Sheet لإلحاق صفوف الطلاب (الافتراضي `Sheet1!A:F`). |
| `DEBUG_IP` | اختياري ومغلق افتراضياً (`404`)؛ يُضبط على `1` مؤقتاً فقط عند تشخيص مسار `/debug/ip` خلف البروكسي. |

---

## 2. Netlify (الواجهة الأمامية الثابتة — Static SPA Frontend)

> [!CAUTION]
> **أي متغير يبدأ بـ `VITE_` يُدمج داخل حزمة المتصفح ويكون مرئياً للجميع.**
> يُمنع تماماً وضع أي سر (`DATABASE_URL`، `JWT_SECRET`، `ADMIN_*`، `B2_*`، `BREVO_API_KEY`، `GOOGLE_CLIENT_SECRET`) داخل Netlify أو ضمن `VITE_*`.
> افصل متغيرات سياق **Production** عن سياق **Deploy Previews / Branch Deploys** بحيث تتصل المعاينات بخادم وقاعدة بيانات اختبارية منفصلة.

| اسم المتغير | السياق | الوصف |
|---|---|---|
| `VITE_API_URL` | Production / Preview (قيم منفصلة) | الرابط الكامل لخادم الـ API الفعلي (بدون `/` في النهاية). اتركه فارغاً فقط إذا فعّلت قواعد البروكسي `/api/*` داخل `netlify.toml`. |
| `VITE_GOOGLE_CLIENT_ID` | Production / Preview | معرّف عميل Google OAuth العام (Client ID فقط، ليس Client Secret). |

---

## 3. GitHub Secrets (جدولة النسخ الاحتياطي اليومي — `.github/workflows/db-backup.yml`)

| اسم المتغير | الوصف |
|---|---|
| `DATABASE_URL` | رابط اتصال قاعدة بيانات TiDB Cloud Starter لتصدير النسخة الاحتياطية يومياً عبر TLS. |
| `B2_BACKUP_ENDPOINT` | رابط نقطة النهاية المتوافقة مع S3 في Backblaze B2 للـ bucket الخاص بالنسخ الاحتياطي. |
| `B2_BACKUP_REGION` | اسم المنطقة الخاصة بـ bucket النسخ الاحتياطي في Backblaze B2. |
| `B2_BACKUP_BUCKET_NAME` | اسم الـ bucket الخاص المنفصل في Backblaze B2 المخصص لحفظ النسخ الاحتياطية فقط. |
| `B2_BACKUP_KEY_ID` | معرّف مفتاح التطبيق (Key ID) المخصص حصرياً لـ bucket النسخ الاحتياطي. |
| `B2_BACKUP_APPLICATION_KEY` | المفتاح السري للتطبيق (Application Key) المخصص حصرياً لـ bucket النسخ الاحتياطي (مشفّر بـ SSE-B2 AES256). |
| `SMTP_HOST` | (اختياري) عنوان خادم SMTP لإرسال بريد تنبيه فوري عند فشل مهمة النسخ الاحتياطي اليومية. |
| `SMTP_PORT` | (اختياري) رقم منفذ خادم SMTP للتنبيهات (مثل `587` أو `465`). |
| `SMTP_USER` | (اختياري) حساب البريد المرسِل لتنبيهات فشل النسخ الاحتياطي. |
| `SMTP_PASS` | (اختياري) كلمة مرور التطبيق لحساب البريد المرسِل للتنبيهات. |
| `BACKUP_ALERT_EMAIL` | (اختياري) البريد المستقبِل لتنبيه فشل النسخ الاحتياطي (الافتراضي `SMTP_USER`). |
