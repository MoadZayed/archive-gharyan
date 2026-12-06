import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { KeyRound, Mail, ArrowRight, Loader2, CheckCircle2, ChevronRight, BookOpen } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Logo from "@/components/Logo";
import Footer from "@/components/Footer";
import { teacherUsernameSchema } from "@shared/authValidation";

export default function ForgotPassword() {
  const [, navigate] = useLocation();
  const [mode, setMode] = useState<"email" | "professor_no_email">("email");
  const [email, setEmail] = useState("");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "professor") {
      setMode("professor_no_email");
    }
  }, []);

  const forgotMutation = trpc.auth.forgotPassword.useMutation({
    onSuccess: (data) => {
      const msg = data?.message || "إذا كان البريد مسجلاً لدينا فستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور.";
      toast.success(msg);
      setSubmittedMessage(msg);
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر إرسال الطلب، حاول لاحقاً");
    },
  });

  const profRecoveryMutation = trpc.auth.requestProfessorRecovery.useMutation({
    onSuccess: (data) => {
      toast.info(data.message);
      setSubmittedMessage(data.message);
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر تسجيل الطلب، حاول لاحقاً");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "email") {
      const trimmed = email.trim();
      if (!trimmed) {
        toast.error("يرجى إدخال البريد الإلكتروني");
        return;
      }
      forgotMutation.mutate({ email: trimmed });
    } else {
      const parsed = teacherUsernameSchema.safeParse(teacherUsername);
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]?.message || "معرّف الأستاذ غير صالح");
        return;
      }
      profRecoveryMutation.mutate({ teacherUsername: parsed.data });
    }
  };

  const isPending = forgotMutation.isPending || profRecoveryMutation.isPending;

  return (
    <div
      className="min-h-screen transition-all duration-1000 flex flex-col items-center justify-center p-6 pb-20 relative overflow-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md relative z-10">
        <div className="flex justify-center mb-10">
          <Logo className="scale-125" />
        </div>

        <Card
          className="backdrop-blur-3xl border shadow-[0_20px_50px_rgba(66,109,114,0.15)] rounded-[3rem] overflow-hidden"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
        >
          <CardHeader className="p-8 text-center pb-2">
            <div
              className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-[0_10px_30px_rgba(66,109,114,0.3)]"
              style={{ background: "var(--button-gradient)", color: "white" }}
            >
              <KeyRound size={28} />
            </div>
            <CardTitle className="text-2xl font-black" style={{ color: "var(--text-primary)" }}>
              استعادة كلمة المرور
            </CardTitle>
          </CardHeader>

          <CardContent className="p-8 pt-4">
            {!submittedMessage && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl border mb-6" style={{ borderColor: "var(--border-pink)" }}>
                <button
                  type="button"
                  onClick={() => setMode("email")}
                  className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 ${
                    mode === "email" ? "text-white" : "opacity-60"
                  }`}
                  style={mode === "email" ? { background: "var(--button-gradient)" } : undefined}
                >
                  <Mail className="h-4 w-4" /> عبر البريد
                </button>
                <button
                  type="button"
                  onClick={() => setMode("professor_no_email")}
                  className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 ${
                    mode === "professor_no_email" ? "text-white" : "opacity-60"
                  }`}
                  style={mode === "professor_no_email" ? { background: "var(--button-gradient)" } : undefined}
                >
                  <BookOpen className="h-4 w-4" /> أستاذ بدون بريد
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              {!submittedMessage ? (
                <motion.form
                  key={mode}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  onSubmit={handleSubmit}
                  className="space-y-6"
                >
                  {mode === "email" ? (
                    <>
                      <p className="text-sm text-center font-medium leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        أدخل بريدك الإلكتروني المسجّل وسنرسل لك رابطاً مؤقتاً لإعادة تعيين كلمة المرور.
                        <span className="block text-xs mt-1 opacity-80">
                          إذا لم يكن لديك بريد إلكتروني مسجّل، يمكنك التواصل مع الإدارة لإصدار كلمة مرور مؤقتة لحسابك.
                        </span>
                      </p>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black px-4 uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
                          البريد الإلكتروني
                        </label>
                        <div className="relative group">
                          <Mail className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5" style={{ color: "var(--text-muted)" }} />
                          <Input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="example@gu.edu.ly"
                            className="h-14 pr-12 rounded-2xl font-bold border outline-none"
                            style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                            required
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-sm text-center font-medium leading-relaxed" style={{ color: "var(--text-muted)" }}>
                        إذا لم تربط حسابك ببريد إلكتروني، أدخل معرّف الأستاذ لتسجيل طلب استعادة مدقّق لدى الإدارة لإصدار كلمة مرور مؤقتة.
                      </p>
                      <div className="space-y-2">
                        <label className="text-[10px] font-black px-4 uppercase tracking-widest" style={{ color: "var(--text-muted)" }}>
                          معرّف الأستاذ
                        </label>
                        <Input
                          value={teacherUsername}
                          onChange={(e) => setTeacherUsername(e.target.value)}
                          placeholder="dr.ahmed"
                          dir="ltr"
                          className="h-14 px-4 rounded-2xl font-bold border outline-none text-left"
                          style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                          required
                        />
                      </div>
                    </>
                  )}

                  <Button
                    type="submit"
                    disabled={isPending}
                    className="w-full h-14 rounded-2xl font-black text-lg gap-3 transition-all border-none shadow-[0_10px_30px_rgba(66,109,114,0.3)]"
                    style={{ background: "var(--button-gradient)", color: "white" }}
                  >
                    {isPending ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <>
                        {mode === "email" ? "إرسال رابط الاستعادة" : "تسجيل طلب الاستعادة لدى الإدارة"}
                        <ArrowRight className="rotate-180" />
                      </>
                    )}
                  </Button>
                </motion.form>
              ) : (
                <motion.div
                  key="sent-confirmation"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center space-y-4 py-4"
                >
                  <div className="w-16 h-16 rounded-full mx-auto flex items-center justify-center bg-green-500/15 text-green-500">
                    <CheckCircle2 size={36} />
                  </div>
                  <p className="font-black text-lg" style={{ color: "var(--text-primary)" }}>
                    تم تسجيل الطلب
                  </p>
                  <p className="text-sm font-medium leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    {submittedMessage}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-8 pt-6 border-t flex justify-center" style={{ borderColor: "var(--glass-white)" }}>
              <button
                onClick={() => navigate("/login")}
                className="text-sm font-bold flex items-center gap-2 hover:underline transition-all"
                style={{ color: "var(--accent-primary)" }}
              >
                <ChevronRight className="h-4 w-4" />
                العودة لتسجيل الدخول
              </button>
            </div>
          </CardContent>
        </Card>
      </motion.div>
      <div className="mt-20 w-full">
        <Footer />
      </div>
    </div>
  );
}
