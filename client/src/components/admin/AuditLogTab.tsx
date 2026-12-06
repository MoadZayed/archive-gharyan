import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollText, Loader2, ChevronLeft, ChevronRight } from "lucide-react";

const PAGE_SIZE = 25;

const ACTION_LABELS: Record<string, string> = {
  "file.approve": "موافقة على ملف",
  "file.reject": "رفض ملف",
  "file.hide": "إخفاء ملف مؤقتاً",
  "file.restore": "استعادة ملف مخفي",
  "file.hard_delete": "حذف نهائي لملف",
  "file.report_confirmed": "تأكيد بلاغ وإخفاء ملف",
  "file.report_dismissed": "تبرئة ملف من البلاغات",
  "student.approve": "قبول تسجيل طالب",
  "student.reject": "رفض تسجيل طالب",
  "person.disable": "تعطيل/إخفاء حساب",
  "person.enable": "تفعيل/استعادة حساب",
  "person.hard_delete": "حذف نهائي لحساب",
  "role.moderator_grant": "تعيين مشرف",
  "role.moderator_revoke": "سحب صلاحية إشراف",
  "role.moderator_create": "إنشاء حساب مشرف",
  "role.moderator_permissions": "تعديل صلاحيات مشرف",
  "professor.subjects_update": "ربط أستاذ بموادّه",
  "trusted_uploader.grant": "منح صفة رافع موثوق",
  "trusted_uploader.revoke": "سحب صفة رافع موثوق",
  "settings.update": "تعديل إعدادات النظام",
  "exam_schedule.update": "تعديل جدول الامتحانات",
};

function summarizeMeta(meta: Record<string, unknown> | null): string {
  if (!meta) return "";
  const parts: string[] = [];
  if (typeof meta.fileName === "string") parts.push(`الملف: ${meta.fileName}`);
  if (typeof meta.subject === "string") parts.push(`المادة: ${meta.subject}`);
  if (typeof meta.fullName === "string") parts.push(`الاسم: ${meta.fullName}`);
  if (typeof meta.studentName === "string") parts.push(`الطالب: ${meta.studentName}`);
  if (typeof meta.professorName === "string") parts.push(`الأستاذ: ${meta.professorName}`);
  if (typeof meta.reason === "string") parts.push(`السبب: ${meta.reason}`);
  if (typeof meta.note === "string") parts.push(`ملاحظة: ${meta.note}`);
  if (typeof meta.currentAcademicYear === "string") {
    parts.push(`السنة: ${meta.currentAcademicYear} (${meta.currentTerm || ""})`);
  }
  if (Array.isArray(meta.subjects)) {
    parts.push(`المواد (${meta.subjects.length})`);
  }
  return parts.join(" • ");
}

export default function AuditLogTab() {
  const [entityFilter, setEntityFilter] = useState<string>("all");
  const [page, setPage] = useState(0);

  const auditQuery = trpc.audit.list.useQuery({
    entityType: entityFilter === "all" ? undefined : entityFilter,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  });

  const items = auditQuery.data?.items ?? [];
  const total = auditQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-5" dir="rtl">
      <Card
        className="p-6 rounded-3xl border shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4"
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
            <ScrollText className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-black">سجل التدقيق الإداري (Audit Log)</h2>
            <p className="text-xs md:text-sm font-bold" style={{ color: "var(--text-muted)" }}>
              إجمالي العمليات المسجّلة: {total}
            </p>
          </div>
        </div>

        <div className="w-full md:w-60">
          <Select
            value={entityFilter}
            onValueChange={(val) => {
              setEntityFilter(val);
              setPage(0);
            }}
          >
            <SelectTrigger
              className="h-11 rounded-xl font-bold border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              <SelectValue placeholder="تصفية حسب النوع" />
            </SelectTrigger>
            <SelectContent
              style={{
                backgroundColor: "var(--bg-cards)",
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
              }}
            >
              <SelectItem value="all" className="font-bold">جميع السجلات</SelectItem>
              <SelectItem value="file" className="font-bold">الملفات والبلاغات</SelectItem>
              <SelectItem value="student" className="font-bold">الطلاب والرافع الموثوق</SelectItem>
              <SelectItem value="moderator" className="font-bold">المشرفون</SelectItem>
              <SelectItem value="professor" className="font-bold">الأساتذة</SelectItem>
              <SelectItem value="settings" className="font-bold">إعدادات النظام</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {auditQuery.isLoading ? (
        <div className="p-16 flex justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      ) : items.length === 0 ? (
        <Card
          className="p-14 text-center rounded-3xl border"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-muted)",
          }}
        >
          <p className="font-black text-lg">لا توجد سجلات مطابقة حالياً</p>
        </Card>
      ) : (
        <Card
          className="rounded-3xl border overflow-hidden shadow-lg"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-pink)",
            color: "var(--text-primary)",
          }}
        >
          <div className="divide-y" style={{ borderColor: "var(--border-pink)" }}>
            {items.map((entry) => {
              const summary = summarizeMeta(entry.meta as Record<string, unknown> | null);
              return (
                <div
                  key={entry.id}
                  className="p-4 md:p-5 flex flex-col md:flex-row md:items-center justify-between gap-2"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="text-xs font-black px-2.5 py-1 rounded-lg border"
                        style={{
                          backgroundColor: "var(--bg-secondary)",
                          borderColor: "var(--border-pink)",
                          color: "var(--accent-primary)",
                        }}
                      >
                        {ACTION_LABELS[entry.action] || entry.action}
                      </span>
                      <span className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                        بواسطة: {entry.actorDisplay} • معرّف الهدف: #{entry.entityId}
                      </span>
                    </div>
                    {summary && (
                      <p className="text-xs md:text-sm font-bold break-words" style={{ color: "var(--text-primary)" }}>
                        {summary}
                      </p>
                    )}
                  </div>

                  <span
                    className="text-xs font-bold shrink-0"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {new Date(entry.createdAt).toLocaleString("ar-LY")}
                  </span>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div
              className="flex items-center justify-center gap-3 p-4 border-t"
              style={{ borderColor: "var(--border-pink)" }}
            >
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
        </Card>
      )}
    </div>
  );
}
