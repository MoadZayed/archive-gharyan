import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { KeyRound, Mail, ArrowRight, Loader2, CheckCircle2, ChevronRight } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Logo from "@/components/Logo";
import Footer from "@/components/Footer";

export default function ForgotPassword() {
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const forgotMutation = trpc.auth.forgotPassword.useMutation({
    onSuccess: (data) => {
      toast.success(data?.message || "إذا كان البريد مسجلاً لدينا فستصلك رسالة تحتوي على رابط إعادة تعيين كلمة المرور.");
      setSubmitted(true);
    },
    onError: (err) => {
      toast.error(err.message || "تعذّر إرسال الطلب، حاول لاحقاً");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      toast.error("يرجى إدخال البريد الإلكتروني");
      return;
    }
    forgotMutation.mutate({ email: trimmed });
  };

  return (
    <div className="min-h-screen transition-all duration-1000 flex flex-col items-center justify-center p-6 pb-20 relative overflow-hidden" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
      {/* Background Orbs */}
      <div 
        className="fixed top-[-10%] left-[-10%] w-[60%] h-[60%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-primary)' }}
      />
      <div 
        className="fixed bottom-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full blur-[120px] pointer-events-none opacity-20"
        style={{ backgroundColor: 'var(--accent-secondary)' }}
      />

      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="flex justify-center mb-10">
          <Logo className="scale-125" />
        </div>

        <Card className="backdrop-blur-3xl border shadow-[0_20px_50px_rgba(233,30,99,0.15)] rounded-[3rem] overflow-hidden" style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}>
          <CardHeader className="p-8 text-center pb-2">
            <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-[0_10px_30px_rgba(233,30,99,0.3)]" style={{ background: 'var(--button-gradient)', color: 'white' }}>
              <KeyRound size={28} />
            </div>
            <CardTitle className="text-2xl font-black" style={{ color: 'var(--text-primary)' }}>
              استعادة كلمة المرور
            </CardTitle>
          </CardHeader>

          <CardContent className="p-8 pt-6">
            <AnimatePresence mode="wait">
              {!submitted ? (
                <motion.form 
                  key="request-form"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  onSubmit={handleSubmit} 
                  className="space-y-6"
                >
                  <p className="text-sm text-center font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    أدخل بريدك الإلكتروني المسجّل وسنرسل لك رابطاً مؤقتاً لإعادة تعيين كلمة المرور.
                  </p>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black px-4 uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>البريد الإلكتروني</label>
                    <div className="relative group">
                      <Mail className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5" style={{ color: 'var(--text-muted)' }} />
                      <Input 
                        type="email" 
                        value={email} 
                        onChange={(e) => setEmail(e.target.value)} 
                        placeholder="example@gu.edu.ly" 
                        className="h-14 pr-12 rounded-2xl font-bold border outline-none" 
                        style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                        required 
                      />
                    </div>
                  </div>

                  <Button type="submit" disabled={forgotMutation.isPending} className="w-full h-14 rounded-2xl font-black text-lg gap-3 transition-all border-none shadow-[0_10px_30px_rgba(233,30,99,0.3)]" style={{ background: 'var(--button-gradient)', color: 'white' }}>
                    {forgotMutation.isPending ? <Loader2 className="animate-spin" /> : <>إرسال رابط الاستعادة <ArrowRight className="rotate-180" /></>}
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
                  <p className="font-black text-lg" style={{ color: 'var(--text-primary)' }}>
                    تم إرسال الطلب بنجاح
                  </p>
                  <p className="text-sm font-medium leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    إذا كان البريد الإلكتروني مسجلاً لدينا، ستصلك رسالة تحتوي على رابط صالح لمرة واحدة لإعادة تعيين كلمة المرور عبر صفحة التعيين. تفقد صندوق الوارد والبريد المزعج.
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-8 pt-6 border-t flex justify-center" style={{ borderColor: 'var(--glass-white)' }}>
              <button 
                onClick={() => navigate("/login")}
                className="text-sm font-bold flex items-center gap-2 hover:underline transition-all"
                style={{ color: 'var(--accent-primary)' }}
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
