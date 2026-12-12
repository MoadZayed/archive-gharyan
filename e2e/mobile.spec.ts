import { test, expect, type Page } from '@playwright/test';
import superjson from 'superjson';
import { SEMESTER_COURSE_GROUPS } from '../shared/libraryCatalog';
const course = SEMESTER_COURSE_GROUPS[0].courses[0];

// UI contracts are mocked; real transactions and auth are tested separately against MySQL/HTTP.
async function fixture(page: Page, mode: string, admin = false) {
  await page.addInitScript(({mode}) => localStorage.setItem('gita-mode-v2', mode), {mode});
  let contact = '';
  let student: any = null;
  let selected = false;
  const book = {id:course.code,code:course.code,name:course.name,semester:'1',doctorName:null,totalFilesCount:1,reviewedCount:0,unopenedCount:1,hasNew:true,progressPercent:0};
  const file = {id:1,fileName:'ملخص تجريبي',rawFileName:'local-fixture.pdf',fileType:'summary',subject:course.name,year:2025,fileSize:32,fileUrl:'/local-fixture.pdf',mimeType:'application/pdf',views:0,downloads:0,source:'student',uploaderRole:'student',kind:'file',youtubeId:null,professorNote:null,professorNoteVersion:0,seenNoteVersion:0,doctorDisplayBadge:null,uploadedByStudentID:2,isViewed:false,isReviewed:false,isFavorite:false,createdAt:new Date().toISOString()};
  await page.route('**/local-fixture.pdf', route => route.fulfill({contentType:'application/pdf',headers:{'Content-Disposition':'attachment; filename="local-fixture.pdf"'},body:'%PDF-1.4\n% Local download fixture\n%%EOF'}));
  let pending = Array.from({length: 600}, (_, i) => ({id:i+1, fullName:`طالب تجريبي ${i+1}`, studentID:String(100000+i), createdAt:new Date(), registrationStatus:'pending'}));
  const calls: Array<{name:string; input:any}> = [];
  await page.route('**/api/trpc/**', async route => {
    const url = new URL(route.request().url());
    const names = url.pathname.split('/api/trpc/')[1].split(',');
    const raw = route.request().method() === 'POST' ? route.request().postDataJSON() : JSON.parse(url.searchParams.get('input') || '{}');
    const results = names.map((name, i) => {
      const input = raw?.[i]?.json;
      calls.push({name,input});
      let data: any = [];
      if (name === 'auth.me') data = admin ? {id:-1,isAdmin:true,role:'admin',fullName:'Test Admin'} : student;
      if (name === 'auth.registerStudent') data = {success:true};
      if (name === 'auth.loginStudent') { student = {id:1,studentDbId:1,studentID:input.studentID,fullName:'طالب تجربة الجوال',role:'student',isAdmin:false,registrationStatus:'pending',verificationStatus:'PENDING',onboardingCompleted:selected}; data = {success:true,token:'isolated-ui-test',student}; }
      if (name === 'library.getOverview') data = {subjects:selected ? [book] : [],lastViewedFile:null};
      if (name === 'library.updateMySubjects') { selected = true; if(student) student.onboardingCompleted = true; data = {success:true}; }
      if (name === 'library.getSubjectContent') data = {subject:book,fromDoctor:[],summariesAndSheets:[file],examsByYear:[],curriculum:[],availableYears:[2025],availableDoctors:[],progress:{totalFilesCount:1,reviewedCount:0,unopenedCount:1,progressPercent:0}};
      if (name === 'files.download') data = {url:'/local-fixture.pdf',fileName:'local-fixture.pdf',shouldShowProfessorNote:false};
      if (name === 'launch.getSupport') data = {contact};
      if (name === 'stats.getPlatformStats') data = {students: 27, files: 43};
      if (name === 'launch.setSupport') { contact = input.contact; data = {success:true}; }
      if (name === 'admin.getPendingStudents') data = pending;
      if (name === 'launch.reviewStudents') { const ids = input.ids; pending = pending.filter(s => !ids.includes(s.id)); data = {changedIds:ids,skipped:0}; }
      if (name === 'admin.getDashboardStats') data = {students:600,files:0,comments:0};
      if (name === 'admin.getSystemStats') data = {dailyUploads:[],topSubjects:[],totalStorageBytes:0,totalFiles:0};
      if (name === 'settings.getExamPolicy') data = {collegeId:1,currentAcademicYear:'2026-2027',currentTerm:'Fall',allowCurrentTermExams:false,trustedUploaderThreshold:5};
      return {result:{data:superjson.serialize(data)}};
    });
    await route.fulfill({json: results});
  });
  return calls;
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
}

