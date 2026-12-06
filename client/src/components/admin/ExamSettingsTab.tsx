import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, ShieldCheck, CalendarCheck2, Lock, Unlock } from "lucide-react";
import { formatAcademicTermAr } from "@shared/examPolicy";

export default function ExamSettingsTab() {
  const policyQuery = trpc.settings.getExamPolicy.useQuery();
  const utils = trpc.useUtils();

  const [currentAcademicYear, setCurrentAcademicYear] = useState("2025-2026");
  const [currentTerm, setCurrentTerm] = useState("Spring");
  const [allowCurrentTermExams, setAllowCurrentTermExams] = useState(false);
  const [trustedUploaderThreshold, setTrustedUploaderThreshold] = useState(5);

  useEffect(() => {
    if (policyQuery.data) {
      setCurrentAcademicYear(policyQuery.data.currentAcademicYear);
      setCurrentTerm(policyQuery.data.currentTerm);
      setAllowCurrentTermExams(policyQuery.data.allowCurrentTermExams);
      if (typeof policyQuery.data.trustedUploaderThreshold === "number") {
        setTrustedUploaderThreshold(policyQuery.data.trustedUploaderThreshold);
      }
    }
  }, [policyQuery.data]);

  const updateMutation = trpc.settings.updateExamPolicy.useMutation({
    onSuccess: async () => {
      await utils.settings.getExamPolicy.invalidate();
      toast.success("تم حفظ إعدادات سياسة الامتحانات بنجاح");
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر حفظ الإعدادات");
    },
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateMutation.mutate({
      collegeId: policyQuery.data?.collegeId ?? 1,
      currentAcademicYear: currentAcademicYear.trim(),
      currentTerm,
      allowCurrentTermExams,
      trustedUploaderThreshold: Math.max(1, Math.min(50, Number(trustedUploaderThreshold) || 5)),
    });
  };

  if (policyQuery.isLoading) {
    return (
      <div className="p-16 flex justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <Card
      className="backdrop-blur-3xl p-6 md:p-10 rounded-3xl shadow-2xl border max-w-3xl mx-auto"
      style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
      dir="rtl"
    >
      <div className="flex items-start gap-4 mb-8">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-lg"
          style={{ background: "var(--button-gradient)" }}
        >
          <CalendarCheck2 className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-xl md:text-2xl font-black">
            قاعدة «امتحانات منتهية فقط»
          </h2>
          <p className="text-sm font-bold mt-1" style={{ color: "var(--text-muted)" }}>
            يرفض الخادم رفع أي امتحان نصفي أو نهائي يطابق السنة الأكاديمية والفصل الدراسي الحاليين ما لم تفعّل السماح بعد انتهاء فترة الامتحانات.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <label className="block font-black text-sm">
              السنة الأكاديمية الحالية (YYYY-YYYY)
            </label>
            <Input
              value={currentAcademicYear}
              onChange={(e) => setCurrentAcademicYear(e.target.value)}
              placeholder="2025-2026"
              dir="ltr"
              className="h-12 rounded-xl font-black text-right bg-[var(--glass-white)] border-[var(--border-pink)]"
            />
          </div>

          <div className="space-y-2">
            <label className="block font-black text-sm">الفصل الدراسي الحالي</label>
            <Select value={currentTerm} onValueChange={setCurrentTerm}>
              <SelectTrigger className="w-full h-12 rounded-xl font-black bg-[var(--glass-white)] border-[var(--border-pink)]">
                <SelectValue placeholder="اختر الفصل" />
              </SelectTrigger>
              <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)]">
                <SelectItem value="Spring" className="font-bold">
                  ربيع (Spring)
                </SelectItem>
                <SelectItem value="Fall" className="font-bold">
                  خريف (Fall)
                </SelectItem>
                <SelectItem value="Summer" className="font-bold">
                  صيف (Summer)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div
          className="p-4 rounded-2xl border space-y-2"
          style={{ backgroundColor: "var(--bg-secondary)", borderColor: "var(--border-pink)" }}
        >
          <label className="block font-black text-sm">
            عتبة «الرافع الموثوق» (عدد الملفات المعتمدة المتتالية)
          </label>
          <Input
            type="number"
            min={1}
            max={50}
            value={trustedUploaderThreshold}
            onChange={(e) => setTrustedUploaderThreshold(Number(e.target.value) || 5)}
            className="h-11 rounded-xl font-black max-w-xs border"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-pink)",
              color: "var(--text-primary)",
            }}
          />
          <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            بعد اعتماد هذا العدد من الملفات العامة على التوالي، تُنشر ملفات الطالب تلقائياً. تُسحب الصفة فوراً عند رفض أي ملف أو تأكيد بلاغ عليه.
          </p>
        </div>

        <div
          onClick={() => setAllowCurrentTermExams((v) => !v)}
          className="p-5 rounded-2xl border-2 cursor-pointer transition-all flex items-center justify-between gap-4"
          style={{
            backgroundColor: allowCurrentTermExams
              ? "rgba(16, 185, 129, 0.08)"
              : "var(--bg-secondary)",
            borderColor: allowCurrentTermExams
              ? "rgba(16, 185, 129, 0.4)"
              : "var(--border-pink)",
          }}
        >
          <div className="flex items-start gap-3.5">
            <div className="mt-1">
              {allowCurrentTermExams ? (
                <Unlock className="w-6 h-6 text-emerald-500" />
              ) : (
                <Lock className="w-6 h-6 text-amber-500" />
              )}
            </div>
            <div>
              <h3 className="font-black text-base">
                {allowCurrentTermExams
                  ? `السماح برفع امتحانات الفصل الحالي (${formatAcademicTermAr(currentTerm)} ${currentAcademicYear}) مفعّل`
                  : `منع رفع امتحانات الفصل الحالي (${formatAcademicTermAr(currentTerm)} ${currentAcademicYear}) مفعّل`}
              </h3>
              <p className="text-xs md:text-sm font-bold mt-1" style={{ color: "var(--text-muted)" }}>
                {allowCurrentTermExams
                  ? "الامتحانات المنتهية لهذا الفصل مسموح برفعها الآن مع استمرار الإقرار الإلزامي."
                  : "الوضع الآمن الافتراضي أثناء سير الدراسة والامتحانات: تُقبل امتحانات السنوات والفصول السابقة فقط."}
              </p>
            </div>
          </div>

          <input
            type="checkbox"
            checked={allowCurrentTermExams}
            onChange={(e) => setAllowCurrentTermExams(e.target.checked)}
            onClick={(e) => e.stopPropagation()}
            className="w-5 h-5 accent-[var(--accent-primary)] shrink-0 cursor-pointer"
          />
        </div>

        {policyQuery.data?.updatedAt && (
          <p className="text-xs font-bold" style={{ color: "var(--text-muted)" }}>
            آخر تحديث: {new Date(policyQuery.data.updatedAt).toLocaleString("ar-LY")}
          </p>
        )}

        <Button
          type="submit"
          disabled={updateMutation.isPending}
          className="w-full h-13 rounded-2xl font-black text-base text-white shadow-lg gap-2"
          style={{ background: "var(--button-gradient)" }}
        >
          {updateMutation.isPending ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <ShieldCheck className="w-5 h-5" />
              حفظ إعدادات الامتحانات
            </>
          )}
        </Button>
      </form>
    </Card>
  );
}
