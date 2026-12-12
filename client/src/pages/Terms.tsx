import { BRAND } from "@shared/brand";
import { Link } from "wouter";
import Footer from "@/components/Footer";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { TERMS_VERSION } from "@shared/launchPolicy";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

export default function Terms() {
  useDocumentTitle("شروط الاستخدام");
  return <div className="min-h-screen bg-background text-foreground px-4 py-8" dir="rtl">
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex justify-between items-center"><Link href="/" className="underline py-3">الرئيسية</Link><ThemeToggle /></div>
      <h1 className="text-3xl font-bold">شروط الاستخدام</h1>
      <p className="text-sm text-muted-foreground">نسخة {TERMS_VERSION}</p>
      <ul className="list-disc ps-6 space-y-5 leading-8">
        <li>{BRAND.nameAr} للمراجعة وتبادل المواد التعليمية والامتحانات التي أُجريت وانتهت فقط.</li>
        <li>يُمنع استخدام المنصة للغش أو تسريب امتحان جارٍ أو قادم.</li>
        <li>ارفع المواد التي يحق لك مشاركتها، واحترم حقوق أصحاب المحتوى وخصوصية الآخرين.</li>
        <li>يمكن الإبلاغ عن الملفات من صفحة الملف، أو تقديم <Link href="/takedown" className="underline">طلب إزالة</Link> للإدارة.</li>
        <li>للإدارة حق إخفاء المحتوى المخالف ومراجعة الحسابات وتعليقها عند إساءة الاستخدام.</li>
        <li>توضح <Link href="/privacy" className="underline">سياسة الخصوصية</Link> البيانات التي نعالجها وكيف تُستخدم.</li>
      </ul>
      <Link href="/register" className="inline-flex min-h-12 items-center px-5 rounded-xl bg-primary text-primary-foreground">التسجيل</Link>
    </div><Footer />
  </div>;
}
