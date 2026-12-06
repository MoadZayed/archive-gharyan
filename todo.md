# منصة كلية آي تي غريان - Project TODO

## Phase 1: Database & Backend
- [x] Create Student table with studentID, password, name, email fields
- [x] Create File table with file metadata (name, type, subject, year, uploadedBy, createdAt, etc.)
- [x] Implement student registration endpoint
- [x] Implement student login endpoint with JWT authentication
- [x] Implement file upload endpoint with metadata
- [x] Implement file deletion endpoint (owner-only)
- [x] Implement file metadata update endpoint (owner-only)
- [x] Implement file listing endpoint with filters
- [x] Implement file search endpoint

## Phase 2: Frontend - Authentication & Layout
- [x] Setup RTL layout globally (dir="rtl", text-align: right)
- [x] Create 3D animated background (Vanta.js or Three.js)
- [x] Design and implement login page (Arabic, RTL, glassmorphism)
- [x] Design and implement registration page (Arabic, RTL, glassmorphism)
- [x] Create main navigation bar with platform name
- [x] Implement authentication context and hooks
- [x] Create protected route wrapper

## Phase 3: Frontend - File Management
- [x] Create file upload form with metadata fields
- [x] Implement file upload UI with progress indicator
- [x] Create file listing page with grid/table view
- [x] Implement file search functionality
- [x] Implement file filters (type, subject, year)
- [ ] Create file detail/preview modal
- [x] Implement file download functionality
- [x] Implement file delete button (owner-only)
- [x] Implement file metadata edit form (owner-only)

## Phase 4: Frontend - Design & Polish
- [x] Apply glassmorphism styling to all cards
- [x] Add glowing effects and depth shadows
- [x] Implement smooth animations and transitions
- [x] Ensure platform name appears consistently
- [x] Test RTL layout on all pages
- [x] Verify Arabic text rendering
- [x] Add loading states and error messages (Arabic)
- [ ] Optimize mobile responsiveness

## Phase 5: Testing & Deployment
- [ ] Test student registration flow
- [ ] Test login/logout functionality
- [ ] Test file upload with various file types
- [ ] Test file ownership and permissions
- [ ] Test file search and filtering
- [ ] Test RTL layout across browsers
- [ ] Performance testing
- [ ] Security review
- [ ] Deploy to production

## خطة العمل القادمة — الأولويات المتبقية

> هذه المهام لم تُنفذ بعد. لم يتم ربط Netlify بالإنتاج، ولم تُطبق ترحيلات على قاعدة الإنتاج.

### 1. تجهيز النشر الآمن
- [ ] مراجعة التعديلات الحالية ثم إعادة تشغيل `npm run check` و`npm test` و`npm run build` قبل رفعها إلى GitHub.
- [ ] رفع التعديلات إلى فرع مراجعة، وربط Netlify بمستودع GitHub مع اعتماد الفرع الرئيسي للإنتاج.
- [ ] تفعيل Deploy Previews لطلبات الدمج؛ لا تُنشر تعديلات فرع العمل للطلاب مباشرة.
- [ ] تحديد عنوان API الإنتاجي وبيئة Staging منفصلة قبل ضبط `VITE_API_URL`.
- [ ] تحديد نطاق Netlify الإنتاجي وإضافته إلى CORS و`FRONTEND_URL` وإعدادات Google OAuth وCORS الخاص بـ B2.

### 2. التأكد من الدخول والملفات على Staging
- [ ] اختبار تسجيل ودخول الطالب والأستاذ والمدير، وتسجيل الخروج واستعادة كلمة المرور.
- [ ] اختبار رفع ملف ومعاينته وتنزيله، والتحقق من أن الملف الخاص يبقى خاصاً.
- [ ] إصلاح أي مشكلة تظهر في Netlify Preview قبل دمجها إلى فرع الإنتاج.

### 3. اختيار استضافة API الدائمة ومراقبة الحصص
- [ ] حسم مكان تشغيل Express وWebSocket وAI Worker؛ Render Free قد ينام عند الخمول ولا يضمن دخولاً سريعاً.
- [ ] قياس استهلاك TiDB وB2 وضبط تنبيهات قبل الوصول إلى الحدود المجانية.
- [ ] تنفيذ نسخة احتياطية واستعادة تجريبية دورية، والتأكد من بقاء نسخ قاعدة البيانات منفصلة عن ملفات الطلاب.

### 4. تفعيل تعدد الكليات بأمان
- [ ] مراجعة ترحيل `0010_multi_college_expand.sql` وتطبيقه أولاً على قاعدة Staging بعد استعادة نسخة احتياطية.
- [ ] التحقق من عزل بيانات كلية تقنية المعلومات وعدم ظهور بيانات كلية لمستخدم من كلية أخرى.
- [ ] بعد نجاح Staging والموافقة على نشر الإنتاج: أخذ نسخة احتياطية جديدة ثم تطبيق ترحيل 0010 على الإنتاج.
- [ ] عدم تطبيق `0011_multi_college_contract_optional.sql` إلا عند إضافة كلية ثانية والحاجة لتكرار أرقام القيد بين الكليات.

### 5. النشر للطلاب
- [ ] دمج التغييرات المعتمدة إلى فرع الإنتاج بعد نجاح الفحوصات والاختبارات.
- [ ] تجربة تسجيل الدخول والرفع على النطاق الرسمي بعد النشر، والتأكد من إمكانية الرجوع إلى آخر نشر ناجح.
