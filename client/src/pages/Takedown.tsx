import { useState, useMemo } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileWarning,
  CheckCircle2,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import PublicHeader from "@/components/PublicHeader";
import Footer from "@/components/Footer";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";

type RequesterRole =
  | "professor"
  | "administration"
  | "rights_holder"
  | "student"
  | "other";

export default function Takedown() {
  const [, navigate] = useLocation();
  useDocumentTitle("طلب إزالة محتوى");

  const initialQuery = useMemo(() => {
    if (typeof window === "undefined") return { ref: "", fileId: "" };
    const params = new URLSearchParams(window.location.search);
    return {
      ref: params.get("ref") || "",
      fileId: params.get("fileId") || "",
    };
  }, []);

  const [requesterName, setRequesterName] = useState("");
  const [requesterRole, setRequesterRole] = useState<RequesterRole>("professor");
  const [targetReference, setTargetReference] = useState(initialQuery.ref);
  const [fileIdInput, setFileIdInput] = useState(initialQuery.fileId);
  const [reason, setReason] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [submittedId, setSubmittedId] = useState<number | null>(null);

  const submitMutation = trpc.takedown.submit.useMutation({
    onSuccess: (res) => {
      setSubmittedId(res.requestId || 0);
      toast.success(res.message);
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر إرسال طلب الإزالة، حاول مرة أخرى");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (requesterName.trim().length < 2) {
      toast.error("يرجى إدخال الاسم الكامل");
      return;
    }
    if (targetReference.trim().length < 3) {
      toast.error("يرجى تحديد المادة أو الملف المقصود بدقة");
      return;
    }
    if (reason.trim().length < 10) {
      toast.error("يرجى كتابة سبب واضح لا يقل عن 10 أحرف");
      return;
    }
    if (contactInfo.trim().length < 4) {
      toast.error("يرجى إدخال وسيلة تواصل صالحة");
      return;
    }

    const parsedFileId = fileIdInput.trim()
      ? Number.parseInt(fileIdInput.trim(), 10)
      : null;

    submitMutation.mutate({
      requesterName: requesterName.trim(),
      requesterRole,
      targetReference: targetReference.trim(),
      fileId:
        parsedFileId && Number.isInteger(parsedFileId) && parsedFileId > 0
          ? parsedFileId
          : null,
      reason: reason.trim(),
      contactInfo: contactInfo.trim(),
    });
  };

  return (
    <div
      className="min-h-screen flex flex-col relative overflow-x-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <PublicHeader />

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 md:px-8 py-8 md:py-12 relative z-10">
          <Card
            className="border shadow-sm rounded-3xl overflow-hidden"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <CardHeader
              className="p-6 md:p-10 text-center border-b"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border-pink)",
              }}
            >
              <div
                className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center mb-4 text-white shadow-lg"
                style={{ background: "var(--button-gradient)" }}
              >
                <FileWarning className="w-8 h-8" />
              </div>
              <CardTitle className="text-2xl md:text-3xl font-black">
                طلب إزالة محتوى أكاديمي
              </CardTitle>
              <p
                className="mt-2 font-bold text-sm md:text-base leading-relaxed"
                style={{ color: "var(--text-muted)" }}
              >
                نحترم حقوق الأساتذة والكلية. يمكنك تقديم طلب لإزالة أي ملف أو مادة ترى عدم ملاءمة نشرها وستتم معالجته فوراً من إدارة المنصة.
              </p>
            </CardHeader>

            <CardContent className="p-6 md:p-10">
              {submittedId !== null ? (
                <div className="py-8 text-center space-y-5">
                  <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-500 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h2 className="text-2xl font-black">تم استلام طلبك بنجاح</h2>
                  {submittedId > 0 && (
                    <p
                      className="inline-block px-4 py-1.5 rounded-xl font-black text-sm border"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-pink)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      رقم المتابعة: #{submittedId}
                    </p>
                  )}
                  <p
                    className="font-bold text-sm md:text-base max-w-lg mx-auto leading-relaxed"
                    style={{ color: "var(--text-muted)" }}
                  >
                    سيتولى مدير المنصة مراجعة الطلب والتواصل معك عند الحاجة عبر وسيلة التواصل المرفقة.
                  </p>
                  <div className="pt-3 flex flex-wrap justify-center gap-3">
                    <Button
                      onClick={() => navigate("/")}
                      className="rounded-2xl px-6 h-12 font-black text-white"
                      style={{ background: "var(--button-gradient)" }}
                    >
                      العودة للرئيسية
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSubmittedId(null);
                        setTargetReference("");
                        setFileIdInput("");
                        setReason("");
                      }}
                      className="rounded-2xl px-6 h-12 font-bold"
                      style={{ borderColor: "var(--border-pink)" }}
                    >
                      تقديم طلب آخر
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-2">
                      <label className="block font-black text-sm">
                        الاسم الكامل <span className="text-red-500">*</span>
                      </label>
                      <Input
                        value={requesterName}
                        onChange={(e) => setRequesterName(e.target.value)}
                        placeholder="مثال: د. أحمد محمد"
                        maxLength={150}
                        required
                        className="h-12 rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)]"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block font-black text-sm">
                        صفة مقدّم الطلب <span className="text-red-500">*</span>
                      </label>
                      <Select
                        value={requesterRole}
                        onValueChange={(v) => setRequesterRole(v as RequesterRole)}
                      >
                        <SelectTrigger className="w-full h-12 rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)]">
                          <SelectValue placeholder="اختر الصفة" />
                        </SelectTrigger>
                        <SelectContent className="bg-[var(--bg-cards)] border-[var(--border-pink)]">
                          <SelectItem value="professor" className="font-bold">
                            أستاذ المادة
                          </SelectItem>
                          <SelectItem value="administration" className="font-bold">
                            إدارة الكلية / القسم العلمي
                          </SelectItem>
                          <SelectItem value="rights_holder" className="font-bold">
                            صاحب الحقوق / المؤلف
                          </SelectItem>
                          <SelectItem value="student" className="font-bold">
                            طالب
                          </SelectItem>
                          <SelectItem value="other" className="font-bold">
                            أخرى
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    <div className="md:col-span-2 space-y-2">
                      <label className="block font-black text-sm">
                        المادة أو الملف المقصود <span className="text-red-500">*</span>
                      </label>
                      <Input
                        value={targetReference}
                        onChange={(e) => setTargetReference(e.target.value)}
                        placeholder="اسم المادة، عنوان الملف، أو رابط الصفحة"
                        maxLength={500}
                        required
                        className="h-12 rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)]"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block font-black text-sm">
                        رقم الملف (اختياري)
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={fileIdInput}
                        onChange={(e) => setFileIdInput(e.target.value)}
                        placeholder="مثال: 142"
                        dir="ltr"
                        className="h-12 rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)] text-right"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block font-black text-sm">
                      سبب طلب الإزالة <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="يرجى توضيح سبب طلب الإزالة (مثل: امتحان فصل حالي، حقوق ملكية خاصة، أو بيانات غير مصرح بنشرها)..."
                      maxLength={3000}
                      required
                      rows={4}
                      className="w-full p-4 rounded-xl font-bold text-sm md:text-base bg-[var(--glass-white)] border border-[var(--border-pink)] outline-none focus:ring-2 focus:ring-primary resize-y"
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block font-black text-sm">
                      وسيلة التواصل <span className="text-red-500">*</span>
                    </label>
                    <Input
                      value={contactInfo}
                      onChange={(e) => setContactInfo(e.target.value)}
                      placeholder="البريد الجامعي أو الشخصي، أو رقم الهاتف / تلغرام للتأكيد"
                      maxLength={255}
                      required
                      className="h-12 rounded-xl font-bold bg-[var(--glass-white)] border-[var(--border-pink)]"
                    />
                  </div>

                  <div
                    className="p-4 rounded-2xl border flex items-start gap-3 text-xs md:text-sm font-bold"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-pink)",
                      color: "var(--text-muted)",
                    }}
                  >
                    <ShieldAlert
                      className="w-5 h-5 shrink-0 mt-0.5"
                      style={{ color: "var(--accent-primary)" }}
                    />
                    <p>
                      تُعامل بيانات التواصل بسرية تامة وتُستخدم حصراً للتحقق من صفة مقدّم الطلب وإبلاغه بنتيجة المراجعة.
                    </p>
                  </div>

                  <Button
                    type="submit"
                    disabled={submitMutation.isPending}
                    className="w-full h-14 rounded-2xl font-black text-base md:text-lg text-white shadow-lg"
                    style={{ background: "var(--button-gradient)" }}
                  >
                    {submitMutation.isPending ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      "إرسال طلب الإزالة"
                    )}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
      </main>

      <Footer />
    </div>
  );
}
