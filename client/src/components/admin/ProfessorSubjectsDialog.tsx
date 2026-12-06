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
import { Input } from "@/components/ui/input";
import { COURSES } from "@/lib/academicData";
import { BookOpen, Check, Loader2 } from "lucide-react";

interface ProfessorSubjectsDialogProps {
  professor: {
    id: number;
    fullName: string;
    professorSubjects?: string | string[] | null;
  } | null;
  onClose: () => void;
  onSaved?: () => void;
}

export default function ProfessorSubjectsDialog({
  professor,
  onClose,
  onSaved,
}: ProfessorSubjectsDialogProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!professor) {
      setSelected([]);
      setSearch("");
      return;
    }
    try {
      if (Array.isArray(professor.professorSubjects)) {
        setSelected(professor.professorSubjects);
      } else if (typeof professor.professorSubjects === "string" && professor.professorSubjects.trim()) {
        const parsed = JSON.parse(professor.professorSubjects);
        setSelected(Array.isArray(parsed) ? parsed : []);
      } else {
        setSelected([]);
      }
    } catch {
      setSelected([]);
    }
  }, [professor]);

  const assignMutation = trpc.moderation.assignProfessorSubjects.useMutation({
    onSuccess: () => {
      toast.success("تم حفظ مواد الأستاذ وتوثيق التعديل في سجل التدقيق");
      onSaved?.();
      onClose();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر حفظ مواد الأستاذ");
    },
  });

  const allCourseLabels = COURSES.map((c) => `${c.code} - ${c.name}`);
  const filteredCourses = allCourseLabels.filter((label) =>
    label.toLowerCase().includes(search.trim().toLowerCase())
  );

  const toggleCourse = (label: string) => {
    setSelected((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  return (
    <Dialog open={Boolean(professor)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-w-lg rounded-3xl p-6 border backdrop-blur-2xl"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
          color: "var(--text-primary)",
        }}
      >
        <DialogHeader className="text-right">
          <DialogTitle className="text-xl font-black flex items-center gap-2">
            <BookOpen className="w-5 h-5" style={{ color: "var(--accent-primary)" }} />
            تعيين مواد الأستاذ: {professor?.fullName}
          </DialogTitle>
          <DialogDescription
            className="text-sm font-bold"
            style={{ color: "var(--text-muted)" }}
          >
            اختر المواد المصرح لهذا الأستاذ بالنشر فيها ({selected.length} مادة مختارة).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بكود أو اسم المادة..."
            className="h-11 rounded-xl font-bold border"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-pink)",
              color: "var(--text-primary)",
            }}
          />

          <div
            className="max-h-64 overflow-y-auto rounded-2xl border p-2 space-y-1.5"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border-pink)",
            }}
          >
            {filteredCourses.map((courseLabel) => {
              const active = selected.includes(courseLabel);
              return (
                <button
                  key={courseLabel}
                  type="button"
                  onClick={() => toggleCourse(courseLabel)}
                  className="w-full px-3.5 py-2.5 rounded-xl text-right text-sm font-bold flex items-center justify-between gap-2 transition-all cursor-pointer border"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--bg-cards)",
                          borderColor: "var(--accent-primary)",
                          color: "var(--accent-primary)",
                        }
                      : {
                          backgroundColor: "transparent",
                          borderColor: "transparent",
                          color: "var(--text-primary)",
                        }
                  }
                >
                  <span className="truncate">{courseLabel}</span>
                  {active && <Check className="w-4 h-4 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1 rounded-xl font-bold"
            style={{ borderColor: "var(--border-pink)" }}
          >
            إلغاء
          </Button>
          <Button
            type="button"
            disabled={assignMutation.isPending || !professor}
            onClick={() => {
              if (!professor) return;
              assignMutation.mutate({
                professorId: professor.id,
                subjects: selected,
              });
            }}
            className="flex-1 rounded-xl font-black text-white"
            style={{ background: "var(--button-gradient)" }}
          >
            {assignMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              "حفظ المواد"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
