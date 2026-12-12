import { BRAND } from "@shared/brand";
import TermsConsent from "@/components/TermsConsent";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { getApiBaseUrl } from "@/lib/apiBase";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import {
  Loader2,
  ArrowRight,
  Lock,
  Eye,
  EyeOff,
  GraduationCap,
  BookOpen,
  Link2,
  UserPlus,
} from "lucide-react";
import Footer from "@/components/Footer";
import {
  normalizeStudentIdInput,
  studentIdSchema,
  teacherUsernameSchema,
  validatePasswordAgainstPolicy,
} from "@shared/authValidation";
import { sanitizeInternalRedirectPath } from "@shared/libraryCatalog";

const POST_LOGIN_REDIRECT_KEY = "gita_post_login_redirect";

function resolvePostLoginStudentPath(): string {
  if (typeof window === "undefined") return "/library";
  const paramRedirect = new URLSearchParams(window.location.search).get("redirect");
  if (paramRedirect) {
    return sanitizeInternalRedirectPath(paramRedirect, "/library");
  }
  try {
    const stored = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY);
    if (stored) {
      sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
      return sanitizeInternalRedirectPath(stored, "/library");
    }
  } catch {}
  return "/library";
}

const API_BASE = getApiBaseUrl();

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  cancelled: "تم إلغاء تسجيل الدخول عبر Google",
  rejected: "تم رفض طلب تسجيل هذا الحساب من الإدارة",
  suspended: "تم تعليق هذا الحساب، يرجى التواصل مع الإدارة",
  failed: "تعذّر التحقق من حساب Google، حاول مجدداً",
};

