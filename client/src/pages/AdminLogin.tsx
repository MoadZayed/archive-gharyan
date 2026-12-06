import { useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { ShieldCheck, Loader2, Lock, User, Eye, EyeOff } from "lucide-react";
import { motion } from "framer-motion";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function AdminLogin() {
  const [, navigate] = useLocation();
  const { login } = useAuth();
  
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const loginMutation = trpc.auth.adminLogin.useMutation({
    onSuccess: async (data) => {
      await login(data.token);
      toast.success("مرحباً بك أيها المدير العام في قمرة القيادة");
      window.location.href = "/admin";
    },
    onError: (err) => {
      const msg = err.message || "";
      if (
        !msg ||
        msg.includes("Unexpected end of JSON") ||
        msg.includes("Failed to fetch") ||
        msg.includes("NetworkError")
      ) {
        toast.error("تعذّر الاتصال بالخادم، حاول لاحقاً");
      } else {
        toast.error(msg);
      }
    },
  });

  const handleAdminLogin = (e: React.FormEvent) => {
    e.preventDefault();
    loginMutation.mutate({ username, password, totpCode });
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-8 pb-20 relative overflow-hidden" 
         style={{ backgroundColor: 'var(--bg-primary)', color: 'var(--text-primary)' }}
         dir="rtl"
    >
      <div className="absolute left-4 top-4 z-20" style={{ top: "calc(1rem + env(safe-area-inset-top))" }}>
        <ThemeToggle />
      </div>
      
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: "spring", duration: 0.8 }}
        className="w-full max-w-sm z-10 mb-8"
      >
        <Card className="rounded-2xl border p-6 shadow-sm md:p-8"
              style={{ backgroundColor: 'var(--bg-cards)', borderColor: 'var(--border-pink)' }}>
          <div className="flex flex-col items-center mb-8">
            <Logo className="mb-4" />
            <h1 className="text-2xl font-semibold tracking-tight mb-2" style={{ color: 'var(--text-primary)' }}>دخول الإدارة</h1>
            <div className="flex items-center gap-2 px-4 py-1 rounded-full border"
                 style={{ backgroundColor: 'var(--bg-secondary)', borderColor: 'var(--border-pink)' }}>
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
              <p className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>لوحة إدارة المنصة</p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-8">
            <div className="space-y-3">
              <label className="text-sm font-medium px-1" style={{ color: 'var(--text-secondary)' }}>اسم المستخدم</label>
              <div className="relative group">
                <User className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 transition-colors" style={{ color: 'var(--text-muted)' }} />
                <Input 
                  value={username} 
                  onChange={(e) => setUsername(e.target.value)} 
                  placeholder="اسم المستخدم"
                  className="h-[52px] pr-12 rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-right"
                  style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                  onFocus={(e) => e.target.style.boxShadow = '0 0 0 3px hsl(var(--ring) / 0.25)'}
                  onBlur={(e) => e.target.style.boxShadow = 'none'}
                  required 
                />
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-sm font-medium px-1" style={{ color: 'var(--text-secondary)' }}>كلمة المرور</label>
              <div className="relative group">
                <Lock className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 transition-colors" style={{ color: 'var(--text-muted)' }} />
                <Input 
                  type={showPassword ? "text" : "password"}
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  placeholder="••••••••" 
                  className="h-[52px] pr-12 pl-12 rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-right"
                  style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                  onFocus={(e) => e.target.style.boxShadow = '0 0 0 3px hsl(var(--ring) / 0.25)'}
                  onBlur={(e) => e.target.style.boxShadow = 'none'}
                  required 
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                  aria-pressed={showPassword}
                  className="absolute left-4 top-1/2 -translate-y-1/2 transition-colors"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <label className="text-sm font-medium px-1" style={{ color: 'var(--text-secondary)' }}>رمز المصادقة الثنائية</label>
              <div className="relative group">
                <ShieldCheck className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 transition-colors" style={{ color: 'var(--text-muted)' }} />
                <Input
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  className="h-[52px] pr-12 rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-right tracking-widest"
                  style={{ backgroundColor: 'var(--glass-white)', borderColor: 'var(--border-pink)', color: 'var(--text-primary)' }}
                  onFocus={(e) => e.target.style.boxShadow = '0 0 0 3px hsl(var(--ring) / 0.25)'}
                  onBlur={(e) => e.target.style.boxShadow = 'none'}
                  required
                />
              </div>
            </div>

            <Button 
              type="submit" 
              disabled={loginMutation.isPending} 
              className="w-full min-h-12 rounded-xl font-semibold"
              style={{ background: 'var(--button-gradient)', color: 'white' }}
            >
              {loginMutation.isPending ? <Loader2 className="animate-spin h-6 w-6" /> : "دخول المنطقة المحظورة"}
            </Button>
          </form>

          <div className="mt-10 text-center">
            <button 
              type="button" 
              onClick={() => navigate("/")} 
              className="min-h-12 text-sm font-medium transition-colors flex items-center justify-center gap-2 mx-auto hover:underline"
              style={{ color: 'var(--text-muted)' }}
            >
              الرجوع للواجهة العامة
              <span>→</span>
            </button>
          </div>
        </Card>
      </motion.div>

      <div className="mt-20 w-full max-w-7xl">
        <Footer />
      </div>
    </div>
  );
}
