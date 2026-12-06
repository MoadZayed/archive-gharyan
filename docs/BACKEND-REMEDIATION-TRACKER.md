# سجل تدقيق ومعالجة الباك إند — منصة GITA (`BACKEND-REMEDIATION-TRACKER`)

يوفّر هذا المستند الجرد الكامل لنقاط دخول ومسارات الباك إند، وسجل المشكلات المؤكدة مقابل ما تم التحقق من سلامته أو ما يحتاج قراراً تشغيلياً، وحالة الإصلاح والاختبارات، والترحيلات المطلوبة ومخاطر النشر.

---

## 1. جرد نقاط الدخول والمسارات في الباك إند

### أ. ملخص نقاط الدخول
| الفئة | الملف المسؤول | العدد / الحالة | ملاحظات |
| --- | --- | --- | --- |
| مسارات HTTP / REST | `server/index.ts`، `server/_core/oauth.ts` | **11 مساراً مربوطاً** (+ `/uploads` للتطوير فقط) | تشمل التنزيل، RSS، الصحة، تصدير XLSX للأدمن، Google OIDC، محول tRPC، وSwagger في غير الإنتاج |
| مسارات HTTP يتيمة | `server/_core/storageProxy.ts` | **1 غير مربوط** (`/manus-storage/:key(.*)`) | غير مستدعى في `server/index.ts` |
| إجراءات tRPC (`query` / `mutation`) | `server/routers.ts` + 9 راوترات فرعية | **133 إجراءً مربوطاً** عبر 15 مساحة أسماء | **0 `subscription`** (البث اللحظي عبر `server/ws.ts`)؛ **0 Inbound Webhooks** |
| خادم WebSocket | `server/ws.ts` | **1 خادم مربوط** | يتحقق من `Origin` و`resolveRequestActor` وحد الحجم `64KB` وحد `5` اتصالات للمستخدم وعزل الكلية في `broadcast` |
| المهام الخلفية والنسخ الاحتياطي | `server/worker.ts`، `server/jobs/cleanOrphans.ts`، `scripts/backup-db.mjs` | `worker.ts` نشط؛ `cleanOrphans` و`backup-db` يدويان/CI | `server/jobs/cleanRejectedFiles.ts` غير مربوط/غير مجدول؛ `backup-db.mjs` محدّث ليشمل جدول `fileReports` (24 جدولاً) |
| إعدادات التشغيل | `package.json`، `ecosystem.config.cjs`، `render.yaml`، `netlify.toml` | محدّثة ومطابقة | تم تصحيح `ecosystem.config.cjs` ليشير إلى `server/index.ts` عبر `tsx/esm` |

### ب. مساحات أسماء `appRouter` في `server/routers.ts` (133 إجراءً)
| مساحة الأسماء | المصدر | عدد الإجراءات | الوسائط والصلاحيات | حالة المراجعة |
| --- | --- | --- | --- | --- |
| `system.*` | `server/_core/systemRouter.ts` | 2 (`health`, `notifyOwner`) | `publicProcedure` / `procedures:adminProcedure` | **تم الإصلاح**: نقل `notifyOwner` إلى Admin JWT المعزول وتحديد أطوال الحقول |
| `auth.*` | `server/routers.ts` | 25 | `publicProcedure`, `studentProcedure`, `optionalStudentProcedure` | **تم التحقق والتحصين**: قفل الحسابات (`isAccountLocked`)، TOTP الذري، معالجة `enrolledCourses` بأمان في `auth.me`، منع التتبع الزمني وتحديد المعدل |
| `admin.*` | `server/routers.ts` | 41 | `adminProcedure`, `moderatorProcedure` (+صلاحيات مفصّلة وعزل الكلية) | **تم الإصلاح**: إخفاء الحقول السرية (`passwordHash`/`resetToken`)، تقييد `approveStudent`/`rejectStudent` بـ `pending`، تسجيل مصدر الحذف `deletedByRole`، وحماية الاستعادة. *بقي `bulkUploadFiles` بحاجة لمعرّف رافع نظامي في القاعدة بدل `-1`* |
| `announcements.*` | `server/routers.ts` | 6 | `optionalStudentProcedure`, `moderatorProcedure` (+`can_send_announcements`) | **تم التحقق**: عزل الكلية، حجب إعلانات المشرفين عن الطلاب، فحص Magic Bytes وعدم تكرار `imageKey` |
| `colleges.*` | `server/routers.ts` | 1 (`listActive`) | `publicProcedure` | **سليم** |
| `files.*` | `server/routers.ts` | 20 | `publicProcedure`, `optionalStudentProcedure`, `studentProcedure`, `verifiedProcedure`, `adminProcedure` | **تم الإصلاح**: هوية الزائر `0` بدل `-1`، الفحص التدفقّي لـ SHA-256، منع إرسال الملفات الخاصة لـ `aiJobs`، منع تكرار البلاغات عبر `fileReports`، حفظ مصدر الحذف ومسح الكاش |
| `stats.*` | `server/statsRouter.ts` | 2 (`getLeaderboard`, `getPlatformStats`) | `publicProcedure` | **تم التحقق**: إخفاء `studentID` وعزل لوحة الصدارة بالكلية والاعتماد |
| `students.*` | `server/routers.ts` | 7 | `studentProcedure` | **تم التحقق**: عزل المقررات بالملكية والكلية |
| `notifications.*` | `server/routers/notificationsRouter.ts` | 3 | `studentProcedure` | **مقيّد بالمالك** (ملاحظة منخفضة: معامل `cursor` غير مفعّل حالياً) |
| `collections.*` | `server/routers/collectionsRouter.ts` | 7 | `studentProcedure` | **تم التحقق**: عزل الكلية في `getById`، فحص `evaluateFileAccess` وإسقاط أعمدة آمنة |
| `comments.*` | `server/routers/comments.ts` | 5 | `studentProcedure` | **تم التحقق**: فحص `evaluateFileAccess` وتخزين نص مجرّد |
| `reviews.*` | `server/routers/reviewsRouter.ts` | 3 | `studentProcedure` | **تم التحقق**: فحص `evaluateFileAccess` |
| `citations.*` | `server/routers/citationsRouter.ts` | 2 | `verifiedProcedure` | **تم التحقق**: فرض `verifiedProcedure` و`evaluateFileAccess` وإسقاط آمن وحد `100` |
| `analytics.*` | `server/routers/analyticsRouter.ts` | 2 | `studentProcedure` | **تم التحقق**: قصر `getUserStats` على صاحب الحساب وعزل الكلية |
| `professor.*` | `server/routers/professor.ts` | 7 | `professorProcedure` | **تم الإصلاح**: منع استعادة الملفات المخفية إدارياً/إشرافياً أو مجهولة المصدر، عدم الكتابة فوق مصدر الحذف، وحراسة `ctx.db` |

