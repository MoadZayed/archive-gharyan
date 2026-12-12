# مصفوفة متغيرات البيئة

جرد من استخدامات الكود المباشرة. أسماء فقط. المتغيرات المستخرجة ديناميكياً أو عبر destructuring تحتاج مراجعة إضافية. القيم المحلية ليست مرجعاً للإنتاج.

للبوابة C اضبط `VITE_API_URL` و`VITE_STORAGE_ORIGIN` في سياق Netlify الخاص بالبيئة، واضبط `VITE_GOOGLE_CLIENT_ID` فقط عند تفعيل Google. القيم الثلاث عامة. يحتاج Render إلى `FRONTEND_URL` و`ALLOWED_ORIGINS` لأصل الواجهة، و`BACKEND_URL` لأصل الخادم، و`GOOGLE_REDIRECT_URI` على أصل الخادم عند تفعيل Google. مفاتيح `JWT_SECRET` و`ADMIN_JWT_SECRET` و`RESET_TOKEN_SECRET` أسرار مستقلة بطول 32 حرفاً على الأقل. `ADMIN_BACKUP_CODE_HASHES` سر في Render ويجب حمايته.

| المتغير | المكان | سري | موجود في القالب | المصدر |
|---|---|---|---|---|
| ADMIN_BACKUP_CODE_HASHES | Render | نعم | نعم | server/auth.ts |
| ADMIN_JWT_SECRET | Render | نعم | نعم | server/auth.ts |
| ADMIN_PASSWORD | Render | نعم | **غير موثق** | server/_core/env.ts |
| ADMIN_PASSWORD_HASH | Render | نعم | نعم | server/routers.ts |
| ADMIN_TOTP_SECRET | Render | نعم | نعم | server/routers.ts |
| ADMIN_USERNAME | Render | لا | نعم | scripts/generate-professor-invites.mjs, server/_core/env.ts, server/routers.ts |
| ALLOWED_ORIGINS | Render | لا | نعم | server/_core/cors.ts |
| ALLOW_EMPTY_DB_CLEANUP | Render | لا | **غير موثق** | server/jobs/cleanOrphans.ts |
| ALLOW_NETLIFY_PREVIEWS | Render | لا | نعم | server/_core/cors.ts |
| B2_APPLICATION_KEY | Render | نعم | نعم | server/storage.ts |
| B2_APPLICATION_KEY_ID | Render | نعم | نعم | server/storage.ts |
| B2_BUCKET_NAME | Render | لا | نعم | scripts/backup-db.mjs, server/_core/fileStorageCleanup.ts, server/jobs/cleanOrphans.ts |
| B2_ENDPOINT | Render | لا | نعم | server/_core/fileStorageCleanup.ts, server/storage.ts |
| B2_REGION | Render | لا | نعم | server/routers.ts, server/storage.ts |
| B2_STORAGE_LIMIT_GB | Render | لا | نعم | server/jobs/cleanOrphans.ts |
| BACKEND_URL | Render | لا | نعم | server/googleAuth.ts |
| BREVO_API_KEY | Render | نعم | نعم | server/mailer.ts |
| BUILT_IN_FORGE_API_KEY | Render | نعم | نعم | server/_core/env.ts, server/_core/llm.ts |
| BUILT_IN_FORGE_API_URL | Render | لا | نعم | server/_core/env.ts, server/_core/llm.ts |
| CONFIRM_PRODUCTION_MIGRATION | Render | لا | **غير موثق** | scripts/apply-migrations.mjs |
| DATABASE_URL | Render | نعم | نعم | scripts/apply-migrations.mjs, scripts/audit-student-ids.mjs, scripts/generate-professor-invites.mjs |
| DEBUG_IP | Render | لا | نعم | server/index.ts |
| DRY_RUN | Render | لا | **غير موثق** | server/jobs/cleanOrphans.ts, server/jobs/cleanRejectedFiles.ts |
| FRONTEND_URL | Render | لا | نعم | server/_core/cors.ts, server/_core/oauth.ts, server/routers.ts |
| GOOGLE_CLIENT_ID | Render | لا | نعم | server/googleAuth.ts |
| GOOGLE_CLIENT_SECRET | Render | نعم | نعم | server/googleAuth.ts |
| GOOGLE_REDIRECT_URI | Render | لا | نعم | server/googleAuth.ts |
| GOOGLE_SERVICE_ACCOUNT_EMAIL | Render عند تفعيل تصدير الطلاب | لا | render.yaml | server/studentExport.ts |
| GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY | Render عند تفعيل تصدير الطلاب | نعم | render.yaml | server/studentExport.ts |
| GOOGLE_SHEET_ID | Render عند تفعيل تصدير الطلاب | لا | render.yaml | server/studentExport.ts |
| GOOGLE_SHEET_RANGE | Render عند تفعيل تصدير الطلاب | لا | render.yaml | server/studentExport.ts |
| JWT_SECRET | Render | نعم | نعم | server/_core/env.ts, server/auth.ts, server/googleAuth.ts |
| MAIL_DAILY_LIMIT | Render | لا | نعم | server/_core/authRateLimit.ts |
| MAIL_FROM | Render | لا | نعم | server/mailer.ts |
| NETLIFY_SITE_NAME | Render | لا | **غير موثق** | server/_core/cors.ts |
| NODE_ENV | Render | لا | نعم | server/_core/cors.ts, server/_core/env.ts, server/_core/llm.ts |
| OAUTH_SERVER_URL | Render | لا | **غير موثق** | server/_core/env.ts |
| OWNER_OPEN_ID | Render | لا | **غير موثق** | server/_core/env.ts |
| PORT | Render | لا | نعم | server/index.ts |
| PROD | يحدده Vite تلقائياً | لا | مدمج | client/src/main.tsx |
| RAILWAY_ENVIRONMENT | Render | لا | **غير موثق** | server/_core/fileStorageCleanup.ts, server/index.ts |
| RAILWAY_STATIC_URL | Render | لا | **غير موثق** | server/_core/env.ts, server/_core/fileStorageCleanup.ts, server/index.ts |
| RESET_TOKEN_SECRET | Render | نعم | نعم | server/auth.ts |
| STAGING_DATABASE_URL | GitHub Actions / جهاز المشغل | نعم | نعم | scripts/apply-migrations.mjs, scripts/restore-db.mjs |
| TEST_RESTORE_DATABASE_URL | GitHub Actions / جهاز المشغل | نعم | نعم | scripts/restore-db.mjs, scripts/verify-backup-restore.mjs |
| VITE_API_URL | Netlify | لا | نعم | server/_core/env.ts |
| VITE_APP_ID | Netlify | لا | **غير موثق** | client/src/const.ts, server/_core/env.ts |
| VITE_FRONTEND_FORGE_API_KEY | Netlify، مفتاح متصفح عام ومقيّد بالأصل فقط عند تفعيل الخريطة | لا | **غير موثق** | client/src/components/Map.tsx |
| VITE_FRONTEND_FORGE_API_URL | Netlify | لا | **غير موثق** | client/src/components/Map.tsx |
| VITE_GOOGLE_CLIENT_ID | Netlify | لا | نعم | client/src/main.tsx |
| VITE_STORAGE_ORIGIN | Netlify، أصل B2 من الرابط الموقع | لا | نعم | vite.config.ts |
| VITE_OAUTH_PORTAL_URL | Netlify | لا | **غير موثق** | client/src/const.ts |
| VITE_OAUTH_SERVER_URL | Netlify | لا | **غير موثق** | client/src/const.ts |

لا تضع أسراراً في VITE_ أو Netlify. FRONTEND_URL وALLOWED_ORIGINS هما أصل الواجهة الفعلي. BACKEND_URL أصل Render الفعلي. VITE_API_URL يحدد API أو يترك فارغاً بعد تفعيل proxy على نفس الأصل فقط.
