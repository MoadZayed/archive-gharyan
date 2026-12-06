import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BookOpen, CheckCircle2, Loader2, Search, X } from "lucide-react";
import {
  MAX_STUDENT_SELECTED_COURSES,
  resolveSubjectMetadata,
  SEMESTER_COURSE_GROUPS,
} from "@shared/libraryCatalog";

interface EditSubjectsModalProps {
  open: boolean;
  onClose: () => void;
  initialSubjects: string[];
  onSaved: () => void;
}

export default function EditSubjectsModal({
  open,
  onClose,
  initialSubjects,
  onSaved,
}: EditSubjectsModalProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [activeSemester, setActiveSemester] = useState<string>(
    SEMESTER_COURSE_GROUPS[0].semester
  );
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (open) {
      const normalized = Array.from(
        new Set(
          initialSubjects.map((s) => resolveSubjectMetadata(s).canonicalLabel)
        )
      ).slice(0, MAX_STUDENT_SELECTED_COURSES);
      setSelected(normalized);
      setSearch("");
    }
  }, [open, initialSubjects]);

  const updateMutation = trpc.library.updateMySubjects.useMutation({
    onSuccess: () => {
      toast.success("تم حفظ مواد مكتبتك بنجاح");
      onSaved();
      onClose();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر حفظ المواد المختارة");
    },
  });

  const visibleCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return SEMESTER_COURSE_GROUPS.flatMap((g) => g.courses).filter(
        (c) =>
          c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
      );
    }
    return (
      SEMESTER_COURSE_GROUPS.find((g) => g.semester === activeSemester)
        ?.courses || []
    );
  }, [search, activeSemester]);

  const toggleCourse = (canonicalLabel: string) => {
    if (selected.includes(canonicalLabel)) {
      setSelected((prev) => prev.filter((x) => x !== canonicalLabel));
      return;
    }
    if (selected.length >= MAX_STUDENT_SELECTED_COURSES) {
      toast.error(
        `الحد الأقصى هو ${MAX_STUDENT_SELECTED_COURSES} مواد في الفصل الدراسي`
      );
      return;
    }
    setSelected((prev) => [...prev, canonicalLabel]);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        dir="rtl"
        className="max-w-2xl w-[95vw] max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-3xl border backdrop-blur-2xl"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
          color: "var(--text-primary)",
        }}
      >
        <DialogHeader
          className="p-5 md:p-6 border-b text-right shrink-0"
          style={{ borderColor: "var(--border-color)" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <DialogTitle className="text-xl font-black flex items-center gap-2">
                <BookOpen
                  className="w-5 h-5"
                  style={{ color: "var(--accent-primary)" }}
                />
                تعديل مواد مكتبتي
              </DialogTitle>
              <DialogDescription
                className="text-xs md:text-sm font-bold mt-1"
                style={{ color: "var(--text-muted)" }}
              >
                اختر موادك الحالية (حتى {MAX_STUDENT_SELECTED_COURSES} مواد)
                لتظهر ككتب على رفّك الدراسي.
              </DialogDescription>
            </div>
            <div
              className="px-3.5 py-1.5 rounded-2xl border text-sm font-black shrink-0"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--accent-primary)",
              }}
            >
              {selected.length} / {MAX_STUDENT_SELECTED_COURSES}
            </div>
          </div>

          <div className="relative mt-3">
            <Search
              className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
              style={{ color: "var(--text-muted)" }}
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم المادة أو رمزها (مثل ITSE303)..."
              className="pr-10 h-11 rounded-xl border font-bold text-sm"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-color)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          {!search.trim() && (
            <div className="flex items-center gap-1.5 overflow-x-auto pt-2 pb-1">
              {SEMESTER_COURSE_GROUPS.map((group) => {
                const isActive = activeSemester === group.semester;
                return (
                  <button
                    key={group.semester}
                    type="button"
                    onClick={() => setActiveSemester(group.semester)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors shrink-0 cursor-pointer"
                    style={
                      isActive
                        ? {
                            background: "var(--button-gradient)",
                            borderColor: "transparent",
                            color: "#ffffff",
                          }
                        : {
                            backgroundColor: "var(--bg-secondary)",
                            borderColor: "var(--border-color)",
                            color: "var(--text-primary)",
                          }
                    }
                  >
                    {group.semester}
                  </button>
                );
              })}
            </div>
          )}
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
          {selected.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-3 border-b" style={{ borderColor: "var(--border-color)" }}>
              {selected.map((label) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => toggleCourse(label)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border cursor-pointer"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--accent-primary)",
                    color: "var(--text-primary)",
                  }}
                >
                  <span>{label}</span>
                  <X
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--accent-primary)" }}
                  />
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {visibleCourses.map((course) => {
              const label = `${course.code} - ${course.name}`;
              const isSelected = selected.includes(label);
              const disabled =
                !isSelected && selected.length >= MAX_STUDENT_SELECTED_COURSES;

              return (
                <button
                  key={course.code}
                  type="button"
                  disabled={disabled}
                  onClick={() => toggleCourse(label)}
                  className="p-3.5 rounded-2xl border text-right flex items-center justify-between gap-3 transition-all cursor-pointer disabled:opacity-45"
                  style={
                    isSelected
                      ? {
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--accent-primary)",
                        }
                      : {
                          backgroundColor: "var(--bg-primary)",
                          borderColor: "var(--border-color)",
                        }
                  }
                >
                  <div className="min-w-0">
                    <p className="font-black text-sm truncate">{course.name}</p>
                    <p
                      dir="ltr"
                      className="text-[11px] font-bold text-right"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {course.code}
                    </p>
                  </div>
                  {isSelected && (
                    <CheckCircle2
                      className="w-5 h-5 shrink-0"
                      style={{ color: "var(--accent-primary)" }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <DialogFooter
          className="p-4 md:p-5 border-t gap-2 shrink-0"
          style={{ borderColor: "var(--border-color)" }}
        >
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="flex-1 rounded-xl font-bold"
            style={{ borderColor: "var(--border-color)" }}
          >
            إلغاء
          </Button>
          <Button
            type="button"
            disabled={updateMutation.isPending}
            onClick={() => updateMutation.mutate({ subjects: selected })}
            className="flex-1 rounded-xl font-black text-white"
            style={{ background: "var(--button-gradient)" }}
          >
            {updateMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              "حفظ التعديلات"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
