import { useAuth } from "@/_core/hooks/useAuth";
import { useLocation } from "wouter";
import { useEffect, ReactNode } from "react";
import { Loader2, Clock, ShieldX, RefreshCw } from "lucide-react";
import { SERVER_WAKEUP_MESSAGE } from "@/lib/serverWakeup";
import { sanitizeInternalRedirectPath } from "@shared/libraryCatalog";

function getLoginUrlWithRedirect(): string {
  if (typeof window === "undefined") return "/login";
  const current = `${window.location.pathname}${window.location.search}`;
  const safe = sanitizeInternalRedirectPath(current, "");
  return safe ? `/login?redirect=${encodeURIComponent(safe)}` : "/login";
}

export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, loading: isLoading, error, refresh } = useAuth();
  const [location, navigate] = useLocation();

  useEffect(() => {
    if (!isLoading) {
      if (error && (error.data?.code === "UNAUTHORIZED" || error.data?.httpStatus === 401)) {
        navigate(getLoginUrlWithRedirect(), { replace: true });
        return;
      }

      // When auth.me returns null with no network error, the visitor is simply unauthenticated.
      // Redirect cleanly to /login?redirect=... instead of showing the server wakeup screen.
      if (!user && !error) {
        navigate(getLoginUrlWithRedirect(), { replace: true });
        return;
      }
      
      if (user) {
        if ((user as any).mustChangePassword && location !== "/change-password") {
          navigate("/change-password", { replace: true });
          return;
        }
        // Role-based redirects: only redirect if they are actively in the admin or moderator role AND attempting to access a student-only root route like /files. 
        // Wait, if we want them to be able to browse /files when they switch roles, we just check their ACTIVE role.
        if (user.role === "admin" && location !== "/admin") {
          navigate("/admin", { replace: true });
          return;
        }
        if (user.role === "moderator" && location !== "/moderator/panel") {
          navigate("/moderator/panel", { replace: true });
          return;
        }
        
        if (user.role === "professor") {
          if (!user.professorOnboardingCompleted && location !== "/professor/onboarding") {
            navigate("/professor/onboarding", { replace: true });
            return;
          }
          if (user.professorOnboardingCompleted && location === "/professor/onboarding") {
            navigate("/professor/dashboard", { replace: true });
            return;
          }
          if (user.professorOnboardingCompleted && !location.startsWith("/professor")) {
            navigate("/professor/dashboard", { replace: true });
            return;
          }
          return;
        }

        // Allow `/library` and `/subject/:id` even when `onboardingCompleted === false` so students with 0 courses see `/library`'s Empty State and deep-linked subject files work directly
        const isAllowedZeroCourseRoute =
          location === "/library" ||
          location.startsWith("/subject/") ||
          location === "/my-subjects" ||
          location === "/onboarding";
        if (!user.onboardingCompleted && !isAllowedZeroCourseRoute) {
          navigate("/library", { replace: true });
          return;
        }

        // Prevent accessing onboarding if already completed
        if (user.onboardingCompleted && location === "/onboarding") {
          navigate("/library", { replace: true });
          return;
        }
      }
    }
  }, [user, isLoading, error, location, navigate]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  // Block immediately when unauthenticated (no user and either 401 or clean null auth.me response)
  if (error && (error.data?.code === "UNAUTHORIZED" || error.data?.httpStatus === 401)) return null;
  if (!user && !isLoading && !error) return null;

  // Transient cold-start or network error: show calm wakeup/retry screen instead of blank page or crashing child
  if (!user && !isLoading && error) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-6"
        style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
        dir="rtl"
      >
        <div
          className="max-w-md w-full text-center space-y-5 p-8 rounded-3xl border backdrop-blur-2xl shadow-xl"
          style={{ backgroundColor: "var(--bg-cards)", borderColor: "var(--border-pink)" }}
        >
          <div
            className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center text-white shadow-lg"
            style={{ background: "var(--button-gradient)" }}
          >
            <Loader2 className="w-8 h-8 animate-spin" />
          </div>
          <h2 className="text-xl font-black">{SERVER_WAKEUP_MESSAGE}</h2>
          <p className="text-sm font-bold leading-relaxed" style={{ color: "var(--text-muted)" }}>
            قد يستغرق استيقاظ الخادم بضع لحظات بعد السكون. يمكنك الانتظار أو إعادة المحاولة الآن.
          </p>
          <button
            type="button"
            onClick={() => refresh()}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl font-black text-sm text-white shadow-md transition-transform active:scale-95"
            style={{ background: "var(--button-gradient)" }}
          >
            <RefreshCw className="w-4 h-4" />
            إعادة المحاولة الآن
          </button>
        </div>
      </div>
    );
  }

  // Block admin from student pages
  if (user?.isAdmin) return null;

  // Block moderators from student pages
  if (user?.role === "moderator") return null;

  // Block professors from student pages (and enforce onboarding gate synchronously)
  if (user?.role === "professor") {
    if (!user.professorOnboardingCompleted && location !== "/professor/onboarding") {
      return null;
    }
    if (user.professorOnboardingCompleted && location === "/professor/onboarding") {
      return null;
    }
    if (user.professorOnboardingCompleted && !location.startsWith("/professor")) {
      return null;
    }
  }

  // Show pending-approval message instead of page content
  const registrationStatus = user ? (user as any).registrationStatus : null;
  // تم إزالة شاشة 'طلبك قيد المراجعة' للسماح للطلاب بالدخول مباشرة

  if (registrationStatus === "rejected") {
    const rejectionReason = (user as any).rejectionReason;
    return (
      <div className="min-h-screen flex items-center justify-center p-6" style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }} dir="rtl">
        <div className="max-w-md w-full text-center space-y-6">
          <div className="w-20 h-20 mx-auto rounded-full flex items-center justify-center bg-red-500/10">
            <ShieldX className="w-10 h-10 text-red-500" />
          </div>
          <h1 className="text-2xl font-black">تم رفض طلبك</h1>
          {rejectionReason && (
            <p className="font-bold p-4 bg-red-500/10 border border-red-500/20 rounded-2xl text-red-400">
              السبب: {rejectionReason}
            </p>
          )}
          <p className="font-bold" style={{ color: "var(--text-muted)" }}>
            للاستفسار أو الاعتراض يرجى التواصل مع إدارة المنصة.
          </p>
          <button
            onClick={() => { localStorage.removeItem("auth_token"); window.location.href = "/login"; }}
            className="px-6 py-3 rounded-2xl font-bold text-sm border"
            style={{ borderColor: "var(--border-pink)", color: "var(--text-muted)" }}
          >
            تسجيل الخروج
          </button>
        </div>
      </div>
    );
  }

  // Prevent rendering children if forced password change is pending
  if ((user as any)?.mustChangePassword && location !== "/change-password") {
    return null;
  }

  // Prevent rendering children if redirecting from onboarding or forcing onboarding
  if (user?.role !== "professor") {
    if (user?.onboardingCompleted && location === "/onboarding") {
      return null;
    }
    const isAllowedZeroCourseRoute =
      location === "/library" ||
      location.startsWith("/subject/") ||
      location === "/onboarding" ||
      location === "/my-subjects";
    if (!user?.onboardingCompleted && !isAllowedZeroCourseRoute) {
      return null;
    }
  }

  const isPendingStudent =
    user?.role === "student" &&
    (registrationStatus === "pending" || (user as any).verificationStatus !== "VERIFIED");

  return (
    <>
      {isPendingStudent && (
        <div
          dir="rtl"
          className="w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-900 dark:text-amber-200 px-4 py-2 text-center text-xs font-bold flex items-center justify-center gap-2"
        >
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            حسابك قيد المراجعة. تقدر تتصفح المواد وتحمّل الملفات توا. الرفع والتعليق والتقييم يفتحوا بعد اعتماد حسابك.
          </span>
        </div>
      )}
      {children}
    </>
  );
}
