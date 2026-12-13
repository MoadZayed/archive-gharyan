import { useEffect, useMemo, useState } from "react";
import { BRAND } from "@shared/brand";
import { SEMESTER_COURSE_GROUPS, ALL_CATALOG_COURSES, normalizeArabicTextForMatch } from "@shared/libraryCatalog";
import { useLocation } from "wouter";
import {
  ArrowLeft,
  BookOpen,
  Calculator,
  Check,
  FileCheck2,
  FileText,
  GraduationCap,
  Layers,
  Library,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Wifi,
  X,
} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatArabicError } from "@/lib/utils";

const PLATFORM_FEATURES = [
  {
    icon: Library,
    title: "رفّ مكتبتي الذكي",
    tag: "تنظيم فصلك الدراسي",
    desc: "اختر حتى 6 مواد لفصلك الحالي في رفّ كتب خاص بك مع متابعة نسبة مراجعتك لكل مقرر.",
    color: "#00adef",
    href: "/choose-role",
  },
  {
    icon: FileCheck2,
    title: "امتحانات سابقة مصنّفة",
    tag: "أرشيف السنوات السابقة",
    desc: "امتحانات نصفية ونهائية منتهية ومعتمدة، مرتبة حسب السنة الدراسية وأستاذ المقرر.",
    color: "#15539e",
    href: "#catalog",
  },
  {
    icon: GraduationCap,
    title: "محاضرات وتوجيهات الأساتذة",
    tag: "محتوى رسمي موثوق",
    desc: "شرائح المحاضرات والملاحظات الإرشادية المنشورة مباشرة من أعضاء هيئة التدريس بالكلية.",
    color: "#0284c7",
    href: "#catalog",
  },
  {
    icon: FileText,
    title: "ملخصات وشيتات الطلبة",
    tag: "مراجعة مركّزة",
    desc: "أفضل ملخصات زملائك المراجَعة مع نظام تقييم ونجوم تشجيعية لأصحاب المساهمات المفيدة.",
    color: "#0ea5e9",
    href: "/choose-role",
  },
  {
    icon: Timer,
    title: "مؤقت بومودورو للمذاكرة",
    tag: "فضاء المذاكرة • مجاناً",
    desc: "جلسات تركيز 25/5 دقائق وقائمة مهام يومية تساعدك على الإنجاز بهدوء دون مغادرة المنصة.",
    color: "#10b981",
    href: "/study-now",
  },
  {
    icon: Calculator,
    title: "حاسبة المعدل الفصلي",
    tag: "احسب معدّلك فوراً",
    desc: "احسب معدلك الموزون بالوحدات الدراسية وتعرّف على تقديرك الأكاديمي المتوقع بسهولة.",
    color: "#f59e0b",
    href: "/study-now",
  },
  {
    icon: Wifi,
    title: "معاينة سريعة وتوفير بيانات",
    tag: "مصمم للجوال",
    desc: "تصفّح ملفات PDF مباشرة من المتصفح مع وضع توفير البيانات لتقليل استهلاك الإنترنت.",
    color: "#6366f1",
    href: "/choose-role",
  },
  {
    icon: ShieldCheck,
    title: "إشراف ونزاهة أكاديمية",
    tag: "بيئة جامعية آمنة",
    desc: "مراجعة دقيقة للملفات لحماية حقوق الأساتذة ومنع نشر أي امتحانات جارية أو غير مصرح بها.",
    color: "#0d9488",
    href: "/privacy",
  },
] as const;

