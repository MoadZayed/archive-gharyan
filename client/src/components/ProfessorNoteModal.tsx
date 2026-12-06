import { useEffect } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { GraduationCap } from "lucide-react";

interface ProfessorNoteModalProps {
  open: boolean;
  fileId: number | null;
  doctorBadge: string | null;
  note: string | null;
  version: number;
  onClose: () => void;
}

/**
 * Displays the Professor's plain-text note ONCE per `professorNoteVersion`
 * after a student downloads the file or activates the video facade.
 */
export default function ProfessorNoteModal({
  open,
  fileId,
  doctorBadge,
  note,
  version,
  onClose,
}: ProfessorNoteModalProps) {
  const markSeenMutation = trpc.files.markProfessorNoteSeen.useMutation();

  useEffect(() => {
    if (open && fileId && version > 0) {
      markSeenMutation.mutate({ fileId, version });
    }
  }, [open, fileId, version]);

  if (!note) return null;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-w-md rounded-3xl p-6 border backdrop-blur-2xl"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
          color: "var(--text-primary)",
        }}
      >
        <DialogHeader className="text-right space-y-2">
          <div className="flex items-center gap-2.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ background: "var(--button-gradient)" }}
            >
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-black">
                رسالة من {doctorBadge || "د. أستاذ المادة"}
              </DialogTitle>
              <DialogDescription
                className="text-xs font-bold"
                style={{ color: "var(--text-muted)" }}
              >
                ملاحظة توجيهية مرفقة بهذا المحتوى
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div
          className="p-4 rounded-2xl border my-2"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border-pink)",
          }}
        >
          <p
            className="text-sm md:text-base font-bold whitespace-pre-wrap break-words leading-relaxed"
            style={{ color: "var(--text-primary)" }}
          >
            {note}
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl font-black text-white"
            style={{ background: "var(--button-gradient)" }}
          >
            تم الاطلاع
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
