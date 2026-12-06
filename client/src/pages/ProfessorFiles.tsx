import { useState } from "react";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { buildApiUrl } from "@/lib/apiBase";
import { toast } from "sonner";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Loader2,
  Trash2,
  ExternalLink,
  Calendar,
  Search,
  EyeOff,
  RotateCcw,
  Eye,
  Download,
  Users,
  Video,
  FileText,
  GraduationCap,
  Play,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import PermanentDeleteDialog from "@/components/admin/PermanentDeleteDialog";
import YoutubeFacadePlayer from "@/components/YoutubeFacadePlayer";
import {
  MAX_PROFESSOR_NOTE_LENGTH,
  validateProfessorNote,
} from "@shared/professorPortal";

export default function ProfessorFiles() {
  const [, navigate] = useLocation();
  useDocumentTitle("إدارة منشوراتي");

  const [search, setSearch] = useState("");
  const [viewFilter, setViewFilter] = useState<"active" | "hidden">("active");
  const [hardDeleteTarget, setHardDeleteTarget] = useState<{
    id: number;
    fileName: string;
    kind?: string;
  } | null>(null);
  const [hardDeleteError, setHardDeleteError] = useState<string | null>(null);

  const [noteTarget, setNoteTarget] = useState<{
    id: number;
    title: string;
    currentNote: string;
    version: number;
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  const [videoPreview, setVideoPreview] = useState<{
    title: string;
    youtubeId: string;
  } | null>(null);

  const { data: files, isLoading, refetch } = trpc.professor.myFiles.useQuery();

  const hideMutation = trpc.professor.deleteMyFile.useMutation({
    onSuccess: () => {
      toast.success("تم إخفاء المنشور مؤقتاً ويمكن استعادته لاحقاً");
      refetch();
    },
    onError: (err) => toast.error(err.message || "تعذّر الإخفاء المؤقت"),
  });

  const restoreMutation = trpc.professor.restoreMyFile.useMutation({
    onSuccess: () => {
      toast.success("تمت استعادة المنشور بنجاح");
      refetch();
    },
    onError: (err) => toast.error(err.message || "تعذّرت الاستعادة"),
  });

  const hardDeleteMutation = trpc.professor.hardDeleteMyFile.useMutation({
    onSuccess: () => {
      setHardDeleteError(null);
      setHardDeleteTarget(null);
      toast.success("تم حذف المنشور نهائياً");
      refetch();
    },
    onError: (err) => {
      setHardDeleteError(
        err.message ||
          "تعذّر حذف المنشور نهائياً، يرجى المحاولة مرة أخرى."
      );
    },
  });

  const updateNoteMutation = trpc.professor.updateNote.useMutation({
    onSuccess: (res) => {
      toast.success(
        res.professorNote
          ? `تم تحديث رسالة الطلاب (نسخة #${res.professorNoteVersion})`
          : "تم مسح الرسالة المرفقة"
      );
      setNoteTarget(null);
      refetch();
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر حفظ الرسالة");
    },
  });

  const allFiles = files || [];
  const activeCount = allFiles.filter((f) => !f.deletedAt).length;
  const hiddenCount = allFiles.filter((f) => Boolean(f.deletedAt)).length;

  const filteredFiles = allFiles.filter((f) => {
    const label = (f.title || f.fileName || "").toLowerCase();
    const matchesSearch =
      label.includes(search.toLowerCase()) ||
      f.subject.toLowerCase().includes(search.toLowerCase());
    if (viewFilter === "active") return matchesSearch && !f.deletedAt;
    return matchesSearch && Boolean(f.deletedAt);
  });

  const handleSaveNote = () => {
    if (!noteTarget) return;
    const check = validateProfessorNote(noteDraft);
    if (!check.valid) {
      toast.error(check.message);
      return;
    }
    updateNoteMutation.mutate({
      fileId: noteTarget.id,
      professorNote: check.value,
    });
  };

  return (
    <div
      className="min-h-screen p-4 md:p-8 pb-24 md:pb-12 relative"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button
          variant="outline"
          size="icon"
          aria-label="العودة إلى لوحة الأستاذ"
          onClick={() => navigate("/professor/dashboard")}
          className="rounded-xl w-11 h-11 border"
          style={{
            backgroundColor: "var(--glass-white)",
            borderColor: "var(--border-pink)",
          }}
        >
          <ArrowRight size={19} aria-hidden="true" />
        </Button>
      </div>

      <div className="container max-w-5xl mx-auto pt-16 relative z-10">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-black mb-2">
            إدارة منشوراتي
          </h1>
          <p className="text-sm font-bold" style={{ color: "var(--text-muted)" }}>
            تابع إحصاءات الوصول المجمَّعة، عدّل رسائلك التوجيهية للطلاب، أو أخفِ
            المنشورات
          </p>
        </div>

        <div className="mb-6 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="relative w-full max-w-md">
            <Search
              className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4"
              style={{ color: "var(--text-muted)" }}
              aria-hidden="true"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالعنوان أو المادة..."
              className="pl-4 pr-11 h-12 rounded-xl border"
              style={{
                backgroundColor: "var(--glass-white)",
                borderColor: "var(--border-pink)",
              }}
            />
          </div>

          <div
            className="flex w-fit items-center gap-1 rounded-xl border p-1"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
            }}
          >
            <button
              type="button"
              aria-pressed={viewFilter === "active"}
              onClick={() => setViewFilter("active")}
              className="rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer"
              style={
                viewFilter === "active"
                  ? {
                      background: "var(--button-gradient)",
                      color: "#ffffff",
                    }
                  : { color: "var(--text-muted)" }
              }
            >
              النشطة ({activeCount})
            </button>
            <button
              type="button"
              aria-pressed={viewFilter === "hidden"}
              onClick={() => setViewFilter("hidden")}
              className="rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer"
              style={
                viewFilter === "hidden"
                  ? {
                      background: "var(--button-gradient)",
                      color: "#ffffff",
                    }
                  : { color: "var(--text-muted)" }
              }
            >
              المخفية مؤقتاً ({hiddenCount})
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2
              className="animate-spin w-10 h-10"
              style={{ color: "var(--accent-primary)" }}
              aria-hidden="true"
            />
          </div>
        ) : filteredFiles.length === 0 ? (
          <Card
            className="p-12 text-center rounded-2xl border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
            }}
          >
            <p
              className="text-base font-bold"
              style={{ color: "var(--text-muted)" }}
            >
              لا توجد منشورات في هذا القسم
            </p>
          </Card>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredFiles.map((f) => {
              const isVideo = f.kind === "video";
              const displayTitle = f.title || f.fileName;
              return (
                <Card
                  key={f.id}
                  className="p-5 rounded-2xl border shadow-sm flex flex-col justify-between"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-pink)",
                  }}
                >
                  <div>
                    <div className="flex justify-between items-start gap-2 mb-3">
                      <div className="overflow-hidden">
                        <div className="flex items-center gap-1.5 mb-1">
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black border"
                            style={{
                              backgroundColor: "var(--bg-secondary)",
                              borderColor: "var(--border-pink)",
                              color: "var(--accent-primary)",
                            }}
                          >
                            {isVideo ? (
                              <>
                                <Video className="w-3 h-3" />
                                محاضرة يوتيوب
                              </>
                            ) : (
                              <>
                                <FileText className="w-3 h-3" />
                                ملف دراسي
                              </>
                            )}
                          </span>
                        </div>
                        <h3
                          className="font-black text-base md:text-lg truncate mb-0.5"
                          title={displayTitle}
                        >
                          {displayTitle}
                        </h3>
                        <p
                          className="text-sm font-bold"
                          style={{ color: "var(--text-muted)" }}
                        >
                          {f.subject}
                        </p>
                      </div>

                      <Badge
                        variant="outline"
                        className={cn(
                          "font-bold shrink-0 rounded-full px-3 py-1 border",
                          f.deletedAt
                            ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
                            : "bg-emerald-500/10 text-emerald-600 border-emerald-500/20"
                        )}
                      >
                        {f.deletedAt ? "مخفي مؤقتاً" : "منشور"}
                      </Badge>
                    </div>

                    {/* Anonymous Aggregated Stats (NO student names) */}
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      <div
                        className="p-2.5 rounded-xl border text-center"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                        }}
                      >
                        <div
                          className="flex items-center justify-center gap-1 text-[11px] font-bold mb-0.5"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          المشاهدات
                        </div>
                        <div className="font-black text-sm">{f.views ?? 0}</div>
                      </div>

                      <div
                        className="p-2.5 rounded-xl border text-center"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                        }}
                      >
                        <div
                          className="flex items-center justify-center gap-1 text-[11px] font-bold mb-0.5"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <Download className="w-3.5 h-3.5" />
                          التحميلات
                        </div>
                        <div className="font-black text-sm">
                          {f.downloads ?? 0}
                        </div>
                      </div>

                      <div
                        className="p-2.5 rounded-xl border text-center"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                        }}
                      >
                        <div
                          className="flex items-center justify-center gap-1 text-[11px] font-bold mb-0.5"
                          style={{ color: "var(--text-muted)" }}
                        >
                          <Users className="w-3.5 h-3.5" />
                          طلاب مختلفون
                        </div>
                        <div className="font-black text-sm">
                          {f.uniqueStudentsCount ?? 0}
                        </div>
                      </div>
                    </div>

                    {f.professorNote && (
                      <div
                        className="mb-3 p-3 rounded-xl border text-xs font-bold"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                        }}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span style={{ color: "var(--accent-primary)" }}>
                            رسالة مرفقة للطلاب
                          </span>
                          <span style={{ color: "var(--text-muted)" }}>
                            نسخة #{f.professorNoteVersion ?? 1}
                          </span>
                        </div>
                        <p className="line-clamp-2 whitespace-pre-wrap">
                          {f.professorNote}
                        </p>
                      </div>
                    )}

                    <div
                      className="flex flex-wrap gap-2 mb-4 text-xs font-bold"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <span
                        className="flex items-center gap-1 px-2 py-1 rounded-md border"
                        style={{
                          backgroundColor: "var(--glass-white)",
                          borderColor: "var(--border-pink)",
                        }}
                      >
                        <Calendar size={13} aria-hidden="true" />
                        {new Date(f.createdAt).toLocaleDateString("ar-LY")}
                      </span>
                      {f.lectureNumber && (
                        <span
                          className="px-2 py-1 rounded-md border"
                          style={{
                            backgroundColor: "var(--glass-white)",
                            borderColor: "var(--border-pink)",
                          }}
                        >
                          محاضرة {f.lectureNumber}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t" style={{ borderColor: "var(--border-pink)" }}>
                    {!f.deletedAt && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 rounded-xl font-bold"
                        style={{ borderColor: "var(--border-pink)" }}
                        onClick={() => {
                          if (isVideo && f.youtubeId) {
                            setVideoPreview({
                              title: displayTitle,
                              youtubeId: f.youtubeId,
                            });
                          } else {
                            window.open(
                              buildApiUrl(`/api/files/download/${f.id}`),
                              "_blank"
                            );
                          }
                        }}
                      >
                        {isVideo ? (
                          <>
                            <Play size={14} aria-hidden="true" />
                            <span>معاينة الفيديو</span>
                          </>
                        ) : (
                          <>
                            <ExternalLink size={14} aria-hidden="true" />
                            <span>عرض / تنزيل</span>
                          </>
                        )}
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 rounded-xl font-bold"
                      style={{
                        borderColor: "var(--border-pink)",
                        color: "var(--accent-primary)",
                      }}
                      onClick={() => {
                        setNoteTarget({
                          id: f.id,
                          title: displayTitle,
                          currentNote: f.professorNote || "",
                          version: f.professorNoteVersion || 0,
                        });
                        setNoteDraft(f.professorNote || "");
                      }}
                    >
                      <GraduationCap size={14} aria-hidden="true" />
                      <span>
                        {f.professorNote ? "تعديل الرسالة" : "رسالة للطلاب"}
                      </span>
                    </Button>

                    {!f.deletedAt ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={hideMutation.isPending}
                        onClick={() => hideMutation.mutate({ fileId: f.id })}
                        className="gap-1.5 rounded-xl font-bold"
                        style={{ borderColor: "var(--border-pink)" }}
                        aria-label={`إخفاء مؤقتاً لـ ${displayTitle}`}
                      >
                        <EyeOff size={14} aria-hidden="true" />
                        <span>إخفاء</span>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={restoreMutation.isPending}
                        onClick={() => restoreMutation.mutate({ fileId: f.id })}
                        className="gap-1.5 rounded-xl font-bold text-emerald-600"
                        style={{ borderColor: "var(--border-pink)" }}
                        aria-label={`استعادة ${displayTitle}`}
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>استعادة</span>
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setHardDeleteError(null);
                        setHardDeleteTarget({
                          id: f.id,
                          fileName: displayTitle,
                          kind: f.kind,
                        });
                      }}
                      className="gap-1.5 rounded-xl font-bold"
                      aria-label={`حذف نهائي لـ ${displayTitle}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                      <span>حذف نهائي</span>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Edit Professor Note Dialog */}
        <Dialog
          open={Boolean(noteTarget)}
          onOpenChange={(o) => !o && setNoteTarget(null)}
        >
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
              <DialogTitle className="text-lg font-black flex items-center gap-2">
                <GraduationCap
                  className="w-5 h-5"
                  style={{ color: "var(--accent-primary)" }}
                />
                رسالة توجيهية للطلاب
              </DialogTitle>
              <DialogDescription
                className="text-xs font-bold"
                style={{ color: "var(--text-muted)" }}
              >
                {noteTarget?.title} — كل تعديل يرفع رقم النسخة ليظهر التنبيه
                للطلاب من جديد عند الفتح أو التنزيل.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2 py-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span style={{ color: "var(--text-muted)" }}>
                  نص صرف فقط (بلا HTML وبلا روابط)
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  {noteDraft.length}/{MAX_PROFESSOR_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                maxLength={MAX_PROFESSOR_NOTE_LENGTH}
                rows={4}
                placeholder="اكتب ملاحظتك التوجيهية للطلاب (أو اترك الحقل فارغاً لإزالة الرسالة)..."
                className="w-full p-3.5 rounded-2xl border font-bold text-sm resize-none outline-none focus:ring-2 focus:ring-primary"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border-pink)",
                  color: "var(--text-primary)",
                }}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNoteTarget(null)}
                className="flex-1 rounded-xl font-bold"
                style={{ borderColor: "var(--border-pink)" }}
              >
                إلغاء
              </Button>
              <Button
                type="button"
                disabled={updateNoteMutation.isPending}
                onClick={handleSaveNote}
                className="flex-1 rounded-xl font-black text-white"
                style={{ background: "var(--button-gradient)" }}
              >
                {updateNoteMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "حفظ الرسالة"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Video Facade Preview Dialog for Professor */}
        <Dialog
          open={Boolean(videoPreview)}
          onOpenChange={(o) => !o && setVideoPreview(null)}
        >
          <DialogContent
            dir="rtl"
            className="max-w-3xl rounded-3xl p-6 border backdrop-blur-2xl"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--text-primary)",
            }}
          >
            <DialogHeader className="text-right">
              <DialogTitle className="text-lg font-black truncate">
                {videoPreview?.title}
              </DialogTitle>
            </DialogHeader>
            {videoPreview && (
              <YoutubeFacadePlayer
                youtubeId={videoPreview.youtubeId}
                title={videoPreview.title}
              />
            )}
          </DialogContent>
        </Dialog>

        <PermanentDeleteDialog
          open={Boolean(hardDeleteTarget)}
          onOpenChange={(o) => {
            if (!o) {
              setHardDeleteTarget(null);
              setHardDeleteError(null);
            }
          }}
          title="تأكيد الحذف النهائي"
          itemName={hardDeleteTarget?.fileName || ""}
          impactItems={
            hardDeleteTarget?.kind === "video"
              ? [
                  "سيُحذف سجل المحاضرة المرئية وإحصاءاتها ورسالتها المرفقة نهائياً من المنصة.",
                ]
              : [
                  "سيُحذف سجل الملف نهائياً مع الإحصاءات والروابط التابعة له.",
                  "ستُحذف النسخة الفعلية من التخزين السحابي أو المحلي.",
                ]
          }
          isSubmitting={hardDeleteMutation.isPending}
          errorMessage={hardDeleteError}
          onConfirm={() => {
            if (!hardDeleteTarget) return;
            setHardDeleteError(null);
            hardDeleteMutation.mutate({ fileId: hardDeleteTarget.id });
          }}
        />
      </div>
    </div>
  );
}
