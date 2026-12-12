import { useEffect } from "react";
import { BRAND } from "@shared/brand";
import { useLocation } from "wouter";
import { Sparkles } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import Footer from "@/components/Footer";
import Logo from "@/components/Logo";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Skeleton } from "@/components/ui/skeleton";
import { formatArabicError } from "@/lib/utils";
import {
  m,
  slideVariants,
  getStaggerDelay,
  getButtonTapProps,
  useReducedMotion,
  MOTION_DURATION,
  MOTION_EASE,
} from "@/lib/motion";

export default function Home() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const prefersReduced = Boolean(useReducedMotion());

  useEffect(() => {
    if (user) {
      navigate(user.isAdmin ? "/admin" : user.role === "professor" ? "/professor/dashboard" : "/library");
    }
  }, [user, navigate]);

  useDocumentTitle("الرئيسية");

  const statsQuery = trpc.stats.getPlatformStats.useQuery();
  const stats = statsQuery.data;

  return (
    <div
      className="min-h-screen overflow-x-hidden relative flex flex-col text-base"
      style={{ backgroundColor: "var(--bg-primary)", color: "var(--text-primary)" }}
      dir="rtl"
    >
      {/* Static Gradient Background (no infinite loop) */}
      <div className="three-background-fallback" />

      {/* Floating Theme Toggle — single safe-area offset from viewport top */}
      <div className="fixed left-4 z-[100]" style={{ top: "calc(12px + var(--safe-top))" }}>
        <ThemeToggle />
      </div>

      {/* Main already applies var(--safe-top); use normal spacing here to avoid double safe-area */}
      <header className="relative z-40 flex items-center justify-between px-4 md:px-12 pt-6 pb-6 w-full" dir="ltr">
        <div />
        <Logo style={{ color: "var(--accent-primary)" }} />
      </header>

      <main className="relative z-10 flex-1 max-w-6xl mx-auto px-4 md:px-12 pt-12 md:pt-20 pb-20 text-center w-full">
        <div className="space-y-8">
          <m.h1
            initial={prefersReduced ? false : "hidden"}
            animate="visible"
            variants={slideVariants}
            transition={{ duration: MOTION_DURATION.slow, ease: MOTION_EASE, delay: getStaggerDelay(0, prefersReduced) }}
            className="text-4xl sm:text-6xl md:text-7xl lg:text-8xl font-black leading-[1.2] md:leading-[1.08] tracking-tighter select-none"
            style={{ color: "var(--text-primary)" }}
          >
            {BRAND.nameAr}
            <br />
            <span className="text-transparent bg-clip-text" style={{ backgroundImage: "var(--button-gradient)" }}>
              {BRAND.tagline}
            </span>
          </m.h1>

          <m.div
            initial={prefersReduced ? false : "hidden"}
            animate="visible"
            variants={slideVariants}
            transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE, delay: getStaggerDelay(1, prefersReduced) }}
            className="py-6 space-y-4"
          >
            <p
              className="text-lg md:text-2xl font-black tracking-[0.15em] md:tracking-[0.25em] uppercase"
              style={{ color: "var(--accent-secondary)" }}
            >
              {BRAND.description}
            </p>

            {/* Live platform stats with visible loading skeleton & clear Arabic error fallback */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {statsQuery.isLoading ? (
                <>
                  <Skeleton className="h-10 w-32 rounded-full" />
                  <Skeleton className="h-10 w-32 rounded-full" />
                </>
              ) : statsQuery.isError ? (
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                  {formatArabicError(statsQuery.error, "تعذّر جلب إحصائيات المنصة حالياً")}
                </p>
              ) : stats ? (
                <>
                  <span
                    className="px-4 py-2 rounded-full border text-base font-bold"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)" }}
                  >
                    {stats.students} طالب معتمد
                  </span>
                  <span
                    className="px-4 py-2 rounded-full border text-base font-bold"
                    style={{ backgroundColor: "var(--glass-white)", borderColor: "var(--border-pink)" }}
                  >
                    {stats.files} ملف منشور
                  </span>
                </>
              ) : null}
            </div>
          </m.div>

          <m.div
            initial={prefersReduced ? false : "hidden"}
            animate="visible"
            variants={slideVariants}
            transition={{ duration: MOTION_DURATION.base, ease: MOTION_EASE, delay: getStaggerDelay(2, prefersReduced) }}
            className="pt-8 flex flex-col sm:flex-row gap-4 justify-center items-center"
          >
            <m.button
              type="button"
              {...getButtonTapProps(prefersReduced)}
              onClick={() => {
                window.scrollTo(0, 0);
                navigate("/choose-role");
              }}
              className="relative px-10 md:px-14 py-4 rounded-2xl font-black text-base md:text-lg shadow-[0_10px_30px_rgba(66,109,114,0.3)] border-none w-full sm:w-auto min-h-12 min-w-12"
              style={{ background: "var(--button-gradient)" }}
            >
              <span className="relative z-10 text-white flex items-center justify-center gap-2.5">
                سجّل وابدأ معانا <Sparkles size={20} />
              </span>
            </m.button>

            <m.button
              type="button"
              {...getButtonTapProps(prefersReduced)}
              onClick={() => {
                window.scrollTo(0, 0);
                navigate("/login");
              }}
              className="px-10 md:px-12 py-4 rounded-2xl font-black text-base md:text-lg border-2 backdrop-blur-xl w-full sm:w-auto min-h-12 min-w-12"
              style={{
                borderColor: "var(--border-pink)",
                color: "var(--text-primary)",
                backgroundColor: "var(--glass-white)",
              }}
            >
              عندي حساب
            </m.button>
          </m.div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
