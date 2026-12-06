import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  FileWarning,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

type TakedownStatus = "new" | "in_progress" | "resolved";

const ROLE_LABELS: Record<string, string> = {
  professor: "أستاذ المادة",
  administration: "إدارة الكلية",
  rights_holder: "صاحب الحقوق",
  student: "طالب",
  other: "أخرى",
};

const STATUS_LABELS: Record<TakedownStatus, string> = {
  new: "جديد",
  in_progress: "قيد المعالجة",
  resolved: "تم",
};

const PAGE_SIZE = 15;

export default function TakedownRequestsTab() {
  const [statusFilter, setStatusFilter] = useState<"all" | TakedownStatus>("all");
  const [page, setPage] = useState(0);
  const [notesDraft, setNotesDraft] = useState<Record<number, string>>({});

  const listQuery = trpc.takedown.list.useQuery({
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const updateMutation = trpc.takedown.updateStatus.useMutation({
    onSuccess: () => {
      listQuery.refetch();
      toast.success("تم تحديث حالة طلب الإزالة");
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر تحديث حالة الطلب");
    },
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6" dir="rtl">
      <Card
        className="backdrop-blur-3xl p-6 md:p-8 rounded-3xl border shadow-xl"
        style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-md"
              style={{ background: "var(--button-gradient)" }}
            >
              <FileWarning className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl md:text-2xl font-black">طلبات إزالة المحتوى</h2>
              <p className="text-xs md:text-sm font-bold" style={{ color: "var(--text-muted)" }}>
                إجمالي الطلبات المطابقة: {total}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(["all", "new", "in_progress", "resolved"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(0);
                }}
                className={`px-4 py-2 rounded-xl text-xs md:text-sm font-black transition-all border ${
                  statusFilter === st ? "btn-rgb text-white border-transparent" : ""
                }`}
                style={
                  statusFilter === st
                    ? {}
                    : {
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-pink)",
                        color: "var(--text-muted)",
                      }
                }
              >
                {st === "all" ? "الكل" : STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {listQuery.isLoading ? (
        <div className="p-16 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : items.length === 0 ? (
        <Card
          className="p-14 text-center rounded-3xl border"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
        >
          <p className="font-black text-lg" style={{ color: "var(--text-muted)" }}>
            لا توجد طلبات إزالة في هذه القائمة حالياً
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((req) => {
            const currentNotes =
              notesDraft[req.id] !== undefined ? notesDraft[req.id] : (req.adminNotes ?? "");

            return (
              <Card
                key={req.id}
                className="p-6 rounded-3xl border shadow-lg space-y-4"
                style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: "var(--border-pink)" }}>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono font-black text-xs px-2.5 py-1 rounded-lg bg-primary/10 text-primary">
                      #{req.id}
                    </span>
                    <h3 className="font-black text-base md:text-lg">{req.requesterName}</h3>
                    <span
                      className="text-xs font-bold px-2.5 py-1 rounded-lg border"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-pink)",
                      }}
                    >
                      {ROLE_LABELS[req.requesterRole] || req.requesterRole}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black ${
                        req.status === "new"
                          ? "bg-red-500/15 text-red-400"
                          : req.status === "in_progress"
                            ? "bg-amber-500/15 text-amber-400"
                            : "bg-emerald-500/15 text-emerald-400"
                      }`}
                    >
                      {req.status === "new" ? (
                        <AlertCircle className="w-3.5 h-3.5" />
                      ) : req.status === "in_progress" ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      {STATUS_LABELS[req.status as TakedownStatus]}
                    </span>
                    <span className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                      {new Date(req.createdAt).toLocaleString("ar-LY")}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                  <div
                    className="p-3.5 rounded-2xl border"
                    style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-pink)" }}
                  >
                    <p className="text-xs font-black mb-1" style={{ color: "var(--text-muted)" }}>
                      المادة أو الملف المقصود
                    </p>
                    <p className="font-bold break-words">
                      {req.targetReference}
                      {req.fileId ? ` (ملف رقم #${req.fileId})` : ""}
                    </p>
                  </div>

                  <div
                    className="p-3.5 rounded-2xl border"
                    style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-pink)" }}
                  >
                    <p className="text-xs font-black mb-1" style={{ color: "var(--text-muted)" }}>
                      وسيلة التواصل
                    </p>
                    <p className="font-bold break-words">{req.contactInfo}</p>
                  </div>
                </div>

                <div
                  className="p-4 rounded-2xl border"
                  style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-pink)" }}
                >
                  <p className="text-xs font-black mb-1.5" style={{ color: "var(--text-muted)" }}>
                    سبب الطلب (نص صرف)
                  </p>
                  <p className="font-bold text-sm whitespace-pre-wrap break-words leading-relaxed">
                    {req.reason}
                  </p>
                </div>

                <div className="space-y-3 pt-2">
                  <textarea
                    value={currentNotes}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="ملاحظات داخلية للإدارة (اختياري)..."
                    maxLength={1000}
                    rows={2}
                    className="w-full p-3 rounded-xl text-sm font-bold bg-[var(--glass-white)] border border-[var(--border-pink)] outline-none focus:ring-2 focus:ring-primary"
                  />

                  <div className="flex flex-wrap items-center gap-2.5">
                    {(["new", "in_progress", "resolved"] as const).map((targetStatus) => (
                      <Button
                        key={targetStatus}
                        size="sm"
                        variant={req.status === targetStatus ? "default" : "outline"}
                        disabled={updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            id: req.id,
                            status: targetStatus,
                            adminNotes: currentNotes,
                          })
                        }
                        className="rounded-xl font-black text-xs"
                      >
                        تعيين كـ «{STATUS_LABELS[targetStatus]}»
                      </Button>
                    ))}
                  </div>
                </div>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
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
    </div>
  );
}
