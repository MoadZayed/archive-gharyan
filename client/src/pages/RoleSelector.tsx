import { useLocation } from "wouter";
import {
  ArrowLeft,
  BookOpen,
  Check,
  GraduationCap,
  Timer,
} from "lucide-react";
import { BRAND } from "@shared/brand";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import {
  m,
  MOTION_DURATION,
  MOTION_EASE,
  slideVariants,
  useReducedMotion,
} from "@/lib/motion";

export default function RoleSelector() {
  const [, navigate] = useLocation();
  const prefersReduced = Boolean(useReducedMotion());

  useDocumentTitle("اختيار البوابة");

  return (
    <div
      className="min-h-screen flex flex-col relative overflow-x-hidden"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <PublicHeader />

      <main className="flex-1 flex flex-col items-center justify-center py-10 md:py-14 px-4">
        <div className="w-full max-w-4xl space-y-8">
          <div className="text-center space-y-2.5">
            <span
              className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold border"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              {BRAND.nameAr} — كلية تقنية المعلومات غريان
            </span>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold mb-0">
              اختر بوابتك الأكاديمية للبدء
            </h1>
            <p
              className="text-sm sm:text-base font-medium max-w-xl mx-auto mb-0"
              style={{ color: "var(--text-muted)" }}
            >
              حدّد صفتك في الكلية لإنشاء حسابك والوصول إلى المقررات ورفّ المكتبة
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Student Portal Card */}
            <m.button
              type="button"
              initial={prefersReduced ? false : "hidden"}
              animate="visible"
              variants={slideVariants}
              transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE }}
              whileHover={prefersReduced ? undefined : { y: -4 }}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              onClick={() => navigate("/register?role=student")}
              className="group rounded-3xl border-2 p-7 text-right shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              style={{
                backgroundColor: "var(--taleb-section-tint)",
                borderColor: "var(--accent-primary)",
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="h-13 w-13 rounded-2xl flex items-center justify-center text-white shadow-sm"
                    style={{ background: "var(--button-gradient)" }}
                  >
                    <GraduationCap className="h-6 w-6" />
                  </div>
                  <span
                    className="px-3 py-1 rounded-full text-xs font-bold text-white"
                    style={{ background: "var(--button-gradient)" }}
                  >
                    حساب الطلبة
                  </span>
                </div>

                <div>
                  <h2 className="text-2xl font-bold mb-1">طالب جامعي</h2>
                  <p
                    className="text-sm font-medium mb-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    التسجيل برقم القيد الجامعي (8 أرقام) أو عبر Google
                  </p>
                </div>

                <ul
                  className="space-y-2 text-xs sm:text-sm font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {[
                    "رفّ مكتبتي لمتابعة حتى 6 مواد دراسية",
                    "معاينة وتحميل المحاضرات والامتحانات السابقة",
                    "مؤقت بومودورو مدمج ولوحة صدارة المساهمين",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#00adef]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <span
                className="inline-flex items-center justify-between w-full pt-4 border-t text-sm font-bold"
                style={{
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <span>متابعة كطالب</span>
                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              </span>
            </m.button>

            {/* Professor Portal Card */}
            <m.button
              type="button"
              initial={prefersReduced ? false : "hidden"}
              animate="visible"
              variants={slideVariants}
              transition={{
                duration: MOTION_DURATION.base,
                ease: MOTION_EASE,
                delay: prefersReduced ? 0 : 0.04,
              }}
              whileHover={prefersReduced ? undefined : { y: -4 }}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              onClick={() => navigate("/register?role=professor")}
              className="group rounded-3xl border p-7 text-right shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between gap-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="h-13 w-13 rounded-2xl flex items-center justify-center border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    <BookOpen className="h-6 w-6" />
                  </div>
                  <span
                    className="px-3 py-1 rounded-full text-xs font-bold border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    هيئة التدريس
                  </span>
                </div>

                <div>
                  <h2 className="text-2xl font-bold mb-1">أستاذ المقرر</h2>
                  <p
                    className="text-sm font-medium mb-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    التسجيل الرسمي لمرة واحدة باستخدام كود دعوة الإدارة
                  </p>
                </div>

                <ul
                  className="space-y-2 text-xs sm:text-sm font-medium"
                  style={{ color: "var(--text-secondary)" }}
                >
                  {[
                    "نشر المحاضرات الرسمية والمحاضرات المرئية",
                    "إرفاق توجيهات تظهر للطلبة قبل تنزيل الملف",
                    "متابعة وإدارة كافة المنشورات الخاصة بموادك",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#0284c7]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <span
                className="inline-flex items-center justify-between w-full pt-4 border-t text-sm font-bold"
                style={{
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <span>متابعة كعضو هيئة تدريس</span>
                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              </span>
            </m.button>
          </div>

          {/* Quick Bottom Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2 text-sm font-bold">
            <button
              type="button"
              onClick={() => navigate("/login")}
              className="px-5 py-2.5 rounded-xl border transition-colors"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--text-primary)",
              }}
            >
              لديك حساب بالفعل؟ تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => navigate("/study-now")}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border transition-colors"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              <Timer className="h-4 w-4" />
              <span>جرّب فضاء المذاكرة بدون حساب</span>
            </button>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