export default function Home() {
  const [, navigate] = useLocation();
  const { user } = useAuth();

  const [promoDismissed, setPromoDismissed] = useState(false);
  const [selectedSemester, setSelectedSemester] = useState<string>("الفصل الأول");
  const [courseSearch, setCourseSearch] = useState("");

  useEffect(() => {
    if (user) {
      navigate(user.isAdmin ? "/admin" : user.role === "professor" ? "/professor/dashboard" : "/library");
    }
  }, [user, navigate]);

  useDocumentTitle("الرئيسية");

  const statsQuery = trpc.stats.getPlatformStats.useQuery();
  const stats = statsQuery.data;

  const filteredCourses = useMemo(() => {
    const q = normalizeArabicTextForMatch(courseSearch);
    const codeQuery = courseSearch.trim().toUpperCase();
    if (q || codeQuery) {
      return ALL_CATALOG_COURSES.filter(
        (c) =>
          c.code.includes(codeQuery) ||
          normalizeArabicTextForMatch(c.name).includes(q) ||
          normalizeArabicTextForMatch(c.semester).includes(q)
      ).slice(0, 12);
    }
    const group = SEMESTER_COURSE_GROUPS.find((g) => g.semester === selectedSemester) ?? SEMESTER_COURSE_GROUPS[0];
    return group.courses.map((c) => ({
      ...c,
      semester: group.semester,
      canonicalLabel: `${c.code} - ${c.name}`,
    }));
  }, [courseSearch, selectedSemester]);

  const scrollToCatalog = () => {
    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div
      className="min-h-screen overflow-x-hidden relative flex flex-col text-base"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      {/* Top Motivational Announcement Strip (inspired by taleb.tn top bar) */}
      {!promoDismissed && (
        <div
          className="w-full px-4 py-2 text-xs sm:text-sm font-bold border-b"
          style={{
            background: "linear-gradient(90deg, #fef3c7 0%, #e0f2fe 100%)",
            borderColor: "var(--border-color)",
            color: "#0f172a",
          }}
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span>🎓 فضاء المذاكرة متاح الآن مجاناً: مؤقت بومودورو + مهام المراجعة + حاسبة المعدل الفصلي</span>
              <button
                type="button"
                onClick={() => navigate("/study-now")}
                className="underline font-bold text-[#15539e] hover:text-[#0284c7] shrink-0"
              >
                جرّبه الآن ←
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPromoDismissed(true)}
              aria-label="إغلاق الشريط العلوي"
              className="p-1 rounded-lg hover:bg-black/5 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <PublicHeader onCatalogClick={scrollToCatalog} />

      <main className="relative z-10 flex-1 w-full">
        {/* 1) Contained Rounded Royal-Blue & Cyan Hero Card (inspired by taleb.tn) */}
        <section className="max-w-7xl mx-auto px-4 md:px-8 pt-6 md:pt-10 pb-10">
          <div
            className="rounded-[2rem] p-6 sm:p-9 md:p-12 lg:p-14 text-white shadow-xl relative overflow-hidden"
            style={{ background: "var(--taleb-hero-bg)" }}
          >
            {/* Subtle decorative ambient circles */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full opacity-20"
              style={{ background: "radial-gradient(circle, #38bdf8 0%, transparent 70%)" }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-28 -right-20 w-96 h-96 rounded-full opacity-15"
              style={{ background: "radial-gradient(circle, #7dd3fc 0%, transparent 70%)" }}
            />

            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              {/* Right Column: Main Value Proposition, Search & CTAs */}
              <div className="lg:col-span-7 space-y-6 text-right">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-xs sm:text-sm font-bold text-sky-100">
                  <GraduationCap className="w-4 h-4 text-sky-300 shrink-0" />
                  <span>كلية تقنية المعلومات — جامعة غريان</span>
                </div>

                <h1 className="text-3xl sm:text-5xl md:text-6xl font-bold leading-[1.22] tracking-tight text-white mb-0">
                  {BRAND.nameAr}
                  <span className="block mt-2 text-2xl sm:text-3xl md:text-4xl text-sky-200 font-bold">
                    {BRAND.tagline}
                  </span>
                </h1>

                <p className="text-base sm:text-lg text-sky-50/95 leading-relaxed max-w-2xl font-medium">
                  {BRAND.description}
                </p>

                {/* Embedded Quick Course Search Bar */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    scrollToCatalog();
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 max-w-xl bg-white/12 backdrop-blur-md p-2 rounded-2xl border border-white/20"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-sky-200 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={courseSearch}
                      onChange={(e) => setCourseSearch(e.target.value)}
                      placeholder="ابحث عن مادة أو رمز مقرر (مثل: تراكيب البيانات، ITGS222)..."
                      aria-label="ابحث عن مادة أو رمز مقرر"
                      className="w-full h-11 pr-10 pl-3 rounded-xl bg-white/95 text-slate-900 placeholder:text-slate-500 text-sm font-medium outline-none focus:ring-2 focus:ring-sky-300"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-11 px-5 rounded-xl bg-[#00adef] hover:bg-[#0298d3] text-white font-bold text-sm transition-colors shrink-0"
                  >
                    استعراض المواد
                  </button>
                </form>

                {/* Dual Action Buttons */}
                <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo(0, 0);
                      navigate("/choose-role");
                    }}
                    className="px-7 py-3.5 rounded-2xl font-bold text-base bg-[#00adef] hover:bg-[#0298d3] text-white shadow-lg transition-transform active:scale-[0.99] inline-flex items-center justify-center gap-2 min-h-12"
                  >
                    <span>سجّل وابدأ معانا</span>
                    <Sparkles className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo(0, 0);
                      navigate("/login");
                    }}
                    className="px-7 py-3.5 rounded-2xl font-bold text-base bg-white text-[#15539e] hover:bg-sky-50 shadow-sm transition-transform active:scale-[0.99] inline-flex items-center justify-center gap-2 min-h-12"
                  >
                    <span>عندي حساب</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      window.scrollTo(0, 0);
                      navigate("/study-now");
                    }}
                    className="px-5 py-3.5 rounded-2xl font-bold text-sm bg-white/12 hover:bg-white/20 text-white border border-white/25 transition-colors inline-flex items-center justify-center gap-2 min-h-12"
                  >
                    <Timer className="w-4 h-4 text-sky-200" />
                    <span>فضاء المذاكرة</span>
                  </button>
                </div>

                {/* Live Platform Stats + Catalog Scope Pills (keeps exact E2E text assertions!) */}
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  {statsQuery.isLoading ? (
                    <>
                      <Skeleton className="h-9 w-28 rounded-full bg-white/20" />
                      <Skeleton className="h-9 w-28 rounded-full bg-white/20" />
                    </>
                  ) : statsQuery.isError ? (
                    <p className="text-xs font-bold text-amber-200">
                      {formatArabicError(statsQuery.error, "تعذّر جلب إحصائيات المنصة حالياً")}
                    </p>
                  ) : stats ? (
                    <>
                      <span className="px-3.5 py-1.5 rounded-full bg-white/15 border border-white/20 text-xs sm:text-sm font-bold text-white">
                        {stats.students} طالب معتمد
                      </span>
                      <span className="px-3.5 py-1.5 rounded-full bg-white/15 border border-white/20 text-xs sm:text-sm font-bold text-white">
                        {stats.files} ملف منشور
                      </span>
                    </>
                  ) : null}
                  <span className="px-3.5 py-1.5 rounded-full bg-white/12 border border-white/20 text-xs sm:text-sm font-bold text-sky-100">
                    {ALL_CATALOG_COURSES.length} مقرر دراسي
                  </span>
                  <span className="px-3.5 py-1.5 rounded-full bg-white/12 border border-white/20 text-xs sm:text-sm font-bold text-sky-100">
                    8 فصول + اختيارية
                  </span>
                </div>
              </div>

              {/* Left Column: Visual Student Study & Archive Showcase Card */}
              <div className="lg:col-span-5 hidden sm:block">
                <div className="rounded-3xl bg-white/12 backdrop-blur-md border border-white/25 p-5 space-y-4 shadow-2xl">
                  {/* Mock Subject Book Card */}
                  <div className="rounded-2xl bg-white text-slate-900 p-4 shadow-md space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="ltr"
                        className="px-2.5 py-1 rounded-lg text-xs font-bold bg-sky-100 text-[#15539e]"
                      >
                        ITGS222
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        ● محاضرات + امتحانات سابقة
                      </span>
                    </div>
                    <div>
                      <p className="text-lg font-bold text-slate-900">تراكيب البيانات والخوارزميات</p>
                      <p className="text-xs text-slate-500 font-medium">الفصل الثالث • رفّ مكتبتي الدراسية</p>
                    </div>
                    <div className="space-y-1.5 pt-1">
                      <div className="flex justify-between text-xs font-bold text-slate-600">
                        <span>تقدّم مراجعتك للمادة</span>
                        <span dir="ltr">85%</span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-l from-[#15539e] to-[#00adef] w-[85%]" />
                      </div>
                    </div>
                  </div>

                  {/* Mini Study Tools Row */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => navigate("/study-now")}
                      className="rounded-2xl bg-white/95 hover:bg-white text-slate-900 p-3.5 text-right transition-transform hover:-translate-y-0.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <Timer className="w-5 h-5 text-[#00adef]" />
                        <span dir="ltr" className="text-xs font-bold text-[#15539e]">
                          25:00
                        </span>
                      </div>
                      <p className="text-sm font-bold">مؤقت بومودورو</p>
                      <p className="text-[11px] text-slate-500">ابدأ جلسة تركيز الآن</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate("/study-now")}
                      className="rounded-2xl bg-white/95 hover:bg-white text-slate-900 p-3.5 text-right transition-transform hover:-translate-y-0.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <Calculator className="w-5 h-5 text-emerald-600" />
                        <span className="text-xs font-bold text-emerald-700">ممتاز</span>
                      </div>
                      <p className="text-sm font-bold">حاسبة المعدل</p>
                      <p className="text-[11px] text-slate-500">احسب معدلك الموزون</p>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2) Wave-Separated 8-Card Feature & Student Services Grid (inspired by taleb.tn) */}
        <section
          aria-label="مزايا وخدمات المنصة"
          className="py-14 md:py-16 border-y"
          style={{
            backgroundColor: "var(--taleb-section-tint)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="max-w-7xl mx-auto px-4 md:px-8 space-y-10">
            <div className="text-center max-w-2xl mx-auto space-y-2.5">
              <span
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold border"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <Layers className="w-3.5 h-3.5" />
                خدمات المنصة للطلبة والأساتذة
              </span>
              <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-0" style={{ color: "var(--text-primary)" }}>
                كل ما تحتاجه للمراجعة والتفوّق في مكان واحد
              </h2>
              <p className="text-sm sm:text-base font-medium" style={{ color: "var(--text-muted)" }}>
                تجمع المنصة بين الأرشيف الأكاديمي المصنّف حسب فصول الكلية وأدوات التركيز وحساب المعدل اليومية.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
              {PLATFORM_FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <button
                    key={feat.title}
                    type="button"
                    onClick={() => {
                      if (feat.href === "#catalog") {
                        scrollToCatalog();
                      } else {
                        window.scrollTo(0, 0);
                        navigate(feat.href);
                      }
                    }}
                    className="group text-right rounded-2xl border p-5 flex flex-col justify-between gap-4 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                    }}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: `${feat.color}18`,
                            color: feat.color,
                          }}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span
                          className="text-[11px] font-bold px-2.5 py-1 rounded-full"
                          style={{
                            backgroundColor: "var(--bg-secondary)",
                            color: "var(--accent-primary)",
                          }}
                        >
                          {feat.tag}
                        </span>
                      </div>

                      <h3
                        className="text-base sm:text-lg font-bold mb-0 group-hover:text-primary transition-colors"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {feat.title}
                      </h3>
                      <p className="text-xs sm:text-sm leading-relaxed font-medium" style={{ color: "var(--text-muted)" }}>
                        {feat.desc}
                      </p>
                    </div>

                    <span
                      className="inline-flex items-center gap-1 text-xs font-bold"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      <span>استكشف الآن</span>
                      <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-1" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 3) Interactive Academic Hierarchy & 8-Semester Course Explorer */}
        <section id="catalog" className="max-w-7xl mx-auto px-4 md:px-8 py-14 md:py-16 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2">
              <span
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-secondary)",
                }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                دليل مقررات كلية تقنية المعلومات — غريان
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold mb-0" style={{ color: "var(--text-primary)" }}>
                تصفّح المقررات حسب الفصل الدراسي
              </h2>
              <p className="text-sm sm:text-base font-medium" style={{ color: "var(--text-muted)" }}>
                اختر الفصل الدراسي أو ابحث برمز المقرر للوصول المباشر إلى المحاضرات والملخصات والامتحانات المنتهية.
              </p>
            </div>

            <div className="w-full md:w-72">
              <Input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                placeholder="فلترة سريعة باسم أو رمز المادة..."
                className="h-11 rounded-xl text-sm font-medium"
                style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
              />
            </div>
          </div>

          {/* Semester Tabs */}
          {!courseSearch.trim() && (
            <div className="flex flex-wrap gap-2">
              {SEMESTER_COURSE_GROUPS.map((group) => {
                const active = selectedSemester === group.semester;
                return (
                  <button
                    key={group.semester}
                    type="button"
                    onClick={() => setSelectedSemester(group.semester)}
                    aria-pressed={active}
                    className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                      active ? "text-white border-transparent shadow-sm" : ""
                    }`}
                    style={
                      active
                        ? { background: "var(--button-gradient)" }
                        : {
                            backgroundColor: "var(--bg-cards)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-secondary)",
                          }
                    }
                  >
                    {group.semester} ({group.courses.length})
                  </button>
                );
              })}
            </div>
          )}

          {/* Courses Grid */}
          {filteredCourses.length === 0 ? (
            <div
              className="rounded-2xl border p-8 text-center space-y-3"
              style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-color)" }}
            >
              <p className="font-bold text-base">لا توجد مادة مطابقة لعبارة البحث «{courseSearch}»</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCourseSearch("")}
                className="rounded-xl font-bold text-xs"
              >
                عرض جميع فصول الكلية
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCourses.map((course) => (
                <button
                  key={course.code}
                  type="button"
                  onClick={() => {
                    window.scrollTo(0, 0);
                    navigate(`/login?redirect=${encodeURIComponent(`/subject/${course.code}`)}`);
                  }}
                  className="group text-right rounded-2xl border p-5 flex flex-col justify-between gap-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="ltr"
                        className="px-2.5 py-1 rounded-lg text-xs font-bold border"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-color)",
                          color: "var(--accent-secondary)",
                        }}
                      >
                        {course.code}
                      </span>
                      <span className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                        {course.semester}
                      </span>
                    </div>

                    <h3 className="text-lg font-bold mb-0 group-hover:text-primary transition-colors">
                      {course.name}
                    </h3>

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {["محاضرات", "ملخصات", "امتحانات سابقة"].map((chip) => (
                        <span
                          key={chip}
                          className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                          style={{
                            backgroundColor: "var(--bg-secondary)",
                            color: "var(--text-secondary)",
                          }}
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div
                    className="pt-3 border-t flex items-center justify-between text-xs font-bold"
                    style={{ borderColor: "var(--border-color)", color: "var(--accent-primary)" }}
                  >
                    <span>فتح كتاب وأرشيف المادة</span>
                    <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 4) Dual Student vs Professor Portal Comparison Cards (inspired by taleb.tn comparison section) */}
        <section className="max-w-5xl mx-auto px-4 md:px-8 pb-16">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Student Card (Highlighted Ice-Sky Accent) */}
            <div
              className="rounded-3xl border-2 p-7 space-y-5 shadow-sm flex flex-col justify-between"
              style={{
                backgroundColor: "var(--taleb-section-tint)",
                borderColor: "var(--accent-primary)",
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-3 py-1 rounded-full text-xs font-bold text-white" style={{ background: "var(--button-gradient)" }}>
                    حساب الطلبة • مجاني بالكامل
                  </span>
                  <GraduationCap className="w-6 h-6" style={{ color: "var(--accent-secondary)" }} />
                </div>
                <h3 className="text-2xl font-bold mb-0">بوابة الطالب الجامعي</h3>
                <ul className="space-y-2.5 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                  {[
                    "التسجيل السريع برقم القيد الجامعي (8 أرقام) أو عبر Google",
                    "تخصيص رفّ مكتبتي حتى 6 مواد وتتبع تقدّم المراجعة",
                    "تحميل ومعاينة المحاضرات والملخصات والامتحانات السابقة",
                    "مشاركة الملخصات واكتساب نجوم المساهمة في لوحة الصدارة",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 mt-1 shrink-0 text-[#00adef]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                type="button"
                onClick={() => {
                  window.scrollTo(0, 0);
                  navigate("/register?role=student");
                }}
                className="w-full h-12 rounded-2xl font-bold text-white border-none shadow-md"
                style={{ background: "var(--button-gradient)" }}
              >
                إنشاء حساب طالب الآن
              </Button>
            </div>

            {/* Professor Card */}
            <div
              className="rounded-3xl border p-7 space-y-5 shadow-sm flex flex-col justify-between"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="px-3 py-1 rounded-full text-xs font-bold border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--accent-secondary)",
                    }}
                  >
                    بوابة أعضاء هيئة التدريس
                  </span>
                  <BookOpen className="w-6 h-6" style={{ color: "var(--accent-primary)" }} />
                </div>
                <h3 className="text-2xl font-bold mb-0">بوابة أساتذة الكلية</h3>
                <ul className="space-y-2.5 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                  {[
                    "تفعيل الحساب بكود دعوة رسمي مخصص من إدارة الكلية",
                    "نشر المحاضرات والمراجع المعتمدة مباشرة لطلبة المقرر",
                    "إرفاق ملاحظات وتوجيهات تظهر للطلبة قبل تحميل الملف",
                    "إدارة منشورات المادة وطلب إزالة أي محتوى غير مصرح به",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="w-4 h-4 mt-1 shrink-0 text-[#0284c7]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.scrollTo(0, 0);
                  navigate("/register?role=professor");
                }}
                className="w-full h-12 rounded-2xl font-bold"
                style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
              >
                تسجيل عضو هيئة تدريس (بكود دعوة)
              </Button>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