---

## 2. سجل المشكلات المؤكدة والإصلاحات والاختبارات

| # | المشكلة | الخطورة | الموقع | الحالة | الإصلاح المنفّذ | الاختبار الحامي |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | **هوية الزائر (`studentDbId = -1`) تطابق معرّف المدير والملفات القديمة** | **حرج** | `server/_core/procedures.ts` (`evaluateFileAccess`, `evaluateFileAccessForRequest`) | **تم الإصلاح** | تغيير معرّف الضيف إلى `0` واشتراط `actor.role !== "guest" && actor.studentDbId > 0` لملكية الملف، مع إبقاء الملفات العامة المعتمدة في الكلية الافتراضية متاحة | `remediationMatrix.test.ts` (القسم 1 — مصفوفة 6 أدوار × 5 حالات + مالك `-1` و`0`) |
| 2 | **قبول متزامن لنفس رمز TOTP أو الرمز الاحتياطي للأدمن** | **عالٍ** | `server/auth.ts`، `server/db.ts` (`claimAdminTotpTimeStepAtomically`, `markAdminBackupCodeUsed`) | **تم الإصلاح** | عملية ذرية Compare-And-Set (`CAST(stateValue AS SIGNED) < timeStep`) وفحص `affectedRows === 1` مع قيد `UNIQUE(stateKey)` في `adminAuthState` | `remediationMatrix.test.ts` (القسم 3) + `mysqlIntegration.test.ts` (اختبار #7 ضد MySQL حقيقي) |
| 3 | **استعادة الأستاذ لملف أخفته الإدارة أو المشرف أو قديم مجهول المصدر** | **عالٍ** | `drizzle/schema.ts`، `server/_core/procedures.ts` (`evaluateFileRestorePolicy`)، `server/db.ts`، `server/routers.ts`، `server/routers/professor.ts` | **تم الإصلاح** | إضافة `deletedBy`, `deletedByRole`, `deletionReason` (ترحيل `0014`)، ومنع غير المدير من استعادة ما حذفه المدير أو البيانات القديمة مجهولة المصدر (`deletedByRole IS NULL`)، ومنع الأستاذ/الطالب من استعادة ما حذفه المشرف | `remediationMatrix.test.ts` (القسم 2) + `mysqlIntegration.test.ts` (اختبار #8) |
| 4 | **إغراق عدّاد البلاغات (`files.report`) لحجب الملفات العامة** | **عالٍ** | `drizzle/schema.ts` (`fileReports`)، `server/db.ts` (`reportAcademicFileByStudent`)، `server/_core/authRateLimit.ts`، `server/routers.ts` | **تم الإصلاح** | جدول `fileReports` بقيد فريد `(fileId, studentId)` داخل معاملة ذرية، واشتراط `verifiedProcedure` و`evaluateFileAccess` ومنع الإبلاغ الذاتي، وحد معدل `15/15m` لكل مستخدم | `mysqlIntegration.test.ts` (اختبار #8 — طلبات متزامنة ومكررة) |
| 5 | **استهلاك ذاكرة كامل الملف في `files.finalizeUpload` للـ PDF والصور** | **عالٍ** | `server/storage.ts` (`consumeStreamForHashAndHeader`, `storageInspectObjectStream`)، `server/routers.ts` | **تم الإصلاح** | حساب SHA-256 وفحص أول `4100` بايت تدفقياً (~64KB RAM) للـ PDF والصور حتى 50MB مع إبقاء فحص Office الكامل ضمن سقف `<15MB` وتمرير `expiresIn` الفعلي للروابط الموقعة | `remediationMatrix.test.ts` (القسم 4) |
| 6 | **مخاطر التداخل والذاكرة والخصوصية والردود غير المقيّدة في `worker.ts`** | **عالٍ** | `server/worker.ts`، `server/routers.ts` | **تم الإصلاح** | قفل منع تداخل `isProcessingJob`، حجز ذري `affectedRows === 1` مع تجديد القفل كل 90 ثانية ومهلة 5 دقائق، منع إرسال الملفات الخاصة/المحذوفة/المرفوضة، سقف 15MB للـ PDF ومهلة شبكة 25s، وتحقق Zod صارم قبل الحفظ دون تسجيل النصوص | `remediationMatrix.test.ts` (القسم 5) + `mysqlIntegration.test.ts` (اختبار #8) |
| 7 | **عنوان افتراضي مخفي (`forge.manus.im`) و`max_tokens: 32768` وبلا مهلة في `llm.ts`** | **عالٍ** | `server/_core/llm.ts` | **تم الإصلاح** | حذف العنوان الافتراضي وإفشال الطلب فوراً عند نقص `BUILT_IN_FORGE_API_URL` أو `BUILT_IN_FORGE_API_KEY`، اشتراط HTTPS، سقف `max_tokens <= 4096`، مهلة `AbortSignal.timeout`، وتنقية رسائل الخطأ من المفاتيح | `remediationMatrix.test.ts` (القسم 5) |
| 8 | **مسار خادم خاطئ في `ecosystem.config.cjs`** | **عالٍ** | `ecosystem.config.cjs` | **تم الإصلاح** | تصحيح `script` إلى `server/index.ts` مع `node --import tsx/esm` المتوافق مع `tsx` المثبّت | `remediationMatrix.test.ts` (القسم 5) |
| 9 | **ضعف حارس قاعدة بيانات الاختبار (`TEST_DATABASE_URL`)** | **متوسط/عالٍ** | `server/__tests__/mysqlIntegration.test.ts` | **تم الإصلاح** | رفض الأسماء المضللة (`contest`, `prod_test`)، رفض التطابق مع `DATABASE_URL`، رفض أي مضيف خارجي دون `ALLOW_REMOTE_TEST_DB=true` صراحةً، وعدم طباعة كلمات المرور أو الروابط | `mysqlIntegration.test.ts` (`TEST_DATABASE_URL safety guard`) |
| 10 | **فجوة مصادقة `system.notifyOwner`، وSwagger في الإنتاج، وCSWSH في WebSocket، والمسافات الزائدة** | **متوسط/منخفض** | `systemRouter.ts`، `server/index.ts`، `server/ws.ts`، 4 ملفات واجهة | **تم الإصلاح** | ربط `notifyOwner` بـ `procedures:adminProcedure`، قصر `/api/docs` على غير الإنتاج وتنقية أخطاء 500، إضافة فحص `Origin` و`maxPayload` لـ `ws.ts`، وإزالة المسافات الزائدة من الأسطر الـ 7 المعدّلة | `npm run check` + `git diff --check` |

### ملاحظات موثّقة لم تُغيَّر معمارياً (تحتاج قراراً أو ترحيلاً مستقلاً لاحقاً)
1. **`admin.bulkUploadFiles` (`server/routers.ts`):** يستخدم `uploadedByStudentID = -1` عند استدعائه من المدير العام (لأن المدير العام في البيئة لا يملك صفاً في جدول `students` المرتبط بقيد مفتاح أجنبي `NOT NULL`). يتطلب إما إنشاء حساب نظام ثابت في جدول `students` أو جعل `uploadedByStudentID` يقبل `NULL` في ترحيل مستقل إذا تقررت الحاجة للرفع الجماعي الإداري.
2. **الوحدات اليتيمة من القالب الأصلي (`storageProxy.ts`, `voiceTranscription.ts`, `map.ts`, `imageGeneration.ts`, `dataApi.ts`, `cleanRejectedFiles.ts`):** محفوظة دون حذف التزاماً بعدم حذف ملفات المستودع، وهي **غير مربوطة** بأي مسار تشغيلي.
3. **إعدادات البيئة الحية (TiDB Timezone / Render Free Spin-Down):** تحتاج تحققاً على بيئة الاختبار قبل الإنتاج (انظر القسم 4).

---

## 3. الترحيلات المطلوبة وخطوات النشر والتراجع الآمن

### أ. قائمة الترحيلات التراكمية غير المطبقة على الإنتاج
1. [0010_multi_college_expand.sql](file:///C:/Users/dell/Downloads/it/drizzle/migrations/0010_multi_college_expand.sql) — تأسيس جدول `colleges` وإضافة `collegeId` افتراضياً `1`.
2. [0012_announcement_presentation.sql](file:///C:/Users/dell/Downloads/it/drizzle/migrations/0012_announcement_presentation.sql) — إضافة `tone` و`sticker` لجدول `announcements`.
3. [0013_announcement_image.sql](file:///C:/Users/dell/Downloads/it/drizzle/migrations/0013_announcement_image.sql) — إضافة `imageKey` لجدول `announcements`.
4. **[جديد] [0014_deletion_source_and_file_reports.sql](file:///C:/Users/dell/Downloads/it/drizzle/migrations/0014_deletion_source_and_file_reports.sql)** — إضافة `deletedBy`, `deletedByRole`, `deletionReason` لجدول `academicFiles` وإنشاء جدول `fileReports` بقيد فريد `(fileId, studentId)`.
*(ملاحظة: [0011_multi_college_contract_optional.sql](file:///C:/Users/dell/Downloads/it/drizzle/migrations/0011_multi_college_contract_optional.sql) اختياري ومؤجّل لحين إضافة كلية ثانية فعلياً).*

### ب. خطوات التطبيق الآمن (Staging أولاً ثم الإنتاج)
1. **أخذ نسخة احتياطية كاملة ومشفّرة والتحقق منها:**
   ```bash
   node --env-file=.env scripts/backup-db.mjs
   ```
2. **التجربة على قاعدة Staging / اختبار معزولة:**
   - طبّق ملفات SQL بالترتيب: `0010` ← `0012` ← `0013` ← `0014` (**لا تستخدم `drizzle-kit push --force` على الإنتاج**).
   - انشر الخادم على بيئة Staging وتحقق من `/api/health`، وتسجيل الدخول، والرفع التدفقّي، والإخفاء المؤقت والاستعادة، والإبلاغ عن ملف.
3. **التطبيق على الإنتاج:**
   - جميع التعديلات في `0014` إضافية بالكامل (`NULL` columns + جدول جديد)، لذا يمكن تطبيق SQL أولاً بأمان تام قبل تشغيل النسخة الجديدة من الخادم دون فترة توقف.
4. **التراجع الآمن (Rollback) عن `0014` عند الطوارئ (فقط بعد إرجاع كود الخادم للنسخة السابقة والتأكد من خلو `fileReports` من بيانات لازمة):**
   ```sql
   DROP TABLE IF EXISTS `fileReports`;
   ALTER TABLE `academicFiles`
     DROP FOREIGN KEY `academicFiles_deletedBy_fk`,
     DROP COLUMN `deletionReason`,
     DROP COLUMN `deletedByRole`,
     DROP COLUMN `deletedBy`;
   ```

---

## 4. مخاطر النشر والنقاط التي تتطلب تدخلاً يدوياً

1. **متغيرات البيئة للذكاء الاصطناعي (`BUILT_IN_FORGE_API_URL` و`BUILT_IN_FORGE_API_KEY`):**
   - بعد إزالة العنوان الافتراضي المخفي (`forge.manus.im`)، إذا كنت تستخدم تلخيص الملفات بالذكاء الاصطناعي في الإنتاج يجب ضبط كلا المتغيرين صراحةً برابط `https://`. إذا لم يُضبطا، سيبقى الخادم يعمل بشكل طبيعي ويتوقف عامل الذكاء الاصطناعي بهدوء دون إرسال أي بيانات للخارج.
2. **حدود الذاكرة والخمول على Render Free (`512 MB`):**
   - الفحص التدفقّي الجديد خفّض استهلاك الذاكرة لرفع PDF/الصور إلى أدنى حد، وسقف `worker.ts` بات `15 MB`، لكن خطة Render المجانية توقف الخادم عند الخمول وتصفّر عدّادات Rate Limit في الذاكرة عند كل إقلاع بارد.
3. **تطبيق الترحيلات يدوياً:**
   - لم يُنفَّذ أي ترحيل على قاعدة الإنتاج التزاماً بقواعد الأمان؛ يجب تطبيق الترحيلات يدوياً وفق الترتيب في القسم 3 قبل نشر تحديث الخادم.
