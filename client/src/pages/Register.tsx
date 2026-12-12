import { BRAND } from "@shared/brand";
import TermsConsent from "@/components/TermsConsent";
import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { getApiBaseUrl } from "@/lib/apiBase";
import { useAuth } from "@/_core/hooks/useAuth";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Loader2,
  Lock,
  User,
  UserCircle,
  ArrowRight,
  Shield,
  Mail,
  Eye,
  EyeOff,
  GraduationCap,
  BookOpen,
} from "lucide-react";
import Footer from "@/components/Footer";
import {
  normalizeStudentIdInput,
  studentIdSchema,
  teacherUsernameSchema,
  validatePasswordAgainstPolicy,
  inviteCodeInputSchema,
  optionalEmailSchema,
} from "@shared/authValidation";

const API_BASE = getApiBaseUrl();

export default function Register() {
  const [, navigate] = useLocation();
  const { login } = useAuth();
  const { t } = useTranslation();

  const [role, setRole] = useState<"student" | "professor">("student");
  const [studentID, setStudentID] = useState("");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const r = params.get("role");
    if (r === "student" || r === "professor") {
      setRole(r);
    }
  }, []);

  const studentLoginMutation = trpc.auth.loginStudent.useMutation({
    onSuccess: async (data) => {
      await login(data.token);
      toast.success("تم تسجيل حسابك بنجاح! حسابك قيد مراجعة الإدارة لاعتماد كامل الصلاحيات.");
      navigate("/library", { replace: true });
    },
    onError: () => {
      navigate("/login", { replace: true });
    },
  });

  const professorLoginMutation = trpc.auth.loginProfessor.useMutation({
    onSuccess: async (data) => {
      await login(data.token);
      toast.success("تم إنشاء حساب الأستاذ وتسجيل دخولك بنجاح!");
      navigate("/professor/onboarding", { replace: true });
    },
    onError: () => {
      navigate("/login?mode=professor", { replace: true });
    },
  });

  const handleRegError = (err: any) => {
    const msg = err?.message || "";
    if (
      msg.includes("Unexpected end of JSON") ||
      msg.includes("Failed to fetch") ||
      msg.includes("NetworkError")
    ) {
      toast.error("تعذّر الاتصال بالخادم، حاول لاحقاً");
    } else {
      toast.error(err.message || "فشل إنشاء الحساب، يرجى المحاولة لاحقاً");
    }
  };

  const registerStudentMutation = trpc.auth.registerStudent.useMutation({
    onSuccess: async () => {
      const normalized = normalizeStudentIdInput(studentID);
      await studentLoginMutation.mutateAsync({ studentID: normalized, password });
    },
    onError: handleRegError,
  });

  const registerProfessorMutation = trpc.auth.registerProfessor.useMutation({
    onSuccess: async (data) => {
      if (data.teacherUsername) {
        await professorLoginMutation.mutateAsync({
          teacherUsername: data.teacherUsername,
          password,
        });
      } else {
        toast.success(data.message);
        navigate("/login?mode=professor", { replace: true });
      }
    },
    onError: handleRegError,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!termsAccepted) { toast.error("يلزم قبول شروط الاستخدام"); return; }

    const parsedEmail = optionalEmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      toast.error(parsedEmail.error.issues[0]?.message || "يجب إدخال بريد إلكتروني صحيح");
      return;
    }

    if (role === "student") {
      const parsedId = studentIdSchema.safeParse(studentID);
      if (!parsedId.success) {
        toast.error(parsedId.error.issues[0]?.message || "رقم القيد يجب أن يتكون من 8 أرقام بالضبط");
        return;
      }
      const passCheck = validatePasswordAgainstPolicy(password, { studentID: parsedId.data });
      if (!passCheck.valid) {
        toast.error(passCheck.message);
        return;
      }
      registerStudentMutation.mutate({
        termsAccepted: true,
        studentID: parsedId.data,
        fullName: fullName.trim(),
        email: parsedEmail.data,
        password,
      });
    } else {
      const parsedInvite = inviteCodeInputSchema.safeParse(inviteCode);
      if (!parsedInvite.success) {
        toast.error(parsedInvite.error.issues[0]?.message || "كود الدعوة غير صالح");
        return;
      }
      const parsedTeacher = teacherUsernameSchema.safeParse(teacherUsername);
      if (!parsedTeacher.success) {
        toast.error(parsedTeacher.error.issues[0]?.message || "معرّف الأستاذ غير صالح");
        return;
      }
      const passCheck = validatePasswordAgainstPolicy(password, {
        teacherUsername: parsedTeacher.data,
      });
      if (!passCheck.valid) {
        toast.error(passCheck.message);
        return;
      }
      registerProfessorMutation.mutate({
        termsAccepted: true,
        inviteCode: parsedInvite.data,
        teacherUsername: parsedTeacher.data,
        fullName: fullName.trim(),
        email: parsedEmail.data,
        password,
      });
    }
  };

  const isPending = registerStudentMutation.isPending || registerProfessorMutation.isPending;

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      <div
        className="flex items-center gap-4 absolute left-4 z-50"
        style={{ top: "calc(1rem + env(safe-area-inset-top))" }}
      >
        <ThemeToggle />
        <Button
          variant="outline"
          size="icon"
          onClick={() => navigate("/")}
          className="rounded-xl border-border bg-card text-foreground shadow-sm hover:bg-muted"
          aria-label="العودة إلى الرئيسية"
        >
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>

      <Card
        className="w-full max-w-2xl relative z-10 my-12 rounded-2xl border border-border bg-card p-6 shadow-sm md:p-10"
      >
        <div className="text-center mb-6">
          <div
            className="w-14 h-14 mx-auto mb-4 rounded-2xl flex items-center justify-center border border-border bg-primary/10 text-primary"
            style={{
              background: "hsl(var(--primary) / 0.10)",
            }}
          >
            <GraduationCap size={27} aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-semibold mb-2 text-foreground">{t("register")}</h1>
          <p className="text-sm font-medium text-muted-foreground">
            إنشاء حساب في {BRAND.nameAr}
          </p>
        </div>

        {/* Role Switcher */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1.5 border border-border mb-6">
          <button
            type="button"
            onClick={() => setRole("student")}
            aria-pressed={role === "student"}
            className={`py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              role === "student" ? "text-primary-foreground bg-primary" : "text-muted-foreground hover:text-foreground hover:bg-background"
            }`}
          >
            <GraduationCap className="h-4 w-4" /> تسجيل طالب
          </button>
          <button
            type="button"
            onClick={() => setRole("professor")}
            aria-pressed={role === "professor"}
            className={`py-3 rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all ${
              role === "professor" ? "text-primary-foreground bg-primary" : "text-muted-foreground hover:text-foreground hover:bg-background"
            }`}
          >
            <BookOpen className="h-4 w-4" /> تسجيل أستاذ (بكود دعوة)
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium px-1 text-muted-foreground">{t("full_name")}</label>
            <div className="relative">
              <UserCircle className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={role === "professor" ? "الاسم الكامل للأستاذ" : t("full_name")}
                className="min-h-[52px] text-base pr-12 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-right"
                required
              />
            </div>
          </div>

          {role === "student" ? (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium px-1 text-muted-foreground">
                رقم القيد (8 أرقام بالضبط)
              </label>
              <div className="relative">
                <User className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <Input
                  value={studentID}
                  onChange={(e) => setStudentID(normalizeStudentIdInput(e.target.value))}
                  inputMode="numeric"
                  maxLength={8}
                  pattern="\d{8}"
                  title="رقم القيد يجب أن يتكون من 8 أرقام بالضبط"
                  placeholder="01234567"
                  className="min-h-[52px] text-base pr-12 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-right"
                  required
                />
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium px-1 text-muted-foreground">
                  معرّف الأستاذ (للدخول لاحقاً)
                </label>
                <div className="relative">
                  <User className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={teacherUsername}
                    onChange={(e) => setTeacherUsername(e.target.value)}
                    placeholder="مثال: dr.ahmed"
                    dir="ltr"
                    className="min-h-[52px] text-base px-4 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-left"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="block text-sm font-medium px-1 text-muted-foreground">
                  كود الدعوة من الإدارة (مطلوب لمرة واحدة عند التسجيل)
                </label>
                <div className="relative">
                  <Shield className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="PROF-XXXXX-XXXXX-XXXXX-XXXXX"
                    dir="ltr"
                    className="min-h-[52px] text-base px-4 font-mono rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-left"
                    required
                  />
                </div>
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-medium px-1 text-muted-foreground">
              {role === "professor" ? "البريد الإلكتروني (اختياري)" : "البريد الإلكتروني (لاستعادة كلمة المرور)"}
            </label>
            <div className="relative">
              <Mail className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gu.edu.ly"
                className="min-h-[52px] text-base pr-12 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-right"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium px-1 text-muted-foreground">{t("password")}</label>
            <div className="relative">
              <Lock className="absolute right-5 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                aria-pressed={showPassword}
                className="absolute left-5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showPassword ? <EyeOff className="h-6 w-6" /> : <Eye className="h-6 w-6" />}
              </button>
              <Input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="8 أحرف على الأقل"
                minLength={8}
                className="min-h-[52px] text-base pr-14 pl-14 rounded-xl border-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring text-right"
                required
              />
            </div>
          </div>
          <div className="md:col-span-2"><TermsConsent checked={termsAccepted} onChange={setTermsAccepted} /></div>

          <button
            type="submit"
            disabled={isPending || !termsAccepted}
            className="md:col-span-2 w-full min-h-[52px] min-touch-target mt-2 rounded-xl font-semibold text-primary-foreground bg-primary hover:bg-primary/90 disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="animate-spin mx-auto" />
            ) : role === "professor" ? (
              "إنشاء حساب الأستاذ بكود الدعوة"
            ) : (
              "إنشاء حسابك الأكاديمي 🛡️"
            )}
          </button>

          {/* Google Registration option strictly for STUDENTS ONLY */}
          {role === "student" && (
            <div className="md:col-span-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  window.location.href = `${API_BASE}/api/auth/google/start?mode=register`;
                }}
                className="w-full min-h-[52px] rounded-xl border-border bg-background font-medium text-foreground hover:bg-muted"
              >
                التسجيل بحساب Google (للطلبة فقط)
              </Button>
            </div>
          )}

          <div className="md:col-span-2 text-center pt-6 border-t border-white/5 mt-2">
            <p className="text-sm mb-3 font-medium text-muted-foreground">لديك حساب بالفعل؟</p>
            <Button
              variant="link"
              onClick={() => navigate(role === "professor" ? "/login?mode=professor" : "/login")}
              className="font-bold hover:underline min-touch-target inline-flex items-center justify-center p-0 h-auto text-lg text-primary"
            >
              تسجيل الدخول
            </Button>
          </div>
        </form>
      </Card>

      <div className="w-full max-w-7xl">
        <Footer />
      </div>
    </div>
  );
}
