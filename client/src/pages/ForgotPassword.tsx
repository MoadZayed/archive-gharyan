import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { Mail, ChevronRight, Loader2, KeyRound } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Logo from "@/components/Logo";
import Footer from "@/components/Footer";

export default function ForgotPassword() {
  const [, navigate] = useLocation();
  const { theme } = useTheme();

  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const forgotMutation = trpc.auth.forgotPassword.useMutation({
    onSuccess: (data) => {
      toast.success(data.message);
      setSubmitted(true);
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return toast.error("يرجى إدخال البريد الإلكتروني");
    forgotMutation.mutate({ email });
  };

  return (
    <div className="min-h-screen transition-all duration-1000 flex flex-col items-center justify-center p-6 pb-20 relative overflow-hidden" style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }} dir="rtl">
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
            <CardTitle className="text-3xl font-black" style={{ color: 'var(--text-primary)' }}>
              استعادة كلمة المرور
            </CardTitle>
          </CardHeader>

          <CardContent className="p-8 pt-6">
            <AnimatePresence mode="wait">
              {!submitted ? (
                <motion.form 
                  key="form"
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 20 }}
                  onSubmit={handleSubmit} 
                  className="space-y-6"
                >
                  <div className="space-y-2">
                    <label className="text-sm font-black px-4 uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>البريد الإلكتروني المرتبط بحسابك</label>
                    <div className="relative group">
                      <Mail className="absolute right-4 top-1/2 -translate-y-1/2 h-6 w-6" style={{ color: 'var(--text-muted)' }} />
                      <Input 
                        type="email" 
                        value={email} 
                        onChange={(e) => setEmail(e.target.value)} 
                        placeholder="example@gharyan.edu.ly" 
                        className="min-h-[56px] text-base pr-12 rounded-2xl font-bold border outline-none" 
                        style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                        required 
                      />
                    </div>
                  </div>

                  <Button type="submit" disabled={forgotMutation.isPending} className="w-full min-h-[56px] min-touch-target rounded-2xl font-black text-lg gap-3 transition-all border-none shadow-[0_10px_30px_rgba(233,30,99,0.3)]" style={{ background: 'var(--button-gradient)', color: 'white' }}>
                    {forgotMutation.isPending ? <Loader2 className="animate-spin" /> : "إرسال رابط الاستعادة"}
                  </Button>
                </motion.form>
              ) : (
                <motion.div 
                  key="success"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="text-center space-y-4"
                >
                  <p className="font-bold text-lg" style={{ color: 'var(--text-primary)' }}>
                    تم إرسال الرابط!
                  </p>
                  <p className="text-base font-medium opacity-80" style={{ color: 'var(--text-muted)' }}>
                    إذا كان البريد الإلكتروني الذي أدخلته مسجلاً لدينا، ستتلقى رسالة تحتوي على رابط لاستعادة كلمة المرور قريباً. يرجى مراجعة صندوق الوارد الخاص بك (والبريد المزعج).
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-8 pt-6 border-t flex justify-center" style={{ borderColor: 'var(--glass-white)' }}>
              <button 
                onClick={() => navigate("/login")}
                className="text-base font-bold flex items-center justify-center gap-2 hover:underline transition-all min-touch-target"
                style={{ color: 'var(--accent-primary)' }}
              >
                <ChevronRight className="h-5 w-5" />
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
