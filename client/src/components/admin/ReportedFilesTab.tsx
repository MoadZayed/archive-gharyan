import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Flag,
  Loader2,
  Eye,
  EyeOff,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  REPORT_REASON_LABELS,
  type ReportReasonCategory,
} from "@shared/moderationPolicy";
import FilePreviewModal from "@/components/FilePreviewModal";
import { downloadArchiveFile } from "@/lib/archiveDownload";

const PAGE_SIZE = 15;

export default function ReportedFilesTab() {
  const [page, setPage] = useState(0);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [previewFile, setPreviewFile] = useState<{
    id: number;
    fileName: string;
    fileUrl: string;
    mimeType: string;
    uploadedByStudentID: number;
  } | null>(null);

  const listQuery = trpc.moderation.listReportedFiles.useQuery({
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const resolveMutation = trpc.moderation.resolveFileReports.useMutation({
    onSuccess: (res) => {
      toast.success(res.message);
      listQuery.refetch();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّرت معالجة البلاغ");
    },
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  if (listQuery.isLoading) {
    return (
      <div className="p-16 flex justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5" dir="rtl">
      <Card
        className="p-6 rounded-3xl border shadow-lg flex items-center justify-between gap-4"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
          color: "var(--text-primary)",
        }}
      >
        <div className="flex items-center gap-3.5">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md"
            style={{ background: "var(--button-gradient)" }}
          >
            <Flag className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-black">بلاغات الملفات النشطة</h2>
            <p className="text-xs md:text-sm font-bold" style={{ color: "var(--text-muted)" }}>
              عدد الملفات المبلَّغ عنها حالياً: {total}
            </p>
          </div>
        </div>
      </Card>

      {items.length === 0 ? (
        <Card
          className="p-14 text-center rounded-3xl border"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-muted)",
          }}
        >
          <p className="font-black text-lg">لا توجد بلاغات معلّقة للمراجعة حالياً</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((file) => {
            const noteText = notes[file.id] ?? "";
            return (
              <Card
                key={file.id}
                className="p-6 rounded-3xl border shadow-md space-y-4"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              >
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"
                  style={{ borderColor: "var(--border-pink)" }}
                >
                  <div>
                    <h3 className="font-black text-base md:text-lg">{file.fileName}</h3>
                    <p className="text-xs md:text-sm font-bold mt-0.5" style={{ color: "var(--text-muted)" }}>
                      المادة: {file.subject} • البلاغات: {file.reportsCount}
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPreviewFile({
                        id: file.id,
                        fileName: file.fileName,
                        fileUrl: file.fileUrl,
                        mimeType: file.mimeType,
                        uploadedByStudentID: file.uploadedByStudentID,
                      })
                    }
                    className="rounded-xl font-bold gap-1.5"
                    style={{ borderColor: "var(--border-pink)" }}
                  >
                    <Eye className="w-4 h-4" />
                    معاينة الملف
                  </Button>
                </div>

                {file.reports.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-black" style={{ color: "var(--text-muted)" }}>
                      تفاصيل البلاغات الواردة (نص صرف):
                    </p>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {file.reports.map((rep) => {
                        const catLabel =
                          REPORT_REASON_LABELS[rep.reasonCategory as ReportReasonCategory] ||
                          REPORT_REASON_LABELS.other;
                        return (
                          <div
                            key={rep.id}
                            className="p-3 rounded-2xl border text-xs md:text-sm flex flex-col gap-1"
                            style={{
                              backgroundColor: "var(--bg-secondary)",
                              borderColor: "var(--border-pink)",
                            }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="font-black px-2 py-0.5 rounded-md border"
                                style={{
                                  backgroundColor: "var(--bg-cards)",
                                  borderColor: "var(--border-pink)",
                                  color: "var(--accent-primary)",
                                }}
                              >
                                {catLabel}
                              </span>
                              <span style={{ color: "var(--text-muted)" }}>
                                {new Date(rep.createdAt).toLocaleDateString("ar-LY")}
                              </span>
                            </div>
                            {(rep.details || rep.reason) && (
                              <p className="font-bold break-words">
                                {rep.details || rep.reason}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [file.id]: e.target.value }))
                    }
                    maxLength={500}
                    placeholder="ملاحظة الإجراء الإداري للسجل (اختياري)..."
                    className="w-full h-11 px-4 rounded-xl text-sm font-bold border outline-none"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-primary)",
                    }}
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={resolveMutation.isPending}
                      onClick={() =>
                        resolveMutation.mutate({
                          fileId: file.id,
                          decision: "confirm_and_hide",
                          note: noteText || undefined,
                        })
                      }
                      className="rounded-xl font-black gap-1.5"
                    >
                      <EyeOff className="w-4 h-4" />
                      تأكيد البلاغ وإخفاء الملف
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={resolveMutation.isPending}
                      onClick={() =>
                        resolveMutation.mutate({
                          fileId: file.id,
                          decision: "dismiss",
                          note: noteText || undefined,
                        })
                      }
                      className="rounded-xl font-black gap-1.5"
                      style={{
                        borderColor: "var(--border-pink)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      تبرئة الملف وتصفير البلاغات
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-3">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-xl font-bold gap-1"
              >
                <ChevronRight className="w-4 h-4" />
                السابق
              </Button>
              <span className="text-xs font-black" style={{ color: "var(--text-muted)" }}>
                صفحة {page + 1} من {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-xl font-bold gap-1"
              >
                التالي
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      )}

      <FilePreviewModal
        isOpen={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        file={previewFile}
        onDownload={() => {
          if (previewFile) {
            void downloadArchiveFile(previewFile.id, previewFile.fileName);
          }
        }}
      />
    </div>
  );
}
