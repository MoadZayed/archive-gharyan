import { useMemo } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  getStaggerDelay,
  m,
  MOTION_DURATION,
  MOTION_EASE,
  scaleVariants,
  slideVariants,
  useReducedMotion,
} from "@/lib/motion";
import { formatArabicError } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowRight,
  Crown,
  Medal,
  RefreshCw,
  Star,
  Trophy,
  Upload,
} from "lucide-react";
import ReputationBadge from "@/components/ReputationBadge";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";

export default function Leaderboard() {
  const [, navigate] = useLocation();
  useAuth({ redirectOnUnauthenticated: true });
  const prefersReduced = Boolean(useReducedMotion());

  useDocumentTitle("لوحة الصدارة");
  const leaderboardQuery = trpc.stats.getLeaderboard.useQuery();

  const topThree = useMemo(
    () => leaderboardQuery.data?.slice(0, 3) || [],
    [leaderboardQuery.data]
  );
  const others = useMemo(
    () => leaderboardQuery.data?.slice(3) || [],
    [leaderboardQuery.data]
  );

  const pointLabel = "نجمة";

  if (leaderboardQuery.isLoading) {
    return (
      <div
        aria-busy="true"
        className="min-h-screen px-4 md:px-8 py-12 max-w-5xl mx-auto space-y-6"
        style={{ backgroundColor: "var(--bg-primary)" }}
        dir="rtl"
      >
        <Skeleton className="h-12 w-56 mx-auto rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-6">
          <Skeleton className="h-56 rounded-3xl" />
          <Skeleton className="h-64 rounded-3xl" />
          <Skeleton className="h-56 rounded-3xl" />
        </div>
        <div className="space-y-3 pt-4">
          <Skeleton className="h-18 rounded-2xl" />
          <Skeleton className="h-18 rounded-2xl" />
          <Skeleton className="h-18 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (leaderboardQuery.isError) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-4"
        style={{
          backgroundColor: "var(--bg-primary)",
          color: "var(--text-primary)",
        }}
        dir="rtl"
      >
        <Card
          role="alert"
          className="max-w-md w-full p-8 rounded-3xl border text-center flex flex-col items-center gap-4"
          style={{
            backgroundColor: "var(--bg-cards)",
            borderColor: "var(--border-color)",
          }}
        >
          <div className="size-14 rounded-2xl bg-red-500/15 text-red-500 flex items-center justify-center">
            <AlertTriangle className="size-7" />
          </div>
          <h1 className="text-xl font-bold mb-0">تعذر تحميل لوحة الصدارة</h1>
          <p
            className="text-sm sm:text-base font-medium leading-relaxed mb-0"
            style={{ color: "var(--text-muted)" }}
          >
            {formatArabicError(
              leaderboardQuery.error,
              "تعذر الاتصال بالخادم لعرض لوحة الصدارة. يرجى التحقق من الإنترنت والمحاولة مجدداً."
            )}
          </p>
          <Button
            type="button"
            onClick={() => leaderboardQuery.refetch()}
            className="h-12 px-6 rounded-xl font-bold text-base text-white border-none"
            style={{ background: "var(--button-gradient)" }}
          >
            <RefreshCw className="size-5" />
            إعادة المحاولة
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col overflow-x-hidden"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <div className="hidden md:block">
        <Navbar />
      </div>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 md:px-8 pt-6 md:pt-28 pb-24 md:pb-16 space-y-10">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2">
              <Trophy className="w-6 h-6 text-amber-500" />
              <h1 className="text-2xl md:text-4xl font-bold tracking-tight mb-0">
                لوحة الصدارة
              </h1>
            </div>
            <p
              className="text-sm md:text-base font-medium mb-0"
              style={{ color: "var(--text-muted)" }}
            >
              أكثر طلبة الكلية مساهمةً بالملخصات والمصادر المراجَعة
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/library")}
            className="rounded-xl font-bold gap-2 self-start sm:self-auto"
            style={{
              backgroundColor: "var(--bg-cards)",
              borderColor: "var(--border-color)",
            }}
          >
            <ArrowRight className="w-4 h-4" />
            العودة إلى مكتبتي
          </Button>
        </div>

        {/* Top 3 Podium Cards */}
        {topThree.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
            {/* Second Place */}
            {topThree[1] && (
              <m.div
                variants={slideVariants}
                initial={prefersReduced ? false : "hidden"}
                animate="visible"
                transition={{
                  duration: MOTION_DURATION.base,
                  ease: MOTION_EASE,
                  delay: getStaggerDelay(1, prefersReduced),
                }}
                className="order-2 md:order-1"
              >
                <Card
                  className="rounded-3xl border p-6 text-center space-y-3 shadow-sm"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-100 flex items-center justify-center">
                    <Medal className="w-7 h-7" />
                  </div>
                  <span
                    className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    المركز الثاني
                  </span>
                  <h2 className="text-lg font-bold mb-0 truncate">
                    {topThree[1].fullName}
                  </h2>
                  <div className="flex justify-center">
                    <ReputationBadge points={topThree[1].petals} />
                  </div>
                  <p
                    className="text-2xl font-bold mb-0 tabular-nums"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {topThree[1].petals}{" "}
                    <span className="text-xs font-bold">{pointLabel}</span>
                  </p>
                </Card>
              </m.div>
            )}

            {/* First Place */}
            {topThree[0] && (
              <m.div
                variants={scaleVariants}
                initial={prefersReduced ? false : "hidden"}
                animate="visible"
                transition={{
                  duration: MOTION_DURATION.base,
                  ease: MOTION_EASE,
                  delay: getStaggerDelay(0, prefersReduced),
                }}
                className="order-1 md:order-2"
              >
                <Card
                  className="rounded-3xl border-2 p-7 text-center space-y-3.5 shadow-md"
                  style={{
                    background:
                      "linear-gradient(145deg, color-mix(in srgb, #f59e0b 12%, var(--bg-cards)), var(--bg-cards) 70%)",
                    borderColor: "color-mix(in srgb, #f59e0b 55%, var(--border-color))",
                  }}
                >
                  <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md">
                    <Crown className="w-8 h-8" />
                  </div>
                  <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                    المركز الأول
                  </span>
                  <h2 className="text-xl sm:text-2xl font-bold mb-0 truncate">
                    {topThree[0].fullName}
                  </h2>
                  <div className="flex justify-center">
                    <ReputationBadge points={topThree[0].petals} />
                  </div>
                  <p
                    className="text-3xl font-bold mb-0 tabular-nums"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {topThree[0].petals}{" "}
                    <span className="text-sm font-bold">{pointLabel}</span>
                  </p>
                </Card>
              </m.div>
            )}

            {/* Third Place */}
            {topThree[2] && (
              <m.div
                variants={slideVariants}
                initial={prefersReduced ? false : "hidden"}
                animate="visible"
                transition={{
                  duration: MOTION_DURATION.base,
                  ease: MOTION_EASE,
                  delay: getStaggerDelay(2, prefersReduced),
                }}
                className="order-3"
              >
                <Card
                  className="rounded-3xl border p-6 text-center space-y-3 shadow-sm"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="mx-auto w-14 h-14 rounded-2xl bg-amber-700/15 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                    <Star className="w-7 h-7" />
                  </div>
                  <span
                    className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: "var(--bg-secondary)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-secondary)",
                    }}
                  >
                    المركز الثالث
                  </span>
                  <h2 className="text-lg font-bold mb-0 truncate">
                    {topThree[2].fullName}
                  </h2>
                  <div className="flex justify-center">
                    <ReputationBadge points={topThree[2].petals} />
                  </div>
                  <p
                    className="text-2xl font-bold mb-0 tabular-nums"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {topThree[2].petals}{" "}
                    <span className="text-xs font-bold">{pointLabel}</span>
                  </p>
                </Card>
              </m.div>
            )}
          </div>
        )}

        {/* Ranked Contributors List */}
        {others.length > 0 && (
          <div className="space-y-3 max-w-3xl mx-auto">
            {others.map((student: any, idx: number) => {
              const staggerIndex = idx + 3;
              const row = (
                <Card
                  className="border p-4 md:p-5 rounded-2xl flex items-center justify-between gap-4 shadow-sm"
                  style={{
                    backgroundColor: "var(--bg-cards)",
                    borderColor: "var(--border-color)",
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className="w-11 h-11 rounded-xl flex items-center justify-center font-bold text-base shrink-0 border"
                      style={{
                        backgroundColor: "var(--bg-secondary)",
                        borderColor: "var(--border-color)",
                        color: "var(--accent-primary)",
                      }}
                    >
                      #{idx + 4}
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="font-bold text-base truncate mb-0">
                        {student.fullName}
                      </h3>
                      <ReputationBadge
                        points={student.petals}
                        showLabel={false}
                      />
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <span
                      className="text-xl font-bold tabular-nums"
                      style={{ color: "var(--accent-primary)" }}
                    >
                      {student.petals}
                    </span>
                    <span
                      className="text-xs font-bold mr-1.5"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {pointLabel}
                    </span>
                  </div>
                </Card>
              );

              if (!prefersReduced && staggerIndex < 8) {
                return (
                  <m.div
                    key={student.id}
                    variants={slideVariants}
                    initial="hidden"
                    animate="visible"
                    transition={{
                      duration: MOTION_DURATION.base,
                      ease: MOTION_EASE,
                      delay: getStaggerDelay(staggerIndex, prefersReduced),
                    }}
                  >
                    {row}
                  </m.div>
                );
              }

              return <div key={student.id}>{row}</div>;
            })}
          </div>
        )}

        {/* Contribution Call to Action */}
        <section
          className="p-7 md:p-10 rounded-3xl text-center border space-y-4"
          style={{
            backgroundColor: "var(--taleb-section-tint)",
            borderColor: "var(--border-color)",
          }}
        >
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto shadow-sm text-white"
            style={{ background: "var(--button-gradient)" }}
          >
            <Star className="w-7 h-7" />
          </div>
          <h2 className="text-2xl font-bold mb-0">شارك ملخصاتك واكسب نجوم المساهمة</h2>
          <p
            className="text-sm sm:text-base font-medium max-w-xl mx-auto mb-0"
            style={{ color: "var(--text-muted)" }}
          >
            ارفع ملخصاتك المرتبة أو نماذج الامتحانات المنتهية لمساعدة زملائك في الكلية وتصدّر قائمة المساهمين.
          </p>
          <Button
            type="button"
            onClick={() => navigate("/upload")}
            className="h-12 px-8 rounded-2xl font-bold text-base shadow-md border-none text-white gap-2"
            style={{ background: "var(--button-gradient)" }}
          >
            <Upload className="h-4 w-4" />
            <span>رفع ملف جديد</span>
          </Button>
        </section>
      </main>

      <Footer />
    </div>
  );
}
