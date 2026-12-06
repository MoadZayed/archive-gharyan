import {
  Dialog as ShadcnDialog,
  DialogContent as ShadcnDialogContent,
  DialogHeader as ShadcnDialogHeader,
  DialogTitle as ShadcnDialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Download,
  Eye,
  FileWarning,
  Flag,
  GraduationCap,
  Loader2,
  Maximize2,
  Video,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import CommentsSection from "./CommentsSection";
import YoutubeFacadePlayer from "./YoutubeFacadePlayer";
import ProfessorNoteModal from "./ProfessorNoteModal";
import ReportFileDialog from "./ReportFileDialog";

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  file: {
    id: number;
    fileName: string;
    fileUrl: string;
    mimeType: string;
    uploadedByStudentID: number;
    subject?: string;
    kind?: "file" | "video";
    youtubeId?: string | null;
    source?: string;
    uploaderRole?: string;
    professorNote?: string | null;
    professorNoteVersion?: number;
    doctorDisplayBadge?: string | null;
    seenNoteVersion?: number;
  } | null;
  onDownload?: () => void;
}

export default function FilePreviewModal({
  isOpen,
  onClose,
  file,
}: FilePreviewModalProps) {
  const { user } = useAuth();
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);
  const [notePopup, setNotePopup] = useState<{
    fileId: number;
    doctorBadge: string | null;
    note: string;
    version: number;
  } | null>(null);
  const [reportTarget, setReportTarget] = useState<{
    id: number;
    fileName?: string;
    subject?: string;
  } | null>(null);

  const downloadMutation = trpc.files.download.useMutation();
  const openVideoMutation = trpc.files.openVideo.useMutation();
  const previewQuery = trpc.files.preview.useQuery(
    { fileId: file?.id as number },
    { enabled: !!file && isOpen, retry: false }
  );

  if (!file) return null;

  const effectiveKind = previewQuery.data?.kind ?? file.kind ?? "file";
  const effectiveYoutubeId =
    previewQuery.data?.youtubeId ?? file.youtubeId ?? null;
  const isProfessorContent =
    file.source === "professor" ||
    file.uploaderRole === "professor" ||
    previewQuery.data?.source === "professor";
  const effectiveNote =
    previewQuery.data?.professorNote ?? file.professorNote ?? null;
  const effectiveNoteVersion =
    previewQuery.data?.professorNoteVersion ?? file.professorNoteVersion ?? 0;
  const doctorBadge =
    file.doctorDisplayBadge || (isProfessorContent ? "د. أستاذ المادة" : null);

  const handleDownloadWrapper = async () => {
    setDownloading(true);
    setDownloadErr(null);
    try {
      const res = await downloadMutation.mutateAsync({ fileId: file.id });
      if (!res.url) throw new Error("لا يوجد رابط متاح");

      if (res.shouldShowProfessorNote && res.professorNote) {
        setNotePopup({
          fileId: file.id,
          doctorBadge: res.doctorDisplayBadge || doctorBadge,
          note: res.professorNote,
          version: res.professorNoteVersion,
        });
      }

      const isIOS =
        /iP(hone|od|ad)/.test(navigator.platform) ||
        (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
      if (isIOS) {
        window.open(res.url, "_blank", "noopener,noreferrer");
        setTimeout(() => {
          if (document.hidden) return;
          window.location.href = res.url;
        }, 300);
      } else {
        const a = document.createElement("a");
        a.href = res.url;
        a.rel = "noreferrer";
        a.download = res.fileName || file.fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (e: any) {
      setDownloadErr(e?.message ?? "فشل التحميل، حاول مرة أخرى");
    } finally {
      setDownloading(false);
    }
  };

  const handleVideoActivate = async () => {
    try {
      const res = await openVideoMutation.mutateAsync({ fileId: file.id });
      if (res.shouldShowProfessorNote && res.professorNote) {
        setNotePopup({
          fileId: file.id,
          doctorBadge: res.doctorDisplayBadge || doctorBadge,
          note: res.professorNote,
          version: res.professorNoteVersion,
        });
      }
    } catch {
      // Facade still plays client-side; silent telemetry/note fallback
    }
  };

  const isImage =
    effectiveKind === "file" && (file.mimeType || "").startsWith("image/");
  const isPdf =
    effectiveKind === "file" &&
    (file.mimeType || "").toLowerCase().includes("pdf");
  const absoluteUrl = previewQuery.data?.url;
  const canReportProfessorContent =
    Boolean(user) &&
    isProfessorContent &&
    user?.studentDbId !== file.uploadedByStudentID;

  return (
    <>
      <ShadcnDialog open={isOpen} onOpenChange={onClose}>
        <ShadcnDialogContent
          dir="rtl"
          className="max-w-5xl w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden border backdrop-blur-xl"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-primary)",
          }}
        >
          <ShadcnDialogHeader
            className="p-5 md:p-6 border-b shrink-0"
            style={{ borderColor: "var(--border-pink)" }}
          >
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 md:gap-4 overflow-hidden">
                <div
                  className="p-3 rounded-2xl shrink-0"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    color: "var(--accent-primary)",
                  }}
                >
                  {effectiveKind === "video" ? (
                    <Video size={24} />
                  ) : (
                    <Eye size={24} />
                  )}
                </div>
                <div className="overflow-hidden">
                  {isProfessorContent && doctorBadge && (
                    <div className="mb-1 flex items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black border"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        {doctorBadge}
                      </span>
                    </div>
                  )}
                  <ShadcnDialogTitle className="text-lg md:text-xl font-black truncate">
                    {previewQuery.data?.fileName || file.fileName}
                  </ShadcnDialogTitle>
                </div>
              </div>

              {effectiveKind !== "video" && (
                <Button
                  onClick={handleDownloadWrapper}
                  disabled={downloading}
                  className="shrink-0 rounded-xl font-bold flex gap-2 border-none text-white shadow-lg disabled:opacity-70"
                  style={{ background: "var(--button-gradient)" }}
                >
                  {downloading ? (
                    <Loader2 className="animate-spin" size={18} />
                  ) : (
                    <Download size={18} />
                  )}
                  {downloading ? "جاري التجهيز..." : "تحميل الملف"}
                </Button>
              )}
            </div>

            {downloadErr && (
              <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-center">
                <p className="text-red-500 font-bold mb-3">{downloadErr}</p>
                <Button
                  variant="outline"
                  onClick={handleDownloadWrapper}
                  disabled={downloading}
                  className="text-red-500 border-red-500/30 hover:bg-red-500/20 font-bold disabled:opacity-70"
                >
                  إعادة المحاولة
                </Button>
              </div>
            )}

            <p
              className="mt-2 text-xs font-bold opacity-80"
              style={{ color: "var(--text-muted)" }}
            >
              {effectiveKind === "video"
                ? "محاضرة مرئية بوضع الخصوصية — لا يتم تحميل مشغّل الفيديو إلا بعد الضغط على زر التشغيل."
                : "ملاحظة: رابط التحميل مؤقت وقد ينتهي. إذا فشل التحميل اضغط \"تحميل الملف\" مرة أخرى."}
            </p>
          </ShadcnDialogHeader>

          <div
            className="flex-1 relative overflow-auto flex flex-col p-4 md:p-6"
            style={{ backgroundColor: "var(--bg-primary)" }}
          >
            {isProfessorContent && effectiveNote && (
              <div
                className="w-full max-w-4xl mx-auto mb-5 p-4 rounded-2xl border shrink-0"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                }}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <GraduationCap
                    className="w-4 h-4 shrink-0"
                    style={{ color: "var(--accent-primary)" }}
                  />
                  <span
                    className="text-xs font-black"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    رسالة مرفقة من {doctorBadge || "د. أستاذ المادة"}
                  </span>
                </div>
                <p
                  className="text-sm font-bold whitespace-pre-wrap break-words leading-relaxed"
                  style={{ color: "var(--text-primary)" }}
                >
                  {effectiveNote}
                </p>
              </div>
            )}

            <div className="flex-1 flex items-center justify-center min-h-[48vh] relative">
              {previewQuery.isLoading ? (
                <div
                  className="flex flex-col items-center justify-center gap-4"
                  style={{ color: "var(--text-muted)" }}
                >
                  <Loader2 className="animate-spin h-12 w-12" />
                  <p className="font-bold">جاري تجهيز العرض الآمن...</p>
                </div>
              ) : previewQuery.isError ? (
                <div className="flex flex-col items-center justify-center gap-4 text-red-500">
                  <FileWarning size={48} />
                  <p className="font-bold">
                    تعذّر تحميل العرض، المحتوى خاص أو غير متاح
                  </p>
                </div>
              ) : effectiveKind === "video" ? (
                <div className="w-full max-w-4xl mx-auto">
                  <YoutubeFacadePlayer
                    youtubeId={effectiveYoutubeId || ""}
                    title={previewQuery.data?.fileName || file.fileName}
                    onActivate={handleVideoActivate}
                  />
                </div>
              ) : isImage && absoluteUrl ? (
                <div
                  className="relative transition-transform duration-200 ease-out"
                  style={{ transform: `scale(${zoom})` }}
                >
                  <img
                    src={absoluteUrl}
                    alt={file.fileName}
                    loading="lazy"
                    className="max-w-full max-h-full rounded-lg shadow-2xl"
                  />
                </div>
              ) : isPdf && absoluteUrl ? (
                <iframe
                  src={`${absoluteUrl}#toolbar=1&navpanes=0&scrollbar=1`}
                  className="w-full h-[70vh] rounded-lg border shadow-inner bg-white"
                  title={file.fileName}
                />
              ) : (
                <div className="flex flex-col items-center text-center max-w-sm px-6">
                  <div
                    className="w-24 h-24 rounded-3xl flex items-center justify-center mb-6 border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-pink)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    <FileWarning size={48} strokeWidth={1.5} />
                  </div>
                  <h3 className="text-2xl font-black mb-2">
                    المعاينة غير مدعومة
                  </h3>
                  <p
                    className="font-bold mb-8"
                    style={{ color: "var(--text-muted)" }}
                  >
                    هذا النوع من الملفات يتطلب التنزيل المباشر ليتم عرضه على
                    جهازك.
                  </p>
                  <Button
                    onClick={handleDownloadWrapper}
                    disabled={downloading}
                    size="lg"
                    className="w-full rounded-2xl h-14 font-black text-lg gap-3 text-white disabled:opacity-70"
                    style={{ background: "var(--button-gradient)" }}
                  >
                    {downloading ? (
                      <Loader2 className="animate-spin" size={24} />
                    ) : (
                      <Download size={24} />
                    )}
                    {downloading ? "جاري تجهيز الرابط..." : "تحميل الملف"}
                  </Button>
                </div>
              )}

              {isImage && (
                <div
                  className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 p-2 backdrop-blur shadow-2xl rounded-2xl border z-10"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-pink)",
                  }}
                >
                  <Button
                    aria-label="تصغير"
                    variant="ghost"
                    size="icon"
                    onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.25))}
                    className="rounded-xl"
                  >
                    <ZoomOut size={20} />
                  </Button>
                  <span className="w-12 text-center font-black text-sm">
                    {Math.round(zoom * 100)}%
                  </span>
                  <Button
                    aria-label="تكبير"
                    variant="ghost"
                    size="icon"
                    onClick={() => setZoom((prev) => Math.min(3, prev + 0.25))}
                    className="rounded-xl"
                  >
                    <ZoomIn size={20} />
                  </Button>
                  <div
                    className="w-px h-6 mx-1"
                    style={{ backgroundColor: "var(--border-pink)" }}
                  />
                  <Button
                    aria-label="الحجم الأصلي"
                    variant="ghost"
                    size="icon"
                    onClick={() => setZoom(1)}
                    title="إعادة التعيين"
                    className="rounded-xl"
                  >
                    <Maximize2 size={20} />
                  </Button>
                </div>
              )}
            </div>

            <div className="w-full max-w-4xl mx-auto shrink-0 mt-8 mb-4">
              {isProfessorContent ? (
                <div
                  className="p-4 rounded-2xl border flex items-center justify-between gap-3 flex-wrap"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-pink)",
                  }}
                >
                  <span
                    className="text-xs md:text-sm font-bold"
                    style={{ color: "var(--text-muted)" }}
                  >
                    التعليقات والردود مغلقة على محتوى الأستاذ.
                  </span>
                  {canReportProfessorContent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setReportTarget({
                          id: file.id,
                          fileName: file.fileName,
                          subject: file.subject,
                        })
                      }
                      className="rounded-xl font-bold gap-1.5"
                      style={{
                        borderColor: "var(--border-pink)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      <Flag className="w-4 h-4" />
                      إبلاغ
                    </Button>
                  )}
                </div>
              ) : (
                <CommentsSection
                  fileId={file.id}
                  uploaderId={file.uploadedByStudentID}
                />
              )}
            </div>
          </div>
        </ShadcnDialogContent>
      </ShadcnDialog>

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
      />
    </>
  );
}
