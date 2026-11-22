# تحذير هام — ملفات SQL المؤرشفة (`drizzle/legacy/`)

> [!CAUTION]
> **لا تقم بتشغيل أي ملف SQL داخل هذا المجلد على قاعدة بيانات الإنتاج أو التجربة!**
> * المصدر الوحيد المعتمد لمخطط قاعدة البيانات في هذا المشروع هو [drizzle/schema.ts](../schema.ts) ويُطبّق عبر `npx drizzle-kit push`.
> * يحتوي الملف [`0008_massive_backend_overhaul.sql`](./0008_massive_backend_overhaul.sql) على تعليمة مدمرة (`DROP TABLE IF EXISTS notifications;`) تؤدي إلى **حذف جدول الإشعارات وجميع بياناته نهائياً** عند تشغيلها.
> * الملفات هنا محفوظة للأرشفة التاريخية والمراجعة فقط.