export default function Login() {
  const [, navigate] = useLocation();
  const { login: setAuthSession } = useAuth();
  const { t } = useTranslation();

  const [loginMode, setLoginMode] = useState<"student" | "professor">("student");
  const [studentID, setStudentID] = useState("");
  const [teacherUsername, setTeacherUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  // Google onboarding ticket state (when a Google account is not yet linked to a student)
  const [googleTicket, setGoogleTicket] = useState<string | null>(null);
  const [googleAction, setGoogleAction] = useState<"link" | "register">("link");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [googleStudentID, setGoogleStudentID] = useState("");
  const [googleFullName, setGoogleFullName] = useState("");
  const [googlePassword, setGooglePassword] = useState("");

  const googleTicketQuery = trpc.auth.inspectGoogleTicket.useQuery(
    { ticket: googleTicket || "" },
    { enabled: Boolean(googleTicket), retry: false }
  );

  useEffect(() => {
    if (googleTicketQuery.data?.name && !googleFullName) {
      setGoogleFullName(googleTicketQuery.data.name);
    }
  }, [googleTicketQuery.data, googleFullName]);

  const exchangeGoogleMutation = trpc.auth.exchangeGoogleCode.useMutation({
    onSuccess: async (data) => {
      await setAuthSession(data.token);
      if (data.student.registrationStatus === "pending") {
        toast.info("تم تسجيل دخولك عبر Google. حسابك ما زال قيد مراجعة الإدارة (صلاحيات محدودة حتى الاعتماد).");
      } else {
        toast.success("تم تسجيل الدخول عبر Google بنجاح");
      }
      navigate(resolvePostLoginStudentPath(), { replace: true });
    },
    onError: (err) => {
      toast.error(err.message || "فشل إتمام تسجيل الدخول عبر Google");
    },
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get("mode");
    if (modeParam === "professor") {
      setLoginMode("professor");
    }

    const googleError = params.get("googleError");
    if (googleError) {
      toast.error(GOOGLE_ERROR_MESSAGES[googleError] || "فشل تسجيل الدخول عبر Google");
      window.history.replaceState({}, "", "/login");
      return;
    }

    const googleCode = params.get("googleCode");
    if (googleCode) {
      window.history.replaceState({}, "", "/login");
      exchangeGoogleMutation.mutate({ code: googleCode });
      return;
    }

    const ticket = params.get("googleTicket");
    if (ticket) {
      setGoogleTicket(ticket);
      window.history.replaceState({}, "", "/login");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthError = (err: any, fallbackUnauthorized: string) => {
    const msg = err?.message || "";
    if (
      msg.includes("Unexpected end of JSON") ||
      msg.includes("Failed to fetch") ||
      msg.includes("NetworkError")
    ) {
      toast.error("تعذّر الاتصال بالخادم، حاول لاحقاً");
    } else if (err?.data?.code === "UNAUTHORIZED") {
      toast.error(fallbackUnauthorized);
    } else if (err?.data?.code === "FORBIDDEN") {
      toast.error(err.message || "لا يمكنك الدخول في الوقت الحالي", { duration: 6000 });
    } else {
      toast.error(err.message || "تعذّر الاتصال بالخادم، حاول لاحقاً");
    }
  };

  const studentLoginMutation = trpc.auth.loginStudent.useMutation({
    onSuccess: async (data) => {
      await setAuthSession(data.token);
      toast.success(t("welcome"));
      if (data.mustChangePassword) {
        navigate("/change-password", { replace: true });
      } else if (data.student.role === "moderator") {
        navigate("/moderator/panel", { replace: true });
      } else {
        navigate(resolvePostLoginStudentPath(), { replace: true });
      }
    },
    onError: (err) => handleAuthError(err, "رقم القيد أو كلمة المرور غير صحيحة"),
  });

  const professorLoginMutation = trpc.auth.loginProfessor.useMutation({
    onSuccess: async (data) => {
      await setAuthSession(data.token);
      if (data.mustChangePassword) {
        toast.info("يرجى تعيين كلمة مرور جديدة قبل المتابعة");
        navigate("/change-password", { replace: true });
      } else {
        toast.success("مرحباً بك في بوابة الأساتذة");
        navigate("/professor/dashboard", { replace: true });
      }
    },
    onError: (err) => handleAuthError(err, "معرّف الأستاذ أو كلمة المرور غير صحيحة"),
  });

  const linkGoogleMutation = trpc.auth.linkGoogleAccount.useMutation({
    onSuccess: async (data) => {
      await setAuthSession(data.token);
      toast.success("تم التحقق من ملكية حسابك وربطه بـ Google بنجاح");
      setGoogleTicket(null);
      navigate(resolvePostLoginStudentPath(), { replace: true });
    },
    onError: (err) => handleAuthError(err, "رقم القيد أو كلمة المرور غير صحيحة"),
  });

  const registerGoogleMutation = trpc.auth.registerStudentWithGoogle.useMutation({
    onSuccess: async (data) => {
      await setAuthSession(data.token);
      toast.success(data.message);
      setGoogleTicket(null);
      navigate(resolvePostLoginStudentPath(), { replace: true });
    },
    onError: (err) => handleAuthError(err, "فشل إنشاء الحساب"),
  });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMode === "student") {
      const parsedId = studentIdSchema.safeParse(studentID);
      if (!parsedId.success) {
        toast.error(parsedId.error.issues[0]?.message || "رقم القيد يجب أن يتكون من 8 أرقام بالضبط");
        return;
      }
      try {
        await studentLoginMutation.mutateAsync({ studentID: parsedId.data, password });
      } catch {}
    } else {
      const parsedUser = teacherUsernameSchema.safeParse(teacherUsername);
      if (!parsedUser.success) {
        toast.error(parsedUser.error.issues[0]?.message || "معرّف الأستاذ غير صالح");
        return;
      }
      try {
        await professorLoginMutation.mutateAsync({ teacherUsername: parsedUser.data, password });
      } catch {}
    }
  };

  const handleGoogleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleTicket) return;

    const parsedId = studentIdSchema.safeParse(googleStudentID);
    if (!parsedId.success) {
      toast.error(parsedId.error.issues[0]?.message || "رقم القيد يجب أن يتكون من 8 أرقام بالضبط");
      return;
    }

    if (googleAction === "link") {
      try {
        await linkGoogleMutation.mutateAsync({
          ticket: googleTicket,
          studentID: parsedId.data,
          password: googlePassword,
        });
      } catch {}
    } else {
      const passCheck = validatePasswordAgainstPolicy(googlePassword, { studentID: parsedId.data });
      if (!passCheck.valid) {
        toast.error(passCheck.message);
        return;
      }
      try {
        if (!termsAccepted) { toast.error("يلزم قبول شروط الاستخدام"); return; }
        await registerGoogleMutation.mutateAsync({
          termsAccepted: true,
          ticket: googleTicket,
          studentID: parsedId.data,
          fullName: googleFullName.trim(),
          password: googlePassword,
        });
      } catch {}
    }
  };

  const handleStartGoogleLogin = () => {
    try {
      const paramRedirect = new URLSearchParams(window.location.search).get("redirect");
      if (paramRedirect) {
        const safe = sanitizeInternalRedirectPath(paramRedirect, "");
        if (safe) sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, safe);
      }
    } catch {}
    window.location.href = `${API_BASE}/api/auth/google/start?mode=login`;
  };

  const isSubmitting = studentLoginMutation.isPending || professorLoginMutation.isPending;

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
        className="w-full max-w-md relative z-10 rounded-2xl border p-6 shadow-sm md:p-8"
        style={{
          backgroundColor: "var(--bg-cards)",
          borderColor: "var(--border-pink)",
        }}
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
          <h1 className="text-2xl font-semibold mb-2" style={{ color: "var(--text-primary)" }}>
            {googleTicket ? "إكمال ربط حساب Google (للطلبة)" : t("login")}
          </h1>
          <p className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
            بوابة {BRAND.nameAr}
          </p>
        </div>

        {googleTicket ? (
          <div className="space-y-5">
            {googleTicketQuery.data && (
              <div className="p-3 rounded-2xl text-center text-xs font-bold border" style={{ borderColor: "var(--border-pink)", backgroundColor: "var(--glass-white)" }}>
                حساب Google الموثّق: <span dir="ltr">{googleTicketQuery.data.email}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl border" style={{ borderColor: "var(--border-pink)" }}>
              <button
                type="button"
                onClick={() => setGoogleAction("link")}
                aria-pressed={googleAction === "link"}
                className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  googleAction === "link" ? "text-white" : "opacity-60"
                }`}
                style={googleAction === "link" ? { background: "var(--button-gradient)" } : undefined}
              >
                <Link2 className="h-4 w-4" /> ربط بحساب موجود
              </button>
              <button
                type="button"
                onClick={() => setGoogleAction("register")}
                aria-pressed={googleAction === "register"}
                className={`py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all ${
                  googleAction === "register" ? "text-white" : "opacity-60"
                }`}
                style={googleAction === "register" ? { background: "var(--button-gradient)" } : undefined}
              >
                <UserPlus className="h-4 w-4" /> تسجيل طالب جديد
              </button>
            </div>

            <form onSubmit={handleGoogleComplete} className="space-y-4">
              {googleAction === "register" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
                    الاسم الكامل
                  </label>
                  <Input
                    value={googleFullName}
                    onChange={(e) => setGoogleFullName(e.target.value)}
                    placeholder="الاسم الكامل للطالب"
                    className="min-h-[50px] rounded-2xl font-bold border text-right"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
                  رقم القيد (8 أرقام بالضبط)
                </label>
                <Input
                  value={googleStudentID}
                  onChange={(e) => setGoogleStudentID(normalizeStudentIdInput(e.target.value))}
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="مثال: 01234567"
                  className="min-h-[50px] rounded-2xl font-bold border text-right"
                  style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black px-2" style={{ color: "var(--accent-secondary)" }}>
                  {googleAction === "link" ? "كلمة المرور الحالية (لإثبات الملكية)" : "تعيين كلمة مرور (8 أحرف على الأقل)"}
                </label>
                <Input
                  type="password"
                  value={googlePassword}
                  onChange={(e) => setGooglePassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={googleAction === "register" ? 8 : 1}
                  className="min-h-[50px] rounded-2xl font-bold border text-right"
                  style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                  required
                />
              </div>

              {googleAction === "register" && <TermsConsent checked={termsAccepted} onChange={setTermsAccepted} />}
              <Button
                type="submit"
                disabled={linkGoogleMutation.isPending || registerGoogleMutation.isPending || (googleAction === "register" && !termsAccepted)}
                className="w-full min-h-[52px] font-black rounded-2xl border-none text-white"
                style={{ background: "var(--button-gradient)" }}
              >
                {linkGoogleMutation.isPending || registerGoogleMutation.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : googleAction === "link" ? (
                  "إثبات الملكية وربط الحساب"
                ) : (
                  "إرسال طلب تسجيل الطالب عبر Google"
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setGoogleTicket(null)}
                className="w-full text-xs font-bold"
              >
                إلغاء والعودة لتسجيل الدخول
              </Button>
            </form>
          </div>
        ) : (
          <>
            {/* Mode switcher: Student vs Professor */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl border mb-6" style={{ borderColor: "var(--border-pink)" }}>
              <button
                type="button"
                onClick={() => setLoginMode("student")}
                aria-pressed={loginMode === "student"}
                className={`py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                  loginMode === "student" ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                }`}
                style={loginMode === "student" ? { background: "var(--button-gradient)" } : undefined}
              >
                <GraduationCap className="h-4 w-4" /> طالب
              </button>
              <button
                type="button"
                onClick={() => setLoginMode("professor")}
                aria-pressed={loginMode === "professor"}
                className={`py-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all ${
                  loginMode === "professor" ? "text-primary-foreground" : "text-muted-foreground hover:bg-muted"
                }`}
                style={loginMode === "professor" ? { background: "var(--button-gradient)" } : undefined}
              >
                <BookOpen className="h-4 w-4" /> أستاذ
              </button>
            </div>

            <form onSubmit={handleLogin} className="space-y-6">
              {loginMode === "student" ? (
                <div className="space-y-2">
                  <label className="text-sm font-black px-4" style={{ color: "var(--accent-secondary)" }}>
                    رقم القيد (8 أرقام بالضبط)
                  </label>
                  <Input
                    value={studentID}
                    onChange={(e) => setStudentID(normalizeStudentIdInput(e.target.value))}
                    inputMode="numeric"
                    maxLength={8}
                    pattern="\d{8}"
                    title="رقم القيد يجب أن يتكون من 8 أرقام بالضبط"
                    placeholder="01234567"
                    className="min-h-[56px] text-base rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-right pr-4"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-sm font-black px-4" style={{ color: "var(--accent-secondary)" }}>
                    معرّف الأستاذ
                  </label>
                  <Input
                    value={teacherUsername}
                    onChange={(e) => setTeacherUsername(e.target.value)}
                    placeholder="مثال: dr.ahmed"
                    dir="ltr"
                    className="min-h-[56px] text-base rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-left px-4"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                    required
                  />
                </div>
              )}

              <div className="space-y-2">
                <div className="flex justify-between items-center px-4">
                  <label className="text-sm font-black uppercase tracking-widest" style={{ color: "var(--accent-secondary)" }}>
                    {t("password")}
                  </label>
                </div>
                <div className="relative">
                  <Lock className="absolute right-5 top-1/2 -translate-y-1/2 h-6 w-6" style={{ color: "var(--text-muted)" }} />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    aria-pressed={showPassword}
                    className="absolute left-5 top-1/2 -translate-y-1/2 transition-colors hover:text-[var(--accent-primary)] focus:outline-none"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {showPassword ? <EyeOff className="h-6 w-6" /> : <Eye className="h-6 w-6" />}
                  </button>
                  <Input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[56px] text-base pr-14 pl-14 rounded-2xl font-bold transition-all border outline-none focus:ring-0 text-right"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)", color: "var(--text-primary)" }}
                    required
                  />
                </div>
                <div className="my-4 text-center">
                  <button
                    type="button"
                    onClick={() => navigate(loginMode === "professor" ? "/forgot-password?mode=professor" : "/forgot-password")}
                    className="text-base min-touch-target font-bold hover:underline transition-colors"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    نسيت كلمة المرور؟
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full min-h-[52px] min-touch-target rounded-xl font-semibold"
                style={{ background: "var(--button-gradient)", color: "white" }}
              >
                {isSubmitting ? <Loader2 className="animate-spin" /> : "تسجيل الدخول"}
              </Button>
            </form>

            {/* Google Sign-In option — STUDENTS ONLY (also strictly enforced on server) */}
            {loginMode === "student" && (
              <div className="mt-5">
                <div className="relative flex py-3 items-center">
                  <div className="flex-grow border-t" style={{ borderColor: "var(--border-pink)" }} />
                  <span className="flex-shrink mx-3 text-xs font-bold" style={{ color: "var(--text-muted)" }}>
                    أو (للطلبة فقط)
                  </span>
                  <div className="flex-grow border-t" style={{ borderColor: "var(--border-pink)" }} />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleStartGoogleLogin}
                  disabled={exchangeGoogleMutation.isPending}
                  className="w-full min-h-[52px] rounded-2xl font-bold gap-3 border"
                  style={{
                    backgroundColor: "var(--glass-white)",
                    borderColor: "var(--border-pink)",
                    color: "var(--text-primary)",
                  }}
                >
                  {exchangeGoogleMutation.isPending ? (
                    <Loader2 className="animate-spin h-5 w-5" />
                  ) : (
                    <span>المتابعة بحساب Google (للطلبة)</span>
                  )}
                </Button>
              </div>
            )}

            <div className="text-center pt-6 border-t mt-6" style={{ borderColor: "var(--glass-white)" }}>
              <p className="text-base mb-3 font-medium" style={{ color: "var(--text-muted)" }}>
                {t("dont_have_account")}
              </p>
              <Button
                variant="link"
                onClick={() => navigate(loginMode === "professor" ? "/register?role=professor" : "/register?role=student")}
                className="font-bold hover:underline p-0 h-auto text-lg min-touch-target inline-flex items-center justify-center"
                style={{ color: "var(--accent-primary)" }}
              >
                {loginMode === "professor" ? "إنشاء حساب أستاذ بكود دعوة" : t("register")}
              </Button>
              <div className="mt-4">
                <Button
                  variant="link"
                  onClick={() => navigate("/admin-login")}
                  className="text-[10px] font-black uppercase tracking-[0.2em] opacity-40 hover:opacity-100 transition-all"
                  style={{ color: "var(--text-muted)" }}
                >
                  بوابة الإدارة 🛡️
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>

      <div className="mt-12 w-full max-w-7xl">
        <Footer />
      </div>
    </div>
  );
}
