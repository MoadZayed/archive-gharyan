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
| `FRONTEND_URL` | الرابط الكامل للواجهة الأمامية على Vercel لبناء روابط استعادة كلمة المرور وCORS. |
| `B2_ENDPOINT` | رابط نقطة النهاية المتوافقة مع S3 في Backblaze B2 لـ bucket الملفات الأكاديمية. |
| `B2_REGION` | اسم المنطقة الخاصة بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `B2_BUCKET_NAME` | اسم الـ bucket المخصص لرفع وتحميل الملفات الأكاديمية في Backblaze B2. |
| `B2_APPLICATION_KEY_ID` | معرّف مفتاح التطبيق (Key ID) المقيّد بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `B2_APPLICATION_KEY` | المفتاح السري للتطبيق (Application Key) الخاص بـ bucket الملفات الأكاديمية في Backblaze B2. |
| `GEMINI_API_KEY` | مفتاح واجهة Google Gemini لتحليل وتلخيص الملفات الأكاديمية في الـ Worker. |
| `SMTP_HOST` | عنوان خادم البريد الصادر لإرسال رسائل استعادة كلمة المرور. |
| `SMTP_PORT` | رقم منفذ خادم البريد الصادر (مثل `587` لـ STARTTLS). |
| `SMTP_SECURE` | تحديد استخدام اتصال TLS مباشر (`true` للمنفذ `465` أو `false` للمنفذ `587`). |
| `SMTP_USER` | عنوان البريد الإلكتروني المُرسِل في خادم SMTP. |
| `SMTP_PASS` | كلمة مرور التطبيق (App Password) الخاصة بحساب البريد في SMTP. |
| `GOOGLE_CLIENT_ID` | معرّف عميل Google OAuth لتسجيل الدخول عبر حساب Google (للطلبة فقط). |
| `GOOGLE_CLIENT_SECRET` | السر الخاص بعميل Google OAuth في الخادم الخلفي لتبادل `code` والتحقق من `id_token`. |
| `GOOGLE_REDIRECT_URI` | رابط إعادة التوجيه المسجّل في Google Cloud Console (مثال: `https://<backend-domain>/api/auth/google/callback`). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | البريد الإلكتروني لحساب الخدمة (Service Account) المشارَك معه جدول Google Sheet. |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | المفتاح الخاص (Private Key PEM) لحساب الخدمة للكتابة في Google Sheets API v4. |
| `GOOGLE_SHEET_ID` | معرّف جدول Google Sheet الخاص بنسخة بيانات الطلاب المسجلين. |
| `GOOGLE_SHEET_RANGE` | اسم الورقة والنطاق في Google Sheet لإلحاق صفوف الطلاب (الافتراضي `Sheet1!A:F`). |
| `DEBUG_IP` | اختياري ومغلق افتراضياً (`404`)؛ يُضبط على `1` مؤقتاً فقط عند تشخيص مسار `/debug/ip` خلف البروكسي. |

---

## 2. Vercel (الواجهة الأمامية — Frontend)

| اسم المتغير | الوصف |
|---|---|
| `VITE_API_URL` | الرابط الكامل لخدمة الخادم الخلفي على Render (بدون `/` في النهاية). |
| `VITE_GOOGLE_CLIENT_ID` | معرّف عميل Google OAuth للواجهة الأمامية. |
| `VITE_OAUTH_SERVER_URL` | رابط خادم المصادقة الخلفي على Render. |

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
