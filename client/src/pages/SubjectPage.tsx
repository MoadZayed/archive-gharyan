import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useParams } from "wouter";
import {
  ArrowRight,
  BookMarked,
  Calendar,
  FileSpreadsheet,
  Filter,
  GraduationCap,
  ScrollText,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useDataSaver } from "@/contexts/DataSaverContext";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import FilePreviewModal from "@/components/FilePreviewModal";
import ProfessorNoteModal from "@/components/ProfessorNoteModal";
import ReportFileDialog from "@/components/ReportFileDialog";
import SubjectFileItem, {
  type SubjectContentItem,
} from "@/components/library/SubjectFileItem";
import { InlineStudyFocusBar } from "@/components/study/InPlatformPomodoroDock";
import { getBookCoverCssVars } from "@shared/libraryCatalog";

type SubjectTabKey = "doctor" | "summaries" | "exams" | "curriculum";

export default function SubjectPage() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { user } = useAuth({ redirectOnUnauthenticated: true });
  const { dataSaverEnabled, toggleDataSaver } = useDataSaver();

  const rawSubjectId = decodeURIComponent(params?.id || "");

  const [activeTab, setActiveTab] = useState<SubjectTabKey>("doctor");
  const [selectedYear, setSelectedYear] = useState<string>("");
  const [selectedDoctor, setSelectedDoctor] = useState<string>("");
  const [previewItem, setPreviewItem] = useState<SubjectContentItem | null>(
    null
  );
  const [reportTarget, setReportTarget] = useState<{
    id: number;
    fileName?: string;
    subject?: string;
  } | null>(null);
  const [notePopup, setNotePopup] = useState<{
    fileId: number;
    doctorBadge: string | null;
    note: string;
    version: number;
  } | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const deepLinkFileId = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get("file");
    const parsed = Number(raw?.split("-", 1)[0]);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
  }, []);
  const deepLinkHandledRef = useRef<number | null>(null);

  const utils = trpc.useUtils();
  const contentQuery = trpc.library.getSubjectContent.useQuery(
    {
      subjectId: rawSubjectId,
      year: selectedYear ? parseInt(selectedYear, 10) : undefined,
      doctorName: selectedDoctor || undefined,
    },
    { enabled: Boolean(user && rawSubjectId) }
  );

  const shareDetailsQuery = trpc.files.shareDetails.useQuery(
    { fileId: deepLinkFileId },
    {
      enabled: Boolean(user && deepLinkFileId > 0),
      retry: false,
    }
  );

  useDocumentTitle(
    contentQuery.data?.subject?.name
      ? `${contentQuery.data.subject.name} — مكتبتي`
      : "محتوى المادة"
  );

  // Auto-select first non-empty tab when initial data arrives if "من الدكتور" is empty
  const autoTabPickedRef = useRef(false);
  useEffect(() => {
    const data = contentQuery.data;
    if (!data || autoTabPickedRef.current) return;
    autoTabPickedRef.current = true;
    if (data.fromDoctor.length > 0) {
      setActiveTab("doctor");
    } else if (data.summariesAndSheets.length > 0) {
      setActiveTab("summaries");
    } else if (data.examsByYear.length > 0) {
      setActiveTab("exams");
    } else if (data.curriculum.length > 0) {
      setActiveTab("curriculum");
    }
  }, [contentQuery.data]);

  // Open deep-linked `?file=ID` right after login redirect!
  useEffect(() => {
    if (!deepLinkFileId || deepLinkHandledRef.current === deepLinkFileId) return;
    if (shareDetailsQuery.data) {
      deepLinkHandledRef.current = deepLinkFileId;
      setPreviewItem(shareDetailsQuery.data as any);
    } else if (shareDetailsQuery.error) {
      deepLinkHandledRef.current = deepLinkFileId;
      toast.error(shareDetailsQuery.error.message || "الملف المطلوب غير متاح");
    }
  }, [deepLinkFileId, shareDetailsQuery.data, shareDetailsQuery.error]);

  const toggleReviewMutation = trpc.library.toggleFileReviewed.useMutation({
    onSuccess: (res) => {
      toast.success(
        res.isReviewed ? "أُضيف إلى قائمة ما راجعته ✓" : "أُزيلت علامة المراجعة"
      );
      contentQuery.refetch();
      utils.library.getOverview.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر تحديث حالة المراجعة");
    },
  });

  const downloadMutation = trpc.files.download.useMutation();
  const openVideoMutation = trpc.files.openVideo.useMutation();

  const handleDownloadItem = async (item: SubjectContentItem) => {
    setDownloadingId(item.id);
    try {
      const res = await downloadMutation.mutateAsync({ fileId: item.id });
      if (res.shouldShowProfessorNote && res.professorNote) {
        setNotePopup({
          fileId: item.id,
          doctorBadge: res.doctorDisplayBadge || item.doctorDisplayBadge,
          note: res.professorNote,
          version: res.professorNoteVersion,
        });
      }
      const a = document.createElement("a");
      a.href = res.url;
      a.rel = "noreferrer";
      a.download = res.fileName || item.rawFileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      contentQuery.refetch();
      utils.library.getOverview.invalidate();
    } catch (err: any) {
      toast.error(err?.message || "تعذّر تجهيز رابط التحميل");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleVideoActivated = async (item: SubjectContentItem) => {
    try {
      const res = await openVideoMutation.mutateAsync({ fileId: item.id });
      if (res.shouldShowProfessorNote && res.professorNote) {
        setNotePopup({
          fileId: item.id,
          doctorBadge: res.doctorDisplayBadge || item.doctorDisplayBadge,
          note: res.professorNote,
          version: res.professorNoteVersion,
        });
      }
      contentQuery.refetch();
      utils.library.getOverview.invalidate();
    } catch {}
  };

  if (!user) return null;

  const subjectInfo = contentQuery.data?.subject;
  const progress = contentQuery.data?.progress ?? {
    totalCount: 0,
    reviewedCount: 0,
    progressPercent: 0,
  };
  const themeVars = getBookCoverCssVars(
    subjectInfo?.code || rawSubjectId || "COURSE"
  );

  const examTotalCount =
    contentQuery.data?.examsByYear.reduce(
      (sum, g) => sum + g.items.length,
      0
    ) ?? 0;

  const tabs: Array<{
    key: SubjectTabKey;
    label: string;
    count: number;
    icon: any;
  }> = [
    {
      key: "doctor",
      label: "من الدكتور",
      count: contentQuery.data?.fromDoctor.length ?? 0,
      icon: GraduationCap,
    },
    {
      key: "summaries",
      label: "ملخصات وشيتات",
      count: contentQuery.data?.summariesAndSheets.length ?? 0,
      icon: FileSpreadsheet,
    },
    {
      key: "exams",
      label: "نصفي ونهائي",
      count: examTotalCount,
      icon: ScrollText,
    },
    {
      key: "curriculum",
      label: "المنهج",
      count: contentQuery.data?.curriculum.length ?? 0,
      icon: BookMarked,
    },
  ];

  const hasActiveFilters = Boolean(selectedYear || selectedDoctor);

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

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 md:px-10 pt-4 md:pt-28 pb-24 md:pb-16 space-y-6">
        {/* Top Back Navigation & Data-Saver */}
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/library")}
            className="rounded-xl font-bold gap-2"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى مكتبتي
          </Button>

          <button
            type="button"
            role="switch"
            aria-checked={dataSaverEnabled}
            onClick={toggleDataSaver}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border cursor-pointer"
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
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span>توفير البيانات: {dataSaverEnabled ? "مفعّل" : "متوقف"}</span>
          </button>
        </div>

        {/* Book-Themed Subject Header */}
        <header
          className="relative overflow-hidden rounded-3xl border p-5 md:p-8 pr-7 md:pr-10 shadow-sm space-y-4"
          style={{
            background: themeVars.coverBg,
            borderColor: "var(--border-color)",
          }}
        >
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 right-0 w-3"
            style={{ background: themeVars.spineBg }}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span
                dir="ltr"
                className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-black border mb-2"
                style={{
                  backgroundColor: themeVars.badgeBg,
                  borderColor: "var(--border-color)",
                  color: themeVars.accentColor,
                }}
              >
                {subjectInfo?.code || rawSubjectId}
              </span>
              <h1 className="text-2xl md:text-4xl font-black mb-1">
                {subjectInfo?.name || rawSubjectId}
              </h1>
              {subjectInfo?.semester && (
                <p
                  className="text-xs md:text-sm font-bold"
                  style={{ color: "var(--text-muted)" }}
                >
                  {subjectInfo.semester}
                </p>
              )}
            </div>

            {/* Subject Review Progress */}
            <div
              className="p-3.5 rounded-2xl border min-w-[200px]"
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-color)",
              }}
            >
              <div className="flex items-center justify-between text-xs font-black mb-1.5">
                <span>تقدّم المراجعة</span>
                <span style={{ color: themeVars.accentColor }}>
                  {progress.reviewedCount}/{progress.totalCount} (
                  {progress.progressPercent}%)
                </span>
              </div>
              <div
                className="w-full h-2 rounded-full overflow-hidden"
                style={{ backgroundColor: "var(--bg-secondary)" }}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${progress.progressPercent}%`,
                    background: themeVars.spineBg,
                  }}
                />
              </div>
            </div>
          </div>
        </header>

        {/* Embedded In-Platform Pomodoro Bar scoped to this Subject */}
        <InlineStudyFocusBar
          compact
          defaultGoal={
            subjectInfo?.name
              ? `${subjectInfo.code ? `${subjectInfo.code} - ` : ""}${subjectInfo.name}`
              : rawSubjectId
          }
        />

        {/* Lightweight Filters: Year & Doctor */}
        {((contentQuery.data?.availableYears.length ?? 0) > 0 ||
          (contentQuery.data?.availableDoctors.length ?? 0) > 0) && (
          <section
            aria-label="فلاتر المادة"
            className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-2xl border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <span
              className="inline-flex items-center gap-1.5 text-xs font-black pl-2"
              style={{ color: "var(--text-muted)" }}
            >
              <Filter className="w-3.5 h-3.5" />
              تصفية سريعة:
            </span>

            {(contentQuery.data?.availableYears.length ?? 0) > 0 && (
              <select
                aria-label="تصفية حسب السنة"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="h-10 px-3 rounded-xl border text-xs md:text-sm font-bold outline-none"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">كل السنوات</option>
                {contentQuery.data!.availableYears.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    سنة {yr}
                  </option>
                ))}
              </select>
            )}

            {(contentQuery.data?.availableDoctors.length ?? 0) > 0 && (
              <select
                aria-label="تصفية حسب الدكتور"
                value={selectedDoctor}
                onChange={(e) => setSelectedDoctor(e.target.value)}
                className="h-10 px-3 rounded-xl border text-xs md:text-sm font-bold outline-none"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-color)",
                  color: "var(--text-primary)",
                }}
              >
                <option value="">كل الدكاترة</option>
                {contentQuery.data!.availableDoctors.map((doc) => (
                  <option key={doc} value={doc}>
                    د. {doc}
                  </option>
                ))}
              </select>
            )}

            {hasActiveFilters && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSelectedYear("");
                  setSelectedDoctor("");
                }}
                className="rounded-xl text-xs font-bold gap-1"
                style={{ color: "var(--accent-primary)" }}
              >
                <X className="w-3.5 h-3.5" />
                مسح الفلاتر
              </Button>
            )}
          </section>
        )}

        {/* 4 Subject Tabs */}
        <nav
          aria-label="أقسام المادة"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl border"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-color)",
          }}
        >
          {tabs.map((t) => {
            const Icon = t.icon;
            const isSelected = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveTab(t.key)}
                className="min-h-[48px] px-3 py-2 rounded-xl font-black text-xs md:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                style={
                  isSelected
                    ? {
                        background: "var(--button-gradient)",
                        color: "#ffffff",
                      }
                    : {
                        color: "var(--text-secondary)",
                      }
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{t.label}</span>
                <span
                  className="px-1.5 py-0.5 rounded-full text-[11px] font-black"
                  style={
                    isSelected
                      ? {
                          backgroundColor: "rgba(255,255,255,0.22)",
                          color: "#ffffff",
                        }
                      : {
                          backgroundColor: "var(--bg-secondary)",
                          color: "var(--text-muted)",
                        }
                  }
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Tab Content */}
        {contentQuery.isLoading ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-36 w-full rounded-2xl" />
            ))}
          </div>
        ) : (
          <section className="space-y-4">
            {activeTab === "doctor" &&
              (contentQuery.data?.fromDoctor.length === 0 ? (
                <TabEmptyMessage message="لم ينشر أستاذ المادة ملفات أو محاضرات مرئية في هذا القسم بعد." />
              ) : (
                contentQuery.data?.fromDoctor.map((item) => (
                  <SubjectFileItem
                    key={item.id}
                    item={item as SubjectContentItem}
                    subjectId={subjectInfo?.id || rawSubjectId}
                    currentStudentId={user.studentDbId}
                    isTogglingReview={
                      toggleReviewMutation.isPending &&
                      toggleReviewMutation.variables?.fileId === item.id
                    }
                    isDownloading={downloadingId === item.id}
                    onPreview={(it) => setPreviewItem(it)}
                    onDownload={handleDownloadItem}
                    onToggleReviewed={(it) =>
                      toggleReviewMutation.mutate({ fileId: it.id })
                    }
                    onReport={(it) =>
                      setReportTarget({
                        id: it.id,
                        fileName: it.fileName,
                        subject: it.subject,
                      })
                    }
                    onVideoActivated={handleVideoActivated}
                  />
                ))
              ))}

            {activeTab === "summaries" &&
              (contentQuery.data?.summariesAndSheets.length === 0 ? (
                <TabEmptyMessage message="لا توجد ملخصات أو شيتات مطابقة في هذه المادة حالياً." />
              ) : (
                contentQuery.data?.summariesAndSheets.map((item) => (
                  <SubjectFileItem
                    key={item.id}
                    item={item as SubjectContentItem}
                    subjectId={subjectInfo?.id || rawSubjectId}
                    currentStudentId={user.studentDbId}
                    isTogglingReview={
                      toggleReviewMutation.isPending &&
                      toggleReviewMutation.variables?.fileId === item.id
                    }
                    isDownloading={downloadingId === item.id}
                    onPreview={(it) => setPreviewItem(it)}
                    onDownload={handleDownloadItem}
                    onToggleReviewed={(it) =>
                      toggleReviewMutation.mutate({ fileId: it.id })
                    }
                    onReport={(it) =>
                      setReportTarget({
                        id: it.id,
                        fileName: it.fileName,
                        subject: it.subject,
                      })
                    }
                    onVideoActivated={handleVideoActivated}
                  />
                ))
              ))}

            {activeTab === "exams" &&
              (contentQuery.data?.examsByYear.length === 0 ? (
                <TabEmptyMessage message="لا توجد نماذج امتحانات نصفية أو نهائية سابقة في هذه المادة حالياً." />
              ) : (
                <div className="space-y-6">
                  {contentQuery.data?.examsByYear.map((yearGroup) => (
                    <div key={yearGroup.year} className="space-y-3">
                      <div className="flex items-center gap-2 px-1">
                        <Calendar
                          className="w-4 h-4"
                          style={{ color: "var(--accent-primary)" }}
                        />
                        <h2 className="text-lg font-black mb-0">
                          امتحانات سنة {yearGroup.year}
                        </h2>
                        <span
                          className="text-xs font-bold px-2 py-0.5 rounded-full border"
                          style={{
                            backgroundColor: "var(--bg-cards)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-muted)",
                          }}
                        >
                          {yearGroup.items.length}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {yearGroup.items.map((item) => (
                          <SubjectFileItem
                            key={item.id}
                            item={item as SubjectContentItem}
                            subjectId={subjectInfo?.id || rawSubjectId}
                            currentStudentId={user.studentDbId}
                            isTogglingReview={
                              toggleReviewMutation.isPending &&
                              toggleReviewMutation.variables?.fileId === item.id
                            }
                            isDownloading={downloadingId === item.id}
                            onPreview={(it) => setPreviewItem(it)}
                            onDownload={handleDownloadItem}
                            onToggleReviewed={(it) =>
                              toggleReviewMutation.mutate({ fileId: it.id })
                            }
                            onReport={(it) =>
                              setReportTarget({
                                id: it.id,
                                fileName: it.fileName,
                                subject: it.subject,
                              })
                            }
                            onVideoActivated={handleVideoActivated}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}

            {activeTab === "curriculum" &&
              (contentQuery.data?.curriculum.length === 0 ? (
                <TabEmptyMessage message="لا يوجد ملف منهج مرفوع لهذه المادة حالياً." />
              ) : (
                contentQuery.data?.curriculum.map((item) => (
                  <SubjectFileItem
                    key={item.id}
                    item={item as SubjectContentItem}
                    subjectId={subjectInfo?.id || rawSubjectId}
                    currentStudentId={user.studentDbId}
                    isTogglingReview={
                      toggleReviewMutation.isPending &&
                      toggleReviewMutation.variables?.fileId === item.id
                    }
                    isDownloading={downloadingId === item.id}
                    onPreview={(it) => setPreviewItem(it)}
                    onDownload={handleDownloadItem}
                    onToggleReviewed={(it) =>
                      toggleReviewMutation.mutate({ fileId: it.id })
                    }
                    onReport={(it) =>
                      setReportTarget({
                        id: it.id,
                        fileName: it.fileName,
                        subject: it.subject,
                      })
                    }
                    onVideoActivated={handleVideoActivated}
                  />
                ))
              ))}
          </section>
        )}
      </main>

      <Footer />

      <FilePreviewModal
        isOpen={Boolean(previewItem)}
        onClose={() => {
          setPreviewItem(null);
          if (deepLinkFileId) {
            window.history.replaceState({}, "", window.location.pathname);
          }
        }}
        file={previewItem}
        onViewed={() => {
          contentQuery.refetch();
          utils.library.getOverview.invalidate();
        }}
      />

      <ProfessorNoteModal
        open={Boolean(notePopup)}
        fileId={notePopup?.fileId ?? null}
        doctorBadge={notePopup?.doctorBadge ?? null}
        note={notePopup?.note ?? null}
        version={notePopup?.version ?? 0}
        onClose={() => setNotePopup(null)}
      />

      <ReportFileDialog
        file={reportTarget}
        onClose={() => setReportTarget(null)}
        onReported={() => contentQuery.refetch()}
      />
    </div>
  );
}

function TabEmptyMessage({ message }: { message: string }) {
  return (
    <div
      className="p-10 rounded-2xl border text-center"
      style={{
        backgroundColor: "var(--bg-cards)",
        borderColor: "var(--border-color)",
        color: "var(--text-muted)",
      }}
    >
      <p className="font-bold text-sm md:text-base">{message}</p>
    </div>
  );
}
