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
import { ArrowRight, Loader2, Trash2, ExternalLink, Calendar, Search, EyeOff, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import PermanentDeleteDialog from "@/components/admin/PermanentDeleteDialog";

export default function ProfessorFiles() {
  const [, navigate] = useLocation();
  useDocumentTitle("إدارة ملفاتي");

  const [search, setSearch] = useState("");
  const [viewFilter, setViewFilter] = useState<"active" | "hidden">("active");
  const [hardDeleteTarget, setHardDeleteTarget] = useState<{ id: number; fileName: string } | null>(null);
  const [hardDeleteError, setHardDeleteError] = useState<string | null>(null);

  const { data: files, isLoading, refetch } = trpc.professor.myFiles.useQuery();

  const hideMutation = trpc.professor.deleteMyFile.useMutation({
    onSuccess: () => {
      toast.success("تم إخفاء الملف مؤقتاً ويمكن استعادته لاحقاً");
      refetch();
    },
    onError: (err) => toast.error(err.message || "تعذّر إخفاء الملف مؤقتاً"),
  });

  const restoreMutation = trpc.professor.restoreMyFile.useMutation({
    onSuccess: () => {
      toast.success("تمت استعادة الملف بنجاح");
      refetch();
    },
    onError: (err) => toast.error(err.message || "تعذّرت استعادة الملف"),
  });

  const hardDeleteMutation = trpc.professor.hardDeleteMyFile.useMutation({
    onSuccess: () => {
      setHardDeleteError(null);
      setHardDeleteTarget(null);
      toast.success("تم حذف الملف ونسخته المخزّنة نهائياً");
      refetch();
    },
    onError: (err) => {
      setHardDeleteError(err.message || "تعذّر حذف الملف نهائياً من التخزين، يرجى المحاولة مرة أخرى.");
    },
  });

  const allFiles = files || [];
  const activeCount = allFiles.filter((f) => !f.deletedAt).length;
  const hiddenCount = allFiles.filter((f) => Boolean(f.deletedAt)).length;

  const filteredFiles = allFiles.filter((f) => {
    const matchesSearch =
      f.fileName.toLowerCase().includes(search.toLowerCase()) ||
      f.subject.toLowerCase().includes(search.toLowerCase());
    if (viewFilter === "active") return matchesSearch && !f.deletedAt;
    return matchesSearch && Boolean(f.deletedAt);
  });

  return (
    <div className="min-h-screen p-4 md:p-8 relative" style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }} dir="rtl">
      <div className="absolute left-4 md:left-8 top-4 md:top-8 z-50 flex gap-2">
        <ThemeToggle />
        <Button
          variant="outline"
          size="icon"
          aria-label="العودة إلى لوحة الأستاذ"
          onClick={() => navigate("/professor/dashboard")}
          className="rounded-xl w-11 h-11 bg-[var(--glass-white)] border-[var(--border-pink)]"
        >
          <ArrowRight size={19} aria-hidden="true" />
        </Button>
      </div>

      <div className="container max-w-5xl mx-auto pt-16 relative z-10">
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-semibold mb-2">إدارة ملفاتي</h1>
          <p className="text-[var(--text-muted)] text-sm">تصفح ملفاتك، أخفِها مؤقتاً أو استعدها أو احذفها نهائياً</p>
        </div>

        <div className="mb-6 flex flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="relative w-full max-w-md">
            <Search className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] w-4 h-4" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث باسم الملف أو المادة..."
              className="pl-4 pr-11 h-12 rounded-xl bg-[var(--glass-white)] border-[var(--border-pink)]"
            />
          </div>

          <div className="flex w-fit items-center gap-1 rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              aria-pressed={viewFilter === "active"}
              onClick={() => setViewFilter("active")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                viewFilter === "active" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              النشطة ({activeCount})
            </button>
            <button
              type="button"
              aria-pressed={viewFilter === "hidden"}
              onClick={() => setViewFilter("hidden")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                viewFilter === "hidden" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              المخفية مؤقتاً ({hiddenCount})
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="animate-spin text-primary w-10 h-10" aria-hidden="true" />
          </div>
        ) : filteredFiles.length === 0 ? (
          <Card className="p-12 text-center rounded-2xl bg-[var(--bg-cards)] border-[var(--border-pink)]">
            <p className="text-base font-medium text-[var(--text-muted)]">لا توجد ملفات في هذا القسم</p>
          </Card>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {filteredFiles.map((f) => (
              <Card key={f.id} className="p-5 rounded-2xl bg-[var(--bg-cards)] border-[var(--border-pink)] shadow-sm">
                <div className="flex justify-between items-start mb-3">
                  <div className="overflow-hidden">
                    <h3 className="font-semibold text-lg truncate mb-1" dir="ltr" title={f.fileName}>{f.fileName}</h3>
                    <p className="text-[var(--text-muted)] text-sm">{f.subject}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-medium shrink-0 ml-2 rounded-full px-3 py-1 border",
                      f.deletedAt
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                        : f.status === "approved"
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20"
                          : f.status === "pending"
                            ? "bg-amber-500/10 text-amber-600 border-amber-500/20"
                            : "bg-red-500/10 text-red-500 border-red-500/20"
                    )}
                  >
                    {f.deletedAt ? "مخفي مؤقتاً" : f.status === "approved" ? "مقبول" : f.status === "pending" ? "قيد المراجعة" : "مرفوض"}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-2 mb-5 text-[var(--text-muted)] text-xs">
                  <span className="flex items-center gap-1 bg-[var(--glass-white)] px-2 py-1 rounded-md border border-[var(--border-pink)]">
                    <Calendar size={13} aria-hidden="true" />
                    {new Date(f.createdAt).toLocaleDateString("ar-LY")}
                  </span>
                  {f.lectureNumber && (
                    <span className="bg-[var(--glass-white)] px-2 py-1 rounded-md border border-[var(--border-pink)]">
                      محاضرة {f.lectureNumber}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {!f.deletedAt && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 rounded-xl"
                      onClick={() => window.open(buildApiUrl(`/api/files/download/${f.id}`), "_blank")}
                    >
                      <ExternalLink size={14} aria-hidden="true" />
                      <span>عرض / تنزيل</span>
                    </Button>
                  )}

                  {!f.deletedAt ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={hideMutation.isPending}
                      onClick={() => hideMutation.mutate({ fileId: f.id })}
                      className="gap-1.5 rounded-xl"
                      aria-label={`إخفاء مؤقتاً للملف ${f.fileName}`}
                    >
                      <EyeOff size={14} aria-hidden="true" />
                      <span>إخفاء مؤقتاً</span>
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={restoreMutation.isPending}
                      onClick={() => restoreMutation.mutate({ fileId: f.id })}
                      className="gap-1.5 rounded-xl text-emerald-700 dark:text-emerald-300"
                      aria-label={`استعادة الملف ${f.fileName}`}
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
                      setHardDeleteTarget({ id: f.id, fileName: f.fileName });
                    }}
                    className="gap-1.5 rounded-xl"
                    aria-label={`حذف نهائي للملف ${f.fileName}`}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>حذف نهائي</span>
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        <PermanentDeleteDialog
          open={Boolean(hardDeleteTarget)}
          onOpenChange={(o) => {
            if (!o) {
              setHardDeleteTarget(null);
              setHardDeleteError(null);
            }
          }}
          title="تأكيد الحذف النهائي للملف"
          itemName={hardDeleteTarget?.fileName || ""}
          impactItems={[
            "سيُحذف سجل الملف نهائياً مع التقييمات والتعليقات والروابط التابعة له.",
            "ستُحذف النسخة الفعلية من التخزين السحابي أو المحلي.",
          ]}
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
