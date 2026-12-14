import { useState } from "react";
import { useLocation } from "wouter";
import {
  BookOpen,
  Clock,
  HardDrive,
  Library as LibraryIcon,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Timer,
  WifiOff,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useDataSaver } from "@/contexts/DataSaverContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import FilePreviewModal from "@/components/FilePreviewModal";
import BookCoverCard from "@/components/library/BookCoverCard";
import EditSubjectsModal from "@/components/library/EditSubjectsModal";
import { InlineStudyFocusBar } from "@/components/study/InPlatformPomodoroDock";
import { formatFileSizeAr } from "@shared/libraryCatalog";

export default function Library() {
  const [, navigate] = useLocation();
  const { user, refresh: refreshAuth } = useAuth({
    redirectOnUnauthenticated: true,
  });
  const { dataSaverEnabled, toggleDataSaver } = useDataSaver();
  useDocumentTitle("مكتبتي الدراسية");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [resumeFile, setResumeFile] = useState<any | null>(null);

  const overviewQuery = trpc.library.getOverview.useQuery(undefined, {
    enabled: Boolean(user && user.role !== "professor" && !user.isAdmin),
  });

  if (!user) return null;

  const subjects = overviewQuery.data?.subjects ?? [];
  const lastViewed = overviewQuery.data?.lastViewedFile ?? null;
  const currentSubjectLabels = subjects.map(
    (s) => `${s.code} - ${s.name}`
  );

  return (
    <div
      dir="rtl"
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
    >
      <div className="hidden md:block">
        <Navbar />
      </div>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-10 pt-4 md:pt-28 pb-24 md:pb-16 space-y-6 md:space-y-8">
        {/* Mobile Top Bar */}
        <div className="md:hidden flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center font-black text-base shrink-0 border"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              {user.fullName?.charAt(0) || "ط"}
            </div>
            <div className="min-w-0">
              <p
                className="text-xs font-bold truncate"
                style={{ color: "var(--text-muted)" }}
              >
                مرحباً بك
              </p>
              <p className="text-sm font-black truncate">{user.fullName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <Logo className="scale-75 origin-left" />
          </div>
        </div>

        {/* Header & Quick Controls */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2">
              <LibraryIcon
                className="w-6 h-6"
                style={{ color: "var(--accent-primary)" }}
              />
              <h1 className="text-2xl md:text-4xl font-black tracking-tight mb-0">
                مكتبتي الدراسية
              </h1>
            </div>
            <p
              className="text-sm md:text-base font-bold"
              style={{ color: "var(--text-muted)" }}
            >
              رفّ كتبك لمواد هذا الفصل — كل مادة في كتابها الخاص
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Data-Saver Switch */}
            <button
              type="button"
              role="switch"
              aria-checked={dataSaverEnabled}
              onClick={toggleDataSaver}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black border transition-colors cursor-pointer"
              style={
                dataSaverEnabled
                  ? {
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--accent-primary)",
                      color: "var(--accent-primary)",
                    }
                  : {
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-muted)",
                    }
              }
              title="تأجيل الصور المصغرة وإيقاف التحميل المسبق للمعاينات"
            >
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>توفير البيانات: {dataSaverEnabled ? "مفعّل" : "متوقف"}</span>
            </button>

            <Button
              type="button"
              variant="outline"
              onClick={() => navigate("/study-now")}
              className="rounded-xl font-bold text-xs md:text-sm gap-1.5"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              <Timer className="w-4 h-4" />
              فضاء المذاكرة
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => navigate("/files")}
              className="rounded-xl font-bold text-xs md:text-sm gap-1.5"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
                color: "var(--text-primary)",
              }}
            >
              <Search className="w-4 h-4" />
              البحث العام
            </Button>

            <Button
              type="button"
              onClick={() => setEditModalOpen(true)}
              className="rounded-xl font-black text-xs md:text-sm text-white gap-1.5 border-none"
              style={{ background: "var(--button-gradient)" }}
            >
              <Settings2 className="w-4 h-4" />
              تعديل موادي ({subjects.length}/6)
            </Button>
          </div>
        </section>

        {/* In-Platform Pomodoro Study Bar */}
        <InlineStudyFocusBar />

        {/* "تابع من حيث توقفت" Resume Card */}
        {lastViewed && (
          <section
            aria-label="تابع من حيث توقفت"
            className="rounded-2xl border p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--accent-primary)",
                }}
              >
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p
                  className="text-xs font-black mb-0.5"
                  style={{ color: "var(--accent-primary)" }}
                >
                  تابع من حيث توقفت
                </p>
                <h2 className="text-base md:text-lg font-black truncate mb-0.5">
                  {lastViewed.fileName}
                </h2>
                <div
                  className="flex flex-wrap items-center gap-2 text-xs font-bold"
                  style={{ color: "var(--text-muted)" }}
                >
                  <span>{lastViewed.subjectName}</span>
                  <span>•</span>
                  <span dir="ltr" className="inline-flex items-center gap-1">
                    <HardDrive className="w-3 h-3" />
                    {formatFileSizeAr(lastViewed.fileSize, lastViewed.kind)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  navigate(
                    `/subject/${encodeURIComponent(lastViewed.subjectId)}`
                  )
                }
                className="rounded-xl font-bold"
                style={{ borderColor: "var(--border-color)" }}
              >
                فتح المادة
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setResumeFile(lastViewed)}
                className="rounded-xl font-black text-white border-none"
                style={{ background: "var(--button-gradient)" }}
              >
                متابعة الآن
              </Button>
            </div>
          </section>
        )}

        {/* Bookshelf Grid or Empty State */}
        {overviewQuery.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[228px] w-full rounded-[1.6rem]" />
            ))}
          </div>
        ) : subjects.length === 0 ? (
          <section
            aria-label="المكتبة فارغة"
            className="rounded-3xl border-2 border-dashed p-8 md:p-14 text-center flex flex-col items-center justify-center max-w-2xl mx-auto my-6 space-y-5"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center border shadow-sm"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              <BookOpen className="w-10 h-10" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl md:text-2xl font-black">
                رفّ كتبك فارغ حالياً
              </h2>
              <p
                className="text-sm md:text-base font-bold leading-relaxed max-w-md mx-auto"
                style={{ color: "var(--text-muted)" }}
              >
                اختر موادك الدراسية لهذا الفصل (حتى 6 مواد) لتظهر هنا ككتب
                منظَّمة مع محاضرات الدكاترة والملخصات والامتحانات السابقة وشريط
                تقدّم مراجعتك.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto pt-1">
              <Button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="w-full sm:w-auto rounded-2xl px-7 h-12 font-black text-base text-white gap-2 border-none shadow-md"
                style={{ background: "var(--button-gradient)" }}
              >
                <Sparkles className="w-5 h-5" />
                اختر موادي الآن
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate("/files")}
                className="w-full sm:w-auto rounded-2xl px-6 h-12 font-bold text-sm gap-2"
                style={{ borderColor: "var(--border-color)" }}
              >
                <Search className="w-4 h-4" />
                تصفح الأرشيف العام
              </Button>
            </div>
          </section>
        ) : (
          <section aria-label="رف الكتب الدراسية">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
              {subjects.map((subject, idx) => (
                <BookCoverCard
                  key={subject.id}
                  subject={subject}
                  index={idx}
                  onOpen={(subId) =>
                    navigate(`/subject/${encodeURIComponent(subId)}`)
                  }
                />
              ))}

              {subjects.length < 6 && (
                <button
                  type="button"
                  onClick={() => setEditModalOpen(true)}
                  className="rounded-[1.6rem] border-2 border-dashed min-h-[228px] p-6 flex flex-col items-center justify-center gap-3 text-center transition-colors hover:border-primary cursor-pointer"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border-color)",
                    color: "var(--text-muted)",
                  }}
                >
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center border"
                    style={{
                      backgroundColor: "var(--bg-cards)",
                      borderColor: "var(--border-color)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    <Plus className="w-6 h-6" />
                  </div>
                  <div>
                    <p
                      className="font-black text-base"
                      style={{ color: "var(--text-primary)" }}
                    >
                      إضافة مادة إلى رفّي
                    </p>
                    <p className="text-xs font-bold mt-0.5">
                      متبقٍ {6 - subjects.length} من أصل 6 مواد
                    </p>
                  </div>
                </button>
              )}
            </div>
          </section>
        )}
      </main>

      <Footer />

      <EditSubjectsModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        initialSubjects={currentSubjectLabels}
        onSaved={() => {
          overviewQuery.refetch();
          refreshAuth();
        }}
      />

      <FilePreviewModal
        isOpen={Boolean(resumeFile)}
        onClose={() => setResumeFile(null)}
        file={resumeFile}
        onViewed={() => overviewQuery.refetch()}
      />
    </div>
  );
}
