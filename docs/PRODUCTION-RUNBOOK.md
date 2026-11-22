# دليل التشغيل الآمن للإنتاج واختبار Brevo (`PRODUCTION-RUNBOOK`)

## 1. تحديث مخطط قاعدة البيانات في الإنتاج (TiDB Cloud Starter)

> [!CAUTION]
> **ممنوع تشغيل `npx drizzle-kit push --force` على قاعدة الإنتاج!**

الخطوات الإلزامية قبل أي تحديث للمخطط على الإنتاج:
1. **أخذ نسخة احتياطية كاملة أولاً:**
   ```bash
   node --env-file=.env scripts/backup-db.mjs
   ```
   تأكد من نجاح التصدير ورفع النسخة المضغوطة المشفّرة (`SSE-B2`) إلى Backblaze B2 قبل المتابعة.
2. **تطبيق التحديث التفاعلي بدون `--force`:**
   ```bash
   npx drizzle-kit push
   ```
3. **مراجعة الأوامر قبل التأكيد:**
   * اقرأ كل أمر `ALTER TABLE` / `CREATE TABLE` يعرضه `drizzle-kit` سطراً بسطر.
   * تأكد من عدم وجود أي `DROP TABLE` أو `DROP COLUMN` أو تقليص طول عمود يؤدي لفقدان بيانات، ثم أكّد التنفيذ يدوياً فقط بعد المراجعة.
4. *(ملاحظة)*: يُسمح باستخدام `--force` حصراً داخل اختبار التكامل الآلي ضد قاعدة مؤقتة يحوي اسمها كلمة `test` عبر المتغير `TEST_DATABASE_URL`.

---

## 2. توثيق المرسِل في لوحة Brevo واختبار الإرسال الحقيقي إلى Gmail

### أ. متطلبات توثيق المرسِل في لوحة Brevo
1. سجّل الدخول إلى لوحة **Brevo** ثم افتح **Settings → Senders, Domains, IPs**.
2. **توثيق النطاق المخصص (مطلوب للإنتاج لتفادي وصول الرسائل إلى Gmail Spam):**
   * من تبويب **Domains** اضغط **Add a domain** وأدخل نطاقك الخاص (لا يمكن توثيق نطاقات مجانية مثل `gmail.com` أو `yahoo.com`).
   * انسخ سجلات DNS التي يوفّرها Brevo وأضفها لدى مزوّد DNS الخاص بك:
     * سجل التحقق (`Brevo code` TXT).
     * سجل التوقيع الرقمي **DKIM** (`mail._domainkey` / سجلات CNAME أو TXT المحددة في اللوحة).
     * سجل **DMARC** على `_dmarc.<yourdomain>` (بداية آمنة: `v=DMARC1; p=none; rua=mailto:postmaster@<yourdomain>`).
   * ارجع للوحة Brevo واضغط **Authenticate** وانتظر حتى تظهر حالة النطاق **Authenticated / Verified**.
   * تأكد من تطابق النطاق في متغير البيئة `MAIL_FROM` مع النطاق الموثّق (Alignment).
3. *(بديل للتجربة الأولية فقط)*: من تبويب **Senders → Add a sender** يمكنك توثيق عنوان بريد فردي عبر رابط التأكيد، لكن الإرسال بدون نطاق موثّق قد يجعل Brevo يرسل عبر `brevosend.com` ويرفع احتمال وصول الرسالة إلى مجلد Spam في Gmail.
4. أنشئ مفتاح API من **Settings → SMTP & API → API Keys → Generate a new API key** واضبط على Render:
   * `BREVO_API_KEY` (المفتاح السري — لا يُطبع ولا يُحفظ في git)
   * `MAIL_FROM` (مثال: `"GITA Platform" <noreply@yourdomain.com>`)
   * `MAIL_DAILY_LIMIT` (اختياري، الافتراضي `200` رسالة يومياً)

### ب. خطوات اختبار إرسال رسالة حقيقية إلى حساب Gmail وفحص Spam
1. جهّز في `.env` المحلي (خارج git): `BREVO_API_KEY` و`MAIL_FROM` و`FRONTEND_URL`.
2. أرسل رسالة استعادة اختبارية إلى حساب Gmail تملكه:
   ```bash
   npx tsx -e "import 'dotenv/config'; import { sendResetEmail } from './server/mailer'; sendResetEmail('YOUR_TEST@gmail.com', 'https://example.invalid/reset-password?token=live-smoke-test').then(console.log);"
   ```
   *(أو اطلب استعادة كلمة المرور عبر الواجهة لحساب اختباري مرتبط ببريدك على Gmail).*
3. **الفحص في Gmail:**
   * تحقق من وصول الرسالة إلى **البريد الوارد (Inbox)** وتحقّق كذلك من مجلد **الرسائل غير المرغوب فيها (Spam)** للتأكد أنها لم تُصنّف Spam.
   * افتح الرسالة ← القائمة (`⋮`) ← **إظهار الرسالة الأصلية (Show original)** وتحقّق من ظهور:
     * `SPF: PASS`
     * `DKIM: PASS`
     * `DMARC: PASS`
4. **الفحص في Brevo:** افتح **Transactional → Logs** وتأكد أن حالة الرسالة `Delivered` بدون أخطاء `Bounce` أو `Blocked`.
