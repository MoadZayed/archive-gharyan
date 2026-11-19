import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useTheme } from "@/contexts/ThemeContext";
import { Lock, Loader2, CheckCircle2 } from "lucide-react";
import { motion } from "framer-motion";
import Logo from "@/components/Logo";
import Footer from "@/components/Footer";

export default function ResetPassword() {
  const [location, navigate] = useLocation();
  const { theme } = useTheme();

  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    // Extract token from URL search params
    const searchParams = new URLSearchParams(window.location.search);
    const tokenParam = searchParams.get("token");
    if (tokenParam) {
      setToken(tokenParam);
    } else {
      toast.error("رابط غير صالح. مفقود رمز الاستعادة.");
      navigate("/login");
    }
  }, [navigate]);

  const resetMutation = trpc.auth.resetPassword.useMutation({
    onSuccess: (data: any) => {
      toast.success(data.message);
      navigate("/login");
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPassword || !confirmPassword) return toast.error("يرجى ملء كافة الحقول");
    if (newPassword !== confirmPassword) return toast.error("كلمات المرور غير متطابقة");
    if (newPassword.length < 6) return toast.error("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
    if (!token) return toast.error("رمز الاستعادة مفقود");
    
    resetMutation.mutate({ token, newPassword });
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
              <Lock size={28} />
            </div>
            <CardTitle className="text-2xl font-black" style={{ color: 'var(--text-primary)' }}>
              إعداد كلمة مرور جديدة
            </CardTitle>
          </CardHeader>

          <CardContent className="p-8 pt-6">
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-black px-4 uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>كلمة المرور الجديدة</label>
                <div className="relative group">
                  <Lock className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5" style={{ color: 'var(--text-muted)' }} />
                  <Input 
                    type="password" 
                    value={newPassword} 
                    onChange={(e) => setNewPassword(e.target.value)} 
                    placeholder="••••••••" 
                    className="h-14 pr-12 rounded-2xl font-bold border outline-none" 
                    style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                    required 
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-black px-4 uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>تأكيد كلمة المرور</label>
                <div className="relative group">
                  <Lock className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5" style={{ color: 'var(--text-muted)' }} />
                  <Input 
                    type="password" 
                    value={confirmPassword} 
                    onChange={(e) => setConfirmPassword(e.target.value)} 
                    placeholder="••••••••" 
                    className="h-14 pr-12 rounded-2xl font-bold border outline-none" 
                    style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                    required 
                  />
                </div>
              </div>

              <Button type="submit" disabled={resetMutation.isPending || !token} className="w-full h-14 rounded-2xl font-black text-lg gap-3 bg-green-600 hover:bg-green-700 text-white shadow-xl shadow-green-600/20">
                {resetMutation.isPending ? <Loader2 className="animate-spin" /> : <>تأكيد وحفظ <CheckCircle2 size={20} /></>}
              </Button>
            </form>
          </CardContent>
        </Card>
      </motion.div>
      <div className="mt-20 w-full">
        <Footer />
      </div>
    </div>
  );
}
