import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, Lock, User, UserCircle, ArrowRight, Shield, Sparkles, Flower, Box, Cpu, Mail, Sun, Moon, Eye, EyeOff } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useTheme } from "@/contexts/ThemeContext";
import { motion, AnimatePresence } from "framer-motion";
import Footer from "@/components/Footer";

export default function Register() {
  const [, navigate] = useLocation();
  const { login } = useAuth();
  const { t, i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  
  const [studentID, setStudentID] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [securityQuestion, setSecurityQuestion] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");
  const [role, setRole] = useState<"student" | "professor">("student");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get("role");
    if (r === "student" || r === "professor") {
      setRole(r);
    }
  }, []);

  const [isTermsOpen, setIsTermsOpen] = useState(false);

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: async (data) => {
      await login(data.token);
      toast.success("تم تسجيل حسابك وتسجيل دخولك بنجاح! حسابك حالياً قيد المراجعة للتمتع بكافة الصلاحيات.");
      navigate("/", { replace: true });
    },
    onError: (err) => {
      toast.error(err.message || "فشل تسجيل الدخول التلقائي. يرجى تسجيل الدخول يدوياً.");
      navigate("/login", { replace: true });
    }
  });

  const registerMutation = trpc.auth.register.useMutation({
    onSuccess: async () => {
      // Auto login immediately after successful registration
      await loginMutation.mutateAsync({ studentID, password });
    },
    onError: (err) => {
      toast.error(err.message || "فشل إنشاء الحساب، يرجى المحاولة لاحقاً");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (fullName.trim().length < 8) {
      toast.error("اكتب اسمك كاملاً (8 أحرف على الأقل)");
      return;
    }

    if (password.length < 8) {
      toast.error("كلمة المرور قصيرة جداً، يرجى كتابة 8 رموز على الأقل");
      return;
    }

    if (email && !email.toLowerCase().endsWith("@gmail.com")) {
      toast.error("يجب أن يكون البريد الإلكتروني صحيحاً وينتهي بـ @gmail.com");
      return;
    }

    registerMutation.mutate({ 
      studentID: role === "student" ? studentID : "", 
      fullName, 
      email: email || undefined, 
      password, 
      securityQuestion: role === "student" ? securityQuestion : "none", 
      securityAnswer: role === "student" ? securityAnswer : "none", 
      role,
      inviteCode: role === "professor" ? inviteCode : undefined 
    });
  };

  return (
    <div className="min-h-screen transition-all duration-1000 flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden" 
         style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
         dir="rtl"
    >
      {/* 1. Global Navigation */}
      <div className="flex items-center gap-4 absolute left-4 z-50" style={{ top: 'calc(1rem + env(safe-area-inset-top))' }}>
        <Button 
          variant="outline" 
          size="icon" 
          onClick={() => navigate("/")} 
          className="bg-[var(--glass-white)] backdrop-blur-md rounded-xl w-10 h-10 transition-all hover:scale-110 shadow-[0_4px_15px_rgba(233,30,99,0.2)] border-[var(--border-pink)] text-[var(--accent-primary)]"
        >
          <ArrowRight className="h-5 w-5" />
        </Button>
      </div>

      {/* Background Decor */}
      <div 
        className="absolute top-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(233,30,99,0.15) 0%, rgba(0,0,0,0) 70%)', filter: 'blur(40px)', opacity: 0.15 }}
      />
      <div 
        className="absolute bottom-[-10%] left-[-10%] w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(194,24,91,0.15) 0%, rgba(0,0,0,0) 70%)', filter: 'blur(40px)', opacity: 0.15 }}
      />

      <Card className="w-full max-w-2xl relative z-10 rounded-[2rem] border border-white/8 shadow-[0_24px_80px_rgba(0,0,0,0.8)] p-6 md:p-10 my-12"
            style={{ backgroundColor: '#0d0d0f' }}>
        <div className="text-center mb-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl flex items-center justify-center shadow-[0_0_15px_rgba(233,30,99,0.3)] border transition-all transform hover:rotate-3"
               style={{ background: 'var(--button-gradient)', borderColor: 'var(--accent-secondary)', color: 'white' }}>
            <Sparkles size={32} />
          </div>
          <h1 className="text-3xl md:text-4xl font-bold mb-1 text-white">{t("register")}</h1>
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
            انضم لعائلة الأرشيف الأكاديمي 🛡️
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">{t("full_name")}</label>
            <div className="relative">
              <UserCircle className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
              <Input 
                value={fullName} 
                onChange={(e) => setFullName(e.target.value)} 
                placeholder={t("full_name")} 
                className="min-h-[56px] text-base pr-12 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
                required 
              />
            </div>
          </div>
          {role === "student" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">{t("student_id")}</label>
              <div className="relative">
                <User className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
                <Input 
                  value={studentID} 
                  onChange={(e) => setStudentID(e.target.value)} 
                  placeholder="00000" 
                  className="min-h-[56px] text-base pr-12 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
                  pattern="\d{6,10}"
                  title="يجب أن يتكون رقم القيد من 6 إلى 10 أرقام"
                  required 
                />
              </div>
            </div>
          )}

          {role === "professor" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">كود الدعوة</label>
              <div className="relative">
                <Shield className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
                <Input 
                  value={inviteCode} 
                  onChange={(e) => setInviteCode(e.target.value)} 
                  placeholder="أدخل كود الدعوة الذي أرسله لك الأدمن" 
                  className="min-h-[56px] text-base pr-12 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
                  required 
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">البريد الإلكتروني (اختياري)</label>
            <div className="relative">
              <Mail className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
              <Input 
                type="email" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                placeholder="example@gmail.com" 
                className="min-h-[56px] text-base pr-12 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">{t("password")}</label>
            <div className="relative">
              <Lock className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
              <button 
                type="button" 
                onClick={() => setShowPassword(!showPassword)}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-pink-500 transition-colors focus:outline-none"
              >
                {showPassword ? <EyeOff className="h-6 w-6" /> : <Eye className="h-6 w-6" />}
              </button>
              <Input 
                type={showPassword ? "text" : "password"}
                value={password} 
                onChange={(e) => setPassword(e.target.value)} 
                placeholder="••••••••" 
                className="min-h-[56px] text-base pr-14 pl-14 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
                required 
              />
            </div>
          </div>
          {role === "student" && (
            <>
              <div className="space-y-1.5">
                <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">سؤال الأمان (Security Question)</label>
                <select 
                  value={securityQuestion} 
                  onChange={(e) => setSecurityQuestion(e.target.value)} 
                  className="w-full min-h-[56px] text-base rounded-xl font-bold outline-none appearance-none px-4 bg-slate-900/60 border border-slate-700 text-slate-100 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all"
                  required={role === "student"}
                >
                  <option value="" className="bg-slate-900">اختر سؤالاً...</option>
                  <option value="ما هو اسم أول مدرسة ارتدتها؟" className="bg-slate-900">ما هو اسم أول مدرسة ارتدتها؟</option>
                  <option value="ما هي مدينتك المفضلة؟" className="bg-slate-900">ما هي مدينتك المفضلة؟</option>
                  <option value="ما هو تخصصك المفضل؟" className="bg-slate-900">ما هو تخصصك المفضل؟</option>
                </select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <label className="block text-sm font-black px-4 uppercase tracking-widest text-slate-400">إجابة الأمان (Security Answer)</label>
                <div className="relative">
                  <Shield className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6 text-slate-500" />
                  <Input 
                    value={securityAnswer} 
                    onChange={(e) => setSecurityAnswer(e.target.value)} 
                    placeholder="إجابتك..." 
                    className="min-h-[56px] text-base pr-12 rounded-xl font-bold bg-slate-900/60 border-slate-700 text-slate-100 placeholder:text-slate-500 focus:border-pink-500 focus:ring-2 focus:ring-pink-500/30 transition-all text-right"
                    required={role === "student"} 
                    minLength={3}
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={registerMutation.isPending}
            className="md:col-span-2 w-full min-h-[56px] min-touch-target mt-4 rounded-xl text-lg font-semibold text-white bg-pink-600 hover:bg-pink-500 shadow-[0_0_20px_rgba(219,39,119,0.35)] hover:shadow-[0_0_28px_rgba(219,39,119,0.55)] transition-all duration-200 disabled:opacity-50 disabled:shadow-none"
          >
            {registerMutation.isPending ? <Loader2 className="animate-spin mx-auto" /> : 'إنشاء حسابك الأكاديمي 🛡️'}
          </button>

          <div className="md:col-span-2 text-center pt-6 border-t border-white/5 mt-4">
            <p className="text-sm mb-3 font-medium text-slate-400">لديك حساب بالفعل؟</p>
            <Button variant="link" onClick={() => navigate("/login")} className="font-bold hover:underline min-touch-target inline-flex items-center justify-center p-0 h-auto text-lg text-pink-500">تسجيل الدخول</Button>
          </div>
        </form>
      </Card>
      
      <div className="w-full max-w-7xl"><Footer /></div>
    </div>
  );
}
