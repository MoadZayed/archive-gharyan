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
  Crown,
  Sparkles,
  ChevronRight,
  Upload,
  Medal,
  Star,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import ReputationBadge from "@/components/ReputationBadge";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import Navbar from "@/components/Navbar";

export default function Leaderboard() {
  const [, navigate] = useLocation();
  useAuth({ redirectOnUnauthenticated: true });
  const prefersReduced = Boolean(useReducedMotion());

  useDocumentTitle("لوحة الشرف");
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
        className="min-h-screen px-6 py-16 max-w-4xl mx-auto space-y-6"
        style={{ backgroundColor: "var(--bg-primary)" }}
        dir="rtl"
      >
        <Skeleton className="h-12 w-56 mx-auto rounded-2xl" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-8">
          <Skeleton className="h-64 rounded-[2.5rem]" />
          <Skeleton className="h-72 rounded-[3rem]" />
          <Skeleton className="h-60 rounded-[2.5rem]" />
        </div>
        <div className="space-y-3 pt-4">
          <Skeleton className="h-20 rounded-3xl" />
          <Skeleton className="h-20 rounded-3xl" />
          <Skeleton className="h-20 rounded-3xl" />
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
            borderColor: "rgba(239,68,68,0.35)",
          }}
        >
          <div className="size-14 rounded-2xl bg-red-500/15 text-red-400 flex items-center justify-center">
            <AlertTriangle className="size-7" />
          </div>
          <h1 className="text-xl font-black">تعذر تحميل لوحة الصدارة</h1>
          <p
            className="text-base font-medium leading-relaxed"
            style={{ color: "var(--text-muted)" }}
          >
            {formatArabicError(
              leaderboardQuery.error,
              "تعذر الاتصال بالخادم لعرض لوحة الشرف. يرجى التحقق من الإنترنت والمحاولة مجدداً."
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
      className="min-h-screen pb-12 md:pb-20 relative"
      style={{
        backgroundColor: "var(--bg-primary)",
        color: "var(--text-primary)",
      }}
      dir="rtl"
    >
      <Navbar />

      {/* Static Background Orbs */}
      <div
        className="fixed top-[-10%] right-[-10%] w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(233,30,99,0.15) 0%, rgba(0,0,0,0) 70%)",
          filter: "blur(40px)",
          opacity: 0.15,
        }}
      />
      <div
        className="fixed bottom-[-10%] left-[-10%] w-[600px] h-[600px] rounded-full pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(194,24,91,0.15) 0%, rgba(0,0,0,0) 70%)",
          filter: "blur(40px)",
          opacity: 0.15,
        }}
      />

      {/* Header — App <main> already applies var(--safe-top), so no duplicate safe-area */}
      <div className="w-full px-4 md:px-12 pt-6 md:pt-24 flex justify-between items-center relative z-10">
        <Button
          variant="outline"
          onClick={() => navigate("/files")}
          className="backdrop-blur-xl rounded-2xl flex items-center gap-2 font-black border min-h-12 text-base px-5"
          style={{
            backgroundColor: "var(--glass-white)",
            borderColor: "var(--border-pink)",
            color: "var(--text-primary)",
          }}
        >
          <ChevronRight />
          الأرشيف
        </Button>
        <div className="text-center">
          <h1
            className="text-3xl md:text-5xl font-black mb-1 tracking-tighter"
            style={{ color: "var(--text-primary)" }}
          >
            لوحة الصدارة
          </h1>
          <p
            className="font-black text-xs uppercase tracking-[0.2em]"
            style={{ color: "var(--accent-secondary)" }}
          >
            أفضل مساهمي الأرشيف الأكاديمي
          </p>
        </div>
        <div className="w-[100px] hidden md:block" />
      </div>

      <div className="w-full max-w-7xl mx-auto px-6 mt-16 relative z-10">
        {/* Podium Section */}
        <div className="flex flex-col md:flex-row items-end justify-center gap-6 mb-16 pt-16">
          {/* Second Place */}
          {topThree[1] && (
            <m.div
              variants={slideVariants}
              initial="hidden"
              animate="visible"
              transition={{
                duration: MOTION_DURATION.base,
                ease: MOTION_EASE,
                delay: getStaggerDelay(1, prefersReduced),
              }}
              className="w-full md:w-64 order-2 md:order-1"
            >
              <Card
                className="backdrop-blur-xl border rounded-[3rem] p-8 text-center relative shadow-[0_10px_30px_rgba(233,30,99,0.1)]"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                }}
              >
                <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-20 h-20 bg-gray-400 rounded-2xl flex items-center justify-center shadow-xl border-4 border-white">
                  <Medal className="text-white" size={40} />
                </div>
                <h3
                  className="text-xl font-black mb-1 mt-4"
                  style={{
                    color: "var(--text-primary)",
                    textShadow:
                      "1px 1px 0px #9CA3AF, 2px 2px 0px rgba(0,0,0,0.5)",
                  }}
                >
                  {topThree[1].fullName}
                </h3>
                <div className="flex justify-center mb-2">
                  <ReputationBadge points={topThree[1].petals} />
                </div>
                <p
                  className="text-2xl font-black"
                  style={{ color: "var(--accent-primary)" }}
                >
                  {topThree[1].petals} <span className="text-xs">{pointLabel}</span>
                </p>
                <div
                  className="mt-4 text-xs font-black opacity-70"
                  style={{ color: "var(--text-muted)" }}
                >
                  المركز الفضي
                </div>
              </Card>
            </m.div>
          )}

          {/* First Place */}
          {topThree[0] && (
            <m.div
              variants={scaleVariants}
              initial="hidden"
              animate="visible"
              transition={{
                duration: MOTION_DURATION.base,
                ease: MOTION_EASE,
                delay: getStaggerDelay(0, prefersReduced),
              }}
              className="w-full md:w-80 order-1 md:order-2 mb-10 md:mb-0"
            >
              <Card
                className="backdrop-blur-2xl border-4 rounded-[4rem] p-12 text-center relative overflow-hidden shadow-[0_20px_50px_rgba(255,215,0,0.2)]"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "rgba(255,215,0,0.5)",
                }}
              >
                <div className="absolute -top-20 -right-20 w-40 h-40 bg-yellow-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="absolute -top-16 left-1/2 -translate-x-1/2 w-24 h-24 bg-yellow-500 rounded-3xl flex items-center justify-center shadow-2xl border-4 border-white">
                  <Crown className="text-white" size={48} />
                </div>
                <h3
                  className="text-3xl font-black mb-2 mt-6 text-[#FFD700]"
                  style={{
                    textShadow:
                      "1px 1px 0px #B8860B, 2px 2px 0px #B8860B, 3px 3px 5px rgba(0,0,0,0.5)",
                  }}
                >
                  {topThree[0].fullName}
                </h3>
                <div className="flex justify-center mb-3">
                  <ReputationBadge points={topThree[0].petals} />
                </div>
                <p
                  className="text-4xl font-black"
                  style={{ color: "var(--accent-primary)" }}
                >
                  {topThree[0].petals} <span className="text-sm">{pointLabel}</span>
                </p>
                <div className="mt-6 flex justify-center gap-2">
                  <Sparkles className="text-yellow-500" />
                  <span className="text-xs font-black uppercase tracking-widest text-yellow-500">
                    القائد الذهبي
                  </span>
                  <Sparkles className="text-yellow-500" />
                </div>
              </Card>
            </m.div>
          )}

          {/* Third Place */}
          {topThree[2] && (
            <m.div
              variants={slideVariants}
              initial="hidden"
              animate="visible"
              transition={{
                duration: MOTION_DURATION.base,
                ease: MOTION_EASE,
                delay: getStaggerDelay(2, prefersReduced),
              }}
              className="w-full md:w-60 order-3"
            >
              <Card
                className="backdrop-blur-xl border rounded-[3rem] p-8 text-center relative shadow-[0_10px_30px_rgba(233,30,99,0.1)]"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                }}
              >
                <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-16 h-16 bg-orange-500 rounded-2xl flex items-center justify-center shadow-xl border-4 border-white">
                  <Star className="text-white" size={32} />
                </div>
                <h3
                  className="text-lg font-black mb-1 mt-4 text-[#F59E0B]"
                  style={{
                    textShadow:
                      "1px 1px 0px #B45309, 2px 2px 0px rgba(0,0,0,0.5)",
                  }}
                >
                  {topThree[2].fullName}
                </h3>
                <div className="flex justify-center mb-2">
                  <ReputationBadge points={topThree[2].petals} />
                </div>
                <p
                  className="text-xl font-black"
                  style={{ color: "var(--accent-primary)" }}
                >
                  {topThree[2].petals} <span className="text-xs">{pointLabel}</span>
                </p>
                <div
                  className="mt-4 text-xs font-black opacity-70"
                  style={{ color: "var(--text-muted)" }}
                >
                  المركز البرونزي
                </div>
              </Card>
            </m.div>
          )}
        </div>

        {/* List Section — stagger capped strictly at 8 total initial items */}
        <div className="space-y-4 max-w-3xl mx-auto">
          {others.map((student: any, idx: number) => {
            const staggerIndex = idx + 3;
            const row = (
              <Card
                className="backdrop-blur-xl border p-4 md:p-6 rounded-[2rem] flex items-center justify-between"
                style={{
                  backgroundColor: "var(--bg-cards)",
                  borderColor: "var(--border-pink)",
                }}
              >
                <div className="flex items-center gap-4 md:gap-6">
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center font-black text-lg md:text-xl"
                    style={{
                      backgroundColor: "rgba(233,30,99,0.1)",
                      color: "var(--accent-primary)",
                    }}
                  >
                    #{idx + 4}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h4
                        className="font-black text-base md:text-lg"
                        style={{ color: "var(--text-primary)" }}
                      >
                        {student.fullName}
                      </h4>
                      <ReputationBadge
                        points={student.petals}
                        showLabel={false}
                      />
                    </div>
                    <p
                      className="text-xs font-bold"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {student.studentID}
                    </p>
                  </div>
                </div>
                <div className="text-left">
                  <span
                    className="text-xl md:text-2xl font-black"
                    style={{ color: "var(--accent-primary)" }}
                  >
                    {student.petals}
                  </span>
                  <span className="text-xs font-black mr-1 md:mr-2 opacity-60">
                    نجمة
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

        {/* Call to Action */}
        <div
          className="mt-20 p-8 md:p-12 rounded-[3rem] text-center border-2 border-dashed"
          style={{
            backgroundColor: "rgba(233,30,99,0.05)",
            borderColor: "var(--border-pink)",
          }}
        >
          <div
            className="w-16 h-16 md:w-20 md:h-20 rounded-[2rem] flex items-center justify-center mx-auto mb-6 shadow-[0_10px_30px_rgba(233,30,99,0.3)]"
            style={{ background: "var(--button-gradient)", color: "white" }}
          >
            <Star size={36} />
          </div>
          <h2
            className="text-2xl md:text-3xl font-black mb-3"
            style={{ color: "var(--text-primary)" }}
          >
            هل تريد أن يخلد اسمك هنا؟
          </h2>
          <p
            className="text-base md:text-lg font-bold mb-8 max-w-xl mx-auto"
            style={{ color: "var(--text-muted)" }}
          >
            ساهم مع زملائك برفع أفضل ما لديك من ملخصات وامتحانات، واجمع المزيد من
            النجوم لتتصدر القائمة!
          </p>
          <Button
            onClick={() => navigate("/upload")}
            className="min-h-14 px-8 md:px-12 rounded-full font-black text-lg shadow-2xl border-none w-full md:w-auto text-white"
            style={{ background: "var(--button-gradient)" }}
          >
            <Upload className="ml-2 h-5 w-5" />
            ابدأ المساهمة الآن
          </Button>
        </div>
      </div>
    </div>
  );
}