for (const mode of ['light','dark']) {
  test(`${mode}: mobile terms, consent and contact`, async ({page}) => {
    await fixture(page, mode);
    await page.goto('/');
    await expect(page.getByRole('heading', {name: /منصة طالب/})).toBeVisible();
    await expect(page.getByText('27 طالب معتمد')).toBeVisible();
    await expect(page.getByText('43 ملف منشور')).toBeVisible();
    await noOverflow(page);
    for (const path of ['/terms','/privacy','/contact','/register','/login']) {
      await page.goto(path);
      await expect(page.locator('main, h1, h2').first()).toBeVisible();
      await page.waitForFunction(() => {
        const heading = document.querySelector('h1,h2');
        if (!heading) return false;
        for (let node: Element | null = heading; node; node = node.parentElement) if (Number(getComputedStyle(node).opacity) < 0.99) return false;
        return true;
      });
      await noOverflow(page);
      await page.screenshot({path:`test-results/mobile-${mode}-${path.slice(1)}.png`,fullPage:true});
    }
    await page.goto('/register');
    const submit = page.locator('button[type=submit]');
    await expect(submit).toBeDisabled();
    await page.locator('#terms-consent').check();
    await expect(submit).toBeEnabled();
    await expect(page.getByRole('link',{name:'شروط الاستخدام'}).first()).toHaveAttribute('href','/terms');
    await page.goto('/contact');
    await expect(page.getByText('وسيلة التواصل لم تُحدد بعد.',{exact:false})).toBeVisible();
  });

  test(`${mode}: pending student registration, subject selection and local download`, async ({page}) => {
    const calls = await fixture(page, mode);
    await page.goto('/register');
    await page.locator('form input').nth(0).fill('طالب تجربة الجوال');
    await page.getByPlaceholder('01234567').fill('01234567');
    await page.getByPlaceholder('example@gu.edu.ly').fill('mobile@example.invalid');
    await page.getByPlaceholder('8 أحرف على الأقل').fill('LocalTestOnly123!');
    await page.locator('#terms-consent').check();
    await page.locator('button[type=submit]').click();
    await expect(page).toHaveURL(/library/);
    await expect(page.getByText('حسابك قيد المراجعة.',{exact:false}).first()).toBeVisible();
    expect(calls.find(c => c.name === 'auth.registerStudent')?.input.termsAccepted).toBe(true);
    await page.getByRole('button',{name:/تعديل موادي/}).click();
    await page.getByRole('dialog').getByRole('button',{name:new RegExp(course.name)}).click();
    await page.getByRole('button',{name:'حفظ التعديلات',exact:true}).click();
    await page.getByRole('button',{name:`فتح كتاب مادة ${course.name}`}).click();
    await expect(page.getByText('ملخص تجريبي',{exact:true})).toBeVisible();
    await noOverflow(page);
    await page.screenshot({path:`test-results/mobile-${mode}-student-subject.png`,fullPage:true});
    const downloadEvent = page.waitForEvent('download');
    await page.getByRole('button',{name:/تنزيل/}).click();
    expect((await downloadEvent).suggestedFilename()).toBe('local-fixture.pdf');
    expect(calls.filter(c => c.name === 'files.download')).toHaveLength(1);
  });

  test(`${mode}: mobile bulk review and configurable support`, async ({page}) => {
    const calls = await fixture(page, mode, true);
    await page.goto('/admin');
    await page.getByRole('button',{name:'طلبات التسجيل',exact:true}).click();
    await expect(page.getByRole('heading',{name:'طلبات التسجيل المعلّقة (600)'})).toBeVisible();
    await page.getByRole('button',{name:'تحديد النتائج (حتى 600)'}).click();
    await expect(page.getByText('المحدد 600',{exact:true})).toBeVisible();
    await page.getByLabel('البحث باسم الطالب أو رقم القيد').fill('100001');
    await expect(page.getByText('المحدد 0',{exact:true})).toBeVisible();
    await page.getByLabel('البحث باسم الطالب أو رقم القيد').fill('');
    await page.getByRole('button',{name:'تحديد النتائج (حتى 600)'}).click();
    await page.getByRole('button',{name:'رفض المحدد',exact:true}).click();
    await expect(page.getByRole('button',{name:'تأكيد',exact:true})).toBeDisabled();
    await page.getByRole('button',{name:'إلغاء',exact:true}).click();
    await page.getByRole('button',{name:'اعتماد المحدد',exact:true}).click();
    await noOverflow(page);
    await page.screenshot({path:`test-results/mobile-${mode}-bulk.png`,fullPage:true});
    await page.getByRole('button',{name:'تأكيد',exact:true}).click();
    await expect(page.getByText('تمت معالجة 600 طلب.',{exact:false})).toBeVisible();
    expect(calls.filter(c => c.name === 'launch.reviewStudents')).toHaveLength(1);
    await page.getByRole('button',{name:'سياسة الامتحانات',exact:true}).click();
    await page.getByLabel('رابط واتساب أو تلغرام أو بريد').fill('mailto:support@example.org');
    await page.getByRole('button',{name:'حفظ وسيلة التواصل',exact:true}).click();
    await expect(page.getByText('تم حفظ وسيلة التواصل',{exact:true})).toBeVisible();
    await noOverflow(page);
    await page.goto('/contact');
    await expect(page.getByRole('link',{name:'تواصل مع إدارة المنصة'})).toHaveAttribute('href','mailto:support@example.org');
  });
}
