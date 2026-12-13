import { BRAND } from "@shared/brand";
import { Link } from "wouter";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { TERMS_VERSION } from "@shared/launchPolicy";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { CheckCircle2, FileText, ShieldCheck } from "lucide-react";

const TERMS_ITEMS = [
  `${BRAND.nameAr} مخصصة للمراجعة الأكاديمية وتبادل المواد التعليمية والامتحانات التي أُجريت وانتهت فقط.`,
  "يُمنع منعاً باتاً استخدام المنصة للغش أو تسريب أي امتحان جارٍ أو قادم.",
  "ارفع المواد والملخصات التي يحق لك مشاركتها فقط، مع احترام حقوق الأساتذة وأصحاب المحتوى وخصوصية الآخرين.",
  "للإدارة حق إخفاء المحتوى المخالف ومراجعة الحسابات وتعليقها عند إساءة الاستخدام أو مخالفة اللوائح الجامعية.",
];

export default function Terms() {
  useDocumentTitle("شروط الاستخدام");

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <PublicHeader />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 md:px-8 py-8 md:py-12">
        <Card
          className="border shadow-sm rounded-3xl overflow-hidden"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
        >
          <CardHeader
            className="p-6 sm:p-9 text-center border-b"
            style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
          >
            <div
              className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4 text-white shadow-md"
              style={{ background: "var(--button-gradient)" }}
            >
              <FileText className="w-7 h-7" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-1">شروط الاستخدام</h1>
            <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
              نسخة {TERMS_VERSION} • {BRAND.nameAr}
            </p>
          </CardHeader>

          <CardContent className="p-6 sm:p-9 space-y-6">
            <ul className="space-y-4">
              {TERMS_ITEMS.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 p-4 rounded-2xl border leading-relaxed text-sm sm:text-base font-medium"
                  style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
                >
                  <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0 text-[#00adef]" />
                  <span>{item}</span>
                </li>
              ))}

              <li
                className="flex items-start gap-3 p-4 rounded-2xl border leading-relaxed text-sm sm:text-base font-medium"
                style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-color)" }}
              >
                <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0 text-[#0284c7]" />
                <span>
                  يمكن الإبلاغ عن أي ملف من داخل الأرشيف، أو تقديم{" "}
                  <Link href="/takedown" className="underline font-bold" style={{ color: "var(--accent-primary)" }}>
                    طلب إزالة
                  </Link>{" "}
                  مباشر للإدارة، كما توضح{" "}
                  <Link href="/privacy" className="underline font-bold" style={{ color: "var(--accent-primary)" }}>
                    سياسة الخصوصية
                  </Link>{" "}
                  البيانات التي نعالجها وكيف تُحمى.
                </span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <Link
                href="/register"
                className="inline-flex min-h-12 items-center justify-center px-6 rounded-2xl font-bold text-white shadow-sm"
                style={{ background: "var(--button-gradient)" }}
              >
                المتابعة إلى التسجيل
              </Link>
              <Link
                href="/"
                className="inline-flex min-h-12 items-center justify-center px-5 rounded-2xl font-bold border"
                style={{ borderColor: "var(--border-color)", color: "var(--text-secondary)" }}
              >
                العودة للرئيسية
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>

      <Footer />
    </div>
  );
}
