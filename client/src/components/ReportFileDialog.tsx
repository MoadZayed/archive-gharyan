import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Flag, Loader2 } from "lucide-react";
import {
  REPORT_REASON_CATEGORIES,
  REPORT_REASON_LABELS,
  type ReportReasonCategory,
} from "@shared/moderationPolicy";

interface ReportFileDialogProps {
  file: { id: number; fileName?: string; subject?: string } | null;
  onClose: () => void;
  onReported?: () => void;
}

export default function ReportFileDialog({
  file,
  onClose,
  onReported,
}: ReportFileDialogProps) {
  const [reasonCategory, setReasonCategory] =
    useState<ReportReasonCategory>("wrong_subject");
  const [details, setDetails] = useState("");

  useEffect(() => {
    if (file) {
      setReasonCategory("wrong_subject");
      setDetails("");
    }
  }, [file]);

  const reportMutation = trpc.files.report.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      onReported?.();
      onClose();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر إرسال البلاغ حالياً، حاول مرة أخرى.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    reportMutation.mutate({
      fileId: file.id,
      reasonCategory,
      details: details.trim() || undefined,
    });
  };

  return (
    <Dialog open={Boolean(file)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-w-md rounded-3xl p-6 border backdrop-blur-2xl"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
          color: "var(--text-primary)",
        }}
      >
        <DialogHeader className="text-right">
          <DialogTitle className="text-xl font-black flex items-center gap-2">
            <Flag className="w-5 h-5" style={{ color: "var(--accent-primary)" }} />
            الإبلاغ عن ملف
          </DialogTitle>
          <DialogDescription
            className="font-bold text-sm"
            style={{ color: "var(--text-muted)" }}
          >
            {file?.fileName
              ? `اختر سبب الإبلاغ عن "${file.fileName}" ليتمكن المشرفون من مراجعته.`
              : "اختر سبب الإبلاغ ليتمكن المشرفون من مراجعة الملف."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-2 gap-2.5">
            {REPORT_REASON_CATEGORIES.map((cat) => {
              const selected = reasonCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setReasonCategory(cat)}
                  className="px-3 py-3 rounded-xl text-xs md:text-sm font-black border text-right transition-all cursor-pointer"
                  style={
                    selected
                      ? {
                          background: "var(--button-gradient)",
                          borderColor: "transparent",
                          color: "#ffffff",
                        }
                      : {
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                          color: "var(--text-primary)",
                        }
                  }
                >
                  {REPORT_REASON_LABELS[cat]}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <label
              className="block text-xs font-black"
              style={{ color: "var(--text-muted)" }}
            >
              توضيح إضافي (اختياري)
            </label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="أضف ملاحظة مختصرة تساعد المشرف في التحقق..."
              className="w-full p-3 rounded-xl text-sm font-bold border outline-none resize-none"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1 rounded-xl font-bold"
              style={{
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              disabled={reportMutation.isPending}
              className="flex-1 rounded-xl font-black text-white"
              style={{ background: "var(--button-gradient)" }}
            >
              {reportMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "إرسال البلاغ"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
